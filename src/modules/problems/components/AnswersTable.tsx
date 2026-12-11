import type { Dictionary } from "@/shared/i18n/dictionaries";

interface AnswersTableProps {
  copy: Dictionary["problem"]["answers"];
  /** Link to this problem's pull requests on GitHub. */
  pullsUrl: string;
}

// ponytail: always empty for now. Fill rows from the judge's verdict comments (GitHub API) when wanted.
export function AnswersTable({ copy, pullsUrl }: AnswersTableProps) {
  return (
    <div>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line text-muted">
          <tr>
            <th scope="col" className="py-2 pe-4 font-semibold">{copy.columns.who}</th>
            <th scope="col" className="py-2 pe-4 font-semibold">{copy.columns.when}</th>
            <th scope="col" className="py-2 font-semibold">{copy.columns.verdict}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={3} className="py-6 text-muted">{copy.empty}</td>
          </tr>
        </tbody>
      </table>
      <a href={pullsUrl} className="mt-2 inline-block text-sm underline underline-offset-4">{copy.openPulls}</a>
    </div>
  );
}
