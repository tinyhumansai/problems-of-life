// @vitest-environment jsdom
import { act } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { graphql, ProblemAnswersDocument, type ProblemAnswersQuery } from "@/shared/graphql";
import en from "@/shared/i18n/dictionaries/en.json";
import { click, fakeApi, gql, json, loadingView, neverAnswers, render, settle } from "@/shared/testing/render";
import { AnswersLive, provedNowMs } from "./AnswersLive";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

/** GraphQL ProblemAnswers, by the `before` cursor (none: the newest page). */
const pages = (byBefore: Record<string, unknown>) => ({
  "GQL ProblemAnswers": (_init: unknown, variables: Record<string, unknown>) => {
    expect(variables).toMatchObject({ id: "p", limit: 50 });
    return gql({ problemAnswers: byBefore[String(variables.before ?? "")] });
  },
});

const answers = {
  problem: "p",
  state: "open",
  firstProof: null,
  counts: { sent: 2, waiting: 0, proved: 1 },
  answers: [
    { seq: 7, handle: "ravi", receivedAt: "2026-12-14T10:00:00.000Z", status: "proved", credit: "first_proof", provisional: false, votes: 5 },
      { seq: 9, handle: "ana", receivedAt: "2026-12-14T11:00:00.000Z", status: "not_proved", credit: null, provisional: false, votes: 0 },
  ],
  nextBefore: null,
};

