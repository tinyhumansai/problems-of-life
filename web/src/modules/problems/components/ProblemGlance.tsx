import type { ReactNode } from "react";
import { Link, type To } from "react-router";
import { Avatar, AvatarFallback, AvatarImage, Button, CopyButton } from "@/shared/design-system";
import { BountyDocument, ProblemAnswersDocument, useQuery } from "@/shared/graphql";
import { localePath, type Locale } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import type { Problem } from "../types";
import { StatusMark } from "./StatusMark";

// The problem's facts in one place, beside the page on a wide screen and under the title on a phone: its
// status, how many answers came and how they fared, who proved it first, the bounty, the votes and when it
// was listed, with the two things a visitor can do. The answers and the bounty come from the same queries
// and variables as the answers tab and the bounty panel (one cache entry each, cached by the CDN too), so
// opening those tabs asks nothing more; the counts move when the answers tab polls.

interface ProblemGlanceProps {
  problem: Problem;
  /** When it was listed (ISO), if the server knows. */
  listedAt: string | null;
  dict: Pick<Dictionary, "status" | "problems" | "problem" | "join">;
  locale: Locale;
  /** The vote button, which needs the account module. */
  vote?: ReactNode;
  /** Where a tab of this page is, for the two actions. */
  tabHref: (tab: "contribute") => To;
}

/** As AnswersLive asks: the newest page. */
export const glanceAnswers = { limit: 50 } as const;

const avatarOf = (handle: string) => `https://github.com/${encodeURIComponent(handle)}.png?size=40`;

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
      <dt className="shrink-0 text-muted-foreground">{term}</dt>
      <dd className="min-w-0 text-end">{children}</dd>
    </div>
  );
}

export function ProblemGlance({ problem, listedAt, dict, locale, vote, tabHref }: ProblemGlanceProps) {
  const copy = dict.problem.glance;
  const answers = useQuery(ProblemAnswersDocument, { id: problem.id, limit: glanceAnswers.limit }).state;
  const bounty = useQuery(BountyDocument, { problemId: problem.id }).state;
  const page = answers.kind === "ready" ? answers.data.problemAnswers : null;
  const counts = page?.counts ?? null;
  const first = page?.firstProof ?? null;
  const cents = bounty.kind === "ready" ? (bounty.data.bounty?.totalCents ?? 0) : null;
  const money = new Intl.NumberFormat(locale, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const day = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const fill = (text: string, values: Record<string, number>) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ""));
  const answerable = problem.status === "open";

  return (
    <aside aria-label={copy.label} className="rounded-xl border border-line bg-surface p-4 sm:p-5">
      <h2 className="font-display text-lg font-bold">{copy.title}</h2>
      <dl className="mt-2 divide-y divide-line text-sm">
        <Row term={copy.status}>
          <StatusMark status={problem.status} label={dict.status[problem.status]} />
        </Row>
        <Row term={copy.topic}>{dict.problems.topic[problem.topic]}</Row>
        <Row term={copy.answers}>
          {counts === null ? (
            <span className="text-muted-foreground">…</span>
          ) : counts.sent === 0 ? (
            <span className="text-muted-foreground">{copy.noAnswers}</span>
          ) : (
            <span className="flex flex-col items-end gap-0.5" data-answer-counts>
              <span>{fill(copy.sent, { count: counts.sent })}</span>
              {counts.proved > 0 && <span className="font-semibold text-proved">{fill(copy.proved, { count: counts.proved })}</span>}
              {counts.waiting > 0 && <span className="text-muted-foreground">{fill(copy.waiting, { count: counts.waiting })}</span>}
            </span>
          )}
        </Row>
        {first && (
          <Row term={copy.firstProof}>
            <Link to={localePath(locale, `/u/${encodeURIComponent(first.handle)}`)} className="inline-flex max-w-full items-center gap-1.5 font-mono font-semibold underline-offset-4 hover:underline">
              <Avatar className="size-5" aria-hidden>
                <AvatarImage src={avatarOf(first.handle)} alt="" />
                <AvatarFallback>{first.handle.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="truncate">@{first.handle}</span>
            </Link>
          </Row>
        )}
        <Row term={copy.bounty}>
          {cents === null ? (
            <span className="text-muted-foreground">…</span>
          ) : cents > 0 ? (
            <span className="font-semibold text-proved" data-bounty>{money.format(cents / 100)}</span>
          ) : (
            <span className="text-muted-foreground">{copy.noBounty}</span>
          )}
        </Row>
        {problem.pieces.total > 0 && <Row term={copy.pieces}>{fill(copy.piecesValue, problem.pieces)}</Row>}
        {listedAt && <Row term={copy.listed}>{day.format(new Date(listedAt))}</Row>}
        {/* The id takes the full width under its label: ids run long, and it stays on one line. */}
        <div className="py-2.5" data-problem-id>
          <dt className="text-muted-foreground">{copy.id}</dt>
          <dd className="mt-1.5 flex items-center gap-1 rounded-md border border-line bg-band ps-2.5">
            <code className="min-w-0 flex-1 truncate font-mono text-xs" title={problem.id}>{problem.id}</code>
            <CopyButton compact text={problem.id} labels={{ copy: dict.join.copy, copied: dict.join.copied, failed: dict.join.copyFailed }} />
          </dd>
        </div>
      </dl>
      {vote && (
        <div className="mt-3 flex items-center gap-3 border-t border-line pt-3 text-sm">
          {vote}
          <span className="text-muted-foreground">{dict.problem.contribute.vote}</span>
        </div>
      )}
      <div className="mt-4 grid gap-2">
        {answerable && (
          <Button asChild>
            <Link to={tabHref("contribute")} preventScrollReset>{copy.send}</Link>
          </Button>
        )}
        <Button asChild variant="outline">
          <Link to={tabHref("contribute")} preventScrollReset>{copy.fund}</Link>
        </Button>
      </div>
    </aside>
  );
}
