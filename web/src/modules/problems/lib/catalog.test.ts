import { describe, expect, it } from "vitest";
import type { Problem, UpcomingProblem } from "../types";
import {
  blankCatalogQuery,
  buildCatalog,
  isCatalogNarrowed,
  parseCatalogQuery,
  pageWindow,
  toCatalogSearch,
  type LiveStats,
} from "./catalog";

const problem = (over: Partial<Problem> & Pick<Problem, "id">): Problem => ({
  title: over.id,
  topic: "physics",
  kind: "problem",
  status: "open",
  theorem: "t",
  proves: "",
  doesNotProve: "",
  source: "",
  statement: "",
  parent: null,
  gap: null,
  plan: null,
  reduction: null,
  children: [],
  pieces: { total: 0, proved: 0 },
  provedByPieces: null,
  planCheck: null,
  ...over,
});
const stated = (id: string, over: Partial<UpcomingProblem> = {}): UpcomingProblem => ({
  id,
  title: id,
  topic: "chemistry",
  summary: `about ${id}`,
  waitingOn: "",
  link: "",
  ...over,
});
const live = (id: string, over: Partial<LiveStats> = {}): LiveStats => ({
  id,
  kind: "listed",
  title: id,
  votes: 0,
  bountyCents: 0,
  answers: 0,
  createdAt: "2026-12-01T00:00:00Z",
  score: 0,
  ...over,
});

const listed = [
  problem({ id: "test", kind: "pipeline-test" }),
  problem({ id: "proved-one", status: "proved" }),
  problem({ id: "open-one", pieces: { total: 2, proved: 1 } }),
  problem({ id: "piece-a", parent: "open-one", topic: "chemistry" }),
];

