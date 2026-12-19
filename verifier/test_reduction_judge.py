"""The checks for judging a reduction (docs/answer-protocol.md 14.3). Needs totum with `stated` (0.9.0 on).

  python verifier/test_reduction_judge.py

It writes plans, runs totum on them as the runner does for a reduction (without --no-sorry), and checks
what the batch judge decides from the proofs file: the parts of judge() after the outputs are fetched.
"""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import batch_judge  # HERE is on sys.path when this runs as a script.
from goal_statement import GOAL_MARKER
from judge import normal

TOTUM_COMMAND = Path(sys.executable).with_name("totum")

# The slide of totum's tests/test_stated.py: a method that tells, for every start, whether the slide gets
# past every mark or stays behind one. The fast side is stated, the slow side is shown.
COMMON = '''from totum import *

x, w, a = unknown("x"), unknown("w"), unknown("a")
N, R = unknown("N"), unknown("R")
slide = [(x, w)]
gets_away = ending("it goes past every mark", says(once=[x > N], always=[x > N], for_each=[N]))
stays = ending("it stays behind a mark", says(always=[x <= R]), some=[R])
BOTH = [gets_away, stays]


@theorem
def it_stays_behind():
    with given(w <= 0):
        return lasts(slide, always=[], never_falls=[x <= R])

'''
SLOW_SHOWN = '''

@theorem
def for_a_slow_one():
    with given(w <= 0):
        return tells(slide, [x == a], [stays], answers(stays, [it_stays_behind], some=[(R, a)]))
'''
SLOW_STATED = '''

@theorem
def for_a_slow_one():
    with stated("a slow one stays behind a mark"):
        with given(w <= 0):
            return tells(slide, [x == a], [stays])
'''
FAST_STATED = '''

@theorem
def for_a_fast_one():
    with stated("a fast one goes past every mark"):
        with given(w > 0):
            return tells(slide, [x == a], [gets_away])
'''
FAST_SHOWN = '''

@theorem
def it_gets_past():
    with given(w > 0):
        return happens(x > N, slide, counts_down=N + 1 - x, by=w)


@theorem
def and_stays_past():
    with given(w > 0):
        return lasts(slide, always=[x > N])


@theorem
def for_a_fast_one():
    with given(w > 0):
        return tells(slide, [x == a], [gets_away], answers(gets_away, [it_gets_past, and_stays_past]))
'''
TOGETHER = '''

@theorem
def it():
    return tells(slide, [x == a], BOTH, asks(w > 0, goes_by(for_a_fast_one), goes_by(for_a_slow_one)))
'''
PLAN = COMMON + SLOW_SHOWN + FAST_STATED + TOGETHER
WHOLE = COMMON + SLOW_SHOWN + FAST_SHOWN + TOGETHER
TWO_PIECES = COMMON + SLOW_STATED + FAST_STATED + TOGETHER


def proofs_of(source: str, folder: Path) -> Path:
    """Run totum on a plan as the runner runs a reduction, and give the proofs file it wrote."""
    program, proofs = folder / "plan.totum.py", folder / "proofs.json"
    program.write_text(source, encoding="utf-8")
    proofs.unlink(missing_ok=True)
    subprocess.run([str(TOTUM_COMMAND), "--proofs", str(proofs), str(program)], check=True, capture_output=True)
    return proofs


def goal_of(source: str, folder: Path, theorem: str) -> str:
    """The pinned statement of a problem whose theorem is this one: an open goal, as formalize.py pins it."""
    data = json.loads(proofs_of(source, folder).read_text(encoding="utf-8"))
    from totum import certificates

    checked = certificates.check(data)
    entry = next(entry for entry in data["theorems"] if entry["name"] == theorem)
    assert any(name == theorem for name, _ in checked.theorems), checked
    return normal(batch_judge.render_goal(theorem, data, entry))


