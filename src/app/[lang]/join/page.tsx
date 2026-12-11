import type { Metadata, ResolvingMetadata } from "next";
import { JoinGuide } from "@/modules/join";
import { getDictionary, getLocale } from "@/shared/i18n/dictionaries";
import { pageMetadata } from "@/shared/site";

export async function generateMetadata(_: unknown, parent: ResolvingMetadata): Promise<Metadata> {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  return pageMetadata(parent, { title: dict.join.title, description: dict.join.lede, path: `/${locale}/join` });
}

export default async function JoinPage() {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  return <JoinGuide dict={dict} locale={locale} />;
}
