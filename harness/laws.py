"""What a goal may call: the site's own list (LIBRARY in verifier/formalize.py), with each law as totum has it."""

from __future__ import annotations

import ast
import functools
import importlib.util
import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SHOWN_LINES = 14


@functools.cache
def allowed() -> dict[str, set[str]]:
    """LIBRARY, read as text so that nothing is imported."""
    tree = ast.parse((REPO / "verifier/formalize.py").read_text(encoding="utf-8"))
    for node in tree.body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], "id", "") == "LIBRARY":
            return ast.literal_eval(node.value)
    raise RuntimeError("verifier/formalize.py has no LIBRARY.")


def totum_library() -> Path:
    spec = importlib.util.find_spec("totum")
    if spec is None:
        raise RuntimeError("totum is not installed. pip install totum==" + pinned())
    return Path(spec.origin).parent / "lib"


def pinned() -> str:
    return (REPO / "verifier/totum-version.txt").read_text(encoding="utf-8").strip()


def names() -> set[str]:
    return {f"{program}.{function}" for program, functions in allowed().items() for function in functions}


def _shown(program: str, name: str, node: ast.AST | None) -> str:
    if node is None:
        return f"- {program}.{name}\n"
    doc = " ".join((ast.get_docstring(node) or "").split())[:300]
    if isinstance(node, ast.ClassDef):
        fields = ", ".join(b.target.id for b in node.body if isinstance(b, ast.AnnAssign))
        return f"- {program}.{name}({fields}): {doc}\n"
    body = [n for n in node.body if not (isinstance(n, ast.Expr) and isinstance(n.value, ast.Constant))]
    code = "\n".join("    " + line for n in body for line in ast.unparse(n).splitlines())
    shown = code + "\n" if code.count("\n") < SHOWN_LINES else ""
    return f"- {program}.{name}({ast.unparse(node.args)}): {doc}\n{shown}"


@functools.cache
def sheet() -> str:
    """Every callable law: its arguments, what it says, and its code when short."""
    files = {path.name.removesuffix(".totum.py"): path for path in totum_library().rglob("*.totum.py")}
    out = []
    for program, functions in allowed().items():
        tree = ast.parse(files[program].read_text(encoding="utf-8"))
        found = {n.name: n for n in tree.body if isinstance(n, (ast.FunctionDef, ast.ClassDef))}
        about = " ".join((ast.get_docstring(tree) or "").split())[:240]
        out.append(f'## use("{program}"): {about}\n' + "".join(_shown(program, f, found.get(f)) for f in sorted(functions)))
    return "\n".join(out)


@functools.cache
def units() -> str:
    """The units totum can read, from its own tables. Astronomers' units are mostly not there."""
    from totum.numbers.dimensions import _PREFIXES, _UNITS, _UNPREFIXED  # no public list of them
    whole = [u for u in _UNITS if u in _UNPREFIXED]
    return (f"Units: {', '.join(u for u in _UNITS if u not in _UNPREFIXED)} take a prefix ({', '.join(_PREFIXES)}), and "
            f"{', '.join(whole)} do not. Nothing else is a unit: no u, amu, pc, AU, Msun, erg, G, barn, deg or %, and no Da "
            "either, as its size is a measured number and a goal takes exact ones only: give masses in kg. Turn those into the units "
            "above, and say so. A number without a unit has the unit \"\".")


def is_unit(text: str) -> bool:
    """Whether a goal can use this unit. An empty text or 1 means no unit."""
    if len(text) > 60 or re.search(r"\d{3}", text):  # km^999999999 would be worked out in full
        return False
    from totum import quantity
    from totum.errors import ChemError
    if text.strip() in ("", "1"):
        return True
    if "Da" in text:  # totum reads it, but as a measured size, and refuses a goal with one
        return False
    try:
        quantity(f"1 {text}")
    except ChemError:
        return False
    return True
