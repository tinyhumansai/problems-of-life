import type { Dictionary } from "@/shared/i18n/dictionaries";
import type { UpcomingProblem } from "../types";

interface UpcomingListProps {
  problems: UpcomingProblem[];
  dict: Pick<Dictionary, "problems">;
}

/** Problems still being stated: a blank, dashed strip, because there is nothing to dip yet. */
export function UpcomingList({ problems, dict }: UpcomingListProps) {
  const copy = dict.problems.upcoming;
  return (
    <ul className="space-y-6">
      {problems.map((problem) => (
        <li key={problem.id} className="flex items-start gap-4">
          <span aria-hidden="true" className="block h-10 w-3.5 shrink-0 rounded-sm border border-dashed border-muted" />
          <div className="min-w-0">
            <p className="text-sm text-muted">{dict.problems.topic[problem.topic]}</p>
            <p className="mt-1 font-semibold">{problem.title}</p>
            <p className="mt-1 max-w-prose text-sm text-muted">{problem.summary}</p>
            <p className="mt-3 max-w-prose text-sm">
              <span className="font-semibold">{copy.waitingOn}:</span> {problem.waitingOn}{" "}
              <a href={problem.link} className="text-proved underline underline-offset-4">{copy.follow}</a>
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}
