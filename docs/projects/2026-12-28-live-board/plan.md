# The live board

Asked 2026-12-28: a page where everything on the site moves through its stages live, like a kanban that
updates itself, so a visitor sees the work happening. Built in our own design system (dark, Archivo,
tokens.css); the idea of a live task board is common, the look is ours.

## What a card is and where it sits

One card per thing, in the column of the stage it is in now. Columns, left to right:

| Column `key` | What is in it | Source |
|---|---|---|
| `proposed` | Proposals waiting for screening or an admin | `/api/queue` proposal stages `awaiting_screening`, `awaiting_review` |
| `stating` | Proposals being stated in totum, and formalizations people sent | queue proposal stages `awaiting_formalization`, `formalizing`, `needs_work`, `awaiting_approval`; all formalization stages |
| `open` | Published problems with no proof yet, newest first | catalog, `open` true |
| `checking` | Answers with the checker | queue answer stages `awaiting_check`, `checking` |
| `proved` | Problems proved, newest proof first (first proofs and proved from pieces) | problem states / provedByPieces |
| `not_proved` | Answers the checker turned down, newest first | answers `not_proved` or `error`, only as public as the problem's answers list already is |
| `rejected` | Proposals turned down, newest first | proposals `rejected`, never a withheld one; only if a public route already shows rejected proposals, else this column is left out |

Rule: the board shows nothing a public route does not already show (the queue's rules: no withheld
proposals, no email, no account id, no answer files or logs).

## The contract (API and site build against this)

REST `GET /api/board?limit=30` (per column, at most 100; `public, max-age=10`) and GraphQL root field
`board(limit: Int): Board!`, same names:

```graphql
type Board {
  generatedAt: String!
  "Cards that entered a column in the last hour: the site says about N a minute."
  changesLastHour: Int!
  "When the newest card entered its column, or null."
  lastChangeAt: String
  columns: [BoardColumn!]!
}
type BoardColumn {
  "proposed, stating, open, checking, proved, not_proved or rejected, in that order."
  key: String!
  count: Int!
  "The count is a floor (the read was cut short)."
  countAtLeast: Boolean!
  "How many cards entered this column in the last 24 hours."
  enteredLastDay: Int!
  "Median and oldest age, in seconds, of what is in an in-flight column now (proposed, stating, checking); else null."
  medianAgeSeconds: Int
  oldestAgeSeconds: Int
  "The newest `limit` cards, newest first."
  items: [BoardCard!]!
}
type BoardCard {
  "The same thing keeps its key across columns: proposal:<id>, formalization:<id>, problem:<id>, answer:<id>."
  key: String!
  "proposal, formalization, problem or answer."
  kind: String!
  id: String!
  title: String!
  "The site path the card opens, or null."
  link: String
  "The stage inside the column, as GET /api/queue names it, or null."
  stage: String
  "When it entered this column (ISO, milliseconds)."
  at: String!
  "Who it is about: the proposer, the answer's sender, the first prover."
  actor: ActivityActor
  topic: String
  "The parent, when the card is a piece of a reduction."
  pieceOf: BoardRef
  "A parent's pieces, when it has any."
  pieces: BoardPieces
  bountyCents: Int
  firstProof: Boolean!
  provedByPieces: Boolean!
  byPipeline: Boolean!
}
type BoardRef { id: String! title: String! }
type BoardPieces { proved: Int! total: Int! }
```

`ActivityActor` is the existing `{handle, avatarUrl}`.

## The page (`/board`)

- Header: title, one line on what it is, "Live · about N changes a minute · last change 3 s ago" (ticks),
  Pause/Resume, search (title, id, handle), views Live and Overview.
- Live: the columns side by side, scrolling sideways; each column head has its name, count and the change
  since the last poll as text (+3). A card that arrived since the last poll is outlined for a few seconds; a
  card that left is gone. Polls every 10 s while the tab is visible and not paused. Reduced motion: no
  movement, the outline only.
- Card: kind chip, id (mono), title (3 lines), topic or "Piece of <parent>", pieces "2 of 5 pieces proved",
  bounty; footer: avatar + handle and time ago, or a status badge (Proved, Proved from its pieces, Not
  proved, Rejected) with time ago. An open problem's card has "Prove" linking to its page.
- Overview: one row per column: count, entered in the last 24 h, median and oldest age.
- Header nav gets "Board".

## Work

1. API (pol-golang-backend `feat/live-board`): `internal/board` service composing queue, catalog, answers
   and proposals reads; route, GraphQL, docs/api.md, tests, `make check`.
2. Site (`feat/live-board`): schema by hand per the contract, `board.graphql`, `modules/board`, route,
   nav, en.json, site-files page, tests, full gate.
3. End to end locally: API + site against dev Mongo with seeded data, screenshots.
