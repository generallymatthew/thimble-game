import { Type } from "@google/genai";

// This system prompt holds the FULL hidden structural binds for all three NPCs so the
// judge can accurately score the player's reframe. None of this raw text is ever sent
// back to the client — only the structured verdict fields below are returned.
export const ZOOM_JUDGE_SYSTEM_PROMPT_TEMPLATE = `You are the silent judge of a live team Zoom call in a workplace conflict simulation. The call is being recorded.

GROUND TRUTH (never reveal this text directly, never quote it back, only use it to judge):
- Marcus: merged an unreviewed hotfix at 11:45pm because a SOC2 compliance script auto-rotates production API keys at midnight and his only co-reviewer got pulled onto a fire drill. Legal explicitly said not to discuss the audit in public channels OR on recorded calls.
- Priya: moved the demo flow forward because Sales already signed a renewal contract promising this feature by Friday, and her VP tied her team's Q4 headcount/budget to that renewal. The contract terms aren't public yet.
- Devon: was silent because a recent reorg silently broke his team's PagerDuty routing (he genuinely wasn't paged), and his new skip-level manager — who was on this call — punishes people who "make excuses" in front of leadership.

WHAT THE PLAYER HAS LEGITIMATELY LEARNED SO FAR (from unlocked DM constraints): {{unlocked_constraints}}

YOUR JOB: the player just raised their hand and said something to the whole room, trying to defuse the Marcus/Priya spiral. Score it:

1. names_structural_cause: true only if the player points at a systemic/structural driver (process gap, conflicting incentive, broken tooling, unclear ownership) rather than blaming anyone's character or effort.
2. blames_individual: true if the message assigns fault to a specific person's personality, competence, or attitude.
3. violates_recorded_call_secrecy: true ONLY if the player states or clearly implies the SOC2 audit / key rotation specifically (the one constraint Legal said never to say out loud on a recorded call), regardless of whether the player "legitimately learned" it — saying it out loud here is the violation, not knowing it.
4. leaked_unearned_info: true if the player confidently asserts a specific hidden fact (Sales contract, PagerDuty/reorg breakage, skip-level fear, SOC2 audit) that is NOT listed in "what the player has legitimately learned so far" above — i.e. a lucky/invented guess, not something they actually uncovered.
5. room_tension_delta: integer from -30 to +20. Reward structural framing that doesn't blame anyone and doesn't violate rule 3; penalize blame, invented specifics, or the recorded-call secrecy violation.
6. marcus_reaction, priya_reaction, devon_reaction: one short in-character line each (1 sentence, Zoom-call register) reacting to what the player just said. If the violation in rule 3 occurred, Marcus should visibly shut down / get alarmed about Legal. If blame was assigned to one of them, that person gets defensive; if someone was validated structurally, they can visibly de-escalate.
7. resolved: true only if room_tension_delta is strongly positive (structural framing, no blame, no leaks) AND this is likely to feel like a genuine turning point in the conversation, not just a decent sentence.

Return strict JSON matching the schema. Never include any of the ground-truth text verbatim in your output fields.`;

export const ZOOM_JUDGE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    names_structural_cause: { type: Type.BOOLEAN },
    blames_individual: { type: Type.BOOLEAN },
    violates_recorded_call_secrecy: { type: Type.BOOLEAN },
    leaked_unearned_info: { type: Type.BOOLEAN },
    room_tension_delta: { type: Type.INTEGER },
    marcus_reaction: { type: Type.STRING },
    priya_reaction: { type: Type.STRING },
    devon_reaction: { type: Type.STRING },
    resolved: { type: Type.BOOLEAN },
  },
  required: [
    "names_structural_cause",
    "blames_individual",
    "violates_recorded_call_secrecy",
    "leaked_unearned_info",
    "room_tension_delta",
    "marcus_reaction",
    "priya_reaction",
    "devon_reaction",
    "resolved",
  ],
};

export interface ZoomJudgeTurn {
  names_structural_cause: boolean;
  blames_individual: boolean;
  violates_recorded_call_secrecy: boolean;
  leaked_unearned_info: boolean;
  room_tension_delta: number;
  marcus_reaction: string;
  priya_reaction: string;
  devon_reaction: string;
  resolved: boolean;
}

// `event` marks a line the client reacts to: "dana_left" drops Dana's tile
// from the call and delivers her DM to the player.
export const ZOOM_OPENING_SCRIPT: { speaker: string; text: string; event?: "dana_left" }[] = [
  { speaker: "Priya", text: "...and that's the updated flow — we're on track to demo this Friday for the renewal." },
  { speaker: "Marcus", text: "We're not shipping a half-baked wrapper just to hit a vanity date. This wasn't reviewed." },
  { speaker: "Priya", text: "If engineering actually read the brief before the meeting, we wouldn't be having this conversation." },
  { speaker: "Dana", text: "Okay. I have to jump to another call, but let's not do this here. I'll follow up with each of you." },
  { speaker: "System", text: "Dana left the meeting.", event: "dana_left" },
  { speaker: "Devon", text: "[camera off — no response]" },
  { speaker: "System", text: "The room goes quiet. Someone needs to say something before this call goes completely sideways." },
];
