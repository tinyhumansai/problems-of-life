import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getProblem, getProblems, ProblemDetail, ProblemSkeleton } from "@/modules/problems";
import { getDictionary, getLocale } from "@/shared/i18n/dictionaries";
import { pageMetadata } from "@/shared/site";

export function generateStaticParams(): { id: string }[] {
  return getProblems().map(({ id }) => ({ id }));
}

export async function generateMetadata(
  { params }: PageProps<"/[lang]/problems/[id]">,
  parent: ResolvingMetadata,
): Promise<Metadata> {
  const [{ id }, locale] = await Promise.all([params, getLocale()]);
  const problem = getProblem(id);
  if (!problem) return {};
  return pageMetadata(parent, { title: problem.title, description: problem.proves, path: `/${locale}/problems/${id}` });
}

// The frame stays in the shared prefetch; only the part that reads the URL streams in.
export default function ProblemPage({ params }: PageProps<"/[lang]/problems/[id]">) {
  return (
    <Suspense fallback={<ProblemSkeleton />}>
      <Problem params={params} />
    </Suspense>
  );
}

async function Problem({ params }: { params: PageProps<"/[lang]/problems/[id]">["params"] }) {
  const [{ id }, dict, locale] = await Promise.all([params, getDictionary(), getLocale()]);
  const problem = getProblem(id);
  if (!problem) notFound();
  return <ProblemDetail problem={problem} dict={dict} locale={locale} />;
}
