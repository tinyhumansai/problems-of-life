import { describe, expect, it } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { splitCatalog } from "@/modules/problems";
import { catalogItems, grandBounties } from "@/shared/testing/catalog-fixture";
import { find } from "./find";
import { searchIndex } from "./search-index";

const catalog = splitCatalog(catalogItems as Parameters<typeof splitCatalog>[0]);
const index = searchIndex(en, "en", { grandBounties: grandBounties as Parameters<typeof searchIndex>[2]["grandBounties"], catalog });

describe("site search", () => {
  it("lists the pages before anything is typed", () => {
    const found = find(index, "  ");
    expect(found.map((e) => e.title)).toEqual(["Home", "Solve", "Bounties", "Submit", "Formalize", "Connect your agent", "Leaderboard", "Board", "Prizes", "Sponsor", "Research"]);
  });

  it("finds a grand bounty by its title, on the bounties page", () => {
    expect(find(index, "understand black holes")[0]).toMatchObject({ title: "Understand black holes", href: "/bounties#black-holes" });
  });

  it("finds a listed problem by words from its title, in any order and case", () => {
    const escape = catalog.listed.find((p) => p.id === "escape-for-good")!;
    const found = find(index, "SPEED escape");
    expect(found[0]).toMatchObject({ title: escape.title, href: "/problems/escape-for-good" });
  });

  it("needs every word: one that matches nothing empties the list", () => {
    expect(find(index, "escape zzzqqq")).toEqual([]);
  });

  it("matches the place too, so a topic finds its problems", () => {
    const found = find(index, "chemistry");
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((e) => `${e.title} ${e.place}`.toLowerCase().includes("chemistry"))).toBe(true);
  });

  it("lists each problem once, even when it is in more than one list", () => {
    const hrefs = index.map((e) => e.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("shows at most 30 results", () => {
    expect(find(index, "e").length).toBeLessThanOrEqual(30);
  });
});
