// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { catalogSite } from "@/shared/testing/catalog-fixture";
import { withGraph } from "@/shared/testing/graph-from-rest";
import { click, fakeApi, json, render, settle } from "@/shared/testing/render";
import { resetCatalogCache } from "../lib/catalog-api";
import type { Problem } from "../types";
import { ProblemDetail } from "./ProblemDetail";

const root: Problem = {
  id: "parent",
  title: "Parent problem",
  topic: "physics",
  kind: "problem",
  status: "open",
  theorem: "parent",
  proves: "The parent claim holds.",
  doesNotProve: "A larger claim.",
  source: "Reference",
  statement: "parent\n  given: x > 0",
  parent: null,
  gap: null,
  plan: "def piece():\n    return sorry('one step')",
  reduction: { by: "reducer", at: null },
  children: ["piece"],
  pieces: { total: 1, proved: 1 },
};

afterEach(() => {
  resetCatalogCache();
  vi.unstubAllGlobals();
});

it("opens each tab at its own URL and shows only the selected panel", async () => {
  vi.stubGlobal("fetch", fakeApi(withGraph({
    "GET /api/catalog/site": () => json(200, catalogSite),
    "GET /api/catalog/parent/problem.totum.py": () => new Response("def parent():\n    return sorry('parent')"),
    "GET /api/points/problems/parent": () => json(200, { budget: 100, reviewed: true }),
  })));
  const piece: Problem = { ...root, id: "piece", title: "First piece", parent: root.id, status: "proved" };
  const { container, unmount } = await render(
    <ProblemDetail problem={root} others={[piece]} dict={en} locale="en" loginHref="/login" bounty={<div>Funding form</div>} />,
  );

  const panelIds = () => [...container.querySelectorAll("article section")].map((section) => section.id);
  const current = () => container.querySelector('article nav [aria-current="page"]')?.textContent;
  expect(panelIds()).toEqual(["files"]);
  expect(current()).toBe(en.problem.tabs.files);
  const rawLink = container.querySelector<HTMLAnchorElement>('#files a');
  expect(new URL(rawLink!.href).pathname).toBe("/api/catalog/parent/problem.totum.py");
  expect(container.querySelector("#files pre")?.textContent).toContain("def parent():");
  const statement = container.querySelector<HTMLDetailsElement>("#files details")!;
  expect(statement.open).toBe(false);
  await click(statement.querySelector("summary"));
  expect(statement.open).toBe(true);
  expect(statement.querySelector("pre")?.textContent).toContain("given: x > 0");
  await click(container.querySelector('article nav a[href="/?tab=reduction"]'));
  expect(panelIds()).toEqual(["pieces"]);
  expect(current()).toBe(en.problem.tabs.pieces);
  expect(container.querySelector("#pieces pre")?.textContent).toContain("sorry('one step')");
  expect(container.querySelector('#pieces a[href="/problems/piece"]')?.textContent).toBe(piece.title);
  expect(container.querySelector("#pieces")?.textContent).toContain("1 of 1 pieces proved");
  await click(container.querySelector('article nav a[href="/?tab=contributors"]'));
  expect(panelIds()).toEqual(["answers"]);
  expect(current()).toBe(en.problem.tabs.answers);
  expect(container.querySelector('#answers a[href="/u/reducer"]')?.textContent).toBe("@reducer");
  expect(container.querySelector('#answers a[href*="/pull"]')).toBeNull();
  await click(container.querySelector('article nav a[href="/?tab=contribute"]'));
  expect(panelIds()).toEqual(["contribute"]);
  expect(current()).toBe(en.problem.tabs.contribute);
  expect(container.querySelector("#contribute")?.textContent).toContain("Funding form");
  expect(container.querySelector("#contribute details[open]")).toBeNull();
  unmount();
});

it("opens a linked tab directly and preserves the bounty return marker", async () => {
  vi.stubGlobal("fetch", fakeApi(withGraph({
    "GET /api/catalog/site": () => json(200, catalogSite),
    "GET /api/points/problems/parent": () => json(200, { budget: 100, reviewed: true }),
  })));
  const detail = <ProblemDetail problem={root} others={[]} dict={en} locale="en" loginHref="/login" />;
  const linked = await render(detail, "/problems/parent?tab=reduction");
  expect(linked.container.querySelector("#pieces")).not.toBeNull();
  expect(linked.container.querySelector("#files")).toBeNull();
  linked.unmount();

  const payment = await render(detail, "/problems/parent?bounty=thanks");
  expect(payment.container.querySelector("#contribute")).not.toBeNull();
  expect(payment.container.querySelector('a[href="/problems/parent?bounty=thanks&tab=problem"]')).not.toBeNull();
  payment.unmount();
});

