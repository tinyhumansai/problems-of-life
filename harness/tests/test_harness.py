"""python -m unittest harness.tests.test_harness   (in a Python with the pinned totum; no network, no key, no cost)"""

import contextlib
import datetime
import functools
import io
import json
import os
import socket
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

from harness import checker, deepseek, gates, laws, papers, prompts, report, site, submit
from harness.__main__ import claims_of, finished, main, read_statements
from harness.pipeline import Batch, source_in, write

LIGHTSAIL = (Path(prompts.HERE) / "examples/lightsail.totum.py").read_text()
URL = "https://doi.org/10.1000/sail"
PROGRAM = LIGHTSAIL.replace("https://arxiv.org/abs/2606.20149", URL)
TEXT = ("A thin sail was pushed by a laser. The beam had an intensity of $0.3\\,$GW per square metre at 1070 nm. "
        "The sail moved with an acceleration of about 1400 m s-2 in the first moments. " * 4)
CLAIM = {
    "title": "Does a laser push a thin sail as hard as its light allows?", "question": "A question about a sail and light.",
    "claim": "For every value in the ranges, the push is below the light pressure.", "expected": "true", "model": "Light pressure.",
    "leaves_out": "How much of the sail was lit.", "laws": ["electromagnetism.light_pressure"], "topic": "physics",
    "tags": ["optics", "light sail!"],
    "quantities": [{"name": "intensity", "unit": "W m^-2", "low": "250000000", "high": "350000000", "as_written": "0.3",
                    "quote": "The beam had an intensity of 0.3 GW per square metre", "basis": "the last digit"},
                   {"name": "areal density", "unit": "kg m^-2", "low": "0.00032", "high": "0.00036", "basis": "chosen here"}]}
PAPER = {"key": "2606.20149", "arxiv": "2606.20149", "field": "physics", "title": "A thin sail pushed by a laser", "abstract": "",
         "year": "2026", "journal_doi": "10.1000/sail"}
DRAFT = {"program": PROGRAM, "scope": "Covers every value in the ranges; the lit share of the sail is left out.", "topic": "physics"}
GOOD = {"fidelity": 0.95, "same_claim": True, "physics_ok": True, "numbers_ok": True, "comments_ok": True, "interest": 4, "issues": []}


def setUpModule():
    """No test may reach the network: neither the model, nor the site, nor a paper."""
    refuse = mock.patch.object(socket.socket, "connect", side_effect=AssertionError("a test reached for the network"))
    refuse.start()
    unittest.addModuleCleanup(refuse.stop)


class FakeModel:
    """Plays its replies in order and remembers what it was asked."""

    def __init__(self, *replies):
        self.replies, self.asked, self.model = list(replies), [], "deepseek-flash"

    def ask(self, messages, *, stage, **_):
        self.asked.append((stage, [m["content"] for m in messages]))
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply, json.dumps(reply), [{"stage": stage, "usd": 0.01}]


real_check = functools.cache(checker.check)  # the site's checker, run once for each different program


class Folder(unittest.TestCase):
    def setUp(self):
        held = mock.patch.object(checker, "check", real_check)
        held.start()
        self.addCleanup(held.stop)
        held = tempfile.TemporaryDirectory()
        self.addCleanup(held.cleanup)
        self.folder = Path(held.name) / "batch"

    def paper(self, *replies, titles=()):
        self.model = FakeModel(*replies)
        source = {"doi": "10.1000/sail", "url": URL, "registry": "Crossref", "publisher": "A Journal"}
        with mock.patch.object(papers, "confirm_doi", return_value=source), mock.patch.object(papers, "read", return_value=TEXT):
            return Batch(self.folder, self.model, titles=titles).paper(PAPER)


