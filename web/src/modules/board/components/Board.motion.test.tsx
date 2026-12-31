// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { BoardDocument, graphql, type BoardQuery } from "@/shared/graphql";
import { click, fakeApi, gql, render, settle, type } from "@/shared/testing/render";
import { boardLimit } from "../lib/board";
import { leaveMs, slideMs, travelMs } from "../lib/motion";
import { Board } from "./Board";

type Card = NonNullable<BoardQuery["board"]>["columns"][number]["items"][number];
type Column = NonNullable<BoardQuery["board"]>["columns"][number];
const card = (key: string, title = key): Card => ({
  key, kind: key.split(":")[0], id: key.slice(key.indexOf(":") + 1), title, link: null, stage: null, at: new Date().toISOString(),
  actor: null, topic: null, pieceOf: null, pieces: null, bountyCents: null, firstProof: false, provedByPieces: false, byPipeline: false,
});
const column = (key: string, items: Card[]): Column => ({ key, count: items.length, countAtLeast: false, enteredLastDay: 0, medianAgeSeconds: null, oldestAgeSeconds: null, items });
const board = (...columns: Column[]): BoardQuery => ({ board: { generatedAt: new Date().toISOString(), changesLastHour: 60, lastChangeAt: null, columns } });

// jsdom lays nothing out: give each card a place from its column (320 px apart) and its row (200 px apart).
const place = (element: HTMLElement, axis: "x" | "y") => {
  if (!element.matches("li[data-card]")) return 0;
  const section = element.closest("section[data-column]")!;
  if (axis === "x") return [...section.parentElement!.children].indexOf(section) * 320;
  return [...element.parentElement!.children].indexOf(element) * 200;
};
const geometry: Record<string, (this: HTMLElement) => number> = {
  offsetLeft() { return place(this, "x"); },
  offsetTop() { return place(this, "y"); },
  offsetWidth() { return 300; },
  offsetHeight() { return 180; },
  clientWidth() { return 10_000; },
};

let animate: ReturnType<typeof vi.fn>;
let unmount: (() => void) | null = null;
beforeEach(() => {
  for (const [name, get] of Object.entries(geometry)) Object.defineProperty(HTMLElement.prototype, name, { get, configurable: true });
  animate = vi.fn(() => ({ cancel: vi.fn(), onfinish: null, oncancel: null }));
  Object.defineProperty(Element.prototype, "animate", { value: animate, configurable: true, writable: true });
});
afterEach(() => {
  unmount?.();
  unmount = null;
  for (const name of Object.keys(geometry)) delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
  delete (Element.prototype as unknown as Record<string, unknown>).animate;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  graphql.reset();
  document.body.innerHTML = "";
});

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
}
const show = async (data: BoardQuery) => {
  vi.stubGlobal("fetch", fakeApi({ "GQL Board": () => gql(data) }));
  const rendered = await render(<Board copy={en.board} stages={en.queue.stages} topics={en.problems.topic} load={en.problems.load} locale="en" />, "/board");
  await settle();
  unmount = rendered.unmount;
  return rendered;
};
const poll = async (data: BoardQuery) => {
  await act(async () => graphql.prime(BoardDocument, { limit: boardLimit }, data));
  await settle();
};
/** The animations played on one card: [keyframes, options]. */
const played = (key: string) =>
  animate.mock.contexts.flatMap((element, i) => ((element as HTMLElement).dataset.card === key ? [animate.mock.calls[i] as [Keyframe[], KeyframeAnimationOptions]] : []));

const answer = card("answer:a1", "Kepler's third law");
const kepler = card("problem:kepler", "Kepler's third law");
const ohm = card("problem:ohm", "Ohm's law");

