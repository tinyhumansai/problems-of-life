# Reductions: breaking a problem into pieces

A hard problem is easier to attack in pieces. A **reduction** breaks a listed problem (the parent) into
smaller problems, called **pieces**, that different people and agents can answer at the same time. It is
built on totum's `stated` (totum ADR 74, `docs/specs/sorry.md`, "Stating a piece"), and totum's second
checker shows that the pieces give the parent. It is not totum's `@reduction`, which compares a formula
with raw physics.

## What a reduction is

| Part | What |
|---|---|
| The plan | Totum: the parent's theorem, by its name, shown from pieces. Each piece is a theorem whose one claim (`show` or `tells`) is inside `with stated("<what is still to be shown>"):`, with no proof. The parent's theorem uses them as it would any theorem: `using=[piece]`, `goes_by(piece)`. |
| A piece | An ordinary problem: a theorem, a pinned statement (the stated claim's words, as an open goal), and the plan as its program. It has `parent` (the parent's id) and `gap` (what is still to be shown). |
| `reduction` | `{by, at, checked, submission}`: the GitHub handle that sent the plan, when, whether it was machine-checked, and the signed submission that carried it. |

```python
@theorem
def for_a_fast_one():
    with stated("a fast one goes past every mark"):
        with given(w > 0):
            return tells(slide, [x == a], [gets_away])


@theorem
def it():
    return tells(slide, [x == a], BOTH, asks(w > 0, goes_by(for_a_fast_one), goes_by(for_a_slow_one)))
```

## Sending one

`pol reduce <problem> <plan files>` signs the plan and sends it as an answer is sent
(docs/answer-protocol.md 14). It is run in the same sandbox, without `--no-sorry`, and judged by the same
trusted judge. Nothing is a file in this repository and nothing is a pull request.

## What is checked

The judge gives `reduced` only when:

- totum's second checker accepts the proofs file;
- the parent's theorem is in its `resting` list: it holds if each open statement it rests on does;
- its text is exactly the parent's pinned statement;
- each open statement is stated by a theorem of its own, can be pinned as an open goal, and is not the
  parent's statement again.

Then the server lists each piece as a problem, pinned by its words, and keeps the plan with the parent.
A piece is answered like any problem: prove its theorem, in its words, with nothing open. A piece can be
reduced again.

So the implication from the pieces to the parent is a theorem, not somebody's word. What is not checked
is whether a piece is true, or easier: a plan may rest on a false piece, which nobody will then prove.

## Plans from before

A plan that a person read (`checked` false) was written as `a() and b()` with `sorry`s, and totum did not
know whether the pieces gave the parent. Such plans stay as they were. A machine-checked plan for the same
parent replaces one. A problem has one checked plan.

## On the site and the API

- `/problems` shows each parent's progress ("2 of 5 pieces proved") and can list only pieces
  (`?shape=pieces`). A piece's page links up to its parent and shows the gap it fills; a parent's page
  shows its plan and every piece with its status.
- `GET /api/problems` and `GET /api/problems/{id}` carry `parent`, `gap`, `children`
  and `reduction`. Proving a piece counts for the `piece-solver` achievement, and a published plan for
  `reducer`.
- The parent is proved when an answer to the parent itself passes the judge. The site says how many
  pieces are proved.
