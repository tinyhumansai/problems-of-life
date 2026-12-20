// A person's profile: who they are on GitHub, where they stand, what they earned, what they proved and
// what they sent last. Everything comes from GET /api/users/{handle}.

import { Link } from "react-router";
import { Avatar, AvatarFallback, AvatarImage, GitHubIcon, XIcon } from "@/shared/design-system";
import { formatCents } from "@/shared/api";
import type { Locale } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { newTab } from "@/shared/site";
import { useMemo } from "react";
import { bannerSpec } from "../lib/banner-spec";
import { orderAchievements, shareUrl } from "../lib/profile";
import { shareLabels } from "../lib/share-labels";
import type { Profile, ProfileStats } from "../types";
import { AchievementCard } from "./AchievementCard";
import { ActivityGrid } from "./ActivityGrid";
import { XShareDialog } from "./XShareDialog";
import { localePath } from "@/shared/i18n";

interface ProfileViewProps {
  profile: Profile;
  dict: Pick<Dictionary, "profile" | "answersLive">;
  locale: Locale;
  /** The signed-in person is looking at their own page. */
  own: boolean;
}

const say = (text: string, values: Record<string, string | number>) =>
  Object.entries(values).reduce((out, [key, value]) => out.replaceAll(`{${key}}`, String(value)), text);

const statOrder: (keyof Dictionary["profile"]["stats"] & keyof ProfileStats)[] = [
  "proved",
  "firstProofs",
  "sent",
  "pieces",
  "reductions",
  "topics",
  "activeDays",
  "votesReceived",
  "proposed",
  "formalized",
  "backed",
  "prizes",
];

