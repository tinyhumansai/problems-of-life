// A small, safe subset of Markdown for what people submit: headings (#, ##, ###), paragraphs, lists,
// quotes, fenced and indented (four spaces or a tab) code, and inline code, bold, italic and http(s) links. It parses to plain data and
// Markdown.tsx turns that into React elements, so HTML in a submission is only ever text: nothing is
// set as innerHTML. Anything outside the subset is shown as written.

export type Inline =
  | { type: "text"; text: string }
  | { type: "code"; text: string }
  | { type: "strong"; content: Inline[] }
  | { type: "em"; content: Inline[] }
  | { type: "link"; href: string; content: Inline[] };

export type Block =
  | { type: "heading"; level: 1 | 2 | 3; content: Inline[] }
  | { type: "paragraph"; content: Inline[] }
  | { type: "quote"; content: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] }
  | { type: "code"; text: string };

const heading = /^(#{1,3})\s+(.*)$/;
const bullet = /^\s*[-*]\s+(.*)$/;
const numbered = /^\s*\d+[.)]\s+(.*)$/;
const quote = /^>\s?(.*)$/;
const fence = /^\s*```/;
/** A line indented four spaces or a tab: code, when it starts a block (formulas set out on their own lines). */
const indented = /^(?: {4}|\t)/;

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  // Gathers the following lines that match `pattern`, by their first capture.
  const run = (pattern: RegExp): string[] => {
    const taken: string[] = [];
    let match: RegExpExecArray | null;
    while (i < lines.length && (match = pattern.exec(lines[i]))) {
      taken.push(match[1]);
      i++;
    }
    return taken;
  };

  // The items of one list. An item runs on over the indented lines under it (a bullet wrapped by
  // hand), and a blank line between items does not end the list when another item follows.
  const listItems = (pattern: RegExp): string[] => {
    const items: string[] = [];
    while (i < lines.length) {
      const match = pattern.exec(lines[i]);
      if (!match) {
        if (!lines[i].trim()) {
          let next = i;
          while (next < lines.length && !lines[next].trim()) next++;
          if (next < lines.length && pattern.test(lines[next])) {
            i = next;
            continue;
          }
          break;
        }
        if (items.length && /^\s+\S/.test(lines[i])) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
          i++;
          continue;
        }
        break;
      }
      items.push(match[1]);
      i++;
    }
    return items;
  };

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (fence.test(line)) {
      i++;
      const code: string[] = [];
      while (i < lines.length && !fence.test(lines[i])) code.push(lines[i++]);
      i++; // the closing fence, if there is one
      blocks.push({ type: "code", text: code.join("\n") });
      continue;
    }
    if (indented.test(line) && !bullet.test(line) && !numbered.test(line)) {
      // The run of indented lines, and blank lines between them, with the common indent taken off.
      const code: string[] = [];
      while (i < lines.length && (indented.test(lines[i]) || (!lines[i].trim() && indented.test(lines[i + 1] ?? "")))) code.push(lines[i++]);
      const cut = Math.min(...code.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)![0].replace(/\t/g, "    ").length));
      blocks.push({ type: "code", text: code.map((l) => l.replace(/\t/g, "    ").slice(cut)).join("\n") });
      continue;
    }
    const h = heading.exec(line);
    if (h) {
      blocks.push({ type: "heading", level: h[1].length as 1 | 2 | 3, content: parseInline(h[2].trim()) });
      i++;
      continue;
    }
    if (bullet.test(line) || numbered.test(line)) {
      const ordered = !bullet.test(line);
      blocks.push({ type: "list", ordered, items: listItems(ordered ? numbered : bullet).map((item) => parseInline(item)) });
      continue;
    }
    if (quote.test(line)) {
      blocks.push({ type: "quote", content: parseInline(run(quote).join(" ").trim()) });
      continue;
    }
    const paragraph: string[] = [];
    while (i < lines.length && lines[i].trim() && !fence.test(lines[i]) && !heading.test(lines[i]) && !bullet.test(lines[i]) && !numbered.test(lines[i]) && !quote.test(lines[i])) {
      paragraph.push(lines[i++].trim());
    }
    blocks.push({ type: "paragraph", content: parseInline(paragraph.join(" ")) });
  }
  return blocks;
}

const isLinkable = (href: string) => /^https?:\/\//i.test(href);
const wordChar = /[\p{L}\p{N}]/u;

export function parseInline(text: string, inLink = false): Inline[] {
  const out: Inline[] = [];
  let buffer = "";
  const flush = () => {
    if (buffer) out.push({ type: "text", text: buffer });
    buffer = "";
  };

  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const char = rest[0];
    let match: RegExpExecArray | null;

    if (char === "\\" && /[\\`*_[\]()#>-]/.test(rest[1] ?? "")) {
      buffer += rest[1];
      i += 2;
      continue;
    }
    if (char === "`" && (match = /^`([^`]+)`/.exec(rest))) {
      flush();
      out.push({ type: "code", text: match[1] });
      i += match[0].length;
      continue;
    }
    if (char === "*" && (match = /^\*\*(?=\S)(.+?)\*\*/.exec(rest))) {
      flush();
      out.push({ type: "strong", content: parseInline(match[1], inLink) });
      i += match[0].length;
      continue;
    }
    const before = text[i - 1] ?? "";
    const italic = char === "*" ? /^\*(?=[^\s*])([^*]+?)\*/ : char === "_" && !wordChar.test(before) ? /^_(?=[^\s_])([^_]+?)_(?![\p{L}\p{N}])/u : null;
    if (italic && (match = italic.exec(rest))) {
      flush();
      out.push({ type: "em", content: parseInline(match[1], inLink) });
      i += match[0].length;
      continue;
    }
    if (char === "[" && (match = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest)) && isLinkable(match[2])) {
      flush();
      out.push({ type: "link", href: match[2], content: parseInline(match[1], true) });
      i += match[0].length;
      continue;
    }
    if (char === "h" && !inLink && !wordChar.test(before) && (match = /^https?:\/\/[^\s<>]+/i.exec(rest))) {
      // A bare address: the punctuation that ends a sentence is not part of it.
      const href = match[0].replace(/[.,;:!?"'\])]+$/, "");
      flush();
      out.push({ type: "link", href, content: [{ type: "text", text: href }] });
      i += href.length;
      continue;
    }
    buffer += char;
    i++;
  }
  flush();
  return out;
}
