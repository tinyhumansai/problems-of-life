"""Checks that need no model: the numbers are in the paper, the source is named, the comments are there, it is new."""

from __future__ import annotations

import ast
import decimal
import re
import unicodedata
from fractions import Fraction

from . import laws
from .papers import alike

TOPICS = ("physics", "chemistry", "astronomy", "quantum")
OVERCLAIM = re.compile(r"\b(is|are|was|been|already|we)\s+(proved|proven|verified)\b|\bproves\b", re.I)
SAME_TITLE = 0.7


def repair(text: str) -> str:
    """Undo what JSON makes of LaTeX that was not escaped: \\beta is read as a backspace and "eta", \\text as a tab and "ext"."""
    text = text.replace("\b", "\\b").replace("\f", "\\f").replace("\v", "\\v")
    text = re.sub(r"\r(?=[a-z])", r"\\r", text)
    text = re.sub(r"\t(?=[a-zA-Z])", r"\\t", text)
    text = re.sub(r"\n(?=(?:u|abla|eq|e|ot)(?![a-zA-Z]))", r"\\n", text)
    return "".join(c for c in text if c == "\n" or unicodedata.category(c) not in ("Cc", "Cs"))


GREEK = ("alpha beta gamma delta epsilon zeta eta theta iota kappa mu nu xi pi rho sigma tau upsilon phi chi psi omega").split()
# LaTeX commands that say something, as the character they stand for. A command that is only about looks is dropped, and any
# other keeps its name, so that "0.3 W" is never taken for a quote of "0.3 \mu W".
MEANS = {**{g: unicodedata.lookup(f"GREEK SMALL LETTER {g}") for g in GREEK},
         **{g.title(): unicodedata.lookup(f"GREEK CAPITAL LETTER {g}") for g in GREEK},
         "lambda": "\u03bb", "Lambda": "\u039b", "times": "x", "cdot": "x", "pm": "\u00b1", "leq": "\u2264", "le": "\u2264", "geq": "\u2265",
         "ge": "\u2265", "lesssim": "\u2272", "gtrsim": "\u2273", "neq": "\u2260", "ne": "\u2260", "circ": "\u00b0", "degree": "\u00b0", "odot": "\u2299", "AA": "\u00c5", "hbar": "\u0127"}
LOOKS = set("text mathrm rm mathbf mathit mathsf mathcal textrm textit textbf left right quad qquad sim approx simeq displaystyle "
            "mathopen mathclose mathord operatorname big Big bigl bigr".split())


def plain(text: str, spaces: str = "") -> str:
    """Text to compare a quote with: one way to write each symbol, no quotation marks or LaTeX dress, each run of spaces as
    `spaces`. Capitals stay, as mW and MW are not the same."""
    text = re.sub(r"\\([a-zA-Z]+)", lambda m: "" if m[1] in LOOKS else MEANS.get(m[1], m[1]), text)
    text = unicodedata.normalize("NFKC", text)
    text = re.sub(r"[\u00d7\u00b7\u22c5]", "x", re.sub(r"\\[,;:! ]", "", text))
    text = re.sub(r"[\\{}~$\u2018\u2019\u201c\u201d'\"\u223c\u2248\u2243]", "", text)
    text = re.sub(r"\^(?=\u00b0)", "", re.sub(r"[\u2010-\u2015\u2212-]+", "-", text))
    return re.sub(r"\s+", spaces, text)


NUMBER = re.compile(r"[+-]?\d{1,40}(?:\.\d{1,40})?(?:e[+-]?\d{1,3})?", re.I)


def number(text: str) -> Fraction | None:
    """An exact number, or None. Bounded, since 1e999999999 would be worked out in full."""
    text = re.sub(r"(?<=\d),(?=\d{3})", "", str(text).strip().replace("\u2212", "-"))
    return Fraction(text) if NUMBER.fullmatch(text) else None


def texts(value) -> list[str]:
    """A list of texts from what a model gave: a list, one text, or something else."""
    value = [value] if isinstance(value, str) else value if isinstance(value, list) else []
    return [repair(str(v)).strip() for v in value if isinstance(v, (str, int, float)) and str(v).strip()]


def yes(value) -> bool:
    return value is True or (isinstance(value, str) and value.strip().lower() == "true")


def text_of(value) -> str:
    if isinstance(value, float):  # 2.5e8 in JSON: write it out, with every digit it has
        return format(decimal.Decimal(repr(value)), "f").removesuffix(".0") if 1e-4 < abs(value) < 1e15 else repr(value)
    return repair(str(value)).strip() if isinstance(value, (str, int)) and not isinstance(value, bool) else ""


