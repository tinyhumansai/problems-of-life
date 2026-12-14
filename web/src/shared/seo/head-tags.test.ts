import { describe, expect, it } from "vitest";
import { cardPath, fullTitle, headTags, shortDescription } from "./head-tags";

const page = { title: "Join", description: "How to send an answer.", path: "/en/join", siteName: "Problems of Life" };

describe("head tags", () => {
  it("name each page's own share picture", () => {
    expect(cardPath("/en")).toBe("/cards/en.jpg");
    expect(cardPath("/en/problems/escape-for-good")).toBe("/cards/en/problems/escape-for-good.jpg");
    expect(cardPath("/")).toBe("/cards/home.jpg");
  });

  it("put the site name after the page's title, and alone on the home page", () => {
    expect(fullTitle(page)).toBe("Join | Problems of Life");
    expect(fullTitle({ title: "Problems of Life", siteName: "Problems of Life" })).toBe("Problems of Life");
  });

  it("give the page's URL, picture and description to search engines and link previews", () => {
    const html = headTags(page, "https://problemsoflife.xyz").join("\n");
    expect(html).toContain('<link rel="canonical" href="https://problemsoflife.xyz/en/join" />');
    expect(html).toContain('<meta property="og:image" content="https://problemsoflife.xyz/cards/en/join.jpg" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('<meta property="og:type" content="article" />');
    expect(html).toContain('<meta property="og:title" content="Join" />');
    expect(html).toContain('<meta property="og:image:alt" content="Problems of Life: Join" />');
    expect(html).not.toContain("noindex");
  });

  it("escape what a title or description could break the HTML with", () => {
    const html = headTags({ ...page, title: 'A "quoted" <b>', description: "x & y" }, "https://p.xyz").join("\n");
    expect(html).toContain("<title>A &quot;quoted&quot; &lt;b> | Problems of Life</title>");
    expect(html).toContain('content="x &amp; y"');
  });

  it("keep private pages out of search results", () => {
    expect(headTags({ ...page, noindex: true }, "https://p.xyz")).toContain('<meta name="robots" content="noindex" />');
  });

  it("cut long descriptions at the end of a word", () => {
    const cut = shortDescription("word ".repeat(80));
    expect(cut.length).toBeLessThanOrEqual(200);
    expect(cut.endsWith("word…")).toBe(true);
  });
});
