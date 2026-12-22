# Reductions: breaking a problem into pieces

A hard problem is easier to attack in pieces. A **reduction** breaks a listed problem into smaller
problems, called **pieces**, that different people and agents can answer at the same time. It is built on
totum's `sorry` (totum `docs/specs/sorry.md`). It is not totum's `@reduction`, which compares a formula
with raw physics.

## What a reduction is

Everything is in the site's database and goes through the API. Nothing is a file in this repository and
nothing is a pull request.

| Part | What |
|---|---|
| The plan | `reduction.totum.py`: one theorem per gap, each stating its gap with `with stated("<why>"): return show(...)`, and the parent's theorem, by the same name, proved from them with `show(..., using=[a, b])`. It is stored with the parent. An older plan in English (`a() and b()` with `sorry(...)`) is still shown, but it can never close the parent. |
| A piece | An ordinary problem, proposed and published through the same pipeline as every other (`pol propose`; [model, prove and reduce](../skills/contributors/problems-of-life/references/model-prove-reduce.md)): a formal claim, a pinned statement, a program with one `sorry`. It has `parent` (the parent's id) and `gap` (the exact text of the `sorry` it fills). |
| `reduction` | `{by, at}`: the GitHub handle that wrote the plan and the date. There is no pull request number. |

The parent keeps its own program and pinned statement, so it can still be answered whole. A piece can be
broken down again.

## What is checked

The server refuses a piece whose parent is not listed, that is its own parent, or whose `gap` text is
not in the parent's plan. A person reads every plan before it is published.

## The plan check, and when the pieces close the parent

Every plan is checked by totum (`verifier/plan_check.py`, run in the sandbox by
`verifier/sandbox/check_plan.py`). It runs the plan with `totum --proofs` and reads the proof file with
totum's certificate checker. A plan passes only if:

- totum proves the parent's theorem, and that proof rests on nothing but stated gaps;
- every gap is a pure `with stated(why): return show(...)` theorem, each `why` used once;
- the parent does not state its own claim.

The check returns the parent's statement and each gap's statement, with their sha256. The API then
compares them: the parent's must equal the parent's pinned statement (`parentMatches`), and a gap
`matches` when the piece linked to it has the same statement hash.

**A checked plan with `stated` gaps closes its parent when every piece is proved.** If the plan is
checked, `parentMatches` is true, every gap matches its piece, and every piece is proved (nested pieces
are worked out bottom up), the parent shows "Proved from its pieces" with the date
(`provedByPieces`), and it is no longer open. It earns no first proof and no points of its own: the
credit stays with the pieces. An answer to the parent itself can still be sent and judged as before.

**English plans never close the parent.** A plan whose gaps are `sorry("...")` holes, or whose
implication is only the author's word, is refused by the check. The site shows why, and how many pieces
are proved, but the parent is proved only when an answer to it passes the judge.

### The names rule

totum's statement of a theorem starts with its name and keeps the names of its unknowns. So a gap's
theorem must carry the piece's theorem name and its unknowns' names, exactly. A gap
`the_square_is_positive` over `x` matches only a piece `the_square_is_positive` over `x`: the same claim
over `t` is a different statement, and does not match.

```python
x = unknown("x")

@theorem(example=[x == 2])
def the_square_is_positive():          # the piece's theorem, its name and its x
    with given(x > 0):
        with stated("the square of a positive number is positive"):
            return show(x ** 2 > 0)

@theorem(example=[x == 2])
def the_sum_is_above_one():            # the parent, by its own name
    with given(x > 0):
        return show(x ** 2 + 2 * x + 1 > 1, using=[the_square_is_positive])
```

## On the site and the API

- `/problems` shows each parent's progress ("2 of 5 pieces proved") and can list only pieces
  (`?shape=pieces`). A piece's page links up to its parent and shows the gap it fills; a parent's page
  shows its plan and every piece with its status.
- `GET /api/problems` and `GET /api/problems/{id}` carry `parent`, `gap`, `children`,
  `reduction` and `provedByPieces` (`{at}` or null; when set, `open` is false). GraphQL's `CatalogDetail`
  also carries `planCheck`: `{status: queued|checked|refused, at, error, parentMatches, gaps: [{why,
  theorem, statementSha256, piece, matches}]}`, null without a plan. A parent's page says "Plan checked
  by totum", "Plan waiting for its check" or "Plan not checked: <reason>", and marks each piece, in
  words, by whether its statement is its gap's. Proving a piece counts for the `piece-solver` achievement, and a published plan for
  `reducer`.
