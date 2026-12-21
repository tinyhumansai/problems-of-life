// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { click, fakeApi, json, render, settle } from "@/shared/testing/render";
import type { QueueItem, QueuePage } from "../types";
import { Queue, refreshMs } from "./Queue";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const item = (over: Partial<QueueItem>): QueueItem => ({
  kind: "proposal", id: "c-aaaaaaaaaaaa", title: "Why is the sky blue", stage: "awaiting_screening", stageLabel: "x",
  since: "2026-12-16T00:00:00.000Z", author: "alice", link: "/problems/proposed/c-aaaaaaaaaaaa", qualityScore: null, ...over,
});

const page = (items: QueueItem[], over: Partial<QueuePage> = {}): QueuePage => ({
  generatedAt: "2026-12-16T01:00:00.000Z",
  counts: {
    total: items.length,
    byKind: { proposal: items.filter((i) => i.kind === "proposal").length, formalization: 0, answer: items.filter((i) => i.kind === "answer").length, points_review: 0, payout: 0 },
    byStage: [...new Map(items.map((i) => [`${i.kind}:${i.stage}`, { kind: i.kind, stage: i.stage, label: i.stageLabel, count: items.filter((j) => j.kind === i.kind && j.stage === i.stage).length }])).values()],
  },
  hidden: 0, truncated: false, total: items.length, limit: 200, offset: 0, items, ...over,
});

const both = [item({}), item({ kind: "answer", id: "s1", title: "Some problem", stage: "awaiting_check", link: "/problems/some", author: "bob" })];
const view = () => <Queue copy={en.queue} load={en.problems.load} locale="en" />;

it("groups the queue by stage, with counts, authors and links, and says how many are held back", async () => {
  vi.stubGlobal("fetch", fakeApi({ "GET /api/queue?limit=200": () => json(200, page(both, { hidden: 2 })) }));
  const { container, unmount } = await render(view());
  await settle();
  const groups = [...container.querySelectorAll("section[data-stage]")].map((s) => s.getAttribute("data-stage"));
  expect(groups).toEqual(["proposal:awaiting_screening", "answer:awaiting_check"]);
  expect(container.querySelector("[data-item='c-aaaaaaaaaaaa'] a")?.getAttribute("href")).toBe("/problems/proposed/c-aaaaaaaaaaaa");
  expect(container.textContent).toContain("by alice");
  expect(container.textContent).toContain("2 more are in flight");
  unmount();
});

it("draws every pipeline with its stage counts in order, even one with nothing waiting", async () => {
  vi.stubGlobal("fetch", fakeApi({ "GET /api/queue?limit=200": () => json(200, page(both)) }));
  const { container, unmount } = await render(view());
  await settle();
  expect([...container.querySelectorAll("section[data-pipeline]")].map((s) => s.getAttribute("data-pipeline"))).toEqual(["proposal", "formalization", "answer", "points_review", "payout"]);
  expect(container.querySelector("[data-stage-count='proposal:awaiting_screening']")?.textContent).toContain("1");
  expect(container.querySelector("[data-pipeline='formalization']")?.textContent).toContain(en.queue.laneEmpty);
  unmount();
});

it("filters by kind through the API", async () => {
  const fetch = fakeApi({
    "GET /api/queue?limit=200": () => json(200, page(both)),
    "GET /api/queue?limit=200&kind=answer": () => json(200, page([both[1]!])),
  });
  vi.stubGlobal("fetch", fetch);
  const { container, unmount } = await render(view());
  await settle();
  await click([...container.querySelectorAll("button")].find((b) => b.textContent?.startsWith(en.queue.kinds.answer)) ?? null);
  await settle();
  expect([...container.querySelectorAll("section[data-stage]")].map((s) => s.getAttribute("data-stage"))).toEqual(["answer:awaiting_check"]);
  // The pipelines stay whole while the list is filtered.
  expect(container.querySelectorAll("section[data-pipeline]")).toHaveLength(5);
  expect(container.querySelector("[data-stage-count='proposal:awaiting_screening']")).not.toBeNull();
  unmount();
});

