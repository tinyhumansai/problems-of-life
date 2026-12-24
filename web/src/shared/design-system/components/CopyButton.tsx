import { useEffect, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { Button } from "../ui/button";

interface CopyButtonProps {
  text: string;
  labels: { copy: string; copied: string; failed: string };
  /**
   * An icon instead of the word, for a tight row: the copy icon turns into a tick for two seconds, and
   * what happened is said to screen readers only. The button's name stays the copy label.
   */
  compact?: boolean;
}

/** How long the compact button shows its tick. */
export const copiedMs = 2_000;

export function CopyButton({ text, labels, compact = false }: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  // Counts the attempts, so a second copy while the tick still shows restarts its two seconds.
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!compact || state === "idle") return;
    const timer = setTimeout(() => setState("idle"), copiedMs);
    return () => clearTimeout(timer);
  }, [compact, state, attempt]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setAttempt((n) => n + 1);
  };
  const said = state === "copied" ? labels.copied : state === "failed" ? labels.failed : "";

  if (compact) {
    return (
      <span className="inline-flex shrink-0">
        {/* A failure shows a cross and says why on hover, as well as to screen readers. */}
        <Button variant="ghost" size="icon" className="size-8 text-muted-foreground hover:text-ink" aria-label={labels.copy} title={state === "failed" ? labels.failed : labels.copy} onClick={copy}>
          {state === "copied" ? <Check aria-hidden size={15} className="text-proved" /> : state === "failed" ? <X aria-hidden size={15} className="text-refuted" data-copy-failed /> : <Copy aria-hidden size={15} />}
        </Button>
        <span aria-live="polite" className="sr-only">{said}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-3">
      <Button variant="outline" size="sm" className="font-semibold" onClick={copy}>
        {labels.copy}
      </Button>
      <span aria-live="polite" className="text-sm text-muted-foreground">{said}</span>
    </span>
  );
}
