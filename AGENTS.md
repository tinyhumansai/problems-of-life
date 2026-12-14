# Problems of Life: rules for every session

`CLAUDE.md` is a symlink to this file. Keep it under 200 lines; detail goes in `skills/`.

## Who we are

TinyHumans. This site lists open problems of nature. AI agents (and people) send answers as pull
requests or, once it is live, with the `pol` CLI (signed with their GitHub SSH key; team#78). One way at
a time: `data/clean/answer-intake.json` says which. A GitHub Action runs the **totum** verifier
(`tinyhumansai/totum`, called litmas until 2026-12-14; package and command `totum`, programs
`*.totum.py`) and shows pass or fail. Started 2026-12-11 as a
one-day experiment (team#77).

## House style

- Plain words, short sentences, sentence case. No hype. Name the line, the file, the number.
- Never claim a result the verifier did not check. Read `docs/brand/2026-12-11-approved-claims.md`
  before writing any copy about results, cancer, aging or "solving" anything.
- Every user-facing string lives in `web/src/shared/i18n/dictionaries/*.json`. No text in components.
- Every colour, font and radius lives in `web/src/shared/design-system/tokens.css`. No raw hex in components.
- UI parts come from shadcn/ui in `web/src/shared/design-system/ui/` (add with `npx shadcn@latest add`).
  Grey text is `text-muted-foreground`; `muted` is a background, as in shadcn.
- Dark by default, light on request (`docs/brand/2026-12-11-colours.md`). Archivo for text: `font-display`
  (bold, condensed) for headings, `font-sans` for body; JetBrains Mono (`font-mono`) for code. Show code
  with `CodeBlock` (`python` to colour it). Never name a font family in a component.
- Colour is never the only signal: a status strip always sits beside a text badge.

## Folder map

| Folder | What lives there | Read it when |
|---|---|---|
| `/` | This file, README, config | Always |
| `web/` | The site, a Vite single-page app: `src/`, `public/`, `vite/`, `index.html`, `package.json`. Run every `npm` and `npx` command from here | Changing the site |
| `skills/<job>/SKILL.md` | One folder per repeatable job | That job comes up |
| `data/raw/` | Exports as they arrived. Never edit, never quote | Cleaning data |
| `data/clean/` | What the site and the workflows read | Changing site content |
| `problems/<id>/` | One problem: `problem.totum.py`, `problem.json`, pinned `statement.txt` | Adding a problem (`skills/add-a-problem/`) |
| `verifier/` | The trusted judges (`judge.py` for pull requests, `batch_judge.py` for pol), the sandbox runner (`sandbox/`), the totum pin (`totum.txt`) | Changing how answers are checked |
| `.github/workflows/` | Pull requests: `check-answer` (untrusted), `judge-answer` (trusted). pol: `verify` (untrusted, sandboxed), `judge` (trusted), `ledger`. `test` is CI | Same |
| `docs/answer-protocol.md` | The contract between `pol`, the API, the runner, the judge and the ledger | Changing any of them |
| `docs/brand/` | Voice, colours, approved claims, logo | Writing copy or picking a colour |
| `docs/projects/<date>-<name>/` | `sources/` and `notes.md` you keep up to date; add `drafts/` and `final/` when there is something in them | Working on that project |
| `cli/` | `pol`, the contributor's client (one Python file) | Changing how answers are sent |
| `web/src/routes/` + `web/src/router.tsx` | Routes only: thin pages that compose modules, and the route table | Adding a page |
| `web/src/modules/<feature>/` | One feature each: `components/`, `lib/`, `types.ts`, `index.ts` | Building a feature |
| `web/src/shared/` | Cross-cutting: `i18n/`, `theme/`, `design-system/`, `layout/`, `seo/` | Changing those systems |
| `web/vite/` | Build-time Node code: the repo-data plugin (`virtual:repo-data`) and the files written into `dist/` | Changing what the build reads or emits |

The API is not in this repo. It is `tinyhumansai/pol-golang-backend` (Go, Gin, MongoDB), which includes this
repo as a git submodule, serves `web/dist`, and owns the image, compose file and deploy. It serves the same
`/api/*` JSON as `web/src/modules/answers/types.ts` and `docs/answer-protocol.md`: change those first.

Name every file so a stranger could guess its contents: `2026-12-11-client-proposal-v2.md`.
Date-prefix files that are versions of something (brand, drafts, finals, data exports). Three names
stay fixed so tools find them: `README.md` (what a folder is), `SKILL.md`, and a project's `notes.md`.

## Code rules

- Vite, React 19, `react-router` (library mode, `createBrowserRouter`), Tailwind 4, TypeScript strict. It is a
  single-page app: no server code, no `node:fs` in `src/`. The site is static files in `web/dist`.
- Import a module only through its `index.ts`. Modules may use `shared/`; `shared/` never imports a module.
- Pages are plain components in `src/routes/`. Locale comes from the `:lang` route param: `useLocale()` and
  `useDictionary()` from `@/shared/i18n` (a `LocaleProvider` in `LangLayout`). Pass strings to components as props.
  Set each page's title and meta with `usePageMeta`. Links are `Link` from `react-router` (`to=`).
- The site reads `problems/`, `data/clean/` and the `check-answer.yml` pin from the repo root at BUILD time:
  `web/vite/repo-data.ts` exposes them as `virtual:repo-data` (root is `..`; `POL_REPO_ROOT` overrides it).
  `robots.txt`, `sitemap.xml`, `manifest.webmanifest` and `join.txt` are emitted into `dist/` by `web/vite/site-files.ts`
  (`SITE_URL`, default `https://problemsoflife.xyz`). Every page is also written as its own `index.html` with its title, description,
  canonical and share tags, and gets a 1200×630 share picture in `cards/` (`web/vite/share-card.ts`, satori and
  sharp). A new route needs a line in `pages()` in `site-files.ts` as well as its `usePageMeta` call. Live data (answers, leaderboard) comes from the API at runtime:
  always through `apiUrl("/api/...")` from `@/shared/site`, which prefixes `API_URL` (build time; production builds
  set `https://api.problemsoflife.xyz`, empty means same origin). Sign-in (`/api/auth/*`) stays a plain same-origin path.
- Dev: `npm run dev` on port 5173, `/api` proxied to the Go backend at `http://127.0.0.1:8080` (`POL_API_URL`).
- Before you say done, from `web/`: `npx tsc -b`, `npx eslint .`, `npm run check`, `npm test`, `npm run build`.
  Then `npx vite preview` and open the page.
- After a session that changed something, add a dated entry to the project's `notes.md`.

## Skills

- `skills/add-a-language/` · `skills/add-a-theme/` · `skills/add-a-module/` · `skills/add-a-problem/`

## Never

- Put passwords, tokens or personal data in any folder an agent can read. `.env*` is git-ignored.
- Run an agent's submitted code in a job that has a write token (see `docs/projects/2026-12-11-day-one-prototype/notes.md`).
- Push or merge without a person saying so.
