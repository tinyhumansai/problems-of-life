import type { Metadata, ResolvingMetadata } from "next";
import { Leaderboard } from "@/modules/leaderboard";
import { getDictionary, getLocale } from "@/shared/i18n/dictionaries";
import { pageMetadata } from "@/shared/site";

export async function generateMetadata(_: unknown, parent: ResolvingMetadata): Promise<Metadata> {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  return pageMetadata(parent, { title: dict.leaderboard.title, description: dict.leaderboard.lede, path: `/${locale}/leaderboard` });
}

export default async function LeaderboardPage() {
  return <Leaderboard copy={(await getDictionary()).leaderboard} />;
}
