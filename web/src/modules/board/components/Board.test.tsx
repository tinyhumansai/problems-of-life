// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { BoardDocument, graphql, type BoardQuery } from "@/shared/graphql";
import { click, fakeApi, gql, neverAnswers, render, settle, type } from "@/shared/testing/render";
import { boardLimit, boardPollMs } from "../lib/board";
import { Board } from "./Board";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  document.body.innerHTML = "";
});

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

type Card = NonNullable<BoardQuery["board"]>["columns"][number]["items"][number];
const card = (over: Partial<Card> = {}): Card => ({
  key: "problem:kepler", kind: "problem", id: "kepler", title: "Kepler's third law", link: "/problems/kepler", stage: null,
  at: ago(5 * 60_000), actor: null, topic: "astronomy", pieceOf: null, pieces: null, bountyCents: null,
  firstProof: false, provedByPieces: false, byPipeline: false, ...over,
});

type Column = NonNullable<BoardQuery["board"]>["columns"][number];
const column = (key: string, items: Card[] = [], over: Partial<Column> = {}): Column => ({
  key, count: items.length, countAtLeast: false, enteredLastDay: items.length, medianAgeSeconds: null, oldestAgeSeconds: null, items, ...over,
});

const board = (columns: Column[], over: Partial<NonNullable<BoardQuery["board"]>> = {}): BoardQuery => ({
  board: { generatedAt: new Date().toISOString(), changesLastHour: 120, lastChangeAt: ago(3_000), columns, ...over },
});

const proposal = card({ key: "proposal:c-111111111111", kind: "proposal", id: "c-111111111111", title: "Why is the sky blue at noon", link: "/problems/proposed/c-111111111111", stage: "awaiting_screening", actor: { handle: "alice", avatarUrl: null }, topic: null });
const open = card();
const answer = card({ key: "answer:a1", kind: "answer", id: "0123456789abcdef0123", title: "Kepler's third law", link: "/problems/kepler", stage: "checking", actor: { handle: "ravi", avatarUrl: null } });
const proved = card({ key: "problem:ohm", id: "ohm", title: "Ohm's law", link: "/problems/ohm", actor: { handle: "ana", avatarUrl: null }, firstProof: true });
const byPieces = card({ key: "problem:goal-three-body", id: "goal-three-body", title: "Three bodies", link: "/problems/goal-three-body", provedByPieces: true, pieces: { proved: 2, total: 2 } });
const failed = card({ key: "answer:a2", kind: "answer", id: "a2", title: "Hooke's law", link: "/problems/hooke", actor: { handle: "bo", avatarUrl: null } });
const rejected = card({ key: "proposal:c-222222222222", kind: "proposal", id: "c-222222222222", title: "Perpetual motion", link: null, topic: null });
const piece = card({ key: "problem:c-333333333333", id: "c-333333333333", title: "Tidal force bound", link: "/problems/c-333333333333", pieceOf: { id: "goal-three-body", title: "Three bodies" } });

const everything = () =>
  board([
    column("proposed", [proposal]),
    column("stating"),
    column("open", [open, piece], { count: 1234 }),
    column("checking", [answer], { medianAgeSeconds: 90, oldestAgeSeconds: 7_200 }),
    column("proved", [proved, byPieces]),
    column("not_proved", [failed]),
    column("rejected", [rejected]),
  ]);

const route = (data: BoardQuery) => ({ "GQL Board": () => gql(data) });

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
}

const show = async (data: BoardQuery = everything()) => {
  vi.stubGlobal("fetch", fakeApi(route(data)));
  const rendered = await render(<Board copy={en.board} stages={en.queue.stages} topics={en.problems.topic} load={en.problems.load} locale="en" />, "/board");
  await settle();
  return rendered;
};

const heads = (c: Element) => [...c.querySelectorAll("section[data-column] h2")].map((h) => h.textContent);
const cardsIn = (c: Element, key: string) => [...c.querySelectorAll(`section[data-column="${key}"] li[data-card]:not([data-leaving])`)].map((li) => li.getAttribute("data-card"));
/** A new answer to the same question, as the 10 s poll would bring. */
const poll = async (data: BoardQuery) => {
  await act(async () => graphql.prime(BoardDocument, { limit: boardLimit }, data));
  await settle();
};

