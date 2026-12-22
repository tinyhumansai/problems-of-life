import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { useMyVotes, VoteButton } from "@/modules/votes";
import { Avatar, AvatarFallback, AvatarImage, Badge, Skeleton, TableBody, TableCell, TableRow } from "@/shared/design-system";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { graphql, ProblemAnswersDocument, useQuery } from "@/shared/graphql";
import { useArrivals, useReducedMotion } from "@/shared/time";
import { answersFromGraph } from "../lib/from-graph";
import { rankAnswers } from "../lib/rank-answers";
import type { ProblemAnswers } from "../types";

// The answers sent with pol to one problem, read from the API in the browser (GraphQL, ProblemAnswers) so
// the page itself stays buildable ahead of time. If the API cannot be reached, it says so and keeps trying.

interface AnswersLiveProps {
  problemId: string;
  copy: Dictionary["answersLive"];
  votesCopy: Dictionary["votes"];
  locale: string;
  /** The login page, coming back here, for a vote that needs an account. */
  loginHref: string;
  /** A person's profile page, from their handle. */
  profileHref: (handle: string) => string;
  /** "Show older answers". */
  olderLabel: string;
}

const PAGE = 50;

const avatarOf = (handle: string) => `https://github.com/${encodeURIComponent(handle)}.png?size=40`;

/** A verdict's look; the words are always there too, so colour is never the only signal. */
const verdictStyle: Record<ProblemAnswers["answers"][number]["status"], string> = {
  proved: "border-proved/30 bg-proved-soft text-proved",
  not_proved: "border-line text-muted-foreground",
  error: "border-line text-muted-foreground",
  pending: "border-litmus/30 bg-litmus-soft text-litmus",
  claimed: "border-litmus/30 bg-litmus-soft text-litmus",
};

/**
 * Which columns a narrow screen keeps: who, the verdict and the votes. The date moves under the name, and
 * the receipt number waits for a wider screen. AnswersTable's header uses the same classes.
 */
/** How long the "Proved just now" line stays after a proof lands during the visit. */
export const provedNowMs = 10 * 60_000;

export const answerColumns = { when: "hidden sm:table-cell", receipt: "hidden md:table-cell" } as const;

