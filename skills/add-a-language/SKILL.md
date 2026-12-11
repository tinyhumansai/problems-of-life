# Add a language

Only English ships today. Hindi, Spanish and Arabic were built and removed on 2026-12-11;
their files are in git history (commit f5eb866) if you need a starting point.

1. Add the code to `locales` and its own-language name to `localeNames` in `src/shared/i18n/config.ts`.
   Right-to-left? Add it to the `rtl` set there too.
2. Copy `src/shared/i18n/dictionaries/en.json` to `<code>.json` and translate every value. Keep the keys
   and `{placeholders}` exactly as they are. Keep `meta.title` as "Problems of Life".
3. Add one line to the `dictionaries` map in `src/shared/i18n/dictionaries.ts`.
4. Add cases for it to `scripts/check-i18n.ts` (the "removed locale" case there will need updating).
   Plural messages are objects (`{"one": ..., "other": ...}`); give every category the language uses.
5. Check: `npx tsc --noEmit` fails if a key is missing. Then `npm run build`, and open `/<code>` and
   `/<code>/design-system`. For RTL, check that `<html dir="rtl">` is set and the header mirrors.
6. Three places can't read the [lang] segment and use English directly. Each has a comment:
   `src/app/[lang]/error.tsx` (add the locale to `copyFor`), `src/app/global-not-found.tsx`
   (pick the language from the URL), and the share image's `alt` in `src/app/[lang]/opengraph-image.tsx`.
7. Fonts: every design's fonts in `src/shared/design-system/fonts.ts` are Latin only. For a new script, add a face
   that covers it, or accept the system fallback and note it in `brand/2026-12-11-colours.md`.
