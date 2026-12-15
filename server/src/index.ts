import express from "express";
import cors from "cors";
import { randomUUID } from "crypto";
import { existsSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { rateLimit } from "./rateLimit.js";
import { ai, NPC_MODEL, THIMBLE_MODEL } from "./vertex.js";
import { NPCS, type NpcTurn } from "./npcs.js";
import { synthesize } from "./tts.js";
import { THIMBLE_SYSTEM_PROMPT_TEMPLATE, THIMBLE_EARLY_BRIEFING, THIMBLE_FULL_BRIEFING, THIMBLE_RESPONSE_SCHEMA, type ThimbleTurn } from "./prompts/thimble.js";
import {
  ZOOM_JUDGE_SYSTEM_PROMPT_TEMPLATE,
  ZOOM_JUDGE_RESPONSE_SCHEMA,
  ZOOM_OPENING_SCRIPT,
  ZOOM_SIDE_CHAT_SCRIPT,
  type ZoomJudgeTurn,
  type Stance,
} from "./prompts/zoomJudge.js";
import {
  RETRO_JUDGE_SYSTEM_PROMPT_TEMPLATE,
  RETRO_JUDGE_RESPONSE_SCHEMA,
  RETRO_OPENING_SCRIPT,
  RETRO_AFTERMATH_SCRIPT,
  type RetroJudgeTurn,
} from "./prompts/retroJudge.js";
import {
  DANA_UPDATE_SYSTEM_PROMPT_TEMPLATE,
  DANA_UPDATE_RESPONSE_SCHEMA,
  DANA_UPDATE_MAX_TURNS,
  DANA_LEFT_FIRST_NOTE,
  PLAYER_LEFT_FIRST_NOTE,
  type DanaUpdateTurn,
} from "./prompts/danaUpdate.js";
import {
  MISSION_DEBRIEF_SYSTEM_PROMPT_TEMPLATE,
  MISSION_DEBRIEF_RESPONSE_SCHEMA,
  type MissionDebrief,
  type MissionGoalId,
  type MissionLevel,
} from "./prompts/missionDebrief.js";

const app = express();
// Render (and most hosts) sit behind one proxy; trust it so req.ip is the
// visitor's address, which the rate limits key on.
app.set("trust proxy", 1);
app.use(cors());
app.use(express.json());

// Per-visitor limits. A full play-through stays well under these.
const TEN_MINUTES = 10 * 60 * 1000;
app.use("/api/session", rateLimit({ limit: 20, windowMs: TEN_MINUTES }));
app.use("/api/tts", rateLimit({ limit: 400, windowMs: TEN_MINUTES }));
app.use(/^\/api\/(npc|thimble)\//, rateLimit({ limit: 120, windowMs: TEN_MINUTES }));
app.use(/^\/api\/(zoom|retro)\//, rateLimit({ limit: 120, windowMs: TEN_MINUTES }));

interface NpcState {
  trustScore: number;
  history: { role: "user" | "model"; text: string }[];
}

// What the judge has settled so far, carried from turn to turn so the team
// doesn't forget what they agreed to.
interface RoomState {
  covered: { leadership_date: boolean; range_not_promise: boolean; theo_role: boolean };
  stance: { priya: Stance; marcus: Stance; theo: Stance };
}

interface ZoomState {
  started: boolean;
  tension: number;
  resolved: boolean;
  transcript: { speaker: string; text: string }[];
  room: RoomState;
}

function freshRoom(): RoomState {
  return {
    covered: { leadership_date: false, range_not_promise: false, theo_role: false },
    stance: { priya: "resistant", marcus: "resistant", theo: "resistant" },
  };
}

function describeRoom(room: RoomState, tension: number): string {
  const yesNo = (b: boolean) => (b ? "covered" : "not yet covered");
  const stance = (s: Stance) => (s === "on_board" ? "on board" : s);
  return [
    `- Room tension: ${tension} out of 100 (higher is tenser).`,
    `- Something concrete for leadership, with a when: ${yesNo(room.covered.leadership_date)}.`,
    `- Shared as a range or forecast, not a promise: ${yesNo(room.covered.range_not_promise)}.`,
    `- Theo has a part in it: ${yesNo(room.covered.theo_role)}.`,
    `- Priya is ${stance(room.stance.priya)}, Marcus is ${stance(room.stance.marcus)}, Theo is ${stance(room.stance.theo)}.`,
  ].join("\n");
}

// Reactions are captions of speech. Drop anything that reads as a stage
// direction: text in brackets or asterisks, and sentences that narrate the
// speaker in the third person ("Priya lets out a small breath...").
function spokenOnly(speaker: string, text: string): string {
  const raw = (text ?? "").trim();
  let out = raw.replace(/\*[^*]*\*/g, " ").replace(/\[[^\]]*\]/g, " ").replace(/\([^)]*\)/g, " ");
  // Only the speaker's own name: "He has a point" is speech, "Priya sighs" isn't.
  const narration = new RegExp(`^${speaker}('s)?\\s+[a-z]`);
  const sentences = out.match(/[^.!?…]+[.!?…]*["'”]?/g) ?? [out];
  const kept = sentences.filter((s) => {
    const t = s.trim();
    if (!t) return false;
    return !narration.test(t);
  });
  out = kept.join(" ").replace(/\s+/g, " ").trim();
  return out || raw.replace(/[*\[\]]/g, "").trim();
}

interface RetroLine {
  speaker: string;
  text: string;
  thimbleTrigger?: boolean;
}

interface RetroState {
  phase: "not_started" | "opening" | "awaiting_intervene" | "break" | "wrapup" | "resolved";
  tension: number;
  resolved: boolean;
  transcript: RetroLine[];
  danaReply: string | null;
}

// What the judge saw on each of your messages to the room, kept for the
// end-of-game debrief.
interface MissionTurn {
  text: string;
  namesStructuralCause: boolean;
  blamesIndividual: boolean;
  leakedUnearnedInfo: boolean;
  tensionAfter: number;
  resolvedAfter: boolean;
}

interface MissionRecord {
  // Your intro as you sent it, or null if you never sent one.
  intro: string | null;
  turns: MissionTurn[];
  debrief: MissionDebrief | null;
}

// The intro Thimble suggests, as scripted in the opening.
const SCRIPTED_INTRO = ZOOM_OPENING_SCRIPT.find((l) => l.event === "your_intro")?.text ?? "";

interface Session {
  npcs: Record<string, NpcState>;
  mission: MissionRecord;
  unlockedConstraints: Set<string>;
  zoom: ZoomState;
  retro: RetroState;
  // Your private messages with Dana after the meeting.
  danaThread: { role: "you" | "dana"; text: string }[];
}

// In-memory only, cleared on server restart — no persistence, matches the zero-retention stance.
const sessions = new Map<string, Session>();
// Sessions are never cleaned up otherwise, so cap them: past this many, the
// oldest goes first (a Map keeps insertion order).
const MAX_SESSIONS = 2000;

app.post("/api/session", (_req, res) => {
  const sessionId = randomUUID();
  const npcs: Record<string, NpcState> = {};
  for (const npc of Object.values(NPCS)) {
    npcs[npc.id] = { trustScore: npc.initialTrust, history: [] };
  }
  if (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next().value;
    if (oldest) sessions.delete(oldest);
  }
  sessions.set(sessionId, {
    npcs,
    unlockedConstraints: new Set(),
    zoom: { started: false, tension: 60, resolved: false, transcript: [], room: freshRoom() },
    retro: { phase: "not_started", tension: 60, resolved: false, transcript: [], danaReply: null },
    danaThread: [],
    mission: { intro: null, turns: [], debrief: null },
  });

  res.json({
    sessionId,
    npcs: Object.fromEntries(
      Object.values(NPCS).map((npc) => [
        npc.id,
        { displayName: npc.displayName, trustScore: npc.initialTrust, openingLine: npc.openingLine },
      ])
    ),
  });
});

app.post("/api/npc/:npcId/:sessionId", async (req, res) => {
  const npcDef = NPCS[req.params.npcId];
  if (!npcDef) {
    res.status(404).json({ error: `Unknown npc: ${req.params.npcId}` });
    return;
  }

  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }

  const npcState = session.npcs[npcDef.id];
  const playerMessage: string = req.body.message ?? "";
  if (!playerMessage.trim()) {
    res.status(400).json({ error: "message is required" });
    return;
  }

  npcState.history.push({ role: "user", text: playerMessage });

  const contents = npcState.history.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));

  const turnSystemPrompt = `${npcDef.systemPrompt}\n\nCURRENT trust_score: ${npcState.trustScore}`;

  try {
    const response = await ai.models.generateContent({
      model: NPC_MODEL,
      contents,
      config: {
        systemInstruction: turnSystemPrompt,
        responseMimeType: "application/json",
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
        responseSchema: npcDef.responseSchema,
      },
    });

    const turn = JSON.parse(response.text ?? "{}") as NpcTurn;
    npcState.trustScore = turn.new_trust_score;
    npcState.history.push({ role: "model", text: turn.reply_text });

    if (turn.unlocked_constraint_id && turn.unlocked_constraint_id !== "none") {
      session.unlockedConstraints.add(turn.unlocked_constraint_id);
    }

    let thimble: ThimbleTurn | null = null;
    if (turn.attribution_error_detected) {
      const lastPlayerEvent = `Player said to ${npcDef.displayName}: "${playerMessage}" (flagged as attribution_error)`;
      try {
        thimble = await callThimble(session, "proactive", lastPlayerEvent, "", heardOpeningLines(req.body));
      } catch (err) {
        console.error("Thimble proactive call failed:", err);
      }
    }

    res.json({ ...turn, thimble });
  } catch (err) {
    // Drop the unanswered message, so a retry doesn't send it twice in a row.
    if (npcState.history.at(-1)?.role === "user") npcState.history.pop();
    console.error(err);
    res.status(500).json({ error: "Vertex AI call failed", detail: String(err) });
  }
});

