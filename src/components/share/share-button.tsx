"use client";

import { useState } from "react";
import { Share } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ShareSheet, type ShareSheetProps } from "./share-sheet";

type Target = DistributiveOmit<ShareSheetProps, "open" | "onOpenChange">;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/**
 * A share action with its own sheet, for mounting anywhere in one line:
 *
 *   <ShareButton target={{ kind: "workout", workout }} />                      // icon button
 *   <ShareButton target={{ kind: "score", scores }} label="Share score" text />  // text button
 */
export function ShareButton({
  target,
  label,
  text = false,
  variant = "secondary",
  size,
  className,
}: {
  target: Target;
  /** Accessible name (icon) or button text. Default "Share". */
  label?: string;
  /** A text button instead of an icon button. */
  text?: boolean;
  variant?: "secondary" | "ghost";
  size?: ButtonProps["size"];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // The sheet mounts on first open and then stays (so it can animate closed): a list with a
  // share button per row (records) does not build a sheet for every row up front.
  const [mounted, setMounted] = useState(false);
  const name = label ?? "Share";
  const show = () => {
    setMounted(true);
    setOpen(true);
  };
  return (
    <>
      {text ? (
        <Button
          variant={variant}
          size={size}
          leadingIcon={<Share aria-hidden />}
          onClick={show}
          className={className}
        >
          {name}
        </Button>
      ) : (
        <IconButton
          label={name}
          icon={<Share />}
          variant={variant === "secondary" ? "ghost" : variant}
          onClick={show}
          className={className}
        />
      )}
      {mounted ? <ShareSheet {...(target as ShareSheetProps)} open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
