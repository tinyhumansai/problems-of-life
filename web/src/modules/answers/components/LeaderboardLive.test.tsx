// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { graphql, LeaderboardRowsDocument, type LeaderboardRowsQuery } from "@/shared/graphql";
import en from "@/shared/i18n/dictionaries/en.json";
import { fakeApi, gql, loadingView, neverAnswers, render, settle } from "@/shared/testing/render";
import { LeaderboardLive, useLeaderboard, type LeaderboardSort } from "./LeaderboardLive";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const rows = [
  { rank: 1, githubId: 1, handle: "ravi", renamed: false, firstProofs: 2, proved: 3, sent: 5, points: 36.3, boost: 1.1, wallet: "0x5290…9ee7", tiny: 1000 },
  { rank: 2, githubId: 2, handle: "ana", renamed: false, firstProofs: 0, proved: 1, sent: 2, points: 3, boost: 1, wallet: null, tiny: null },
];

/** The leaderboard by GraphQL, for one sort only: another sort fails the test. */
const board = (sort: LeaderboardSort, data: unknown) => ({
  "GQL LeaderboardRows": (_: unknown, variables: Record<string, unknown>) => {
    expect(variables).toEqual({ sort, window: "24h" });
    return gql({ leaderboard: data });
  },
});

/** Each cell's text as a sighted reader sees it (the screen-reader copy of a number left out). */
const cells = (row: Element) =>
  [...row.querySelectorAll("td")].map((td) => {
    const seen = td.cloneNode(true) as Element;
    seen.querySelectorAll(".sr-only").forEach((n) => n.remove());
    return seen.textContent;
  });

function LiveBoard({ sort }: { sort: LeaderboardSort }) {
  const state = useLeaderboard(sort);
  return <table><LeaderboardLive copy={en.leaderboard} columns={6} state={state} locale="en" /></table>;
}

describe("LeaderboardLive", () => {
  it("shows points, the boost and the wallet badges", async () => {
    const fetch = fakeApi(board("firstProofs", { rows }));
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(<LiveBoard sort="firstProofs" />);
    await settle();
    const [first, second] = [...container.querySelectorAll("tbody tr")];
    expect(cells(first)[2]).toBe("36.3");
    expect(first.textContent).toContain("×1.1 boost");
    expect(first.textContent).toContain("Holds 1,000 TINY");
    expect(first.querySelector("[title='Wallet 0x5290…9ee7']")).not.toBeNull();
    expect(second.textContent).not.toContain("boost");
    expect(second.textContent).not.toContain("TINY");
  });

  it("shortens a full Solana address in the wallet badge to its first and last four characters", async () => {
    const solana = { ...rows[1], wallet: "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU" };
    vi.stubGlobal("fetch", fakeApi(board("firstProofs", { rows: [solana] })));
    const { container } = await render(<LiveBoard sort="firstProofs" />);
    await settle();
    expect(container.querySelector("[title='Wallet 7xKX…gAsU']")).not.toBeNull();
  });

  it("asks for the points order when sorted by points", async () => {
    const fetch = fakeApi(board("points", { rows }));
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(<LiveBoard sort="points" />);
    await settle();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2);
  });

  it("shows a dash for points on a server that does not send them", async () => {
    const state = { kind: "ready" as const, data: { rows: [{ rank: 1, githubId: 1, handle: "old", renamed: false, firstProofs: 1, proved: 1, sent: 1 }] } };
    const { container } = await render(<table><LeaderboardLive copy={en.leaderboard} columns={6} state={state} locale="en" /></table>);
    expect(cells(container.querySelector("tbody tr")!)[2]).toBe("—");
  });

  it("says the leaderboard is unavailable when the server has not refreshed it", async () => {
    vi.stubGlobal("fetch", fakeApi({ "GQL LeaderboardRows": () => gql({ leaderboard: null }, [[["leaderboard"], "leaderboard_unavailable"]]) }));
    const { container } = await render(<LiveBoard sort="points" />);
    await settle();
    expect(container.querySelector("tbody")?.textContent).toBe(en.leaderboard.unavailable);
  });

  it("reads a null list of rows as an empty board", async () => {
    vi.stubGlobal("fetch", fakeApi(board("points", { rows: null, scoringVersion: null, starMultiplier: null, starBonusPoints: null })));
    const { container } = await render(<LiveBoard sort="points" />);
    await settle();
    expect(container.querySelector("tbody")?.textContent).toBe(en.leaderboard.empty);
  });
});

