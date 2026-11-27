import { accountsDisabled, assertSameOrigin, handle, json, readJson } from "@/server/http";
import { getFeatures } from "@/server/env";
import { enforceRateLimit, RATE_LIMITS } from "@/server/rate-limit";
import { requireUser } from "@/server/session";
import { SYNC_LIMITS, syncForUser } from "@/server/sync";

/** Push-then-pull sync for the signed-in user. Protocol: `src/server/sync.ts`. */
export async function POST(request: Request) {
  return handle(async () => {
    if (!getFeatures().accounts) throw accountsDisabled();
    assertSameOrigin(request);
    const user = await requireUser(request);
    await enforceRateLimit(`sync:${user.id}`, RATE_LIMITS.sync);
    const body = await readJson(request, SYNC_LIMITS.maxBodyBytes);
    return json(await syncForUser(user.id, body));
  });
}
