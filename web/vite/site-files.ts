import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServer, type Plugin } from "vite";
import { cardPath, headTags, type PageHead } from "../src/shared/seo/head-tags.ts";
import { type Card, shareCard } from "./share-card.ts";
import { repoData } from "./repo-data.ts";
import { siteUrlFromEnv } from "./repo-root.ts";

const webRoot = path.resolve(import.meta.dirname, "..");

/**
 * The files Next used to generate, written into dist/ when the site is built: robots.txt, sitemap.xml,
 * manifest.webmanifest, join.txt and llms.txt. They use the site's own modules (the dictionary, the problem list,
 * joinText), loaded in Node through a throwaway Vite server so there is one copy of that logic.
 * Also fills the <!--site-meta--> marker in index.html with the home page's meta tags, and writes every
 * page as its own index.html (dist/en/join/index.html) with that page's title, description, canonical
 * and share tags, and its share picture (dist/cards/en/join.jpg). Link previews and crawlers read the
 * HTML without running the app, so the tags have to be in the file; the server sends that file for the
 * page's address, and the app still routes it in the browser.
 */
export function siteFiles(): Plugin {
  const siteUrl = siteUrlFromEnv();

  async function load<T>(file: string): Promise<T> {
    const server = await createServer({
      root: webRoot,
      configFile: false,
      logLevel: "silent",
      appType: "custom",
      plugins: [repoData()],
      resolve: { alias: { "@": path.join(webRoot, "src") } },
      server: { middlewareMode: true, hmr: false, watch: null },
      optimizeDeps: { noDiscovery: true },
    });
    try {
      return (await server.ssrLoadModule(file)) as T;
    } finally {
      await server.close();
    }
  }

  const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

  type Page = { head: PageHead; card: Omit<Card, "host" | "siteName"> };

  /** Every page the site has, in every language, with what it says about itself. The home page first. */
  async function pages(): Promise<Page[]> {
    const { locales } = await load<typeof import("../src/shared/i18n/config")>("/src/shared/i18n/config.ts");
    const problems = await load<typeof import("../src/modules/problems/lib/get-problems")>(
      "/src/modules/problems/lib/get-problems.ts",
    );
    const list: Page[] = [];
    for (const locale of locales) {
      const { default: dict } = await load<{ default: typeof import("../src/shared/i18n/dictionaries/en.json") }>(
        `/src/shared/i18n/dictionaries/${locale}.json`,
      );
      const siteName = dict.meta.title;
      const page = (path: string, title: string, description: string, extra: Partial<PageHead> = {}, card: Partial<Page["card"]> = {}) =>
        list.push({
          head: { title, description, path: `/${locale}${path}`, siteName, ...extra },
          card: { heading: title, about: description, ...card },
        });
      // Keep these in step with each route's usePageMeta call.
      page("", siteName, dict.home.lede, { imageAlt: dict.home.title }, { heading: dict.home.title });
      page("/problems", dict.problems.title, dict.problems.lede);
      page("/join", dict.join.title, dict.join.lede);
      page("/leaderboard", dict.leaderboard.title, dict.leaderboard.lede);
      page("/prizes", dict.prizes.title, dict.prizes.lede);
      page("/research", dict.research.title, dict.research.lede);
      page("/design-system", dict.designSystem.title, dict.designSystem.lede);
      page("/login", dict.account.login.title, dict.account.login.lede, { noindex: true });
      page("/dashboard", dict.dashboard.title, dict.account.login.lede, { noindex: true });
      for (const problem of problems.getProblems()) {
        page(`/problems/${problem.id}`, problem.title, problem.proves, {}, {
          section: `${dict.search.places.problem} · ${dict.problems.topic[problem.topic]}`,
          status: { label: dict.status[problem.status], tone: problem.status },
        });
      }
      for (const stated of problems.getUpcomingProblems()) {
        page(`/problems/${stated.id}`, stated.title, stated.summary, {}, {
          section: `${dict.search.places.problem} · ${dict.problems.topic[stated.topic]}`,
          status: { label: dict.stated.badge, tone: "stated" },
        });
      }
    }
    return list;
  }

  return {
    name: "pol:site-files",

    async transformIndexHtml(html) {
      // The fallback for any address without its own file (a 404, a page added later): the home page's
      // tags, without a canonical link, since the address is not the home page.
      const [home] = await pages();
      const tags = [
        ...headTags(home.head, siteUrl).filter((tag) => !tag.startsWith('<link rel="canonical"')),
        `<meta name="application-name" content="${escape(home.head.siteName)}" />`,
        // Browser chrome colour: --paper in tokens.css for the dark theme, the default.
        `<meta name="theme-color" content="#15131b" />`,
        `<link rel="icon" href="/icon.svg" type="image/svg+xml" />`,
        `<link rel="manifest" href="/manifest.webmanifest" />`,
      ];
      return html.replace("<!--site-meta-->", tags.map((tag) => `    ${tag}`).join("\n").trimStart());
    },

    // `vite preview` answers every page with dist/index.html; send the page's own file when there is
    // one, as the Go server does, so the preview shows the tags that production sends.
    configurePreviewServer(server) {
      const outDir = path.resolve(server.config.root, server.config.build.outDir);
      server.middlewares.use((req, _res, next) => {
        const [pathname, query] = (req.url ?? "/").split("?");
        const page = path.join(outDir, path.normalize(decodeURIComponent(pathname)), "index.html");
        if (!path.extname(pathname) && page.startsWith(outDir) && existsSync(page)) {
          req.url = `${pathname.replace(/\/+$/, "")}/index.html${query ? `?${query}` : ""}`;
        }
        next();
      });
    },

    // After the bundle is on disk: one HTML file and one share picture per page.
    async writeBundle(options, bundle) {
      const index = bundle["index.html"];
      if (!options.dir || index?.type !== "asset") return;
      const template = String(index.source);
      const start = template.indexOf("<title>");
      const end = template.indexOf("<meta name=\"application-name\"");
      if (start < 0 || end < start) throw new Error("site-files: index.html lost its <title> or application-name tag");
      const host = new URL(siteUrl).host;
      const list = await pages();
      // A few at a time: each card is a satori layout and a JPEG encode.
      for (let i = 0; i < list.length; i += 8) {
        await Promise.all(
          list.slice(i, i + 8).map(async ({ head, card }) => {
            const tags = headTags(head, siteUrl).join("\n    ");
            const html = template.slice(0, start) + tags + "\n    " + template.slice(end);
            const file = path.join(options.dir!, head.path, "index.html");
            const picture = path.join(options.dir!, cardPath(head.path));
            await mkdir(path.dirname(file), { recursive: true });
            await mkdir(path.dirname(picture), { recursive: true });
            await writeFile(file, html);
            await writeFile(picture, await shareCard({ ...card, host, siteName: head.siteName }));
          }),
        );
      }
      this.info(`wrote ${list.length} pages with their own share tags and pictures`);
    },

    async generateBundle() {
      const emit = (fileName: string, source: string) => this.emitFile({ type: "asset", fileName, source });
      const { locales } = await load<typeof import("../src/shared/i18n/config")>("/src/shared/i18n/config.ts");
      const { default: en } = await load<{ default: typeof import("../src/shared/i18n/dictionaries/en.json") }>(
        "/src/shared/i18n/dictionaries/en.json",
      );
      const { getProblems } = await load<typeof import("../src/modules/problems/lib/get-problems")>(
        "/src/modules/problems/lib/get-problems.ts",
      );
      const { joinText } = await load<typeof import("../src/modules/join/lib/join-text")>(
        "/src/modules/join/lib/join-text.ts",
      );
      const { llmsText } = await load<typeof import("../src/modules/join/lib/llms-text")>(
        "/src/modules/join/lib/llms-text.ts",
      );

      emit("robots.txt", `User-Agent: *\nAllow: /\n\nSitemap: ${siteUrl}/sitemap.xml\n`);

      const pages = ["", "/problems", "/join", "/leaderboard", "/prizes", "/research", "/design-system", ...getProblems().map((p) => `/problems/${p.id}`)];
      const entries = pages.map((page) => {
        const links = locales
          .map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${siteUrl}/${l}${page}" />`)
          .join("\n");
        return `  <url>\n    <loc>${siteUrl}/${locales[0]}${page}</loc>\n${links}\n  </url>`;
      });
      emit(
        "sitemap.xml",
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join("\n")}\n</urlset>\n`,
      );

      emit(
        "manifest.webmanifest",
        JSON.stringify({
          name: en.meta.title,
          short_name: en.meta.title,
          description: en.meta.description,
          start_url: "/",
          display: "browser",
          // The dark theme, the default: --paper in src/shared/design-system/tokens.css.
          background_color: "#15131b",
          theme_color: "#7a4ea8",
          icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
        }),
      );

      // For agents: the join page as plain text, from the same steps and problems.
      emit("join.txt", joinText(en, locales[0]));
      // For agents: the site in llmstxt.org form, every open problem and the rules first.
      emit("llms.txt", llmsText(en, locales[0]));
    },
  };
}
