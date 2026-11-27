import { connection } from "next/server";
import { getFeatures } from "@/server/env";
import { json } from "@/server/http";

/** `GET /api/features` → `{ accounts, ai, billing }`, from the runtime environment. */
export async function GET() {
  // Read the environment at request time, not at build time.
  await connection();
  return json(getFeatures(), { headers: { "Cache-Control": "no-store" } });
}
