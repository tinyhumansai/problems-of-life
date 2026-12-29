"""The child process of checker.py: one draft through the site's checker, the result as JSON on the last line."""

import contextlib
import json
import resource
import sys
from pathlib import Path

VERIFIER = Path(__file__).resolve().parents[1] / "verifier"
sys.path.insert(0, str(VERIFIER))

import formalize  # noqa: E402


def main() -> None:
    # A number such as 1e999999999 would fill the memory before the time is up. macOS does not take the memory limit.
    for what, most in ((resource.RLIMIT_AS, 2 << 30), (resource.RLIMIT_CPU, 60)):
        with contextlib.suppress(ValueError, OSError):
            resource.setrlimit(what, (most, most))
    job = json.loads(sys.stdin.read())
    try:
        result = formalize.accept(job["program"], job["topic"])
        found = {"ok": True, **{k: result[k] for k in ("theorem", "statement", "library", "instance")}}
    except formalize.Invalid as error:
        found = {"ok": False, "error": str(error)}
    except (formalize.ChemError, formalize.certificates.Refused, SyntaxError, TypeError, ValueError, ArithmeticError,
            LookupError, AttributeError, RecursionError, MemoryError) as error:
        found = {"ok": False, "error": formalize.unreadable(error)}
    print("\n" + json.dumps(found))


main()
