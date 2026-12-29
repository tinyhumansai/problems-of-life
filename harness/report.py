"""The numbers team#100 asks for: pass rate, cost per problem, cost of 10,000, and the count per field."""

from __future__ import annotations

import collections
import json
from pathlib import Path

from .deepseek import read_ledger


def results(folder: Path) -> list[dict]:
    return [json.loads(p.read_text(encoding="utf-8")) for p in sorted(folder.glob("*/*.result.json"))]


def spent(folder: Path) -> float:
    """From the ledger of calls, which also has the calls of runs that failed and were done again."""
    return sum(call["usd"] for call in read_ledger(folder / "calls.jsonl"))


def share(part: int, whole: int) -> str:
    return f"{part} of {whole} ({100 * part / whole:.0f}%)" if whole else "0 of 0"


def summary(folder: Path) -> dict:
    rows = results(folder)
    # A run that broke off says nothing about the model, so it does not count for or against the pass rate.
    tried = [r for r in rows if r.get("attempts") and r["status"] != "error"]
    ready = [r for r in rows if r["status"] == "ready"]
    dollars = spent(folder)
    fields = {}
    for field in sorted({str(r.get("field")) for r in rows}):
        mine = [r for r in rows if str(r.get("field")) == field]
        wrote = [r for r in tried if str(r.get("field")) == field]
        fields[field] = {"sources": len({r["key"] for r in mine}), "tried": len(wrote),
                         "checked": sum(bool(r.get("checked")) for r in wrote), "ready": sum(r["status"] == "ready" for r in mine)}
    return {"sources": len({r["key"] for r in rows}), "tried": len(tried), "checked": sum(bool(r.get("checked")) for r in tried),
            "first_try": sum(r.get("first_pass") == 1 for r in tried), "ready": len(ready), "usd": dollars,
            "usd_each": dollars / len(ready) if ready else None,
            "usd_10000": 10_000 * dollars / len(ready) if ready else None,
            "statuses": dict(collections.Counter(r["status"] for r in rows).most_common()), "fields": fields}


def markdown(folder: Path, model: str, totum: str) -> str:
    s = summary(folder)
    lines = [f"## Batch `{folder.name}` ({model}, totum {totum})", "",
             f"- Sources read: {s['sources']}",
             f"- Problems the model tried to formalize, those it gave up on included: {s['tried']}",
             f"- Program passes the site's checker: **{share(s['checked'], s['tried'])}**; at the first try: {s['first_try']}",
             f"- Also passes the harness's review (ready for a person): **{share(s['ready'], s['tried'])}**",
             f"- Spent: ${s['usd']:.2f}"]
    if s["ready"]:
        lines.append(f"- Cost per ready problem, failures included: **${s['usd_each']:.4f}**; 10,000 at this rate: **${s['usd_10000']:,.0f}**, "
                     f"from about {10_000 * s['sources'] / s['ready']:,.0f} sources")
    lines += ["", "| Field | Sources | Tried | Pass the checker | Ready |", "|---|---|---|---|---|"]
    lines += [f"| {name} | {f['sources']} | {f['tried']} | {f['checked']} | {f['ready']} |" for name, f in s["fields"].items()]
    lines += ["", "| Result | Count |", "|---|---|"] + [f"| {name} | {n} |" for name, n in s["statuses"].items()]
    return "\n".join(lines) + "\n"
