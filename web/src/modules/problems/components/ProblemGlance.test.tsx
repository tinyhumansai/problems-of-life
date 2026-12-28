// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { BountyDocument, graphql, ProblemAnswersDocument, type BountyQuery, type ProblemAnswersQuery } from "@/shared/graphql";
import en from "@/shared/i18n/dictionaries/en.json";
import { click, fakeApi, json, neverAnswers, render, settle } from "@/shared/testing/render";
import type { Problem } from "../types";
import { ProblemGlance } from "./ProblemGlance";

afterEach(() => {
  graphql.reset();
  vi.unstubAllGlobals();
});

const problem: Problem = {
  id: "fibre-ray", title: "A ray in a fibre", topic: "physics", kind: "problem", status: "proved", theorem: "t", proves: "p",
  doesNotProve: "", source: "", statement: "s", parent: null, gap: null, plan: null, reduction: null, children: [], pieces: { total: 0, proved: 0 },
  provedByPieces: null, planCheck: null,
};

/** What the page's query primes: the newest answers and the bounty pool. */
async function prime(counts: { sent: number; waiting: number; proved: number }, firstProof: { seq: number; handle: string } | null, totalCents: number) {
  await act(async () => {
    graphql.prime(ProblemAnswersDocument, { id: problem.id, limit: 50 }, {
      problemAnswers: { problem: problem.id, state: firstProof ? "proved" : "open", firstProof, counts, answers: [], nextBefore: null },
    } as ProblemAnswersQuery);
    graphql.prime(BountyDocument, { problemId: problem.id }, { bounty: { problemId: problem.id, totalCents, funders: [] } } as BountyQuery);
  });
}

const row = (container: Element, term: string) =>
  [...container.querySelectorAll("dl > div")].find((d) => d.querySelector("dt")?.textContent === term)?.querySelector("dd");

it("shows the answer counts, the first prover, the bounty and the listing date, asking nothing itself", async () => {
  const fetch = fakeApi({});
  vi.stubGlobal("fetch", fetch);
  await prime({ sent: 3, waiting: 1, proved: 1 }, { seq: 362, handle: "iamgaurangdesai" }, 25_000);
  const { container, unmount } = await render(
    <ProblemGlance problem={problem} listedAt="2026-12-17T09:00:00.000Z" dict={en} locale="en" tabHref={() => "/?tab=contribute"} />,
  );
  await settle();
  const g = en.problem.glance;
  expect(row(container, g.answers)?.textContent).toBe("3 sent1 proved1 being checked");
  expect(row(container, g.firstProof)?.querySelector("a")?.getAttribute("href")).toBe("/u/iamgaurangdesai");
  expect(row(container, g.firstProof)?.textContent).toContain("@iamgaurangdesai");
  expect(row(container, g.bounty)?.textContent).toBe("$250");
  // The day as the reader's own clock has it, whatever time zone runs the test.
  expect(row(container, g.listed)?.textContent).toBe(new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date("2026-12-17T09:00:00.000Z")));
  const id = container.querySelector("[data-problem-id]")!;
  expect(id.querySelector("dt")?.textContent).toBe(g.id);
  expect(id.querySelector("code")?.textContent).toBe("fibre-ray");
  // A small icon button, named for what it does; nothing else shows beside the id.
  const copyButton = id.querySelector("button")!;
  expect(copyButton.getAttribute("aria-label")).toBe(en.join.copy);
  expect(copyButton.textContent).toBe("");
  expect(row(container, g.pieces)).toBeUndefined(); // no pieces, no row
  // A proved problem takes no more answers: only the bounty button.
  const buttons = [...container.querySelectorAll("aside a")].map((a) => a.textContent).filter((t) => t === g.send || t === g.fund);
  expect(buttons).toEqual([g.fund]);
  expect(fetch).not.toHaveBeenCalled();
  unmount();
});

it("says none yet when nothing was sent and nothing pledged, and offers to send an answer to an open problem", async () => {
  vi.stubGlobal("fetch", fakeApi({}));
  await prime({ sent: 0, waiting: 0, proved: 0 }, null, 0);
  const open = { ...problem, status: "open" as const, pieces: { total: 4, proved: 1 } };
  const { container, unmount } = await render(<ProblemGlance problem={open} listedAt={null} dict={en} locale="en" tabHref={() => "/?tab=contribute"} />);
  await settle();
  const g = en.problem.glance;
  expect(row(container, g.answers)?.textContent).toBe(g.noAnswers);
  expect(row(container, g.bounty)?.textContent).toBe(g.noBounty);
  expect(row(container, g.firstProof)).toBeUndefined();
  expect(row(container, g.listed)).toBeUndefined();
  expect(row(container, g.pieces)?.textContent).toBe("1 of 4 proved");
  expect(container.querySelector(`aside a[href="/?tab=contribute"]`)?.textContent).toBe(g.send);
  unmount();
});

it("holds a place for the counts while they load", async () => {
  vi.stubGlobal("fetch", neverAnswers());
  const { container, unmount } = await render(<ProblemGlance problem={problem} listedAt={null} dict={en} locale="en" tabHref={() => "/"} />);
  expect(row(container, en.problem.glance.answers)?.textContent).toBe("…");
  unmount();
});

it("keeps the cents of a bounty that has them", async () => {
  vi.stubGlobal("fetch", fakeApi({}));
  await prime({ sent: 0, waiting: 0, proved: 0 }, null, 550);
  const { container, unmount } = await render(<ProblemGlance problem={problem} listedAt={null} dict={en} locale="en" tabHref={() => "/"} />);
  await settle();
  expect(row(container, en.problem.glance.bounty)?.textContent).toBe("$5.50");
  unmount();
});

// Regression: a failed request left "…" for good, as if still loading, with no way to ask again.
it("says a failed row is not available and asks again on retry", async () => {
  const fetch = fakeApi({ "GQL ProblemAnswers": () => json(500, { error: "boom" }), "GQL Bounty": () => json(500, { error: "boom" }) });
  vi.stubGlobal("fetch", fetch);
  const { container, unmount } = await render(<ProblemGlance problem={problem} listedAt={null} dict={en} locale="en" tabHref={() => "/"} />);
  await settle();
  const g = en.problem.glance;
  for (const term of [g.answers, g.bounty]) expect(row(container, term)?.querySelector("[data-unavailable]")?.textContent).toBe(`${g.unavailable}${g.retry}`);
  const before = fetch.mock.calls.length;
  await click(row(container, g.answers)!.querySelector("button")!);
  await settle();
  expect(fetch.mock.calls.length).toBeGreaterThan(before);
  unmount();
});