// The people you can message privately during the meeting.
const MEETING_NPC_IDS = ["priya", "marcus", "devon"] as const;

// The opening script goes into the transcript whole when the call starts, but
// it plays to the player line by line. The client reports how many of its
// lines have been said (Thimble's own aren't counted).
const OPENING_LINES = ZOOM_OPENING_SCRIPT.filter((l) => l.speaker !== "Thimble").length;

function heardOpeningLines(body: { heardLines?: unknown }): number {
  const n = Number(body.heardLines);
  return Number.isInteger(n) ? Math.min(Math.max(n, 0), OPENING_LINES) : OPENING_LINES;
}

async function callThimble(
  session: Session,
  trigger: "proactive" | "on_demand",
  lastPlayerEvent: string,
  playerQuestion: string,
  heardLines: number
): Promise<ThimbleTurn> {
  // Only the people in this meeting: the retro scene's cast would pull
  // Thimble off the story (its prompt says the only people are these).
  const trustScores = Object.fromEntries(
    MEETING_NPC_IDS.map((id) => [NPCS[id].displayName, session.npcs[id].trustScore])
  );
  const unlocked = session.unlockedConstraints.size > 0 ? [...session.unlockedConstraints].join(", ") : "none yet";

  const transcript =
    session.zoom.transcript
      .filter((l) => l.speaker !== "Thimble")
      .filter((_, i) => i < heardLines || i >= OPENING_LINES)
      .slice(-80)
      .map((l) => `${l.speaker}: ${l.text}`)
      .join("\n") || "(nobody has spoken yet)";

  const briefing = heardLines < OPENING_LINES ? THIMBLE_EARLY_BRIEFING : THIMBLE_FULL_BRIEFING;
  const systemPrompt = THIMBLE_SYSTEM_PROMPT_TEMPLATE.replace("{{briefing}}", briefing)
    .replace("{{transcript}}", transcript)
    .replace("{{unlocked_constraints}}", unlocked)
    .replace("{{trust_scores}}", JSON.stringify(trustScores))
    .replace("{{last_player_event}}", lastPlayerEvent || "none")
    .replace("{{player_question}}", playerQuestion || "(none — this is a proactive check-in)");

  const response = await ai.models.generateContent({
    model: THIMBLE_MODEL,
    contents: [{ role: "user", parts: [{ text: trigger === "on_demand" ? playerQuestion : "Check in on the player." }] }],
    config: {
      systemInstruction: systemPrompt,
      responseMimeType: "application/json",
      maxOutputTokens: 1024,
      thinkingConfig: { thinkingBudget: 0 },
      responseSchema: THIMBLE_RESPONSE_SCHEMA,
    },
  });

  return JSON.parse(response.text ?? "{}") as ThimbleTurn;
}