describe("LeaderboardLive while it loads", () => {
  it("holds the table's shape with skeleton rows, and says it is loading only to screen readers", async () => {
    vi.stubGlobal("fetch", neverAnswers());
    const { container } = await render(<LiveBoard sort="firstProofs" />);
    const view = loadingView(container);
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.querySelectorAll("td")).toHaveLength(6);
    expect(view.skeletons).toBe(rows.length * 6);
    expect(view.status).toBe(en.leaderboard.loading);
    expect(view.statusHidden).toBe(true);
    expect(view.visibleText.trim()).toBe("");
  });

  it("marks a row whose points changed on the next answer, and only that row", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("fetch", fakeApi(board("points", { rows })));
    const { container } = await render(<LiveBoard sort="points" />);
    await settle();
    expect(container.querySelector(".arrived")).toBeNull();
    // What the one-minute poll does: a new answer to the same question.
    const next = [{ ...rows[0] }, { ...rows[1], points: 7 }];
    await act(async () => graphql.prime(LeaderboardRowsDocument, { sort: "points", window: "24h" }, { leaderboard: { rows: next } } as LeaderboardRowsQuery));
    await act(async () => new Promise((r) => setTimeout(r, 40)));
    const ana = container.querySelector('tr[data-github-id="2"]')!;
    expect(ana.classList.contains("arrived")).toBe(true);
    expect(cells(ana)[2]).toContain("7");
    expect(ana.textContent).toContain(en.leaderboard.changed);
    expect(container.querySelector('tr[data-github-id="1"]')!.classList.contains("arrived")).toBe(false);
  });

  // Regression (review on #148): positions were kept in viewport terms, so scrolling between two orders
  // was added to every row's slide. Each row sits 40 px below the one before; the page then scrolls 200 px.
  it("slides a row that changed place by its move alone, whatever the scrolling", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("requestAnimationFrame", () => 0); // hold the slide at its start
    let scrolled = 0;
    const box = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const place = this.tagName === "TR" ? [...this.parentElement!.children].indexOf(this) : 0;
      return { top: 100 + place * 40 - scrolled } as DOMRect;
    });
    vi.stubGlobal("fetch", fakeApi(board("points", { rows })));
    const { container } = await render(<LiveBoard sort="points" />);
    await settle();
    scrolled = 200;
    const swapped = [{ ...rows[1], rank: 1, points: 40 }, { ...rows[0], rank: 2 }];
    await act(async () => graphql.prime(LeaderboardRowsDocument, { sort: "points", window: "24h" }, { leaderboard: { rows: swapped } } as LeaderboardRowsQuery));
    await act(async () => new Promise((r) => setTimeout(r, 40)));
    expect((container.querySelector('tr[data-github-id="2"]') as HTMLElement).style.transform).toBe("translateY(40px)");
    expect((container.querySelector('tr[data-github-id="1"]') as HTMLElement).style.transform).toBe("translateY(-40px)");
    box.mockRestore();
  });

  it("shows how many places a row moved today, in words for screen readers, and nothing when unknown", async () => {
    vi.stubGlobal("fetch", fakeApi(board("points", { rows: [{ ...rows[0], rankChange: 3 }, { ...rows[1], rankChange: -1 }, { ...rows[1], githubId: 3, handle: "new", rank: 3, rankChange: null }] })));
    const { container } = await render(<LiveBoard sort="points" />);
    await settle();
    const [up, down, unknown] = [...container.querySelectorAll("tbody tr")];
    expect(cells(up)[0]).toBe("13");
    expect(up.querySelector(".sr-only")?.textContent).toBe("Up 3 today");
    expect(down.querySelector("[data-rank-change] .sr-only")?.textContent).toBe("Down 1 today");
    expect(unknown.querySelector("[data-rank-change]")).toBeNull();
  });
});
