"""A person's yes or no for each problem of a batch, and the sending of what was approved.

A yes is for the exact files that were read: a file that changes afterwards needs a new yes. Sending goes through `pol`,
so each problem enters the site's normal queue: its text is screened first, and its program is sent once the text is
approved. Run `submit --go` again later for that second half.

Nothing is sent twice. Before each send its state is saved as "sending". When a reply is lost, the next run asks the site
what it has from this person, and only sends again when it is not there.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

from . import checker, laws, site
from .pipeline import write
from .report import results

FILES = ("proposal.md", "problem.totum.py", "scope.txt")
# What `pol` says when the server answered no, so that nothing was stored. Any other failure may have been a lost reply.
REFUSED = ("The server refused", "Not sent", "No GitHub handle", "There is no private key", "is not a GitHub handle")


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def now() -> str:
    return datetime.datetime.now(datetime.UTC).isoformat(timespec="seconds")


def ready(folder: Path) -> dict[str, dict]:
    return {f"{r['key']}/{r['part']}": r for r in results(folder) if r["status"] == "ready"}


def read_files(folder: Path, name: str) -> dict[str, str]:
    """The files of a problem, read once: what is shown, checked, approved and sent is this copy and not the live files."""
    return {f: (folder / name / f).read_text(encoding="utf-8") for f in FILES}


def fingerprint(row: dict, files: dict[str, str]) -> str:
    text = json.dumps([row["title"], row["topic"], row.get("tags"), *(files[f] for f in FILES)])
    return hashlib.sha256(text.encode()).hexdigest()


def text_print(title: str, body: str) -> str:
    """The text of a proposal. A program must never go to another text than the one it was approved with."""
    return hashlib.sha256(f"{title.strip()}\n{body.strip()}".replace("\r\n", "\n").encode()).hexdigest()


def fault(row: dict, files: dict[str, str], *steps: str) -> str | None:
    """Why `pol` would refuse these files at one of the steps before it sends anything, or None. It is asked before a send is
    recorded, as a send that cannot start must not look like one whose reply was lost."""
    try:
        if "propose" in steps:
            checker.pol().problem_content(row["title"], files["proposal.md"], row.get("tags") or [])
        if "formalize" in steps:
            checker.pol().formalization_content(files["problem.totum.py"], files["scope.txt"], row["topic"])
    except ValueError as error:
        return str(error)
    return None


def snapshot(folder: Path) -> tuple[dict[str, dict], dict[str, dict[str, str]]]:
    """Every ready problem and its files, read once."""
    rows = ready(folder)
    return rows, {name: read_files(folder, name) for name in rows}


def make_review(folder: Path, taken=None) -> Path:
    """Write review.md. Its last line says exactly which files it shows, as a yes counts for those only. It is in the page and
    not in a file of its own, so that the two can never be of different moments."""
    rows, files = taken or snapshot(folder)
    prints = json.dumps({name: fingerprint(row, files[name]) for name, row in rows.items()})
    write(folder / "review.md", f"{review_page(folder, rows, files)}\n<!-- shown: {prints} -->\n")
    return folder / "review.md"


def shown_in(folder: Path) -> dict[str, str]:
    """The fingerprint of each problem as review.md shows it. Nothing counts as shown when there is no page or its last line is gone."""
    page = folder / "review.md"
    last = page.read_text(encoding="utf-8", errors="replace").rstrip().rsplit("\n", 1)[-1] if page.exists() else ""
    line = re.fullmatch(r"<!-- shown: (\{.*\}) -->", last)
    try:
        return json.loads(line[1]) if line else {}
    except ValueError:
        return {}


def mark_review(folder: Path) -> None:
    """Put new decisions on the page. When a file changed since the page was made it stays as it is: redrawing it would pass
    off a change that nobody has read as shown. The page is drawn from the same copy that was compared, for the same reason."""
    rows, files = taken = snapshot(folder)
    shown = shown_in(folder)
    if all(shown.get(name) == fingerprint(row, files[name]) for name, row in rows.items()):
        make_review(folder, taken)


def review_page(folder: Path, rows: dict[str, dict], files: dict[str, dict[str, str]]) -> str:
    """One page with every ready problem: what a person reads before the yes."""
    decided = load(folder / "approvals.json")
    out = [f"# Batch {folder.name}: problems to approve", "",
           "For each one: is the claim worth asking, does the program say the same, and are the numbers in the source?", "",
           f"    python -m harness approve {folder.name} <id> [<id> ...] --by <your GitHub handle>",
           f"    python -m harness reject {folder.name} <id> --by <your GitHub handle> --why \"...\"", ""]
    for name, row in rows.items():
        mark = decided.get(name, {}).get("decision", "not decided")
        body, program, scope = (files[name][f].strip() for f in FILES)
        notes = [f"- Reviewer's note: {n}" for n in row.get("notes") or []]
        notes += [f"- Compare: {n}" for n in row.get("compare") or []]
        expected = [f"- The model expects (not sent): {row['expected']}"] if row.get("expected") else []
        out += [f"## {name}: {row['title']}", "",
                f"Decision: **{mark}**. Topic {row['topic']}, laws {', '.join(row['laws'])}, fidelity {row['fidelity']}, "
                f"interest {row['interest']} of 5, check {row['check_seconds']} s.", "", *expected, *notes, "", body, "",
                f"Scope: {scope}", "", "```python", program, "```", ""]
    return "\n".join(out)


def decide(folder: Path, names: list[str], decision: str, by: str, why: str = "") -> None:
    """Record a person's decision. A program is checked again before a yes, as it may have been edited by hand."""
    rows, path = ready(folder), folder / "approvals.json"
    decided, shown = load(path), shown_in(folder)
    for name in names:
        if name not in rows:
            raise SystemExit(f"{name} is not a ready problem of this batch. Nothing was recorded.")
        files = read_files(folder, name)
        if decision == "approved":
            if shown.get(name) != fingerprint(rows[name], files):
                raise SystemExit(f"{name} is not as review.md shows it. Run `report {folder.name}`, read it again, and then approve it. "
                                 "Nothing was recorded.")
            wrong = fault(rows[name], files, "formalize", *([] if rows[name].get("proposal") else ["propose"]))
            if wrong:
                raise SystemExit(f"{name} cannot be sent: {wrong} Nothing was recorded.")
            found = checker.check(files["problem.totum.py"], rows[name]["topic"])
            if not found["ok"]:
                raise SystemExit(f"{name} does not pass the checker: {found['error']} Nothing was recorded.")
        decided[name] = {"decision": decision, "by": by, "at": now(), "why": why, "sha256": fingerprint(rows[name], files)}
    write(path, decided)


