import type { Status } from "@/shared/design-system";

export type Topic = "physics" | "chemistry" | "astronomy" | "quantum";
export type Kind = "problem" | "pipeline-test";

/** A listed problem: one folder in problems/<id>/, the same files the GitHub Action checks. */
export interface Problem {
  id: string;
  title: string;
  topic: Topic;
  kind: Kind;
  status: Status;
  theorem: string;
  proves: string;
  doesNotProve: string;
  source: string;
  /** statement.txt: what a passing certificate must state, line for line. */
  statement: string;
  /** problem.chem.py as it is on the default branch. */
  program: string;
}

/** A problem waiting for a statement the verifier can check. Shown, never answerable. */
export interface UpcomingProblem {
  id: string;
  title: string;
  topic: Topic;
  summary: string;
  waitingOn: string;
  link: string;
}