app.post("/api/thimble/:sessionId", async (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }

  const playerQuestion: string = req.body.message ?? "";
  if (!playerQuestion.trim()) {
    res.status(400).json({ error: "message is required" });
    return;
  }

  try {
    const turn = await callThimble(session, "on_demand", "", playerQuestion, heardOpeningLines(req.body));
    res.json(turn);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Vertex AI call failed", detail: String(err) });
  }
});

app.post("/api/zoom/:sessionId/start", (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }

  if (!session.zoom.started) {
    session.zoom.started = true;
    session.zoom.transcript = [...ZOOM_OPENING_SCRIPT];
  }

  res.json({ ...session.zoom, sideChat: ZOOM_SIDE_CHAT_SCRIPT });
});

app.post("/api/zoom/:sessionId/intervene", async (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }
  if (session.zoom.resolved) {
    res.status(400).json({ error: "This call is already resolved." });
    return;
  }

  const playerMessage: string = req.body.message ?? "";
  if (!playerMessage.trim()) {
    res.status(400).json({ error: "message is required" });
    return;
  }

  session.zoom.transcript.push({ speaker: "You", text: playerMessage });

  const unlocked =
    session.unlockedConstraints.size > 0 ? [...session.unlockedConstraints].join(", ") : "nothing unlocked yet";
  // The judge sees the whole call, so the team remembers what they've said.
  const transcript = session.zoom.transcript
    .filter((l) => l.speaker !== "Thimble")
    .slice(-80)
    .map((l) => `${l.speaker}: ${l.text}`)
    .join("\n");
  const systemPrompt = ZOOM_JUDGE_SYSTEM_PROMPT_TEMPLATE.replace("{{unlocked_constraints}}", unlocked)
    .replace("{{transcript}}", transcript)
    .replace("{{room_state}}", describeRoom(session.zoom.room, session.zoom.tension));

  try {
    const response = await ai.models.generateContent({
      model: NPC_MODEL,
      contents: [{ role: "user", parts: [{ text: playerMessage }] }],
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
        responseSchema: ZOOM_JUDGE_RESPONSE_SCHEMA,
      },
    });

    const verdict = JSON.parse(response.text ?? "{}") as ZoomJudgeTurn;
    const zoom = session.zoom;

    // Agreement only ever moves forward: once covered or on board, it stays,
    // so a later turn can't have someone deny what they agreed to.
    const room = zoom.room;
    room.covered.leadership_date ||= !!verdict.covers_leadership_date;
    room.covered.range_not_promise ||= !!verdict.covers_range_not_promise;
    room.covered.theo_role ||= !!verdict.covers_theo_role;
    const rank: Record<Stance, number> = { resistant: 0, warming: 1, on_board: 2 };
    const advance = (was: Stance, now: Stance | undefined) =>
      now && rank[now] !== undefined && (rank[now] > rank[was] || verdict.blames_individual) ? now : was;
    room.stance.priya = advance(room.stance.priya, verdict.priya_stance);
    room.stance.marcus = advance(room.stance.marcus, verdict.marcus_stance);
    room.stance.theo = advance(room.stance.theo, verdict.theo_stance);

    const allCovered = room.covered.leadership_date && room.covered.range_not_promise && room.covered.theo_role;
    const allOnBoard = Object.values(room.stance).every((s) => s === "on_board");
    const resolved = !!verdict.resolved || (allCovered && allOnBoard);

    // Tension falls when the room moves toward agreement. If the model
    // returns a rise for a structural reframe or a resolution, flip it.
    let delta = Math.max(-30, Math.min(20, Math.round(Number(verdict.room_tension_delta) || 0)));
    const constructive = verdict.names_structural_cause && !verdict.blames_individual;
    if ((constructive || resolved) && delta > 0) delta = -delta;
    if (resolved) delta = Math.min(delta, -10);
    verdict.room_tension_delta = delta;
    verdict.resolved = resolved;

    verdict.marcus_reaction = spokenOnly("Marcus", verdict.marcus_reaction);
    verdict.priya_reaction = spokenOnly("Priya", verdict.priya_reaction);
    verdict.theo_reaction = spokenOnly("Theo", verdict.theo_reaction);

    zoom.tension = Math.max(0, Math.min(100, zoom.tension + delta));
    zoom.transcript.push(
      { speaker: "Marcus", text: verdict.marcus_reaction },
      { speaker: "Priya", text: verdict.priya_reaction },
      { speaker: "Theo", text: verdict.theo_reaction }
    );
    if (resolved) zoom.resolved = true;

    session.mission.turns.push({
      text: playerMessage,
      namesStructuralCause: !!verdict.names_structural_cause,
      blamesIndividual: !!verdict.blames_individual,
      leakedUnearnedInfo: !!verdict.leaked_unearned_info,
      tensionAfter: zoom.tension,
      resolvedAfter: zoom.resolved,
    });

    res.json({ verdict, zoom: session.zoom });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Vertex AI call failed", detail: String(err) });
  }
});

