// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { click, fakeApi, json, render, settle } from "@/shared/testing/render";
import type { CatalogRow } from "../lib/catalog";
import { ProblemTable } from "./ProblemTable";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const row = (over: Partial<CatalogRow>): CatalogRow => ({
  id: "dark-matter", source: "listed", title: "The missing mass", summary: "", topic: "astronomy", status: "stated", test: false,
  field: "Astrophysics", effort: null, reach: null, use: null, parent: null, pieces: { total: 0, proved: 0 }, votes: 3, bountyCents: 0, answers: 1, createdAt: null, score: null, order: 0,
  ...over,
});

const table = (rows: CatalogRow[]) => (
  <ProblemTable rows={rows} copy={en.problems.catalog} topics={en.problems.topic as Record<string, string>} locale="en" titleOf={(id) => id} live />
);

describe("ProblemTable", () => {
  it("keeps the status in the problem column: no column of its own", async () => {
    const { container } = await render(table([row({})]));
    const heads = [...container.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual([en.problems.catalog.columns.problem, en.problems.catalog.columns.answers, en.problems.catalog.columns.votes, en.problems.catalog.columns.bounty]);
    expect(container.querySelectorAll("tbody tr:first-child td")).toHaveLength(4);
  });

  it("writes the status as the first chip, before the topic and the field", async () => {
    const { container } = await render(table([row({ status: "stated" }), row({ id: "p2", status: "open", topic: "chemistry", field: null })]));
    const chips = (tr: Element) => [...tr.querySelectorAll("td:first-child p > span.rounded-full")].map((s) => s.textContent);
    const [stated, open] = [...container.querySelectorAll("tbody tr")];
    expect(chips(stated)).toEqual([en.problems.catalog.statuses.stated, en.problems.topic.astronomy, "Astrophysics"]);
    expect(chips(open)).toEqual([en.problems.catalog.statuses.open, en.problems.topic.chemistry]);
  });

  it("says New this week on a problem listed in the last seven days, and not on an older one", async () => {
    const day = 86_400_000;
    const { container } = await render(table([
      row({ id: "fresh", createdAt: new Date(Date.now() - 2 * day).toISOString() }),
      row({ id: "old", createdAt: new Date(Date.now() - 8 * day).toISOString() }),
      row({ id: "unknown", createdAt: null }),
    ]));
    const [fresh, old, unknown] = [...container.querySelectorAll("tbody tr")];
    expect(fresh.textContent).toContain(en.problems.catalog.newThisWeek);
    expect(old.textContent).not.toContain(en.problems.catalog.newThisWeek);
    expect(unknown.textContent).not.toContain(en.problems.catalog.newThisWeek);
  });

  it("shows the title and status text without a decorative strip", async () => {
    const { container } = await render(table([row({ status: "open" })]));
    const cell = container.querySelector("tbody td:first-child")!;
    expect(cell.querySelector("a[href='/problems/dark-matter']")).not.toBeNull();
    expect(cell.textContent).toContain(en.problems.catalog.statuses.open);
    expect(cell.querySelector("[aria-hidden='true']")).toBeNull();
  });

  it("starts every row with an upvote that carries the count, in place of the votes column", async () => {
    const vote = { copy: en.votes, loginHref: "/login", voted: new Set(["p2"]) };
    const { container } = await render(
      <ProblemTable rows={[row({ votes: 3 }), row({ id: "p2", votes: 8 })]} copy={en.problems.catalog} topics={en.problems.topic as Record<string, string>} locale="en" titleOf={(id) => id} live vote={vote} />,
    );
    const heads = [...container.querySelectorAll("thead th")].map((th) => th.textContent);
    expect(heads).toEqual([en.problems.catalog.columns.votes, en.problems.catalog.columns.problem, en.problems.catalog.columns.answers, en.problems.catalog.columns.bounty]);
    const buttons = [...container.querySelectorAll("tbody tr td:first-child button")];
    expect(buttons.map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([
      [`${en.votes.up}3`, "false"],
      [`${en.votes.remove}8`, "true"],
    ]);
  });

  it("sends the vote for a problem still being stated, by its id", async () => {
    const fetch = fakeApi({ "POST /api/votes": () => json(200, { id: "dark-matter", votes: 4, voted: true }) });
    vi.stubGlobal("fetch", fetch);
    const vote = { copy: en.votes, loginHref: "/login", voted: new Set<string>() };
    const { container } = await render(
      <ProblemTable rows={[row({ votes: 3 })]} copy={en.problems.catalog} topics={en.problems.topic as Record<string, string>} locale="en" titleOf={(id) => id} live vote={vote} />,
    );
    await click(container.querySelector("tbody button"));
    await settle();
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ target: "problem", id: "dark-matter", up: true });
    expect(container.querySelector("tbody button")!.textContent).toBe(`${en.votes.remove}4`);
  });
});

describe("ProblemTable while the numbers load", () => {
  const vote = { copy: en.votes, loginHref: "/login", voted: new Set<string>() };
  const pendingTable = (pending: { numbers?: boolean; votes?: boolean }, live = false) => (
    <ProblemTable rows={[row({ id: "still-loading", answers: 7, bountyCents: 50_000 })]} copy={en.problems.catalog} topics={en.problems.topic as Record<string, string>} locale="en" titleOf={(id) => id} live={live} pending={pending} vote={vote} />
  );

  it("shows skeletons, not numbers or dashes, in the vote, answers and bounty cells", async () => {
    const { container } = await render(pendingTable({ numbers: true, votes: true }));
    const [voteCell, , answers, bounty] = [...container.querySelectorAll("tbody tr td")];
    expect(voteCell.querySelector("button")).toBeNull();
    expect(voteCell.querySelector("[data-slot=skeleton]")?.className).toContain("size-11");
    for (const cell of [answers, bounty]) {
      expect(cell.querySelector("[data-slot=skeleton]")).not.toBeNull();
      expect(cell.textContent).toBe("");
    }
  });

  it("shows the upvote with its count once the votes are in, while answers and bounty still wait", async () => {
    const { container } = await render(pendingTable({ numbers: true, votes: false }));
    const [voteCell, , answers] = [...container.querySelectorAll("tbody tr td")];
    expect(voteCell.querySelector("button")?.textContent).toBe(`${en.votes.up}3`);
    expect(answers.querySelector("[data-slot=skeleton]")).not.toBeNull();
  });

  it("shows no skeleton once nothing is pending", async () => {
    const { container } = await render(pendingTable({}, true));
    expect(container.querySelector("[data-slot=skeleton]")).toBeNull();
    const [, , answers, bounty] = [...container.querySelectorAll("tbody tr td")];
    expect(answers.textContent).toBe("7");
    expect(bounty.textContent).toBe("$500");
  });
});
