import type { Dictionary } from "@/shared/i18n/dictionaries";
import { DipRack } from "./DipRack";

export function Hero({ copy }: { copy: Dictionary["landing"]["hero"] }) {
  return (
    <section className="grid grid-cols-1 items-end gap-12 pt-6 pb-16 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:pt-14 md:pb-24">
      <div>
        <h1 className="font-display text-[clamp(2.6rem,6vw,4.75rem)] leading-[1.02] font-extrabold tracking-tight text-balance">
          {copy.title}
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{copy.lede}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="#problems" className="inline-flex min-h-11 items-center rounded-md bg-ink px-5 font-semibold text-paper hover:opacity-90">
            {copy.primary}
          </a>
          <a href="#how" className="inline-flex min-h-11 items-center rounded-md border border-line bg-surface px-5 font-semibold hover:border-litmus">
            {copy.secondary}
          </a>
        </div>
      </div>
      <DipRack label={copy.rackLabel} />
    </section>
  );
}
