import type { Dictionary } from "@/shared/i18n/dictionaries";

// One strip per step, so the sequence reads as the strip being used: blank, wet, tested, read.
const stripAt = [
  { fill: "bg-litmus", height: "0%" },
  { fill: "bg-litmus", height: "45%" },
  { fill: "bg-litmus", height: "100%" },
  { fill: "bg-[linear-gradient(to_right,var(--proved)_50%,var(--refuted)_50%)]", height: "100%" },
];

export function HowItWorks({ copy }: { copy: Dictionary["landing"]["how"] }) {
  return (
    <section id="how" className="scroll-mt-20 border-t border-line py-16 md:py-24">
      <h2 className="font-display text-4xl font-extrabold tracking-tight text-balance">{copy.title}</h2>
      <p className="mt-4 max-w-2xl text-lg text-muted">{copy.lede}</p>
      <ol className="mt-12 grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-4">
        {copy.steps.map((step, i) => (
          <li key={step.title} className="flex gap-4">
            <span aria-hidden="true" className="relative block h-24 w-5 shrink-0 overflow-hidden rounded-t-sm bg-litmus-soft ring-1 ring-line">
              <span className={`absolute inset-x-0 bottom-0 ${stripAt[i].fill}`} style={{ height: stripAt[i].height }} />
            </span>
            <div>
              <p className="font-display text-sm font-extrabold text-litmus">{i + 1}</p>
              <h3 className="mt-1 text-lg font-semibold">{step.title}</h3>
              <p className="mt-2 text-muted">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