describe("AnswersLive", () => {
  it("shows each answer's votes with an upvote, voting by the receipt number", async () => {
    const fetch = fakeApi({
      ...pages({ "": answers }),
      "POST /api/votes": () => json(200, { id: "7", votes: 6, voted: true }),
    });
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(
      <table><AnswersLive problemId="p" copy={en.answersLive} votesCopy={en.votes} locale="en" loginHref="/login" profileHref={(h) => `/u/${h}`} olderLabel={en.problem.answers.older} /></table>,
    );
    await settle();
    const buttons = [...container.querySelectorAll("button[aria-pressed]")];
    expect(buttons.map((b) => b.textContent)).toEqual([`${en.votes.up}5`, `${en.votes.up}0`]);
    await click(buttons[0]);
    await settle();
    const vote = fetch.mock.calls.find((c) => c[1]?.method === "POST");
    expect(JSON.parse(String(vote?.[1]?.body))).toEqual({ target: "answer", id: "7", up: true });
  });

  it("shows proved answers first, then by votes, though the API sends newest first", async () => {
    vi.stubGlobal("fetch", fakeApi({
      ...pages({ "": { ...answers, answers: [
        { seq: 9, handle: "ana", receivedAt: "2026-12-14T11:00:00.000Z", status: "not_proved", credit: null, provisional: false, votes: 8 },
        { seq: 7, handle: "ravi", receivedAt: "2026-12-14T10:00:00.000Z", status: "proved", credit: "first_proof", provisional: false, votes: 0 },
      ] } }),
    }));
    const { container } = await render(
      <table><AnswersLive problemId="p" copy={en.answersLive} votesCopy={en.votes} locale="en" loginHref="/login" profileHref={(h) => `/u/${h}`} olderLabel={en.problem.answers.older} /></table>,
    );
    await settle();
    expect([...container.querySelectorAll("tbody tr")].map((tr) => tr.textContent?.match(/#\d+/)?.[0])).toEqual(["#7", "#9"]);
  });

  it("links each handle to its profile, and loads older answers a page at a time", async () => {
    const row = (seq: number) => ({ seq, handle: `h${seq}`, receivedAt: "2026-12-14T10:00:00.000Z", status: "not_proved", credit: null, provisional: false, votes: 0 });
    const fetch = fakeApi({
      ...pages({
        "": { ...answers, answers: [row(90)], nextBefore: 90 },
        "90": { ...answers, answers: [row(40)], nextBefore: 40 },
        "40": { ...answers, answers: [row(3)], nextBefore: null },
      }),
    });
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(
      <table><AnswersLive problemId="p" copy={en.answersLive} votesCopy={en.votes} locale="en" loginHref="/login" profileHref={(h) => `/u/${h}`} olderLabel={en.problem.answers.older} /></table>,
    );
    await settle();
    expect(container.querySelector('a[href="/u/h90"] [data-handle]')?.textContent).toBe("h90");
    // Regression: between sm and md the receipt had neither its column nor this line.
    const meta = container.querySelector("tbody tr [data-row-meta]")!;
    expect(meta.classList.contains("md:hidden")).toBe(true);
    expect(meta.querySelector(".sm\\:hidden")?.textContent).toMatch(/ · $/); // only the date goes at sm
    expect(meta.textContent).toMatch(/#\d+$/);
    const older = () => [...container.querySelectorAll("button")].find((b) => b.textContent === en.problem.answers.older);
    await click(older()!);
    await settle();
    await click(older()!);
    await settle();
    expect([...container.querySelectorAll("tbody a[href^='/u/'] [data-handle]")].map((a) => a.textContent)).toEqual(["h90", "h40", "h3"]);
    expect(older()).toBeUndefined();
  });
});

describe("AnswersLive while it loads", () => {
  it("asks nothing on its own when the page's query has already primed the newest page", async () => {
    const fetch = fakeApi({});
    vi.stubGlobal("fetch", fetch);
    const { graphql, ProblemAnswersDocument } = await import("@/shared/graphql");
    graphql.prime(ProblemAnswersDocument, { id: "p", limit: 50 }, { problemAnswers: answers });
    const { container } = await render(
      <table><AnswersLive problemId="p" copy={en.answersLive} votesCopy={en.votes} locale="en" loginHref="/login" profileHref={(h) => `/u/${h}`} olderLabel="Older" /></table>,
    );
    await settle();
    expect(container.querySelector('a[href="/u/ravi"]')).not.toBeNull();
    expect(fetch.mock.calls.filter(([url]) => String(url).includes("/api/graphql"))).toHaveLength(0);
  });

  it("shows skeleton rows of five cells, an upvote-sized block last, and no visible loading text", async () => {
    vi.stubGlobal("fetch", neverAnswers());
    const { container } = await render(
      <table>
        <AnswersLive problemId="p" copy={en.answersLive} votesCopy={en.votes} locale="en" loginHref="/login" profileHref={(h) => `/u/${h}`} olderLabel="Older" />
      </table>,
    );
    const view = loadingView(container);
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.querySelectorAll("td")).toHaveLength(5);
    expect(rows[0].querySelector("td:last-child [data-slot=skeleton]")?.className).toContain("size-11");
    expect(view.status).toBe(en.answersLive.loading);
    expect(view.statusHidden).toBe(true);
    expect(view.visibleText.trim()).toBe("");
  });

  describe("while the page is open", () => {
    const view = () => (
      <table><AnswersLive problemId="p" copy={en.answersLive} votesCopy={en.votes} locale="en" loginHref="/login" profileHref={(h) => `/u/${h}`} olderLabel={en.problem.answers.older} /></table>
    );
    const waiting = { ...answers, answers: [{ ...answers.answers[1], seq: 9, status: "pending", credit: null }] };
    // What the 30 s poll does: a new answer to the same question reaches the table.
    const poll = (data: unknown) => act(async () => graphql.prime(ProblemAnswersDocument, { id: "p", limit: 50 }, { problemAnswers: data } as ProblemAnswersQuery));
    const row = (container: Element, seq: number) => container.querySelector(`tr[data-seq="${seq}"]`)!;
    const motion = (reduce: boolean) => vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));

    it("marks nothing on arrival, then a new answer and a changed verdict", async () => {
      motion(false);
      vi.stubGlobal("fetch", fakeApi(pages({ "": waiting })));
      const { container } = await render(view());
      await settle();
      expect(container.querySelector(".arrived")).toBeNull();
      await poll({ ...waiting, answers: [{ ...answers.answers[0], seq: 10, status: "pending", credit: null }, { ...waiting.answers[0], status: "not_proved" }] });
      expect(row(container, 10).classList.contains("arrived")).toBe(true);
      expect(row(container, 9).classList.contains("arrived")).toBe(true);
      expect(row(container, 10).textContent).not.toContain(en.answersLive.new);
    });

    it("says New in words under reduced motion", async () => {
      motion(true);
      vi.stubGlobal("fetch", fakeApi(pages({ "": waiting })));
      const { container } = await render(view());
      await settle();
      await poll({ ...waiting, answers: [{ ...waiting.answers[0], status: "not_proved" }] });
      expect(row(container, 9).textContent).toContain(en.answersLive.new);
    });

    it("says once that the problem was just proved, when the first proof lands during the visit", async () => {
      motion(false);
      vi.stubGlobal("fetch", fakeApi(pages({ "": waiting })));
      const { container } = await render(view());
      await settle();
      expect(container.querySelector('[role="status"]')).toBeNull();
      await poll({ ...answers, state: "proved", firstProof: { seq: 7, handle: "ravi" } });
      const line = container.querySelectorAll('[role="status"]');
      expect(line).toHaveLength(1);
      expect(line[0].textContent).toBe("Proved just now by @ravi. The answer was checked by totum.");
    });

    // Regression: the line said "just now" for as long as the page stayed open.
    it("takes the just-proved line away after a while", async () => {
      motion(false);
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      vi.stubGlobal("fetch", fakeApi(pages({ "": waiting })));
      const { container } = await render(view());
      await settle();
      await poll({ ...answers, state: "proved", firstProof: { seq: 7, handle: "ravi" } });
      expect(container.textContent).toContain("Proved just now");
      await act(async () => vi.advanceTimersByTime(provedNowMs));
      expect(container.textContent).not.toContain("Proved just now");
      vi.useRealTimers();
    });

    it("shows no line on a problem that was already proved when the page opened", async () => {
      motion(false);
      vi.stubGlobal("fetch", fakeApi(pages({ "": { ...answers, state: "proved", firstProof: { seq: 7, handle: "ravi" } } })));
      const { container } = await render(view());
      await settle();
      expect(container.textContent).not.toContain("Proved just now");
    });
  });
});
