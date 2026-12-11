import Link from "next/link";
import { LitmusStrip } from "@/shared/design-system";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import type { Locale } from "@/shared/i18n/config";

/** The 404 body: an undipped strip, what happened, and where to go. */
export function NotFoundView({ copy, locale }: { copy: Dictionary["notFound"]; locale: Locale }) {
  return (
    <section className="flex max-w-2xl items-start gap-6 pt-16 sm:gap-10">
      <LitmusStrip status="open" progress={0} size="lg" />
      <div>
        <p className="font-mono text-sm text-muted">{copy.code}</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold sm:text-5xl">{copy.title}</h1>
        <p className="mt-4 max-w-prose text-lg text-muted">{copy.lede}</p>
        <ul className="mt-8 space-y-3">
          <li>
            <Link href={`/${locale}#problems`} className="font-semibold text-proved underline underline-offset-4">
              {copy.back}
            </Link>
          </li>
          <li>
            <Link href={`/${locale}#how`} className="underline underline-offset-4">{copy.how}</Link>
          </li>
          <li>
            <Link href={`/${locale}/design-system`} className="underline underline-offset-4">{copy.designSystem}</Link>
          </li>
        </ul>
      </div>
    </section>
  );
}
