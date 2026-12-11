import type { Dictionary } from "@/shared/i18n/dictionaries";

export function PassMeans({ copy }: { copy: Dictionary["landing"]["pass"] }) {
  const column = (title: string, items: string[], tone: "proved" | "refuted") => (
    <div className={`border-t-4 pt-5 ${tone === "proved" ? "border-proved" : "border-refuted"}`}>
      <h3 className={`text-lg font-semibold ${tone === "proved" ? "text-proved" : "text-refuted"}`}>{title}</h3>
      <ul className="mt-4 space-y-3">
        {items.map((item) => (
          <li key={item} className="max-w-prose">{item}</li>
        ))}
      </ul>
    </div>
  );
  return (
    <section className="border-t border-line py-16 md:py-24">
      <h2 className="font-display text-4xl font-extrabold tracking-tight">{copy.title}</h2>
      <div className="mt-10 grid grid-cols-1 gap-10 md:grid-cols-2">
        {column(copy.proves, copy.provesItems, "proved")}
        {column(copy.notTitle, copy.notItems, "refuted")}
      </div>
    </section>
  );
}