def run_pol(arguments: list[str]) -> str:
    try:
        done = subprocess.run([sys.executable, str(laws.REPO / "cli/pol.py"), *arguments], capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        raise RuntimeError("pol took over 180 seconds. It may not have arrived.") from None
    if done.returncode:
        raise RuntimeError((done.stdout + done.stderr).strip()[-600:])
    return done.stdout


def when(text) -> datetime.datetime:
    at = datetime.datetime.fromisoformat(str(text))
    return at if at.tzinfo else at.replace(tzinfo=datetime.UTC)


def find_sent(attempt: dict, files: dict[str, str], look=site.proposal) -> str | None:
    """What the site has of a send whose reply was lost: the proposal's id, or None when it surely has nothing.

    A match is the whole payload as `pol` builds it, sent by this person in this time, so sending it again could only make a
    second copy. Anything close to it but not the same raises RuntimeError: then a person has to look."""
    pol = checker.pol()
    if fault(attempt, files, attempt["step"]):
        return None  # `pol` refuses these before it sends anything
    start = when(attempt["at"]) - datetime.timedelta(minutes=15)  # the two clocks may differ, and pol allows this much
    try:
        if attempt["step"] == "propose":
            own = pol.read_own_proposals()
            if own is None:
                raise RuntimeError("your proposals could not be read")
            sent = pol.problem_content(attempt["title"], files["proposal.md"], attempt["tags"])
            for row in own:
                if when(row["createdAt"]) >= start and str(row.get("title")).strip() == attempt["title"].strip():
                    try:
                        there = look(row["id"])
                        same = pol.problem_content(there["title"], there["body"].replace("\r\n", "\n"), there.get("tags") or []) == sent
                    except (OSError, ValueError):
                        same = False
                    if same:
                        return row["id"]
                    raise RuntimeError(f"{row['id']} has the same title, and its text or tags differ or cannot be read; see: pol proposals")
            if len(own) >= 200 and when(own[-1]["createdAt"]) >= start:
                raise RuntimeError("the site lists only your newest 200 proposals, and this one may be older")
            return None
        drafts = [d for d in pol.read_own_formalizations(attempt["proposal"]) if when(d["createdAt"]) >= start]
        sent = (files["problem.totum.py"], files["scope.txt"].strip(), attempt["topic"])
        if any((str(d.get("program")).replace("\r\n", "\n"), str(d.get("scope")).strip(), d.get("topic")) == sent for d in drafts):
            return attempt["proposal"]
        if any(d.get("repaired") for d in drafts):
            raise RuntimeError("the site rewrote a draft that may be this one; see: pol formalizations " + attempt["proposal"])
        if len(drafts) >= 50:
            raise RuntimeError("the site lists only your newest 50 drafts, and this one may be older")
        return None
    except (pol.Failure, ValueError, TypeError, KeyError, AttributeError) as error:
        raise RuntimeError(f"{type(error).__name__}: {error}") from None


def submit(folder: Path, model: str, *, go: bool = False, most: int | None = None, pol=run_pol, look=site.proposal,
           find=find_sent, say=print) -> None:
    rows, decided, path = ready(folder), load(folder / "approvals.json"), folder / "sent.json"
    sent = load(path)
    labels = ["--agent", "pol-harness", "--model", model]
    acted = 0
    for name, row in rows.items():
        yes, state, files = decided.get(name, {}), sent.setdefault(name, {}), read_files(folder, name)
        proposal, text = state.get("proposal") or row.get("proposal"), text_print(row["title"], files["proposal.md"])
        copy = folder / ".sending" / name  # exactly what is sent: `pol` reads it from here, and so does the search after a lost reply
        if yes.get("decision") != "approved":
            say(f"{name}: skipped, no yes from a person")
            continue
        if yes["sha256"] != fingerprint(row, files):
            say(f"{name}: skipped, the files changed after the yes; approve it again")
            continue
        if state.get("formalized") and state.get("sha256") == yes["sha256"]:
            say(f"{name}: already sent as {proposal}" + (f", and refused: {state['refused']}" if state.get("refused") else ""))
            continue
        attempt = state.get("sending")
        if attempt:
            if not go:
                say(f"{name}: a send at {attempt['at']} did not finish; --go asks the site for it first")
                continue
            try:
                found = find(attempt, read_files(folder / ".sending", name))
            except (RuntimeError, OSError) as error:
                say(f"{name}: skipped, a send at {attempt['at']} did not finish, and what became of it is not clear: {error}")
                continue
            del state["sending"]
            if found:
                for old in ("error", "refused"):
                    state.pop(old, None)
                state["proposal"] = found
                state |= ({"text": attempt["text"], "proposed": attempt["at"]} if attempt["step"] == "propose"
                          else {"sha256": attempt["sha256"], "formalized": attempt["at"]})
            write(path, sent)
            say(f"{name}: the {attempt['step']} that did not finish " + (f"had arrived, as {found}" if found else "had not arrived"))
            if found:
                continue
        if most is not None and acted >= most:
            say(f"{name}: left for the next run (--most {most})")
            continue
        if state.get("proposal") and state.get("text", text) != text:
            say(f"{name}: skipped, its text is not the one that was sent as {proposal}")
            continue
        if proposal:
            if go or state.get("proposal"):
                try:
                    there = look(proposal)
                    status = there.get("status")
                except (OSError, ValueError) as error:  # a rejected proposal is a 404 for everyone but its author
                    there, status = {}, f"rejected, or it cannot be read now ({error}); see: pol proposals {proposal}"
                if status != "approved":
                    say(f"{name}: {proposal} is {status}. Its program is sent once the text is approved")
                    continue
                if "text" not in state and text_print(str(there.get("title")), str(there.get("body"))) != text:
                    say(f"{name}: skipped, its text is not the one the site has as {proposal}")
                    continue
            step = ["formalize", proposal, str(copy / "problem.totum.py"), "--scope", files["scope.txt"], "--topic", row["topic"], *labels]
        else:
            step = ["propose", "--title", row["title"], "--body-file", str(copy / "proposal.md"),
                    *(x for t in row.get("tags") or [] for x in ("--tag", t)), *labels]
        wrong = fault(row, files, "formalize", *([] if proposal else ["propose"]))
        if wrong:
            say(f"{name}: skipped, it cannot be sent: {wrong} Change it, run `report {folder.name}` and approve it again")
            continue
        acted += 1
        if not go:
            say(f"{name}: would run pol {step[0]} ({row['title'][:70]})")
            continue
        for file, content in files.items():
            write(copy / file, content)
        state["sending"] = {"step": step[0], "at": now(), "proposal": proposal, "title": row["title"], "tags": row.get("tags") or [],
                            "topic": row["topic"], "text": text, "sha256": yes["sha256"]}
        write(path, sent)
        try:
            output = pol(step)
        except RuntimeError as error:
            state["error"] = str(error)
            if any(words in str(error) for words in REFUSED):
                del state["sending"]
            write(path, sent)
            say(f"{name}: not sent: {error}")
            if "Try again" in str(error):  # the hourly limit: the rest would be refused too
                say("Stopped: the site asks to wait. Run the same command again later.")
                break
            continue
        found = site.ID.search(output)
        if step[0] == "propose" and not found:
            say(f"{name}: sent, but the reply has no id. The next run looks for it.")
            continue
        for old in ("sending", "error", "refused"):
            state.pop(old, None)
        if step[0] == "propose":
            state.update(proposal=found.group(), text=text, proposed=now())
        else:
            state.update(proposal=proposal, text=text, sha256=yes["sha256"], formalized=now())
            if "It was refused at once" in output:
                state["refused"] = " ".join(output.split())[:600]
        write(path, sent)
        say(f"{name}: {step[0]} sent, {state['proposal']}" + (", but the site refused the program" if state.get("refused") else ""))
    if not go:
        say("Dry run: nothing was sent. Add --go to send.")


def follow(folder: Path, look=site.proposal, say=print) -> dict[str, int]:
    """Where each sent problem is on the site now. Reads only."""
    counts: dict[str, int] = {}
    for name, state in load(folder / "sent.json").items():
        if not state.get("proposal"):
            continue
        try:
            row = look(state["proposal"])
            where = "published" if row.get("formalProblemId") else f"text {row.get('status')}" + (
                ", program sent" if state.get("formalized") else "")
        except (OSError, ValueError):
            where = "rejected or not public"
        counts[where] = counts.get(where, 0) + 1
        say(f"{name}: {state['proposal']} {where}")
    say("Total: " + (", ".join(f"{n} {where}" for where, n in counts.items()) or "nothing was sent"))
    return counts
