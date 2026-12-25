import { connection } from "next/server";
import { getAiProvider } from "@/server/ai";
import { passwordResetAvailable } from "@/server/auth";
import { getFeatures } from "@/server/env";
import { json } from "@/server/http";

/**
 * `GET /api/features` → `{ accounts, ai, billing, mail }`, from the runtime environment. `ai` is
 * true whenever an AI provider answers: an Anthropic key, or the fake (`CREDO_AI_FAKE=1`, never in
 * production). `mail` is true when a forgotten password can be reset by mail.
 */
export async function GET() {
  // Read the environment at request time, not at build time.
  await connection();
  const features = getFeatures();
  const flags = { ...features, ai: getAiProvider() !== null, mail: passwordResetAvailable() };
  return json(flags, { headers: { "Cache-Control": "no-store" } });
}
