// Draws the picture that goes with a link to a page when it is shared (og:image), at build time.
// The words are laid out by satori as outlines, so drawing them needs no installed font; sharp turns
// the SVG into a JPEG. Colours come from the dark theme in tokens.css, the site's default.

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type { ReactNode } from "react";
import satori from "satori";
import sharp from "sharp";
import { CARD_HEIGHT as HEIGHT, CARD_WIDTH as WIDTH } from "../src/shared/seo/head-tags.ts";

const webRoot = path.resolve(import.meta.dirname, "..");
const require = createRequire(import.meta.url);

/** One share picture. */
export interface Card {
  heading: string;
  about: string;
  /** Above the heading: "Problem · Physics", "Leaderboard". */
  section?: string;
  /** A status strip and its text badge (colour is never the only signal). */
  status?: { label: string; tone: "open" | "proved" | "refuted" | "stated" };
  /** The site's host, at the bottom right: problemsoflife.xyz. */
  host: string;
  siteName: string;
}

/** The custom properties of tokens.css's first block, :root, the dark theme. */
function darkTokens(): Record<string, string> {
  const css = readFileSync(path.join(webRoot, "src/shared/design-system/tokens.css"), "utf8");
  const root = /:root\s*{([^}]*)}/.exec(css)?.[1] ?? "";
  return Object.fromEntries([...root.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

/** "rgb(139 61 255 / 0.55)" as an SVG colour and opacity. */
function rgba(value: string): { color: string; opacity: number } {
  const m = /rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*\/\s*([\d.]+)\s*\)/.exec(value);
  if (!m) throw new Error(`share card: cannot read the glow colour ${value}`);
  return { color: `rgb(${m[1]},${m[2]},${m[3]})`, opacity: Number(m[4]) };
}

const font = (pkg: string, file: string, name: string, weight: 400 | 700) => ({
  name,
  weight,
  style: "normal" as const,
  data: readFileSync(require.resolve(`${pkg}/files/${file}`)),
});

let fonts: ReturnType<typeof font>[] | undefined;
const loadFonts = () =>
  (fonts ??= [
    // Archivo for text, its narrow cut for headings: the site's font-sans and condensed font-display.
    font("@fontsource/archivo", "archivo-latin-400-normal.woff", "Archivo", 400),
    font("@fontsource/archivo", "archivo-latin-700-normal.woff", "Archivo", 700),
    font("@fontsource/archivo-narrow", "archivo-narrow-latin-700-normal.woff", "Archivo Narrow", 700),
  ]);

// Satori takes React-shaped elements; plain objects keep this file free of JSX.
const element = (style: Record<string, unknown>, children?: unknown) =>
  ({ type: "div", key: null, props: { style, children } }) as unknown as ReactNode;
const box = (style: Record<string, unknown>, children?: unknown) => element({ display: "flex", ...style }, children);

/** The logo, public/icon.svg, drawn where the card leaves room for it: 56px tall, left of the name. */
function logo(): string {
  const icon = readFileSync(path.join(webRoot, "public/icon.svg"), "utf8");
  const inner = /<svg[^>]*>([\s\S]*)<\/svg>/.exec(icon)?.[1] ?? "";
  return `<g transform="translate(75 56) scale(0.875)">${inner}</g>`;
}

/** As many whole sentences as fit in about two lines; empty when the text only repeats the heading. */
export function cardAbout(heading: string, about: string, max = 150): string {
  const flat = about.replace(/\s+/g, " ").trim();
  if (flat === heading.trim()) return "";
  const sentences = flat.match(/[^.?!]+[.?!]+(\s|$)/g) ?? [flat];
  let kept = sentences[0].trim();
  for (const next of sentences.slice(1)) {
    if (`${kept} ${next.trim()}`.length > max) break;
    kept = `${kept} ${next.trim()}`;
  }
  return kept;
}

/** A JPEG of one card. */
export async function shareCard(card: Card): Promise<Buffer> {
  const t = darkTokens();
  const tone = card.status && { open: t.litmus, proved: t.proved, refuted: t.refuted, stated: t["muted-foreground"] }[card.status.tone];
  const size = card.heading.length < 30 ? 92 : card.heading.length < 60 ? 72 : 58;
  const about = cardAbout(card.heading, card.about);

  const words = await satori(
    box(
      {
        width: WIDTH,
        height: HEIGHT,
        boxSizing: "border-box",
        padding: "60px 84px 56px",
        flexDirection: "column",
        justifyContent: "space-between",
        color: t.ink,
        fontFamily: "Archivo",
      },
      [
        box({ alignItems: "center", gap: 20 }, [
          box({ width: 40, height: 56 }),
          box({ fontFamily: "Archivo Narrow", fontWeight: 700, fontSize: 36, letterSpacing: "-0.01em" }, card.siteName),
          card.section ? box({ fontSize: 28, color: t["muted-foreground"], marginLeft: 8 }, card.section) : null,
        ]),
        box({ flexDirection: "column", width: 960 }, [
          box({ fontFamily: "Archivo Narrow", fontWeight: 700, fontSize: size, lineHeight: 1.04, letterSpacing: "-0.02em" }, card.heading),
          element({ display: "block", marginTop: 24, fontSize: 30, lineHeight: 1.4, color: t["muted-foreground"], lineClamp: 2 }, about),
        ]),
        box({ alignItems: "center", justifyContent: "space-between" }, [
          card.status && tone
            ? box({ alignItems: "center", gap: 14 }, [
                box({ width: 10, height: 40, borderRadius: 3, background: tone }),
                box({ fontSize: 26, fontWeight: 700, color: tone, border: `2px solid ${tone}`, borderRadius: 999, padding: "4px 18px" }, card.status.label),
              ])
            : box({}),
          box({ fontSize: 26, color: t["muted-foreground"] }, card.host),
        ]),
      ],
    ),
    { width: WIDTH, height: HEIGHT, fonts: loadFonts() },
  );

  // The page's glows: purple top left, red bottom left, blue right, as body::before in globals.css.
  const glow = (id: string, token: string, cx: number, cy: number, rx: number, ry: number) => {
    const { color, opacity } = rgba(t[token]);
    return {
      def: `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(${cx} ${cy}) scale(${rx} ${ry}) translate(${-cx} ${-cy})"><stop offset="0" stop-color="${color}" stop-opacity="${opacity}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`,
      rect: `<rect width="${WIDTH}" height="${HEIGHT}" fill="url(#${id})"/>`,
    };
  };
  const glows = [
    glow("open", "glow-open", -90, 140, 520, 420),
    glow("refuted", "glow-refuted", -60, 640, 420, 320),
    glow("proved", "glow-proved", 1300, 360, 520, 460),
  ];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
    <defs>${glows.map((g) => g.def).join("")}</defs>
    <rect width="${WIDTH}" height="${HEIGHT}" fill="${t.paper}"/>
    ${glows.map((g) => g.rect).join("")}
    ${words}
    ${logo()}
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
}
