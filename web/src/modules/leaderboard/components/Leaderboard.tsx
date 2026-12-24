import { Link, useLocation, useSearchParams } from "react-router";
import { LeaderboardLive, useLeaderboard, type LeaderboardSort, type LeaderboardWindow } from "@/modules/answers";
import { TopSubmitters } from "@/modules/proposals";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/design-system";
import { directionOf, type Locale } from "@/shared/i18n";
import { loadDictionary, type Dictionary } from "@/shared/i18n/dictionaries";
import { useLeaderboardPage } from "../lib/leaderboard-page";
import { AwardsWall, AwardsWallLoading, FirstsAndPrizes, FirstsAndPrizesLoading, Podium, SuccessNumbers, TinyBoost } from "./Showcase";
import { PointsModel } from "./PointsModel";

const panel = "pt-8 text-base sm:pt-10";

interface LeaderboardProps {
  copy: Dictionary["leaderboard"];
  /** Names and rules of the trophies and badges, shared with the profile pages. */
  items: Dictionary["profile"]["items"];
  locale: Locale;
  /** From ?sort= on the page: "points", or first proofs. */
  sort: LeaderboardSort;
}

export function Leaderboard({ copy, items, locale, sort }: LeaderboardProps) {
  const [params, setParams] = useSearchParams();
  const { hash } = useLocation();
  const requestedTab = hash === "#points-model" ? "details" : params.get("tab");
  const tab = requestedTab === "history" || requestedTab === "details" || requestedTab === "badges" ? requestedTab : "rankings";
  const requestedWindow = params.get("window");
  const window = requestedWindow === "7d" || requestedWindow === "all" ? requestedWindow : "24h";

  function selectTab(value: string) {
    const next = new URLSearchParams(params);
    if (value === "rankings") next.delete("tab");
    else next.set("tab", value);
    setParams(next, { preventScrollReset: true });
  }

  function rankingsHref(nextSort: LeaderboardSort, nextWindow: LeaderboardWindow) {
    const next = new URLSearchParams(params);
    if (nextSort === "points") next.delete("sort");
    else next.set("sort", nextSort);
    if (nextWindow === "24h") next.delete("window");
    else next.set("window", nextWindow);
    return { search: next.toString() };
  }

  const columns = [copy.columns.rank, copy.columns.who, copy.columns.points, copy.columns.proved, copy.columns.refuted, copy.columns.answers];
  const sorts: [LeaderboardSort, string][] = [
    ["points", copy.sort.points],
    ["firstProofs", copy.sort.firstProofs],
  ];
  const windows: [LeaderboardWindow, string][] = [
    ["24h", copy.windows.day],
    ["7d", copy.windows.week],
    ["all", copy.windows.all],
  ];
  // One request for the first view (lib/leaderboard-page.ts); the table and the podium wait for it,
  // since it primes them, and ask on their own only when a tab changes the sort or the window.
  const page = useLeaderboardPage(sort, window);
  const pol = page.intake === "pol";
  const board = useLeaderboard(sort, window, page.waiting);
  const podium = useLeaderboard("points", window, page.waiting);
  const tiers = page.tiers;
  const starBonus = board.kind === "ready" ? board.data.starBonusPoints ?? 0 : 0;
  const starBoost = board.kind === "ready" ? board.data.starMultiplier ?? 0 : 0;
  const scored = board.kind === "ready" && !!board.data.scoringVersion;
  const showBoard = pol || scored || starBonus > 0;
  const highlights = page.highlights;
  const data = highlights.kind === "ready" ? highlights.data : null;
  const highlightsLoading = highlights.kind === "loading";
  const dictionary = loadDictionary(locale);
  return (
    <div className="pt-8 sm:pt-12">
      <p className="text-sm font-semibold tracking-wide text-litmus uppercase">{copy.title}</p>
      <h1 className="mt-3 max-w-3xl font-display text-4xl font-bold tracking-tight text-balance sm:text-6xl">{copy.pitch}</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted-foreground sm:mt-5">{copy.lede}</p>
      <p role="note" className="mt-4 max-w-2xl rounded-lg border border-line bg-surface px-4 py-3 text-sm text-muted-foreground">{copy.modelMayChange}</p>

      <Tabs value={tab} onValueChange={selectTab} dir={directionOf(locale)} activationMode="manual" className="mt-8 gap-0 sm:mt-10">
        <div className="border-b border-line">
          <TabsList aria-label={copy.title} variant="line" className="group-data-horizontal/tabs:h-11 gap-0 p-0 sm:gap-4 [&>button]:px-1 [&>button]:font-semibold [&>button]:focus-visible:border-transparent [&>button]:focus-visible:underline [&>button]:focus-visible:underline-offset-4 [&>button]:focus-visible:outline-none [&>button]:focus-visible:ring-0 sm:[&>button]:px-3 sm:[&>button]:text-base">
            <TabsTrigger value="rankings">{copy.tabs.rankings}</TabsTrigger>
            <TabsTrigger value="history">{copy.tabs.history}</TabsTrigger>
            <TabsTrigger value="details">{copy.tabs.details}</TabsTrigger>
            <TabsTrigger value="badges">{copy.tabs.badges}</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="rankings" className={panel}>
          <nav aria-label={copy.windows.label} className="inline-flex flex-wrap rounded-lg border border-line bg-surface p-1 sm:gap-1">
            {windows.map(([value, label]) => (
              <Link
                key={value}
                to={rankingsHref(sort, value)}
                aria-current={window === value ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-md px-2 text-sm font-semibold sm:px-3 ${window === value ? "bg-litmus-soft text-litmus" : "text-muted-foreground hover:text-ink"}`}
              >
                {label}
              </Link>
            ))}
          </nav>
          <Podium key={window} copy={copy} items={items} locale={locale} state={podium} />

          <div className="mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 sm:mt-12">
            <h2 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">{copy.tableTitle}</h2>
            {showBoard && (
              <nav aria-label={copy.sort.label} className="inline-flex gap-1 rounded-lg border border-line bg-surface p-1">
                {sorts.map(([value, label]) => (
                  <Link
                    key={value}
                    to={rankingsHref(value, window)}
                    aria-current={sort === value ? "page" : undefined}
                    className={`inline-flex min-h-10 items-center rounded-md px-4 text-sm font-semibold ${
                      sort === value ? "bg-litmus-soft text-litmus" : "text-muted-foreground hover:text-ink"
                    }`}
                  >
                    {label}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          <div className="mt-4 sm:mt-6">
            <Table className="min-w-[32rem] text-base">
              <TableHeader className="[&_tr]:border-b-2 [&_tr]:border-ink">
                <TableRow className="hover:bg-transparent">
                  {columns.map((column, i) => (
                    <TableHead key={column} scope="col" className={`h-12 ps-0 font-semibold ${i > 1 ? "text-end" : ""}`}>{column}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              {showBoard || board.kind !== "ready" ? (
                <LeaderboardLive copy={copy} columns={columns.length} state={board} locale={locale} scope={`${sort}:${window}`} />
              ) : (
                <TableBody className="[&_tr:last-child]:border-b">
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={columns.length} className="py-10 ps-0 whitespace-normal text-muted-foreground">{copy.empty}</TableCell>
                  </TableRow>
                </TableBody>
              )}
            </Table>
          </div>

          {(page.submitters || page.formalizers) && (
            <section className="mt-10" aria-labelledby="contribution-rankings">
              <h2 id="contribution-rankings" className="font-display text-xl font-bold">{copy.contributors.title}</h2>
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                {page.submitters && <TopSubmitters id="leaderboard-submitters" copy={dictionary.submit.board} locale={locale} rows={page.submitters} empty={copy.contributors.noSubmitters} />}
                {page.formalizers && <TopSubmitters id="leaderboard-formalizers" copy={dictionary.formalize.board} locale={locale} rows={page.formalizers} empty={copy.contributors.noFormalizers} />}
              </div>
            </section>
          )}
        </TabsContent>

        <TabsContent value="history" className={panel}>
          {data && <FirstsAndPrizes data={data} copy={copy} locale={locale} />}
          {highlightsLoading && <FirstsAndPrizesLoading copy={copy} locale={locale} />}
          {!data && !highlightsLoading && <p className="text-muted-foreground">{copy.historyUnavailable}</p>}
        </TabsContent>

        <TabsContent value="details" className={panel}>
          <PointsModel copy={copy.pointsModel} locale={locale} tiers={tiers.kind === "ready" ? tiers.data.tiers : []} starMultiplier={starBoost} />
          {(data || highlightsLoading) && <SuccessNumbers data={data} copy={copy} locale={locale} />}
          <section className="mt-10 max-w-prose border-t border-line pt-6 sm:mt-12 sm:pt-8">
            <h2 className="font-display text-xl font-bold">{copy.rules.title}</h2>
            <ul className="mt-3 list-disc space-y-2 ps-5 text-muted-foreground">
              {(scored ? copy.rules.scored : copy.rules.legacy).map((item) => <li key={item}>{item}</li>)}
              {showBoard && !scored && <li>{copy.pointsRule}</li>}
              <li>{copy.rules.refresh}</li>
            </ul>
          </section>
        </TabsContent>

        <TabsContent value="badges" className={panel}>
          {data && <AwardsWall data={data} copy={copy} items={items} locale={locale} />}
          {highlightsLoading && <AwardsWallLoading copy={copy} />}
          {!data && !highlightsLoading && <p className="text-muted-foreground">{copy.awards.unavailable}</p>}
        </TabsContent>
      </Tabs>
      <TinyBoost copy={copy} locale={locale} state={tiers} starMultiplier={starBoost} starBonusPoints={starBonus} />
    </div>
  );
}
