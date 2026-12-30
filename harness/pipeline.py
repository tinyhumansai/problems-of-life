"""One paper, or one problem statement, from source to a formalization that is ready for a person to read."""

from __future__ import annotations

import concurrent.futures
import json
import os
import re
import threading
import time
from pathlib import Path

from . import checker, gates, papers, prompts
from .deepseek import DeepSeek, ModelError, Stop

FIXES = 4        # how often the model may correct a program the checker refused
REVIEWS = 2      # how often the judge's issues go back to the writer
FIDELITY = 0.8   # the site's own bar (FidelityOK in the backend)
INTEREST = 3
# What a result can be. "ready" is the only one a person is asked to approve.
STATUSES = ("ready", "no_claim", "bad_claim", "duplicate", "gave_up", "failed_check", "failed_review", "no_source", "error")


def write(path: Path, data) -> None:
    """Put a file in place whole. Each writer has its own temporary file: `report` may run next to another command, and two
    that shared one could mix their texts."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = data if isinstance(data, str) else json.dumps(data, indent=1, ensure_ascii=False)
    fresh = path.with_name(f"{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    try:
        fresh.write_text(text, encoding="utf-8", errors="replace")  # a model can send half a character
        fresh.replace(path)
    finally:
        fresh.unlink(missing_ok=True)


def score_of(value, most: float) -> float:
    """A judge's score: 0 when it is missing, is not a number or is outside its scale."""
    try:
        score = 0.0 if isinstance(value, bool) else float(value)
    except (TypeError, ValueError):
        return 0.0
    return score if 0 <= score <= most else 0.0


def program_of(value) -> str:
    """The program, without the code fence that a model may put around it."""
    text = value.encode("utf-8", "replace").decode().strip() if isinstance(value, str) else ""
    fenced = re.fullmatch(r"```[a-z]*\n(.*?)\n?```", text, re.S)
    return (fenced.group(1).strip() if fenced else text) + "\n"


def proposal_text(claim: dict, paper: dict) -> str:
    """The problem's page. The source and its quotes are written here and not by the model."""
    source = paper["source"]
    lines = [claim["question"], "", "## Precise claim to check", "", claim["claim"], "", "## Model", "", claim["model"], "",
             "## Not covered", "", claim["leaves_out"], "", "## Numbers", ""]
    for q in claim["quantities"]:
        said = f' The source says: "{" ".join(q["quote"].split())}".' if q["quote"] else " Not from the source."
        span = q["low"] if q["low"] == q["high"] else f'{q["low"]} to {q["high"]}'
        basis = f' Range: {q["basis"].rstrip(".")}.' if q["basis"] else ""
        lines.append(f'- {q["name"]}: {f"{span} {q['unit']}".strip()}.{said}{basis}')
    lines += ["", "## Source", "", f'{paper["title"]} ({paper["year"]}). {source["url"]}'
              + (f' (publisher: {source["publisher"]})' if source.get("publisher") else ""), ""]
    if paper.get("arxiv") and "arxiv" not in source["doi"].lower():
        lines += [f'Open copy: https://arxiv.org/abs/{paper["arxiv"]}', ""]
    return "\n".join(lines)


