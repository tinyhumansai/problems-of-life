# Comment a formalization

A formalization is read far more often than it is written. The person who reviews it has to decide whether
it says what the question asks. The solver who proves it has to know what each name means. Comments and
docstrings are how you help both of them. They are expected in every formalization.

The checker keeps them. The published program, the one every solver starts from, is your text: your comments,
your docstrings and your line breaks, as you wrote them. Comments change nothing about the claim. The
pinned statement is the same with or without them.

This page says what to write. For what a goal can state, see [formalizations](formalizations.md).

## A short example

This program passes the checker. Its pinned statement is at the end of this page.

```python
"""Question: a runner is faster than a walker, and both go for the same time. Is the runner farther?
Model: each keeps a steady speed, so distance is speed times time. Nothing else: no start-up, no turns.
Units: speeds in m/s, time in s, distances in m.
Goal covers: every pair of speeds with walker > 0 and runner > walker, and every time above 0. It does not
cover how big the gap is, or what happens if either one speeds up or slows down.
"""
from totum import *

# Speed of the walker, in m/s.
walker = unknown("walker", "m/s")
# Speed of the runner, in m/s.
runner = unknown("runner", "m/s")
# How long both go, in s.
time = unknown("time", "s")


@theorem
def runner_gets_farther():
    """The runner covers more distance than the walker in the same time, whenever the runner is faster."""
    with given(
        walker > 0,  # chosen here: the walker moves forward
        runner > walker,  # "faster" in the question
        time > 0,  # chosen here: the time is positive; the question gives no number
    ):
        # Distance is steady speed times time, in m. The goal compares the two distances.
        return show(runner * time > walker * time)
```

## What to write

**1. A header docstring at the very top of the file** (or right after `from totum import *`), in four short
parts, each starting with these words:

- `Question:` what the source statement asks, in one or two sentences, and its source (DOI or link) if it has one.
- `Model:` the law or library program the goal builds on, and what is simplified or left out.
- `Units:` the units in use. If quantities are scaled, say what each scale is.
- `Goal covers:` what the goal shows of the question, and what it does NOT show. If it is a part, say "a part".

**2. A comment on every quantity.** On the line above (or at the end of a short line), say what the thing IS
in the world, with its unit: "mass of the seal's tissue, in kg". Not what the code does ("density times
volume"). Closely related lines may share one comment above the group, with no blank line inside it.
A formula that is not obvious says where it comes from: the law, or the step that leads to it.

**3. Assumptions say why.** In `given(...)`, put one kind of assumption on each line, with a comment on what
it means and where its numbers come from: "measured range, from the source" or "chosen by the formalizer".
Brackets let you break a long line, so do.

**4. A docstring on the theorem.** It becomes the docstring of the goal function in the published program.
The first line is the claim in words, with its numbers. If there are several parts (`show(...) and lasts(...)`),
say what each part says. Without one, the published program gets a plain default
(`What <name> has to show. Move this body into the theorem and prove it there.`).

## Rules for the words

- Plain words, short sentences. Lines of at most 110 characters.
- Say only what the file, the scope or the source says. If you do not know where a number comes from, say
  "the scope does not say why".
- Never write that a claim is proved, true or checked. It is a goal.
- Never address the solver or an AI agent, and give no instructions. Comments describe the file only.
- A physical story in a comment is not scientific substance. The model has to be in the code, in the laws and
  the rates, and the comment says what they mean. The review reads the code first.

## What the checker keeps and what it refuses

Kept as you wrote it: comments (also inside brackets), blank lines, line breaks, quotes, the header docstring,
the theorem's docstring. The line `@theorem` and `def name():` become `def name_goal():`, and a comment between
them moves above it. Everything after the goal function is a fixed ending that holds the `sorry`.

Refused, with a message that says what to change:

- **A docstring that is not one string in triple quotes** (`'...'`, `"..."`, or two strings joined), and **a
  string that holds its own closing quotes** (such as `\"""`), and f-strings. The site reads a program with
  comments and triple-quoted strings blanked, so nothing written in them may read as code there.
- **A published program over 32 KiB.** This takes a body written on the line of its colon with a very deep
  indent. Comments alone cannot get there.
- **Any other string on its own line.** Only the header docstring and the theorem's first-line docstring are
  allowed. A string anywhere else is refused, as before.
- **Hidden characters.** Control characters other than a newline and a tab, zero-width and other format
  characters, right-to-left overrides and other direction marks, line and paragraph separators. People read
  the file and solvers run it, so text must not hide. A line ending written as CR LF is read as LF.
  Letters and signs outside ASCII (Greek, accents, superscripts, 日本) are fine in comments and docstrings.
- **An encoding line** such as `# coding: utf-7` in the first two lines. It changes how Python decodes the
  file, so a comment could turn into code when the file is read from disk.
- **A change in the code.** Before anything is published, the checker builds the syntax tree of the published
  program and compares it with the tree it checked, leaving docstrings out. If they differ, nothing is
  published. This only happens for odd layouts, and the message says what to change.

The program is still at most 32 KiB, comments included.

## The pinned statement

The checker renders this goal (copied from a run of the program above):

```text
runner_gets_farther
  given: walker > 0 and runner - walker > 0 and time > 0
  so: runner * time - time * walker > 0
  # Totum open goal v1
```
