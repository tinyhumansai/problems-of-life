import { ArrowDown, ArrowUp, Wallet } from "lucide-react";
import { shortAddress } from "@/modules/wallet";
import { useLayoutEffect, useMemo, useRef } from "react";
import { Link } from "react-router";
import { AnimatedNumber, Badge, Skeleton, TableBody, TableCell, TableRow } from "@/shared/design-system";
import { useArrivals, useReducedMotion } from "@/shared/time";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { LeaderboardRowsDocument, useQuery, type LeaderboardRowsQuery } from "@/shared/graphql";
import type { LeaderboardResponse, LeaderboardWindow } from "../types";
import { localePath } from "@/shared/i18n";

// Rows of the leaderboard, read from the API in the browser (GraphQL, LeaderboardRows; the leaderboard
// page's own query primes the first one).
// Columns: rank, who, points, proved, refuted, answers sent. Refutations are not checked yet, so that
// column says "—". Points, the TINY boost and the wallet come from servers with wallets (growth plan).

export type LeaderboardSort = "firstProofs" | "points";

interface LeaderboardLiveProps {
  copy: Pick<Dictionary["leaderboard"], "empty" | "unavailable" | "loading" | "formerName" | "boost" | "tiny" | "wallet" | "starMultiplier" | "pointsBreakdown" | "changed" | "rankUp" | "rankDown">;
  columns: number;
  state: State;
  locale: string;
  /** The order and window shown: changing them starts the "changed" marks over. */
  scope?: string;
}

/** The leaderboard as LeaderboardLive and the podium show it: loading, unavailable, or the rows. */
export type LeaderboardState = { kind: "loading" } | { kind: "unavailable" } | { kind: "ready"; data: LeaderboardResponse };
type State = LeaderboardState;

type GraphBoard = NonNullable<LeaderboardRowsQuery["leaderboard"]>;
const opt = <T,>(value: T | null | undefined): T | undefined => value ?? undefined;

/** The GraphQL leaderboard as the REST answer was: no rows is [], and a key REST left out is absent. */
export function leaderboardFromGraph(board: GraphBoard): LeaderboardResponse {
  return {
    rows: (board.rows ?? []).map((r) => ({ ...r, scoringVersion: opt(r.scoringVersion) })),
    scoringVersion: opt(board.scoringVersion),
    starMultiplier: opt(board.starMultiplier),
    starBonusPoints: opt(board.starBonusPoints),
  };
}

/** How often the leaderboard is asked again while the tab is in view. */
export const leaderboardPollMs = 60_000;

/**
 * One order and window of the leaderboard, asked again every minute. With `wait`, it asks nothing yet and
 * stays loading: the leaderboard page waits for its own query, which primes this one.
 */
export function useLeaderboard(sort: LeaderboardSort, window: LeaderboardWindow = "24h", wait = false): State {
  const { state } = useQuery(LeaderboardRowsDocument, wait ? null : { sort, window }, { poll: leaderboardPollMs });
  return useMemo((): State => {
    if (state.kind === "loading") return state;
    if (state.kind === "ready" && state.data.leaderboard) return { kind: "ready", data: leaderboardFromGraph(state.data.leaderboard) };
    return { kind: "unavailable" };
  }, [state]);
}