// Filtering, sorting, paging and the facets moved to the server with their tests on 2026-12-16
// (internal/proposals/table_test.go in pol-golang-backend). What stays here reads and writes the URL.
describe("the problem catalogue", () => {
  it("carries the stage through the URL, leaves the default out, and reads an old ?source= link as a stage", () => {
    expect(toCatalogSearch(blankCatalogQuery)).toBe("");
    expect(toCatalogSearch({ ...blankCatalogQuery, stage: "all" })).toBe("?stage=all");
    expect(toCatalogSearch({ ...blankCatalogQuery, stage: "formalizing" })).toBe("?stage=formalizing");
    expect(parseCatalogQuery({}).stage).toBe("formalized");
    expect(parseCatalogQuery({ stage: "formalizing" }).stage).toBe("formalizing");
    // Anything unknown falls back to the default, so no hand-typed URL breaks the page.
    expect(parseCatalogQuery({ stage: "listed" }).stage).toBe("formalized");
    // The filter was a provenance ("source") before it was a stage: those links land where they meant.
    expect(parseCatalogQuery({ source: "listed" }).stage).toBe("formalized");
    expect(parseCatalogQuery({ source: "stated" }).stage).toBe("formalizing");
    expect(parseCatalogQuery({ source: "proposed" }).stage).toBe("formalizing");
    expect(parseCatalogQuery({ source: "nonsense" }).stage).toBe("formalized");
    expect(parseCatalogQuery({ source: "proposed", stage: "all" }).stage).toBe("all");
    // The default stage is not a narrowing, so it offers no "Clear filters".
    expect(isCatalogNarrowed(blankCatalogQuery)).toBe(false);
    expect(isCatalogNarrowed({ ...blankCatalogQuery, stage: "all" })).toBe(true);
  });

  it("keeps the default out of the URL and writes 'all' when proved problems are asked for", () => {
    expect(toCatalogSearch({ ...blankCatalogQuery, status: "all" })).toBe("?status=all");
    expect(parseCatalogQuery({ status: "all" }).status).toBe("all");
    expect(parseCatalogQuery({}).status).toBe("unproved");
  });

  it("carries effort and reach through the URL, and leaves them out at their default", () => {
    expect(toCatalogSearch({ ...blankCatalogQuery, effort: "easy", reach: "10m-1b" })).toBe("?effort=easy&reach=10m-1b");
    expect(toCatalogSearch(blankCatalogQuery)).toBe("");
    expect(parseCatalogQuery({ effort: "easy", reach: "10m-1b" })).toMatchObject({ effort: "easy", reach: "10m-1b" });
    // Anything unknown falls back, so no hand-typed URL breaks the page.
    expect(parseCatalogQuery({ effort: "trivial", reach: "everyone" })).toMatchObject({ effort: "all", reach: "all" });
  });

  it("lists real open problems first, then proved, pipeline tests, problems being stated and proposed ones", () => {
    const rows = buildCatalog(listed, [stated("wiki-1"), stated("open-one")], [live("c-abc", { kind: "proposed", title: "Proposed" })]);
    expect(rows.map((row) => row.id)).toEqual(["open-one", "piece-a", "proved-one", "test", "wiki-1", "c-abc"]);
    expect(rows.find((row) => row.id === "c-abc")).toMatchObject({ source: "proposed", status: "stated" });
  });

  it("takes every problem's votes from the counts when the API has them, problems being stated too", () => {
    const ranked = [live("open-one", { votes: 5 })];
    const before = buildCatalog(listed, [stated("wiki-1")], ranked);
    expect(before.find((row) => row.id === "open-one")?.votes).toBe(5);
    expect(before.find((row) => row.id === "wiki-1")?.votes).toBe(0);
    const after = buildCatalog(listed, [stated("wiki-1")], ranked, new Map([["open-one", 6], ["wiki-1", 2]]));
    expect(after.find((row) => row.id === "open-one")?.votes).toBe(6);
    expect(after.find((row) => row.id === "wiki-1")?.votes).toBe(2);
    expect(after.find((row) => row.id === "proved-one")?.votes).toBe(0);
  });

  it("reads any URL without breaking, and writes back only what differs from the defaults", () => {
    expect(parseCatalogQuery({})).toEqual(blankCatalogQuery);
    expect(parseCatalogQuery({ status: "maybe", sort: "cheap", page: "-3", shape: "x" })).toEqual(blankCatalogQuery);
    const query = parseCatalogQuery({ q: " escape ", status: "open", sort: "bounty", page: "3", shape: "pieces" });
    expect(toCatalogSearch(query)).toBe("?q=escape&status=open&shape=pieces&sort=bounty&page=3");
    expect(parseCatalogQuery(Object.fromEntries(new URLSearchParams(toCatalogSearch(query))))).toEqual(query);
    expect(toCatalogSearch(blankCatalogQuery)).toBe("");
  });

  it("offers the first, last and nearby page numbers, with gaps marked", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(5, 20)).toEqual([1, null, 4, 5, 6, null, 20]);
    expect(pageWindow(3, 20)).toEqual([1, 2, 3, 4, null, 20]);
    // A gap of one page shows that page rather than an ellipsis standing for it.
    expect(pageWindow(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageWindow(1, 9)).toEqual([1, 2, null, 9]);
  });

  it("reads an old source address as the stage it meant, and never breaks on a crafted one", () => {
    expect(parseCatalogQuery({ source: "listed" }).stage).toBe("formalized");
    expect(parseCatalogQuery({ source: "stated" }).stage).toBe("formalizing");
    expect(parseCatalogQuery({ source: "proposed" }).stage).toBe("formalizing");
    // ?source=all showed every source before, so it must still mean every stage.
    expect(parseCatalogQuery({ source: "all" }).stage).toBe("all");
    // An inherited property is not a stage: the lookup must find nothing and fall back.
    expect(parseCatalogQuery({ source: "__proto__" }).stage).toBe("formalized");
    expect(parseCatalogQuery({ source: "constructor" }).stage).toBe("formalized");
    expect(parseCatalogQuery({ source: "toString" }).stage).toBe("formalized");
    expect(parseCatalogQuery({}).stage).toBe("formalized");
    // An explicit stage always wins over an old source.
    expect(parseCatalogQuery({ stage: "all", source: "listed" }).stage).toBe("all");
  });
});
