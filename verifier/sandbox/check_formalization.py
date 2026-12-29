"""Render one proposed problem's goal inside the same offline runtime used for answers."""

import argparse
import json
import sys
import tempfile
from pathlib import Path

from run_batch import DEFAULT_IMAGE, Docker, ensure_totum, mount_spec, sandbox_flags

ROOT = Path(__file__).resolve().parents[2]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("job", type=Path)
    parser.add_argument("result", type=Path)
    parser.add_argument("--runtime", choices=("runsc", "runc"), default="runsc")
    args = parser.parse_args()
    docker = Docker("formalization")
    try:
        spec = (ROOT / "verifier/totum.txt").read_text().strip()
        totum, _ = ensure_totum(docker, DEFAULT_IMAGE, spec)
        name = f"pol-formalization-{docker.run_id}"
        job = args.job.read_bytes()
        folder = Path(tempfile.mkdtemp(prefix="pol-formalization-"))
        docker.track(folder)
        source = folder / "job.json"
        source.write_bytes(job)
        source.chmod(0o644)
        outcome = docker.create(
            "container", name,
            ["run", "--rm", "--name", name, *docker.labels, *sandbox_flags(768, args.runtime, totum),
             "--mount", mount_spec("bind", ROOT / "verifier", "/opt/pol/verifier", readonly=True),
             "--mount", mount_spec("bind", ROOT / "cli/pol.py", "/opt/pol/cli/pol.py", readonly=True),
             "--mount", mount_spec("bind", source, "/opt/job.json", readonly=True),
             DEFAULT_IMAGE, "timeout", "--kill-after=1s", "30s", "python",
             "/opt/pol/verifier/formalize.py", "/opt/job.json", "-"],
            timeout=50,
        )
        if outcome.code in (None, 124, 137):
            return 124
        if outcome.code != 0:
            return 1
        result = json.loads(outcome.out)
        if not isinstance(result, dict) or result.get("lease") != json.loads(job)["lease"]:
            return 1
        args.result.write_bytes(outcome.out)
        return 0
    finally:
        docker.sweep()


if __name__ == "__main__":
    sys.exit(main())
