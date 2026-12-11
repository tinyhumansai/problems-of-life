import Link from "next/link";
import { getDictionary, getLocale, type Dictionary } from "@/shared/i18n/dictionaries";
import type { Locale } from "@/shared/i18n/config";
import { LanguageSwitcher } from "@/shared/i18n";
import { ThemeSwitcher } from "@/shared/theme";

export async function SiteHeader() {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  return <SiteHeaderView dict={dict} locale={locale} />;
}

/** The header without reading the route; for pages outside the [lang] layout (global-not-found). */
export function SiteHeaderView({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link href={`/${locale}`} className="font-display text-lg font-extrabold" lang="en">
          {dict.meta.title}
        </Link>
        <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/${locale}/problems`}>{dict.nav.problems}</Link>
          <Link href={`/${locale}#how`}>{dict.nav.how}</Link>
          <Link href={`/${locale}/join`}>{dict.nav.join}</Link>
          <Link href={`/${locale}/leaderboard`}>{dict.nav.leaderboard}</Link>
        </nav>
        <div className="ms-auto flex flex-wrap items-center gap-3">
          <LanguageSwitcher current={locale} label={dict.nav.languages} />
          <ThemeSwitcher label={dict.theme.label} names={dict.theme} />
        </div>
      </div>
    </header>
  );
}