class Pipeline(Folder):
    def test_a_refused_program_is_fixed_and_becomes_ready(self):
        wrong = {**DRAFT, "program": PROGRAM.replace("measured_push < absorber_pressure", "measured_push > absorber_pressure")}
        [r] = self.paper({"claims": [CLAIM]}, wrong, DRAFT, GOOD)
        self.assertEqual((r["status"], r["attempts"], r["first_pass"]), ("ready", 2, 2), r.get("reason"))
        self.assertEqual([s for s, _ in self.model.asked], ["find", "write", "fix", "judge"])
        self.assertAlmostEqual(r["usd"], 0.04)
        place = self.folder / "2606.20149/p1"
        self.assertEqual((place / "problem.totum.py").read_text(), PROGRAM)
        body = (place / "proposal.md").read_text()
        self.assertIn(URL, body)
        self.assertIn('The source says: "The beam had an intensity of 0.3 GW per square metre"', body)

    def test_the_reviewers_faults_go_back_to_the_writer_a_limited_number_of_times(self):
        bad = {**GOOD, "same_claim": False, "fidelity": 0.4, "issues": ["The range is narrower than the claim's."]}
        [r] = self.paper({"claims": [CLAIM]}, DRAFT, bad, DRAFT, bad, DRAFT, bad)
        self.assertEqual((r["status"], r["checked"], r["attempts"]), ("failed_review", True, 3))
        self.assertFalse((self.folder / "2606.20149/p1/problem.totum.py").exists())

    def test_a_dull_problem_is_dropped_without_another_try(self):
        [r] = self.paper({"claims": [CLAIM]}, DRAFT, {**GOOD, "interest": 1})
        self.assertEqual(r["status"], "failed_review")

    def test_a_program_that_never_passes_stops(self):
        wrong = {**DRAFT, "program": "from totum import *\n" + "x = 1.5  # a float that no goal may have\n" * 2}
        [r] = self.paper({"claims": [CLAIM]}, *[wrong] * 5)
        self.assertEqual((r["status"], r["attempts"], r["checked"]), ("failed_check", 5, False))

    def test_an_invented_number_never_reaches_the_writer(self):
        made_up = {**CLAIM, "quantities": [{**CLAIM["quantities"][0], "quote": "The beam had an intensity of 0.9 GW"}]}
        [r] = self.paper({"claims": [made_up]})
        self.assertEqual(r["status"], "bad_claim")
        self.assertIn("the quote is not in the paper", r["reason"])

    def test_a_problem_the_site_has_is_not_made_again(self):
        [r] = self.paper({"claims": [CLAIM]}, titles=["Does a laser push a thin sail as hard as light allows?"])
        self.assertEqual(r["status"], "duplicate")

    def test_no_claim_a_broken_model_and_a_give_up_are_results(self):
        self.assertEqual(self.paper({"claims": [], "why_none": "a review"})[0]["status"], "no_claim")
        self.assertEqual(self.paper(deepseek.ModelError("HTTP 503"))[0]["status"], "error")
        self.assertEqual(self.paper({"claims": [CLAIM]}, {"give_up": True, "reason": "needs exp"})[0]["status"], "gave_up")

    def test_a_file_of_statements_is_read_carefully(self):
        self.folder.mkdir()
        file = self.folder / "in.json"
        file.write_text(json.dumps([{"title": "T", "body": f"See {URL}"}, {"title": "U", "body": "x", "source": "https://en.wikipedia.org/wiki/U"}]))
        first, second = read_statements(file)
        self.assertEqual((first["source"], second["source"]), (URL, None))
        file.write_text(json.dumps([{"title": "New", "body": "y"}, {"title": "T", "body": f"See {URL}"}]))
        self.assertEqual(read_statements(file)[1]["key"], first["key"])  # a key does not depend on the place in the file
        for bad in ([{"title": "T", "body": "b", "key": "batch.json"}], [{"title": "T", "body": "b", "key": "BATCH.JSON"}],
                    [{"title": "T", "body": "b", "key": "a"}, {"title": "U", "body": "b", "key": "A"}], [{"title": "T"}], {"a": 1}, [{"title": "T", "body": "b", "key": "../../x"}], [{"title": "T", "body": "b", "key": "k"}] * 2):
            file.write_text(json.dumps(bad))
            with self.assertRaises(SystemExit):
                read_statements(file)

    def test_giving_up_after_a_refusal_and_after_a_review(self):
        wrong = {**DRAFT, "topic": "biology"}
        [r] = self.paper({"claims": [CLAIM]}, wrong, {"give_up": True, "reason": "false at a corner"})
        self.assertEqual((r["status"], r["attempts"], r["checked"]), ("gave_up", 2, False))
        bad = {**GOOD, "physics_ok": False, "issues": ["The law does not hold there."]}
        [r] = self.paper({"claims": [CLAIM]}, DRAFT, bad, {"give_up": True, "reason": "the reviewer is right"})
        self.assertEqual((r["status"], r["attempts"], r["checked"]), ("gave_up", 2, True))

    def test_a_statement_needs_a_source_and_skips_the_reading(self):
        body = f"The precise claim to check, with its source {URL}."
        batch, item = Batch(self.folder, FakeModel(DRAFT, GOOD)), {"key": "s1", "title": "A sail and light", "body": body, "source": source_in(body)}
        for fault, status in ((papers.NoSource("no registry has it"), "no_source"), (ConnectionError("offline"), "error")):
            with mock.patch.object(papers, "confirm_link", side_effect=fault):
                self.assertEqual(batch.statement(item)[0]["status"], status)
        with mock.patch.object(papers, "confirm_link", return_value={"url": URL, "title": "A thin sail"}):
            [r] = batch.statement(item)
        self.assertEqual(r["status"], "ready", r.get("reason"))
        self.assertIn("A thin sail", submit.make_review(self.folder).read_text())
        [r] = batch.statement({"key": "s2", "title": "No source", "body": "x", "source": source_in("en.wikipedia.org/wiki/Sail")})
        self.assertEqual(r["status"], "no_source")

    def test_messy_replies_never_break_the_batch(self):
        messy = [{"claims": "none"}, {"claims": 7}, {"claims": [None, "x", 3]}, {"claims": {"title": "x"}}, {}, {"claims": [{}]},
                 {"claims": [{**CLAIM, "title": 12, "tags": "optics", "laws": [{"a": 1}], "quantities": {"name": 1}}]},
                 {"claims": [{**CLAIM, "title": "x" * 400}]}, {"claims": [{**CLAIM, "quantities": [{"name": None}, 5]}]}]
        for reply in messy:
            [r] = self.paper(reply)
            self.assertIn(r["status"], ("no_claim", "bad_claim"), reply)
            Batch(self.folder, None).run([{"key": "k"}], lambda _, r=r: [r], say=lambda *_: None)
        for draft in ({}, {"program": None}, {"program": ["x"]}, {"program": 5, "scope": 7}):
            self.assertEqual(self.paper({"claims": [CLAIM]}, draft)[0]["status"], "gave_up", draft)
        fenced = {**DRAFT, "program": f"```python\n{PROGRAM}```"}
        review = {**GOOD, "fidelity": "0.9", "interest": "4", "issues": "One note."}
        [r] = self.paper({"claims": [{**CLAIM, "tags": "optics"}]}, fenced, review)
        self.assertEqual((r["status"], r["tags"], r["notes"]), ("ready", ["optics"], ["One note."]), r.get("reason"))
        self.assertEqual(self.paper({"claims": [CLAIM]}, DRAFT, {"issues": None})[0]["status"], "failed_review")

    def run_once(self, *replies):
        """One pass of a batch of one paper, as `run` does it."""
        model, source = FakeModel(*replies), {"doi": "10.1000/sail", "url": URL, "registry": "Crossref", "publisher": None}
        titles = [r["title"] for r in report.results(self.folder) if r["status"] == "ready"]
        batch = Batch(self.folder, model, titles=titles)
        items = [i for i in [PAPER] if i["key"] not in finished(self.folder)]
        with mock.patch.object(papers, "confirm_doi", return_value=source), mock.patch.object(papers, "read", return_value=TEXT):
            return batch.run(items, batch.paper, say=lambda *_: None), batch

    def test_an_error_is_tried_again_and_a_ready_problem_never_is(self):
        self.run_once(deepseek.ModelError("HTTP 503"))
        self.assertEqual(finished(self.folder), set())
        [r], _ = self.run_once({"claims": [CLAIM]}, DRAFT, GOOD)
        self.assertEqual(r["status"], "ready")
        self.assertEqual([r["status"] for r in report.results(self.folder)], ["ready"])  # the old error is gone
        self.assertEqual(self.run_once()[0], [])
        self.assertEqual([r["status"] for r in report.results(self.folder)], ["ready"])

    def test_two_writers_of_one_file_never_mix(self):
        page, long, short, real, others = self.folder / "review.md", "long " * 5000 + "end A", "short, end B", Path.replace, []

        def while_the_other_writes(fresh, target):  # both have written their text, and neither is in place yet
            if not others:
                others.append(threading.Thread(target=write, args=(page, short)))
                others[0].start()
                others[0].join()
                self.assertEqual(page.read_text(), short)
            return real(fresh, target)

        with mock.patch.object(Path, "replace", while_the_other_writes):
            write(page, long)
        self.assertEqual(page.read_text(), long)
        self.assertEqual([p.name for p in self.folder.iterdir()], ["review.md"])
        with mock.patch.object(Path, "replace", side_effect=OSError("the disk is full")), self.assertRaises(OSError):
            write(page, short)
        self.assertEqual((page.read_text(), len(list(self.folder.iterdir()))), (long, 1))

    def test_a_paper_that_was_broken_off_goes_on_with_its_other_claims(self):
        other = {**CLAIM, "title": "Is the push of a laser on a black sail half of the push on a mirror?"}
        source = {"doi": "10.1000/sail", "url": URL, "registry": "Crossref", "publisher": None}

        def go(*replies):
            batch = Batch(self.folder, FakeModel(*replies), claims=2)
            with mock.patch.object(papers, "confirm_doi", return_value=source), mock.patch.object(papers, "read", return_value=TEXT):
                return [r["status"] for r in batch.run([PAPER], batch.paper, say=lambda *_: None)], [s for s, _ in batch.model.asked]
        self.assertEqual(go({"claims": [CLAIM, other]}, DRAFT, GOOD, deepseek.Stop("interrupted."))[0], ["ready", "error"])
        self.assertEqual(finished(self.folder), set())
        first = (self.folder / "2606.20149/p1.result.json").read_bytes()
        self.assertEqual(go(DRAFT, GOOD), (["ready"], ["write", "judge"]))  # the claims are not paid for again
        self.assertEqual(finished(self.folder), {"2606.20149"})
        self.assertEqual((self.folder / "2606.20149/p1.result.json").read_bytes(), first)

    def test_a_batch_keeps_its_number_of_claims(self):
        self.assertEqual([claims_of("b", {}, None), claims_of("b", {}, 2), claims_of("b", {"claims": 2}, None), claims_of("b", {"claims": 2}, 2)], [1, 2, 2, 2])
        with self.assertRaises(SystemExit):
            claims_of("b", {"claims": 2}, 1)
        old = {"model": "deepseek-flash"}  # from before the number was saved
        self.assertEqual(claims_of("b", old, 2), 2)
        with self.assertRaises(SystemExit):
            claims_of("b", old, None)

    def test_a_stop_ends_the_batch_and_is_no_mark_against_the_model(self):
        [r], batch = self.run_once({"claims": [CLAIM]}, DRAFT, deepseek.Stop("HTTP 402"))
        self.assertEqual((r["status"], batch.stopped), ("error", "HTTP 402"))
        self.assertEqual((report.summary(self.folder)["tried"], report.summary(self.folder)["fields"]["physics"]["tried"]), (0, 0))
        self.assertEqual(batch.run([{"key": "b"}], batch.paper, say=lambda *_: None), [])
        self.assertEqual(finished(self.folder), set())

    def test_an_interrupt_starts_nothing_more(self):
        worked = []

        def work(item):
            worked.append(item)
            if len(worked) == 3:
                raise KeyboardInterrupt
            time.sleep(0.01)
            return []
        batch = Batch(self.folder, FakeModel())
        with self.assertRaises(KeyboardInterrupt):
            batch.run([{"key": f"k{n}"} for n in range(300)], work, workers=2, say=lambda *_: None)
        self.assertLess(len(worked), 100)
        self.assertEqual(batch.model.halted, "interrupted.")

    def test_a_range_away_from_the_papers_number_is_shown_to_the_person(self):
        def notes(low, high):
            claim = gates.tidy({**CLAIM, "quantities": [{**CLAIM["quantities"][0], "low": low, "high": high}]})
            return gates.to_compare(claim)
        self.assertEqual(notes("0.2", "0.4"), [])
        self.assertIn("Check the change of unit", notes("250000000", "350000000")[0])

    def test_one_broken_source_does_not_stop_the_batch(self):
        def work(item):
            if item["key"] == "a":
                raise KeyError("boom")
            return [{"key": item["key"], "status": "no_claim", "usd": 0.0}]
        found = Batch(self.folder, FakeModel()).run([{"key": "a"}, {"key": "b"}], work, say=lambda *_: None)
        self.assertEqual(sorted(r["status"] for r in found), ["error", "no_claim"])


