import { connection } from "next/server";
import { getAiProvider } from "@/server/ai";
import { getFeatures } from "@/server/env";
import { json } from "@/server/http";

/**
 * `GET /api/features` → `{ accounts, ai, billing }`, from the runtime environment. `ai` is true
 * whenever an AI provider answers: an Anthropic key, or the fake (`CREDO_AI_FAKE=1`, never in
 * production).
 */
export async function GET() {
  // Read the environment at request time, not at build time.
  await connection();
  const features = getFeatures();
  return json({ ...features, ai: getAiProvider() !== null }, { headers: { "Cache-Control": "no-store" } });
}
