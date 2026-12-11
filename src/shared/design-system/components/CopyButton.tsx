"use client";

import { useState } from "react";

interface CopyButtonProps {
  text: string;
  labels: { copy: string; copied: string; failed: string };
}

export function CopyButton({ text, labels }: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <span className="inline-flex items-center gap-3">
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState("copied");
          } catch {
            setState("failed");
          }
        }}
        className="inline-flex min-h-10 items-center rounded-md border border-line bg-surface px-3 text-sm font-semibold hover:border-litmus"
      >
        {labels.copy}
      </button>
      <span aria-live="polite" className="text-sm text-muted">
        {state === "copied" ? labels.copied : state === "failed" ? labels.failed : ""}
      </span>
    </span>
  );
}
