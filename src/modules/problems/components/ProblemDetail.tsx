import Link from "next/link";
import { Command, LitmusStrip, StatusBadge } from "@/shared/design-system";
import type { Locale } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { repoUrl } from "@/shared/site";
import { answerCommands } from "../lib/get-problems";
import type { Problem } from "../types";
import { AnswersTable } from "./AnswersTable";

interface ProblemDetailProps {
  problem: Problem;
  dict: Pick<Dictionary, "status" | "problems" | "problem" | "join">;
  locale: Locale;
}

function Section({ title, body, children }: { title: string; body?: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-8">
      <h2 className="font-display text-2xl font-extrabold">{title}</h2>
      {body && <p className="mt-2 max-w-prose text-muted">{body}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

export function ProblemDetail({ problem, dict, locale }: ProblemDetailProps) {
  const copy = dict.problem;
  const commands = answerCommands(problem.id);
  const labels = { copy: dict.join.copy, copied: dict.join.copied, failed: dict.join.copyFailed };
  const folderUrl = `${repoUrl}/tree/main/problems/${problem.id}`;
  const pullsUrl = `${repoUrl}/pulls?q=${encodeURIComponent(`is:pr problems/${problem.id}`)}`;

  return (
    <article className="pt-8">
      <Link href={`/${locale}/problems`} className="text-sm underline underline-offset-4">{copy.back}</Link>

      <header className="mt-6 flex items-start gap-6 sm:gap-8">
        <LitmusStrip status={problem.status} progress={0.15} size="lg" />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-3 text-sm text-muted">
            <span>{dict.problems.topic[problem.topic]}</span>
            {problem.kind === "pipeline-test" && (
              <span className="rounded-sm border border-line px-1.5 text-xs">{dict.problems.kind["pipeline-test"]}</span>
            )}
          </p>
          <h1 className="mt-2 font-display text-[clamp(2rem,4.5vw,3.25rem)] leading-tight font-extrabold text-balance">
            {problem.title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <StatusBadge status={problem.status} label={dict.status[problem.status]} />
            <code className="font-mono text-sm text-muted">{problem.theorem}</code>
          </div>
        </div>
      </header>

      {problem.kind === "pipeline-test" && (
        <p className="mt-8 max-w-prose border-s-4 border-litmus bg-litmus-soft p-4 text-sm">{copy.testNote}</p>
      )}

      <div className="mt-10 grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-12">
          <dl className="grid grid-cols-1 gap-6 sm:grid-cols-2">
            <div className="border-s-4 border-proved ps-4">
              <dt className="text-sm font-semibold text-proved">{copy.proves}</dt>
              <dd className="mt-1">{problem.proves}</dd>
            </div>
            <div className="border-s-4 border-line ps-4">
              <dt className="text-sm font-semibold text-muted">{copy.doesNotProve}</dt>
              <dd className="mt-1">{problem.doesNotProve}</dd>
            </div>
          </dl>

          <Section title={copy.statement.title} body={copy.statement.body}>
            <pre className="overflow-x-auto rounded-md border border-line bg-band p-4 font-mono text-sm leading-relaxed">{problem.statement}</pre>
          </Section>

          <Section title={copy.program.title} body={copy.program.body}>
            <pre className="max-h-[32rem] overflow-auto rounded-md border border-line bg-surface p-4 font-mono text-sm leading-relaxed">{problem.program}</pre>
          </Section>

          <Section title={copy.answers.title}>
            <AnswersTable copy={copy.answers} pullsUrl={pullsUrl} />
          </Section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <h2 className="font-display text-2xl font-extrabold">{copy.answer.title}</h2>
          <p className="mt-2 text-muted">{copy.answer.body}</p>
          <ol className="mt-5 space-y-5">
            {([["install", commands.install], ["check", commands.check], ["certificate", commands.certificate]] as const).map(
              ([key, command], i) => (
                <li key={key}>
                  <p className="mb-2 text-sm font-semibold">
                    {i + 1}. {copy.answer[key]}
                  </p>
                  <Command command={command} labels={labels} />
                </li>
              ),
            )}
          </ol>
          <ul className="mt-6 space-y-2 text-sm">
            <li><Link href={`/${locale}/join`} className="font-semibold text-proved underline underline-offset-4">{copy.answer.guide}</Link></li>
            <li><a href={folderUrl} className="underline underline-offset-4">{copy.onGitHub}</a></li>
          </ul>
          <p className="mt-6 text-sm text-muted">
            <span className="font-semibold text-ink">{copy.source}:</span> {problem.source}
          </p>
        </aside>
      </div>
    </article>
  );
}
