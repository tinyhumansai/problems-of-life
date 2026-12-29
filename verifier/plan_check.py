"""Check a reduction plan: that totum proves the parent's theorem from the pieces the plan states.

A plan (reduction.totum.py, docs/reductions.md) states each gap with `with stated(why):` and proves the parent's
theorem from them. This runs the plan with `--proofs`, reads the proof file with totum's certificate checker
(which checks every proof again from the data alone), and prints what it found:

- `parent`: the parent theorem's statement as a goal (goal_statement.render_goal, as the judges render what an
  answer shows), its sha256, and `gaps`: each open statement the certificate checker says it rests on.
- each gap: its `why` (the text a piece's `gap` names), the theorem that states it, and that theorem's statement
  as a goal with its sha256. A piece fills the gap when its pinned statement has the same sha256, so the gap's
  theorem has the piece's theorem name and unknown names.

The API compares the parent's sha256 with the parent's pinned statement. It runs in the answer sandbox, like
formalize.py: the plan is a person's program. What it prints is checked by the certificate checker, which reads
only the proof file, so the plan cannot make up a proof; a plan that does not run, or whose proof file fails
the second check, is refused.

Usage: plan_check.py JOB OUT, where JOB is {"lease", "plan", "theorem"} and OUT a path or "-".
"""

import hashlib
import json
import subprocess
import sys
import tempfile
from pathlib import Path

from totum import certificates

from goal_statement import checked_words, render_goal

# The API refuses a checker error over 500 bytes (as for formalize.py).
MAX_ERROR_BYTES = 480
# Plans can be long (goal-three-body's has 2,667 lines); a run is bounded so a check cannot hold the worker.
RUN_SECONDS = 900


class Refused(Exception):
    """A plan that cannot be used to close its parent, with the reason in plain words."""


def statement_sha256(text):
    """The hash the API keeps for a pinned statement: sha256 of the text, each line without trailing spaces."""
    normal = "\n".join(line.rstrip() for line in text.strip().splitlines())
    return hashlib.sha256(normal.encode("utf-8")).hexdigest()


def run_plan(plan, folder, seconds=RUN_SECONDS):
    """Run the plan with --proofs and answer the proof file's data."""
    source = Path(folder) / "plan.totum.py"
    source.write_text(plan, encoding="utf-8")
    proofs = Path(folder) / "plan.proofs.json"
    try:
        result = subprocess.run([sys.executable, "-m", "totum", "--proofs", str(proofs), str(source)],
                                capture_output=True, text=True, timeout=seconds, cwd=folder)
    except subprocess.TimeoutExpired:
        raise Refused(f"The plan did not finish within {seconds} seconds.") from None
    # An unfinished plan exits with 0 (sorry and stated are what a plan is for); an error, or a claim that
    # does not hold, exits with 1. totum can write a proof file in both cases.
    if result.returncode or not proofs.exists():
        said = " ".join((result.stdout + result.stderr).split())
        raise Refused(f"totum could not run the plan: {said}" if said else "totum could not run the plan.")
    return json.loads(proofs.read_text(encoding="utf-8"))


def read_plan(data, theorem):
    """What the certificate checker found in a plan's proof file, for its parent theorem `theorem`."""
    checked = certificates.check(data)
    if checked.problems:
        raise Refused("The second check of the plan's proofs failed: " + "; ".join(str(p) for p in checked.problems))
    entries = {entry["name"]: entry for entry in data["theorems"]}
    # What the checker printed for each theorem, by name, so that a statement only a later totum can say is
    # rendered in those words, as the judges render it (goal_statement.render_goal).
    words = {entry["name"]: shown for entry, shown in zip(data["theorems"], checked_words(data, checked))}
    proved = {name for name, _ in checked.theorems}
    resting = {name: on for name, _, on in checked.resting}
    if theorem not in proved and theorem not in resting:
        raise Refused(f"The plan has no proof of theorem '{theorem}' about every case. The plan proves the parent's "
                      "theorem, by the same name, from the pieces it states with `with stated(...)`.")

    def goal(name):
        text = render_goal(name, data, entries[name], words[name])
        if text is None:
            raise Refused(f"Theorem '{name}' shows no statement, or the same one twice.")
        return {"statement": text, "statementSha256": statement_sha256(text)}

    gaps = []
    for name, why, _ in resting.get(theorem, []):
        if name == theorem:
            raise Refused(f"Theorem '{theorem}' states its own claim instead of proving it from pieces.")
        # A gap is one theorem that states one claim and rests on nothing else, so the piece that proves that
        # claim proves the whole gap.
        own = resting.get(name, [])
        if [(n, w) for n, w, _ in own] != [(name, why)] or name in proved:
            raise Refused(f"Theorem '{name}' is not a gap of its own: it should only state, with `with stated(...)`, "
                          "the claim of one piece.")
        gaps.append({"why": why, "theorem": name, **goal(name)})
    whys = [gap["why"] for gap in gaps]
    if len(set(whys)) != len(whys):
        raise Refused("Two gaps of the plan have the same text in `stated(...)`; a piece names its gap by that text.")
    return {"parent": {"theorem": theorem, **goal(theorem)}, "gaps": gaps}


def check(job, seconds=RUN_SECONDS):
    with tempfile.TemporaryDirectory() as folder:
        return read_plan(run_plan(job["plan"], folder, seconds), job["theorem"])


def main():
    job = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    try:
        result = check(job)
    except (Refused, certificates.Refused, ValueError, KeyError) as error:
        result = {"error": str(error).encode("utf-8")[:MAX_ERROR_BYTES].decode("utf-8", "ignore")}
    out = json.dumps({"lease": job["lease"], **result})
    if sys.argv[2] == "-":
        print(out)
    else:
        Path(sys.argv[2]).write_text(out, encoding="utf-8")


if __name__ == "__main__":
    main()
