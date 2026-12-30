"""Run the site's own checker (verifier/formalize.py, at the pinned totum) on a draft, in a process of its own.

The model wrote the program, so it is not trusted. `pol`'s rules read it first. Drafts that totum would have to run
(`with stated`) are refused here: every other goal is read as syntax and never executed. The child has no environment,
so no key, and on a Mac it has no network and cannot write files. The site checks each draft again in its sandbox.
"""

from __future__ import annotations

import ast
import functools
import importlib.metadata
import importlib.util
import json
import os
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path

from . import laws

SECONDS = 30  # CHECK_SECONDS in verifier/formalize.py
NO_REACH = "(version 1)(allow default)(deny network*)(deny file-write*)(allow file-write* (literal \"/dev/null\"))"


_loading = threading.Lock()


@functools.cache
def _load_pol():
    spec = importlib.util.spec_from_file_location("pol_client", laws.REPO / "cli/pol.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules["pol_client"] = module
    spec.loader.exec_module(module)
    return module


def pol():
    """cli/pol.py as a module, for the rules it applies before it sends something."""
    with _loading:  # the workers start together, and must not see it half loaded
        return _load_pol()


def require_pin() -> None:
    try:
        found = importlib.metadata.version("totum")
    except importlib.metadata.PackageNotFoundError:
        found = "none"
    if found != laws.pinned():
        raise SystemExit(f"This Python has totum {found}, and the site pins {laws.pinned()}. "
                         f"Use a Python 3.14 environment with: pip install totum=={laws.pinned()}")


def check(program: str, topic: str, seconds: int = SECONDS) -> dict:
    """{"ok", "seconds"} with the rendered statement and its laws, or with the checker's error."""
    client = pol()
    try:
        client.review_program(program)
        if len(program.encode()) > client.MAX_PROGRAM_BYTES:
            raise client.ProgramRefused(f"The program is over {client.MAX_PROGRAM_BYTES} bytes.")
    except client.ProgramRefused as refused:
        return {"ok": False, "error": str(refused), "seconds": 0.0}
    tree = ast.parse(program)  # review_program has parsed it already
    if ({"stated", "sorry"} & {n.id for n in ast.walk(tree) if isinstance(n, ast.Name)}
            or any(isinstance(n, ast.alias) and n.name in ("stated", "sorry") for n in ast.walk(tree))):
        return {"ok": False, "error": "Do not use stated or sorry: return the goal itself.", "seconds": 0.0}
    command = [sys.executable, "-I", str(Path(__file__).with_name("check_one.py"))]
    if sys.platform == "darwin":
        command = ["/usr/bin/sandbox-exec", "-p", NO_REACH, *command]
    began = time.monotonic()
    child = subprocess.Popen(command, text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             env={"PYTHONDONTWRITEBYTECODE": "1"}, start_new_session=True)
    try:
        out, faults = child.communicate(json.dumps({"program": program, "topic": topic}), timeout=seconds)
        found = json.loads(out.strip().splitlines()[-1])
    except subprocess.TimeoutExpired:
        os.killpg(child.pid, signal.SIGKILL)  # with anything it started
        child.communicate()
        found = {"ok": False, "error": f"The check took over {seconds} seconds. Make the goal simpler: compare squares, "
                                       "clear divisions, or name a derived constant as an unknown."}
    except (IndexError, json.JSONDecodeError):
        found = {"ok": False, "error": "The checker stopped without an answer.", "crash": faults[-1500:]}
    return {**found, "seconds": round(time.monotonic() - began, 2)}