export function AnswersLive({ problemId, copy, votesCopy, locale, loginHref, profileHref, olderLabel }: AnswersLiveProps) {
  // The newest page. Verdicts arrive within minutes: it asks again every 30 seconds while the page is in
  // view, and at once when it comes back into view; a tab in the background asks nothing. The problem
  // page's query primes the first answer, so the first look costs no request of its own.
  const { state: page } = useQuery(ProblemAnswersDocument, { id: problemId, limit: PAGE }, { poll: 30_000 });
  const state = useMemo(
    () => (page.kind === "ready" && page.data.problemAnswers ? { kind: "ready" as const, data: answersFromGraph(page.data.problemAnswers) } : page.kind === "loading" ? page : { kind: "unavailable" as const }),
    [page],
  );
  // Older pages, loaded on request and kept below the newest page.
  const [older, setOlder] = useState<{ rows: ProblemAnswers["answers"]; next: number | null; busy: boolean }>({ rows: [], next: null, busy: false });
  const voted = useMyVotes("answer");

  // A row is marked for a moment when it arrives or its verdict changes while the page is open: the key
  // carries the status, so "Waiting" turning into "Proved" is a new key.
  const newest = state.kind === "ready" ? state.data.answers : null;
  const arrived = useArrivals(newest?.map((a) => `${a.seq}:${a.status}`) ?? null);
  const reduced = useReducedMotion();
  // The first proof, if it lands during this visit. A problem already proved on arrival shows no line.
  const first = state.kind === "ready" ? state.data.firstProof : undefined;
  const [proofOnArrival, setProofOnArrival] = useState<"none" | "proved" | null>(null);
  if (first !== undefined && proofOnArrival === null) setProofOnArrival(first ? "proved" : "none");
  // "Proved just now" stays true for a while, not for the whole visit: it goes after provedNowMs.
  const arrivedProof = proofOnArrival === "none" && first ? first : null;
  const [stale, setStale] = useState(false);
  const hasArrived = arrivedProof !== null;
  useEffect(() => {
    if (!hasArrived) return;
    const timer = setTimeout(() => setStale(true), provedNowMs);
    return () => clearTimeout(timer);
  }, [hasArrived]);
  const provedNow = stale ? null : arrivedProof;

  const message = (text: string) => (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={5} className="py-6 ps-0 whitespace-normal text-muted-foreground">{text}</TableCell>
    </TableRow>
  );

  if (state.kind === "loading") return <LoadingRows label={copy.loading} />;
  if (state.kind === "unavailable") return <TableBody>{message(copy.unavailable)}</TableBody>;
  if (!state.data.answers.length) return <TableBody>{message(copy.empty)}</TableBody>;

  // The cursor for the next older page: from the last page loaded, or else from the newest page.
  const next = older.rows.length ? older.next : (state.data.nextBefore ?? null);
  const loadOlder = async () => {
    if (next === null) return;
    setOlder((o) => ({ ...o, busy: true }));
    const result = await graphql.request(ProblemAnswersDocument, { id: problemId, limit: PAGE, before: next });
    const got = result.ok && result.data.problemAnswers ? answersFromGraph(result.data.problemAnswers) : null;
    setOlder((o) => (got ? { rows: [...o.rows, ...got.answers], next: got.nextBefore ?? null, busy: false } : { ...o, busy: false }));
  };
  const seen = new Set(state.data.answers.map((a) => a.seq));
  const rows = [...rankAnswers(state.data.answers), ...older.rows.filter((a) => !seen.has(a.seq))];

  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  return (
    <TableBody>
      {provedNow && (
        <TableRow className="arrived hover:bg-transparent">
          <TableCell colSpan={5} className="py-3 ps-0 text-sm font-semibold whitespace-normal text-proved">
            <span role="status">{copy.provedNow.replace("{handle}", provedNow.handle)}</span>
          </TableCell>
        </TableRow>
      )}
      {rows.map((a) => {
        const credit = a.credit ? copy.credit[a.credit] : "";
        const id = String(a.seq); // an answer's vote id is its receipt number
        const isVoted = voted.has(id);
        const isNew = arrived.has(`${a.seq}:${a.status}`);
        return (
          <TableRow key={a.seq} data-seq={a.seq} className={`hover:bg-transparent ${isNew ? "arrived" : ""}`}>
            <TableCell className="py-3 ps-0 text-sm">
              <Link to={profileHref(a.handle)} className="inline-flex max-w-full items-center gap-2 font-mono font-semibold underline-offset-4 hover:underline">
                <Avatar className="size-6" aria-hidden>
                  <AvatarImage src={avatarOf(a.handle)} alt="" />
                  <AvatarFallback>{a.handle.slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <span className="truncate" data-handle>{a.handle}</span>
              </Link>
              {/* The date's column shows from sm, the receipt's from md: each stays here until its own column does. */}
              <span className="mt-1 block text-xs text-muted-foreground md:hidden" data-row-meta>
                <span className="sm:hidden">{date.format(new Date(a.receivedAt))} · </span>#{a.seq}
              </span>
            </TableCell>
            <TableCell className="text-sm whitespace-normal">
              <span className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className={`rounded-sm font-semibold ${verdictStyle[a.status]}`} data-verdict={a.status}>{copy.status[a.status]}</Badge>
                {credit && (
                  <span className="text-xs font-semibold" data-credit={a.credit}>
                    {credit}
                    {a.provisional && <span className="font-normal text-muted-foreground"> ({copy.provisional})</span>}
                  </span>
                )}
                {isNew && reduced && <Badge variant="outline" className="rounded-sm">{copy.new}</Badge>}
              </span>
            </TableCell>
            <TableCell className={`text-sm text-muted-foreground ${answerColumns.when}`}>{date.format(new Date(a.receivedAt))}</TableCell>
            <TableCell className={`font-mono text-sm text-muted-foreground ${answerColumns.receipt}`}>#{a.seq}</TableCell>
            <TableCell className="py-2">
              <VoteButton key={`${id}:${isVoted}`} target="answer" id={id} votes={a.votes ?? 0} voted={isVoted} copy={votesCopy} loginHref={loginHref} />
            </TableCell>
          </TableRow>
        );
      })}
      {next !== null && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={5} className="py-4 ps-0">
            <button
              type="button"
              disabled={older.busy}
              onClick={() => void loadOlder()}
              className="inline-flex min-h-10 items-center rounded-md border border-line bg-surface px-4 text-sm font-semibold hover:border-litmus disabled:opacity-60"
            >
              {olderLabel}
            </button>
          </TableCell>
        </TableRow>
      )}
    </TableBody>
  );
}

/**
 * Rows shaped like the answers', while they load: the upvote, the receipt number, the handle, the date
 * and the verdict badge. The words are for screen readers only.
 */
function LoadingRows({ label }: { label: string }) {
  const handles = ["w-24", "w-16", "w-28"];
  return (
    <TableBody aria-busy>
      {handles.map((width, i) => (
        <TableRow key={width} className="hover:bg-transparent">
          <TableCell className="py-2 ps-0 text-sm">
            {i === 0 && <span role="status" className="sr-only">{label}</span>}
            <Skeleton inline className={`h-3.5 ${width}`} />
          </TableCell>
          <TableCell className="text-sm"><Skeleton inline className="h-5 w-20" /></TableCell>
          <TableCell className={`text-sm ${answerColumns.when}`}><Skeleton inline className="h-3.5 w-32" /></TableCell>
          <TableCell className={`text-sm ${answerColumns.receipt}`}><Skeleton inline className="h-3.5 w-8" /></TableCell>
          <TableCell className="py-2"><Skeleton className="size-11" /></TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}
