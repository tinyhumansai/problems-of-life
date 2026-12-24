// The profile's activity grid as data: 26 columns of weeks (Sunday at the top, UTC), ending with the
// week of `today`. Days after today are left out. Each day has its count and a shade from 0 to 4.

export const gridWeeks = 26;
const DAY = 86_400_000;

export interface GridDay {
  /** YYYY-MM-DD, UTC. */
  day: string;
  count: number;
  /** 0 for none, then 1 to 4 against the busiest day shown. */
  level: 0 | 1 | 2 | 3 | 4;
}

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The weeks, oldest first, each with up to seven days; and the total over the last 182 days. */
export function activityGrid(days: readonly { day: string; count: number }[], today: number): { weeks: GridDay[][]; total: number } {
  const counts = new Map(days.map((d) => [d.day, d.count]));
  const end = Date.parse(isoDay(today));
  const first = end - (gridWeeks - 1) * 7 * DAY - new Date(end).getUTCDay() * DAY;
  // The total covers the 182 days to today, which can start before the first column; the shades are
  // against the busiest day shown. Both read the days themselves, not the squares.
  const windowStart = isoDay(end - 181 * DAY);
  const shownFrom = isoDay(first);
  const todayDay = isoDay(end);
  let total = 0;
  let peak = 0;
  for (const d of days) {
    if (d.day > todayDay) continue;
    if (d.day >= windowStart) total += d.count;
    if (d.day >= shownFrom) peak = Math.max(peak, d.count);
  }
  const weeks: GridDay[][] = [];
  for (let start = first; start <= end; start += 7 * DAY) {
    const week: GridDay[] = [];
    for (let at = start; at < start + 7 * DAY && at <= end; at += DAY) {
      const day = isoDay(at);
      const count = counts.get(day) ?? 0;
      const level = count === 0 || peak === 0 ? 0 : (Math.max(1, Math.ceil((count / peak) * 4)) as GridDay["level"]);
      week.push({ day, count, level });
    }
    weeks.push(week);
  }
  return { weeks, total };
}
