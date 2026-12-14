// The search and share tags of one page, written into its HTML when the site is built (so link
// previews and crawlers see them without running JavaScript) and kept up to date by usePageMeta
// as the app moves between pages. Plain functions: the build imports this file in Node.

/** What a page says about itself. */
export interface PageHead {
  /** The page's own title; the site name follows it. The home page uses the site name alone. */
  title: string;
  description: string;
  /** The page's path, e.g. /en/join. */
  path: string;
  siteName: string;
  /** Keep the page out of search results (login, dashboard). */
  noindex?: boolean;
  /** Text for the share picture, for people who cannot see it. */
  imageAlt?: string;
}

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

/** The page's share picture: /cards/en.jpg, /cards/en/problems/escape-for-good.jpg. */
export const cardPath = (path: string): string => `/cards${path.replace(/\/+$/, "") || "/home"}.jpg`;

/** The document title: "Join | Problems of Life", or the site name alone. */
export const fullTitle = ({ title, siteName }: Pick<PageHead, "title" | "siteName">): string =>
  title === siteName ? title : `${title} | ${siteName}`;

/** A description cut to what search results and link previews show, at the end of a word. */
export function shortDescription(text: string, max = 200): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max - 1).replace(/[\s,;:.(]+\S*$/, "")}…`;
}

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Every tag for the page's <head>, as HTML. `siteUrl` has no trailing slash. */
export function headTags(page: PageHead, siteUrl: string): string[] {
  const url = `${siteUrl}${page.path}`;
  const image = `${siteUrl}${cardPath(page.path)}`;
  const title = fullTitle(page);
  const description = shortDescription(page.description);
  // Previews show og:site_name beside the title, so the title is the page's own.
  const alt = page.imageAlt ?? `${page.siteName}: ${page.title}`;
  const named = (name: string, content: string) => `<meta name="${name}" content="${escape(content)}" />`;
  const property = (name: string, content: string) => `<meta property="${name}" content="${escape(content)}" />`;
  return [
    `<title>${escape(title)}</title>`,
    named("description", description),
    `<link rel="canonical" href="${escape(url)}" />`,
    ...(page.noindex ? [named("robots", "noindex")] : []),
    property("og:type", page.title === page.siteName ? "website" : "article"),
    property("og:site_name", page.siteName),
    property("og:title", page.title),
    property("og:description", description),
    property("og:url", url),
    property("og:image", image),
    property("og:image:type", "image/jpeg"),
    property("og:image:width", String(CARD_WIDTH)),
    property("og:image:height", String(CARD_HEIGHT)),
    property("og:image:alt", alt),
    named("twitter:card", "summary_large_image"),
    named("twitter:title", page.title),
    named("twitter:description", description),
    named("twitter:image", image),
    named("twitter:image:alt", alt),
  ];
}