// Your intro, as you sent it (you can edit Thimble's suggestion). The call
// transcript gets your words in place of the scripted line.
app.post("/api/zoom/:sessionId/intro", (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }
  const text: string = typeof req.body.text === "string" ? req.body.text.trim().slice(0, 600) : "";
  if (!text) {
    res.status(400).json({ error: "text is required" });
    return;
  }
  session.mission.intro = text;
  const line = session.zoom.transcript.find((l) => l.speaker === "You" && l.text === SCRIPTED_INTRO);
  if (line) line.text = text;
  res.json({ ok: true });
});

const LEVEL_RANK: Record<MissionLevel, number> = { not_done: 0, getting_there: 1, solid: 2, strong: 3 };
const capLevel = (level: MissionLevel, max: MissionLevel): MissionLevel =>
  LEVEL_RANK[level] > LEVEL_RANK[max] ? max : level;

// The facts the debrief grades from, worked out here so the model doesn't
// have to count.
function describeMission(session: Session): string {
  const { intro, turns } = session.mission;
  const yesNo = (b: boolean) => (b ? "yes" : "no");
  const room = session.zoom.room;
  const agreedAt = turns.findIndex((t) => t.resolvedAfter);
  const lowest = turns.reduce((m, t) => Math.min(m, t.tensionAfter), 60);
  const lines = [
    intro === null
      ? "- Intro: never sent."
      : `- Intro as sent: "${intro}" (${intro === SCRIPTED_INTRO ? "Thimble's suggestion, unchanged" : "edited or written by the player"}).`,
    `- Messages to the room: ${turns.length}.`,
    ...turns.slice(0, 3).map(
      (t, i) =>
        `  - Message ${i + 1}: "${t.text.slice(0, 400)}" (names the real problem: ${yesNo(t.namesStructuralCause)}; blames someone: ${yesNo(t.blamesIndividual)}; uses facts not yet learned: ${yesNo(t.leakedUnearnedInfo)})`
    ),
    `- The team agreed: ${session.zoom.resolved ? `yes, after message ${agreedAt + 1}` : "no"}.`,
    `- Times the player blamed someone: ${turns.filter((t) => t.blamesIndividual).length}. Times they used facts not yet learned: ${turns.filter((t) => t.leakedUnearnedInfo).length}.`,
    `- Room tension (0 to 100, started at 60): lowest ${lowest}, at the end ${session.zoom.tension}.`,
    `- The plan covered: something for leadership with a when: ${yesNo(room.covered.leadership_date)}; a range or forecast, not a promise: ${yesNo(room.covered.range_not_promise)}; a part for Theo: ${yesNo(room.covered.theo_role)}.`,
    `- Where people ended up: Priya ${room.stance.priya}, Marcus ${room.stance.marcus}, Theo ${room.stance.theo}.`,
    `- Learned in private messages before or during the call: ${session.unlockedConstraints.size ? [...session.unlockedConstraints].join(", ") : "nothing"}.`,
    `- Messages the player sent Dana: ${session.danaThread.filter((m) => m.role === "you").length}.`,
  ];
  return lines.join("\n");
}