it("asks again every 30 seconds", async () => {
  vi.useFakeTimers();
  const fetch = fakeApi({ "GET /api/queue?limit=200": () => json(200, page(both)) });
  vi.stubGlobal("fetch", fetch);
  const { unmount } = await render(view());
  await settle();
  expect(fetch).toHaveBeenCalledTimes(1);
  await act(async () => {
    vi.advanceTimersByTime(refreshMs);
  });
  await settle();
  expect(fetch).toHaveBeenCalledTimes(2);
  unmount();
});

it("says so when nothing waits", async () => {
  vi.stubGlobal("fetch", fakeApi({ "GET /api/queue?limit=200": () => json(200, page([])) }));
  const { container, unmount } = await render(view());
  await settle();
  expect(container.textContent).toContain(en.queue.empty);
  unmount();
});

// Regression (review on #148): going back to "all" paired the answer-only page still on screen with the
// new filter, so the proposal in the "all" answer was marked as new.
it("marks nothing when a filter changes, even while the old page stays on screen", async () => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", fakeApi({
    "GET /api/queue?limit=200": () => json(200, page(both)),
    "GET /api/queue?limit=200&kind=answer": () => json(200, page([both[1]!])),
  }));
  const { container, unmount } = await render(view());
  await settle();
  const answers = () => [...container.querySelectorAll("button")].find((b) => b.textContent?.startsWith(en.queue.kinds.answer)) ?? null;
  await click(answers());
  await settle();
  await click(answers());
  await settle();
  expect(container.querySelector("[data-item='c-aaaaaaaaaaaa']")).not.toBeNull();
  expect(container.querySelector(".arrived")).toBeNull();
  unmount();
});

// Regression (second review on #148): a refresh that resolves in the same update as a filter click was
// labelled with the new filter, so the next filtered page marked its answers as new. Each page now carries
// its own request's filter.
it("labels a page with its own request's filter, even when a click lands in the same update", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  let round = 0;
  let answer: (r: Response) => void = () => {};
  const s2 = item({ kind: "answer", id: "s2", title: "Another", stage: "awaiting_check", link: "/problems/other" });
  vi.stubGlobal("fetch", fakeApi({
    "GET /api/queue?limit=200": () => (round++ === 0 ? json(200, page(both)) : new Promise<Response>((r) => { answer = r; })),
    "GET /api/queue?limit=200&kind=answer": () => json(200, page([both[1]!, s2])),
  }));
  const { container, unmount } = await render(view());
  await settle();
  await act(async () => {
    vi.advanceTimersByTime(refreshMs);
  });
  const answers = [...container.querySelectorAll("button")].find((b) => b.textContent?.startsWith(en.queue.kinds.answer))!;
  await act(async () => {
    answer(json(200, page(both)));
    for (let i = 0; i < 20; i++) await Promise.resolve();
    answers.click();
  });
  await settle();
  expect(container.querySelector("[data-item='s2']")).not.toBeNull();
  expect(container.querySelector(".arrived")).toBeNull();
  unmount();
});

it("marks an item that arrives or moves stage between refreshes, and nothing on first load", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  let round = 0;
  const later = [item({ stage: "awaiting_review" }), both[1]!, item({ kind: "answer", id: "s2", title: "Another", stage: "awaiting_check", link: "/problems/other" })];
  vi.stubGlobal("fetch", fakeApi({ "GET /api/queue?limit=200": () => json(200, page(round++ === 0 ? both : later)) }));
  const { container, unmount } = await render(view());
  await settle();
  expect(container.querySelector(".arrived")).toBeNull();
  await act(async () => {
    vi.advanceTimersByTime(refreshMs);
  });
  await settle();
  const marked = (id: string) => container.querySelector(`[data-item='${id}']`)!.classList.contains("arrived");
  expect(marked("s2")).toBe(true); // new
  expect(marked("c-aaaaaaaaaaaa")).toBe(true); // moved from screening to review
  expect(marked("s1")).toBe(false); // unchanged
  unmount();
});
