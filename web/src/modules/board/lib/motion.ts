import type { BoardCardData, BoardData } from "../types";

/** A card moving to another column: long enough to follow with the eye. */
export const travelMs = 600;
/** A card making room in its own column. */
export const slideMs = 350;
/** A card leaving the board fades and folds away in this time, then is removed. */
export const leaveMs = 300;

export const travelEasing = "cubic-bezier(0.22, 1, 0.36, 1)";
export const slideEasing = "cubic-bezier(0.25, 1, 0.5, 1)";

const publishedFrom = (key: string) => (key.startsWith("problem:") ? `proposal:${key.slice("problem:".length)}` : null);

/**
 * The key a card had on the board before: its own, or, for a problem just published, the proposal it was
 * published from (the same id) when that proposal left in the same update. Null when it is new.
 */
export function earlierKey(key: string, before: ReadonlySet<string>, now: ReadonlySet<string>): string | null {
  if (before.has(key)) return key;
  const proposal = publishedFrom(key);
  return proposal && before.has(proposal) && !now.has(proposal) ? proposal : null;
}

/** A card that left the board in an update, drawn a moment longer where it was so it can fade away. */
export interface LeavingCard {
  column: string;
  /** Its place in its column before the update. */
  index: number;
  card: BoardCardData;
}

/**
 * The cards on the first board that are on no column of the second: not moved, gone. A proposal published
 * as a problem moved, so it is not among them. Only columns the second board still has keep a leaving card.
 */
export function leavingOf(before: BoardData, after: BoardData): LeavingCard[] {
  const now = new Set(after.columns.flatMap((column) => column.items.map((card) => card.key)));
  const published = new Set([...now].map(publishedFrom).filter((key): key is string => key !== null));
  const columns = new Set(after.columns.map((column) => column.key));
  const out: LeavingCard[] = [];
  for (const column of before.columns) {
    if (!columns.has(column.key)) continue;
    column.items.forEach((card, index) => {
      if (!now.has(card.key) && !published.has(card.key)) out.push({ column: column.key, index, card });
    });
  }
  return out;
}

/** A column's cards with its leaving ones put back near where they were. */
export function withLeaving(cards: readonly BoardCardData[], leaving: readonly LeavingCard[]): { card: BoardCardData; leaving: boolean }[] {
  const rows = cards.map((card) => ({ card, leaving: false }));
  for (const gone of [...leaving].sort((a, b) => a.index - b.index)) {
    rows.splice(Math.min(gone.index, rows.length), 0, { card: gone.card, leaving: true });
  }
  return rows;
}
