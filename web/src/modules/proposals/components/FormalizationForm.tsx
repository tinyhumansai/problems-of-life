import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useApiData } from "@/shared/api";
import { Badge, Button, PromptBox, RewardChip, Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/design-system";
import { siteUrl } from "@/shared/site";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { fetchFormalizations, submitFormalization } from "../lib/proposals-api";
import type { FormalizationTopic } from "../types";

interface Props {
  id: string;
  copy: Dictionary["proposed"]["formalization"];
  loginHref: string;
}

const topics: FormalizationTopic[] = ["physics", "astronomy", "chemistry", "quantum"];
const field = "mt-1 block w-full rounded-md border border-line bg-paper p-2 text-base font-normal";

export function FormalizationForm({ id, copy, loginHref }: Props) {
  const [drafts, reloadDrafts] = useApiData(() => fetchFormalizations(id), id);
  const [message, setMessage] = useState<string | null>(null);
  const [scope, setScope] = useState("");
  const [sending, setSending] = useState(false);
  const signedOut = drafts.kind === "error" && drafts.error.kind === "unauthorized";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("program");
    if (!(file instanceof File) || !file.name.endsWith(".totum.py") || file.size === 0 || file.size > 16_384) {
      setMessage(copy.fileError);
      return;
    }
    // The 20-2000 limit mirrors the server rule in
    // cli/problemsoflife/tools.py, which strips the scope and counts
    // Unicode code points (Python len), not UTF-16 units; scopeCount/
    // scopeError repeat the numbers in copy. Validate and submit the
    // same trimmed value so the two checks cannot disagree.
    const trimmedScope = scope.trim();
    const scopeLength = [...trimmedScope].length;
    if (scopeLength < 20 || scopeLength > 2000) {
      setMessage(copy.scopeError);
      return;
    }
    setMessage(null);
    setSending(true);
    try {
      const program = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      const result = await submitFormalization(id, {
        program,
        scope: trimmedScope,
        topic: data.get("topic") as FormalizationTopic,
      });
      if (result.ok) {
        form.reset();
        setScope("");
        setMessage(copy.received);
        reloadDrafts();
      } else if (result.error.kind === "http" && result.error.status === 429) {
        setMessage(copy.limited);
      } else {
        const reason = result.error.kind === "http" ? result.error.message : "";
        setMessage(reason ? `${copy.error} ${reason}` : copy.error);
      }
    } catch {
      setMessage(copy.fileError);
    } finally {
      setSending(false);
    }
  };

  if (drafts.kind === "off") return null;
  const agentPrompt = copy.agentPrompt.replace("{url}", `${siteUrl}/llms.txt`).replace("{problem}", `${siteUrl}/problems/proposed/${id}`);

  return (
    <section aria-labelledby="formalize-title" className="rounded-2xl border border-litmus bg-litmus-soft p-4 sm:p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="formalize-title" className="font-display text-xl font-bold">{copy.title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{copy.prompt}</p>
        </div>
        <a className="shrink-0 text-sm underline underline-offset-4" href="https://github.com/tinyhumansai/problems-of-life/blob/main/docs/formalizations.md">
          {copy.guide}
        </a>
      </div>
      <div className="mt-3"><RewardChip {...copy.reward} /></div>
      <ol className="mt-3 flex flex-wrap gap-2 text-xs">
        {copy.steps.map((step, i) => (
          <li key={step} className="flex items-center gap-2 rounded-full bg-paper px-3 py-1">
            <span className="font-mono font-bold text-litmus">{i + 1}</span>{step}
          </li>
        ))}
      </ol>
      <Tabs defaultValue="agent" className="mt-4">
        <TabsList>
          <TabsTrigger value="agent">{copy.tabs.agent}</TabsTrigger>
          <TabsTrigger value="upload">{copy.tabs.upload}</TabsTrigger>
        </TabsList>
        <TabsContent value="agent" className="mt-3 space-y-3">
          <p className="text-sm text-muted-foreground">{copy.agentBody}</p>
          <PromptBox text={agentPrompt} label={copy.copyPrompt} done={copy.copied} />
        </TabsContent>
        <TabsContent value="upload" className="mt-3">
          {signedOut ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-paper p-4">
              <p className="text-sm">{copy.signInBody}</p>
              <Button asChild size="sm"><Link to={loginHref}>{copy.signIn}</Link></Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <label className="block rounded-lg border border-dashed border-litmus bg-paper p-4 text-sm font-medium">
                {copy.file}
                <span className="block text-xs font-normal text-muted-foreground">{copy.fileHint}</span>
                <input name="program" required type="file" accept=".py" className="mt-2 block w-full text-sm file:me-3 file:rounded-md file:border-0 file:bg-litmus file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-paper" />
              </label>
              <fieldset>
                <legend className="text-sm font-medium">{copy.topic}</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {topics.map((topic, i) => (
                    <label key={topic} className="cursor-pointer rounded-full border border-line bg-paper px-3 py-1 text-sm has-[:checked]:border-litmus has-[:checked]:bg-litmus has-[:checked]:text-paper has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus">
                      <input type="radio" name="topic" value={topic} defaultChecked={i === 0} className="sr-only" />
                      {copy.topics[topic]}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="block text-sm font-medium">
                {copy.scope}
                <textarea name="scope" required rows={3} value={scope} onChange={(event) => { setScope(event.target.value); if (message === copy.scopeError) setMessage(null); }} aria-describedby="formalization-scope-hint" className={field} />
                <span id="formalization-scope-hint" className="block text-xs font-normal text-muted-foreground">
                  {copy.scopeHint} {copy.scopeCount.replace("{count}", String([...scope.trim()].length))}
                </span>
              </label>
              <Button type="submit" disabled={sending}>{sending ? copy.sending : copy.submit}</Button>
            </form>
          )}
        </TabsContent>
      </Tabs>
      {message && <p role="status" className="mt-3 text-sm font-medium">{message}</p>}
      {drafts.kind === "ready" && drafts.data.formalizations.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <h3 className="text-sm font-semibold">{copy.drafts}</h3>
          <ul className="mt-2 space-y-3">
            {drafts.data.formalizations.map((draft) => (
              <li key={draft.id} className="border-s-2 border-line ps-3">
                <Badge variant="outline" className="border-current/20 bg-litmus-soft font-semibold text-litmus">{copy.status[draft.status]}</Badge>
                {draft.statement && <pre className="whitespace-pre-wrap break-words text-sm">{draft.statement}</pre>}
                {draft.checkError && <p className="text-sm">{draft.checkError}</p>}
                {draft.note && <p className="text-sm">{draft.note}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