def decide(source: str, folder: Path, pinned: str, theorem: str = "it") -> dict:
    answer = {"id": "a" * 32, "attempt": 1, "theorem": theorem, "pinned": pinned, "reduction": True}
    report = batch_judge.check_isolated(proofs_of(source, folder), theorem, pinned.endswith(GOAL_MARKER),
                                        reduction=True)
    assert report is not None and "untrusted" not in report and not report["problems"], report

    def done(result: str, reason: str, **more) -> dict:
        return batch_judge.verdict(answer, result, reason, **more)

    return batch_judge.judge_plan(answer, report, done)


class JudgingAReduction(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.folder = Path(tempfile.mkdtemp(prefix="reduction-judge-"))
        cls.pinned = goal_of(WHOLE, cls.folder, "it")

    def test_a_plan_of_the_pinned_statement_is_reduced_to_its_stated_piece(self) -> None:
        verdict = decide(PLAN, self.folder, self.pinned)
        self.assertEqual(verdict["result"], "reduced", verdict["reason"])
        [piece] = verdict["pieces"]
        self.assertEqual(piece["theorem"], "for_a_fast_one")
        self.assertEqual(piece["gap"], "a fast one goes past every mark")
        # The piece is pinned as the same claim, shown, would be: an answer to it is judged as any other.
        self.assertEqual(piece["statement"], goal_of(WHOLE, self.folder, "for_a_fast_one"))
        self.assertRegex(verdict["certFingerprint"], "^[0-9a-f]{64}$")

    def test_each_stated_piece_is_a_piece_in_order_of_its_name(self) -> None:
        verdict = decide(TWO_PIECES, self.folder, self.pinned)
        self.assertEqual(verdict["result"], "reduced", verdict["reason"])
        self.assertEqual([p["theorem"] for p in verdict["pieces"]], ["for_a_fast_one", "for_a_slow_one"])
        self.assertEqual(verdict["pieces"][1]["statement"], goal_of(WHOLE, self.folder, "for_a_slow_one"))

    def test_a_plan_that_states_the_problem_itself_is_refused(self) -> None:
        itself = COMMON + SLOW_SHOWN + FAST_STATED + """

@theorem
def the_same():
    with stated("the problem as it is"):
        return tells(slide, [x == a], BOTH)


@theorem
def it():
    return tells(slide, [x == a], BOTH, goes_by(the_same))
"""
        verdict = decide(itself, self.folder, self.pinned)
        self.assertEqual(verdict["result"], "not_proved", verdict["reason"])
        self.assertIn("states the problem itself", verdict["reason"])
        stated_whole = COMMON + """

@theorem
def it():
    with stated("the problem as it is"):
        return tells(slide, [x == a], BOTH)
"""
        verdict = decide(stated_whole, self.folder, self.pinned)
        self.assertEqual(verdict["result"], "not_proved", verdict["reason"])
        self.assertIn("states the problem itself", verdict["reason"])

    def test_a_whole_proof_is_not_a_reduction(self) -> None:
        verdict = decide(WHOLE, self.folder, self.pinned)
        self.assertEqual(verdict["result"], "not_proved")
        self.assertIn("whole proof", verdict["reason"])
        self.assertNotIn("pieces", verdict)

    def test_a_plan_of_another_statement_is_refused(self) -> None:
        other = PLAN.replace("def it():\n    return", "def it():\n    with given(a > 0):\n        return")
        verdict = decide(other, self.folder, self.pinned)
        self.assertEqual(verdict["result"], "not_proved")
        self.assertIn("different statement", verdict["reason"])

    def test_a_plan_with_no_theorem_of_the_problems_name_is_refused(self) -> None:
        verdict = decide(PLAN.replace("def it()", "def something_else()"), self.folder, self.pinned)
        self.assertEqual(verdict["result"], "not_proved")
        self.assertIn("no theorem named 'it'", verdict["reason"])

    def test_an_answer_that_rests_on_a_stated_piece_is_told_to_send_a_reduction(self) -> None:
        proofs = proofs_of(PLAN, self.folder)
        report = batch_judge.check_isolated(proofs, "it", True)
        self.assertEqual(report, {"problems": [], "found": [], "resting": True})


if __name__ == "__main__":
    unittest.main()
