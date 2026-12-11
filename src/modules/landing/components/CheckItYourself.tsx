import type { Dictionary } from "@/shared/i18n/dictionaries";
import { checkCommand, errorOutput, okOutput, verifierUrl } from "../lib/verifier-example";
import { Command } from "@/shared/design-system";

export function CheckItYourself({ copy }: { copy: Dictionary["landing"]["check"] }) {
  return (
    <section className="border-t border-line py-16 md:py-24">
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div>
          <h2 className="font-display text-4xl font-extrabold tracking-tight text-balance">{copy.title}</h2>
          <p className="mt-4 text-lg text-muted">{copy.lede}</p>
          <p className="mt-4 text-muted">
            <a href={verifierUrl} className="text-proved underline underline-offset-4">litmas</a>{" "}
            {copy.library}
          </p>
        </div>
        <div className="space-y-4">
          <Command command={checkCommand} labels={{ copy: copy.copy, copied: copy.copied, failed: copy.copyFailed }} />
          <figure className="border-s-4 border-proved bg-proved-soft p-4">
            <figcaption className="text-sm font-semibold text-proved">{copy.ok}</figcaption>
            <pre className="mt-2 overflow-x-auto font-mono text-sm">{okOutput}</pre>
          </figure>
          <figure className="border-s-4 border-refuted bg-refuted-soft p-4">
            <figcaption className="text-sm font-semibold text-refuted">{copy.error}</figcaption>
            <pre className="mt-2 overflow-x-auto font-mono text-sm">{errorOutput}</pre>
          </figure>
        </div>
      </div>
    </section>
  );
}
