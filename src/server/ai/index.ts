import { getEnv } from "../env";
import { createAnthropicProvider } from "./anthropic";
import { createFakeProvider } from "./fake";
import type { AiProvider } from "./provider";

/**
 * Which AI provider this server uses, resolved at request time (never at import):
 *
 *  - `CREDO_AI_FAKE=1` (ignored when `NODE_ENV=production`) → the deterministic fake (tests,
 *    e2e, demos without a key).
 *  - `ANTHROPIC_API_KEY` set → Claude.
 *  - neither → `null`: AI routes answer 503 `ai_unavailable` and the UI says so.
 */

export type AiMode = "anthropic" | "fake";

export function aiMode(source: Record<string, string | undefined> = process.env): AiMode | null {
  // The fake is for development and tests only: a production server never answers with it.
  if (source.CREDO_AI_FAKE === "1" && source.NODE_ENV !== "production") return "fake";
  return getEnv().ANTHROPIC_API_KEY ? "anthropic" : null;
}

const holder = globalThis as typeof globalThis & {
  __credoAi?: { key: string; provider: AiProvider };
  __credoAiOverride?: AiProvider | null;
};

export function getAiProvider(): AiProvider | null {
  if (holder.__credoAiOverride !== undefined) return holder.__credoAiOverride;
  const mode = aiMode();
  if (!mode) return null;
  const key = mode === "fake" ? "fake" : `anthropic:${getEnv().ANTHROPIC_API_KEY}`;
  if (holder.__credoAi?.key !== key) {
    holder.__credoAi = { key, provider: mode === "fake" ? createFakeProvider() : createAnthropicProvider(getEnv().ANTHROPIC_API_KEY!) };
  }
  return holder.__credoAi.provider;
}

/** Tests: force a provider (`null` = AI off), or `undefined` to go back to the environment. */
export function setAiProviderForTests(provider: AiProvider | null | undefined): void {
  holder.__credoAiOverride = provider;
}

export { AiError, AI_ERROR_MESSAGES, type AiProvider } from "./provider";
