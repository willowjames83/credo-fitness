# `src/data/sync` — sync client (browser only)

```tsx
import { useSyncStatus, syncNow } from "@/data/sync";
const { state, lastSyncedAt, pending, rejected, error, account, conflict } = useSyncStatus();
// state: "disabled" | "signed_out" | "idle" | "syncing" | "error" | "offline"
await syncNow();
```

- `<SyncRunner />` (mounted in `src/app/app/layout.tsx`) starts the engine: a cycle on start,
  ~1.5 s after local writes (it watches the `dirty` table), on `online`, on focus/visibility, and
  every 4 minutes while visible. Failures back off 5 s → 5 min with jitter.
- A cycle pushes dirty records (≤ 500 per request, pre-validated with `src/data/schemas.ts`;
  invalid versions are set aside and counted in `rejected` until edited), then pulls pages after
  the cursor (`meta.syncCursor`) via `applyRemote`. `markClean` only clears rows unchanged since
  the push. One cycle at a time per browser (Web Locks).
- Server reset: when the server answers `cursorReset: true` (our cursor is beyond anything the
  account has stored, e.g. its database was restored), that page already starts from zero; after
  the cycle the engine marks every local record dirty and runs again, so nothing stays stranded.
- Sign-in flow: `notifySignedIn({ userId, email })` → `"ok"` (guest data adopted: everything is
  pushed and merged by LWW) or `"conflict"` when this device's data belongs to another account
  (`meta.syncUserId`). Then `resolveAccountConflict("replace" | "cancel", session)`.
  `notifySignedOut()` stops syncing and resets the cursor, keeping local data.
  `notifyAccountDeleted({ wipeLocal })`. Every push carries the owner id; the server answers 409
  for any other session.
- Account calls without React: `src/data/sync/auth-client.ts` (`signIn`, `signUp`,
  `signOutRequest`, `getSession`, `changePassword`, `deleteAccountRequest`).
- `engine.ts` is dependency-injected (`createSyncEngine({ transport, loadFeatures, … })`) and
  unit tested in `engine.test.ts` with a fake server.
