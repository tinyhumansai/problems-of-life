import { describe, expect, it } from "vitest";
import type { BoardCardData, BoardData } from "../types";
import { earlierKey, leavingOf, withLeaving } from "./motion";

const card = (key: string): BoardCardData => ({
  key, kind: key.split(":")[0], id: key.split(":")[1], title: key, link: null, stage: null, at: "2026-12-28T00:00:00.000Z",
  actor: null, topic: null, pieceOf: null, pieces: null, bountyCents: null, firstProof: false, provedByPieces: false, byPipeline: false,
});
const board = (columns: Record<string, string[]>): BoardData => ({
  generatedAt: "2026-12-28T00:00:00.000Z", changesLastHour: 0, lastChangeAt: null,
  columns: Object.entries(columns).map(([key, items]) => ({ key, count: items.length, countAtLeast: false, enteredLastDay: 0, medianAgeSeconds: null, oldestAgeSeconds: null, items: items.map(card) })),
});

describe("earlierKey", () => {
  it("is the card's own key when it was on the board, null when it is new", () => {
    expect(earlierKey("answer:a", new Set(["answer:a"]), new Set(["answer:a"]))).toBe("answer:a");
    expect(earlierKey("answer:b", new Set(["answer:a"]), new Set(["answer:b"]))).toBeNull();
  });
  it("is the proposal a problem was published from, only when that proposal left", () => {
    expect(earlierKey("problem:c-1", new Set(["proposal:c-1"]), new Set(["problem:c-1"]))).toBe("proposal:c-1");
    expect(earlierKey("problem:c-1", new Set(["proposal:c-1"]), new Set(["problem:c-1", "proposal:c-1"]))).toBeNull();
    expect(earlierKey("problem:c-1", new Set(["proposal:c-2"]), new Set(["problem:c-1"]))).toBeNull();
  });
});

describe("leavingOf", () => {
  it("lists cards on no column of the new board, with their old place, and not ones that moved", () => {
    const before = board({ checking: ["answer:a", "answer:b"], proved: ["problem:p"] });
    const after = board({ checking: [], not_proved: ["answer:a"], proved: ["problem:p"] });
    expect(leavingOf(before, after).map((gone) => [gone.column, gone.index, gone.card.key])).toEqual([["checking", 1, "answer:b"]]);
  });
  it("does not count a proposal published as a problem as leaving, nor keep a card for a column that went away", () => {
    const before = board({ stating: ["proposal:c-1"], rejected: ["proposal:c-9"] });
    const after = board({ stating: [], open: ["problem:c-1"] });
    expect(leavingOf(before, after)).toEqual([]);
  });
});

describe("withLeaving", () => {
  it("puts each leaving card back at its old place, or at the end", () => {
    const rows = withLeaving([card("a:1"), card("a:2")], [{ column: "x", index: 1, card: card("a:9") }, { column: "x", index: 7, card: card("a:8") }]);
    expect(rows.map((row) => `${row.card.key}${row.leaving ? "*" : ""}`)).toEqual(["a:1", "a:9*", "a:2", "a:8*"]);
  });
});