export function LeaderboardLive({ copy, columns, state, locale, scope = "" }: LeaderboardLiveProps) {
  // A row whose points changed since the last answer is marked for a moment (the key carries the points).
  // Rows move to their new place at once; there is no animated reorder.
  const keyOf = (row: LeaderboardResponse["rows"][number]) => `${row.githubId}:${row.points ?? ""}`;
  const arrived = useArrivals(state.kind === "ready" ? state.data.rows.map(keyOf) : null, undefined, scope);
  const reduced = useReducedMotion();
  const body = useRef<HTMLTableSectionElement>(null);
  useFlip(body, state.kind === "ready" ? state.data.rows.map((r) => r.githubId).join(",") : "", reduced);
  const message = (text: string) => (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={columns} className="py-10 ps-0 whitespace-normal text-muted-foreground">{text}</TableCell>
    </TableRow>
  );
  const bodyClass = "[&_tr:last-child]:border-b";

  if (state.kind === "loading") return <LoadingRows label={copy.loading} className={bodyClass} />;
  if (state.kind === "unavailable") return <TableBody className={bodyClass}>{message(copy.unavailable)}</TableBody>;
  if (!state.data.rows.length) return <TableBody className={bodyClass}>{message(copy.empty)}</TableBody>;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const breakdown = (row: LeaderboardResponse["rows"][number]) =>
    copy.pointsBreakdown
      ?.replace("{proof}", number.format(row.proofPoints ?? 0))
      .replace("{reduction}", number.format(row.reductionPoints ?? 0))
      .replace("{contribution}", number.format(row.contributionPoints ?? 0))
      .replace("{deductions}", number.format(row.pointDeductions ?? 0));
  return (
    <TableBody ref={body} className={bodyClass}>
      {state.data.rows.map((row) => (
        <TableRow key={row.githubId} data-github-id={row.githubId} className={`hover:bg-transparent ${arrived.has(keyOf(row)) ? "arrived" : ""}`}>
          <TableCell className="py-3 ps-0 pe-4 font-mono whitespace-nowrap">
            {row.rank}
            <RankMove change={row.rankChange} copy={copy} />
          </TableCell>
          <TableCell className="py-3 pe-4 font-mono">
            <Link to={localePath(locale, `/u/${encodeURIComponent(row.handle)}`)} className="underline-offset-4 hover:underline">{row.handle}</Link>
            {row.renamed ? <span className="ms-2 font-sans text-muted-foreground">{copy.formerName}</span> : null}
            <span className="ms-2 inline-flex flex-wrap items-center gap-1 align-middle font-sans">
              {row.wallet && (
                <span title={copy.wallet.replace("{address}", shortAddress(row.wallet))} aria-label={copy.wallet.replace("{address}", shortAddress(row.wallet))} role="img" className="text-muted-foreground">
                  <Wallet aria-hidden className="size-4" />
                </span>
              )}
              {row.boost != null && row.boost > 1 && (
                <Badge variant="outline" className="rounded-sm border-litmus/40 text-litmus">{copy.boost.replace("{boost}", number.format(row.boost))}</Badge>
              )}
              {(row.starMultiplier ?? 1) > 1 && (
                <Badge variant="outline" className="rounded-sm">{copy.starMultiplier.replace("{boost}", number.format(row.starMultiplier!))}</Badge>
              )}
              {row.tiny != null && row.tiny > 0 && <Badge variant="outline" className="rounded-sm">{copy.tiny.replace("{amount}", number.format(row.tiny))}</Badge>}
            </span>
          </TableCell>
          <TableCell className="py-3 pe-4 text-end font-semibold tabular-nums">
            {row.points != null ? <AnimatedNumber value={row.points} format={(n) => number.format(n)} /> : "—"}
            {reduced && arrived.has(keyOf(row)) && <Badge variant="outline" className="ms-2 rounded-sm font-normal">{copy.changed}</Badge>}
            {row.scoringVersion ? <p className="text-xs font-normal text-muted-foreground">{breakdown(row)}</p> : null}
          </TableCell>
          <TableCell className="py-3 pe-4 text-end">{row.proved}</TableCell>
          <TableCell className="py-3 pe-4 text-end text-muted-foreground">—</TableCell>
          <TableCell className="py-3 pe-4 text-end">{row.sent}</TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}

/** "▲ 3" beside a rank that moved today, with the words for screen readers. Nothing when it did not move or is unknown. */
function RankMove({ change, copy }: { change: number | null | undefined; copy: Pick<Dictionary["leaderboard"], "rankUp" | "rankDown"> }) {
  if (!change) return null;
  const up = change > 0;
  const label = (up ? copy.rankUp : copy.rankDown).replace("{count}", String(Math.abs(change)));
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span title={label} className={`ms-2 inline-flex items-center gap-0.5 font-sans text-xs ${up ? "text-proved" : "text-muted-foreground"}`} data-rank-change={change}>
      <Icon aria-hidden className="size-3" />
      <span aria-hidden>{Math.abs(change)}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * Rows that change place slide from where they were (FLIP: measure, move back, let go). Rows are found by
 * `data-github-id`; `order` is their ids in order, so it runs only when the order changed. None under
 * reduced motion: the rows are simply in their new place.
 */
function useFlip(body: React.RefObject<HTMLTableSectionElement | null>, order: string, reduced: boolean) {
  const last = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const rows = [...(body.current?.querySelectorAll<HTMLElement>("tr[data-github-id]") ?? [])];
    const before = last.current;
    // Measured from the table body's top, not the viewport, so scrolling between two orders moves nothing.
    const origin = body.current?.getBoundingClientRect().top ?? 0;
    const now = new Map(rows.map((r) => [r.dataset.githubId!, r.getBoundingClientRect().top - origin]));
    last.current = now;
    if (reduced || before.size === 0) return;
    for (const row of rows) {
      const was = before.get(row.dataset.githubId!);
      const delta = was === undefined ? 0 : was - now.get(row.dataset.githubId!)!;
      if (!delta) continue;
      row.style.transition = "none";
      row.style.transform = `translateY(${delta}px)`;
      requestAnimationFrame(() => {
        row.style.transition = "transform 400ms ease-out";
        row.style.transform = "";
      });
    }
  }, [body, order, reduced]);
}

/**
 * Rows shaped like the leaderboard's, while it loads: rank, handle, points and the three counts, each
 * a shimmering bar on the line it will fill. The words are for screen readers only.
 */
function LoadingRows({ label, className }: { label: string; className: string }) {
  const handles = ["w-28", "w-20", "w-32", "w-24", "w-16"];
  return (
    <TableBody className={className} aria-busy>
      {handles.map((width, i) => (
        <TableRow key={width} className="hover:bg-transparent">
          <TableCell className="py-3 ps-0 pe-4">
            {i === 0 && <span role="status" className="sr-only">{label}</span>}
            <Skeleton inline className="h-4 w-5" />
          </TableCell>
          <TableCell className="py-3 pe-4"><Skeleton inline className={`h-4 ${width}`} /></TableCell>
          <TableCell className="py-3 pe-4 text-end"><Skeleton inline className="h-4 w-10" /></TableCell>
          <TableCell className="py-3 pe-4 text-end"><Skeleton inline className="h-4 w-5" /></TableCell>
          <TableCell className="py-3 pe-4 text-end"><Skeleton inline className="h-4 w-5" /></TableCell>
          <TableCell className="py-3 pe-4 text-end"><Skeleton inline className="h-4 w-5" /></TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}
