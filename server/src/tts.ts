import { GoogleAuth } from "google-auth-library";
import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { PROJECT_ID } from "./vertex.js";

const VOICE_BY_SPEAKER: Record<string, string> = {
  Dana: "Aoede",
  Marcus: "Charon",
  Priya: "Kore",
  Devon: "Puck",
  "Dev Manager": "Orus",
  "Dev Lead": "Fenrir",
  "UX Designer": "Leda",
  Copywriter: "Zephyr",
  "Your Manager": "Sulafat",
};
const FALLBACK_VOICE = "Achird";

// Each line is synthesized once and kept on disk, so replays cost nothing.
const CACHE_DIR = path.resolve(process.cwd(), ".tts-cache");

const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });

export async function synthesize(speaker: string, text: string): Promise<Buffer> {
  const voice = `en-US-Chirp3-HD-${VOICE_BY_SPEAKER[speaker] ?? FALLBACK_VOICE}`;
  const key = createHash("sha256").update(`${voice}\n${text}`).digest("hex");
  const file = path.join(CACHE_DIR, `${key}.mp3`);

  try {
    return await readFile(file);
  } catch {}

  const token = await auth.getAccessToken();
  const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "x-goog-user-project": PROJECT_ID,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: "en-US", name: voice },
      audioConfig: { audioEncoding: "MP3" },
    }),
  });
  if (!res.ok) throw new Error(`TTS ${res.status}: ${await res.text()}`);
  const { audioContent } = (await res.json()) as { audioContent: string };
  const audio = Buffer.from(audioContent, "base64");

  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(file, audio);
  return audio;
}
