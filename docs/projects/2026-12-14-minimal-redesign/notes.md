# Minimal redesign

Branch `minimal-redesign`. Front end only: no API, database or workflow changes.

## 2026-12-14

What changed:

- One reading column (`max-w-3xl`) on every page. Headings are smaller and semibold. Two-column
  layouts on the join, leaderboard and problem pages are now one column.
- Header: the name, a language picker (always shown now, even with one language), colour swatches
  for the four designs, and links to Problems, Connect your agent, Leaderboard, Prizes and Research.
  The swatch colours are tokens (`--swatch-*` in `tokens.css`).
- Home page: two ways to start, in this order: answer an open problem, or use totum on your own
  claims. Then a sentence to paste into an agent, pointing at llms.txt. Then an index of the site,
  Discord and GitHub.
- New pages: `/prizes` (nothing is promised; credit on the leaderboard is what an answer earns
  today) and `/research` (how an answer is checked and what a pass proves, moved from the old home
  page, plus further reading).
- `/llms.txt` (llmstxt.org), written into `dist/` by `web/vite/site-files.ts` from `web/src/modules/join/lib/llms-text.ts`, with a test.
- Discord link: `https://discord.tinyhumans.ai/`, which redirects to the community invite.
- `next.config.ts` allows `**.ts.net` as a dev origin, so `next dev` works behind `tailscale serve`.

Removed: the old hero and dip rack, the litmus-strip "how it works" row, the credit section and the
"check it yourself" section. Their copy now lives on Research and Prizes, or in the home page's
second step.

Open questions for a person:

- Prizes copy says there are none yet. If amounts are decided, they need an approved claim first.
- The language picker lists only English until a second dictionary lands.

## 2026-12-14, second pass

Asked for on review, in this order:

- Two themes only, dark by default. Light is one click on the sun (a moon in light mode). The
  high-contrast theme and "match my device" are gone; an old saved value falls back to dark.
- One sans-serif family, Archivo (variable weight and width). Headings are bold and condensed
  (`--type-display-stretch`), text regular. Code uses it too.
- Full width up to a 1080px column (`max-w-site`), with grids that stack on a phone. Problem lists
  are cards in a container-query grid (one, two or three across).
- Strong colour comes in from the sides: fixed radial glows (`--glow-*`), purple and red on the
  left, blue on the right.
- Header: Problems, Leaderboard, Prizes; then search, the language picker (a translate symbol with a
  dropdown), GitHub, Discord, totum on PyPI (Python icon), and the theme button. Connect your agent and
  Research are linked from the home page and the footer.
- Search, built like the totum site's: Ctrl K or / opens a window, words must all match, arrow keys
  and Enter. The index is `/<lang>/search.json`, built at build time (`modules/search`).
- Every link that leaves the site opens in a new tab (`newTab` in `shared/site.ts`).
- Brand marks are Simple Icons paths (CC0), in `design-system/components/BrandIcons.tsx`.
- Code is JetBrains Mono, ligatures off, wrapped with hanging indents. Python is coloured by
  `CodeBlock python`, a port of the totum site's Lezer highlighter; the names totum gives a program come
  from `design-system/lib/totum-vocabulary.json`, read from the pinned commit 3ae335d. Regenerate it
  when `verifier/totum.txt` moves.
- The home page shows burn.totum.py, the first program in the totum README at 3ae335d.

## 2026-12-14, later: sign in, and the move to Vite

- Sign in with GitHub: `/en/login` and `/en/dashboard`, the `account` and `dashboard` modules, and
  an account menu at the end of the header. The browser reads who is signed in from
  `GET /api/auth/session`; signing in and out are `/api/auth/github` and `POST /api/auth/logout`.
  These endpoints are in the Go backend (`tinyhumansai/pol-golang-backend`), not here.
- The dashboard shows the same problems as the public pages (counts by status, open problems,
  problems being stated by topic, worth solving), plus the person's own answers: their leaderboard
  row when answers come by pol, a link to their pull requests while they come as pull requests.
- Search in the header is an icon. The search window's input has no outline of its own; the line
  under it turns purple instead. The global focus outline moved into the base layer so a component
  can turn it off.
- Merged main, which replaced Next.js with a Vite single-page app in `web/`. The redesign came across
  as it was. Changes: fonts come from `@fontsource-variable/archivo` (with the width axis) and
  `@fontsource-variable/jetbrains-mono`; `llms.txt` is written by `web/vite/site-files.ts`; the
  search index is built in the browser on first use, in its own chunk; Python is coloured in the
  browser.

## 2026-12-14: share tags and pictures for every page

- Links shared on Slack, X, Discord or iMessage showed the same picture and the home page's title for
  every page, because the tags lived only in the one `index.html` and the app changed them in the
  browser, which link previews never run. The build now writes each page as its own HTML file
  (`dist/en/join/index.html`), with its title, description, canonical link and Open Graph and Twitter
  tags (`web/src/shared/seo/head-tags.ts`), and draws a 1200×630 JPEG for it in `dist/cards/`
  (`web/vite/share-card.ts`). That is 186 pages for English: 9 site pages, the listed problems and
  every problem being stated. The pictures take about 3 s of the build and 13 MB.
- Same approach as the totum site (`site/scripts/prerender.mjs` and `card.mjs` there), without the
  rendered body: only the head is prerendered.
- The picture uses the dark theme's colours and glows read from `tokens.css`, the logo from
  `public/icon.svg`, Archivo Narrow for the heading and Archivo for the text. A problem's card has its
  topic and a status strip with its text badge. A description that only repeats the heading is left off.
- `public/share.png` and `meta.shareAlt` are gone. `usePageMeta` sets the same tags after a
  client-side move. pol-golang-backend serves `dist/<path>/index.html` when the build wrote one.

## 2026-12-14: the website deploys on its own

- `.github/workflows/deploy-site.yml` builds `web/dist` on a push to main that changes what the build
  reads, and sends it over SSH with its own deploy key (forced command `deploy/deploy-site.sh`). It
  lands in a new folder under `/var/www/problemsoflife.xyz/releases/`, and `current` is switched to it
  in one rename. nginx serves `current` (`deploy/nginx-site.conf`); `/api/` still goes to the Go server.
- The API repo no longer has to be bumped to ship a change to the site. Its image still builds the site,
  but nginx no longer sends site traffic to it.
- One behaviour changes: an address outside every locale (`/zzz`) now answers 200 with the app's
  not-found page, where the Go server answered 404.
- Later the same day: the deploy runs only for changes under `web/` (and the workflow itself). A change
  to `problems/` or `data/clean/` alone waits for the next site change or a manual run.
