import { useEffect, useState, type ReactNode } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/design-system";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { parseMarkdown, type Block, type Inline } from "../lib/markdown";

// User text, rendered from parsed data into elements: never innerHTML. A link from a submission is not
// trusted: it is a button, not an anchor, so there is no address to follow without the warning
// (middle click, copy link and "open in new tab" have nothing to act on). The warning opens it after a
// countdown, in a new tab, without the opener or the referrer.
type Open = (href: string) => void;

function inline(nodes: Inline[], open: Open): ReactNode[] {
  return nodes.map((node, i) => {
    switch (node.type) {
      case "text":
        return node.text;
      case "code":
        return <code key={i} className="rounded-sm bg-band px-1 font-mono text-[0.9em] [overflow-wrap:anywhere]">{node.text}</code>;
      case "strong":
        return <strong key={i}>{inline(node.content, open)}</strong>;
      case "em":
        return <em key={i}>{inline(node.content, open)}</em>;
      case "link":
        return (
          <button key={i} type="button" title={node.href} onClick={() => open(node.href)} className="inline cursor-pointer text-start [overflow-wrap:anywhere] text-litmus underline decoration-litmus/40 underline-offset-4 hover:decoration-current">
            {inline(node.content, open)}
          </button>
        );
    }
  });
}

const headings = { 1: "h2", 2: "h3", 3: "h4" } as const;
// Headings get room above them, so each section of a long statement reads as its own part.
const headingSize = { 1: "pt-4 text-2xl", 2: "pt-4 text-xl", 3: "pt-2 text-lg" } as const;

function block(node: Block, key: number, open: Open): ReactNode {
  switch (node.type) {
    case "heading": {
      const Tag = headings[node.level];
      return <Tag key={key} className={`font-display font-bold tracking-tight text-ink ${headingSize[node.level]}`}>{inline(node.content, open)}</Tag>;
    }
    case "paragraph":
      return <p key={key}>{inline(node.content, open)}</p>;
    case "quote":
      return <blockquote key={key} className="border-s-4 border-line ps-4 text-muted-foreground">{inline(node.content, open)}</blockquote>;
    case "list": {
      const List = node.ordered ? "ol" : "ul";
      return (
        <List key={key} className={`space-y-2 ps-5 marker:text-muted-foreground ${node.ordered ? "list-decimal" : "list-disc"}`}>
          {node.items.map((item, i) => <li key={i}>{inline(item, open)}</li>)}
        </List>
      );
    }
    case "code":
      return <pre key={key} className="overflow-x-auto rounded-md border border-line bg-band p-4 font-mono text-sm">{node.text}</pre>;
  }
}

const SECONDS = 3;

/** The confirm button. It exists only while the warning is open, so each opening counts down afresh. */
function ConfirmButton({ href, copy, onClose }: { href: string; copy: Dictionary["proposed"]["link"]; onClose: () => void }) {
  const [left, setLeft] = useState(SECONDS);
  useEffect(() => {
    const timer = setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Button
      disabled={left > 0}
      onClick={() => {
        window.open(href, "_blank", "noopener,noreferrer");
        onClose();
      }}
    >
      {left > 0 ? copy.wait.replace("{seconds}", String(left)) : copy.confirm}
    </Button>
  );
}

/** The warning before an untrusted address opens. Confirm waits out the countdown. */
function LinkWarning({ href, copy, onClose }: { href: string | null; copy: Dictionary["proposed"]["link"]; onClose: () => void }) {
  return (
    <Dialog open={href !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.body}</DialogDescription>
        </DialogHeader>
        <p className="rounded-md bg-band p-3 font-mono text-xs [overflow-wrap:anywhere]">{href}</p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{copy.cancel}</Button>
          {href && <ConfirmButton href={href} copy={copy} onClose={onClose} />}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A submitted problem's body. Headings start at h2, under the page's own h1. */
export function Markdown({ source, copy }: { source: string; copy: Dictionary["proposed"]["link"] }) {
  const [href, setHref] = useState<string | null>(null);
  return (
    <div className="max-w-prose space-y-4 leading-relaxed text-ink/90">
      {parseMarkdown(source).map((node, i) => block(node, i, setHref))}
      <LinkWarning href={href} copy={copy} onClose={() => setHref(null)} />
    </div>
  );
}