// End of game: how well you did each goal, with a line on why. Graded once
// and kept, so a reload of the card doesn't grade again.
app.post("/api/zoom/:sessionId/debrief", async (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }
  if (session.mission.debrief) {
    res.json({ debrief: session.mission.debrief });
    return;
  }

  const clientTranscript: { speaker: string; text: string }[] = Array.isArray(req.body.transcript)
    ? req.body.transcript.slice(-120)
    : [];
  const lines = clientTranscript.length > 0 ? clientTranscript : session.zoom.transcript;
  const transcript = lines
    .filter((l) => typeof l?.speaker === "string" && typeof l?.text === "string" && l.speaker !== "Thimble")
    .map((l) => `${l.speaker}: ${l.text.slice(0, 600)}`)
    .join("\n");
  const danaThread =
    session.danaThread.map((m) => `${m.role === "you" ? "You" : "Dana"}: ${m.text}`).join("\n") || "(none)";

  const systemPrompt = MISSION_DEBRIEF_SYSTEM_PROMPT_TEMPLATE.replace("{{facts}}", describeMission(session))
    .replace("{{transcript}}", transcript || "(nothing recorded)")
    .replace("{{dana_thread}}", danaThread);

  const { intro, turns } = session.mission;
  const firstTurns = turns.slice(0, 3);
  const done: Record<MissionGoalId, boolean> = {
    intro: intro !== null,
    step_in: turns.length > 0,
    agree: turns.length > 0,
    dana: session.danaThread.some((m) => m.role === "you"),
  };
  // Ceilings the facts set, whatever the model says.
  const ceiling: Record<MissionGoalId, MissionLevel> = {
    intro: "strong",
    step_in: firstTurns.some((t) => t.blamesIndividual || t.leakedUnearnedInfo) ? "solid" : "strong",
    agree: !session.zoom.resolved
      ? "getting_there"
      : turns.some((t) => t.blamesIndividual || t.leakedUnearnedInfo)
        ? "solid"
        : "strong",
    dana: "strong",
  };
  const notDoneReason: Record<MissionGoalId, string> = {
    intro: "You didn't get to introduce yourself this time.",
    step_in: "You didn't speak to the room this time, so the team stayed stuck.",
    agree: "You didn't speak to the room this time, so the team stayed stuck.",
    dana: "You didn't send Dana an update this time.",
  };
  // When a goal hits a ceiling, the model's reason may praise what the facts
  // rule out, so the debrief says why it stopped there instead.
  const cappedReason: Record<MissionGoalId, string> = {
    intro: "",
    step_in: "You stepped in, but singling someone out or sharing what you shouldn't have early on cost the room some trust.",
    agree: !session.zoom.resolved
      ? "The team hadn't settled on a plan by the time the call ended."
      : "The team landed on a plan, but singling someone out or sharing what you shouldn't have cost some trust along the way.",
    dana: "",
  };
  const fallbackReason: Record<MissionGoalId, string> = {
    intro: "You introduced yourself to the team.",
    step_in: "You stepped in when the call got tense.",
    agree: "You helped the team toward a plan.",
    dana: "You sent Dana an update.",
  };
  const goals: MissionGoalId[] = ["intro", "step_in", "agree", "dana"];
  const grade = (raw: Partial<MissionDebrief>): MissionDebrief =>
    Object.fromEntries(
      goals.map((id) => {
        if (!done[id]) return [id, { level: "not_done" as MissionLevel, reason: notDoneReason[id] }];
        const g = raw[id];
        const asked: MissionLevel = g && g.level in LEVEL_RANK && g.level !== "not_done" ? g.level : "solid";
        const level = capLevel(asked, ceiling[id]);
        const modelReason = (g?.reason ?? "").replace(/\s*—\s*/g, ", ").trim();
        const reason = level !== asked ? cappedReason[id] : modelReason || fallbackReason[id];
        return [id, { level, reason }];
      })
    ) as MissionDebrief;

  // Nothing to grade: skip the model call.
  if (!goals.some((id) => done[id])) {
    session.mission.debrief = grade({});
    res.json({ debrief: session.mission.debrief });
    return;
  }

  try {
    const response = await ai.models.generateContent({
      model: NPC_MODEL,
      contents: [{ role: "user", parts: [{ text: "Write the debrief." }] }],
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
        responseSchema: MISSION_DEBRIEF_RESPONSE_SCHEMA,
      },
    });
    const raw = JSON.parse(response.text ?? "{}") as Partial<MissionDebrief>;
    const debrief = grade(raw);
    session.mission.debrief = debrief;
    res.json({ debrief });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Vertex AI call failed", detail: String(err) });
  }
});

