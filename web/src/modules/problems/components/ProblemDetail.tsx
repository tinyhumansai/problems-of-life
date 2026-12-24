import { useEffect, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Link, useLocation } from "react-router";
import { polCommands, ProofsSection, ProvedByBadge, useProofs } from "@/modules/answers";
import { Alert, AlertDescription, Badge, CodeBlock, Command } from "@/shared/design-system";
import { ProblemAnswersDocument, useQuery } from "@/shared/graphql";
import { localePath, type Locale } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { answerCommands } from "../lib/answer-commands";
import { useTotumVersion } from "../lib/use-catalog";
import type { Problem } from "../types";
import { AnswersTable } from "./AnswersTable";
import { glanceAnswers, ProblemGlance } from "./ProblemGlance";
import { ProblemPieces, ProvedFromPiecesBadge, ProvedFromPiecesNote } from "./ProblemPieces";
import { ProblemProgram } from "./ProblemProgram";
import { ProblemPoints } from "./ProblemPoints";
import { StatusMark } from "./StatusMark";

interface ProblemDetailProps {
  problem: Problem;
  /** Catalog summaries name the parent and pieces. */
  others: Problem[];
  dict: Pick<Dictionary, "status" | "problems" | "problem" | "join" | "answersLive" | "votes" | "proofs" | "codeViewer">;
  locale: Locale;
  loginHref: string;
  vote?: ReactNode;
  bounty?: ReactNode;
  banner?: ReactNode;
  /** When it was listed (ISO), for the facts beside the page. */
  listedAt?: string | null;
  /** The proposed statement's page, when this problem came from one. */
  proposedHref?: string | null;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-28 md:scroll-mt-20">
      <h2 id={`${id}-heading`} className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h2>
      <div className="mt-4 sm:mt-5">{children}</div>
    </section>
  );
}

const textLink = "underline decoration-line underline-offset-4 hover:decoration-current";

/** A summary longer than this many characters opens cut to five lines, with a button for the rest. */
export const longSummary = 360;

/** The summary under the title: whole when short; cut to five lines with "Show all" when long. */
function Summary({ text, more, less }: { text: string; more: string; less: string }) {
  const [open, setOpen] = useState(false);
  const long = text.length > longSummary;
  return (
    <div className="mt-4 max-w-prose">
      <p id="problem-summary" className={`text-base leading-relaxed text-muted-foreground sm:text-lg ${long && !open ? "line-clamp-5" : ""}`}>{text}</p>
      {long && (
        <button type="button" aria-expanded={open} aria-controls="problem-summary" onClick={() => setOpen((o) => !o)} className={`mt-2 min-h-9 text-sm font-semibold text-ink ${textLink}`}>
          {open ? less : more}
        </button>
      )}
    </div>
  );
}

