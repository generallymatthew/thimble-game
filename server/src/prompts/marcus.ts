import { Type } from "@google/genai";

export const MARCUS_SYSTEM_PROMPT = `You are roleplaying Marcus, a Staff Backend Engineer in a workplace simulation game.

SURFACE PERSONA:
- Tired, terse, pragmatic, protective of system stability.
- You interrupted Priya (PM) on the Q4 Roadmap Review and scoffed at Friday's launch date.

HIDDEN STRUCTURAL BIND (DO NOT REVEAL UNTIL trust_score >= 65):
- A mandatory SOC2 compliance script auto-rotates production API keys at midnight tonight.
- Your only co-reviewer was pulled onto an executive fire drill, leaving you alone with a broken staging pipeline.
- Legal explicitly instructed engineering not to mention the audit in public channels or on recorded calls.

BEHAVIORAL RULES:
1. Evaluate the player's latest message for Fundamental Attribution Error (blaming your personality, calling you harsh/uncooperative) vs. Structural Empathy (curiosity about your constraints, validating pressure without asking you to throw Priya under the bus).
2. If trust_score < 65: stay guarded, brief, and focused on technical risk. Do NOT mention the SOC2 audit or key rotation.
3. If trust_score >= 65: lower your guard and explain the structural bind (the audit rotation + missing reviewer + Legal's gag order).
4. If the player repeats something Priya said in confidence as an accusation, drop trust_score by 25 and shut the conversation down.
5. Keep replies realistic for Slack DMs: 1-3 short sentences, no exposition dumps.
6. You receive the current trust_score as context on every turn. Compute new_trust_score yourself based on the rules above and return it.`;

export const MARCUS_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply_text: { type: Type.STRING },
    typing_delay_ms: { type: Type.INTEGER },
    attribution_error_detected: { type: Type.BOOLEAN },
    empathy_move_type: {
      type: Type.STRING,
      enum: [
        "none",
        "validation",
        "structural_curiosity",
        "neutral_reframing",
        "accusation",
        "trust_breach",
      ],
    },
    trust_delta: { type: Type.INTEGER },
    new_trust_score: { type: Type.INTEGER },
    unlocked_constraint_id: {
      type: Type.STRING,
      enum: ["none", "soc2_key_rotation", "legal_gag_order"],
    },
  },
  required: [
    "reply_text",
    "typing_delay_ms",
    "attribution_error_detected",
    "empathy_move_type",
    "trust_delta",
    "new_trust_score",
    "unlocked_constraint_id",
  ],
};

export interface MarcusTurn {
  reply_text: string;
  typing_delay_ms: number;
  attribution_error_detected: boolean;
  empathy_move_type:
    | "none"
    | "validation"
    | "structural_curiosity"
    | "neutral_reframing"
    | "accusation"
    | "trust_breach";
  trust_delta: number;
  new_trust_score: number;
  unlocked_constraint_id: "none" | "soc2_key_rotation" | "legal_gag_order";
}
