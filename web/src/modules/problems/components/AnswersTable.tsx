import { answerColumns, AnswersLive } from "@/modules/answers";
import { Table, TableHead, TableHeader, TableRow } from "@/shared/design-system";
import { localePath } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { useAnswerIntake } from "../lib/use-catalog";

interface AnswersTableProps {
  problemId: string;
  copy: Dictionary["problem"]["answers"];
  liveCopy: Dictionary["answersLive"];
  votesCopy: Dictionary["votes"];
  locale: string;
  loginHref: string;
}

export function AnswersTable({ problemId, copy, liveCopy, votesCopy, locale, loginHref }: AnswersTableProps) {
  const answerIntake = useAnswerIntake();
  if (answerIntake === null) return null;

  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3 sm:px-5">
      <h3 className="font-display text-lg font-bold">{copy.title}</h3>
      <Table className="mt-2">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col" className="ps-0 text-muted-foreground">{liveCopy.columns.who}</TableHead>
              <TableHead scope="col" className="text-muted-foreground">{liveCopy.columns.verdict}</TableHead>
              <TableHead scope="col" className={`text-muted-foreground ${answerColumns.when}`}>{liveCopy.columns.when}</TableHead>
              <TableHead scope="col" className={`text-muted-foreground ${answerColumns.receipt}`}>{liveCopy.columns.receipt}</TableHead>
              <TableHead scope="col" className="text-muted-foreground">{liveCopy.columns.votes}</TableHead>
            </TableRow>
          </TableHeader>
          <AnswersLive
            key={problemId}
            problemId={problemId}
            copy={liveCopy}
            votesCopy={votesCopy}
            locale={locale}
            loginHref={loginHref}
            profileHref={(handle) => localePath(locale, `/u/${encodeURIComponent(handle)}`)}
            olderLabel={copy.older}
          />
        </Table>
    </div>
  );
}