class Approval(Folder):
    def setUp(self):
        super().setUp()
        self.paper({"claims": [CLAIM]}, DRAFT, GOOD)
        self.name, self.sent, self.status = "2606.20149/p1", [], "pending"

    def approve(self):
        submit.make_review(self.folder)
        submit.decide(self.folder, [self.name], "approved", "someone")

    def test_a_yes_counts_only_for_what_the_page_showed(self):
        with self.assertRaises(SystemExit):
            submit.decide(self.folder, [self.name], "approved", "someone")  # no page was made
        submit.make_review(self.folder)
        write(self.folder / self.name / "scope.txt", "Another scope.")
        with self.assertRaises(SystemExit):
            submit.decide(self.folder, [self.name], "approved", "someone")
        self.assertFalse((self.folder / "approvals.json").exists())

    def test_a_program_never_goes_to_another_text(self):
        self.approve()
        self.submit()
        write(self.folder / self.name / "proposal.md", "Another problem, with a text that is long enough for the site.")
        self.approve()
        self.status = "approved"
        self.assertIn("not the one that was sent", self.submit())
        self.assertEqual([s[0] for s in self.sent], ["propose"])

    def submit(self, go=True, fail=None, output="Sent for review: c-0123456789ab, pending.", find=None):
        def pol(step):
            if fail:
                raise RuntimeError(fail)
            self.sent.append(step)
            return output
        said = []
        submit.submit(self.folder, "deepseek-flash", go=go, pol=pol, find=find,
                      look=lambda _: {"status": self.status}, say=said.append)
        return "\n".join(said)

    def test_nothing_is_sent_without_a_yes_or_without_go(self):
        self.assertIn("no yes from a person", self.submit())
        submit.decide(self.folder, [self.name], "rejected", "someone", "dull")
        self.submit()
        self.approve()
        self.assertIn("Dry run", self.submit(go=False))
        self.assertEqual(self.sent, [])

    def test_the_text_goes_first_the_program_after_its_approval_and_each_once(self):
        self.approve()
        self.submit()
        self.assertEqual(self.sent[0][0], "propose")
        self.assertEqual([self.sent[0][i + 1] for i, a in enumerate(self.sent[0]) if a == "--tag"], ["optics", "light-sail"])
        self.assertIn("is pending", self.submit())
        self.status = "approved"
        self.submit()
        self.assertEqual(self.sent[1][:2], ["formalize", "c-0123456789ab"])
        self.assertIn("already sent", self.submit())
        self.assertEqual(len(self.sent), 2)

    def test_a_change_after_the_yes_needs_a_new_yes(self):
        self.approve()
        write(self.folder / self.name / "scope.txt", "Another scope, written after the yes.")
        self.assertIn("changed after the yes", self.submit())
        self.assertEqual(self.sent, [])

    def test_a_refusal_is_tried_again_and_a_lost_reply_is_not(self):
        self.approve()
        self.submit(fail="The server refused the problem")
        self.submit(fail="Could not send. It may not have arrived")

        def unreachable(*_):
            raise RuntimeError("offline")
        self.assertIn("is not clear: offline", self.submit(find=unreachable))
        self.assertIn("--go asks the site", self.submit(go=False))
        self.assertEqual(self.sent, [])
        self.assertIn("had arrived, as c-aaaaaaaaaaaa", self.submit(find=lambda *_: "c-aaaaaaaaaaaa"))
        self.assertEqual(self.sent, [])
        self.status = "approved"
        self.submit(fail="The server could not take the formalization now")
        self.assertIn("had not arrived", self.submit(find=lambda *_: None))
        self.assertEqual([s[:2] for s in self.sent], [["formalize", "c-aaaaaaaaaaaa"]])

    def test_the_hourly_limit_stops_the_sending_and_a_rejected_text_does_not_break_it(self):
        self.approve()
        self.assertIn("Stopped", self.submit(fail="Not sent: too many.\nTry again in 20 minutes."))
        self.submit()

        def gone(_):
            raise OSError("HTTP Error 404")
        said = []
        submit.submit(self.folder, "deepseek-flash", go=True, pol=self.fail, look=gone, say=said.append)
        self.assertIn("rejected, or it cannot be read", said[0])
        self.assertEqual(submit.follow(self.folder, look=gone, say=said.append), {"rejected or not public": 1})
        self.assertEqual(submit.follow(self.folder, look=lambda _: {"formalProblemId": "c-1"}, say=said.append), {"published": 1})

    def test_a_program_the_site_refused_can_be_sent_again_after_a_change_and_a_new_yes(self):
        self.approve()
        self.submit()
        self.status = "approved"
        self.assertIn("refused the program", self.submit(output="Sent: formalization f1.\nIt was refused at once (why)."))
        self.assertIn("already sent", self.submit())
        program = self.folder / self.name / "problem.totum.py"
        write(program, program.read_text().replace("it does not cover", "it leaves out").replace("It does not cover", "It leaves out"))
        self.approve()
        self.submit()
        self.assertEqual([s[0] for s in self.sent], ["propose", "formalize", "formalize"])

    def test_another_yes_does_not_pass_off_a_change_as_read(self):
        submit.make_review(self.folder)
        write(self.folder / self.name / "scope.txt", "Another scope.")
        submit.mark_review(self.folder)
        with self.assertRaises(SystemExit):
            submit.decide(self.folder, [self.name], "approved", "someone")

    def test_a_stop_right_after_the_page_is_written_leaves_no_older_page_to_say_yes_to(self):
        submit.make_review(self.folder)
        scope = self.folder / self.name / "scope.txt"
        first = scope.read_text()
        write(scope, "Another scope.")

        def write_then_stop(path, data):
            write(path, data)
            raise KeyboardInterrupt

        with mock.patch.object(submit, "write", write_then_stop), self.assertRaises(KeyboardInterrupt):
            submit.make_review(self.folder)
        self.assertIn("Another scope.", (self.folder / "review.md").read_text())
        write(scope, first)
        with self.assertRaises(SystemExit):
            submit.decide(self.folder, [self.name], "approved", "someone")

    def test_a_page_without_its_last_line_shows_nothing(self):
        page = submit.make_review(self.folder)
        whole = page.read_text()
        self.assertEqual(list(submit.shown_in(self.folder)), [self.name])
        for broken in ("", whole.replace("<!-- shown: {", "<!-- shown: {{"), whole[:whole.index("<!-- shown: ")], whole + "A note.\n"):
            write(page, broken)
            self.assertEqual(submit.shown_in(self.folder), {}, broken[-80:])

    def test_a_change_while_the_page_is_redrawn_is_not_passed_off_as_read(self):
        submit.make_review(self.folder)
        read = submit.read_files

        def read_then_edit(folder, name):
            files = read(folder, name)
            write(self.folder / self.name / "scope.txt", "Another scope.")
            return files

        with mock.patch.object(submit, "read_files", read_then_edit):
            submit.mark_review(self.folder)
        self.assertNotIn("Another scope.", (self.folder / "review.md").read_text())
        with self.assertRaises(SystemExit):
            submit.decide(self.folder, [self.name], "approved", "someone")

    def test_pol_gets_the_approved_copy_and_a_recovered_send_counts_for_what_was_sent(self):
        self.approve()
        self.submit()
        self.status = "approved"
        program = self.folder / self.name / "problem.totum.py"
        first = program.read_text()
        self.submit(fail="Could not send. It may not have arrived")
        write(program, first.replace("it does not cover", "it leaves out").replace("It does not cover", "It leaves out"))
        self.approve()  # another program, before what became of the first is known

        def find(attempt, files):
            self.assertEqual((files["problem.totum.py"], attempt["step"]), (first, "formalize"))
            return attempt["proposal"]
        self.assertIn("had arrived", self.submit(find=find))
        self.assertEqual(len(self.sent), 1)
        self.submit()
        self.assertEqual([s[0] for s in self.sent], ["propose", "formalize"])  # the new program is sent too
        self.assertEqual(Path(self.sent[1][2]).read_text(), program.read_text())
        self.assertNotEqual(Path(self.sent[1][2]), program)

    def test_an_imported_proposal_must_have_the_text_that_was_read(self):
        result = self.folder / f"{self.name}.result.json"
        row = json.loads(result.read_text())
        write(result, {**row, "proposal": "c-0123456789ab"})
        self.approve()
        body = (self.folder / self.name / "proposal.md").read_text()
        for there, words in (({"title": row["title"], "body": "Another text."}, "not the one the site has"), ({"title": row["title"], "body": body}, "formalize sent")):
            said = []
            submit.submit(self.folder, "m", go=True, pol=lambda step: "Sent.", look=lambda _, t=there: {"status": "approved", **t}, say=said.append)
            self.assertIn(words, said[0])

    def test_what_became_of_a_send_goes_by_its_whole_payload(self):
        pol, now = checker.pol(), "2026-12-29T12:00:00+00:00"
        body = "The claim to check:\n\n    if it holds, it holds for every sail."
        there = {"title": "Does it hold?", "body": body, "tags": ["optics", "sail"]}
        attempt = {"step": "propose", "at": now, "title": "Does it hold?", "tags": ["optics", "sail"], "topic": "physics", "proposal": None}

        def row(n, at, title="Does it hold?"):
            return {"id": f"c-{n:012x}", "title": title, "createdAt": at}

        def find(own, look=lambda _: there):
            with mock.patch.object(pol, "read_own_proposals", return_value=own):
                return submit.find_sent(attempt, {"proposal.md": body + "\n"}, look)
        soon, old = "2026-12-29T12:00:02.123Z", "2025-12-29T12:00:00Z"
        self.assertEqual(find([row(1, soon)]), "c-000000000001")
        self.assertIsNone(find([row(1, old)]))  # last year's problem with the same title
        self.assertIsNone(find([row(n, soon, "Other") for n in range(199)] + [row(0, old, "Other")]))
        for own in (None, [row(n, soon, "Other") for n in range(200)], [{"title": "Does it hold?"}]):
            with self.assertRaises(RuntimeError):
                find(own)
        for close in ({**there, "body": body.replace("    if", "if")}, {**there, "tags": ["optics"]}, {**there, "body": "Another."}):
            with self.assertRaises(RuntimeError):  # not clearly the same, and not clearly another
                find([row(1, soon)], lambda _, c=close: c)
        with self.assertRaises(RuntimeError):
            find([row(1, soon)], mock.Mock(side_effect=OSError("404")))

        files = {"problem.totum.py": "def goal():\n    return 1\n", "scope.txt": "All of it, at every angle.\n"}
        attempt = {**attempt, "step": "formalize", "proposal": "c-0123456789ab"}
        same = {"program": files["problem.totum.py"], "scope": "All of it, at every angle.", "topic": "physics", "createdAt": soon}

        def drafts(*rows):
            with mock.patch.object(pol, "read_own_formalizations", return_value=list(rows)):
                return submit.find_sent(attempt, files)
        self.assertEqual(drafts({**same, "program": "other"}, same), "c-0123456789ab")
        for other in ({**same, "program": "other"}, {**same, "program": "def goal():\n  return 1\n"}, {**same, "topic": "astronomy"}, {**same, "createdAt": old}):
            self.assertIsNone(drafts(other))
        with self.assertRaises(RuntimeError):
            drafts({**same, "program": "other", "repaired": True})

    def test_what_pol_would_refuse_is_said_before_a_send_is_recorded(self):
        scope = self.folder / self.name / "scope.txt"
        first = scope.read_text()
        write(scope, "Too short.")
        submit.make_review(self.folder)
        with self.assertRaises(SystemExit) as refused:
            submit.decide(self.folder, [self.name], "approved", "someone")
        self.assertIn("20 to 2,000", str(refused.exception))
        write(scope, first)
        self.approve()
        with mock.patch.object(checker.pol(), "problem_content", side_effect=ValueError("The text is too long.")):
            self.assertIn("cannot be sent: The text is too long", self.submit())
        self.assertEqual((self.sent, submit.load(self.folder / "sent.json").get(self.name)), ([], None))
        self.assertIn("propose sent", self.submit())

        # A send that `pol` itself refused never arrived, and only the step that was sent counts.
        attempt = {"step": "propose", "at": submit.now(), "title": "A title", "tags": [], "topic": "physics", "proposal": "c-0123456789ab"}
        files = {"proposal.md": "Short.", "problem.totum.py": "program", "scope.txt": "All of it, at every angle."}
        self.assertIsNone(submit.find_sent(attempt, files))
        drafts = [{"program": "program", "scope": files["scope.txt"], "topic": "physics", "createdAt": submit.now()}]
        with mock.patch.object(checker.pol(), "read_own_formalizations", return_value=drafts):
            self.assertEqual(submit.find_sent({**attempt, "step": "formalize"}, files), "c-0123456789ab")

    def test_a_program_broken_by_hand_cannot_be_approved(self):
        write(self.folder / self.name / "problem.totum.py", PROGRAM.replace("4 * measured_push >", "2 * measured_push >"))
        submit.make_review(self.folder)
        with self.assertRaises(SystemExit) as refused:
            submit.decide(self.folder, [self.name], "approved", "someone")
        self.assertIn("does not pass the checker", str(refused.exception))
        self.assertFalse((self.folder / "approvals.json").exists())

    def test_the_page_and_the_report_show_the_problem(self):
        page = submit.make_review(self.folder).read_text()
        self.assertIn("not decided", page)
        self.assertIn("lightsail_push_against_light_pressure", page)
        (self.folder / "calls.jsonl").write_text('{"usd": 0.02}\n{"usd": 0.03}\n')
        found = report.summary(self.folder)
        self.assertEqual((found["ready"], found["checked"], found["first_try"]), (1, 1, 1))
        self.assertAlmostEqual(found["usd_10000"], 500)
        self.assertIn("1 of 1 (100%)", report.markdown(self.folder, "deepseek-flash", "0.13.0"))


