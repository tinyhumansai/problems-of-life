import { getDictionary, getLocale } from "@/shared/i18n/dictionaries";
import { NotFoundView } from "@/shared/layout/NotFoundView";

// For notFound() called inside a page. Unknown URLs are handled by app/global-not-found.tsx.
export default async function NotFound() {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  return <NotFoundView copy={dict.notFound} locale={locale} />;
}
