/** Where the site lives. Set SITE_URL when building; links in shares, robots, the sitemap, join.txt and llms.txt use it. */
export const siteUrl: string = __SITE_URL__;

/**
 * The address of a public API route, such as `/api/leaderboard`. In production that is the API's own
 * host (API_URL at build time, api.problemsoflife.xyz). Development defaults to the site origin
 * so the Vite proxy can forward requests to the local API.
 */
export const apiUrl = (path: `/api/${string}`): string => __API_URL__ + path;

/** The site's own repository, where problems live and answers are sent. */
export const repoUrl = "https://github.com/tinyhumansai/problems-of-life";

/** The verifier. */
export const totumUrl = "https://github.com/tinyhumansai/totum";

/** totum's page on PyPI, where `pip install totum` comes from. */
export const pypiUrl = "https://pypi.org/project/totum/";

/** Props for a link that leaves the site: it opens in a new tab, without handing over this page. */
export const newTab = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The TinyHumans Discord. The address redirects to the community's current invite. */
export const discordUrl = "https://discord.tinyhumans.ai/";

/** The site's pages, in the order the header, the home page and llms.txt list them. */
export const sitePages = ["problems", "bounties", "submit", "formalize", "join", "leaderboard", "board", "prizes", "sponsor", "research"] as const;
export type SitePage = (typeof sitePages)[number];

/** The few the header links to. The rest are on the home page and in the footer. */
export const headerPages = ["submit", "formalize", "problems", "board", "leaderboard", "sponsor"] as const satisfies readonly SitePage[];
