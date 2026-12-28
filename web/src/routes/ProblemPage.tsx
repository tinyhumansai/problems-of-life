import { Navigate, useLocation, useParams, useSearchParams } from "react-router";
import { loginPath } from "@/modules/account";
import { BountyPanel, BountyThanks } from "@/modules/bounties";
import { isProposedId } from "@/modules/proposals";
import { Fetched, problemFromDetail, ProblemDetail, upcomingFromDetail, UpcomingDetail, useProblemPage } from "@/modules/problems";
import { ProblemVote } from "@/modules/ranking";
import { useDictionary, useLocale } from "@/shared/i18n";
import { NotFoundView } from "@/shared/layout/NotFoundView";
import { usePageMeta } from "@/shared/seo/usePageMeta";
import { localePath } from "@/shared/i18n";

// Both kinds of problem live on this route: the ones that can be answered, and the ones still being
// stated. A reader meets them in one list, so one link shape serves both. The page itself never
// confuses them: an unanswerable problem says so, and shows no statement and no problem file.
// Proposed problems have their own page; Stripe sends bounty funders back here, so pass them on.
// Everything on the page comes from one GraphQL query (useProblemPage); the server also puts the title and
// description in the page's head tags, for link previews and crawlers, which do not run this code.
export default function ProblemPage() {
  const { id = "" } = useParams<{ id: string }>();
  const dict = useDictionary();
  const locale = useLocale();
  const { pathname, search } = useLocation();
  const [params] = useSearchParams();
  const proposed = isProposedId(id);
  const [state, reload] = useProblemPage(id);
  const detail = state.kind === "ready" ? state.data.detail : null;

  const found = detail
      ? { title: detail.title, description: detail.kind === "stated" ? detail.summary : (detail.proves ?? detail.summary) }
      : state.kind === "error" && state.error.kind === "http" && state.error.status === 404
        ? { title: dict.notFound.title, description: dict.notFound.lede }
        : { title: dict.meta.title, description: dict.meta.description };
  usePageMeta({ ...found, path: localePath(locale, `/problems/${id}`), siteName: dict.meta.title });

  if (state.kind === "error" && state.error.kind === "http" && state.error.status === 404) {
    if (proposed) return <Navigate to={localePath(locale, `/problems/proposed/${id}${search}`)} replace />;
    return <NotFoundView copy={dict.notFound} locale={locale} />;
  }
  const loginHref = loginPath(locale, pathname + search);
  return (
    <Fetched state={state} reload={reload} copy={dict.problems.load} rows={6} className="pt-8">
        {({ detail: d, others }) => {
          if (d.kind === "stated") return <UpcomingDetail problem={upcomingFromDetail(d)} dict={dict} locale={locale} />;
          const problem = problemFromDetail(d);
          return (
            <>
              <ProblemDetail
                key={problem.id}
                problem={problem}
                others={others}
                dict={dict}
                locale={locale}
                loginHref={loginHref}
                vote={<ProblemVote id={problem.id} copy={dict.votes} loginHref={loginHref} />}
                bounty={<BountyPanel problemId={problem.id} locale={locale} copy={dict.bounties} legal={dict.legal} loginHref={loginHref} termsHref={localePath(locale, "/terms")} />}
                banner={params.get("bounty") === "thanks" ? <BountyThanks text={dict.bounties.thanks} /> : null}
                listedAt={d.createdAt ?? null}
                proposedHref={proposed ? localePath(locale, `/problems/proposed/${id}`) : null}
              />
            </>
          );
        }}
    </Fetched>
  );
}