class Batch:
    def __init__(self, folder: Path, model: DeepSeek, *, claims: int = 1, titles: list[str] = ()):
        self.folder, self.model, self.claims = folder, model, claims
        self.titles, self._lock = list(titles), threading.Lock()
        self.stopped = ""

    def _claim_title(self, title: str) -> str | None:
        """Take a title, or say which one already has it."""
        with self._lock:
            other = gates.same_as(title, self.titles)
            if other is None:
                self.titles.append(title)
            return other

    def paper(self, paper: dict) -> list[dict]:
        """Every problem of one paper, each saved. A paper that was broken off goes on with the claims it had: `kept` names
        the parts that have a result, and those stay as they are."""
        began, calls = time.monotonic(), []
        root, kept = self.folder / paper["key"], paper.get("kept") or ()
        resumed = "kept" in paper and (root / "claims.json").exists()
        if "paper" in kept:
            return []

        def done(status: str, **more) -> dict:
            result = {"key": paper["key"], "status": status, "field": paper["field"], "paper": paper["title"],
                      "source": paper.get("source"), **more, "calls": calls.copy(),
                      "usd": sum(c["usd"] for c in calls), "seconds": round(time.monotonic() - began, 1)}
            write(root / f"{more.get('part', 'paper')}.result.json", result)
            calls.clear()
            return result

        try:
            paper = {**paper, "source": papers.confirm_doi(paper)}
            if resumed:
                text = (root / "paper.txt").read_text(encoding="utf-8")
                found = json.loads((root / "claims.json").read_text(encoding="utf-8"))
            else:
                text = papers.read(paper)
                write(root / "paper.json", {**{k: v for k, v in paper.items() if k != "kept"}, "characters": len(text)})
                write(root / "paper.txt", text)
                found, _, records = self.model.ask([
                    {"role": "system", "content": prompts.find_system(self.claims)},
                    {"role": "user", "content": f"The paper: {paper['title']}\n\n" + prompts.block("paper", text)}], stage="find")
                calls += records
                write(root / "claims.json", found)
            claims = found["claims"] if isinstance(found.get("claims"), list) else [found.get("claims")]
            claims = [gates.tidy(c) for c in claims if isinstance(c, dict)][:self.claims]
            if not claims:
                return [done("no_claim", reason=str(found.get("why_none", ""))[:500])]
        except papers.NoSource as error:
            return [done("no_source", reason=str(error))]
        except (ModelError, OSError) as error:
            calls += getattr(error, "records", [])
            return [done("error", reason=f"{type(error).__name__}: {error}"[:500])]
        results = []
        for n, claim in enumerate(claims, 1):
            part = f"p{n}"
            if part in kept:
                continue
            faults, body = gates.claim_faults(claim, text), proposal_text(claim, paper)
            try:
                checker.pol().problem_content(claim["title"], body, claim["tags"])  # the site's own limits
            except ValueError as error:
                faults.append(str(error))
            if faults:
                results.append(done("bad_claim", part=part, title=claim["title"], reason="; ".join(faults)[:800]))
                continue
            other = self._claim_title(claim["title"])
            if other:
                results.append(done("duplicate", part=part, title=claim["title"], reason=f"like: {other}"))
                continue
            results.append(self._formalize(root / part, claim["title"], body, paper["source"]["url"], text, calls, done,
                                           part=part, tags=claim["tags"], planned=claim["laws"], expected=claim["expected"], compare=gates.to_compare(claim)))
        return results

    def statement(self, item: dict) -> list[dict]:
        """A problem that already has its text, such as an approved proposal: only write its program."""
        began, calls = time.monotonic(), []
        root, source = self.folder / item["key"], {"url": item.get("source")}
        if "p1" in (item.get("kept") or ()):
            return []

        def done(status: str, **more) -> dict:
            result = {"key": item["key"], "status": status, "field": item.get("field", "statement"), "proposal": item.get("proposal"),
                      "source": source, **more, "calls": calls.copy(),
                      "usd": sum(c["usd"] for c in calls), "seconds": round(time.monotonic() - began, 1)}
            write(root / f"{more.get('part', 'p1')}.result.json", result)
            return result

        if not item.get("source"):
            return [done("no_source", title=item["title"], reason="The text names no DOI.")]
        try:
            source = papers.confirm_link(item["source"])
            if not item.get("proposal"):
                checker.pol().problem_content(item["title"], item["body"], gates.texts(item.get("tags")))
        except papers.NoSource as error:
            return [done("no_source", title=item["title"], reason=str(error))]
        except ValueError as error:
            return [done("bad_claim", title=item["title"], reason=str(error))]
        except OSError as error:
            return [done("error", title=item["title"], reason=f"{type(error).__name__}: {error}"[:500])]
        return [self._formalize(root / "p1", item["title"], item["body"], item["source"], item["body"], calls, done,
                                part="p1", tags=gates.texts(item.get("tags")), planned=[],
                                compare=[f"The text cites {item['source']}, which is: {source['title']}"])]

    def _formalize(self, folder: Path, title: str, body: str, url: str, source_text: str, calls: list, done, **about) -> dict:
        """Write, check and review one program. Every attempt is kept in the folder."""
        about["title"] = title
        write(folder / "proposal.md", body)
        talk = [{"role": "system", "content": prompts.write_system()},
                {"role": "user", "content": f"Source link for the docstring: {url}\n"
                 + (f"Planned laws: {', '.join(about['planned'])}\n" if about["planned"] else "")
                 + "\n" + prompts.block("problem", f"# {title}\n\n{body}")}]
        fixes = reviews = attempt = 0
        first_pass = None
        try:
            while True:
                attempt += 1
                draft, said, records = self.model.ask(talk, stage="write" if attempt == 1 else "fix")
                calls += records
                program, topic = program_of(draft.get("program")), draft.get("topic")
                scope = gates.text_of(draft.get("scope"))
                if gates.yes(draft.get("give_up")) or len(program) < 40:
                    about.update(attempts=attempt, checked=bool(first_pass))
                    return done("gave_up", reason=gates.text_of(draft.get("reason"))[:800] or "it sent no program", **about)
                write(folder / "attempts" / f"{attempt}.totum.py", program)
                problem = None
                if topic not in gates.TOPICS:
                    problem = f"topic must be one of {', '.join(gates.TOPICS)}"
                elif not 20 <= len(scope) <= 2000:
                    problem = "scope must be 20 to 2000 characters"
                verdict = checker.check(program, topic) if not problem else {"ok": False, "error": problem}
                if verdict["ok"]:
                    first_pass = first_pass or attempt
                    faults = gates.program_faults(program, url)
                    if faults:
                        verdict = {**verdict, "ok": False, "error": "The checker takes it. Fix the text: " + "; ".join(faults)}
                write(folder / "attempts" / f"{attempt}.check.json", verdict)
                about.update(attempts=attempt, first_pass=first_pass, checked=bool(first_pass))
                if not verdict["ok"]:
                    if fixes >= FIXES:
                        return done("failed_check", reason=verdict["error"], **about)
                    fixes += 1
                    talk += [{"role": "assistant", "content": said},
                             {"role": "user", "content": "It was refused. Fix this and answer with the whole JSON object again.\n"
                              + prompts.block("refusal", verdict["error"])}]
                    continue
                review, _, records = self.model.ask([
                    {"role": "system", "content": prompts.JUDGE},
                    {"role": "user", "content": "\n\n".join([
                        prompts.block("problem", f"# {title}\n\n{body}"), prompts.block("program", program),
                        prompts.block("statement as the checker reads it", verdict["statement"]),
                        prompts.block("scope", scope), prompts.block("paper", source_text)])}], stage="judge")
                calls += records
                write(folder / "attempts" / f"{attempt}.review.json", review)
                issues = [i[:300] for i in gates.texts(review.get("issues"))][:8]
                right = all(gates.yes(review.get(k)) for k in ("same_claim", "physics_ok", "numbers_ok", "comments_ok"))
                score, interest = score_of(review.get("fidelity"), 1), score_of(review.get("interest"), 5)
                if right and score >= FIDELITY and interest >= INTEREST:
                    write(folder / "problem.totum.py", program)
                    write(folder / "scope.txt", scope)
                    write(folder / "statement.txt", verdict["statement"])
                    return done("ready", topic=topic, laws=verdict["library"], theorem=verdict["theorem"], fidelity=score,
                                interest=interest, check_seconds=verdict["seconds"], notes=issues, **about)
                # A dull problem stays dull however its program is written, so only faults go back.
                if (right and score >= FIDELITY) or reviews >= REVIEWS or not issues:
                    why = "; ".join(issues) or f"fidelity {score}, interest {interest}"
                    return done("failed_review", reason=why[:1500], fidelity=score, interest=interest, **about)
                reviews += 1
                talk += [{"role": "assistant", "content": said},
                         {"role": "user", "content": "The checker takes it, and a reviewer found faults. Fix the ones that are right "
                          "and answer with the whole JSON object again. The problem's text stays as it is.\n"
                          + prompts.block("review", "\n".join(f"- {i}" for i in issues))}]
        except (ModelError, Stop, OSError) as error:
            calls += getattr(error, "records", [])
            if isinstance(error, Stop):
                self.stopped = str(error)
            return done("error", reason=f"{type(error).__name__}: {error}"[:500], **about)

    def run(self, items: list[dict], work, workers: int = 8, say=print) -> list[dict]:
        """Every item, some at a time. One that breaks is a result of its own and does not stop the batch."""
        results = []

        def one(item):
            if self.stopped:
                return None
            root, kept = self.folder / item["key"], set()
            for old in root.glob("*.result.json"):  # what ended in an error is done again, and the rest stays
                if json.loads(old.read_text(encoding="utf-8"))["status"] == "error":
                    old.unlink()
                else:
                    kept.add(old.name.split(".")[0])
            try:
                found = work({**item, "kept": sorted(kept)})
                if not any(r["status"] == "error" for r in found):
                    write(root / "finished.json", {"parts": sorted(kept | {r.get("part", "paper") for r in found})})
                return found
            except Stop as error:
                self.stopped = str(error)
                return None
            except Exception as error:  # a fault of the harness itself: keep the rest of the batch going
                broken = {"key": item["key"], "status": "error", "field": item.get("field"), "calls": [], "usd": 0.0,
                          "seconds": 0.0, "reason": f"harness: {type(error).__name__}: {error}"[:500]}
                write(self.folder / item["key"] / "paper.result.json", broken)
                return [broken]

        with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
            try:
                for future in concurrent.futures.as_completed([pool.submit(one, item) for item in items]):
                    for r in future.result() or []:
                        results.append(r)
                        say(f"{len(results):>4}  {r['key']:<14} {r['status']:<14} ${r['usd']:.4f}  {str(r.get('title') or r.get('reason') or '')[:80]}")
            except BaseException:  # Ctrl-C: start nothing more, and let no paper make another call
                self.stopped = "interrupted."
                if self.model is not None:
                    self.model.halted = self.stopped
                pool.shutdown(wait=False, cancel_futures=True)
                raise
        left = len(items) - len({r["key"] for r in results})
        if self.stopped:
            say(f"Stopped: {self.stopped} {left} sources were not finished. Run the same command again to go on.")
        return results


# Brackets inside a DOI come in pairs, as in 10.1016/0370-2693(91)91641-8.
DOI = re.compile(r"\b10\.\d{4,9}/(?:\([^\s()<>\"]*\)|[^\s()\[\]<>\"])+", re.I)
ARXIV = re.compile(r"arxiv\.org/(?:abs|pdf|html)/(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?/\d{7})", re.I)


def source_in(body: str) -> str | None:
    """The first DOI in a text, as a link. An arXiv link counts, as every arXiv paper has a DOI."""
    found = DOI.search(body)
    if found:
        return "https://doi.org/" + found.group().rstrip(".,;:*_`'")
    found = ARXIV.search(body)
    return f"https://doi.org/10.48550/arXiv.{found.group(1)}" if found else None
