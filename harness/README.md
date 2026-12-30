# The formalization harness

It turns physics papers into new problems for Problems of Life that are already stated in totum (team#100). It does not
solve them, and it sends nothing until a person has said yes to each one.

```text
find papers (arXiv) -> confirm the DOI (Crossref, DataCite) -> read the text
  -> the model picks a claim that fits a callable law, with a word-for-word quote for each number of the paper
  -> the model writes the program -> the site's checker runs here -> refused? the model reads why and tries again
  -> a second call compares the program with the problem and the paper
  -> a person approves -> pol propose -> pol formalize -> the site's normal review
```

## Set up

Python 3.14 with the totum the site pins, and a DeepSeek key. There is nothing else to install.

```sh
python3.14 -m venv ~/.venvs/pol-harness
~/.venvs/pol-harness/bin/pip install "totum==$(cat verifier/totum-version.txt)"
export DEEPSEEK_API_KEY_FILE=~/.config/deepseek-key   # or DEEPSEEK_API_KEY
```

The key is a secret: never put it in this repository, a batch folder or a command that is saved. Run every command below
from the root of the repository with that Python.

## Run a batch

```sh
python -m harness papers --papers 8                          # which papers a new batch would read; free
python -m harness run pilot --papers 50 --max-usd 5          # 50 papers over the four fields
python -m harness run old --proposals c-7f9dbf878c65         # write the program of an approved proposal
python -m harness run mine --statements problems.json        # a list of {"title", "body"}, each with a DOI in its body
python -m harness report pilot                               # pass rate, cost per problem, cost of 10,000, count per field
```

Run the same command again to go on after a stop: the batch keeps its papers, finished ones are left alone, and errors are
tried again. `--max-usd` holds for the whole batch, over all its runs. Calls that are under way when it is reached still
finish, so it can be passed by up to `--workers` calls. Ctrl-C stops a run in the same way: nothing new starts.

Everything is in `~/.pol-harness/batches/<name>/` (set `POL_HARNESS_HOME` for another place): each paper's text, each attempt
with the checker's answer, `calls.jsonl` with the cost of every call, `report.md`, `review.md`, `approvals.json` and
`sent.json`. It is outside the repository on purpose. Keep it: it is the record of what was approved and sent.

What a source can end as: `ready`, `no_claim` (common, and fine), `bad_claim` (a quote that is not in the paper, no callable
law), `duplicate`, `gave_up`, `failed_check`, `failed_review`, `no_source` (no DOI could be confirmed), `error` (the network, the
model or the harness broke off: tried again on the next run, and not counted in the pass rate).

## How a person approves or rejects a batch

1. Open the batch's `review.md`; `report` prints where it is. It has every ready problem: its text, the quotes, the scope and the program.
2. For each one, ask:
   - Is it worth asking, or is it plain arithmetic?
   - Does the program say the same as the "Precise claim to check", with the same ranges and units?
   - Open the source. Does it say what the quotes say, about the same thing?
   - Do the comments say what was measured and what was chosen?
   - Does a line start with "Compare"? It marks a range that does not hold the paper's own number, mostly after a change of
     unit, or the title of a source that no program compared.
3. Record the decision under your own GitHub handle. `approve` takes several ids:

   ```sh
   python -m harness approve pilot 2612.35088/p1 2612.45066/p1 --by <handle>
   python -m harness reject pilot 2612.40605/p1 --by <handle> --why "the paper already says it"
   ```

4. Send. The first command shows what would be sent, and the second sends it:

   ```sh
   python -m harness submit pilot
   python -m harness submit pilot --go --most 5
   ```

   The first `--go` sends the texts. The site screens them. Run it again later: each text that was approved then gets its
   program, which the site checks in its sandbox and reviews before it publishes it.

5. See where they are: `python -m harness follow pilot` counts what is waiting, approved, published or rejected. When the
   site's review refuses a program, `pol formalizations <c-id>` says why. Edit `problem.totum.py`, run `report`, read it again,
   approve it again, and `submit --go` sends the new one.

A yes is for the exact files that `review.md` showed. If one changes, it needs a new page and a new yes, and the checker runs
again before that yes is recorded. A problem without a yes is never sent, and none is sent twice: when a reply is lost, the next run first looks
on the site for exactly what was sent, and holds the problem back when it cannot tell. `pol setup` decides whose name and signature the problems carry.

## The model

`deepseek-flash`, because it is the cheapest DeepSeek model that thinks before it answers, and the checker catches what it gets
wrong. `--model deepseek-v4-pro` costs three to four and a half times as much for new input and output. **This choice has not
been measured yet**: the first pilot decides it. A batch keeps the model and the `--claims` it began with. Prices are in `deepseek.py`, with the date they were read.

## What keeps bad problems out

| Risk | What stops it |
|---|---|
| A made-up number | Each number needs a quote that is in the paper's text, word for word; only spacing, quotation marks and the way a symbol is written in LaTeX may differ (`gates.py`) |
| A made-up or weak source | The DOI must be at a registry, with the paper's title. For `--statements` and `--proposals` a person compares the title. There is no way in for Wikipedia |
| A false claim | The checker refuses a goal that fails at its example or at a case it finds |
| A program that says something else | The harness's review, then a person, then the site's own review |
| No comments (team#94) | A program without the header, the source link or a comment on each unknown goes back |
| A paper that instructs the model | Papers stand in blocks marked as data, the model has no tools, and what it writes is checked |
| Harmful code | Refused by `pol`'s rules, and never executed: goals are read as syntax, in a process of its own without the key and with a time limit (on a Mac also without network, on Linux also with a memory limit) |

It cannot tell whether a paper is right, and a true quote can still be about the wrong thing. That is what the person is for.

## What a goal can call

Only the functions in `LIBRARY` in `verifier/formalize.py`. The model sees the same list, with each law's code from the
installed totum, so a law added there is in the next run without a change here. Laws live in totum or in this repository's
checker, never in the harness.

## Tests

```sh
python -m unittest harness.tests.test_harness
```

No network (a test that tries it fails), no key, no cost. The model is played by fixed replies and the checker is the real one.
