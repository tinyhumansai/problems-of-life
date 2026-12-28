import { columnKeys, type BoardCardData, type BoardColumnData, type BoardData, type ColumnKey } from "../types";

/** How often the board asks again while it is in view and not paused. The server keeps an answer 10 s. */
export const boardPollMs = 10_000;
/** Cards a column asks for. */
export const boardLimit = 30;
/** How long a card that just arrived stays outlined. */
export const arrivalMs = 4_000;

export const isColumnKey = (key: string): key is ColumnKey => (columnKeys as readonly string[]).includes(key);

/** The columns the site can name, in the server's order. Unknown keys are skipped, missing ones are simply absent. */
export function knownColumns(board: BoardData): (BoardColumnData & { key: ColumnKey })[] {
  return board.columns.filter((column): column is BoardColumnData & { key: ColumnKey } => isColumnKey(column.key));
}

/** True when the card's title, id, handle or parent title holds every word of the search. */
export function matches(card: BoardCardData, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const text = [card.title, card.id, card.actor?.handle ?? "", card.actor ? `@${card.actor.handle}` : "", card.pieceOf?.title ?? "", card.topic ?? ""].join(" ").toLowerCase();
  return words.every((word) => text.includes(word));
}

/** Each column's count, by key. */
export const countsOf = (board: BoardData | null): Record<string, number> =>
  Object.fromEntries((board?.columns ?? []).map((column) => [column.key, column.count]));

/** How each column's count moved from one answer to the next; a column new in the second answer has no change. */
export function deltasOf(before: Record<string, number> | null, board: BoardData): Record<string, number> {
  if (!before) return {};
  const out: Record<string, number> = {};
  for (const column of board.columns) {
    const was = before[column.key];
    if (was !== undefined && was !== column.count) out[column.key] = column.count - was;
  }
  return out;
}

/** The id of a card's arrival mark: the same thing arriving in another column is new there. */
export const arrivalId = (column: string, card: BoardCardData) => `${column}\u0001${card.key}`;

/** How fast the board moves, from the cards that entered a column in the last hour. */
export function pace(changesLastHour: number): { kind: "rate" | "slow"; count: number } | { kind: "quiet" } {
  if (changesLastHour <= 0) return { kind: "quiet" };
  if (changesLastHour < 60) return { kind: "slow", count: changesLastHour };
  return { kind: "rate", count: Math.round(changesLastHour / 60) };
}

/** "3 sec. ago" under a minute, ticking; past that the site's usual "2 min. ago". */
export function since(at: string, now: number, locale: string): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(at)) / 1000));
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  if (seconds < 60) return format.format(-seconds, "second");
  for (const [unit, size] of [["day", 86_400], ["hour", 3_600], ["minute", 60]] as const) {
    if (seconds >= size) return format.format(-Math.floor(seconds / size), unit);
  }
  return format.format(0, "second");
}

/** A wait as one short unit: "45 sec", "12 min", "3 hr", "4 days". */
export function duration(seconds: number, locale: string): string {
  const unit = seconds < 60 ? "second" : seconds < 3_600 ? "minute" : seconds < 86_400 ? "hour" : "day";
  const size = { second: 1, minute: 60, hour: 3_600, day: 86_400 }[unit];
  return new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 0 }).format(Math.floor(seconds / size));
}

/** An id short enough for a card: problem and proposal ids as they are, long answer ids cut to 12 characters. */
export const shortId = (id: string) => (id.length > 14 ? `${id.slice(0, 12)}…` : id);
