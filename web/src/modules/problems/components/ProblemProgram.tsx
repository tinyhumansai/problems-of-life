import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { CodeBlock } from "@/shared/design-system";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { CatalogProgramDocument, fieldState, useQuery } from "@/shared/graphql";
import { apiUrl, newTab } from "@/shared/site";
import { Fetched } from "./Fetched";

/** A program longer than this many lines opens at a fixed height, with a button for the rest. */
export const longProgram = 30;

export function ProblemProgram({ id, copy, retry, locale = "en" }: { id: string; copy: Dictionary["problem"]["program"]; retry: string; locale?: string }) {
  const path = `/api/catalog/${encodeURIComponent(id)}/problem.totum.py` as const;
  // The problem page's query primes this, so it asks nothing there.
  const query = useQuery(CatalogProgramDocument, { id });
  const state = fieldState(query, (d) => d.catalogProgram, "catalogProgram");
  const reload = query.reload;
  const missing = state.kind === "error" && state.error.kind === "http" && state.error.code === "program_not_found";
  const [whole, setWhole] = useState(false);

  return (
    <>
      <h2 id="problem-program-heading" className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{copy.title}</h2>
      <p className="mt-2 max-w-prose text-muted-foreground">{copy.body}</p>
      <Fetched state={state} reload={reload} copy={{ loading: copy.loading, error: missing ? copy.missing : copy.error, retry }} rows={3} className="mt-4">
        {(program) => {
          const count = program.trimEnd().split("\n").length;
          const long = count > longProgram;
          return (
            <div className="mt-4 overflow-hidden rounded-lg border border-line">
              {/* The file's name and size, and the raw file, as a bar over the code. */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line bg-surface px-3 py-2 text-sm sm:px-4">
                <span className="flex items-baseline gap-3">
                  <code className="font-mono font-semibold">{copy.file}</code>
                  <span className="text-xs text-muted-foreground" data-program-lines>{(new Intl.PluralRules(locale).select(count) === "one" ? copy.lines.one : copy.lines.other).replace("{count}", new Intl.NumberFormat(locale).format(count))}</span>
                </span>
                <a {...newTab} href={apiUrl(path)} className="inline-flex min-h-8 items-center gap-1.5 text-muted-foreground underline decoration-line underline-offset-4 hover:decoration-current">
                  {copy.raw}<ArrowUpRight aria-hidden size={15} />
                </a>
              </div>
              <CodeBlock python lineNumbers source={program} className={`rounded-none! border-0! ${long && !whole ? "max-h-[32rem]" : ""}`} />
              {long && (
                <div className="border-t border-line bg-surface px-3 py-1.5 sm:px-4">
                  <button type="button" aria-expanded={whole} onClick={() => setWhole((w) => !w)} className="min-h-8 text-sm font-semibold underline decoration-line underline-offset-4 hover:decoration-current">
                    {whole ? copy.less : copy.more}
                  </button>
                </div>
              )}
            </div>
          );
        }}
      </Fetched>
    </>
  );
}
