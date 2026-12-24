import { useMemo, useState } from "react";
import { Link } from "react-router";
import { useMyVotes, VoteButton } from "@/modules/votes";
import { Badge, Skeleton, TableBody, TableCell, TableRow } from "@/shared/design-system";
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
  const provedNow = proofOnArrival === "none" && first ? first : null;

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
            <TableCell className="py-3 ps-0 font-mono text-sm">
              <Link to={profileHref(a.handle)} className="font-semibold underline-offset-4 hover:underline">{a.handle}</Link>
            </TableCell>
            <TableCell className="text-sm whitespace-normal">
              <Badge variant="outline" className="rounded-sm">{copy.status[a.status]}</Badge>
              {isNew && reduced && <Badge variant="outline" className="ms-1 rounded-sm">{copy.new}</Badge>}
              {credit && (
                <span className="mt-1 block">
                  {credit}
                  {a.provisional && <span className="text-muted-foreground"> ({copy.provisional})</span>}
                </span>
              )}
            </TableCell>
            <TableCell className="text-sm text-muted-foreground">{date.format(new Date(a.receivedAt))}</TableCell>
            <TableCell className="font-mono text-sm">#{a.seq}</TableCell>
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
          <TableCell className="text-sm"><Skeleton inline className="h-3.5 w-32" /></TableCell>
          <TableCell className="text-sm"><Skeleton inline className="h-3.5 w-8" /></TableCell>
          <TableCell className="py-2"><Skeleton className="size-11" /></TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}