class Checker(unittest.TestCase):
    def test_a_false_goal_and_unsafe_or_lawless_programs_are_refused(self):
        lawless = PROGRAM.replace("electromagnetism.light_pressure(intensity)", "3 * areal_density * acceleration").replace(
            'electromagnetism = use("electromagnetism")\n', "")
        for program, words in ((PROGRAM.replace("4 * measured_push >", "2 * measured_push >"), "counterexample"), (lawless, "Build the goal on a law of the library"),
                               ("import os\n" + PROGRAM, "not allowed"), (PROGRAM.replace("show(", "sorry(", 1), "stated or sorry")):
            found = checker.check(program, "physics")
            self.assertFalse(found["ok"])
            self.assertIn(words, found["error"])
            self.assertNotIn("without an answer", found["error"])

    def test_words_in_comments_are_not_calls(self):
        self.assertTrue(checker.check(PROGRAM.replace("# Power of", "# As stated (in the source), power of"), "physics")["ok"])
        self.assertFalse(checker.check(PROGRAM.replace("from totum import *", "from totum import *\nfrom totum import stated as s"), "physics")["ok"])

    def test_workers_that_start_together_all_get_the_client(self):
        checker._load_pol.cache_clear()
        faults, workers = [], []

        def work():
            try:
                checker.pol().review_program(PROGRAM)
            except Exception as error:
                faults.append(error)
        for _ in range(12):
            workers.append(threading.Thread(target=work))
            workers[-1].start()
        for worker in workers:
            worker.join()
        self.assertEqual(faults, [])

    def test_the_child_never_sees_the_key(self):
        with mock.patch.dict(os.environ, DEEPSEEK_API_KEY="secret"), mock.patch.object(checker.subprocess, "Popen") as run:
            run.return_value.communicate.return_value = ('{"ok": true}', "")
            checker.check(PROGRAM, "physics")
        self.assertNotIn("DEEPSEEK_API_KEY", run.call_args.kwargs["env"])

    def test_a_check_that_takes_too_long_is_ended(self):
        self.assertIn("second", checker.check(PROGRAM, "physics", seconds=0.01)["error"])

    def test_the_sheet_has_every_law_a_goal_may_call(self):
        self.assertGreater(len(laws.names()), 100)
        for name in laws.names():
            self.assertIn(f"- {name}", laws.sheet())