export function ProfileView({ profile: p, dict, locale, own }: ProfileViewProps) {
  const copy = dict.profile;
  const n = new Intl.NumberFormat(locale);
  const date = (iso: string) => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso));
  const banner = useMemo(() => bannerSpec(p, copy, locale), [p, copy, locale]);
  const achievements = orderAchievements(p.achievements);
  const earned = achievements.filter((a) => a.tier > 0).length;
  const statsLine = say(copy.statsLine, { proved: p.stats.proved, firstProofs: p.stats.firstProofs, sent: p.stats.sent });
  const problemHref = (id: string) => localePath(locale, `/problems/${id}`);
  const creditLabel = (credit: string | null) =>
    credit === "first_proof" ? copy.firstProof : credit === "also_proved" ? copy.alsoProved : null;

  return (
    <article className="pt-12">
      <header className="flex flex-wrap items-center gap-6">
        <Avatar className="size-24 ring-2 ring-line">
          <AvatarImage src={p.avatarUrl} alt="" />
          <AvatarFallback className="font-display text-3xl">{p.handle.slice(0, 1).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl font-bold tracking-tight break-words sm:text-4xl">{p.handle}</h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <a {...newTab} href={p.githubUrl} className="inline-flex items-center gap-1.5 font-semibold text-ink underline-offset-4 hover:underline">
              <GitHubIcon className="size-4" />
              {say(copy.github, { handle: p.handle })}
            </a>
            {p.joinedAt && <span>{say(copy.joined, { date: date(p.joinedAt) })}</span>}
          </p>
        </div>
        <dl className="flex gap-8">
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{copy.rank}</dt>
            <dd className="mt-1 font-display text-3xl font-bold tabular-nums">{p.rank ? `#${p.rank}` : <span className="text-base text-muted-foreground">{copy.unranked}</span>}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{copy.points}</dt>
            <dd className="mt-1 font-display text-3xl font-bold tabular-nums">{n.format(p.points)}</dd>
            {p.scoringVersion ? (
              <dd className="mt-1 text-xs text-muted-foreground">
                {say(copy.pointsBreakdown, {
                  proof: n.format(p.proofPoints ?? 0), reduction: n.format(p.reductionPoints ?? 0),
                  contribution: n.format(p.contributionPoints ?? 0),
                  deductions: n.format(p.pointDeductions ?? 0), tiny: n.format(p.boost), stars: n.format(p.starMultiplier ?? 1),
                })}
              </dd>
            ) : null}
          </div>
        </dl>
        <XShareDialog text={say(copy.shareText, { stats: statsLine })} url={shareUrl(p.handle)} banner={banner} labels={shareLabels(copy)} trigger={
          <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/85">
            <XIcon className="size-4" />{copy.share}
          </button>
        } />
      </header>

      <section className="mt-12">
        <h2 className="sr-only">{copy.stats.title}</h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {statOrder
            .filter((key) => key === "proved" || key === "sent" || key === "firstProofs" || (p.stats[key] ?? 0) > 0)
            .map((key) => (
              <div key={key} className="rounded-lg border border-line bg-surface p-4">
                <dt className="text-xs text-muted-foreground">{copy.stats[key]}</dt>
                <dd className="mt-1 font-display text-2xl font-bold tabular-nums">
                  {key === "prizes" && p.stats.prizeCents > 0 ? formatCents(p.stats.prizeCents, locale) : n.format(p.stats[key] ?? 0)}
                </dd>
              </div>
            ))}
        </dl>
      </section>

      <ActivityGrid days={p.activityDays ?? []} copy={copy.activity} locale={locale} />

      <section className="mt-14">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-bold">{copy.achievements.title}</h2>
          <p className="text-sm text-muted-foreground">{say(copy.achievements.count, { earned, total: achievements.length })}</p>
        </div>
        <p className="mt-2 max-w-prose text-muted-foreground">{copy.achievements.lede}</p>
        <ul className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {achievements.map((a) => (
            <AchievementCard key={a.id} achievement={a} profile={p} copy={copy} locale={locale} shareable={own} />
          ))}
        </ul>
      </section>

      <div className="mt-14 grid grid-cols-1 gap-12 lg:grid-cols-2">
        <section>
          <h2 className="font-display text-xl font-bold">{copy.provedTitle}</h2>
          {p.proved.length === 0 ? (
            <p className="mt-4 text-muted-foreground">{copy.provedEmpty}</p>
          ) : (
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {p.proved.map((row) => (
                <li key={row.problem} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                  <Link to={problemHref(row.problem)} className="min-w-0 font-semibold hover:underline hover:underline-offset-4">{row.title}</Link>
                  <span className="flex gap-3 text-xs text-muted-foreground">
                    {row.parent && <span>{copy.piece}</span>}
                    {creditLabel(row.credit) && <span className={row.credit === "first_proof" ? "font-semibold text-litmus" : ""}>{creditLabel(row.credit)}</span>}
                    <span>{date(row.at)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h2 className="font-display text-xl font-bold">{copy.recentTitle}</h2>
          {p.recent.length === 0 ? (
            <p className="mt-4 text-muted-foreground">{copy.recentEmpty}</p>
          ) : (
            <table className="mt-4 w-full table-fixed text-sm">
              <thead className="border-b border-line text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 text-start font-semibold">{copy.columns.problem}</th>
                  <th scope="col" className="w-28 py-2 text-start font-semibold">{copy.columns.verdict}</th>
                  <th scope="col" className="hidden w-28 py-2 text-start font-semibold sm:table-cell">{copy.columns.when}</th>
                  <th scope="col" className="w-14 py-2 text-end font-semibold">{copy.columns.votes}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {p.recent.map((row) => (
                  <tr key={row.seq}>
                    <td className="truncate py-2 pe-3">
                      <Link to={problemHref(row.problem)} className="hover:underline hover:underline-offset-4">{row.title}</Link>
                    </td>
                    <td className={`py-2 pe-3 ${row.status === "proved" ? "font-semibold text-proved" : row.status === "not_proved" ? "text-refuted" : "text-muted-foreground"}`}>
                      {dict.answersLive.status[row.status]}
                    </td>
                    <td className="hidden py-2 pe-3 text-muted-foreground sm:table-cell">{date(row.receivedAt)}</td>
                    <td className="py-2 text-end tabular-nums">{n.format(row.votes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </article>
  );
}
