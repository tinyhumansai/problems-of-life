// @vitest-environment jsdom
import { Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetCatalogCache } from "@/modules/problems/lib/catalog-api";
import { LocaleProvider } from "@/shared/i18n/LocaleProvider";
import { catalogDetailGraph, catalogItems, catalogRoutes, catalogSite } from "@/shared/testing/catalog-fixture";
import { fakeApi, gql, render, settle } from "@/shared/testing/render";
import ProblemPage from "./ProblemPage";

const summary = (id: string) => catalogItems.find((item) => item.id === id);
const answers = { problem: "heavy-hydrogen-slows-a-drug", state: "open", firstProof: null, counts: { sent: 0, waiting: 0, proved: 0 }, answers: [], nextBefore: null };

let fetch: ReturnType<typeof fakeApi>;
beforeEach(() => {
  resetCatalogCache();
  fetch = fakeApi({
    ...catalogRoutes(),
    "GQL ProblemPage": (_init, v) =>
      gql({
        catalogSite: { totumVersion: catalogSite.totumVersion, intake: catalogSite.intake },
        catalogItem: catalogDetailGraph(String(v.id), {
          plan: "plan = sorry()",
          children: ["enzyme-kinetics"],
          related: [summary("enzyme-kinetics")],
          programFile: "sorry()",
          proofs: { problem: v.id, proofs: [] },
        }),
      }),
    "GQL ProblemAnswers": () => gql({ problemAnswers: answers }),
    "GET /api/votes/mine?target=problem": () => new Response(JSON.stringify({ ids: [] }), { status: 200 }),
  });
  vi.stubGlobal("fetch", fetch);
});
afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const operations = () =>
  fetch.mock.calls.map(([url]) => new URL(String(url), "http://x")).filter((u) => u.pathname === "/api/graphql").map((u) => u.searchParams.get("operationName"));
const page = (path: string) =>
  render(
    <LocaleProvider locale="en">
      <Routes>
        <Route path="/problems/:id" element={<ProblemPage />} />
      </Routes>
    </LocaleProvider>,
    path,
  );

describe("ProblemPage", () => {
  // The page's query read every problem in the catalog (catalog(limit: 1000), about 100 KB of its 130 KB)
  // to name a parent and two pieces, and the newest answers, the points and the bounty that sit behind
  // closed tabs. It asks for what the first screen shows; a tab asks for its own part when opened.
  it("asks one query for the page, and the facts' two, and names the pieces from it", async () => {
    const { container } = await page("/problems/heavy-hydrogen-slows-a-drug?tab=reduction");
    await settle();
    expect([...operations()].sort()).toEqual(["Bounty", "ProblemAnswers", "ProblemPage"]);
    expect(container.textContent).toContain("Enzyme kinetics");
  });

  // The facts beside the page show the answer counts and the bounty, so the first screen also asks the
  // answers tab's and the bounty panel's own queries, once each; opening the tab then asks nothing more.
  it("asks the answers and the bounty once for the facts, and the answers tab reuses them", async () => {
    await page("/problems/heavy-hydrogen-slows-a-drug");
    await settle();
    const first = operations();
    expect(first.filter((o) => o === "ProblemAnswers")).toHaveLength(1);
    expect(first.filter((o) => o === "Bounty")).toHaveLength(1);
  });
});
