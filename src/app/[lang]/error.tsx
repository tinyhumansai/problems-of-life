"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Button, LitmusStrip } from "@/shared/design-system";
import { hasLocale, type Locale } from "@/shared/i18n/config";
import en from "@/shared/i18n/dictionaries/en.json";

// An error boundary is a Client Component and cannot load the dictionary on the server,
// so it carries the `error` section of every locale. Add a line here with each new language.
const copyFor: Record<Locale, typeof en.error> = { en: en.error };

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const lang = useParams<{ lang: string }>().lang;
  const locale: Locale = hasLocale(lang) ? lang : "en";
  const copy = copyFor[locale];
  return (
    <section className="flex max-w-2xl items-start gap-6 pt-16 sm:gap-10">
      <LitmusStrip status="refuted" size="lg" />
      <div>
        <h1 className="font-display text-4xl font-extrabold sm:text-5xl">{copy.title}</h1>
        <p className="mt-4 max-w-prose text-lg text-muted">{copy.lede}</p>
        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Button onClick={() => retry()}>{copy.retry}</Button>
          <Link href={`/${locale}`} className="underline underline-offset-4">{copy.back}</Link>
        </div>
        {error.digest && (
          <p className="mt-8 font-mono text-sm text-muted">
            {copy.digest}: {error.digest}
          </p>
        )}
      </div>
    </section>
  );
}
