# Problem: escape for good.
#
# A body moves straight up from a planet. Show that if the square of its speed is above
# 2 G M / R by a margin c, and that margin is more than the square of a least speed w, it never
# comes back.
#
# To answer: replace the `sorry` line with a proof, and change nothing else in this folder.
# Check it with:  chemlean --no-sorry --proofs proofs.json problems/escape-for-good/problem.chem.py
# Hint: `lasts` in litmas' docs/specs/every-case.md.

from chemlean import *

pull = unknown("G M", "m^3 s^-2", above=0)
far, speed = unknown("R", "m"), unknown("v", "m/s")
start, slowest = unknown("start", "m", above=0), unknown("w", "m/s", above=0)
spare = unknown("c", "m^2 s^-2")


@theorem
def it_never_comes_back():
    with given(spare > slowest**2, far > 0):
        return lasts(
            [(far, speed), (speed, -pull / far**2)],
            always=[speed > slowest, far > start / 2],
            never_falls=[far >= start, speed**2 - 2 * pull / far >= spare],
        )
