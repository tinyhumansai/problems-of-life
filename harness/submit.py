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


def fingerprint(folder: Path, name: str, row: dict) -> str:
    text = json.dumps([row["title"], row["topic"], row.get("tags"),
                       *((folder / name / f).read_text(encoding="utf-8") for f in FILES)])
    return hashlib.sha256(text.encode()).hexdigest()


def text_print(folder: Path, name: str, row: dict) -> str:
    """The text that a proposal was sent with. Its program must never go to another text."""
    return hashlib.sha256((row["title"] + "\n" + (folder / name / "proposal.md").read_text(encoding="utf-8")).encode()).hexdigest()


def make_review(folder: Path) -> Path:
    """Write review.md, and remember exactly which files it shows: a yes counts for those only."""
    write(folder / "review.md", review_page(folder))
    write(folder / "reviewed.json", {name: fingerprint(folder, name, row) for name, row in ready(folder).items()})
    return folder / "review.md"


def review_page(folder: Path) -> str:
    """One page with every ready problem: what a person reads before the yes."""
    decided = load(folder / "approvals.json")
    out = [f"# Batch {folder.name}: problems to approve", "",
           "For each one: is the claim worth asking, does the program say the same, and are the numbers in the source?", "",
           f"    python -m harness approve {folder.name} <id> [<id> ...] --by <your GitHub handle>",
           f"    python -m harness reject {folder.name} <id> --by <your GitHub handle> --why \"...\"", ""]
    for name, row in ready(folder).items():
        mark = decided.get(name, {}).get("decision", "not decided")
        body, program, scope = ((folder / name / f).read_text(encoding="utf-8").strip() for f in FILES)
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
    decided, shown = load(path), load(folder / "reviewed.json")
    for name in names:
        if name not in rows:
            raise SystemExit(f"{name} is not a ready problem of this batch. Nothing was recorded.")
        if decision == "approved":
            if shown.get(name) != fingerprint(folder, name, rows[name]):
                raise SystemExit(f"{name} is not as review.md shows it. Run `report {folder.name}`, read it again, and then approve it. "
                                 "Nothing was recorded.")
            found = checker.check((folder / name / "problem.totum.py").read_text(encoding="utf-8"), rows[name]["topic"])
            if not found["ok"]:
                raise SystemExit(f"{name} does not pass the checker: {found['error']} Nothing was recorded.")
        decided[name] = {"decision": decision, "by": by, "at": now(), "why": why, "sha256": fingerprint(folder, name, rows[name])}
    write(path, decided)


def run_pol(arguments: list[str]) -> str:
    try:
        done = subprocess.run([sys.executable, str(laws.REPO / "cli/pol.py"), *arguments], capture_output=True, text=True, timeout=180)
    except subprocess.TimeoutExpired:
        raise RuntimeError("pol took over 180 seconds. It may not have arrived.") from None
    if done.returncode:
        raise RuntimeError((done.stdout + done.stderr).strip()[-600:])
    return done.stdout


def find_sent(title: str, proposal: str | None, since: str) -> str | None:
    """What the site has from this person of a send whose reply was lost: the proposal's id, or None when it has nothing.
    Raises RuntimeError when the site cannot be asked."""
    pol = checker.pol()
    try:
        if proposal is None:
            own = pol.read_own_proposals()
            if own is None:
                raise RuntimeError("your proposals could not be read")
            return next((r["id"] for r in own if r.get("title") == title and site.ID.fullmatch(str(r.get("id")))), None)
        start = datetime.datetime.fromisoformat(since) - datetime.timedelta(minutes=2)
        drafts = [str(d.get("createdAt") or "") for d in pol.read_own_formalizations(proposal)]
        return proposal if any(datetime.datetime.fromisoformat(d) >= start for d in drafts if d) else None
    except (pol.Failure, ValueError, TypeError) as error:
        raise RuntimeError(str(error)) from None


def submit(folder: Path, model: str, *, go: bool = False, most: int | None = None, pol=run_pol, look=site.proposal,
           find=find_sent, say=print) -> None:
    rows, decided, path = ready(folder), load(folder / "approvals.json"), folder / "sent.json"
    sent = load(path)
    labels = ["--agent", "pol-harness", "--model", model]
    acted = 0
    for name, row in rows.items():
        yes, state = decided.get(name, {}), sent.setdefault(name, {})
        proposal = state.get("proposal") or row.get("proposal")
        if yes.get("decision") != "approved":
            say(f"{name}: skipped, no yes from a person")
            continue
        if yes["sha256"] != fingerprint(folder, name, row):
            say(f"{name}: skipped, the files changed after the yes; approve it again")
            continue
        if state.get("formalized") and state.get("sha256") == yes["sha256"]:
            say(f"{name}: already sent as {proposal}" + (f", and refused: {state['refused']}" if state.get("refused") else ""))
            continue
        if state.get("text") and state.get("proposal") and state["text"] != text_print(folder, name, row):
            say(f"{name}: skipped, its text is not the one that was sent as {proposal}")
            continue
        if most is not None and acted >= most:
            say(f"{name}: left for the next run (--most {most})")
            continue
        if state.get("sending"):
            if not go:
                say(f"{name}: a send at {state['sending']} did not finish; --go asks the site for it first")
                continue
            try:
                found = find(row["title"], proposal, state["sending"])
            except RuntimeError as error:
                say(f"{name}: skipped, a send at {state['sending']} did not finish and the site could not be asked: {error}")
                continue
            if found and proposal:
                state.update(formalized=state["sending"], sha256=yes["sha256"])
            elif found:
                state.update(proposal=found, proposed=state["sending"])
            state.pop("sending")
            write(path, sent)
            say(f"{name}: the send that did not finish " + (f"had arrived, as {found}" if found else "had not arrived"))
            if found:
                continue
        place = folder / name
        if proposal:
            if go or state.get("proposal"):
                try:
                    status = look(proposal).get("status")
                except (OSError, ValueError) as error:  # a rejected proposal is a 404 for everyone but its author
                    status = f"rejected, or it cannot be read now ({error}); see: pol proposals {proposal}"
                if status != "approved":
                    say(f"{name}: {proposal} is {status}. Its program is sent once the text is approved")
                    continue
            step = ["formalize", proposal, str(place / "problem.totum.py"), "--scope", (place / "scope.txt").read_text(encoding="utf-8"),
                    "--topic", row["topic"], *labels]
        else:
            step = ["propose", "--title", row["title"], "--body-file", str(place / "proposal.md"),
                    *(x for t in row.get("tags") or [] for x in ("--tag", t)), *labels]
        acted += 1
        if not go:
            say(f"{name}: would run pol {step[0]} ({row['title'][:70]})")
            continue
        state["sending"] = now()
        if step[0] == "propose":
            state["text"] = text_print(folder, name, row)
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
        state.pop("sending"), state.pop("error", None), state.pop("refused", None)
        if step[0] == "propose":
            state.update(proposal=found.group(), proposed=now())
        else:
            state.update(proposal=proposal, formalized=now(), sha256=yes["sha256"])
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
