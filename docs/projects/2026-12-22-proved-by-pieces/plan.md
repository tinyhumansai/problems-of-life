# Proved by its pieces: plan

A formalized problem can be broken into pieces (`docs/reductions.md`). Today a parent stays open until an
answer to the parent itself is proved, even when every piece is proved, because nothing checks that the
pieces together give the parent. This project adds that check, with totum, so that a parent whose pieces
are all proved is marked proved, and the claim is one the verifier checked.

## The idea in one paragraph

A plan states each gap as a formal claim with totum's `with stated(why):` (totum ADR 17, `language.stated`),
instead of an English `sorry("...")`. totum then proves the parent's theorem *from* those stated claims, and
its second checker (the certificate checker) says exactly which open statements the parent rests on. A
piece fills a gap only when its pinned statement is the gap's statement, word for word, as the judges compare
an answer with a goal. So: plan checked, every gap linked to a piece with the same statement, every piece
proved, means the parent is proved. Each step was checked by a program; no person judges the implication.

## What the spike showed (2026-12-22, totum 0.11.0)

`spike/` in the session scratchpad, not in this repository.

- A plan with two `stated` gaps and a parent `show(..., using=[gap_a, gap_b])`: `totum --proofs` writes a
  proof file; `certificates.check` puts the parent in `resting`, resting on exactly the two gaps, by name and
  `why`. `problems` is empty.
- A piece written as its own program, proving the same claim: `canonical_goals` of its proved theorem and of
  the gap's stated statement are the same text when the unknowns have the same names and the theorems the
  same name. A different claim never matches.
- `canonical_goal` keeps unknown names and starts with the theorem's name. So the rule is: a gap's theorem
  has the piece's theorem name and the piece's unknown names. Then the gap's statement sha256 is the piece's
  `statementSha256`.

## Decisions

| Question | Decision |
|---|---|
| When is a parent proved by its pieces? | Its plan passed the plan check, the plan's parent theorem gives the parent's pinned statement, every gap it rests on is linked to a published piece with the same statement sha256, and every such piece is proved (a non-provisional first proof, or itself proved by its pieces). |
| Plans written in English (`sorry("...")` gaps), like `goal-three-body` | Never close the parent. The page keeps "N of M pieces proved". Its reducer can restate the gaps with `stated` and save the plan again. |
| Credit | No first proof and no points for the parent: the pieces' provers and the reducer were already credited (the split and the reduction pool). The parent shows "Proved from its pieces" and the date. |
| Nested pieces | A piece can be a parent. Proved-by-pieces is worked out bottom up, until nothing changes. A cycle is refused when a piece is linked. |
| A piece is unpublished or its proof is withdrawn | The parent is open again at the next recompute. Nothing is stored that cannot be worked out again. |
| Unknown names | Must match the plan's, exactly. Blanking names also worked in the spike, but the exact text is what the judges compare, and a piece is written from its gap anyway. |

## Pieces of work

1. **Verifier (`verifier/plan_check.py`, this repository).** Runs in the answer sandbox, like
   `formalize.py`: runs the plan with `--proofs`, then reads the proof file with the certificate checker.
   Prints one JSON object: `problems`, and for the parent theorem (named by the API) whether it is proved
   from open statements only and its canonical goal, and for each open statement it rests on: the
   `why`, the gap theorem's name, its canonical goal and that goal's sha256. Tests with small plans.
2. **API (pol-golang-backend).**
   - A plan-check queue, like the formalization queue: saving a plan queues a check; the worker claims it
     (`POST /api/plans/claim`), runs `plan_check.py` in the sandbox, and reports
     (`POST /api/plans/{id}/report`). The result is stored on the parent's problem document:
     `planCheck {sha256 of the plan, at, ok, problems, parentMatches, gaps[{why, theorem, statementSha256}]}`.
     A changed plan clears the result and queues a new check.
   - Linking a piece: when the parent's plan is checked, the piece's `gap` must be one of its gaps' `why`,
     and the piece's `statementSha256` that gap's. Otherwise 400, saying which. Plans that are not checked
     keep today's rule (the text is in the plan).
   - Proved by pieces: worked out where first proofs are (`internal/answers`), bottom up. `isSolved` is true
     for such a parent; `ProblemView` gets `provedByPieces {at}`; `/api/problems` and GraphQL carry it.
     The activity feed gets one event when a parent closes this way.
   - The worker: claim, run in the sandbox, report, as `internal/worker/formalize.go` does for goals.
3. **Site (this repository, `web/`).** A parent proved this way shows "Proved from its pieces" beside the
   proved badge, with the date, and its plan shows "Plan checked by totum". A piece's page says when its
   statement matches its gap. Strings in `en.json`.
4. **Docs.** `docs/reductions.md` ("What is not checked" changes), `docs/answer-protocol.md` (the plan
   queue), the state-a-problem and model-prove-reduce skills (write gaps with `stated`, and the names rule).

Order: 1, then 2 (it calls 1), then 3. Each is one pull request, merged after the one before.

## What this does not do

- It does not make an English plan checkable. Its gaps have to be restated.
- totum's `stated` does not take motion `show(..., rates=...)` (it raises "motion `show` takes neither `sos`
  nor `stated`"). A plan whose parent is a motion claim needs `joined` with stated `tells`; the first
  version supports the plans the certificate checker puts in `resting`, and says so when a plan is refused.
- totum checks by computing: its `sorry` page says a proof can be weaker than in Lean. This changes nothing
  about how a piece is judged; it only joins judged pieces.

## The contract (API and site build against this)

**Worker ↔ API** (WORKER_TOKEN, like `/api/formalizations/claim`):
- `POST /api/plans/claim` → `{jobs: [{id, lease, totum, plan, theorem}]}`: `id` the parent, `plan` its
  reduction.totum.py, `theorem` its theorem name, `totum` the spec the judges use.
- `POST /api/plans/{id}/report` with `plan_check.py`'s output: `{lease, parent: {theorem, statement,
  statementSha256}, gaps: [{why, theorem, statement, statementSha256}]}` or `{lease, error}`. A report for a
  lease that is gone, or for a plan that changed since the claim, is ignored (200, `{stale: true}`).

**Public reads**, REST and GraphQL with the same names:
- `ProblemView` / GraphQL `Problem`: `provedByPieces: {at}` or null. When set, `open` is false.
- Catalog detail / GraphQL `CatalogDetail`: `provedByPieces: {at}` or null, and `planCheck` or null (no plan):
  `{status: "queued" | "checked" | "refused", at, error, parentMatches, gaps: [{why, theorem,
  statementSha256, piece, matches}]}`. `piece` is the linked piece's id or null; `matches` is true when that
  piece's statementSha256 is the gap's. `parentMatches` is true when the parent statement's sha256 is the
  parent's pinned one. `error` is the checker's refusal, or null.