it("shows an unpublished program message when S3 has no object", async () => {
  vi.stubGlobal("fetch", fakeApi(withGraph({
    "GET /api/catalog/site": () => json(200, catalogSite),
    "GET /api/catalog/parent/problem.totum.py": () => json(404, { error: "program_not_found" }),
  })));
  const { container, unmount } = await render(
    <ProblemDetail problem={root} others={[]} dict={en} locale="en" loginHref="/login" />,
  );
  expect(container.querySelector("#files [role=alert]")?.textContent).toContain(en.problem.program.missing);
  expect(container.querySelector("#files > pre")).toBeNull();
  expect(container.querySelector("#files a")).toBeNull();
  unmount();
});

it("shows a reduction's source in the code viewer: the plan starred, the parent's and each piece's program fetched when opened", async () => {
  const fetch = fakeApi(withGraph({
    "GET /api/catalog/site": () => json(200, catalogSite),
    "GET /api/catalog/parent/problem.totum.py": () => new Response("def parent():\n    return sorry('parent')"),
    "GET /api/catalog/piece/problem.totum.py": () => new Response("def piece_program():\n    return sorry('one step')"),
  }));
  vi.stubGlobal("fetch", fetch);
  const { container, unmount } = await render(
    <ProblemDetail problem={root} others={[]} dict={en} locale="en" loginHref="/login" />,
    "/problems/parent?tab=reduction",
  );
  const items = [...container.querySelectorAll<HTMLElement>('#pieces [role="treeitem"]')];
  expect(items.map((i) => i.dataset.path)).toEqual(["parent", "parent/reduction.totum.py", "parent/problem.totum.py", "piece", "piece/problem.totum.py"]);
  expect(items[1].textContent).toContain(en.codeViewer.main);
  expect(items[1].getAttribute("aria-selected")).toBe("true");
  expect(container.querySelector('#pieces pre[data-file="parent/reduction.totum.py"]')?.textContent).toContain("sorry('one step')");
  // Each program is one GraphQL CatalogProgram, asked when its file is opened.
  const programs = () =>
    fetch.mock.calls
      .map(([url]) => new URL(String(url), "http://x").searchParams)
      .filter((q) => q.get("operationName") === "CatalogProgram")
      .map((q) => JSON.parse(q.get("variables") ?? "{}").id);
  expect(programs()).toEqual([]);

  await click(items[4]);
  await settle();
  expect(container.querySelector('#pieces pre[data-file="piece/problem.totum.py"]')?.textContent).toContain("def piece_program():");
  expect(programs()).toEqual(["piece"]);
  const raw = [...container.querySelectorAll<HTMLAnchorElement>("#pieces a")].find((a) => a.title === en.codeViewer.raw);
  expect(new URL(raw!.href).pathname).toBe("/api/catalog/piece/problem.totum.py");
  unmount();
});

it("cuts a long summary to five lines, with a button that shows the rest and back", async () => {
  vi.stubGlobal("fetch", fakeApi(withGraph({ "GET /api/catalog/site": () => json(200, catalogSite) })));
  const long = { ...root, proves: "A step of the argument. ".repeat(30) };
  const { container, unmount } = await render(<ProblemDetail problem={long} others={[]} dict={en} locale="en" loginHref="/login" />);
  await settle();
  const text = container.querySelector("#problem-summary")!;
  const toggle = container.querySelector<HTMLButtonElement>('button[aria-controls="problem-summary"]')!;
  expect(text.classList.contains("line-clamp-5")).toBe(true);
  expect(toggle.textContent).toBe(en.problem.summary.more);
  expect(toggle.getAttribute("aria-expanded")).toBe("false");
  await click(toggle);
  expect(text.classList.contains("line-clamp-5")).toBe(false);
  expect(toggle.textContent).toBe(en.problem.summary.less);
  expect(toggle.getAttribute("aria-expanded")).toBe("true");
  unmount();
});

it("shows a short summary whole, with no button", async () => {
  vi.stubGlobal("fetch", fakeApi(withGraph({ "GET /api/catalog/site": () => json(200, catalogSite) })));
  const { container, unmount } = await render(<ProblemDetail problem={root} others={[]} dict={en} locale="en" loginHref="/login" />);
  await settle();
  expect(container.querySelector("#problem-summary")?.classList.contains("line-clamp-5")).toBe(false);
  expect(container.querySelector('button[aria-controls="problem-summary"]')).toBeNull();
  unmount();
});
