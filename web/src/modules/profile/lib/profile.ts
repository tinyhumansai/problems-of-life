import { useMemo } from "react";
import type { Loaded } from "@/shared/api";
import { fieldState, ProfileDocument, useQuery, type ProfileQuery } from "@/shared/graphql";
import { siteUrl } from "@/shared/site";
import { achievementIds, type Achievement, type AchievementId, type Credit, type Profile } from "../types";

type GraphProfile = NonNullable<ProfileQuery["user"]>;
const opt = <T,>(value: T | null | undefined): T | undefined => value ?? undefined;

/** The GraphQL profile as GET /api/users/{handle} answered it: lists the server left null are []. */
export function profileFromGraph(user: GraphProfile): Profile {
  return {
    ...user,
    scoringVersion: opt(user.scoringVersion),
    achievements: (user.achievements ?? []).map((a) => ({ ...a, id: a.id as AchievementId, kind: a.kind === "trophy" ? "trophy" : "badge", tiers: a.tiers ?? [] })),
    proved: (user.proved ?? []).map((p) => ({ ...p, credit: p.credit as Credit })),
    activityDays: user.activityDays ?? [],
    recent: (user.recent ?? []).map((r) => ({ ...r, credit: r.credit as Credit, status: r.status as Profile["recent"][number]["status"] })),
  };
}

/**
 * A person's public profile, in one request (graphql/profile.graphql). An unknown handle is a 404
 * not_found error and a server without profiles is "off", as the REST route said.
 */
export function useProfile(handle: string): [Loaded<Profile>, () => void] {
  const query = useQuery(ProfileDocument, { handle });
  const state = useMemo((): Loaded<Profile> => {
    const user = fieldState(query, (d) => d.user, "user");
    return user.kind === "ready" ? { kind: "ready", data: profileFromGraph(user.data) } : user;
  }, [query]);
  return [state, query.reload];
}

const numerals = ["", "I", "II", "III", "IV", "V", "VI"];
/** Tier 2 → "II". */
export const roman = (tier: number): string => numerals[tier] ?? String(tier);

/**
 * The achievements in the order the site shows them: earned first (trophies before badges), then the
 * ones closest to being earned. Ids the site does not know are dropped, so a newer server breaks nothing.
 */
export function orderAchievements(list: Achievement[]): Achievement[] {
  const known = list.filter((a) => (achievementIds as readonly string[]).includes(a.id));
  const closeness = (a: Achievement) => (a.next ? a.have / a.next : 1);
  return known.slice().sort((a, b) => {
    if ((a.tier > 0) !== (b.tier > 0)) return a.tier > 0 ? -1 : 1;
    if (a.tier > 0 && a.kind !== b.kind) return a.kind === "trophy" ? -1 : 1;
    if (a.tier > 0) return b.tier / b.tiers.length - a.tier / a.tiers.length || achievementIds.indexOf(a.id) - achievementIds.indexOf(b.id);
    return closeness(b) - closeness(a) || achievementIds.indexOf(a.id) - achievementIds.indexOf(b.id);
  });
}

/** The page X fetches for the share picture; people who click it land on the profile. */
export function shareUrl(handle: string, achievement?: AchievementId): string {
  const base = `${siteUrl}/share/u/${encodeURIComponent(handle)}`;
  return achievement ? `${base}?a=${achievement}` : base;
}

/** X's compose page with the text and link filled in. */
export function xIntent(text: string, url: string): string {
  return `https://x.com/intent/post?${new URLSearchParams({ text, url }).toString()}`;
}

/** How far toward the next tier, 0 to 1: `have` out of `next`, as the text beside the bar says. */
export function progressOf(a: Achievement): number {
  if (a.next === null) return 1;
  return Math.min(Math.max(a.have / Math.max(a.next, 1), 0), 1);
}