class Options(unittest.TestCase):
    def test_a_number_out_of_range_is_refused_before_anything_runs(self):
        def ran(*words):
            with mock.patch.object(sys, "argv", ["harness", *words]), contextlib.redirect_stderr(io.StringIO()), \
                    mock.patch("harness.__main__.cmd_run") as run, mock.patch("harness.__main__.cmd_submit") as send:
                try:
                    main()
                except SystemExit as stop:
                    self.assertEqual(stop.code, 2)
            return run.called or send.called

        for option in ("--papers", "--claims", "--workers", "--max-usd"):
            self.assertTrue(ran("run", "b", option, "1"), option)
        for option, value in (("--papers", "0"), ("--claims", "0"), ("--claims", "-1"), ("--claims", "x"), ("--workers", "0"),
                              ("--start", "-1"), ("--max-usd", "-1"), ("--max-usd", "nan"), ("--max-usd", "inf")):
            self.assertFalse(ran("run", "b", f"{option}={value}"), f"{option} {value}")
        self.assertTrue(ran("run", "b", "--start", "0", "--max-usd", "0"))
        self.assertTrue(ran("submit", "b", "--most", "1"))
        self.assertFalse(ran("submit", "b", "--most", "0"))


class Gates(unittest.TestCase):
    def test_claims(self):
        def faults(claim):
            return gates.claim_faults(gates.tidy(claim), TEXT)
        self.assertEqual(faults(CLAIM), [])
        quantity = CLAIM["quantities"][0]
        for change in ({"laws": ["electromagnetism.magic"]}, {"laws": []}, {"topic": "biology"}, {"title": ""}, {"quantities": []},
                       {"quantities": [{**quantity, "as_written": "0.35"}]}, {"quantities": [{**quantity, "as_written": "3"}]},
                       {"quantities": [{**quantity, "low": "4e8"}]}, {"quantities": [{**quantity, "unit": "Msun"}]}):
            self.assertTrue(faults({**CLAIM, **change}), change)

    def test_quotes_survive_latex_and_json(self):
        source = ("a ray of 7.115\\text{ MeV} \\gamma from \\beta decay, with 3\\times 10^{8} counts, 90{,}000 yr and 10\\text{--}50 km, "
                  "in 2019 14 runs at \u22125.5 \u00b1 0.2 K")
        for quote, number in (("a ray of 7.115\\text{ MeV} \\gamma from", "7.115"), ("a ray of 7.115 MeV \u03b3 from \\beta decay", "7.115"),
                              ("7.115\text{ MeV} \\gamma from \beta decay", "7.115"),  # \t and \b, as JSON reads \text and \beta
                              ("with 3 \u00d7 10^8 counts", "3 \u00d7 10^8"), ("counts, 90,000 yr and", "90,000"), ("yr and 10-50 km, in", "10-50"),
                              ("50 km, in 2019 14 runs", "14"), ("14 runs at -5.5 \u00b1 0.2 K", "-5.5")):
            quote = gates.repair(quote)
            self.assertIn(gates.plain(quote), gates.plain(source), quote)
            self.assertTrue(gates.has_number(number, quote), quote)
        for number, quote in (("7.1", "a ray of 7.115 MeV"), ("115", "a ray of 7.115 MeV"), ("9", "90,000 yr"), ("", "90,000 yr"),
                              ("400", "1,400 K"), ("8", "3\\times 10^{8} W"), ("5", "at \u22125 K"),
                              ("3", "3e8 W"), ("8", "3e8 W"), ("-8", "3e-8 W"), ("3", "3 \u00d7 10^8 W"), ("10^8", "3\\times 10^{8} W"), ("2", "W m^-2"),
                              ("5", "was .5 A"), ("5e-3", "was .5e-3 A"), (".5", "was .5e-3 A")):
            self.assertFalse(gates.has_number(number, quote), number)
        for number, quote in (("300", "sample 2 300 K"), ("300", "at 300. 5 samples"), ("5", "from 1 to 5 K"), ("5", "of 1-5 K"),
                              ("3e8", "3e8 W"), (".5", "was .5 A"), ("-.5", "was -.5 A"), ("3", "3 eV"), ("300", "200, 300 K"), ("5.5 \u00b1 0.2", "5.5 \u00b1 0.2 K")):
            self.assertTrue(gates.has_number(number, quote), quote)
        for wrong, right in (("0.3 W", "0.3 \\mu W"), ("0.3 MW", "0.3 mW"), ("7 MeV from", "7 MeV \\gamma from")):
            self.assertNotIn(gates.plain(wrong), gates.plain(right))
        self.assertIn(gates.plain("so, e.g., it"), gates.plain("so,\ne.g., it"))
        self.assertEqual(gates.repair("\beta and \text and \nu and \x00 end\nnext"), "\\beta and \\text and \\nu and  end\nnext")

    def test_numbers_and_units_are_bounded(self):
        self.assertEqual([gates.number(n) for n in ("1,400", "2.5e8", "\u22123", "1e999999999", "nan", "", "1/3")],
                         [1400, 250_000_000, -3, None, None, None, None])
        self.assertEqual([laws.is_unit(u) for u in ("kg m^-2", "", "1", "Da", "Msun", "km^999999999")],
                         [True, True, True, False, False, False])
        self.assertEqual([gates.text_of(x) for x in (2.5e8, 7.1152219, 0.00012345678, 3.0, 1200.0)], ["250000000", "7.1152219", "0.00012345678", "3", "1200"])

    def test_comments_and_source(self):
        self.assertEqual(gates.program_faults(PROGRAM, URL), [])
        for old, new in ((URL, "a paper"), ("Units:", "In"), ("# Power of the light per area of the beam, in W m^-2.\n", "\n"),
                         ("Model:", "Model from Wikipedia:"), ("Goal covers:", "Goal covers: this is proved for")):
            self.assertTrue(gates.program_faults(PROGRAM.replace(old, new), URL), old)


