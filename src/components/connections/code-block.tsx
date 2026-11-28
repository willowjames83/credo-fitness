"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { copyText } from "./api";

/** A copy-ready snippet: monospace, wraps on phones, one-tap copy. */
export function CodeBlock({ code, label, className }: { code: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (await copyText(code)) {
      setCopied(true);
      toast({ title: "Copied", type: "success", timeout: 2_000 });
      setTimeout(() => setCopied(false), 2_000);
    } else {
      toast({ title: "Couldn't copy", description: "Select the text and copy it by hand.", type: "error" });
    }
  }
  return (
    <div className={cn("relative rounded-control border border-border bg-surface-2", className)}>
      <pre
        aria-label={label}
        className="overflow-x-auto px-3.5 py-3 pr-14 font-mono text-13 leading-relaxed whitespace-pre-wrap break-all text-text"
      >
        {code}
      </pre>
      <IconButton
        label={copied ? "Copied" : `Copy ${label}`}
        icon={copied ? <Check /> : <Copy />}
        size="sm"
        onClick={copy}
        className="absolute top-1.5 right-1.5"
      />
    </div>
  );
}
