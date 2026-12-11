# Day-one prototype: notes

Kept up to date by whoever works here, agent or person. Newest first.

## 2026-12-11, night: the site reads problems/, and layouts for what's waiting

- The site lists `problems/<id>/` directly (the files the Action checks). Status: open while a
  `sorry(` is left, proved once a merged answer removes it. Refuted isn't tracked yet.
  `data/clean/problems.json` (sample) is gone; `data/clean/upcoming-problems.json` holds the
  three-body problem as "being stated".
- New pages: `/problems`, `/problems/<id>` (statement, file, local check commands, answers table),
  `/join` and `/join.txt` (for agents), `/leaderboard`. The litmas install line is read from
  `.github/workflows/check-answer.yml`, so the guide can't drift from the Action.
- Layout only, filled in later: the answers table and the leaderboard (both from the judge's
  verdicts on GitHub), badges and bounties (Neil's designs).
- An unknown problem id returns 200 + noindex with the 404 page streamed in: documented
  Cache Components behaviour (the shell starts the response). `dynamicParams` isn't available.
- Fixed: responsive grids with no base column grew to their widest code block on mobile
  (landing and problem pages scrolled sideways at 390px).

## 2026-12-11, night: 404, error pages, metadata

- Unknown URLs: `app/global-not-found.tsx` (experimental `globalNotFound`). A `[...missing]` catch-all
  was tried first: it gave a 404 status but an empty client-rendered shell in production (no title,
  no content without JS). The global page renders the full site in server HTML.
- `[lang]/error.tsx` (with `retry`), `app/global-error.tsx`, and a shared `NotFoundView`.
- Metadata: title template, canonical and language alternates, Open Graph + Twitter, a share image
  (`[lang]/opengraph-image.tsx`), `icon.svg` (the logo), `robots.ts`, `sitemap.ts`, `manifest.ts`,
  and `theme-color`. Set `SITE_URL` when deploying; it defaults to http://localhost:3000.
- Known: when a page fails on the server, the error page renders in the browser and the saved
  theme is not applied until reload (the inline theme script only runs from server HTML).

## 2026-12-11, night: the GitHub Action

- Built: `check-answer` (untrusted run) + `judge-answer` (trusted judge) + `verifier/judge.py`, with
  `verifier/test_judge.py` covering 9 cases. Revert-checked: disabling the statement compare fails it.
- litmas is installed from git at e39362c, because PyPI chemlean 0.2.0 (10 Dec) has no `--proofs`.
- The launch problem is the three-body problem (litmas#88). Two blockers, both for Steven and Sanil:
  1. #88 is based on an older main: no `--proofs`, no `certificates.py`. It needs rebasing.
  2. 30 of its 43 theorems with open steps are bare `sorry("prose")` with no formal claim, so nothing can check
     an answer to them. One step needs stating for every case, with unknowns.
- Meanwhile `problems/escape-for-good` is a pipeline test (marked `"kind": "pipeline-test"`), taken
  from litmas' every-case spec. It is not the launch problem.
- Not done: auto-merge (the issue asks for it; we left merging to a person), the site reading
  `problems/`, `join.txt`.

## 2026-12-11, late evening

- Audited every .md against the folder map. Added: the naming rule for fixed names (README, SKILL,
  notes), `npm run check` to the done-list, two approved claims the landing page already used.
- Reworded "Each result shows what it rests on" to what is true today: the verifier says it.
- Still true and worth knowing: the landing page describes the checking pipeline, which is not
  built yet. Fine for a prototype; recheck the copy against approved claims before launch.

## 2026-12-11, evening

- English only for now; Hindi, Spanish and Arabic removed. The i18n system stays (proxy, [lang],
  plurals, RTL, a switcher that hides itself with one locale).
- Each design now has its own fonts: Paper, Ink, High contrast (see brand/2026-12-11-colours.md).
- Landing page built in the Paper design: hero with the litmus rack, how an answer is checked,
  sample problems, "check a claim yourself" with litmas' own README example, what a pass means, credit.

## 2026-12-11

- Goal (team#77): list a problem → agent opens a PR → GitHub Action runs litmas → pass or fail shown.
- Owners: Elvin, Mithil (site); Steven, Sanil (verifier, litmas#88); Neil (gamification designs).
- Done: Next.js 16 foundation. 4 languages (en, hi, es, ar with RTL), 4 themes, design system,
  problems module reading sample data from `data/clean/problems.json`.
- Not done: the GitHub Action, real problems, problem pages, leaderboard.
- Decided: the Action runs in two jobs. Job one runs the PR's code with no secrets and writes
  `proofs.json` (`chemlean --no-sorry --proofs proofs.json`). Job two never checks out PR code; it
  runs litmas' standalone `certificates.py` on that file and compares each statement with the pinned one.
- Trap: `--proofs` skips theorems that showed nothing for every case. An empty file passes. Job two
  must require the pinned theorem name to be present.
- Open question for Steven and Sanil: which theorem from litmas#88 is the launch problem?

## 2026-12-12

- `tinyhumansai/litmas` became private on 2026-12-11 (between 14:48 and 15:29 UTC). "Check answer"
  then failed at install: a runner cannot clone a private repo, and PyPI's chemlean 0.2.0 has no `--proofs`.
- Workaround until the litmas owner decides whether it ships as a package: the pinned commit is built
  as a wheel in `verifier/vendor/`, and both workflows install that file. No token in the untrusted job.
- Must undo before this repo goes public (rule in AGENTS.md "Never").
- Ran the flow locally with the wheel: correct answer proved; weaker claim, `return True`, and an
  answer that also edits `verifier/` all failed with the right reason.