describe("Board", () => {
  it("draws the columns in the server's order and skips one it does not know or leaves out", async () => {
    stubReducedMotion(false);
    const { container } = await show(board([column("open", [open]), column("checking", [answer]), column("someday", [proposal]), column("proved", [proved])]));
    expect(heads(container)).toEqual(["Open", "With the checker", "Proved"]);
  });

  it("says how many are in a column, with thousands and a plus when the count is a floor", async () => {
    stubReducedMotion(false);
    const { container } = await show(board([column("open", [open], { count: 1234 }), column("checking", [answer], { count: 2000, countAtLeast: true })]));
    expect(container.querySelector('section[data-column="open"] [data-count]')?.textContent).toBe("1,234");
    expect(container.querySelector('section[data-column="checking"] [data-count]')?.textContent).toBe("2,000+");
  });

  it("shows each column's change after the next answer, and outlines the cards that arrived", async () => {
    stubReducedMotion(false);
    const { container } = await show(board([column("checking", [answer]), column("proved", [proved])]));
    expect(container.querySelector("[data-delta]")).toBeNull();
    expect(container.querySelector("li[data-arrived]")).toBeNull();
    const moved = card({ ...answer, key: "problem:kepler-proved", title: "Kepler's third law" });
    await poll(board([column("checking", [], { count: 0 }), column("proved", [moved, proved], { count: 2 })]));
    const delta = (key: string) => container.querySelector(`section[data-column="${key}"] [data-delta] [aria-hidden]`)?.textContent;
    expect(delta("proved")).toBe("+1");
    expect(delta("checking")).toBe("−1");
    expect(container.querySelector('section[data-column="proved"] [data-delta] .sr-only')?.textContent).toBe("+1 since the last update");
    const arrived = [...container.querySelectorAll("li[data-arrived]")].map((li) => li.getAttribute("data-card"));
    expect(arrived).toEqual(["problem:kepler-proved"]);
    expect(container.querySelector("li[data-arrived]")?.classList.contains("board-arrived")).toBe(true);
    // Motion is on: no "New" badge, the ring does the work.
    expect(container.querySelector("li[data-arrived]")?.textContent).not.toContain(en.board.new);
  });

  it("under reduced motion marks an arrived card with a New badge, and the live dot does not pulse", async () => {
    stubReducedMotion(true);
    const { container } = await show(board([column("proved", [proved])]));
    expect(container.querySelector("[data-live] .activity-dot")).toBeNull();
    await poll(board([column("proved", [byPieces, proved])]));
    const arrived = container.querySelector("li[data-arrived]")!;
    expect(arrived.getAttribute("data-card")).toBe("problem:goal-three-body");
    expect(arrived.textContent).toContain(en.board.new);
  });

  it("says how fast the board moves and when it last changed", async () => {
    stubReducedMotion(false);
    const { container } = await show(board([column("open", [open])], { changesLastHour: 120, lastChangeAt: ago(3_000) }));
    const line = container.querySelector("[data-live]")!.textContent!;
    expect(line).toContain("Live");
    expect(line).toContain("about 2 changes a minute");
    expect(line).toMatch(/last change 3 sec\. ago/);
  });

  it("says a slow hour in changes an hour, and a quiet one as quiet", async () => {
    stubReducedMotion(false);
    const slow = await show(board([column("open", [open])], { changesLastHour: 7 }));
    expect(slow.container.querySelector("[data-live]")!.textContent).toContain("7 changes in the last hour");
    slow.unmount();
    graphql.reset();
    const quiet = await show(board([column("open", [open])], { changesLastHour: 0, lastChangeAt: null }));
    expect(quiet.container.querySelector("[data-live]")!.textContent).toContain(en.board.live.quiet);
  });

  it("asks again every 10 s, and Pause stops asking and holds what is shown", async () => {
    stubReducedMotion(false);
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    const fetch = fakeApi(route(everything()));
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(<Board copy={en.board} stages={en.queue.stages} topics={en.problems.topic} load={en.problems.load} locale="en" />, "/board");
    await settle();
    const asked = () => fetch.mock.calls.filter(([url]) => String(url).includes("operationName=Board")).length;
    expect(asked()).toBe(1);
    await act(async () => vi.advanceTimersByTime(boardPollMs));
    await settle();
    expect(asked()).toBe(2);

    const pause = [...container.querySelectorAll("button")].find((b) => b.textContent === en.board.live.pause)!;
    await click(pause);
    expect(container.querySelector("[data-live]")!.textContent).toContain(en.board.live.paused);
    expect(pause.getAttribute("aria-pressed")).toBe("true");
    await act(async () => vi.advanceTimersByTime(boardPollMs * 3));
    await settle();
    expect(asked()).toBe(2);
    // An answer that lands while paused waits.
    await poll(board([column("open", [])]));
    expect(cardsIn(container, "open")).toEqual(["problem:kepler", "problem:c-333333333333"]);

    await click([...container.querySelectorAll("button")].find((b) => b.textContent === en.board.live.resume)!);
    await act(async () => vi.advanceTimersByTime(boardPollMs));
    await settle();
    expect(asked()).toBe(3);
  });

  it("finds cards by title, id or handle, and says when nothing matches", async () => {
    stubReducedMotion(false);
    const { container } = await show();
    const field = container.querySelector('input[type="search"]');
    await type(field, "kepler");
    expect(cardsIn(container, "open")).toEqual(["problem:kepler"]);
    expect(cardsIn(container, "checking")).toEqual(["answer:a1"]);
    expect(container.querySelector('section[data-column="proved"]')?.textContent).toContain(en.board.emptyFiltered);
    await type(field, "@alice");
    expect(cardsIn(container, "proposed")).toEqual(["proposal:c-111111111111"]);
    await type(field, "c-3333");
    expect(cardsIn(container, "open")).toEqual(["problem:c-333333333333"]);
    await type(field, "zebra");
    expect(container.querySelector('[role="status"]')?.textContent).toBe("No card matches “zebra”.");
    await click(container.querySelector(`button[aria-label="${en.board.search.clear}"]`));
    expect(cardsIn(container, "open")).toHaveLength(2);
  });

  it("gives an open problem a Prove link to its page, and a piece its parent", async () => {
    stubReducedMotion(false);
    const { container } = await show();
    const prove = container.querySelector(`a[aria-label="Prove Kepler's third law"]`);
    expect(prove?.getAttribute("href")).toBe("/problems/kepler");
    expect(prove?.textContent).toBe(en.board.prove);
    const tidal = container.querySelector('li[data-card="problem:c-333333333333"]')!;
    expect(tidal.textContent).toContain("Piece of Three bodies");
    expect(container.querySelector('li[data-card="problem:kepler"]')!.textContent).toContain("Astronomy");
  });

  it("says each verdict in words: proved, first proof, proved from its pieces, not proved, rejected", async () => {
    stubReducedMotion(false);
    const { container } = await show();
    const text = (key: string) => container.querySelector(`li[data-card="${key}"]`)!.textContent!;
    expect(text("problem:ohm")).toContain("Proved");
    expect(text("problem:ohm")).toContain(en.board.status.firstProof);
    expect(text("problem:ohm")).toContain("@ana");
    expect(text("problem:goal-three-body")).toContain(en.board.status.provedByPieces);
    expect(text("problem:goal-three-body")).toContain("2 of 2 pieces proved");
    expect(text("answer:a2")).toContain(en.board.status.notProved);
    expect(text("proposal:c-222222222222")).toContain(en.board.status.rejected);
    // In flight: who sent it and the queue's name for where it waits.
    expect(text("answer:a1")).toContain("@ravi");
    expect(text("answer:a1")).toContain(en.queue.stages.checking);
    expect(text("answer:a1")).toContain("0123456789ab…");
    expect(text("proposal:c-111111111111")).toContain(en.queue.stages.awaiting_screening);
  });

  it("shows an empty column with a short line", async () => {
    stubReducedMotion(false);
    const { container } = await show();
    expect(container.querySelector('section[data-column="stating"]')?.textContent).toContain(en.board.empty);
  });

  it("lists each column's numbers in the overview", async () => {
    stubReducedMotion(false);
    const { container } = await show();
    await act(async () => {
      const tab = [...container.querySelectorAll('[role="tab"]')].find((t) => t.textContent === en.board.views.overview)!;
      tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
      tab.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
      (tab as HTMLElement).click();
      (tab as HTMLElement).focus();
    });
    await settle();
    const row = container.querySelector('tr[data-column="checking"]');
    expect(row).not.toBeNull();
    const cells = [...row!.querySelectorAll("th, td")].map((c) => c.textContent);
    expect(cells).toEqual(["With the checker", "1", "1", "1 min", "2 hr"]);
    expect(container.querySelector('tr[data-column="open"]')!.textContent).toContain("1,234");
    expect(container.querySelector('tr[data-column="proposed"] td:nth-of-type(3)')?.textContent).toBe("—");
  });

  it("holds the page with skeletons while the board loads", async () => {
    vi.stubGlobal("fetch", neverAnswers());
    const { container } = await render(<Board copy={en.board} stages={en.queue.stages} topics={en.problems.topic} load={en.problems.load} locale="en" />, "/board");
    expect(container.querySelector('[role="status"]')?.textContent).toBe(en.problems.load.loading);
  });
});
