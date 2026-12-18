// The problems as rows of a table, not cards: one line each, so a page of 25 fits on a screen and the
// numbers line up. With `vote`, each row starts with its upvote, which carries the count, so there is no
// votes column. Then the title and a line of chips: the status in words, then topic,
// field and kind. On a phone the number columns fold into that line.

import { Link } from "react-router";
import { VoteButton, type VoteCopy } from "@/modules/votes";
import { formatCents } from "@/shared/api";
import { Skeleton } from "@/shared/design-system";
import type { Locale } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import type { CatalogRow, RowStatus } from "../lib/catalog";
import { localePath } from "@/shared/i18n";
import { useNow } from "@/shared/time";

/** A problem listed within this many days gets "New this week". */
const NEW_DAYS = 7;

export type CatalogCopy = Dictionary["problems"]["catalog"];

interface ProblemTableProps {
  rows: CatalogRow[];
  copy: CatalogCopy;
  topics: Record<string, string>;
  locale: Locale;
  /** A parent's title, for "Piece of …". */
  titleOf: (id: string) => string;
  /** False while the API's numbers are not in: the number columns then show a dash. */
  live: boolean;
  /**
   * The numbers are on their way: `numbers` (answers and bounty) and `votes` (the upvote's count) each
   * show a shimmering placeholder in their place instead of a number that would then change.
   */
  /**
   * What is still loading. `rows`: draw that many placeholder rows instead of the rows, while the order is
   * not final (proposed problems and the live sorts come with the ranking).
   */
  pending?: { numbers?: boolean; votes?: boolean; rows?: number };
  /** Fewer columns, for short lists inside other pages (the dashboard, the join guide). */
  compact?: boolean;
  /** An upvote at the start of every row. Its count replaces the votes column. */
  vote?: { copy: VoteCopy; loginHref: string; voted: ReadonlySet<string> };
}

export const problemHref = (locale: Locale, row: Pick<CatalogRow, "id" | "source">): string =>
  row.source === "proposed" ? localePath(locale, `/problems/proposed/${row.id}`) : localePath(locale, `/problems/${row.id}`);