class Sources(unittest.TestCase):
    def test_a_doi_counts_only_when_the_registry_has_the_same_title(self):
        registry = json.dumps({"message": {"title": ["A thin sail pushed by a laser"], "publisher": "A Journal"}})
        self.assertEqual(papers.confirm_doi(PAPER, lambda url: registry)["url"], URL)
        with self.assertRaises(papers.NoSource):
            papers.confirm_doi({**PAPER, "arxiv": ""}, lambda url: json.dumps({"message": {"title": ["Another work"]}}))

    def test_a_registry_that_is_down_says_nothing_about_a_paper(self):
        def answer(code):
            def fetch(url):
                raise urllib.error.HTTPError(url, code, "", {}, None)
            return fetch
        with self.assertRaises(papers.NoSource):
            papers.confirm_doi(PAPER, answer(404))
        for fetch in (answer(503), answer(429), lambda url: "<html>busy</html>"):
            with self.assertRaises(OSError):
                papers.confirm_doi(PAPER, fetch)
            with self.assertRaises(OSError):
                papers.confirm_link(URL, fetch)

    def test_the_text_keeps_formulas_and_drops_people_and_references(self):
        page = ('<nav>menu</nav><article><h1>Sail</h1><div class="ltx_authors">A. Person a@b.org</div><p>It took <math alttext="3\\times 10^{8}">'
                '<mn>3</mn></math> W<br>in all.</p><section class="ltx_bibliography"><p>[1] Ref</p></section><p>End</p></article>')
        self.assertEqual(papers.text_of(page), "Sail\nIt took 3\\times 10^{8} W\nin all.\nEnd")

    def test_measured_papers_come_before_software(self):
        measured = {"title": "A sail", "abstract": "It was 200 nm thick and moved at 3 m s^-1 under 5 W.", "journal_doi": ""}
        software = {**measured, "title": "A machine learning pipeline for sails"}
        self.assertGreater(papers.worth(measured), papers.worth(software))
        self.assertGreater(papers.worth({**measured, "journal_doi": "10.1/x"}), papers.worth(measured))

    def test_a_tag_that_is_never_closed_does_not_lose_the_page(self):
        page = '<nav><ul><li>a<li>b</ul></nav><article><p>One<p>Two <math alttext="x"><mi>x<mi>y</math> three</article><p>Footer'
        self.assertEqual(papers.text_of(page), "One\nTwo x three")

    def test_source_links(self):
        self.assertEqual(source_in("see https://doi.org/10.1103/PhysRevD.94.122003."), "https://doi.org/10.1103/PhysRevD.94.122003")
        self.assertEqual(source_in("https://arxiv.org/abs/0911.5184, by"), "https://doi.org/10.48550/arXiv.0911.5184")
        self.assertEqual(source_in("(doi:10.1016/0370-2693(91)91641-8)."), "https://doi.org/10.1016/0370-2693(91)91641-8")
        self.assertEqual(source_in("**10.1103/PhysRevD.94.122003**"), "https://doi.org/10.1103/PhysRevD.94.122003")
        self.assertEqual(source_in("https://arxiv.org/abs/hep-th/9901001v2"), "https://doi.org/10.48550/arXiv.hep-th/9901001")
        self.assertIsNone(source_in("https://en.wikipedia.org/wiki/Sail"))

    def test_the_site_is_the_one_that_pol_sends_to(self):
        asked = []
        with mock.patch.dict(os.environ, POL_API="http://127.0.0.1:8765/"):
            site.proposal("c-0123456789ab", lambda url: asked.append(url) or "{}")
        self.assertEqual(asked, ["http://127.0.0.1:8765/api/problems/proposed/c-0123456789ab"])

    def test_titles_stop_when_a_list_pays_no_attention_to_offset(self):
        page = json.dumps({"problems": [{"id": f"p{n}", "title": f"T{n}"} for n in range(300)]})
        self.assertEqual(len(site.titles(lambda url: page)), 300)


