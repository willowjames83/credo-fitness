"use client";

import { useRef } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { signOutRequest } from "@/data/sync/auth-client";
import { resolveAccountConflict, useSyncStatus, type SessionInfo } from "@/data/sync";

/**
 * Shown when someone signs in as a different account than the one this device's data belongs
 * to. Replace = wipe this device and take the signed-in account's data. Cancel = sign out again,
 * leaving the device exactly as it was.
 */
export function AccountConflictDialog({
  session,
  onResolved,
}: {
  session: SessionInfo | null;
  onResolved: (choice: "replace" | "cancel") => void;
}) {
  const status = useSyncStatus();
  const confirmed = useRef(false);
  const owner = status.account?.email || "another account";

  async function replace() {
    if (!session) return;
    confirmed.current = true;
    await resolveAccountConflict("replace", session);
    onResolved("replace");
  }

  async function cancel() {
    if (!session) return;
    await signOutRequest();
    await resolveAccountConflict("cancel", session);
    onResolved("cancel");
  }

  return (
    <ConfirmDialog
      open={session !== null}
      onOpenChange={(open) => {
        if (!open && !confirmed.current) void cancel();
        if (!open) confirmed.current = false;
      }}
      title="This device holds another account's data"
      description={
        <>
          The data here belongs to <strong className="font-semibold text-text">{owner}</strong>. To use{" "}
          <strong className="font-semibold text-text">{session?.email}</strong> on this device, replace it with that
          account&rsquo;s data.
          {status.pending > 0
            ? ` ${status.pending} change${status.pending === 1 ? "" : "s"} on this device ${status.pending === 1 ? "has" : "have"} not synced to ${owner} yet and would be lost.`
            : ` Everything here is already saved in ${owner}'s account.`}{" "}
          Cancel signs you out and leaves this device as it is.
        </>
      }
      confirmLabel="Replace data on this device"
      cancelLabel="Cancel"
      destructive
      onConfirm={replace}
    />
  );
}
