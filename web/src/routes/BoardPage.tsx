import { Board } from "@/modules/board";
import { localePath, useDictionary, useLocale } from "@/shared/i18n";
import { usePageMeta } from "@/shared/seo/usePageMeta";

export default function BoardPage() {
  const dict = useDictionary();
  const locale = useLocale();
  usePageMeta({ title: dict.board.title, description: dict.board.lede, path: localePath(locale, "/board"), siteName: dict.meta.title });
  return <Board copy={dict.board} stages={dict.queue.stages} topics={dict.problems.topic} load={dict.problems.load} locale={locale} />;
}
