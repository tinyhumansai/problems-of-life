import type { ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Link } from "react-router";
import { BountyPanel } from "@/modules/bounties";
import { useMyVotes, VoteButton } from "@/modules/votes";
import { Alert, AlertDescription, Avatar, AvatarFallback, AvatarImage, Badge, Button, Skeleton } from "@/shared/design-system";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { useProposedProblem } from "../lib/proposed-page";
import { FormalizationForm } from "./FormalizationForm";
import { Markdown } from "./Markdown";
import { localePath } from "@/shared/i18n";

interface ProposedProblemViewProps {
  id: string;
  dict: Pick<Dictionary, "proposed" | "votes" | "bounties" | "legal">;
  locale: string;
  /** The login page, coming back here. */
  loginHref: string;
  /** Shown when there is no such problem (or it is not visible to this visitor). */
  missing: ReactNode;
}

/** A proposed problem: its body, votes and bounty. It has no verifier, and says so. */
export function ProposedProblemView({ id, dict, locale, loginHref, missing }: ProposedProblemViewProps) {
  const copy = dict.proposed;
  const state = useProposedProblem(id);
  const voted = useMyVotes("problem");

  const back = (
    <Link to={localePath(locale, "/problems")} className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-ink">
      <ArrowLeft aria-hidden size={16} />
      {copy.back}
    </Link>
  );
  if (state.kind === "loading") return <Loading label={copy.loading} back={back} />;
  if (state.kind === "off") return <div className="space-y-4 pt-8">{back}<p className="text-muted-foreground">{copy.off}</p></div>;
  if (state.kind === "error") {
    if (state.error.kind === "http" && state.error.status === 404) return missing;
    return <div className="space-y-4 pt-8">{back}<p className="text-muted-foreground">{copy.unavailable}</p></div>;
  }

  const problem = state.data;
  const review = problem.review;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(problem.createdAt));
  const isVoted = voted.has(problem.id);
  const long = problem.title.length > 90;
  const author = localePath(locale, `/u/${encodeURIComponent(problem.author.handle)}`);

  return (
    <article className="pt-6 sm:pt-8">
      {back}
      <div className="mt-4 grid gap-x-12 gap-y-8 sm:mt-7 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <header className="min-w-0 lg:col-start-1">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
            <Badge variant="outline" className="rounded-sm">{copy.badge}</Badge>
            {problem.qualityScore != null && (
              <span data-quality>{copy.review.score.replace("{score}", new Intl.NumberFormat(locale).format(problem.qualityScore))}</span>
            )}
          </p>
          <h1 className={`mt-4 max-w-4xl font-display leading-tight font-bold tracking-tight text-balance [overflow-wrap:anywhere] ${long ? "text-3xl sm:text-5xl" : "text-4xl sm:text-5xl"}`}>{problem.title}</h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            {copy.by.split("{handle}")[0]}
            <Link to={author} className="inline-flex items-center gap-1.5 font-semibold text-ink hover:underline">
              <Avatar className="size-6">
                <AvatarImage src={`https://github.com/${encodeURIComponent(problem.author.handle)}.png?size=48`} alt="" />
                <AvatarFallback aria-hidden className="text-xs">{problem.author.handle.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              @{problem.author.handle}
            </Link>
            <span aria-hidden>·</span>
            <time dateTime={problem.createdAt}>{date}</time>
          </p>
          {problem.tags.length > 0 && (
            <ul aria-label={copy.tags} className="mt-4 flex flex-wrap gap-2">
              {problem.tags.map((tag) => <li key={tag}><Badge variant="outline" className="rounded-sm font-mono">{tag}</Badge></li>)}
            </ul>
          )}

          {problem.status !== "approved" && (
            <Alert role="note" className="mt-6 max-w-[46rem] rounded-none border-0 border-s-4 border-litmus bg-litmus-soft p-4">
              <AlertDescription className="text-ink">{problem.status === "pending" ? copy.pending : copy.rejected}</AlertDescription>
            </Alert>
          )}
          {problem.formalProblemId && (
            <div className="mt-6 flex max-w-[46rem] flex-col gap-3 rounded-lg border border-proved/30 bg-proved-soft p-4 sm:flex-row sm:items-center sm:justify-between" data-formal>
              <p className="text-sm text-ink">{copy.formalization.formal}</p>
              <Button asChild size="sm" className="shrink-0">
                <Link to={localePath(locale, `/problems/${problem.formalProblemId}`)}>
                  {copy.formalization.open}<ArrowRight aria-hidden size={15} />
                </Link>
              </Button>
            </div>
          )}
        </header>

        <aside aria-label={copy.glance} className="space-y-4 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
          <div className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4 sm:p-5">
            <VoteButton key={`${problem.id}:${isVoted}`} target="problem" id={problem.id} votes={problem.votes} voted={isVoted} copy={dict.votes} loginHref={loginHref} />
            <span className="text-sm text-muted-foreground">{copy.vote}</span>
          </div>
          <BountyPanel problemId={problem.id} locale={locale} copy={dict.bounties} legal={dict.legal} loginHref={loginHref} termsHref={localePath(locale, "/terms")} />
        </aside>

        <div className="min-w-0 space-y-10 lg:col-start-1">
          {review && (review.rubric || review.reasons?.length) ? (
            <section className="max-w-[46rem] space-y-3 rounded-lg border border-line bg-surface p-4 text-sm">
              <h2 className="font-semibold">{copy.review.feedback}</h2>
              {review.rubric && (
                <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                  {Object.entries(copy.review.criteria).map(([id, label]) => (
                    <div key={id} className="contents">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="tabular-nums">{review.rubric?.[id as keyof typeof copy.review.criteria]}/20</dd>
                    </div>
                  ))}
                </dl>
              )}
              {review.reasons?.length ? (
                <ul className="list-disc space-y-1 ps-4">
                  {review.reasons.map((reason, i) => (
                    <li key={`${reason}-${i}`}>{copy.review.reasons[reason as keyof typeof copy.review.reasons] ?? copy.review.reasons.manual_review}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}
          <Markdown source={problem.body} copy={copy.link} />
          {!problem.formalProblemId && problem.status === "approved" && (
            <FormalizationForm key={id} id={id} copy={copy.formalization} loginHref={loginHref} />
          )}
        </div>
      </div>
    </article>
  );
}

/** The problem's page in outline while it loads: the upvote, the byline, the title, the body and the bounty box. */
function Loading({ label, back }: { label: string; back: ReactNode }) {
  return (
    <div className="pt-8" aria-busy>
      <p role="status" className="sr-only">{label}</p>
      {back}
      <div className="mt-4 flex items-start gap-5 sm:mt-7">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-3 text-sm">
            <Skeleton inline className="h-5 w-20" />
            <Skeleton inline className="h-3.5 w-24" />
            <Skeleton inline className="h-3.5 w-20" />
          </p>
          <Skeleton className="mt-4 h-10 w-full max-w-2xl sm:h-12" />
        </div>
      </div>
      <div className="mt-10 grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="max-w-prose space-y-3">
          {["w-full", "w-full", "w-11/12", "w-full", "w-4/5", "w-2/3"].map((width, i) => (
            <Skeleton key={i} className={`h-4 ${width}`} />
          ))}
        </div>
        <Skeleton className="h-72 rounded-lg" />
      </div>
    </div>
  );
}
