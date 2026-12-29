# The live board: notes

## 2026-12-28

- Built the site side of `/board` (`web/src/modules/board/`, `web/src/routes/BoardPage.tsx`):
  - Columns in the server's order. A column key the site does not know is skipped.
  - Each column head has a name, a count (with a plus when it is a floor) and its change since the last
    update as text (+1, −1).
  - Cards are newest first. A card that arrived since the last answer settles in with a blue ring that
    fades over 4 s. Under reduced motion the ring stays still beside a "New" badge.
  - Live line, Pause and Resume, search by title, id, handle, parent or topic (`/` focuses it), and Live
    and Overview views.
  - An open problem's card links to its page with "Prove".
  - Polls every 10 s while in view. The answer is kept 10 s, so Pause and Resume reuse it.
- The schema (`web/graphql/schema/board.graphqls`, the `board` root field) is written by hand from the
  contract in `plan.md`. Recopy it from pol-golang-backend once the API PR lands, then `npm run codegen`.
- "Board" is in the header, the footer, the site search and llms.txt (`shared/site.ts`). The static page
  and share card come from `vite/site-files.ts`.
- Checked in a browser against a stand-in API that served the contract's shape: desktop, phone, after a
  poll, Overview and the verdict columns.
- Waits on:
  - The API PR (`GET /api/board`, GraphQL `board`). The site must not deploy before the API serves it,
    because a persisted query naming an unknown field fails.
  - Then one look at the real data.

## 2026-12-28: end to end

Ran the API from pol-golang-backend#100 (dev Mongo, `cmd/devseed-board -every 15s`, persisted queries only
with this branch's build manifest) and this site on Vite, in headless Chromium: 10 of 10 GraphQL requests
200, no console errors, the board changed after a poll, Pause froze it. Found: the API reads the manifest
from the site build inside its submodule, so #100 points its submodule at this branch (4fcbef4) and must be
re-pointed at main and deployed before this site deploys. Rejected proposals are private, so the API never
sends that column.

## 2026-12-29: cards move, on live data

- Cards travel between columns (600 ms), slide to make room (350 ms) and fade when they leave (300 ms)
  (d928300). In the browser a travelling card was always skipped: the card that moves is usually the
  oldest, at the bottom of a long column below the window. Fixed in 1a33d23: it travels when either end
  is in sight, flying in from the window's edge; regression test beside the motion tests.
- Ran the board on real data: pol-golang-backend#100's `cmd/devmirror-board` copies production's public
  reads into a local `_dev` database every 15 s. Column counts matched production exactly (proposed 62,
  stating 1,405, open 141, checking 0, proved 386) and followed it overnight (stating 1,405 to 1,283 as 112
  proposals left the queue).
- Production was quiet during a 30-minute live recording (last real event 2026-12-28 03:03 UTC, nothing
  with the checker), so no card moved there. Movement was recorded on seed data instead: 5 journeys, 261
  slides and 10 fades in 90 s, no errors.
- Open: `lastChangeAt` and `changesLastHour` count cards entering a column, not leaving one, so a night
  where proposals only left the queue reads as "last change 25 hours ago".
