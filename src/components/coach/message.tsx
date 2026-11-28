"use client";

import { memo, useMemo, type ReactNode } from "react";
import { Copy, RotateCcw } from "lucide-react";
import { CredoMark } from "@/components/app/credo-mark";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { parseMarkdown, toPlainText, type Block, type Inline } from "./markdown";

const Caret = () => (
  <span
    aria-hidden
    className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.18em] bg-ember motion-safe:animate-pulse"
  />
);

/** Mark the end of the text so the streaming caret follows the last word. */
function withCaret(blocks: Block[]): Block[] {
  const last = blocks[blocks.length - 1];
  const caret: Inline = { type: "text", text: "\u2063caret" };
  if (!last) return [{ type: "p", lines: [[caret]] }];
  if (last.type === "p") last.lines[last.lines.length - 1]!.push(caret);
  else if (last.type === "h") last.children.push(caret);
  else last.items[last.items.length - 1]!.push(caret);
  return blocks;
}

function renderInline(nodes: Inline[], key = ""): ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}${i}`;
    switch (n.type) {
      case "text":
        return n.text === "\u2063caret" ? <Caret key={k} /> : n.text;
      case "strong":
        return (
          <strong key={k} className="font-semibold text-text">
            {renderInline(n.children, `${k}-`)}
          </strong>
        );
      case "em":
        return <em key={k}>{renderInline(n.children, `${k}-`)}</em>;
      case "code":
        return (
          <code key={k} className="rounded-[5px] bg-surface-2 px-1 py-px font-mono text-[0.9em]">
            {n.text}
          </code>
        );
    }
  });
}

function renderBlock(block: Block, i: number): ReactNode {
  switch (block.type) {
    case "p":
      return (
        <p key={i}>
          {block.lines.map((line, j) => (
            <span key={j}>
              {j > 0 ? <br /> : null}
              {renderInline(line, `${i}-${j}-`)}
            </span>
          ))}
        </p>
      );
    case "h":
      return (
        <p key={i} className="font-semibold text-text">
          {renderInline(block.children, `${i}-`)}
        </p>
      );
    case "ul":
      return (
        <ul key={i} className="flex flex-col gap-1.5 pl-1">
          {block.items.map((item, j) => (
            <li key={j} className="relative pl-4 before:absolute before:top-[0.7em] before:left-0 before:size-1.5 before:rounded-full before:bg-text-3">
              {renderInline(item, `${i}-${j}-`)}
            </li>
          ))}
        </ul>
      );
    case "ol":
      return (
        <ol key={i} className="flex flex-col gap-1.5 pl-1">
          {block.items.map((item, j) => (
            <li key={j} className="flex gap-2.5">
              <span aria-hidden className="w-4 shrink-0 text-right font-mono text-[0.88em] leading-[1.75] text-text-3">
                {block.start + j}
              </span>
              <span className="min-w-0">{renderInline(item, `${i}-${j}-`)}</span>
            </li>
          ))}
        </ol>
      );
  }
}

/** Safe, lightly formatted coach text. */
export const CoachText = memo(function CoachText({ text, streaming }: { text: string; streaming?: boolean }) {
  const blocks = useMemo(() => (streaming ? withCaret(parseMarkdown(text)) : parseMarkdown(text)), [text, streaming]);
  return (
    <div className="flex flex-col gap-3 text-16 leading-[1.6] text-text [overflow-wrap:anywhere]">
      {blocks.map(renderBlock)}
    </div>
  );
});

export function UserBubble({ text }: { text: string }) {
  return (
    <div className="flex justify-end pl-10">
      <p className="max-w-full rounded-[20px] rounded-br-[6px] bg-text px-4 py-2.5 text-16 leading-[1.45] whitespace-pre-wrap text-bg [overflow-wrap:anywhere]">
        {text}
      </p>
    </div>
  );
}

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(toPlainText(text));
    toast({ title: "Copied", type: "success", timeout: 1800 });
  } catch {
    toast({ title: "Couldn't copy", description: "Your browser blocked the clipboard.", type: "error" });
  }
}

export function CoachReply({
  text,
  streaming,
  onRetry,
}: {
  text: string;
  streaming?: boolean;
  onRetry?: () => void;
}) {
  return (
    <article className="flex flex-col gap-2 pr-2" aria-label="Coach" aria-busy={streaming || undefined}>
      <div className="flex items-center gap-2">
        <CredoMark size={16} />
        <span className="label-caps text-text-3">Coach</span>
      </div>
      <CoachText text={text} streaming={streaming} />
      {!streaming && text ? (
        <div className="-ml-2 flex gap-1">
          <Button variant="ghost" size="sm" className="text-text-3" leadingIcon={<Copy aria-hidden />} onClick={() => void copy(text)}>
            Copy
          </Button>
          {onRetry ? (
            <Button variant="ghost" size="sm" className="text-text-3" leadingIcon={<RotateCcw aria-hidden />} onClick={onRetry}>
              Ask again
            </Button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

/** Waiting for the first words. */
export function Thinking() {
  return (
    <div className="flex items-center gap-2" role="status" aria-label="The coach is thinking">
      <CredoMark size={16} className="motion-safe:animate-[spin_2.4s_linear_infinite]" />
      <span className="text-15 text-text-3">Looking at your numbers…</span>
    </div>
  );
}

export function ReplyError({ message, onRetry, retryable }: { message: string; onRetry?: () => void; retryable: boolean }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-card border border-border bg-surface px-4 py-3">
      <p className="text-15 text-text-2">{message}</p>
      {retryable && onRetry ? (
        <Button size="sm" variant="secondary" leadingIcon={<RotateCcw aria-hidden />} onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}

export function DayDivider({ label }: { label: string }) {
  return (
    <div className="flex justify-center py-1">
      <span className="label-caps text-text-3">{label}</span>
    </div>
  );
}

