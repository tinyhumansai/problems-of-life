import { createBrowserRouter, Navigate, useLocation, useParams } from "react-router";
import { hasLocale } from "@/shared/i18n";
import { loadFresh } from "@/shared/stale-chunk";
import ErrorPage from "./routes/ErrorPage";
import GlobalNotFound from "./routes/GlobalNotFound";
import LangLayout from "./routes/LangLayout";
import RouteLoading from "./routes/RouteLoading";

// Pages load on demand, so the home page does not carry the problem browser or the design system.
// A tab from before a deploy reloads once to get the new build's chunks (shared/stale-chunk.ts).
const page = (load: () => Promise<{ default: React.ComponentType }>) => ({
  lazy: async () => ({ Component: (await loadFresh(load)).default }),
});

/** An old "/problems?x#y" address: the same page without the language prefix. */
function LegacyLocaleRedirect() {
  const { lang = "", "*": rest = "" } = useParams();
  const { search, hash } = useLocation();
  if (!hasLocale(lang)) return <GlobalNotFound />;
  return <Navigate to={`/${rest}${search}${hash}`} replace />;
}

export const router = createBrowserRouter([
  { path: "/:lang/*", element: <LegacyLocaleRedirect /> },
  {
    path: "/",
    element: <LangLayout />,
    HydrateFallback: RouteLoading,
    children: [
      {
        errorElement: <ErrorPage />,
        children: [
          { index: true, ...page(() => import("./routes/LandingPage")) },
          { path: "problems", ...page(() => import("./routes/ProblemsPage")) },
          { path: "problems/:id", ...page(() => import("./routes/ProblemPage")) },
          { path: "bounties", ...page(() => import("./routes/GrandBountiesPage")) },
          { path: "problems/proposed/:id", ...page(() => import("./routes/ProposedProblemPage")) },
          { path: "submit", ...page(() => import("./routes/SubmitPage")) },
          { path: "formalize", ...page(() => import("./routes/FormalizePage")) },
          { path: "sponsor", ...page(() => import("./routes/SponsorPage")) },
          { path: "wallet", ...page(() => import("./routes/WalletPage")) },
          { path: "join", ...page(() => import("./routes/JoinPage")) },
          { path: "leaderboard", ...page(() => import("./routes/LeaderboardPage")) },
          { path: "u/:handle", ...page(() => import("./routes/ProfilePage")) },
          { path: "queue", ...page(() => import("./routes/QueuePage")) },
          { path: "board", ...page(() => import("./routes/BoardPage")) },
          { path: "prizes", ...page(() => import("./routes/PrizesPage")) },
          { path: "research", ...page(() => import("./routes/ResearchPage")) },
          { path: "login", ...page(() => import("./routes/LoginPage")) },
          { path: "welcome", ...page(() => import("./routes/WelcomePage")) },
          { path: "dashboard", ...page(() => import("./routes/DashboardPage")) },
          { path: "terms", ...page(() => import("./routes/TermsPage")) },
          { path: "privacy", ...page(() => import("./routes/PrivacyPage")) },
          { path: "design-system", ...page(() => import("./routes/DesignSystemPage")) },
          { path: "*", ...page(() => import("./routes/NotFoundPage")) },
        ],
      },
    ],
  },
  { path: "*", element: <GlobalNotFound /> },
]);
