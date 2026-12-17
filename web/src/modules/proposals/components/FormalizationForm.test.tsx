// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import { act } from "react";
import { fakeApi, json, render, settle, type } from "@/shared/testing/render";
import { FormalizationForm } from "./FormalizationForm";

const copy = en.proposed.formalization;
const path = "/api/problems/proposed/p-1/formalizations";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function openUpload(container: HTMLElement, scope: string) {
  const upload = [...container.querySelectorAll("button")].find((button) => button.textContent === copy.tabs.upload);
  if (!upload) throw new Error("no upload tab");
  // Radix tabs activate on pointerdown, which a plain click() does not send.
  await act(async () => {
    upload.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    upload.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }));
    upload.click();
  });
  await settle();
  const file = new File(["goal = unknown('x', 'm')\n"], "goal.totum.py", { type: "text/x-python" });
  // jsdom's FormData ignores a file input's files and yields an empty File,
  // so hand the component the chosen file through get("program") instead.
  const RealFormData = globalThis.FormData;
  class TestFormData extends RealFormData {
    override get(name: string) {
      return name === "program" ? file : super.get(name);
    }
  }
  vi.stubGlobal("FormData", TestFormData);
  await type(container.querySelector("[name=scope]"), scope);
  // jsdom blocks a submit-button click on its own constraint validation
  // (the file input has no value), so send the submit event the browser
  // would send once the form is valid.
  const form = container.querySelector("form");
  if (!form) throw new Error("no form");
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await settle();
}

describe("FormalizationForm", () => {
  it("shows the scope count and rejects an over-long scope before sending", async () => {
    const fetch = fakeApi({ [`GET ${path}`]: () => json(200, { formalizations: [] }) });
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(<FormalizationForm id="p-1" copy={copy} loginHref="/login" />);
    await settle();
    await openUpload(container, "x".repeat(2091));
    expect(container.textContent).toContain("2091 / 2,000 characters");
    expect(container.textContent).toContain(copy.scopeError);
    expect(fetch.mock.calls.every(([, init]) => (init?.method ?? "GET") === "GET")).toBe(true);
  });

  it("clears the scope error once the scope is edited back within the limit", async () => {
    const fetch = fakeApi({ [`GET ${path}`]: () => json(200, { formalizations: [] }) });
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(<FormalizationForm id="p-1" copy={copy} loginHref="/login" />);
    await settle();
    await openUpload(container, "x".repeat(2091));
    expect(container.textContent).toContain(copy.scopeError);
    await type(container.querySelector("[name=scope]"), "x".repeat(100));
    expect(container.textContent).toContain("100 / 2,000 characters");
    expect(container.textContent).not.toContain(copy.scopeError);
  });

  it("counts Unicode code points in the trimmed scope, like the server", async () => {
    const fetch = fakeApi({
      [`GET ${path}`]: () => json(200, { formalizations: [] }),
      [`POST ${path}`]: () => json(201, {}),
    });
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(<FormalizationForm id="p-1" copy={copy} loginHref="/login" />);
    await settle();
    // 1,901 code points but 2,002 UTF-16 units, padded with spaces the
    // server strips before counting.
    const scope = "x".repeat(1800) + "\u{1F600}".repeat(101);
    await openUpload(container, `  ${scope}  `);
    expect(container.textContent).not.toContain(copy.scopeError);
    const post = fetch.mock.calls.find(([, init]) => init?.method === "POST");
    expect(post).toBeDefined();
    expect(JSON.parse(String(post?.[1]?.body)).scope).toBe(scope);
  });

  it("rejects a whitespace-only scope the server would strip to nothing", async () => {
    const fetch = fakeApi({ [`GET ${path}`]: () => json(200, { formalizations: [] }) });
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(<FormalizationForm id="p-1" copy={copy} loginHref="/login" />);
    await settle();
    await openUpload(container, " ".repeat(20));
    expect(container.textContent).toContain("0 / 2,000 characters");
    expect(container.textContent).toContain(copy.scopeError);
    expect(fetch.mock.calls.every(([, init]) => (init?.method ?? "GET") === "GET")).toBe(true);
  });

  it("surfaces the server's reason instead of blaming the file", async () => {
    const fetch = fakeApi({
      [`GET ${path}`]: () => json(200, { formalizations: [] }),
      [`POST ${path}`]: () => json(400, { error: "invalid", message: "The scope names no library." }),
    });
    vi.stubGlobal("fetch", fetch);
    const { container } = await render(<FormalizationForm id="p-1" copy={copy} loginHref="/login" />);
    await settle();
    await openUpload(container, "The goal covers the whole claim, with units on every unknown.");
    expect(container.textContent).toContain(copy.error);
    expect(container.textContent).toContain("The scope names no library.");
    expect(container.textContent).not.toContain("Check the file");
  });
});