// After the meeting you update Dana, your manager. She checks what you say
// against the transcript and replies in character until she has the picture.
app.post("/api/zoom/:sessionId/dana-update", async (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }

  const playerMessage: string = typeof req.body.message === "string" ? req.body.message.slice(0, 1500) : "";
  if (!playerMessage.trim()) {
    res.status(400).json({ error: "message is required" });
    return;
  }

  const yourTurns = session.danaThread.filter((m) => m.role === "you").length + 1;
  if (yourTurns > DANA_UPDATE_MAX_TURNS + 2) {
    res.status(400).json({ error: "Dana has wrapped up this conversation." });
    return;
  }

  // The client's transcript can carry lines the server never saw (your intro,
  // anything said before you left), so it may send its own copy.
  const clientTranscript: { speaker: string; text: string }[] = Array.isArray(req.body.transcript)
    ? req.body.transcript.slice(-120)
    : [];
  const lines = clientTranscript.length > 0 ? clientTranscript : session.zoom.transcript;
  const transcript = lines
    .filter((l) => typeof l?.speaker === "string" && typeof l?.text === "string" && l.speaker !== "Thimble")
    .map((l) => `${l.speaker}: ${l.text.slice(0, 600)}`)
    .join("\n");

  // The client says whether you left the call before Dana did.
  const youLeftFirst = req.body.youLeftFirst === true;

  const systemPrompt = DANA_UPDATE_SYSTEM_PROMPT_TEMPLATE.replace("{{transcript}}", transcript || "(nothing recorded)")
    .replace("{{how_the_call_ended}}", youLeftFirst ? PLAYER_LEFT_FIRST_NOTE : DANA_LEFT_FIRST_NOTE)
    .replace(
      "{{resolved_text}}",
      session.zoom.resolved ? "did reach an agreement by the end of the meeting" : "did not clearly reach an agreement"
    )
    .replace(
      "{{turn_limit_note}}",
      yourTurns >= DANA_UPDATE_MAX_TURNS ? "last message, so this is your final reply" : "message number " + yourTurns
    );

  session.danaThread.push({ role: "you", text: playerMessage });

  try {
    const response = await ai.models.generateContent({
      model: NPC_MODEL,
      contents: session.danaThread.map((m) => ({
        role: m.role === "you" ? "user" : "model",
        parts: [{ text: m.text }],
      })),
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
        responseSchema: DANA_UPDATE_RESPONSE_SCHEMA,
      },
    });
    const turn = JSON.parse(response.text ?? "{}") as DanaUpdateTurn;
    const satisfied = turn.satisfied || yourTurns >= DANA_UPDATE_MAX_TURNS;
    session.danaThread.push({ role: "dana", text: turn.reply });
    res.json({ reply: turn.reply, satisfied });
  } catch (err) {
    session.danaThread.pop();
    console.error(err);
    res.status(500).json({ error: "Vertex AI call failed", detail: String(err) });
  }
});

