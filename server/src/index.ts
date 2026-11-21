import express from "express";
import cors from "cors";
import { randomUUID } from "crypto";
import { ai, NPC_MODEL } from "./vertex.js";
import { MARCUS_SYSTEM_PROMPT, MARCUS_RESPONSE_SCHEMA, type MarcusTurn } from "./prompts/marcus.js";

const app = express();
app.use(cors());
app.use(express.json());

interface Session {
  trustScore: number;
  history: { role: "user" | "model"; text: string }[];
}

// In-memory only, cleared on server restart — no persistence, matches the zero-retention stance.
const sessions = new Map<string, Session>();

app.post("/api/session", (_req, res) => {
  const sessionId = randomUUID();
  sessions.set(sessionId, { trustScore: 20, history: [] });
  res.json({ sessionId, trustScore: 20 });
});

app.post("/api/npc/marcus/:sessionId", async (req, res) => {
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

  session.history.push({ role: "user", text: playerMessage });

  const contents = session.history.map((turn) => ({
    role: turn.role,
    parts: [{ text: turn.text }],
  }));

  const turnSystemPrompt = `${MARCUS_SYSTEM_PROMPT}\n\nCURRENT trust_score: ${session.trustScore}`;

  try {
    const response = await ai.models.generateContent({
      model: NPC_MODEL,
      contents,
      config: {
        systemInstruction: turnSystemPrompt,
        responseMimeType: "application/json",
        maxOutputTokens: 1024,
        thinkingConfig: { thinkingBudget: 0 },
        responseSchema: MARCUS_RESPONSE_SCHEMA,
      },
    });

    const turn = JSON.parse(response.text ?? "{}") as MarcusTurn;
    session.trustScore = turn.new_trust_score;
    session.history.push({ role: "model", text: turn.reply_text });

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
