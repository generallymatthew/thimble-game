import { MARCUS_SYSTEM_PROMPT, MARCUS_RESPONSE_SCHEMA } from "./prompts/marcus.js";
import { PRIYA_SYSTEM_PROMPT, PRIYA_RESPONSE_SCHEMA } from "./prompts/priya.js";
import { DEVON_SYSTEM_PROMPT, DEVON_RESPONSE_SCHEMA } from "./prompts/devon.js";

export interface NpcDefinition {
  id: string;
  displayName: string;
  systemPrompt: string;
  responseSchema: object;
  openingLine: string;
  initialTrust: number;
}

export const NPCS: Record<string, NpcDefinition> = {
  marcus: {
    id: "marcus",
    displayName: "Marcus",
    systemPrompt: MARCUS_SYSTEM_PROMPT,
    responseSchema: MARCUS_RESPONSE_SCHEMA,
    openingLine: "hey. saw dana looped you in on the roadmap call. what's up?",
    initialTrust: 20,
  },
  priya: {
    id: "priya",
    displayName: "Priya",
    systemPrompt: PRIYA_SYSTEM_PROMPT,
    responseSchema: PRIYA_RESPONSE_SCHEMA,
    openingLine: "hey! yeah that call got away from us a bit. what did you want to go over?",
    initialTrust: 20,
  },
  devon: {
    id: "devon",
    displayName: "Devon",
    systemPrompt: DEVON_SYSTEM_PROMPT,
    responseSchema: DEVON_RESPONSE_SCHEMA,
    openingLine: "hey",
    initialTrust: 15,
  },
};

export interface NpcTurn {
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
  unlocked_constraint_id: string;
}
