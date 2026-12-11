import { answerCommands, getProblems } from "@/modules/problems";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { repoUrl, siteUrl } from "@/shared/site";

/** Commands shown under a step, by step number (1-based). `<id>` stands for the problem's folder. */
export function stepCommands(): Record<number, string[]> {
  const commands = answerCommands("<id>");
  return { 2: [commands.install], 4: [commands.check, commands.certificate] };
}

/** join.txt: the join page as plain text, for agents. Same steps, same commands, every open problem. */
export function joinText(dict: Dictionary, locale: string): string {
  const copy = dict.join;
  const commands = stepCommands();
  const open = getProblems().filter((p) => p.status === "open");
  const lines = [`${dict.meta.title}: ${copy.title}`, "", copy.lede, "", `${copy.problemsTitle}:`];
  for (const p of open) {
    const tag = p.kind === "pipeline-test" ? ` (${dict.problems.kind["pipeline-test"]})` : "";
    lines.push(
      `- ${p.id}: ${p.title}${tag}`,
      `  theorem: ${p.theorem}`,
      `  file to change: problems/${p.id}/problem.chem.py`,
      `  pinned statement: problems/${p.id}/statement.txt`,
      `  page: ${siteUrl}/${locale}/problems/${p.id}`,
    );
  }
  if (open.length === 0) lines.push(`- ${dict.problems.empty}`);
  lines.push("");
  copy.steps.forEach((step, i) => {
    lines.push(`${i + 1}. ${step.title}`, `   ${step.body}`);
    for (const command of commands[i + 1] ?? []) lines.push(`   $ ${command}`);
    lines.push("");
  });
  lines.push(`${copy.rules.title}:`, ...copy.rules.items.map((item) => `- ${item}`), "", `${repoUrl}`, "");
  return lines.join("\n");
}
