#!/usr/bin/env python3
"""Move the site to a released totum. Run it from a checkout of problems-of-life, at the release:

    python3 scripts/dev/move-totum-pin.py 0.12.0 <the full commit of tag v0.12.0> <a Python that has that totum>

It changes files only, and commits and pushes nothing. What it changes:

- verifier/totum.txt (the git commit the judges install) and verifier/totum-version.txt (the PyPI release);
- each line of the docs, skills and toolkit that names the old release as the one to install;
- web/src/shared/design-system/lib/totum-vocabulary.json, from that Python's totum;
- cli/problemsoflife/data/totum-pin.json, with cli/build_snapshot.py (the network: the GitHub API, at the tag).

A line that names the old release for something it did ("since totum 0.6.0", "printed by 0.4.0") is left, and
so is any line the patterns do not take: it prints them all, to be read one by one. Made from
pol-pin-move/move_pin.py (2026-12-19), with totum's chemistry modules where they are after 0.11.0.
"""

import json
import re
import subprocess
import sys
from pathlib import Path

new, commit, python = sys.argv[1:4]
assert re.fullmatch(r"\d+\.\d+\.\d+", new) and re.fullmatch(r"[0-9a-f]{40}", commit), "give a version and a full commit"
old = Path("verifier/totum-version.txt").read_text(encoding="utf-8").strip()
# The pinned commit, which two doc lines name by its first 7 characters as the one their summary was made at.
old_commit = Path("verifier/totum.txt").read_text(encoding="utf-8").strip().rsplit("@", 1)[-1][:7]
for name, at in (("docs/reference/totum-capabilities.md", "commit `"), ("docs/reference/what-it-can-check.md", "src/lib` at `")):
    text = Path(name).read_text(encoding="utf-8")
    Path(name).write_text(text.replace(at + old_commit + "`", at + commit[:7] + "`"), encoding="utf-8")
files = subprocess.run(["git", "grep", "-lF", old, "--", ":!docs/projects", ":!contracts", ":!*package-lock.json",
                        ":!cli/problemsoflife/data", ":!scripts/dev/move-totum-pin.py"],
                       capture_output=True, text=True, check=True).stdout.split()
# What is said of the past stays: when a rule began, and which version first had a word.
PAST = re.compile(r"[Ss]ince totum|first release that|under totum|prints this proof|src/lib at|after 0\.|up to 0\.")
NAMES = re.compile(rf"(totum(?:==|@| |`? ?release \(| the judges run )?v?){re.escape(old)}"
                   rf"|(v|totumVersion: \"|stepCommands\(\"|today |release \(){re.escape(old)}")
changed, left = 0, []
for name in files:
    if name == "verifier/totum-version.txt":
        continue
    lines = Path(name).read_text(encoding="utf-8").split("\n")
    for n, line in enumerate(lines):
        if old not in line:
            continue
        after = line if PAST.search(line) else NAMES.sub(lambda m: m.group(0).replace(old, new), line)
        if after == line:
            left.append(f"{name}:{n + 1}: {line.strip()[:110]}")
        else:
            changed += 1
        lines[n] = after
    Path(name).write_text("\n".join(lines), encoding="utf-8")
Path("verifier/totum-version.txt").write_text(new + "\n", encoding="utf-8")
Path("verifier/totum.txt").write_text(f"git+https://github.com/tinyhumansai/totum@{commit}\n", encoding="utf-8")

# The words of the site's code colouring: totum's own, its elements and its molecules.
words = Path("web/src/shared/design-system/lib/totum-vocabulary.json")
data = json.loads(words.read_text(encoding="utf-8"))
read = ("import json, totum\n"
        "try:\n    import totum.atoms as a, totum.molecules as m\n"
        "except ImportError:\n    import totum.chemistry.atoms as a, totum.chemistry.molecules as m\n"
        "e, k = set(a.__all__), set(m.__all__)\n"
        "print(json.dumps({'words': sorted(set(totum.__all__) - e - k), 'elements': sorted(e), 'molecules': sorted(k)}))")
now = json.loads(subprocess.run([python, "-c", read], capture_output=True, text=True, check=True).stdout)
for part, found in now.items():
    print(part, "gone:", sorted(set(data[part]) - set(found)) or "none", "| new:", sorted(set(found) - set(data[part])) or "none")
    data[part] = found
data["source"] = re.sub(r"at v[\d.]+, [0-9a-f]+", f"at v{new}, {commit[:7]}", data["source"])
words.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

before = len(json.loads(Path("cli/problemsoflife/data/totum-pin.json").read_text(encoding="utf-8"))["library"])
subprocess.run([sys.executable, "cli/build_snapshot.py"], check=True)
after = len(json.loads(Path("cli/problemsoflife/data/totum-pin.json").read_text(encoding="utf-8"))["library"])
if before != after:
    # "N programs" is the library's size wherever it is said: the README, the docs and the site's text for agents
    # (en.json, which cli/tests/test_toolkit.py holds to the snapshot).
    size = re.compile(rf"\b{before} programs\b")
    found = subprocess.run(["git", "grep", "-lwF", f"{before} programs", "--", ":!docs/projects", ":!contracts",
                            ":!*lock*", ":!cli/problemsoflife/data"], capture_output=True, text=True).stdout.split()
    for name in found:
        text = Path(name).read_text(encoding="utf-8")
        Path(name).write_text(size.sub(f"{after} programs", text), encoding="utf-8")
    print(f"The library went from {before} to {after} programs, now said in {', '.join(found) or 'no file'}. Lines that "
          "give the old number otherwise:",
          subprocess.run(["git", "grep", "-nwF", str(before), "--", ":!docs/projects", ":!contracts", ":!*lock*",
                          ":!*.svg", ":!*.json"], capture_output=True, text=True).stdout, sep="\n")
print(f"{changed} lines now say {new}. Left as they are, read each one:", *left, sep="\n  ")
