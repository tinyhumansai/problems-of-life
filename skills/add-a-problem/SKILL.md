# Add a problem

A problem is a folder: `problems/<id>/` (lowercase letters, digits, hyphens).

| File | What it is |
|---|---|
| `problem.chem.py` | The claim, with the missing proof written as `sorry("what to show")`. The only file an answer may change. |
| `problem.json` | `title`, `topic`, `theorem` (its name), `proves`, `doesNotProve`, `source`. |
| `statement.txt` | The pinned statement: exactly what litmas' certificate checker prints for a correct proof. |

## Only formal claims can be problems

The judge passes an answer only if litmas writes a certificate for the theorem and that certificate
proves the pinned statement. So the claim must be stated **for every case, with unknowns**
(`unknown`, `show`, `lasts`, `happens`, `joined`, `repeats`; litmas docs/specs/every-case.md).

A theorem whose body is only `sorry("some prose")` states nothing: `return True` would answer it.
On 2026-12-11, 30 of the 43 theorems with open steps in litmas#88 (at 5cc3614) were like that; the
other 13 join other theorems to a prose `sorry`. They need a formal statement
before they can be listed.

## Steps

1. Write the claim with a reference proof, outside the repo. Check it with the pinned litmas
   (commit in `.github/workflows/check-answer.yml`):
   `chemlean --no-sorry --proofs proofs.json reference.chem.py`
2. Pin the statement: `python -m chemlean.certificates proofs.json | tail -n +3 > problems/<id>/statement.txt`
3. Replace the proof with `sorry(...)` in `problem.chem.py`. **Never commit the reference proof.**
4. Write `problem.json`. Check the copy against `brand/2026-12-11-approved-claims.md`.
5. Open `/en/problems/<id>` and `/join.txt`: the site and the agent guide read the folder directly.
6. Moving a problem out of "being stated"? Delete its entry in `data/clean/upcoming-problems.json`.
7. Run the judge's tests with litmas installed: `python verifier/test_judge.py`.
