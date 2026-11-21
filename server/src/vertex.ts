import { GoogleGenAI } from "@google/genai";

const PROJECT_ID = process.env.GCP_PROJECT_ID ?? "project-cda29313-2129-4061-bec";
const LOCATION = process.env.GCP_LOCATION ?? "global";

// gemini-3.8-flash is the current GA Flash model on this project as of Nov 2026.
// Update here if Google retires it — Model Garden in the console shows what's live.
export const NPC_MODEL = "gemini-3.8-flash";

export const ai = new GoogleGenAI({
  vertexai: true,
  project: PROJECT_ID,
  location: LOCATION,
});
