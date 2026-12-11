import Link from "next/link";
import { LitmusStrip, StatusBadge } from "@/shared/design-system";
import type { Locale } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import type { Problem } from "../types";

interface ProblemListProps {
  problems: Problem[];
  dict: Pick<Dictionary, "status" | "problems">;
  locale: Locale;
}

export function ProblemList({ problems, dict, locale }: ProblemListProps) {
  if (problems.length === 0) return <p className="text-muted">{dict.problems.empty}</p>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {problems.map((problem) => (
        <li key={problem.id} className="group relative flex items-start gap-4 py-5">
          <LitmusStrip status={problem.status} progress={0.15} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
              <span>{dict.problems.topic[problem.topic]}</span>
              {problem.kind === "pipeline-test" && (
                <span className="rounded-sm border border-line px-1.5 text-xs">{dict.problems.kind["pipeline-test"]}</span>
              )}
            </p>
            <Link
              href={`/${locale}/problems/${problem.id}`}
              className="mt-1 block font-semibold text-balance after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4"
            >
              {problem.title}
            </Link>
            <p className="mt-1 max-w-prose text-sm text-muted">{problem.proves}</p>
          </div>
          <StatusBadge status={problem.status} label={dict.status[problem.status]} />
        </li>
      ))}
    </ul>
  );
}
