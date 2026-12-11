"use client";

import "./globals.css";
import { themeScript } from "@/shared/theme";
import en from "@/shared/i18n/dictionaries/en.json";

// Shown only when the root layout itself fails, so it has no layout, dictionary or fonts.
// English only: the language comes from the layout that just failed.
export default function GlobalError({ retry }: { error: Error; retry: () => void }) {
  const copy = en.error;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="bg-paper text-ink">
        <title>{`${copy.title} | ${en.meta.title}`}</title>
        <main className="mx-auto max-w-2xl px-6 pt-24">
          <h1 className="text-4xl font-extrabold">{copy.title}</h1>
          <p className="mt-4 text-lg text-muted">{copy.lede}</p>
          <button type="button" onClick={() => retry()} className="mt-8 min-h-11 rounded-md bg-ink px-4 font-semibold text-paper">
            {copy.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
