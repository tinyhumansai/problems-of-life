import { describe, expect, it } from "vitest";
import { activityGrid, gridWeeks } from "./activity-grid";

// Friday 18 December 2026, UTC.
const today = Date.parse("2026-12-18T15:00:00Z");

describe("activityGrid", () => {
  it("ends on today, in 26 weeks that start on a Sunday", () => {
    const { weeks } = activityGrid([], today);
    expect(weeks).toHaveLength(gridWeeks);
    expect(new Date(`${weeks[0][0].day}T00:00:00Z`).getUTCDay()).toBe(0);
    expect(weeks.at(-1)!.at(-1)!.day).toBe("2026-12-18");
    expect(weeks.at(-1)).toHaveLength(6); // Sunday to Friday; no days after today
  });

  it("shades against the busiest day and sums the last 182 days", () => {
    const { weeks, total } = activityGrid([{ day: "2026-12-18", count: 8 }, { day: "2026-12-17", count: 1 }, { day: "2026-12-16", count: 4 }], today);
    const byDay = new Map(weeks.flat().map((d) => [d.day, d]));
    expect(byDay.get("2026-12-18")!.level).toBe(4);
    expect(byDay.get("2026-12-17")!.level).toBe(1);
    expect(byDay.get("2026-12-16")!.level).toBe(2);
    expect(byDay.get("2026-12-15")!.level).toBe(0);
    expect(total).toBe(13);
  });

  // Regression (review on #148): the first column starts on Sunday 21 June, after the window's first day
  // (20 June), so that day was missed from the total, while the shades still counted it as the peak.
  it("sums the whole window, and shades only against the days shown", () => {
    const { weeks, total } = activityGrid([{ day: "2026-06-20", count: 8 }, { day: "2026-12-18", count: 1 }], today);
    expect(weeks[0][0].day).toBe("2026-06-21");
    expect(total).toBe(9);
    expect(weeks.flat().find((d) => d.day === "2026-12-18")!.level).toBe(4);
  });

  it("leaves out a day older than the window from the total", () => {
    const { total } = activityGrid([{ day: "2025-01-01", count: 9 }, { day: "2026-12-01", count: 2 }], today);
    expect(total).toBe(2);
  });
});