class Money(Folder):
    USAGE = {"prompt_cache_hit_tokens": 1_000_000, "prompt_cache_miss_tokens": 1_000_000, "completion_tokens": 1_000_000}

    def test_a_key_with_a_line_break_is_refused_and_not_shown(self):
        self.folder.mkdir()
        file = self.folder / "key"
        file.write_text("sk-secret\nsecond line\n")
        with mock.patch.dict(os.environ, {"DEEPSEEK_API_KEY_FILE": str(file)}, clear=True), self.assertRaises(deepseek.ModelError) as refused:
            deepseek.read_key()
        self.assertNotIn("sk-secret", str(refused.exception))

    def test_a_cut_off_line_of_the_ledger_is_left_out(self):
        self.folder.mkdir()
        ledger = self.folder / "calls.jsonl"
        ledger.write_text('{"usd": 0.5}\n{"usd": 0.')
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual([c["usd"] for c in deepseek.read_ledger(ledger)], [0.5])
            with mock.patch.dict(os.environ, DEEPSEEK_API_KEY="k"):
                model = deepseek.DeepSeek(ledger=ledger)
            reply = {"choices": [{"message": {"content": "{}"}}], "usage": self.USAGE}
            with mock.patch.object(model, "_post", return_value=reply):
                model.ask([], stage="find")
            self.assertEqual(len(deepseek.read_ledger(ledger)), 2)  # the new line does not hang on the broken one

    def test_cost_at_both_rates(self):
        night, peak = datetime.datetime(2026, 12, 29, 18), datetime.datetime(2026, 12, 29, 7)
        self.assertAlmostEqual(deepseek.cost("deepseek-flash", self.USAGE, night), 0.753)
        self.assertAlmostEqual(deepseek.cost("deepseek-flash", self.USAGE, peak), 1.506)
        self.assertFalse(deepseek.is_peak(datetime.datetime(2026, 12, 27, 7)))  # a Sunday

    def test_the_budget_holds_across_runs_and_blank_replies_are_asked_again(self):
        def reply(text):
            return io.BytesIO(json.dumps({"choices": [{"message": {"content": text}}], "usage": self.USAGE}).encode())

        def answer(reply):
            if isinstance(reply, Exception):
                raise reply
            return contextlib.closing(reply)
        ledger = self.folder / "calls.jsonl"
        with mock.patch.dict(os.environ, DEEPSEEK_API_KEY="secret"), \
                mock.patch("urllib.request.urlopen", side_effect=lambda *a, **k: answer(next(replies))):
            replies = iter([reply("   "), reply('{"a": 1}')])
            found, _, records = deepseek.DeepSeek(max_usd=5, ledger=ledger).ask([], stage="find")
            self.assertEqual((found, len(records)), ({"a": 1}, 2))
            again = deepseek.DeepSeek(max_usd=1, ledger=ledger)
            with self.assertRaises(deepseek.Stop):
                again.ask([], stage="find")
            replies = iter([urllib.error.HTTPError("", 402, "", {}, io.BytesIO(b"no balance"))])
            with self.assertRaises(deepseek.Stop):
                deepseek.DeepSeek().ask([], stage="find")
        self.assertNotIn("secret", ledger.read_text())
        self.assertAlmostEqual(report.spent(self.folder), again.spent)


if __name__ == "__main__":
    unittest.main()