export function ProblemTable({ rows, copy, topics, locale, titleOf, live, pending = {}, compact = false, vote }: ProblemTableProps) {
  const number = new Intl.NumberFormat(locale);
  const now = useNow(60_000);
  const isNew = (row: CatalogRow) => !!row.createdAt && now - Date.parse(row.createdAt) < NEW_DAYS * 86_400_000;
  const count = (n: number) => (pending.numbers ? <Skeleton inline className="h-4 w-6" /> : live ? number.format(n) : "—");
  const voteCount = (n: number) => (pending.votes ? <Skeleton inline className="h-4 w-6" /> : live ? number.format(n) : "—");
  const money = (cents: number) =>
    pending.numbers ? <Skeleton inline className="h-4 w-14" /> : !live ? "—" : cents > 0 ? formatCents(cents, locale) : "—";
  const head = "py-3 pe-4 text-xs font-semibold tracking-wide text-muted-foreground uppercase";
  const numbers = compact ? "hidden" : "hidden md:table-cell";

  return (
    <table className="w-full table-fixed border-collapse text-start">
      <thead className="border-b border-line">
        <tr>
          {vote && (
            <th scope="col" className={`${head} w-16 ps-3 text-center sm:w-20 sm:ps-4`}>
              <span className="sr-only">{copy.columns.votes}</span>
            </th>
          )}
          <th scope="col" className={`${head} text-start ${vote ? "" : "ps-3 sm:ps-4"}`}>{copy.columns.problem}</th>
          <th scope="col" className={`${head} ${numbers} w-24 text-end`}>{copy.columns.answers}</th>
          {!vote && <th scope="col" className={`${head} ${numbers} w-20 text-end`}>{copy.columns.votes}</th>}
          <th scope="col" className={`${head} ${numbers} w-32 pe-3 text-end sm:pe-4`}>{copy.columns.bounty}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {Array.from({ length: pending.rows ?? 0 }, (_, i) => (
          <tr key={i} data-placeholder-row className="align-top">
            {vote && (
              <td className="py-3 ps-3 pe-2 text-center sm:ps-4">
                <Skeleton className="mx-auto size-11" />
              </td>
            )}
            <td className={`min-w-0 py-3 pe-4 ${vote ? "" : "ps-3 sm:ps-4"}`}>
              <div className="min-w-0">
                <Skeleton className={`mt-1 h-4 ${["w-3/5", "w-4/5", "w-1/2"][i % 3]}`} />
                <div className="mt-2.5 flex gap-1.5">
                  <Skeleton className="h-5 w-20 rounded-full" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
                {!compact && <Skeleton className="mt-2.5 h-3.5 w-11/12 max-sm:hidden" />}
              </div>
            </td>
            <td className={`${numbers} py-3 pe-4 text-end`}>
              <Skeleton inline className="h-4 w-6" />
            </td>
            {!vote && (
              <td className={`${numbers} py-3 pe-4 text-end`}>
                <Skeleton inline className="h-4 w-6" />
              </td>
            )}
            <td className={`${numbers} py-3 pe-3 text-end sm:pe-4`}>
              <Skeleton inline className="h-4 w-14" />
            </td>
          </tr>
        ))}
        {!pending.rows && rows.map((row) => {
          const showSummary = !compact && row.summary && !row.summary.startsWith(row.title.replace(/[….]+$/, "").slice(0, 40));
          return (
            <tr key={row.id} className="group align-top hover:bg-band/60">
              {vote && (
                <td className="py-3 ps-3 pe-2 text-center sm:ps-4">
                  {/* Remounted when the count or this account's vote arrives, as VoteButton asks. Until the
                      count is in, a placeholder of the button's size holds its place. */}
                  {pending.votes ? (
                    <Skeleton className="mx-auto size-11" />
                  ) : (
                    <VoteButton
                      key={`${row.id}:${row.votes}:${vote.voted.has(row.id)}`}
                      target="problem"
                      id={row.id}
                      votes={row.votes}
                      voted={vote.voted.has(row.id)}
                      copy={vote.copy}
                      loginHref={vote.loginHref}
                    />
                  )}
                </td>
              )}
              <td className={`min-w-0 py-3 pe-4 ${vote ? "" : "ps-3 sm:ps-4"}`}>
                <div className="min-w-0">
                    <Link to={problemHref(locale, row)} className="font-semibold text-balance group-hover:underline group-hover:underline-offset-4">
                      {row.title}
                    </Link>
                    <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <Chip tone={row.status}>{copy.statuses[row.status]}</Chip>
                      {row.topic && <Chip>{topics[row.topic] ?? row.topic}</Chip>}
                      {row.field && <Chip>{row.field}</Chip>}
                      {row.reach && <Chip>{copy.reachBadge.replace("{range}", copy.reaches[row.reach])}</Chip>}
                      {row.test && <Chip>{copy.test}</Chip>}
                      {row.source === "proposed" && <Chip>{copy.proposed}</Chip>}
                      {isNew(row) && <Chip>{copy.newThisWeek}</Chip>}
                      {row.parent && <span className="ms-1">{copy.pieceOf.replace("{title}", titleOf(row.parent))}</span>}
                      {row.pieces.total > 0 && (
                        <span className="ms-1 font-semibold text-litmus">
                          {copy.pieces.replace("{proved}", String(row.pieces.proved)).replace("{total}", String(row.pieces.total))}
                        </span>
                      )}
                      {/* The numbers, folded under the title where their columns are hidden. */}
                      {live && !pending.numbers && (
                        <span className={`ms-1 ${compact ? "" : "md:hidden"}`}>
                          {copy.columns.answers} {count(row.answers)}
                          {!vote && <> · {copy.columns.votes} {voteCount(row.votes)}</>}
                          {row.bountyCents > 0 && <span className="font-semibold text-proved"> · {money(row.bountyCents)}</span>}
                        </span>
                      )}
                      {pending.numbers && <Skeleton inline className={`ms-1 h-3 w-20 ${compact ? "" : "md:hidden"}`} />}
                    </p>
                    {showSummary && <p className="mt-1.5 truncate text-sm text-muted-foreground max-sm:hidden">{row.summary}</p>}
                </div>
              </td>
              <td className={`${numbers} py-3 pe-4 text-end tabular-nums`}>{count(row.answers)}</td>
              {!vote && <td className={`${numbers} py-3 pe-4 text-end tabular-nums`}>{voteCount(row.votes)}</td>}
              <td className={`${numbers} py-3 pe-3 text-end font-semibold sm:pe-4 tabular-nums ${row.bountyCents > 0 ? "text-proved" : "text-muted-foreground"}`}>
                {money(row.bountyCents)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const chipTones: Record<RowStatus, string> = {
  open: "border-litmus/40 bg-litmus-soft text-litmus",
  proved: "border-proved/40 bg-proved-soft text-proved",
  refuted: "border-refuted/40 bg-refuted-soft text-refuted",
  stated: "border-dashed border-muted-foreground/60 text-muted-foreground",
};

/** A small label in the row's line of facts: the status (coloured), then topic, field and kind (plain). */
function Chip({ tone, children }: { tone?: RowStatus; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex max-w-full items-center truncate rounded-full border px-2 py-0.5 leading-4 font-medium whitespace-nowrap ${
        tone ? `font-semibold ${chipTones[tone]}` : "border-line bg-band text-muted-foreground"
      }`}
    >
      {children}
    </span>
  );
}
