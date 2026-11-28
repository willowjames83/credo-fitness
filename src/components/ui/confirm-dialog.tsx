"use client";

import { useState, type ReactNode } from "react";
import { AlertDialog } from "@base-ui/react/alert-dialog";
import { cn } from "@/lib/cn";
import { Button } from "./button";

/** The open phone sheet (Vaul drawer) on top, if any. */
function topDrawer(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const drawers = document.querySelectorAll<HTMLElement>('[data-sheet-layer="drawer"]');
  return drawers.length ? drawers[drawers.length - 1]! : null;
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Style the confirm button as destructive. */
  destructive?: boolean;
  /** May return a promise; the button shows a spinner until it settles, then the dialog closes. */
  onConfirm: () => void | Promise<void>;
  /** A quiet extra choice under the buttons (e.g. "Change date" at Finish). It closes the dialog. */
  secondary?: { label: string; onSelect: () => void };
}

/** Modal yes/no question. Focus starts on Cancel so a stray tap never confirms. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  secondary,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  // Over an open phone sheet, render inside it: the sheet keeps focus trapping and outside-tap
  // dismissal to its own DOM, so a dialog anywhere else would close it (or fight it for focus).
  const [host, setHost] = useState<HTMLElement | null>(() => (open ? topDrawer() : null));
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setHost(topDrawer());
  }

  async function confirm() {
    try {
      setBusy(true);
      await onConfirm();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog.Root open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialog.Portal container={host ?? undefined}>
        <AlertDialog.Backdrop
          className={cn(
            "inset-0 z-(--z-dialog) bg-scrim transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
            host ? "absolute rounded-t-sheet" : "fixed",
          )}
        />
        <AlertDialog.Viewport
          data-nested-dialog={host ? "" : undefined}
          className={cn(
            "inset-0 z-(--z-dialog) flex items-center justify-center p-6",
            host ? "absolute" : "fixed",
          )}
        >
          <AlertDialog.Popup className="w-full max-w-[400px] rounded-sheet border border-border bg-surface p-6 text-text shadow-float outline-none transition-[transform,opacity] duration-200 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.96] data-starting-style:opacity-0">
            <AlertDialog.Title className="font-display display-tight text-30 text-text">
              {title}
            </AlertDialog.Title>
            {description ? (
              <AlertDialog.Description className="mt-2 text-15 text-text-2">
                {description}
              </AlertDialog.Description>
            ) : null}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertDialog.Close
                render={<Button variant="secondary" size="lg" className="sm:h-11 sm:text-15" />}
                disabled={busy}
              >
                {cancelLabel}
              </AlertDialog.Close>
              <Button
                variant={destructive ? "danger" : "primary"}
                size="lg"
                className="sm:h-11 sm:text-15"
                loading={busy}
                onClick={confirm}
              >
                {confirmLabel}
              </Button>
            </div>
            {secondary ? (
              <Button
                variant="ghost"
                size="sm"
                block
                className="mt-2 text-text-2"
                disabled={busy}
                onClick={() => {
                  onOpenChange(false);
                  secondary.onSelect();
                }}
              >
                {secondary.label}
              </Button>
            ) : null}
          </AlertDialog.Popup>
        </AlertDialog.Viewport>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
