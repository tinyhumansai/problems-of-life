import type { Locale } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { useNow } from "@/shared/time";
import { activityGrid } from "../lib/activity-grid";

type Copy = Dictionary["profile"]["activity"];

const shade = ["bg-activity-0", "bg-activity-1", "bg-activity-2", "bg-activity-3", "bg-activity-4"] as const;

function form(locale: Locale, forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }, count: number) {
  return (forms[new Intl.PluralRules(locale).select(count)] ?? forms.other).replace("{count}", new Intl.NumberFormat(locale).format(count));
}

/**
 * Six months of a person's public work as a grid of days, darker for busier. Each square says its day and
 * count in its title, and the grid as a whole is summed up in words, so colour is never the only signal.
 * No animation.
 */
export function ActivityGrid({ days, copy, locale }: { days: { day: string; count: number }[]; copy: Copy; locale: Locale }) {
  const now = useNow(60 * 60_000);
  const { weeks, total } = activityGrid(days, now);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
  const summary = form(locale, copy.summary, total);
  const titleOf = (day: string, count: number) => {
    const when = date.format(new Date(`${day}T00:00:00Z`));
    return count ? form(locale, copy.day, count).replace("{date}", when) : copy.none.replace("{date}", when);
  };
  return (
    <section className="mt-14" aria-labelledby="profile-activity">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="profile-activity" className="font-display text-2xl font-bold">{copy.title}</h2>
        <p className="text-sm text-muted-foreground" data-activity-summary>{summary}</p>
      </div>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">{copy.lede}</p>
      <div className="mt-4 overflow-x-auto pb-1">
        <div role="img" aria-label={summary} className="grid w-max grid-flow-col grid-rows-7 gap-[3px]">
          {weeks.flatMap((week, w) =>
            week.map((d, i) => (
              <span
                key={d.day}
                title={titleOf(d.day, d.count)}
                data-day={d.day}
                data-level={d.level}
                className={`size-3 rounded-[2px] ${shade[d.level]}`}
                style={w === 0 && i === 0 ? { gridRowStart: new Date(`${d.day}T00:00:00Z`).getUTCDay() + 1 } : undefined}
              />
            )),
          )}
        </div>
      </div>
      {/* The image is one summary to a screen reader; each busy day's date and count is listed here. */}
      <ul className="sr-only" aria-label={copy.title} data-activity-days>
        {weeks.flat().filter((d) => d.count > 0).map((d) => <li key={d.day}>{titleOf(d.day, d.count)}</li>)}
      </ul>
      <p aria-hidden className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
        {copy.less}
        {shade.map((c) => <span key={c} className={`size-3 rounded-[2px] ${c}`} />)}
        {copy.more}
      </p>
    </section>
  );
}
