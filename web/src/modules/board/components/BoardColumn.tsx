import { type Locale } from "@/shared/i18n";
import { arrivalId } from "../lib/board";
import { type LeavingCard, withLeaving } from "../lib/motion";
import type { BoardCardData, BoardColumnData, BoardCopy, ColumnKey, StageCopy, TopicCopy } from "../types";
import { BoardCard } from "./BoardCard";

/** The dot beside a column's name: the same hues as the status badges. The name always says it too. */
const dots: Record<ColumnKey, string> = {
  proposed: "bg-muted-foreground",
  stating: "bg-litmus",
  open: "bg-litmus",
  checking: "bg-proved",
  proved: "bg-proved",
  not_proved: "bg-refuted",
  rejected: "bg-muted-foreground/60",
};

interface BoardColumnProps {
  column: BoardColumnData & { key: ColumnKey };
  /** The cards to draw: the column's own, or the ones the search left. */
  cards: readonly BoardCardData[];
  /** Cards that just left the board from this column: drawn a moment longer, fading. */
  leaving?: readonly LeavingCard[];
  filtered: boolean;
  /** How the count moved since the last update, or undefined. */
  delta: number | undefined;
  arrived: ReadonlySet<string>;
  copy: BoardCopy;
  stages: StageCopy;
  topics: TopicCopy;
  locale: Locale;
  now: number;
  reduced: boolean;
}

/** One stage: its name, how many are in it and how that moved, then its newest cards. */
export function BoardColumn({ column, cards, leaving = [], filtered, delta, arrived, copy, stages, topics, locale, now, reduced }: BoardColumnProps) {
  const number = new Intl.NumberFormat(locale);
  const count = column.countAtLeast ? copy.atLeast.replace("{count}", number.format(column.count)) : number.format(column.count);
  const headingId = `board-column-${column.key}`;
  const rows = withLeaving(cards, leaving);
  return (
    <section
      aria-labelledby={headingId}
      data-column={column.key}
      className="flex w-[calc(100vw-2.5rem)] shrink-0 snap-start flex-col sm:w-[19rem]"
    >
      <header className="rounded-lg border border-line bg-band/95 px-3 py-2.5 backdrop-blur">
        <div className="flex items-center gap-2">
          <span aria-hidden className={`size-2 shrink-0 rounded-full ${dots[column.key]}`} />
          <h2 id={headingId} className="font-display text-base font-bold tracking-tight text-ink">{copy.columns[column.key]}</h2>
          {delta ? (
            <span data-delta className={`font-mono text-xs font-semibold tabular-nums ${delta > 0 ? "text-proved" : "text-muted-foreground"}`}>
              <span aria-hidden>{(delta > 0 ? copy.delta.up : copy.delta.down).replace("{count}", number.format(Math.abs(delta)))}</span>
              <span className="sr-only">{copy.delta.label.replace("{count}", (delta > 0 ? "+" : "−") + number.format(Math.abs(delta)))}</span>
            </span>
          ) : null}
          <span key={column.count} data-count className={`${delta ? "board-tick " : ""}ms-auto rounded-md bg-paper px-2 py-0.5 font-mono text-xs text-ink tabular-nums`} title={copy.count.replace("{count}", count)}>
            {count}
          </span>
        </div>
        <p className="mt-1 text-xs leading-snug text-muted-foreground">{copy.about[column.key]}</p>
      </header>
      {rows.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-muted-foreground">
          {filtered ? copy.emptyFiltered : copy.empty}
        </p>
      ) : (
        <ol className="mt-3 flex flex-col gap-3">
          {rows.map(({ card, leaving: gone }) => (
            <BoardCard
              key={card.key}
              leaving={gone}
              card={card}
              column={column.key}
              copy={copy}
              stages={stages}
              topics={topics}
              locale={locale}
              now={now}
              arrived={!gone && arrived.has(arrivalId(column.key, card))}
              reduced={reduced}
            />
          ))}
        </ol>
      )}
    </section>
  );
}
