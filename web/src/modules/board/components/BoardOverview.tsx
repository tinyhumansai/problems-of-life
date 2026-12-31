import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/design-system";
import { type Locale } from "@/shared/i18n";
import { duration } from "../lib/board";
import type { BoardColumnData, BoardCopy, ColumnKey } from "../types";

/** One row per column: how many are in it now, how many came in the last day, and how long the in-flight ones wait. */
export function BoardOverview({ columns, copy, locale }: { columns: readonly (BoardColumnData & { key: ColumnKey })[]; copy: BoardCopy; locale: Locale }) {
  const number = new Intl.NumberFormat(locale);
  const age = (seconds: number | null) => (seconds === null ? copy.overview.none : duration(seconds, locale));
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <Table>
        <caption className="px-4 py-3 text-start text-sm text-muted-foreground">{copy.overview.caption}</caption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">{copy.overview.column}</TableHead>
            <TableHead scope="col" className="text-end">{copy.overview.now}</TableHead>
            <TableHead scope="col" className="text-end">{copy.overview.lastDay}</TableHead>
            <TableHead scope="col" className="text-end">{copy.overview.median}</TableHead>
            <TableHead scope="col" className="text-end">{copy.overview.oldest}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {columns.map((column) => (
            <TableRow key={column.key} data-column={column.key}>
              <TableHead scope="row" className="font-semibold text-ink">{copy.columns[column.key]}</TableHead>
              <TableCell className="text-end font-mono tabular-nums">
                {column.countAtLeast ? copy.atLeast.replace("{count}", number.format(column.count)) : number.format(column.count)}
              </TableCell>
              <TableCell className="text-end font-mono tabular-nums">{number.format(column.enteredLastDay)}</TableCell>
              <TableCell className="text-end font-mono tabular-nums">{age(column.medianAgeSeconds)}</TableCell>
              <TableCell className="text-end font-mono tabular-nums">{age(column.oldestAgeSeconds)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
