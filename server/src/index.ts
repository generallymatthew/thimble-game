import express from "express";
import cors from "cors";
import { randomUUID } from "crypto";
import { ai, NPC_MODEL } from "./vertex.js";
import { NPCS, type NpcTurn } from "./npcs.js";

const app = express();
app.use(cors());
app.use(express.json());

interface NpcState {
  trustScore: number;
  history: { role: "user" | "model"; text: string }[];
}

interface Session {
  npcs: Record<string, NpcState>;
}

// In-memory only, cleared on server restart — no persistence, matches the zero-retention stance.
const sessions = new Map<string, Session>();

app.post("/api/session", (_req, res) => {
  const sessionId = randomUUID();
  const npcs: Record<string, NpcState> = {};
  for (const npc of Object.values(NPCS)) {
    npcs[npc.id] = { trustScore: npc.initialTrust, history: [] };
  }
  sessions.set(sessionId, { npcs });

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

    res.json(turn);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Vertex AI call failed", detail: String(err) });
  }
});

const PORT = process.env.PORT ?? 8787;
app.listen(PORT, () => {
  console.log(`Thimble-game server listening on http://localhost:${PORT}`);
});
