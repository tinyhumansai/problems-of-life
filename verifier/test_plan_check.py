import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import plan_check
from goal_statement import render_goal
from plan_check import Refused, check, statement_sha256

HEAD = "from totum import *\n\nx = unknown(\"x\")\n\n"

SQUARE = '''
@theorem(example=[x == 2])
def the_square_is_positive():
    with given(x > 0):
        with stated("the square of a positive number is positive"):
            return show(x ** 2 > 0)
'''

DOUBLE = '''
@theorem(example=[x == 2])
def the_double_is_positive():
    with given(x > 0):
        with stated("twice a positive number is positive"):
            return show(2 * x > 0)
'''

PARENT = '''
@theorem(example=[x == 2])
def the_sum_is_above_one():
    with given(x > 0):
        return show(x ** 2 + 2 * x + 1 > 1, using=[the_square_is_positive, the_double_is_positive])
'''

PLAN = HEAD + SQUARE + DOUBLE + PARENT


def proved_statement(program, theorem):
    """The statement a judged answer shows for `theorem`: what a piece's pinned statement is."""
    with tempfile.TemporaryDirectory() as temp:
        source = Path(temp) / "piece.totum.py"
        source.write_text(program, encoding="utf-8")
        proofs = Path(temp) / "piece.json"
        result = subprocess.run([sys.executable, "-m", "totum", "--no-sorry", "--proofs", str(proofs), str(source)],
                                capture_output=True, text=True)
        if result.returncode:
            raise AssertionError(result.stdout + result.stderr)
        data = json.loads(proofs.read_text(encoding="utf-8"))
        entry = next(e for e in data["theorems"] if e["name"] == theorem)
        return render_goal(theorem, data, entry)


class PlanCheckTest(unittest.TestCase):
    def test_a_plan_proves_its_parent_from_the_pieces_it_states(self):
        found = check({"plan": PLAN, "theorem": "the_sum_is_above_one"})
        self.assertEqual(found["parent"]["theorem"], "the_sum_is_above_one")
        self.assertIn("the_sum_is_above_one", found["parent"]["statement"])
        self.assertEqual(found["parent"]["statementSha256"], statement_sha256(found["parent"]["statement"]))
        self.assertEqual([(g["why"], g["theorem"]) for g in found["gaps"]], [
            ("the square of a positive number is positive", "the_square_is_positive"),
            ("twice a positive number is positive", "the_double_is_positive"),
        ])

    def test_a_piece_with_the_gaps_names_has_the_gaps_statement(self):
        found = check({"plan": PLAN, "theorem": "the_sum_is_above_one"})
        piece = HEAD + '''
@theorem(example=[x == 3])
def the_square_is_positive():
    with given(x > 0):
        return show(x ** 2 > 0)
'''
        gap = found["gaps"][0]
        self.assertEqual(statement_sha256(proved_statement(piece, "the_square_is_positive")), gap["statementSha256"])
        # The other gap, or the same claim under other names, is another statement.
        self.assertNotEqual(found["gaps"][1]["statementSha256"], gap["statementSha256"])
        renamed = piece.replace('x = unknown("x")', 't = unknown("t")').replace("x ==", "t ==").replace("x >", "t >").replace("x **", "t **")
        self.assertNotEqual(statement_sha256(proved_statement(renamed, "the_square_is_positive")), gap["statementSha256"])

    def test_a_gap_in_words_is_not_a_gap_and_the_parent_shows_less(self):
        # A plain sorry leaves the proof file without that step: the parent shows only what was shown, so its
        # statement is not the parent's pinned one, and the API refuses it by its sha256.
        prose = HEAD + '''
@theorem
def the_square_is_positive():
    return sorry("the square of a positive number is positive")


@theorem(example=[x == 2])
def the_sum_is_above_one():
    with given(x > 0):
        return the_square_is_positive() and show(2 * x > 0)
'''
        found = check({"plan": prose, "theorem": "the_sum_is_above_one"})
        self.assertEqual(found["gaps"], [])
        whole = check({"plan": PLAN, "theorem": "the_sum_is_above_one"})
        self.assertNotEqual(found["parent"]["statementSha256"], whole["parent"]["statementSha256"])

    def test_refuses_a_plan_without_the_parent_theorem(self):
        with self.assertRaisesRegex(Refused, "no proof of theorem 'the_parent'"):
            check({"plan": PLAN, "theorem": "the_parent"})

    def test_refuses_a_parent_that_only_states_its_claim(self):
        stated = HEAD + '''
@theorem(example=[x == 2])
def the_sum_is_above_one():
    with given(x > 0):
        with stated("all of it"):
            return show(x ** 2 + 2 * x + 1 > 1)
'''
        with self.assertRaisesRegex(Refused, "states its own claim"):
            check({"plan": stated, "theorem": "the_sum_is_above_one"})

    def test_refuses_a_gap_that_rests_on_another_gap(self):
        chained = HEAD + SQUARE + '''
@theorem(example=[x == 2])
def the_double_is_positive():
    with given(x > 0):
        return show(2 * x + x ** 2 > 0, using=[the_square_is_positive]) and the_fourth()


@theorem(example=[x == 2])
def the_fourth():
    with given(x > 0):
        with stated("a fourth"):
            return show(x ** 4 > 0)
''' + PARENT
        with self.assertRaises(Refused):
            check({"plan": chained, "theorem": "the_sum_is_above_one"})

    def test_refuses_a_plan_that_does_not_run(self):
        with self.assertRaisesRegex(Refused, "could not run the plan"):
            check({"plan": HEAD + "this is not python\n", "theorem": "the_sum_is_above_one"})

    def test_refuses_a_plan_whose_parent_claim_is_false(self):
        false = HEAD + SQUARE + DOUBLE + PARENT.replace("> 1, using", "> 2, using")
        with self.assertRaisesRegex(Refused, "could not run the plan"):
            check({"plan": false, "theorem": "the_sum_is_above_one"})

    def test_main_answers_the_lease_and_a_short_error(self):
        with tempfile.TemporaryDirectory() as temp:
            for plan, theorem in [(PLAN, "the_sum_is_above_one"), (PLAN, "missing")]:
                job, out = Path(temp) / "job.json", Path(temp) / "out.json"
                job.write_text(json.dumps({"lease": "l-1", "plan": plan, "theorem": theorem}), encoding="utf-8")
                subprocess.run([sys.executable, str(Path(plan_check.__file__)), str(job), str(out)], check=True,
                               cwd=Path(plan_check.__file__).parent)
                result = json.loads(out.read_text(encoding="utf-8"))
                self.assertEqual(result["lease"], "l-1")
                if theorem == "missing":
                    self.assertIn("no proof of theorem 'missing'", result["error"])
                    self.assertLessEqual(len(result["error"].encode("utf-8")), plan_check.MAX_ERROR_BYTES)
                else:
                    self.assertEqual(len(result["gaps"]), 2)


if __name__ == "__main__":
    unittest.main()
