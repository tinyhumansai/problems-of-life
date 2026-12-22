// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { render } from "@/shared/testing/render";
import { ActivityGrid } from "./ActivityGrid";

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

it("sums the half year in words and says each day's count in its title", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-18T12:00:00Z"));
  const { container } = await render(<ActivityGrid days={[{ day: "2026-12-18", count: 3 }, { day: "2026-12-10", count: 1 }]} copy={en.profile.activity} locale="en" />);
  expect(container.querySelector("[data-activity-summary]")?.textContent).toBe("4 contributions in the last 26 weeks");
  expect(container.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe("4 contributions in the last 26 weeks");
  expect(container.querySelector('[data-day="2026-12-18"]')?.getAttribute("title")).toBe("3 contributions on Dec 18, 2026");
  expect(container.querySelector('[data-day="2026-12-10"]')?.getAttribute("title")).toBe("1 contribution on Dec 10, 2026");
  expect(container.querySelector('[data-day="2026-12-11"]')?.getAttribute("title")).toBe("No contributions on Dec 11, 2026");
  expect(container.querySelector('[data-day="2026-12-18"]')?.getAttribute("data-level")).toBe("4");
  // The image is one summary to a screen reader, so each busy day is also listed, outside it.
  expect([...container.querySelectorAll("[data-activity-days] li")].map((li) => li.textContent)).toEqual(["1 contribution on Dec 10, 2026", "3 contributions on Dec 18, 2026"]);
});
