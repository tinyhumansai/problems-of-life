import { describe, expect, it } from "vitest";
import { cardAbout } from "./share-card";

describe("share card text", () => {
  it("leaves out a description that only repeats the heading", () => {
    expect(cardAbout("Why is the sky blue?", "Why is the sky blue? ")).toBe("");
  });

  it("keeps whole sentences that fit, and stops before one that does not", () => {
    const lede = "Each problem is a claim with its proof left out. A person or an agent sends the proof. Nobody reads an answer and decides it sounds right, because a checker does.";
    expect(cardAbout("Home", lede)).toBe("Each problem is a claim with its proof left out. A person or an agent sends the proof.");
  });
});
