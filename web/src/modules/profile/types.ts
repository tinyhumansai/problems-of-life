// What GET /api/users/{handle} returns.

export const achievementIds = [
  "first-answer",
  "solver",
  "first-proof",
  "piece-solver",
  "reducer",
  "polymath",
  "regular",
  "well-received",
  "proposer",
  "formalizer",
  "backer",
  "prize-winner",
  "top-ten",
  "early",
] as const;
export type AchievementId = (typeof achievementIds)[number];

export interface Achievement {
  id: AchievementId;
  kind: "badge" | "trophy";
  /** How many thresholds `have` reaches; 0 is not earned. */
  tier: number;
  tiers: number[];
  have: number;
  /** The next threshold, or null when every tier is reached. */
  next: number | null;
  earnedAt: string | null;
}

export type Credit = "first_proof" | "also_proved" | "duplicate_proof" | "pipeline_test" | "none" | null;

export interface ProfileStats {
  sent: number;
  proved: number;
  firstProofs: number;
  pieces: number;
  reductions: number;
  topics: number;
  activeDays: number;
  votesReceived: number;
  proposed: number;
  formalized?: number;
  backed: number;
  backedCents: number;
  prizes: number;
  prizeCents: number;
}

export interface Profile {
  handle: string;
  githubId: number;
  renamed: boolean;
  avatarUrl: string;
  githubUrl: string;
  joinedAt: string | null;
  rank: number | null;
  points: number;
  scoringVersion?: number;
  proofPoints?: number;
  reductionPoints?: number;
  contributionPoints?: number;
  pointDeductions?: number;
  starMultiplier?: number;
  boost: number;
  wallet: string | null;
  tiny: number | null;
  stats: ProfileStats;
  achievements: Achievement[];
  proved: { problem: string; title: string; credit: Credit; at: string; parent: string | null; topic?: string | null }[];
  recent: {
    seq: number;
    problem: string;
    title: string;
    status: "pending" | "claimed" | "proved" | "not_proved" | "error";
    credit: Credit;
    receivedAt: string;
    votes: number;
    topic?: string | null;
  }[];
  /** Public events per UTC day over the last 182 days, oldest first; only days with one. */
  activityDays: { day: string; count: number }[];
  updatedAt: string;
}
