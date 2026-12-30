"""What the site already has. Reads only."""

from __future__ import annotations

import json
import re

from . import checker
from .papers import get
from .pipeline import source_in

ID = re.compile(r"c-[0-9a-f]{12}")


def api() -> str:
    """The same address that `pol` sends to: POL_API, else its saved settings, else the site."""
    pol = checker.pol()
    return pol.api_base(pol.settings()["api"])


def titles(fetch=get) -> list[str]:
    """The title of every problem and proposal, to keep out a second copy."""
    found, base = {}, api()
    for path in ("/api/problems", "/api/problems/proposed"):
        offset = 0
        while True:
            page = json.loads(fetch(f"{base}{path}?limit=200&offset={offset}")).get("problems") or []
            fresh = {p["id"]: p["title"] for p in page if isinstance(p.get("title"), str) and p["id"] not in found}
            found |= fresh
            offset += len(page)
            if not fresh:  # the last page, or a list that pays no attention to offset
                break
    return list(found.values())


def proposal(problem_id: str, fetch=get) -> dict:
    if not ID.fullmatch(problem_id):
        raise ValueError(f"{problem_id!r} is not a proposed problem's id.")
    return json.loads(fetch(f"{api()}/api/problems/proposed/{problem_id}"))


def as_statement(problem_id: str, fetch=get) -> dict:
    """An approved proposal as an item for Batch.statement."""
    row = proposal(problem_id, fetch)
    if row.get("status") != "approved" or row.get("formalProblemId"):
        raise ValueError(f"{problem_id} is not waiting for a formalization (status {row.get('status')}).")
    return {"key": problem_id, "proposal": problem_id, "title": row["title"], "body": row["body"],
            "tags": row.get("tags") or [], "source": source_in(row["body"])}
