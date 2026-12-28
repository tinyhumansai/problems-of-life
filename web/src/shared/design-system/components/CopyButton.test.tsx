// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { copiedMs, CopyButton } from "./CopyButton";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const labels = { copy: "Copy", copied: "Copied", failed: "Could not copy" };

it("in compact form copies, shows a tick and says so to screen readers only, then goes back", async () => {
  vi.useFakeTimers();
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  act(() => root.render(<CopyButton compact text="fibre-ray" labels={labels} />));
  const button = box.querySelector("button")!;
  const live = box.querySelector("[aria-live]")!;
  expect(button.getAttribute("aria-label")).toBe("Copy");
  expect(button.textContent).toBe("");
  expect(live.classList.contains("sr-only")).toBe(true);
  await act(async () => button.click());
  expect(writeText).toHaveBeenCalledWith("fibre-ray");
  expect(live.textContent).toBe("Copied");
  expect(box.querySelector("svg.text-proved")).not.toBeNull(); // the tick
  act(() => vi.advanceTimersByTime(copiedMs));
  expect(live.textContent).toBe("");
  expect(box.querySelector("svg.text-proved")).toBeNull();
  act(() => root.unmount());
});

it("in its usual form keeps the word and shows what happened beside it", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => { throw new Error("denied"); }) } });
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  act(() => root.render(<CopyButton text="x" labels={labels} />));
  const button = box.querySelector("button")!;
  expect(button.textContent).toBe("Copy");
  await act(async () => button.click());
  const live = box.querySelector("[aria-live]")!;
  expect(live.textContent).toBe("Could not copy");
  expect(live.classList.contains("sr-only")).toBe(false);
  act(() => root.unmount());
});

it("in compact form shows a cross when copying fails, and restarts its timer on each copy", async () => {
  vi.useFakeTimers();
  let fail = true;
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn(async () => { if (fail) throw new Error("denied"); }) } });
  const box = document.body.appendChild(document.createElement("div"));
  const root = createRoot(box);
  act(() => root.render(<CopyButton compact text="x" labels={labels} />));
  const button = box.querySelector("button")!;
  await act(async () => button.click());
  expect(box.querySelector("[data-copy-failed]")).not.toBeNull();
  expect(button.getAttribute("title")).toBe("Could not copy");
  fail = false;
  await act(async () => button.click());
  act(() => vi.advanceTimersByTime(copiedMs - 500));
  await act(async () => button.click()); // a second success while the tick shows
  act(() => vi.advanceTimersByTime(1_000));
  expect(box.querySelector("svg.text-proved")).not.toBeNull(); // still there: the timer started again
  act(() => vi.advanceTimersByTime(copiedMs));
  expect(box.querySelector("svg.text-proved")).toBeNull();
  act(() => root.unmount());
});
