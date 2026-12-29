"""python -m harness <command>: see README.md."""

from __future__ import annotations

import argparse
import contextlib
import fcntl
import hashlib
import json
import os
import re
import sys
from pathlib import Path

from . import checker, laws, papers, prompts, report, site, submit
from .deepseek import PRICES, DeepSeek, ModelError
from .pipeline import Batch, source_in, write

# Outside the repository: it holds the texts of papers, what was paid for, and the record of what was sent.
BATCHES = Path(os.environ.get("POL_HARNESS_HOME") or Path.home() / ".pol-harness").expanduser() / "batches"
OWN = (".json", ".jsonl", ".md", ".tmp")  # what a batch calls its own files, next to a folder for each source
NAME = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]{0,80}")


def batch_folder(name: str) -> Path:
    if not NAME.fullmatch(name):
        raise SystemExit(f"{name!r} is not a batch name: use letters, digits, dots, dashes and underscores.")
    return BATCHES / name


@contextlib.contextmanager
def alone(folder: Path):
    """One command at a time works on a batch: two would pay twice or send twice."""
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / ".lock").open("w") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit(f"Another command is working on the batch {folder.name}.") from None
        yield


def finished(folder: Path) -> set[str]:
    """The sources a batch is done with: every claim has a result, and none ended in an error."""
    return {p.parent.name for p in folder.glob("*/finished.json")}


def elsewhere(folder: Path) -> set[str]:
    """Papers that another batch has read."""
    return {p.name for other in BATCHES.glob("*") if other != folder for p in other.glob("*") if p.is_dir()}


def read_statements(path: Path) -> list[dict]:
    """A JSON file with a list of {"title", "body"} and maybe "key", "source", "field" and "tags"."""
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
        items = [{**i, "title": str(i["title"]), "body": str(i["body"]),
                  "key": str(i.get("key") or "s-" + hashlib.sha256(f"{i['title']}\n{i['body']}".encode()).hexdigest()[:12]),
                  "source": source_in(str(i.get("source") or "")) or source_in(str(i["body"]))} for i in rows]
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as error:
        raise SystemExit(f"{path} is not a JSON list of problems with a title and a body: {error!r}") from None
    keys = [i["key"] for i in items]
    # A Mac takes A and a for the same file.
    if len({k.lower() for k in keys}) < len(keys) or not all(NAME.fullmatch(k) and not k.lower().endswith(OWN) for k in keys):
        raise SystemExit(f"{path}: each key must be different, of letters, digits, dots, dashes and underscores, and must not end "
                         f"in {', '.join(OWN)}.")
    return items


def read_proposals(ids: list[str]) -> list[dict]:
    items = []
    for one in ids:
        try:
            items.append(site.as_statement(one))
        except (OSError, ValueError) as error:
            print(f"Left out {one}: {error}")
    return items


def choose(args, seen: set[str]) -> list[dict]:
    """The papers of a new batch, shared out over the fields."""
    items = []
    for n, field in enumerate(args.fields):
        most = args.papers // len(args.fields) + (n < args.papers % len(args.fields))
        found = papers.find(field, most, skip=seen, start=args.start, query=args.query) if most else []
        if len(found) < most:
            print(f"arXiv gave only {len(found)} of {most} papers for {field}.")
        seen = seen | {p["key"] for p in found}
        items += found
    return items


def claims_of(name: str, before: dict, asked: int | None) -> int:
    """How many claims a batch takes from a paper: the same in every run, or a claim that broke off could be left out for good."""
    began = before.get("claims", asked) if before else asked or 1
    if began is None:  # a batch from before the number was saved: a guess could leave claims out
        raise SystemExit(f"The batch {name} does not say how many claims it takes from a paper. Give the --claims it was started with (1 if none was given).")
    if asked not in (None, began):
        raise SystemExit(f"The batch {name} was started with --claims {began}. Use another name for --claims {asked}.")
    return began


def cmd_run(args) -> None:
    checker.require_pin()
    folder = batch_folder(args.batch)
    with alone(folder):  # before the money already spent is read, as another run may be adding to it
        before = submit.load(folder / "batch.json")
        if before and before["model"] != args.model:
            raise SystemExit(f"The batch {args.batch} was started with {before['model']}. Use another name for {args.model}.")
        args.claims = claims_of(args.batch, before, args.claims)
        try:
            model = DeepSeek(args.model, max_usd=args.max_usd, ledger=folder / "calls.jsonl")
        except ModelError as error:
            raise SystemExit(str(error))
        run(args, folder, model)
        cmd_report(args)


def run(args, folder: Path, model: DeepSeek) -> None:
    done = finished(folder)
    titles = [r["title"] for r in report.results(folder) if r["status"] == "ready"] + ([] if args.offline else site.titles())
    batch = Batch(folder, model, claims=args.claims, titles=titles)
    listed = folder / "sources.json"
    if args.statements or args.proposals:
        items = read_statements(args.statements) if args.statements else read_proposals(args.proposals)
        work = batch.statement
    else:
        work = batch.paper
        if listed.exists():  # a second run goes on with the same papers
            items = json.loads(listed.read_text(encoding="utf-8"))
            print(f"This batch goes on with the {len(items)} papers it began with. For others, start a batch with another name.")
        else:
            items = choose(args, elsewhere(folder))
            if not items:  # arXiv sometimes answers with an empty list
                raise SystemExit("arXiv gave no papers. Try again in a minute, or change --query, --fields or --start.")
            write(listed, items)
    items = [i for i in items if i["key"] not in done]
    write(folder / "batch.json", {"model": args.model, "claims": args.claims, "totum": laws.pinned(), "prompts": prompts.VERSION, "laws": len(laws.names())})
    print(f"{len(items)} sources to do, {len(done)} done before. Folder: {folder}")
    batch.run(items, work, workers=args.workers)


