import { GoogleGenAI } from "@google/genai";

export const PROJECT_ID = process.env.GCP_PROJECT_ID ?? "project-cda29313-2129-4061-bec";
const LOCATION = process.env.GCP_LOCATION ?? "global";

// gemini-3.8-flash is the current GA Flash model on this project as of Nov 2026.
// Update here if Google retires it — Model Garden in the console shows what's live.
export const NPC_MODEL = "gemini-3.8-flash";

// Thimble gets the same GA Flash model rather than the preview-tier Pro model
// (gemini-3.1-pro-preview) to avoid a preview model being retired mid-game.
// Swap this if the Socratic reasoning needs to be sharper than Flash delivers.
export const THIMBLE_MODEL = "gemini-3.8-flash";

export const ai = new GoogleGenAI({
  vertexai: true,
  project: PROJECT_ID,
  location: LOCATION,
});