app.post("/api/retro/:sessionId/start", (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }

  if (session.retro.phase === "not_started") {
    session.retro.phase = "awaiting_intervene";
    session.retro.transcript = [...RETRO_OPENING_SCRIPT];
  }

  res.json(session.retro);
});

app.post("/api/retro/:sessionId/intervene", async (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }
  if (session.retro.phase !== "awaiting_intervene") {
    res.status(400).json({ error: "Not awaiting an intervention right now." });
    return;
  }

  const playerMessage: string = req.body.message ?? "";
  if (!playerMessage.trim()) {
    res.status(400).json({ error: "message is required" });
    return;
  }

  session.retro.transcript.push({ speaker: "You", text: playerMessage });

  const unlocked =
    session.unlockedConstraints.size > 0 ? [...session.unlockedConstraints].join(", ") : "nothing unlocked yet";
  const systemPrompt = RETRO_JUDGE_SYSTEM_PROMPT_TEMPLATE.replace("{{unlocked_constraints}}", unlocked);

  try {
    const response = await ai.models.generateContent({
      model: NPC_MODEL,
      contents: [{ role: "user", parts: [{ text: playerMessage }] }],
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
        responseSchema: RETRO_JUDGE_RESPONSE_SCHEMA,
      },
    });

    const verdict = JSON.parse(response.text ?? "{}") as RetroJudgeTurn;

    session.retro.tension = Math.max(0, Math.min(100, session.retro.tension + verdict.room_tension_delta));
    session.retro.transcript.push(
      { speaker: "Dev Manager", text: verdict.dev_manager_reaction },
      { speaker: "Dev Lead", text: verdict.dev_lead_reaction },
      { speaker: "UX Designer", text: verdict.ux_designer_reaction },
      ...RETRO_AFTERMATH_SCRIPT
    );
    session.retro.phase = "break";

    res.json({ verdict, retro: session.retro });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Vertex AI call failed", detail: String(err) });
  }
});

