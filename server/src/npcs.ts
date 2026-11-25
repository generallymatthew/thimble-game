import { MARCUS_SYSTEM_PROMPT, MARCUS_RESPONSE_SCHEMA } from "./prompts/marcus.js";
import { PRIYA_SYSTEM_PROMPT, PRIYA_RESPONSE_SCHEMA } from "./prompts/priya.js";
import { DEVON_SYSTEM_PROMPT, DEVON_RESPONSE_SCHEMA } from "./prompts/devon.js";
import { DEV_MANAGER_SYSTEM_PROMPT, DEV_MANAGER_RESPONSE_SCHEMA } from "./prompts/devManager.js";
import { DEV_LEAD_SYSTEM_PROMPT, DEV_LEAD_RESPONSE_SCHEMA } from "./prompts/devLead.js";
import { UX_DESIGNER_SYSTEM_PROMPT, UX_DESIGNER_RESPONSE_SCHEMA } from "./prompts/uxDesigner.js";
import { COPYWRITER_SYSTEM_PROMPT, COPYWRITER_RESPONSE_SCHEMA } from "./prompts/copywriter.js";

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
  dev_manager: {
    id: "dev_manager",
    displayName: "Dev Manager",
    systemPrompt: DEV_MANAGER_SYSTEM_PROMPT,
    responseSchema: DEV_MANAGER_RESPONSE_SCHEMA,
    openingLine: "hey — yeah that got tense. appreciate you catching it.",
    initialTrust: 20,
  },
  dev_lead: {
    id: "dev_lead",
    displayName: "Dev Lead",
    systemPrompt: DEV_LEAD_SYSTEM_PROMPT,
    responseSchema: DEV_LEAD_RESPONSE_SCHEMA,
    openingLine: "hey. sorry, had to step away for a sec. what's up?",
    initialTrust: 15,
  },
  ux_designer: {
    id: "ux_designer",
    displayName: "UX Designer",
    systemPrompt: UX_DESIGNER_SYSTEM_PROMPT,
    responseSchema: UX_DESIGNER_RESPONSE_SCHEMA,
    openingLine: "hey! that was a lot. figured you'd want to talk before we go back in.",
    initialTrust: 20,
  },
  copywriter: {
    id: "copywriter",
    displayName: "Copywriter",
    systemPrompt: COPYWRITER_SYSTEM_PROMPT,
    responseSchema: COPYWRITER_RESPONSE_SCHEMA,
    openingLine: "hey! sorry about barging in earlier — still need that sign-off when you get a sec?",
    initialTrust: 25,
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
