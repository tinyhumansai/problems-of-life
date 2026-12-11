import type { Dictionary } from "@/shared/i18n/dictionaries";

// ponytail: layout only; the table is always empty. Fill it from merged answers and the judge's
// verdicts on GitHub once there are some, and from Neil's designs for badges and bounties.
export function Leaderboard({ copy }: { copy: Dictionary["leaderboard"] }) {
  const columns = [copy.columns.rank, copy.columns.who, copy.columns.proved, copy.columns.refuted, copy.columns.answers];
  return (
    <div className="pt-10">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">{copy.title}</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">{copy.lede}</p>

      <div className="mt-12 grid grid-cols-1 gap-14 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left">
            <thead className="border-b-2 border-ink text-sm">
              <tr>
                {columns.map((column, i) => (
                  <th key={column} scope="col" className={`py-3 pe-4 font-semibold ${i > 1 ? "text-end" : ""}`}>{column}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line">
                <td colSpan={columns.length} className="py-10 text-muted">{copy.empty}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <aside className="space-y-8">
          <section>
            <h2 className="font-display text-2xl font-extrabold">{copy.rules.title}</h2>
            <ul className="mt-4 list-disc space-y-2 ps-5">
              {copy.rules.items.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </section>
          <p className="border-s-4 border-litmus bg-litmus-soft p-4 text-sm">{copy.note}</p>
        </aside>
      </div>
    </div>
  );
}
