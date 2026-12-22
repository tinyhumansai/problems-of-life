import type { Status } from "@/shared/design-system";

// One list each, in the order the filters and the sorts use them. The union types come from the
// lists, so adding a topic or a kind here is enough: `tsc` then asks for its dictionary label.
export const topics = ["physics", "chemistry", "astronomy", "quantum", "biology"] as const;
export type Topic = (typeof topics)[number];

export const kinds = ["problem", "pipeline-test"] as const;
export type Kind = (typeof kinds)[number];

/** What answering a problem takes. Easiest first, so a newcomer can find somewhere to start. */
export const efforts = ["easy", "medium", "hard"] as const;
export type Effort = (typeof efforts)[number];

/**
 * How many people a solved claim would bear on, as a band. Widest last, so the order reads as a
 * scale. A band is our estimate unless the problem carries a `reachNote`, which cites a figure.
 */
export const reaches = ["under-1k", "1k-100k", "100k-10m", "10m-1b", "1b-plus"] as const;
export type Reach = (typeof reaches)[number];

/** What a problem is for: an answer that moves a decision, or one that explains something. */
export const uses = ["decides", "explains"] as const;
export type Use = (typeof uses)[number];

/** A listed problem: one folder in problems/<id>/, the files the verifier checks. */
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
  /**
   * Reductions (docs/reductions.md). `parent` is set on a piece: a smaller problem that fills one gap,
   * `gap`, of its parent's plan. `plan` is the parent's reduction.totum.py, `reduction` who wrote it,
   * and `children` the pieces, worked out from their `parent` fields. `pieces` counts them and how
   * many are proved. A problem with no plan has `plan: null` and no children.
   */
  parent: string | null;
  gap: string | null;
  plan: string | null;
  reduction: Reduction | null;
  children: string[];
  pieces: { total: number; proved: number };
  /** Set when every piece is proved and totum checked that the plan gives this problem from them. */
  provedByPieces: { at: string } | null;
  /** What verifier/plan_check.py found in the plan; null without a plan or before the API sends it. */
  planCheck: PlanCheck | null;
}

/** The check of a reduction plan (docs/reductions.md): whether totum proves the parent from the gaps it states. */
export interface PlanCheck {
  status: "queued" | "checked" | "refused";
  at: string | null;
  error: string | null;
  /** The plan's parent theorem states this problem's pinned statement. */
  parentMatches: boolean;
  gaps: PlanGap[];
}

/** One gap the plan states, and the piece linked to it; `matches` when the piece's statement is the gap's. */
export interface PlanGap {
  why: string;
  theorem: string;
  statementSha256: string;
  piece: string | null;
  matches: boolean;
}

/** Who broke a problem down, and when. */
export interface Reduction {
  by: string;
  at: string | null;
}

/** A problem waiting for a statement the verifier can check. Shown, never answerable. */
export interface UpcomingProblem {
  id: string;
  title: string;
  topic: Topic;
  summary: string;
  waitingOn: string;

  /** The full official Python statement, while its acceptance claim is still being formalized. */
  program?: string;
  link: string;
  /** The heading it was listed under where it came from, e.g. "Condensed matter physics". */
  field?: string;
  /** Where it was taken from. Absent when we wrote it ourselves. */
  source?: string;
  /** The licence that source is under, so the page can credit it. */
  license?: string;
  /** The whole bullet, untruncated. The summary may be a first sentence; this never is. */
  detail?: string;
  /** Articles worth reading next, taken from the links in the bullet itself. */
  articles?: { title: string; url: string }[];
  /** The list it was read from, and the revision, so a reader can check what we read. */
  sourceUrl?: string;
  /** A Wikipedia revision id, or a totum commit. */
  revision?: string | number;
  /** Library programs the problem names or would build on. Only on gaps read from totum. */
  programs?: string[];
  /** What a person would get out of it, in plain words. Only on the hand-written ones. */
  goal?: string;
  /** The chemistry or physics claim underneath the headline. This is what would be checked. */
  claim?: string;
  /** Why the problem is worth anyone's time, with its numbers. */
  matters?: string;
  /** Where the claim stops. On these it marks the seam where chemistry ends and biology starts. */
  doesNotProve?: string;
  sources?: { label: string; url: string }[];
  /** Copy that repeats a claim near a disease, and waits for a person to sign it off. */
  needsApproval?: boolean;
  /** What answering it takes. Only on the hand-written ones. */
  effort?: Effort;
  /** How many people it would bear on, as a band. Only on the hand-written ones. */
  reach?: Reach;
  /** The figure the band rests on, with its source. Absent when the band is our own estimate. */
  reachNote?: string;
  /**
   * Funny on the surface, serious underneath: toast, a spinning coin, a cup of coffee. The claim is
   * checked like any other, and the reach is set honestly, which is usually small — what a solved
   * toast problem buys is the principle, not the toast.
   */
  playful?: boolean;
  /**
   * The decision that changes if the claim is proved, and who makes it. Knowing a number does not
   * move what money and infrastructure decide, so a problem that cannot name one is not pretending:
   * it carries `explanatory` instead.
   */
  lever?: string;
  explanatory?: boolean;
}

/**
 * A big question the site pitches (data/clean/grand-bounties.json). It is shown only as the checkable
 * problems under it, its pieces: listed problems or problems being stated.
 */
export interface GrandBounty {
  id: string;
  title: string;
  tagline: string;
  pitch: string;
  /** What a proof of its pieces would not show. Shown with it, every time. */
  doesNotShow: string;
  topic: Topic;
  pieces: string[];
}
