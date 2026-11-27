/**
 * A deliberately small Markdown subset for coach answers: paragraphs, bullet and numbered lists,
 * headings (rendered as a bold line), **bold**, *italic* and `code`. Output is a plain data tree
 * that React renders as elements, so model text can never become HTML. Unfinished syntax while
 * streaming (a lone `**`) simply shows as text.
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; text: string };

export type Block =
  | { type: "p"; lines: Inline[][] }
  | { type: "h"; children: Inline[] }
  | { type: "ul"; items: Inline[][] }
  | { type: "ol"; start: number; items: Inline[][] };

const INLINE = /(\*\*([^*\n]+?)\*\*|__([^_\n]+?)__|`([^`\n]+?)`|(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])|(?<![\w_])_(?!\s)([^_\n]+?)(?<!\s)_(?![\w_]))/;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let rest = text;
  while (rest.length > 0) {
    const m = INLINE.exec(rest);
    if (!m || m.index === undefined) {
      out.push({ type: "text", text: rest });
      break;
    }
    if (m.index > 0) out.push({ type: "text", text: rest.slice(0, m.index) });
    const [, , bold, bold2, code, em, em2] = m;
    if (bold !== undefined || bold2 !== undefined) out.push({ type: "strong", children: parseInline(bold ?? bold2 ?? "") });
    else if (code !== undefined) out.push({ type: "code", text: code });
    else out.push({ type: "em", children: parseInline(em ?? em2 ?? "") });
    rest = rest.slice(m.index + m[0].length);
  }
  // Merge adjacent text runs.
  return out.reduce<Inline[]>((acc, node) => {
    const last = acc[acc.length - 1];
    if (node.type === "text" && last?.type === "text") last.text += node.text;
    else acc.push(node);
    return acc;
  }, []);
}

const BULLET = /^\s{0,3}[-*•]\s+(.*)$/;
const NUMBER = /^\s{0,3}(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;

export function parseMarkdown(source: string): Block[] {
  const blocks: Block[] = [];
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  let para: Inline[][] | null = null;
  const flush = () => {
    if (para && para.length) blocks.push({ type: "p", lines: para });
    para = null;
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      blocks.push({ type: "h", children: parseInline(h[1]!) });
      continue;
    }
    const b = BULLET.exec(line);
    if (b) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last?.type === "ul") last.items.push(parseInline(b[1]!));
      else blocks.push({ type: "ul", items: [parseInline(b[1]!)] });
      continue;
    }
    const n = NUMBER.exec(line);
    if (n) {
      flush();
      const last = blocks[blocks.length - 1];
      if (last?.type === "ol") last.items.push(parseInline(n[2]!));
      else blocks.push({ type: "ol", start: Number(n[1]), items: [parseInline(n[2]!)] });
      continue;
    }
    // A continuation line indented under a list item joins that item.
    const last = blocks[blocks.length - 1];
    if (!para && /^\s{2,}\S/.test(raw) && (last?.type === "ul" || last?.type === "ol")) {
      const item = last.items[last.items.length - 1]!;
      item.push({ type: "text", text: " " }, ...parseInline(line.trim()));
      continue;
    }
    para ??= [];
    para.push(parseInline(line.trim()));
  }
  flush();
  return blocks;
}

/** Plain text for copying: markers removed, lists kept readable. */
export function toPlainText(source: string): string {
  return source
    .replace(/\*\*([^*\n]+?)\*\*/g, "$1")
    .replace(/__([^_\n]+?)__/g, "$1")
    .replace(/`([^`\n]+?)`/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .trim();
}