def cmd_report(args) -> None:
    folder = existing(args.batch)
    about = json.loads((folder / "batch.json").read_text(encoding="utf-8"))
    text = report.markdown(folder, about["model"], about["totum"])
    write(folder / "report.md", text)
    print(f"\n{text}\nTo read before approving: {submit.make_review(folder)}")


def existing(name: str) -> Path:
    folder = batch_folder(name)
    if not (folder / "batch.json").exists():
        raise SystemExit(f"There is no batch {name} in {BATCHES}.")
    return folder


def cmd_papers(args) -> None:
    for p in choose(args, elsewhere(BATCHES)):
        print(f"{p['field']:<13} {p['arxiv']:<12} {'journal' if p['journal_doi'] else 'arXiv':<8} {p['title'][:90]}")


def cmd_decide(args) -> None:
    folder = existing(args.batch)
    with alone(folder):
        submit.decide(folder, args.ids, args.decision, args.by, getattr(args, "why", ""))
        submit.mark_review(folder)
    print(f"{args.decision}: {', '.join(args.ids)}")


def cmd_submit(args) -> None:
    folder = existing(args.batch)
    about = json.loads((folder / "batch.json").read_text(encoding="utf-8"))
    with alone(folder):
        submit.submit(folder, about["model"], go=args.go, most=args.most)


def cmd_follow(args) -> None:
    submit.follow(existing(args.batch))


def cmd_check(args) -> None:
    checker.require_pin()
    found = checker.check(args.program.read_text(encoding="utf-8"), args.topic)
    print(json.dumps(found, indent=1))
    raise SystemExit(0 if found["ok"] else 1)


def number(kind, least):
    """Reads an option that is a number of at least `least`. `nan` is refused too: as a limit it would stop nothing."""
    def read(text: str):
        value = kind(text)
        if not least <= value < float("inf"):
            raise argparse.ArgumentTypeError(f"{text} is not a number of {least} or more")
        return value
    read.__name__ = kind.__name__  # argparse names it when the text is no number at all
    return read


def main() -> None:
    parser = argparse.ArgumentParser(prog="python -m harness", description="Turn papers into formalized problems.")
    commands = parser.add_subparsers(required=True)

    def add(name, function, help):
        command = commands.add_parser(name, help=help)
        command.set_defaults(function=function)
        return command

    def add_search(command, most):
        command.add_argument("--papers", type=number(int, 1), default=most)
        command.add_argument("--fields", nargs="+", choices=papers.FIELDS, default=list(papers.FIELDS))
        command.add_argument("--query", default="", help="words every paper must have")
        command.add_argument("--start", type=number(int, 0), default=0, help="skip this many of the newest papers of each field")

    run = add("run", cmd_run, "read sources, write problems, check them; run it again to go on")
    run.add_argument("batch", help="a name for the batch")
    add_search(run, 8)
    kind = run.add_mutually_exclusive_group()
    kind.add_argument("--statements", type=Path, help="a JSON file of problems that already have a text")
    kind.add_argument("--proposals", nargs="+", metavar="c-ID", help="approved proposals of the site that wait for a program")
    run.add_argument("--claims", type=number(int, 1), help="the most problems to take from one paper (1); a batch keeps the number it began with")
    run.add_argument("--model", choices=PRICES, default="deepseek-flash")
    run.add_argument("--max-usd", type=number(float, 0), default=2.0, help="stop starting calls once the batch has cost this much")
    run.add_argument("--workers", type=number(int, 1), default=8)
    run.add_argument("--offline", action="store_true", help="do not compare titles with the site")
    add_search(add("papers", cmd_papers, "list the papers a new batch would read; costs nothing"), 8)
    add("report", cmd_report, "the pass rate and the cost").add_argument("batch")
    for name, decision in (("approve", "approved"), ("reject", "rejected")):
        command = add(name, cmd_decide, f"mark problems as {decision}")
        command.set_defaults(decision=decision)
        command.add_argument("batch")
        command.add_argument("ids", nargs="+")
        command.add_argument("--by", required=True, help="the GitHub handle of the person who decided")
        if name == "reject":
            command.add_argument("--why", default="")
    send = add("submit", cmd_submit, "send what was approved; a dry run without --go")
    send.add_argument("batch")
    send.add_argument("--go", action="store_true")
    send.add_argument("--most", type=number(int, 1), help="send at most this many")
    add("follow", cmd_follow, "where each sent problem is on the site now").add_argument("batch")
    check = add("check", cmd_check, "run the site's checker on one program")
    check.add_argument("program", type=Path)
    check.add_argument("topic", choices=("physics", "chemistry", "astronomy", "quantum"))
    args = parser.parse_args()
    try:
        args.function(args)
    except OSError as error:
        raise SystemExit(f"{type(error).__name__}: {error}") from None
    except KeyboardInterrupt:
        raise SystemExit("Interrupted. What was finished is saved: run the same command again to go on.") from None


if __name__ == "__main__":
    sys.exit(main())
