import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import upcoming from "@data/clean/upcoming-problems.json";
import type { Kind, Problem, Topic, UpcomingProblem } from "../types";

// Synchronous reads of repo files: Next prerenders them into static pages (no request data).
const root = path.join(process.cwd(), "problems");
const read = (id: string, file: string) => readFileSync(path.join(root, id, file), "utf8");

function readProblem(id: string): Problem {
  const meta = JSON.parse(read(id, "problem.json")) as Record<string, string>;
  const program = read(id, "problem.chem.py");
  return {
    id,
    title: meta.title,
    topic: meta.topic as Topic,
    kind: (meta.kind ?? "problem") as Kind,
    // ponytail: open while a sorry(...) is left in the merged file, proved once an answer removes it.
    // Refuted needs the judge's verdicts; read them from GitHub when refutations are supported.
    status: /\bsorry\(/.test(program) ? "open" : "proved",
    theorem: meta.theorem,
    proves: meta.proves,
    doesNotProve: meta.doesNotProve,
    source: meta.source,
    statement: read(id, "statement.txt").trimEnd(),
    program: program.trimEnd(),
  };
}

/** Every listed problem, real problems before pipeline tests. */
export function getProblems(): Problem[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(root, entry.name, "problem.json")))
    .map((entry) => readProblem(entry.name))
    .sort((a, b) => Number(a.kind === "pipeline-test") - Number(b.kind === "pipeline-test") || a.title.localeCompare(b.title));
}

export function getProblem(id: string): Problem | undefined {
  return getProblems().find((problem) => problem.id === id);
}

export function getUpcomingProblems(): UpcomingProblem[] {
  return upcoming.problems as UpcomingProblem[];
}

/** The litmas install line, read from the workflow so the guide and the Action never disagree. */
export function getLitmasInstall(): string {
  const workflow = readFileSync(path.join(process.cwd(), ".github/workflows/check-answer.yml"), "utf8");
  const spec = workflow.match(/^\s*LITMAS:\s*(\S+)\s*$/m)?.[1];
  if (!spec) throw new Error("LITMAS not found in .github/workflows/check-answer.yml");
  return `pip install "${spec}"`;
}

/** The commands that check an answer locally, the same ones the Action runs. */
export function answerCommands(id: string) {
  return {
    install: getLitmasInstall(),
    check: `chemlean --no-sorry --proofs proofs.json problems/${id}/problem.chem.py`,
    certificate: "python -m chemlean.certificates proofs.json",
  };
}
