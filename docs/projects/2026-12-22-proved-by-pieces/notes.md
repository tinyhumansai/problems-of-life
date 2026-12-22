# Proved by pieces: notes

## 2026-12-22

Done on `feat/proved-by-pieces`:

- Verifier: `verifier/plan_check.py` runs a reduction plan with totum and returns the parent's and each
  stated gap's statement and sha256, or refuses it. `verifier/sandbox/check_plan.py` runs it in the
  sandbox. `verifier/test_plan_check.py` (9 tests) runs in CI; a sandbox test is in
  `verifier/sandbox/test_run_batch.py`.
- Site: the schema has `Problem.provedByPieces` and `CatalogDetail.provedByPieces` / `planCheck`, added by
  hand from the contract in `plan.md`. The problem page shows "Proved from its pieces" beside the status,
  with the date; the reduction tab shows the plan check (checked, waiting, refused with the reason) and,
  for a checked plan, whether each piece's statement is its gap's, in words.
- Docs: `docs/reductions.md` (checked plans close the parent; English plans never do; the names rule),
  `docs/answer-protocol.md` (the plan queue routes), the model-prove-reduce guide and the state and
  formalize skills.

Problem lists count a problem as proved from the catalog's `state` (`problemFromSummary` in
`web/src/modules/problems/lib/catalog-api.ts`); nothing on the site reads `firstProof` to decide it. So
the backend must send `state: "proved"` for a parent with `provedByPieces`, as well as `open: false`.

Still waiting:

- The backend PR (pol-golang-backend): the plan queue, the comparison and the fields, and `state:
  "proved"` in the catalog for a parent proved by its pieces. Once it lands,
  recopy `internal/graphql/schema/` into `web/graphql/schema/` and run `npm run codegen`; the site
  deploys only after the API has the fields.
- The internal worker has to call `check_plan.py` for claimed plans.
- `goal-three-body` has an English plan with 20 pieces. It will show "Plan not checked" until someone
  rewrites its plan with `stated` gaps.