def tidy(claim: dict) -> dict:
    """The claim with every field there and of the right type, whatever the model gave."""
    rows = [{k: text_of(q.get(k)) for k in ("name", "unit", "low", "high", "as_written", "quote", "basis")}
            for q in (claim.get("quantities") if isinstance(claim.get("quantities"), list) else []) if isinstance(q, dict)]
    for q in rows:
        q["unit"] = re.sub("[\u00b5\u03bc]", "u", q["unit"])
        if q["quote"].lower().strip(" .") in ("n/a", "na", "none", "null", "-", "chosen", "chosen here"):
            q["quote"] = ""
    tags = [re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")[:32].strip("-") for t in texts(claim.get("tags"))]
    return {**{k: text_of(claim.get(k)) for k in ("question", "claim", "expected", "model", "leaves_out", "topic")},
            "title": " ".join(text_of(claim.get("title")).split()),
            "laws": texts(claim.get("laws")), "tags": list(dict.fromkeys(t for t in tags if t))[:5],
            "quantities": rows}


# A number as a text has it, with its sign, its thousands and its power of ten. A lone exponent counts as one too.
WHOLE = re.compile(r"(?:(?<!\d)-)?(?:\d+(?:[.,]\d+)*|\.\d+)(?:\^[+-]?\d+| ?x ?10 ?\^ ?[+-]?\d+|[eE][+-]?\d+)?|\^[+-]?\d+")


def has_number(written: str, quote: str) -> bool:
    """Whether the quote has this number, and not only a part of another: 400 is not in 1,400, 3 and 8 are not in 3e8, and 5
    is not in -5 (it is in 1-5)."""
    for gap in ("", " "):
        number, text = plain(written, gap).strip(), plain(quote, gap)
        if not re.search(r"\d", number):
            return False
        inside = [(m.start(), m.end()) for m in WHOLE.finditer(text)]
        for m in re.finditer(f"(?={re.escape(number)})", text):
            start, end = m.start(), m.start() + len(number)
            if not any(a < start < b or a < end < b for a, b in inside):
                return True
    return False


def value_of(written: str) -> Fraction | None:
    """The size of a number as a paper writes it, as 3 \times 10^{8}."""
    found = re.fullmatch(r"([+-]?[\d.,]+)(?:x10\^([+-]?\d{1,3}))?", plain(written))
    size = number(found[1]) if found else None
    return None if size is None else size * Fraction(10) ** int(found[2] or 0)


def to_compare(claim: dict) -> list[str]:
    """What a person should look at twice: a range that does not hold the paper's number, mostly after a change of unit."""
    out = []
    for q in claim["quantities"]:
        size = value_of(q["as_written"]) if q["quote"] else None
        if q["quote"] and (size is None or not number(q["low"]) <= size <= number(q["high"])):
            out.append(f"{q['name']}: the paper writes {q['as_written']}, the range is {q['low']} to {q['high']} {q['unit']}. "
                       f"Check the change of unit ({q['basis'] or 'no reason given'}).")
    return out


def claim_faults(claim: dict, paper_text: str) -> list[str]:
    """What is wrong with a tidied claim, before any program is written."""
    faults, source = [f"{k} is missing" for k in ("title", "question", "claim", "model", "leaves_out") if not claim[k]], plain(paper_text)
    if claim["topic"] not in TOPICS:
        faults.append(f"topic {claim['topic']!r} is not one of {', '.join(TOPICS)}")
    unknown = [law for law in claim["laws"] if law not in laws.names()]
    if not claim["laws"]:
        faults.append("it names no callable law")
    elif unknown:
        faults.append(f"not callable: {', '.join(unknown)}")
    quoted = 0
    for q in claim["quantities"]:
        name, low, high = q["name"], number(q["low"]), number(q["high"])
        if not name:
            faults.append("a quantity has no name")
        if low is None or high is None or low > high:
            faults.append(f"{name}: low and high are not a range")
        if not laws.is_unit(q["unit"]):
            faults.append(f"{name}: totum has no unit {q['unit']!r}")
        if not q["quote"] and "chosen" in q["basis"].lower():
            continue
        quote = plain(q["quote"])
        if len(quote) < 12 or quote not in source:
            faults.append(f"{name}: the quote is not in the paper")
        elif not has_number(q["as_written"], q["quote"]):
            faults.append(f"{name}: {q['as_written']!r} is not in its quote")
        else:
            quoted += 1
    if not quoted:
        faults.append("no number comes from the paper")
    return faults


def program_faults(program: str, url: str) -> list[str]:
    """The comments that team#94 asks for, the source link, and no claim that it is proved."""
    try:
        tree = ast.parse(program)
    except SyntaxError as error:
        return [f"line {error.lineno}: it is not Python"]
    faults, lines = [], program.splitlines()
    top = ast.get_docstring(tree) or ""
    if url.lower() not in top.lower():
        faults.append(f"the docstring at the top must name the source as {url}")
    for part in ("question", "model", "units", "goal covers"):
        if f"{part}:" not in top.lower():
            faults.append(f"the docstring at the top has no '{part.capitalize()}:' line")
    if "wikipedia" in program.lower():
        faults.append("Wikipedia is not a source")
    theorems = [n for n in tree.body if isinstance(n, ast.FunctionDef)]
    if not theorems or not ast.get_docstring(theorems[-1]):
        faults.append("the theorem has no docstring")
    if theorems and len(theorems[-1].name) > 40:
        faults.append("the theorem's name is over 40 characters")
    for node in tree.body:
        if (isinstance(node, ast.Assign) and isinstance(node.value, ast.Call)
                and getattr(node.value.func, "id", "") == "unknown"
                and "#" not in lines[node.lineno - 1] and not lines[node.lineno - 2].lstrip().startswith("#")):
            faults.append(f"line {node.lineno}: {ast.unparse(node.targets[0])} has no comment")
    if OVERCLAIM.search(program):
        faults.append("a comment says the claim is proved or verified: the goal is open")
    return faults


def same_as(title: str, others: list[str]) -> str | None:
    """A title already on the site or in the batch that says nearly the same."""
    return next((other for other in others if alike(title, other) >= SAME_TITLE), None)
