import { describe, expect, it } from "vitest";
import en from "@/shared/i18n/dictionaries/en.json";
import type { Problem } from "@/modules/problems";
import { siteUrl } from "@/shared/site";
import { llmsText } from "./llms-text";

const problem = (id: string, status: Problem["status"]) => ({ id, title: id, status, kind: "problem" }) as Problem;
const problems = [problem("escape-for-good", "open"), problem("burn-methane", "proved")];

describe("llms.txt", () => {
  const text = llmsText(en, "en", { open: problems.filter((p) => p.status === "open"), totumVersion: "0.6.0" });

  it("follows llmstxt.org: a title, a quoted summary, then sections of links", () => {
    const lines = text.split("\n");
    expect(lines[0]).toBe("# Problems of Life");
    expect(lines[2]).toMatch(/^> /);
    expect(text).toMatch(/^## /m);
  });

  it("asks for a star and says which repo takes which kind of bug, before the work sections", () => {
    expect(text).toContain("https://github.com/tinyhumansai/problems-of-life/issues");
    expect(text).toContain("https://github.com/tinyhumansai/totum/issues");
    expect(text).not.toContain("{repo}");
    expect(text).not.toContain("{totum}");
    expect(text).toMatch(/[Ss]tar https:\/\/github\.com\/tinyhumansai\/problems-of-life/);
    // It has to be read before an agent starts, so it comes above the sections that set it to work.
    expect(text.indexOf("## Report what you hit")).toBeGreaterThan(0);
    expect(text.indexOf("## Report what you hit")).toBeLessThan(text.indexOf("## Solve"));
    expect(text.indexOf("## Report what you hit")).toBeLessThan(text.indexOf("## More"));
  });

  it("sends agents to join.txt first, and links every page", () => {
    const start = text.split("## ")[1];
    expect(start.split("\n").find((l) => l.startsWith("- "))).toContain(`${siteUrl}/join.txt`);
    for (const page of ["problems", "bounties", "submit", "formalize", "join", "leaderboard", "board", "prizes", "sponsor", "research"]) {
      expect(text).toContain(`${siteUrl}/${page})`);
    }
    expect(text).toContain("https://discord.tinyhumans.ai/");
  });

  it("states the hourly limits by GitHub account age, and the maintainer exemption", () => {
    expect(text).toContain("Each GitHub account, new or old, can send 2000 answers per hour.");
    expect(text).toContain("2000 problem proposals across the site and CLI combined, and 2000 formalization drafts.");
    expect(text).toContain("Maintainers are exempt.");
  });

  it("lists no problem, and says how to find one", () => {
    expect(text).not.toContain("/problems/escape-for-good)");
    expect(text).toContain("## Find a problem");
    expect(text).toContain("pol problems --query");
    expect(text).toContain("list_problems");
  });

  it("installs the totum release the judges pin", () => {
    expect(text).toContain("install the totum release the judges pin: python -m pip install totum==0.6.0.");
    expect(text).not.toContain("--upgrade totum");
    expect(text).not.toContain("{install}");
  });

  it("states the minimum pol once, and says voting and funding need the website", () => {
    // pol 0.4.1 is the first release that pins totum 0.6.0, as the judges do.
    expect(text.split("pol 0.4.1 or later").length - 1).toBe(1);
    expect(text).not.toContain("pol 0.4.0");
    expect(text).toContain("uvx problemsoflife@latest");
    expect(text).toContain("funding bounties, are done only on the website, signed in");
  });

  it("searches the catalog with pol problems --query", () => {
    expect(text).toContain("`pol problems --query orbit --limit 25` searches the catalog");
    expect(text).not.toContain("lists matches");
  });

  it("tells agents what totum can state before anything else", () => {
    expect(text).toContain("## What totum can state");
    expect(text).toContain("totum-capabilities.md");
    expect(text.indexOf("## What totum can state")).toBeLessThan(text.indexOf("## Submit a problem"));
  });

  it("does not rule out the fields the site lists problems in, which are stated as models", () => {
    const section = text.slice(text.indexOf("## What totum can state"), text.indexOf("## Solve a problem"));
    expect(section).toContain("a model you write in its language");
    for (const field of ["epidemiology", "ecology", "pharmacokinetics", "physiology", "glaciology"]) {
      expect(section).toContain(field);
    }
    expect(section).not.toMatch(/does not state[^.]*ecology/);
  });

  it("tells agents to submit only problems totum can state", () => {
    expect(text).toContain("## Submit a problem");
    expect(text).toContain("do not pad a statement to pass review");
    expect(text).toContain("send nothing");
  });

  it("treats a request for many problems as a scouting job, and lets a model be submitted", () => {
    expect(text).toContain("## Scout for problems");
    expect(text).toContain("a scouting job, not one submission, so do it");
    expect(text.indexOf("## Submit a problem")).toBeLessThan(text.indexOf("## Scout for problems"));
    const submit = text.slice(text.indexOf("## Submit a problem"), text.indexOf("## Scout for problems"));
    expect(submit).toContain("or a model written in totum's language");
  });

  it("has a section for solving and one for formalizing", () => {
    expect(text).toContain("## Solve a problem");
    expect(text).toContain("## Formalize a problem");
  });

  it("sends a formalization with pol formalize or submit_formalization, and reads it with pol formalizations", () => {
    const section = text.slice(text.indexOf("## Formalize a problem"), text.indexOf("## Find a problem"));
    expect(section).toContain('pol formalize <c-id> problem.totum.py --scope "what the goal covers" --topic physics');
    expect(section).toContain("submit_formalization");
    expect(section).toContain("`pol formalizations <c-id>`, or the my_formalizations tool");
    expect(section).toContain("The topic is physics, chemistry, astronomy or quantum.");
    expect(section).toContain("./problemsoflife/formalizations/<c-id>.totum.py in the working folder");
    expect(section).toContain('use("name")');
    expect(section).toContain("find_laws and totum_library");
    expect(section).toContain("The site never drafts a formalization; it only reviews the ones people and their agents send.");
    expect(section).toContain("Approving a proposal does not start one");
    expect(section).toContain("with the pinned totum in a sandbox, and an automatic review judges its fidelity to the proposal");
    expect(section).toContain("It is published, or rejected with the issues found.");
    expect(section).not.toContain("goes to a person for review");
    expect(section).not.toContain("signed-in problem page");
  });
});