app.post("/api/retro/:sessionId/resume", (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }
  if (session.retro.phase !== "break") {
    res.status(400).json({ error: "The retro isn't on break right now." });
    return;
  }

  session.retro.phase = "wrapup";
  session.retro.transcript.push({ speaker: "System", text: "The call resumes after the break." });

  res.json(session.retro);
});

app.post("/api/retro/:sessionId/wrapup", async (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }
  if (session.retro.phase !== "wrapup") {
    res.status(400).json({ error: "The retro isn't ready to wrap up right now." });
    return;
  }

  const playerMessage: string = req.body.message ?? "";
  if (!playerMessage.trim()) {
    res.status(400).json({ error: "message is required" });
    return;
  }

  session.retro.transcript.push({ speaker: "You", text: playerMessage });

  const unlocked =
    session.unlockedConstraints.size > 0 ? [...session.unlockedConstraints].join(", ") : "nothing unlocked yet";
  const systemPrompt = RETRO_JUDGE_SYSTEM_PROMPT_TEMPLATE.replace("{{unlocked_constraints}}", unlocked);

  try {
    const response = await ai.models.generateContent({
      model: NPC_MODEL,
      contents: [{ role: "user", parts: [{ text: playerMessage }] }],
      config: {
        systemInstruction: systemPrompt,
        responseMimeType: "application/json",
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
        responseSchema: RETRO_JUDGE_RESPONSE_SCHEMA,
      },
    });

    const verdict = JSON.parse(response.text ?? "{}") as RetroJudgeTurn;

    session.retro.tension = Math.max(0, Math.min(100, session.retro.tension + verdict.room_tension_delta));
    session.retro.transcript.push(
      { speaker: "Dev Manager", text: verdict.dev_manager_reaction },
      { speaker: "Dev Lead", text: verdict.dev_lead_reaction },
      { speaker: "UX Designer", text: verdict.ux_designer_reaction },
      { speaker: "System", text: "[retro ended]" }
    );
    session.retro.resolved = verdict.resolved;
    session.retro.phase = "resolved";

    res.json({ verdict, retro: session.retro });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Vertex AI call failed", detail: String(err) });
  }
});

app.post("/api/retro/:sessionId/dana-message", (req, res) => {
  const session = sessions.get(req.params.sessionId);
  if (!session) {
    res.status(404).json({ error: "Unknown session. POST /api/session first." });
    return;
  }

  const playerMessage: string = req.body.message ?? "";
  if (!playerMessage.trim()) {
    res.status(400).json({ error: "message is required" });
    return;
  }

  const reply = session.retro.resolved
    ? "Thanks for the update — sounds like you kept it from turning into a verdict on who's right. Good call looping me in."
    : "Thanks for the update — I'll keep an eye on it. Let me know if it flares up again before the next retro.";
  session.retro.danaReply = reply;

  res.json({ reply });
});

app.post("/api/tts", async (req, res) => {
  const { speaker, text } = req.body ?? {};
  if (typeof speaker !== "string" || typeof text !== "string" || !text.trim() || text.length > 1000) {
    return res.status(400).json({ error: "speaker and text required" });
  }
  try {
    const audio = await synthesize(speaker, text);
    res.set("Content-Type", "audio/mpeg").send(audio);
  } catch (err) {
    console.error("TTS failed", err);
    res.status(502).json({ error: "tts_failed" });
  }
});

// In production the server also delivers the built game (client/dist), so
// the pages and the API share one address. In dev, Vite serves the pages.
const here = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(here, "../../client/dist");
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

const PORT = process.env.PORT ?? 8787;
app.listen(PORT, () => {
  console.log(`Thimble-game server listening on http://localhost:${PORT}`);
});
