"""Share the open-goal renderer with the standalone pol client."""

import sys

from totum import certificates
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cli"))
try:
    from pol import GOAL_MARKER, canonical_goal as render_canonical_goal, canonical_goals as render_canonical_goals
finally:
    sys.path.pop(0)


def canonical_goal(name, raw, words=None):
    return render_canonical_goal(certificates, name, raw, words)


def render_goal(name, data, entry, shown=None):
    """The open-goal text of a proved theorem: every statement it shows, as formalize.py renders a goal.

    `shown` is what the certificate checker printed for each statement the theorem shows, in order: a statement that
    only a totum after 0.11.0 can say is printed in those words (pol.py's printed_goal)."""
    numbers = entry["shows"]
    if not numbers:
        return None
    return render_canonical_goals(certificates, name, [data["statements"][n] for n in numbers], shown)


def checked_words(data, checked):
    """What the certificate checker printed for each theorem of a file, by its place in `data["theorems"]`: the lines
    of each statement it shows. A theorem that rests on an open statement is in `checked.resting`, the others in
    `checked.theorems`, each in the file's order (`checked.rests` says which)."""
    proved, resting = iter(checked.theorems), iter(checked.resting)
    return [next(resting)[1] if rests else next(proved)[1] for rests in checked.rests]
