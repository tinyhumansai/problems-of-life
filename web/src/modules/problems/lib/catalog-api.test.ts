import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogItems, catalogRoutes, catalogSite } from "@/shared/testing/catalog-fixture";
import { fakeApi, gql, json } from "@/shared/testing/render";
import {
  creditOf,
  detailFromGraph,
  fetchCatalogList,
  fetchCatalogSite,
  problemFromDetail,
  resetCatalogCache,
  splitCatalog,
  upcomingFromDetail,
  type CatalogDetail,
  type CatalogSummary,
} from "./catalog-api";

beforeEach(resetCatalogCache);
afterEach(() => vi.unstubAllGlobals());

const items = catalogItems as CatalogSummary[];

describe("fetching the catalog", () => {
  it("pages through the list until it has every problem", async () => {
    const page = (offset: number) => gql({ catalog: { total: 3, items: items.slice(offset, Math.min(offset + 2, 3)) }, catalogSite: null });
    const fetcher = fakeApi({ "GQL CatalogList": (_init, variables) => page(Number(variables.offset ?? 0)) });
    vi.stubGlobal("fetch", fetcher);
    const result = await fetchCatalogList();
    expect(result.ok && result.data.map((i) => i.id)).toEqual(items.slice(0, 3).map((i) => i.id));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("gives a list GraphQL sent as null as an empty one", async () => {
    vi.stubGlobal("fetch", fakeApi({ "GQL CatalogList": () => gql({ catalog: { total: 1, items: [{ ...items[0], tags: null }] } }) }));
    const result = await fetchCatalogList();
    expect(result.ok && result.data[0].tags).toEqual([]);
  });

  it("keeps an answer, so a second ask is not a second request", async () => {
    const fetcher = fakeApi(catalogRoutes());
    vi.stubGlobal("fetch", fetcher);
    await Promise.all([fetchCatalogSite(), fetchCatalogSite()]);
    expect(await fetchCatalogSite()).toMatchObject({ ok: true, data: { totumVersion: "0.4.0" } });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failure", async () => {
    let calls = 0;
    vi.stubGlobal("fetch", fakeApi({ "GQL CatalogSite": () => (++calls === 1 ? json(500, { errors: [{ message: "", extensions: { code: "internal" } }] }) : gql({ catalogSite })) }));
    expect((await fetchCatalogSite()).ok).toBe(false);
    expect((await fetchCatalogSite()).ok).toBe(true);
  });
});

describe("the catalog on the site's own types", () => {
  const data = splitCatalog(items);

  it("keeps the full official program when its formalization is incomplete", () => {
    const detail = { ...items[0], kind: "stated", state: "stated", answerable: false,
      program: "from totum import *\n# the entire problem", proves: "The complete target", doesNotProve: "No result yet",
      plan: null, gap: null, reduction: null, children: [], createdAt: null, sourceInfo: null } as CatalogDetail;
    expect(upcomingFromDetail(detail)).toMatchObject({ program: detail.program, goal: detail.proves, doesNotProve: detail.doesNotProve });
  });

  it("tells listed problems from the ones being stated, and the hand-written ones apart", () => {
    expect(data.listed.map((p) => p.id)).toContain("escape-for-good");
    expect(data.listed.every((p) => p.status === "open" || p.status === "proved")).toBe(true);
    expect(data.listed.find((p) => p.id === "escape-for-good")).toMatchObject({ kind: "pipeline-test", topic: "physics" });
    expect(data.stated.map((p) => p.id)).toContain("isotope-half-life-and-dose");
    expect(data.worth.map((p) => p.id)).toEqual(["isotope-half-life-and-dose"]);
    expect(data.listed.map((p) => p.id)).not.toContain("turbulent-flow");
  });

  it("carries the piece counts and the parent", () => {
    expect(data.listed.find((p) => p.id === "heavy-hydrogen-slows-a-drug")?.pieces).toEqual({ total: 1, proved: 0 });
    expect(data.listed.find((p) => p.id === "enzyme-kinetics")?.parent).toBe("heavy-hydrogen-slows-a-drug");
  });

  it("fills a listed problem from its detail", () => {
    const detail = { ...items[0], theorem: "it_never_comes_back", proves: "It never falls back.", origin: "A pipeline test.", statement: "s\n", program: "p\n", plan: "plan\n", gap: null, reduction: { by: "ravi", at: null }, children: ["a"], createdAt: null, sourceInfo: null } as CatalogDetail;
    expect(problemFromDetail(detail)).toMatchObject({ theorem: "it_never_comes_back", proves: "It never falls back.", source: "A pipeline test.", statement: "s", plan: "plan", children: ["a"], reduction: { by: "ravi" } });
  });

  it("reads a problem being stated from its entry, and the hand-written ones as the site always showed them", () => {
    const detail = { ...items.find((i) => i.id === "isotope-half-life-and-dose")!, entry: { id: "isotope-half-life-and-dose", title: "T", topic: "chemistry", goal: "The goal", claim: "The claim", sources: [{ label: "x", url: "https://x.test" }] }, children: [], plan: null, gap: null, reduction: null, createdAt: null, sourceInfo: null } as unknown as CatalogDetail;
    expect(upcomingFromDetail(detail)).toMatchObject({ summary: "The goal", detail: "The claim", link: "https://x.test", field: "Worth solving", source: "Written by us" });
    const wiki = { ...items.find((i) => i.id === "turbulent-flow")!, entry: { id: "turbulent-flow", title: "Turbulent flow", topic: "physics", summary: "S", waitingOn: "W", link: "L", source: "Wikipedia", articles: [] }, children: [], plan: null, gap: null, reduction: null, createdAt: null, sourceInfo: null } as unknown as CatalogDetail;
    expect(upcomingFromDetail(wiki)).toMatchObject({ summary: "S", waitingOn: "W", link: "L", source: "Wikipedia", field: "Fluid dynamics" });
  });

  it("reads a problem page's catalogItem in the REST shape, nulls as REST left them out", () => {
    const d = detailFromGraph({ ...items[0], tags: null, theorem: "t", proves: null, doesNotProve: null, origin: null, statement: "s", statementSha256: null, plan: null, gap: null, reduction: { by: "ravi", at: null }, children: null, createdAt: null, entry: null, credit: null, sourceInfo: null, votes: 0, bounty: null, points: null, programFile: null, answers: null, proofs: null } as unknown as Parameters<typeof detailFromGraph>[0]);
    expect(d).toMatchObject({ tags: [], theorem: "t", statement: "s", children: [], reduction: { by: "ravi", at: null } });
    expect(d.proves).toBeUndefined();
  });

  it("carries a parent's plan check and its proof from the pieces onto the problem; none on an older API", () => {
    const base = { ...items[0], tags: null, theorem: "t", proves: null, doesNotProve: null, origin: null, statement: "s", statementSha256: null, plan: "plan", gap: null, reduction: null, children: ["a"], createdAt: null, entry: null, credit: null, sourceInfo: null, votes: 0, bounty: null, points: null, programFile: null, answers: null, proofs: null };
    const planCheck = { status: "checked", at: null, error: null, parentMatches: true, gaps: [{ why: "w", theorem: "a", statementSha256: "s", piece: "a", matches: true }] };
    const closed = problemFromDetail(detailFromGraph({ ...base, provedByPieces: { at: "2026-12-22" }, planCheck } as unknown as Parameters<typeof detailFromGraph>[0]));
    expect(closed).toMatchObject({ provedByPieces: { at: "2026-12-22" }, planCheck: { status: "checked", at: null, error: null, gaps: [{ piece: "a", matches: true }] } });
    const older = problemFromDetail(detailFromGraph(base as unknown as Parameters<typeof detailFromGraph>[0]));
    expect(older).toMatchObject({ provedByPieces: null, planCheck: null });
  });

  it("credits every file, with the Wikipedia read's licence and date", () => {
    expect(creditOf(catalogSite.sources)).toEqual({ attribution: "Gaps read from totum. Text from Wikipedia, CC BY-SA 4.0.", license: "CC BY-SA 4.0", fetched: "2026-12-13" });
  });
});
