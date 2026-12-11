import { lang } from "next/root-params";
import { notFound } from "next/navigation";
import { hasLocale, type Locale } from "./config";
import type en from "./dictionaries/en.json";

export type Dictionary = typeof en;

// English is the source of truth. The Dictionary type makes `tsc` fail if another file misses a key.
const dictionaries: Record<Locale, () => Promise<Dictionary>> = {
  en: () => import("./dictionaries/en.json").then((m) => m.default),
};

/** The current locale, from the [lang] root segment. Server Components only. */
export async function getLocale(): Promise<Locale> {
  const value = await lang();
  if (!hasLocale(value)) notFound();
  return value;
}

/** The dictionary for the current page. Server Components only. */
export async function getDictionary(): Promise<Dictionary> {
  return loadDictionary(await getLocale());
}

/** The dictionary for a known locale. For routes that cannot read root params, such as image routes. */
export function loadDictionary(locale: Locale): Promise<Dictionary> {
  return dictionaries[locale]();
}
