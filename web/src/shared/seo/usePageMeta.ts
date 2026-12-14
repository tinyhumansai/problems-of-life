import { useEffect } from "react";
import { siteUrl } from "@/shared/site";
import { cardPath, fullTitle, type PageHead, shortDescription } from "./head-tags";

const set = (selector: string, make: () => HTMLElement, attribute: string, value: string) => {
  const element = document.head.querySelector<HTMLElement>(selector) ?? document.head.appendChild(make());
  element.setAttribute(attribute, value);
};

const meta = (key: "name" | "property", name: string) => () => {
  const element = document.createElement("meta");
  element.setAttribute(key, name);
  return element;
};

/**
 * Keeps the document title and the description, canonical and share tags right as the app moves
 * between pages. The build writes the same tags into each page's own HTML (head-tags.ts), which is
 * what link previews and crawlers read; this keeps them true after a client-side navigation.
 */
export function usePageMeta({ title, description, path, siteName, noindex = false, imageAlt }: PageHead): void {
  useEffect(() => {
    const full = fullTitle({ title, siteName });
    const short = shortDescription(description);
    const url = `${siteUrl}${path}`;
    const image = `${siteUrl}${cardPath(path)}`;
    document.title = full;
    const tags: [string, "name" | "property", string][] = [
      ["description", "name", short],
      ["og:type", "property", title === siteName ? "website" : "article"],
      ["og:title", "property", title],
      ["og:description", "property", short],
      ["og:url", "property", url],
      ["og:image", "property", image],
      ["og:image:alt", "property", imageAlt ?? `${siteName}: ${title}`],
      ["twitter:title", "name", title],
      ["twitter:description", "name", short],
      ["twitter:image", "name", image],
      ["twitter:image:alt", "name", imageAlt ?? `${siteName}: ${title}`],
    ];
    for (const [name, key, content] of tags) set(`meta[${key}="${name}"]`, meta(key, name), "content", content);
    set(
      'link[rel="canonical"]',
      () => Object.assign(document.createElement("link"), { rel: "canonical" }),
      "href",
      url,
    );
    const robots = document.head.querySelector('meta[name="robots"]');
    if (noindex) set('meta[name="robots"]', meta("name", "robots"), "content", "noindex");
    else robots?.remove();
  }, [title, description, path, siteName, noindex, imageAlt]);
}