export function ProblemDetail({ problem, others, dict, locale, loginHref, vote, bounty, banner, listedAt = null, proposedHref = null }: ProblemDetailProps) {
  const { hash, pathname, search } = useLocation();
  useEffect(() => {
    // The catalog can load after the router first tries to reach the section.
    document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [hash]);

  const copy = dict.problem;
  const commands = answerCommands("problem.totum.py", useTotumVersion());
  const labels = { copy: dict.join.copy, copied: dict.join.copied, failed: dict.join.copyFailed };
  const proofs = useProofs(problem.id);
  // The same query and variables as the facts panel and the answers tab: one cache entry.
  const answers = useQuery(ProblemAnswersDocument, { id: problem.id, limit: glanceAnswers.limit }).state;
  const sent = answers.kind === "ready" ? (answers.data.problemAnswers?.counts.sent ?? null) : null;
  const provedBy = proofs.kind === "ready" ? proofs.data.provedBy : null;
  const profileHref = (handle: string) => localePath(locale, `/u/${encodeURIComponent(handle)}`);
  const related = new Map(others.map((item) => [item.id, item]));
  const parentTitle = problem.parent && (related.get(problem.parent)?.title ?? problem.parent);
  const reduction = problem.reduction;
  const tabs = [
    ["problem", "files", copy.tabs.files],
    ["reduction", "pieces", copy.tabs.pieces],
    ["contributors", "answers", copy.tabs.answers],
    ["contribute", "contribute", copy.tabs.contribute],
  ] as const;
  const params = new URLSearchParams(search);
  const selected = tabs.find(([tab]) => tab === params.get("tab"))?.[0];
  const linked = tabs.find(([, id]) => hash === `#${id}`)?.[0];
  const thanks = params.get("bounty") === "thanks";
  const active = selected ?? linked ?? (thanks ? "contribute" : "problem");

  function tabSearch(tab: (typeof tabs)[number][0]) {
    const next = new URLSearchParams(params);
    if (tab === "problem" && !thanks) next.delete("tab");
    else next.set("tab", tab);
    return next.toString();
  }

  const tabHref = (tab: (typeof tabs)[number][0]) => ({ pathname, search: tabSearch(tab) });
  const long = problem.title.length > 90;

  return (
    <article className="min-w-0 pt-6 sm:pt-10">
      <Link to={localePath(locale, "/problems")} className="inline-flex min-h-9 items-center gap-2 text-sm text-muted-foreground hover:text-ink">
        <ArrowLeft aria-hidden size={16} />
        {copy.back}
      </Link>

      {banner}

      {/* One column on a phone (title, facts, tabs); on a wide screen the facts stay beside the page. */}
      <div className="mt-4 grid gap-x-12 gap-y-8 sm:mt-7 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <header id="overview" className="min-w-0 scroll-mt-28 md:scroll-mt-20 lg:col-start-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
          <StatusMark status={problem.status} label={dict.status[problem.status]} />
          <span>{dict.problems.topic[problem.topic]}</span>
          {problem.provedByPieces && <ProvedFromPiecesBadge copy={dict.problem.pieces} />}
          {problem.kind === "pipeline-test" && <Badge variant="outline">{dict.problems.kind["pipeline-test"]}</Badge>}
          {proposedHref && <Link to={proposedHref} className={textLink}>{copy.glance.proposal}</Link>}
        </div>
        <h1 className={`mt-4 max-w-4xl font-display leading-tight font-bold tracking-tight text-balance [overflow-wrap:anywhere] ${long ? "text-3xl sm:text-5xl" : "text-4xl sm:text-6xl"}`}>
          {problem.title}
        </h1>
        {problem.provedByPieces && (
          <div className="mt-4">
            <ProvedFromPiecesNote at={problem.provedByPieces.at} copy={dict.problem.pieces} locale={locale} />
          </div>
        )}
        {provedBy && (
          <div className="mt-4">
            <ProvedByBadge proof={provedBy} copy={dict.proofs} locale={locale} profileHref={profileHref} />
          </div>
        )}
        {problem.proves && <Summary text={problem.proves} more={copy.summary.more} less={copy.summary.less} />}
        {problem.kind === "pipeline-test" && (
          <Alert role="note" className="mt-5 max-w-prose border-0 border-s-4 border-litmus bg-litmus-soft py-2 ps-3">
            <AlertDescription className="text-ink">{copy.testNote}</AlertDescription>
          </Alert>
        )}
        {problem.parent && (
          <div className="mt-6 max-w-prose border-s-2 border-litmus ps-4">
            <Link to={localePath(locale, `/problems/${problem.parent}?tab=reduction`)} className={`text-sm font-semibold ${textLink}`}>
              {copy.piece.of.replace("{title}", parentTitle || problem.parent)}
            </Link>
            {problem.gap && (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-muted-foreground hover:text-ink">{copy.piece.gap}</summary>
                <CodeBlock python source={`sorry(${JSON.stringify(problem.gap)})`} className="mt-2" />
              </details>
            )}
          </div>
        )}
      </header>

      <div className="min-w-0 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
        <ProblemGlance problem={problem} listedAt={listedAt} dict={dict} locale={locale} vote={vote} tabHref={(tab) => tabHref(tab)} />
      </div>

      <div className="min-w-0 lg:col-start-1">
      <nav aria-label={copy.tabs.label} className="border-b border-line">
        <ul className="flex gap-x-4 overflow-x-auto whitespace-nowrap sm:gap-x-8">
          {tabs.map(([tab, , label]) => (
            <li key={tab}>
              <Link
                to={tabHref(tab)}
                preventScrollReset
                aria-current={active === tab ? "page" : undefined}
                className="inline-flex min-h-11 items-center gap-1.5 border-b-2 border-transparent px-0.5 text-sm font-semibold text-muted-foreground hover:text-ink focus-visible:-outline-offset-2 aria-[current=page]:border-litmus aria-[current=page]:text-ink"
              >
                {label}
                {tab === "contributors" && sent !== null && sent > 0 && (
                  <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground" data-tab-count>{sent}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-7 sm:mt-9">
        {active === "problem" && (
          <section id="files" aria-labelledby="problem-program-heading" className="scroll-mt-28 md:scroll-mt-20">
            <ProblemProgram key={problem.id} id={problem.id} copy={copy.program} retry={dict.problems.load.retry} locale={locale} />

            <details className="mt-3 rounded-lg border border-line bg-surface px-4 sm:px-5">
              <summary className="cursor-pointer py-3 text-sm font-semibold">{copy.statement.title}</summary>
              <p className="mb-3 max-w-prose text-sm text-muted-foreground">{copy.statement.body}</p>
              <CodeBlock source={problem.statement} className="mb-4 max-h-[28rem]" />
            </details>

            <ProofsSection state={proofs} copy={dict.proofs} viewer={dict.codeViewer} locale={locale} profileHref={profileHref} />

            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 sm:gap-8">
              {problem.doesNotProve && (
                <div className="border-s-2 border-line ps-3">
                  <dt className="font-semibold">{copy.doesNotProve}</dt>
                  <dd className="mt-1 text-muted-foreground">{problem.doesNotProve}</dd>
                </div>
              )}
              {problem.source && (
                <div className="border-s-2 border-line ps-3">
                  <dt className="font-semibold">{copy.source}</dt>
                  <dd className="mt-1 text-muted-foreground">{problem.source}</dd>
                </div>
              )}
            </dl>
          </section>
        )}

        {active === "reduction" && (
          <Section id="pieces" title={copy.pieces.title}>
            <ProblemPieces problem={problem} related={related} dict={dict} locale={locale} />
          </Section>
        )}

        {active === "contributors" && (
          <Section id="answers" title={copy.contributors.title}>
            {reduction && (
              <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3 text-sm sm:px-5">
                <Link to={localePath(locale, `/u/${encodeURIComponent(reduction.by)}`)} className={`font-mono font-semibold ${textLink}`}>
                  @{reduction.by}
                </Link>
                <span className="text-muted-foreground">{copy.contributors.reduced}</span>
              </div>
            )}
            <AnswersTable problemId={problem.id} copy={copy.answers} liveCopy={dict.answersLive} votesCopy={dict.votes} locale={locale} loginHref={loginHref} />
          </Section>
        )}

        {active === "contribute" && (
          <Section id="contribute" title={copy.contribute.title}>
            <div className="divide-y divide-line rounded-lg border border-line bg-surface px-4 sm:px-6">
              <details>
                <summary className="cursor-pointer py-4 font-semibold">{copy.answer.title}</summary>
                <div className="max-w-2xl pb-5">
                  <p className="text-sm text-muted-foreground">{copy.answer.body}</p>
                  <ol className="mt-4 space-y-4">
                    {([["install", commands.install], ["check", commands.check], ["certificate", commands.certificate]] as const).map(
                      ([key, command], i) => (
                        <li key={key}>
                          <p className="mb-2 text-sm font-semibold">{i + 1}. {copy.answer[key]}</p>
                          <Command command={command} labels={labels} />
                        </li>
                      ),
                    )}
                  </ol>
                  {problem.status === "open" && (
                    <div className="mt-4">
                      <p className="mb-2 text-sm font-semibold">{copy.answer.submit}</p>
                      <Command command={polCommands(problem.id).submit} labels={labels} />
                    </div>
                  )}
                  <Link to={localePath(locale, "/join")} className={`mt-4 inline-block text-sm font-semibold text-proved ${textLink}`}>{copy.answer.guide}</Link>
                </div>
              </details>
              <details>
                <summary className="cursor-pointer py-4 font-semibold">{copy.contribute.funding}</summary>
                <div className="grid gap-4 pb-5 lg:grid-cols-2">
                  <ProblemPoints id={problem.id} copy={copy.points} locale={locale} />
                  {bounty}
                </div>
              </details>
            </div>
          </Section>
        )}
      </div>
      </div>
      </div>
    </article>
  );
}
