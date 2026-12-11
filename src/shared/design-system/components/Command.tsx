import { CopyButton } from "./CopyButton";

interface CommandProps {
  command: string;
  labels: { copy: string; copied: string; failed: string };
}

/** A shell command to run, with a copy button. */
export function Command({ command, labels }: CommandProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface p-4">
      <code className="min-w-0 font-mono text-sm [overflow-wrap:anywhere] sm:text-base">$ {command}</code>
      <CopyButton text={command} labels={labels} />
    </div>
  );
}
