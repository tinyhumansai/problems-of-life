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
