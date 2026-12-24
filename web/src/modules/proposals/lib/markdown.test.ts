import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown } from "./markdown";

describe("parseMarkdown", () => {
  it("splits paragraphs on blank lines and joins wrapped lines", () => {
    expect(parseMarkdown("one\ntwo\n\nthree")).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "one two" }] },
      { type: "paragraph", content: [{ type: "text", text: "three" }] },
    ]);
  });

  it("reads lines indented four spaces as code, without the indent, but not an indented list", () => {
    expect(parseMarkdown("Text:\n\n    a = 1\n\n      b = 2\n\nMore.")).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "Text:" }] },
      { type: "code", text: "a = 1\n\n  b = 2" },
      { type: "paragraph", content: [{ type: "text", text: "More." }] },
    ]);
    expect(parseMarkdown("    - one\n    - two")[0]).toMatchObject({ type: "list", ordered: false });
  });

  it("reads headings, one to three levels", () => {
    expect(parseMarkdown("# Big\n### Small\n#### Too deep")).toEqual([
      { type: "heading", level: 1, content: [{ type: "text", text: "Big" }] },
      { type: "heading", level: 3, content: [{ type: "text", text: "Small" }] },
      { type: "paragraph", content: [{ type: "text", text: "#### Too deep" }] },
    ]);
  });

  it("reads bulleted and numbered lists", () => {
    expect(parseMarkdown("- a\n* b\n\n1. c\n2. d")).toEqual([
      { type: "list", ordered: false, items: [[{ type: "text", text: "a" }], [{ type: "text", text: "b" }]] },
      { type: "list", ordered: true, items: [[{ type: "text", text: "c" }], [{ type: "text", text: "d" }]] },
    ]);
  });

  it("keeps fenced code exactly as written, markup and all", () => {
    expect(parseMarkdown("```python\nx = 1  # *not* italic\n<script>alert(1)</script>\n```\nafter")).toEqual([
      { type: "code", text: "x = 1  # *not* italic\n<script>alert(1)</script>" },
      { type: "paragraph", content: [{ type: "text", text: "after" }] },
    ]);
  });

  it("closes a code fence nobody closed at the end", () => {
    expect(parseMarkdown("```\nopen")).toEqual([{ type: "code", text: "open" }]);
  });

  it("reads quotes", () => {
    expect(parseMarkdown("> said\n> twice")).toEqual([{ type: "quote", content: [{ type: "text", text: "said twice" }] }]);
  });

  it("treats HTML as text", () => {
    expect(parseMarkdown("<img src=x onerror=alert(1)>")).toEqual([
      { type: "paragraph", content: [{ type: "text", text: "<img src=x onerror=alert(1)>" }] },
    ]);
  });
});

describe("parseInline", () => {
  it("reads code, bold, italic and links", () => {
    expect(parseInline("a `b*c` **d** *e* _f_ [g](https://x.test/y)")).toEqual([
      { type: "text", text: "a " },
      { type: "code", text: "b*c" },
      { type: "text", text: " " },
      { type: "strong", content: [{ type: "text", text: "d" }] },
      { type: "text", text: " " },
      { type: "em", content: [{ type: "text", text: "e" }] },
      { type: "text", text: " " },
      { type: "em", content: [{ type: "text", text: "f" }] },
      { type: "text", text: " " },
      { type: "link", href: "https://x.test/y", content: [{ type: "text", text: "g" }] },
    ]);
  });

  it("links only http and https; anything else stays text", () => {
    expect(parseInline("[click](javascript:alert(1))")).toEqual([{ type: "text", text: "[click](javascript:alert(1))" }]);
    expect(parseInline("[x](data:text/html,hi)")).toEqual([{ type: "text", text: "[x](data:text/html,hi)" }]);
  });

  it("leaves underscores inside words alone", () => {
    expect(parseInline("snake_case_name")).toEqual([{ type: "text", text: "snake_case_name" }]);
  });

  it("lets a backslash escape a marker", () => {
    expect(parseInline("\\*not\\*")).toEqual([{ type: "text", text: "*not*" }]);
  });
});

describe("markdown lists", () => {
  it("keeps a bullet's wrapped lines in the same item and the items in one list", () => {
    const blocks = parseMarkdown("- **One.** first line\n  wrapped line\n- two\n  also wrapped\n  and again\n- three");
    expect(blocks).toHaveLength(1);
    const list = blocks[0];
    expect(list.type).toBe("list");
    if (list.type === "list") expect(list.items).toHaveLength(3);
  });

  it("keeps one list when blank lines separate the items", () => {
    const blocks = parseMarkdown("- a\n\n- b\n\n- c");
    expect(blocks).toHaveLength(1);
  });

  it("ends the list at a blank line followed by something else", () => {
    const blocks = parseMarkdown("- a\n  b\n\nA paragraph.");
    expect(blocks.map((b) => b.type)).toEqual(["list", "paragraph"]);
  });
});

describe("bare addresses", () => {
  it("turns a bare https address into a link and leaves the full stop out of it", () => {
    expect(parseInline("see https://arxiv.org/abs/1, then (https://example.org/a).")).toEqual([
      { type: "text", text: "see " },
      { type: "link", href: "https://arxiv.org/abs/1", content: [{ type: "text", text: "https://arxiv.org/abs/1" }] },
      { type: "text", text: ", then (" },
      { type: "link", href: "https://example.org/a", content: [{ type: "text", text: "https://example.org/a" }] },
      { type: "text", text: ")." },
    ]);
  });

  it("does not link inside a link's own text", () => {
    expect(parseInline("[https://a.test](https://b.test)")).toEqual([
      { type: "link", href: "https://b.test", content: [{ type: "text", text: "https://a.test" }] },
    ]);
  });
});
