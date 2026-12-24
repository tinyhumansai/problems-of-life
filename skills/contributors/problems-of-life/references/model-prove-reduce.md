# Model, prove, and reduce with Totum

## Pick the model and theorem

- Load the exact goal and its scope. List the fixed parameters, free unknowns and units, initial and
  boundary conditions, and quantity being bounded. Trace the assumptions to the source or state
  them as modeling choices. Use exact values for identities and explicit intervals for bounds.
- Open the public functions with `totum_library` and read their bodies, examples and validity
  ranges using `totum_read`. Prefer the pinned implementation when it expresses the required
  law. If it lacks a needed model, write the missing equation explicitly, test the equation on a
  small case, and record the gap.
- For motion, derive rates from the body state and forces. Read `interacting_bodies`, `mechanics`,
  and `orbits` for gravity problems. Include all relevant bodies or explain which are fixed, how the
  force enters each acceleration, and what happens at zero separation. For other physics, inspect
  the relevant library program before choosing the rule. Examples include `electrostatics`,
  `magnetism`, `fluids`, `gases`, `circuits`, `heat_flow`, `optics`, `light`, `kinetics` and
  `physical_qubits`. An open goal may call only the functions in `LIBRARY` in `verifier/formalize.py`
  (45 programs, listed in `docs/formalizations.md`).
- Check a typical case, the boundary of the domain, and a case that ought to fail. Try removing
  a modeled interaction and verify which part of the theorem changes. Check that the assumptions
  admit a case and keep any denominators and roots defined over the intended domain.

| Claim | Start with |
| --- | --- |
| Algebraic identity or bound for every case | `unknown`, `given`, and `show` |
| A conserved quantity | `change(quantity, rates)` and `show` |
| An invariant along motion | `lasts` with strict `always` and weak `never_falls` conditions; `always=` is required, so write `always=[]` when every condition is in `never_falls` |
| Eventual arrival with controlled progress | `happens` with a decreasing quantity and a bound on its rate |
| Arrival from a specified starting region | `reaches` with explicit start and goal. Read the rule's treatment of the search interval. |
| A counterexample to a universal claim | An exact admissible assignment verified against the hypotheses and negated conclusion |

Read `docs/prove.md` and `docs/specs/every-case.md` at the pin before assembling the answer.
Read the corresponding rule when Totum refuses a step. In `check_claim`, inspect the report's
`rests_on` and `open_steps`. A run may depend on assumptions, error bounds, an approximation, or
a gap. Record those dependencies alongside the result.

## Reduce a proof that is blocked

1. Write the implication from the candidate lemmas to the exact parent goal. Reuse established
   library theorems for the steps that already exist. Look for a conserved quantity, a bound that
   keeps the dynamics defined, or a rate estimate that turns a qualitative result into arrival.
2. For each missing step, write its own theorem with explicit assumptions and one conclusion,
   and state the gap formally: `with stated("<why>"): return show(...)`, each `why` unique. Prove
   the parent from them with `show(..., using=[step_a, step_b])`. Give each gap theorem the exact
   name and unknown names its piece will use: totum's statement keeps both, so a gap matches its
   piece only when they agree. Keep the child independently checkable. A child should establish a
   specific bound or implication another proof can use. Do not write gaps as `sorry("...")` or the
   parent as `a() and b()`: that plan is English, and its pieces can never close the parent.
3. Use `check_claim` on your own plan, or run `totum --evidence --sorries PLAN.totum.py`. Verify
   the intended gaps and their dependants. Test the glue with concrete Totum cases and identify
   where each child conclusion supplies a premise of the next step.
4. Try inexpensive checks first, including exact boundary cases, dimensions, algebraic
   simplification, and small counterexamples. When the user has authorized parallel agents,
   give each one an independent lemma and its acceptance test. Escalate the remaining hard lemma
   with the model, partial proof, failed tests, and exact obligation.
5. For site review, prepare one proposal that names the listed parent, includes the reduction
   plan, and gives each child statement and its scope. After the person approves the text, send it
   with `pol propose --title TITLE --body-file proposal.md`. This opens a review, which
   is where the team can decide whether to publish and link the pieces. Once published, totum
   checks the plan (`docs/reductions.md`). When the plan is checked, it proves the parent's pinned
   statement, and every piece is proved with its gap's statement, the parent is proved from its
   pieces. You can still assemble the parent yourself and run `check_answer` against its pin.

Use Totum's `@reduction` where applicable to compare a simpler formula against a more direct
physical model over its validity range. Use a plan with linked theorems to break an open proof into
contributors' tasks.
