import { describe, expect, it } from "vitest";
import { deltasOf, duration, matches, pace, shortId, since } from "./board";

const card = { key: "answer:1", kind: "answer", id: "a1", title: "Kepler's third law", link: null, stage: null, at: "2026-12-28T00:00:00.000Z", actor: { handle: "Ravi", avatarUrl: null }, topic: "astronomy", pieceOf: { id: "p", title: "Three bodies" }, pieces: null, bountyCents: null, firstProof: false, provedByPieces: false, byPipeline: false };

describe("board helpers", () => {
  it("matches every word of a search against title, id, handle, parent and topic, ignoring case", () => {
    expect(matches(card, "")).toBe(true);
    expect(matches(card, "KEPLER third")).toBe(true);
    expect(matches(card, "@ravi")).toBe(true);
    expect(matches(card, "three bodies")).toBe(true);
    expect(matches(card, "kepler zebra")).toBe(false);
  });

  it("gives each column's change, and none for a first answer or a new column", () => {
    const board = { generatedAt: "", changesLastHour: 0, lastChangeAt: null, columns: [{ key: "open", count: 5 }, { key: "proved", count: 2 }, { key: "rejected", count: 1 }] } as never;
    expect(deltasOf(null, board)).toEqual({});
    expect(deltasOf({ open: 3, proved: 2 }, board)).toEqual({ open: 2 });
  });

  it("reads the pace as a rate past one a minute, else per hour, else quiet", () => {
    expect(pace(0)).toEqual({ kind: "quiet" });
    expect(pace(12)).toEqual({ kind: "slow", count: 12 });
    expect(pace(150)).toEqual({ kind: "rate", count: 3 });
  });

  it("counts seconds under a minute, then the usual units", () => {
    const now = Date.parse("2026-12-28T00:01:00.000Z");
    expect(since("2026-12-28T00:00:57.000Z", now, "en")).toBe("3 sec. ago");
    expect(since("2026-12-27T23:56:00.000Z", now, "en")).toBe("5 min. ago");
    expect(duration(45, "en")).toBe("45 sec");
    expect(duration(7_300, "en")).toBe("2 hr");
    expect(duration(3 * 86_400, "en")).toBe("3 days");
  });

  it("cuts long ids for a card and leaves short ones", () => {
    expect(shortId("c-0123456789ab")).toBe("c-0123456789ab");
    expect(shortId("0123456789abcdef0123")).toBe("0123456789ab…");
  });
});
