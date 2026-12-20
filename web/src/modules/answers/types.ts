// Shapes the answers API returns (docs/answer-protocol.md). Plain types only: safe to import anywhere,
// including client components.

export type AnswerStatus = "pending" | "claimed" | "proved" | "not_proved" | "error";
export type CreditKindName = "first_proof" | "also_proved" | "duplicate_proof" | "pipeline_test" | "none";

export interface SubmitResponse {
  id: string;
  seq: number;
  status: AnswerStatus;
  /** "requeued": the same bytes had ended in error with no verdict, and are back in the queue. */
  duplicate: "already_received" | "requeued" | null;
  receipt: ReceiptV1 | ReceiptV2;
  receiptSignature: { alg: "Ed25519"; keyId: string; sig: string };
  readToken: string;
  statusUrl: string;
}

interface ReceiptBase {
  seq: number;
  id: string;
  handle: string;
  githubId: number;
  problem: string;
  statementSha256: string;
  receivedAt: string;
  sigDigest: string;
}

/** The receipt of an answer of one file (manifest v1). */
export interface ReceiptV1 extends ReceiptBase {
  v: 1;
  file: AnswerFileRef;
}

/** The receipt of an answer of several files (manifest v2, protocol 1.1): no `file`. */
export interface ReceiptV2 extends ReceiptBase {
  v: 2;
  entry: string;
  files: AnswerFileRef[];
  filesHash: string;
}

export interface AnswerFileRef {
  name: string;
  size: number;
  sha256: string;
}

export interface SubmissionStatusView {
  id: string;
  seq: number;
  handle: string;
  problem: string;
  status: AnswerStatus;
  receivedAt: string;
  judgedAt: string | null;
  /** `reason` and `provedInstead` come from the private answer: only with the receipt's read token. */
  verdict: {
    result: "proved" | "not_proved" | "error";
    reason: string | null;
    provedInstead: string | null;
    /** An advisory note from a language model (private, optional): never part of the verdict. */
    hint?: { category: "syntax" | "sorry_left" | "wrong_claim" | "timeout" | "other"; text: string } | null;
  } | null;
  credit: { kind: CreditKindName; provisional: boolean } | null;
  /** For a v2 answer: name = entry, size = total, sha256 = files hash. */
  file: AnswerFileRef;
  /** The file the checker runs. Absent from servers older than protocol 1.1. */
  entry?: string;
  /** Every file: one for a v1 answer. Absent from servers older than protocol 1.1. */
  files?: AnswerFileRef[];
}

/** One row of a problem's answers table. */
export interface AnswerRow {
  seq: number;
  handle: string;
  receivedAt: string;
  status: AnswerStatus;
  credit: CreditKindName | null;
  provisional: boolean;
  /** Upvotes (growth plan, section 2), voted on by the receipt number as a string. Absent from servers older than votes. */
  votes?: number;
}

export interface ProblemAnswers {
  problem: string;
  /** "open", "proved" (a first proof is final) or "proving" (a first proof waits on earlier answers). */
  state: "open" | "proved" | "proving";
  firstProof: { seq: number; handle: string } | null;
  counts: { sent: number; waiting: number; proved: number };
  answers: AnswerRow[];
  /** Pass as ?before= for the next, older page; null when there is none. Absent on older servers. */
  nextBefore?: number | null;
}

/** One proved answer (GET /api/problems/{id}/proofs, docs/answer-protocol.md section 12). */
export interface ProofRow {
  /** The answer's id: GET /api/submissions/{id}/files/{name} returns each file as text, /proof.zip all of them. */
  id: string;
  seq: number;
  handle: string;
  receivedAt: string;
  judgedAt: string | null;
  /** The answer firstProof names on GET /api/problems/{id}/answers. */
  first: boolean;
  credit: CreditKindName | null;
  provisional: boolean;
  /** Absent on servers older than the field. */
  problem?: string;
  /** Every file of the answer, in order: one for an answer sent with manifest v1, possibly several later. Absent on older servers: use `file`. */
  files?: ProofFileRef[];
  /** The first file. */
  file: ProofFileRef;
  /** The file the checker runs: always files[0].name. Names may hold folders (`lib/x.totum.py`).
   * Absent from servers older than protocol 1.1. */
  entry?: string;
}

export interface ProofFileRef {
  name: string;
  size: number;
  sha256: string;
}

/** A problem's proved answers whose files are still stored, oldest first, at most 50. */
export interface ProblemProofs {
  problem: string;
  proofs: ProofRow[];
}

export type LeaderboardWindow = "24h" | "7d" | "all";

export interface LeaderboardResponse {
  rows: LeaderboardRow[];
  scoringVersion?: number;
  /** Available GitHub-star multiplier, before or after scoring launches. */
  starMultiplier?: number;
  /** Pre-launch fixed star bonus when the multiplier is off. */
  starBonusPoints?: number;
}

export interface LeaderboardRow {
  rank: number;
  githubId: number;
  handle: string;
  /** GitHub has since given this handle to another account: it is the name this one used. */
  renamed: boolean;
  firstProofs: number;
  proved: number;
  sent: number;
  /** Ranked points. Absent on older servers. */
  points?: number;
  scoringVersion?: number;
  proofPoints?: number;
  reductionPoints?: number;
  contributionPoints?: number;
  pointDeductions?: number;
  starMultiplier?: number;
  /** The TINY boost, 1 without an eligible wallet. */
  boost?: number;
  /** A short form of their verified wallet address, or null. */
  wallet?: string | null;
  /** The TINY tier threshold they reached, or null. */
  tiny?: number | null;
  /** Places moved since the first read of today (UTC): positive is up. Null when that read did not rank them. */
  rankChange?: number | null;
}

export interface ProblemView {
  id: string;
  title: string;
  kind: "problem" | "pipeline-test";
  theorem: string;
  statement: string;
  statementSha256: string;
  open: boolean;
  /** The pinned totum spec. */
  totum: string;
  limits: { cpuSeconds: number; wallSeconds: number; memoryMb: number };
}

export interface SearchResponse {
  mode: "hybrid" | "keyword";
  results: {
    id: string;
    kind: "problem" | "proof" | "solution" | "code";
    repository: string;
    title: string;
    href: string;
    problem: string | null;
    submission: string | null;
    path: string | null;
    startLine: number | null;
    endLine: number | null;
    symbols: { kind: string; name: string; scope: string; line: number }[];
  }[];
}
