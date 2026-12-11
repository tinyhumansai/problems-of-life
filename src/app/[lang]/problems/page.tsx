import type { Metadata, ResolvingMetadata } from "next";
import { getProblems, getUpcomingProblems, ProblemList, UpcomingList } from "@/modules/problems";
import { getDictionary, getLocale } from "@/shared/i18n/dictionaries";
import { pageMetadata } from "@/shared/site";

export async function generateMetadata(_: unknown, parent: ResolvingMetadata): Promise<Metadata> {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  return pageMetadata(parent, { title: dict.problems.title, description: dict.problems.lede, path: `/${locale}/problems` });
}

export default async function ProblemsPage() {
  const [dict, locale] = await Promise.all([getDictionary(), getLocale()]);
  const upcoming = getUpcomingProblems();
  return (
    <div className="pt-10">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">{dict.problems.title}</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">{dict.problems.lede}</p>
      <div className="mt-10">
        <ProblemList problems={getProblems()} dict={dict} locale={locale} />
      </div>
      {upcoming.length > 0 && (
        <section className="mt-20">
          <h2 className="font-display text-3xl font-extrabold">{dict.problems.upcoming.title}</h2>
          <p className="mt-2 max-w-2xl text-muted">{dict.problems.upcoming.lede}</p>
          <div className="mt-8">
            <UpcomingList problems={upcoming} dict={dict} />
          </div>
        </section>
      )}
    </div>
  );
}