describe("Board motion", () => {
  it("sends a card whose stage changed across to its new column", async () => {
    stubReducedMotion(false);
    const { container } = await show(board(column("checking", [answer]), column("not_proved", [])));
    expect(animate).not.toHaveBeenCalled();
    await poll(board(column("checking", []), column("not_proved", [answer])));
    const [[frames, options]] = played("answer:a1");
    expect(frames[0].transform).toBe("translate(-320px, 0px)");
    expect(options.duration).toBe(travelMs);
    expect(container.querySelector('section[data-column="not_proved"] li[data-card="answer:a1"]')).not.toBeNull();
  });

  // Found in the browser on 2026-12-28: the card that moves is often the oldest, at the bottom of a long
  // column and below the window, and it used to skip the journey and just appear.
  it("flies a card in from the bottom edge of the window when its old place was scrolled away below", async () => {
    stubReducedMotion(false);
    vi.stubGlobal("innerHeight", 800);
    const waiting = Array.from({ length: 9 }, (_, i) => card(`answer:w${i}`));
    await show(board(column("checking", [...waiting, answer]), column("not_proved", [])));
    await poll(board(column("checking", waiting), column("not_proved", [answer])));
    const [[frames, options]] = played("answer:a1");
    // It sat at row 10 (y 1,800); it starts at the window's bottom edge (800) in its old column instead.
    expect(frames[0].transform).toBe("translate(-320px, 800px)");
    expect(options.duration).toBe(travelMs);
  });

  it("does not move a card whose old and new places are both out of sight", async () => {
    stubReducedMotion(false);
    vi.stubGlobal("innerHeight", 800);
    const filler = (prefix: string) => Array.from({ length: 9 }, (_, i) => card(`answer:${prefix}${i}`));
    const [before, after] = [filler("b"), filler("n")];
    await show(board(column("checking", [...before, answer]), column("not_proved", after)));
    await poll(board(column("checking", before), column("not_proved", [...after, answer])));
    expect(played("answer:a1").filter(([, o]) => o.duration === travelMs)).toEqual([]);
  });

  it("moves a proposal that was published across as its problem", async () => {
    stubReducedMotion(false);
    await show(board(column("stating", [card("proposal:c-1", "Why is the sky blue")]), column("open", [kepler])));
    await poll(board(column("stating", []), column("open", [card("problem:c-1", "Why is the sky blue"), kepler])));
    const [[frames, options]] = played("problem:c-1");
    expect(frames[0].transform).toBe("translate(-320px, 0px)");
    expect(options.duration).toBe(travelMs);
  });

  it("slides the cards of a column down to make room for a new one, and does not move the new one", async () => {
    stubReducedMotion(false);
    await show(board(column("open", [kepler])));
    await poll(board(column("open", [ohm, kepler])));
    const [[frames, options]] = played("problem:kepler");
    expect(frames[0].transform).toBe("translate(0px, -200px)");
    expect(options.duration).toBe(slideMs);
    expect(played("problem:ohm")).toEqual([]);
  });

  it("lets a card that left the board fade where it was, then removes it", async () => {
    stubReducedMotion(false);
    const { container } = await show(board(column("proved", [kepler, ohm])));
    await poll(board(column("proved", [kepler])));
    const gone = container.querySelector('li[data-card="problem:ohm"]')!;
    expect(gone.hasAttribute("data-leaving")).toBe(true);
    expect(gone.getAttribute("aria-hidden")).toBe("true");
    const [[frames, options]] = played("problem:ohm");
    expect(frames.at(-1)?.opacity).toBe(0);
    expect(options.duration).toBe(leaveMs);
    await act(async () => new Promise((resolve) => setTimeout(resolve, leaveMs + 100)));
    expect(container.querySelector('li[data-card="problem:ohm"]')).toBeNull();
  });

  it("lights up a column's count when it changes", async () => {
    stubReducedMotion(false);
    const { container } = await show(board(column("open", [kepler])));
    expect(container.querySelector('section[data-column="open"] [data-count]')?.classList.contains("board-tick")).toBe(false);
    await poll(board(column("open", [ohm, kepler])));
    expect(container.querySelector('section[data-column="open"] [data-count]')?.classList.contains("board-tick")).toBe(true);
  });

  it("moves nothing under reduced motion, and a left card is simply gone", async () => {
    stubReducedMotion(true);
    const { container } = await show(board(column("checking", [answer, kepler]), column("not_proved", [])));
    await poll(board(column("checking", []), column("not_proved", [answer])));
    expect(animate).not.toHaveBeenCalled();
    expect(container.querySelector("li[data-leaving]")).toBeNull();
  });

  it("moves nothing while paused, nor when only the search changes", async () => {
    stubReducedMotion(false);
    const { container } = await show(board(column("checking", [answer]), column("open", [kepler, ohm]), column("not_proved", [])));
    await type(container.querySelector('input[type="search"]'), "ohm");
    await type(container.querySelector('input[type="search"]'), "");
    expect(animate).not.toHaveBeenCalled();
    await click([...container.querySelectorAll("button")].find((b) => b.textContent === en.board.live.pause)!);
    await poll(board(column("checking", []), column("open", [ohm]), column("not_proved", [answer])));
    expect(animate).not.toHaveBeenCalled();
    expect(container.querySelector('section[data-column="checking"] li[data-card="answer:a1"]')).not.toBeNull();
  });
});
