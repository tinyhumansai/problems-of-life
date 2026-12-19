#!/usr/bin/env python3
"""Run each answer of a claimed batch in its own locked-down container, then upload what it left.

This is job `run` of verify.yml. It runs untrusted code, so it holds no secrets, and nothing it
uploads is trusted: the judge reads the outputs as data. The protocol is docs/answer-protocol.md,
sections 4.1 (the claim read here) and 4.2 (how each answer is run and reported). What is isolated,
and how, is in verifier/sandbox/README.md.

Usage:
  python3 verifier/sandbox/run_batch.py --claim claim.json [--work DIR] [--image IMAGE]
                                        [--runtime runc|runsc] [--parallel N]

Exit code 0 when every answer's meta.json was uploaded (an answer that could not be checked for a
reason outside its control carries an `infra` code), 1 when any was not, 2 when the arguments or the
claim cannot be used. Standard library only; drives the `docker` CLI, never through a shell. It prints
one line per answer and never a URL, a form field, an answer or a log: the Actions log is public.
"""

from __future__ import annotations

import argparse
import atexit
import configparser
import csv
import hashlib
import http.client
import io
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, wait
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import TypeVar

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "cli"))
from pol import ProgramRefused, review_program

# python:3.14-slim, pinned to its multi-arch index digest (docker image inspect, RepoDigests), 2026-12-14.
# totum 0.6.0 needs Python 3.14 or later: pip refuses to install it on 3.12.
DEFAULT_IMAGE = "python:3.14-slim@sha256:03d49e06b761277805c529646a538515c22d7b1e2240fc62b704b0e027a2ae2e"
CACHE = Path.home() / ".cache" / "pol-runner"  # under $HOME: Colima shares only $HOME with its VM
DOCKER = shutil.which("docker") or "docker"
NOBODY = "65534:65534"
TOTUM_MOUNT = "/opt/totum"
ANSWER_NAME = "problem.totum.py"  # totum refuses any other suffix, *.chem.py included
WORK_MOUNT = "/work"  # the answer's folder, read-only: problem.totum.py, or every file of a version 2 answer
READY = ".pol-ready"  # written into a totum install once it is complete
PIDS_LIMIT = 256
WATCHDOG_GRACE = 15  # seconds past wallSeconds before the host runs `docker kill`
MAX_ANSWER_BYTES = 262_144  # protocol 1: an answer file is 1-262144 bytes
MAX_SET_FILES = 32  # protocol 1.1: a version 2 answer has 1-32 files
MAX_SET_BYTES = 524_288  # and at most 524,288 bytes in all
MAX_PARALLEL = 32
DOWNLOADS_AT_ONCE = 8
HTTP_TIMEOUT = 60
RETRY_DELAYS = (1, 2, 4)  # seconds to wait before each of the three retries
USER_AGENT = "problems-of-life-runner/1"
LIMIT_RANGES = {
    "cpuSeconds": (1, 86_400),
    "wallSeconds": (1, 86_400),
    "memoryMb": (32, 1_048_576),
    "proofsBytes": (0, 64 << 20),
    "logBytes": (0, 64 << 20),
}

BATCH_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
SHA256 = re.compile(r"^[0-9a-f]{64}$")
IMAGE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/:@+-]{0,254}$")
FIELD_NAME = re.compile(r"^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,128}$")
TOTUM_SPEC = re.compile(r"git\+https://github\.com/tinyhumansai/totum@([0-9a-f]{40})")
ENTRY_POINT = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*):([A-Za-z_][A-Za-z0-9_]*)$")
STAMP = re.compile(r"^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(Z|[+-]\d\d:\d\d)$")
URL_TEXT = re.compile(r"[A-Za-z][A-Za-z0-9+.-]*://\S+")
NAME_PART = re.compile(r"^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$")  # protocol 1.1: never ".", ".." or empty

# The answer's container runs this as user 65534. The two limits, the Python line, the entry's path and
# the gaps option arrive as $1-$5, so nothing from the claim is ever pasted into shell text. $5 is
# --no-sorry for an answer, and --sorries for a reduction, whose stated pieces are gaps on purpose
# (docs/answer-protocol.md 14.3): it lists them in the log, and the judge reads what rests on them.
RUN_SCRIPT = 'ulimit -t "$1" && exec timeout -s KILL "$2" python -c "$3" "$5" --proofs /out/proofs.json "$4" > /out/run.log 2>&1'
# The same command shape, once per batch: proves the image, the limits and totum work in the sandbox.
CHECK_SCRIPT = 'ulimit -t "$1" && exec timeout -s KILL "$2" python -c "$3" --help'
# Prints one output: its full size on the first line, then its bytes cut to $2. A regular file only,
# never through a symlink. Exit 3: no such file.
READ_SCRIPT = (
    '[ -f "$1" ] && [ ! -L "$1" ] && [ -r "$1" ] || exit 3; '
    'size=$(stat -c %s -- "$1") || exit 4; echo "$size"; exec head -c "$2" -- "$1"'
)
# Installs the pinned totum (trusted code) once per spec. Precompiling makes each answer start faster.
INSTALL_SCRIPT = (
    "pip install --quiet --no-cache-dir --no-deps --no-input --disable-pip-version-check "
    f'--progress-bar off --target {TOTUM_MOUNT} "$1" || exit; '
    f"python -m compileall -q {TOTUM_MOUNT} > /dev/null 2>&1 || true"
)
# The self-test answer, run once per batch exactly as every answer runs. What it prints lands in run.log
# and what it writes lands in /out, by the same paths as a real answer's outputs. @TOKEN@ is new each time.
CANARY_PROGRAM = 'token = "@TOKEN@"\nprint(token)\nwith open("/out/canary", "w") as out:\n    out.write(token)\n'
CANARY_SECONDS = 60  # the self-test answer's wall limit
SELF_TEST_FAILED = "the sandbox runtime could not pass its self-test"

T = TypeVar("T")
_print_lock = threading.Lock()


def say(text: str) -> None:
    with _print_lock:
        print(text, flush=True)


def clean(text: str, limit: int = 160) -> str:
    """Text from a tool, made safe for the public log: no URLs, printable ASCII, short."""
    text = URL_TEXT.sub("<url>", " ".join(text.split()))
    return "".join(c if " " <= c <= "~" else "?" for c in text)[:limit]


def is_int(value: object, low: int, high: int) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and low <= value <= high


def is_http_url(value: object) -> bool:
    if not isinstance(value, str) or len(value) > 16_384:
        return False
    parts = urllib.parse.urlsplit(value)
    return parts.scheme in ("http", "https") and bool(parts.netloc)


class Infra(Exception):
    """The check could not run for a reason that is not the answer's fault (protocol 4.2, `infra`)."""

    def __init__(self, code: str, why: str):
        super().__init__(why)
        self.code, self.why = code, why


class SetupError(Exception):
    """The batch cannot run at all. Every answer is then reported with infra `docker_error`."""


class Stopping(Exception):
    """The runner was told to stop (SIGTERM or SIGINT)."""


class Refused(Exception):
    """An HTTP request failed for good. Its message is a status code or an error type, never a URL."""


# --- docker ------------------------------------------------------------------------------------------


@dataclass
class Result:
    code: int | None  # None: docker did not finish in time and was killed
    out: bytes
    err: bytes

    def why(self, what: str, last: bool = False) -> str:
        """A short description of a failed docker command, safe for the public log."""
        if self.code is None:
            return f"{what}: docker did not finish in time"
        lines = [line for line in self.err.decode("utf-8", "replace").splitlines() if line.strip()]
        line = clean(lines[-1] if last else lines[0]) if lines else ""
        return f"{what}: docker exit {self.code}" + (f" ({line})" if line else "")


class Docker:
    """Runs the docker CLI and remembers what it made, so that a stop or an exit removes all of it.

    Every container and volume gets the labels pol.batch=<batch> and pol.run=<random, this process>;
    the final sweep removes whatever still carries this process's pol.run label.
    """

    def __init__(self, batch: str):
        self.run_id = secrets.token_hex(6)
        self.labels = ["--label", f"pol.batch={batch}", "--label", f"pol.run={self.run_id}"]
        self.lock = threading.RLock()  # held while creating, so that a stop never misses a new container
        self.stopping = False
        self.containers: set[str] = set()
        self.volumes: set[str] = set()
        self.paths: set[Path] = set()
        self.children: set[subprocess.Popen] = set()
        self.children_lock = threading.RLock()

    def call(self, args: list[str], timeout: float) -> Result:
        try:
            child = subprocess.Popen(
                [DOCKER, *args], stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE
            )
        except OSError as error:
            return Result(127, b"", f"cannot start docker: {type(error).__name__}".encode())
        with self.children_lock:
            self.children.add(child)
        try:
            out, err = child.communicate(timeout=timeout)
            return Result(child.returncode, out, err)
        except subprocess.TimeoutExpired:
            child.kill()
            out, err = child.communicate()
            return Result(None, out, err)
        finally:
            with self.children_lock:
                self.children.discard(child)

    def create(self, kind: str, name: str, args: list[str], timeout: float = 120) -> Result:
        """`docker run -d` or `docker volume create`, remembered before it exists."""
        with self.lock:
            if self.stopping:
                raise Stopping()
            (self.containers if kind == "container" else self.volumes).add(name)
            return self.call(args, timeout)

    def remove(self, containers: list[str], volumes: list[str]) -> None:
        if containers:
            self.call(["rm", "-f", *containers], 60)  # removes each one that exists
            with self.lock:
                self.containers.difference_update(containers)
        for volume in volumes:
            for _ in range(5):  # a just-removed container can hold its volume for a moment
                if self.call(["volume", "rm", "-f", volume], 30).code == 0:
                    with self.lock:
                        self.volumes.discard(volume)
                    break
                time.sleep(0.5)

    def track(self, path: Path) -> None:
        with self.lock:
            self.paths.add(path)

    def forget(self, path: Path) -> None:
        shutil.rmtree(path, ignore_errors=True)
        with self.lock:
            self.paths.discard(path)

    def sweep(self) -> None:
        """Remove every container, volume and file this process made that is still there."""
        with self.lock:
            names, volumes, paths = sorted(self.containers), set(self.volumes), list(self.paths)
        listed = self.call(["ps", "-aq", "--filter", f"label=pol.run={self.run_id}"], 60)
        ids = listed.out.decode("ascii", "replace").split() if listed.code == 0 else []
        if ids or names:
            self.call(["rm", "-f", *ids, *names], 120)
        listed = self.call(["volume", "ls", "-q", "--filter", f"label=pol.run={self.run_id}"], 60)
        volumes |= set(listed.out.decode("ascii", "replace").split()) if listed.code == 0 else set()
        self.remove([], sorted(volumes))
        for path in paths:
            self.forget(path)

    def stop(self) -> None:
        """Stop starting things, kill the docker commands in flight, and remove everything."""
        held = self.lock.acquire(timeout=30)
        try:
            self.stopping = True
        finally:
            if held:
                self.lock.release()
        with self.children_lock:
            children = list(self.children)
        for child in children:
            try:
                child.kill()
            except OSError:
                pass
        self.sweep()


def mount_spec(kind: str, source: str | Path, target: str, readonly: bool = False) -> str:
    """A --mount value. Docker reads it as CSV, so a comma or a quote in a path is quoted, not split."""
    text = str(source)
    if any(c in text for c in "\r\n\0"):
        raise ValueError("a path with a line break cannot be mounted")
    fields = [f"type={kind}", f"source={text}", f"target={target}"] + (["readonly"] if readonly else [])
    buffer = io.StringIO()
    csv.writer(buffer, lineterminator="").writerow(fields)
    return buffer.getvalue()


def sandbox_flags(memory_mb: int, runtime: str | None, totum: Path) -> list[str]:
    """The container an answer runs in: no network, read-only root, no capabilities, user 65534,
    a PID, memory and CPU limit, no swap, no core dumps, no log kept by docker."""
    flags = [
        "--network", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
        "--user", NOBODY, "--pids-limit", str(PIDS_LIMIT),
        "--memory", f"{memory_mb}m", "--memory-swap", f"{memory_mb}m", "--cpus", "1",
        "--init", "--log-driver", "none", "--ulimit", "core=0",
        "--tmpfs", "/tmp:size=64m", "--workdir", "/tmp",
        "-e", "HOME=/tmp", "-e", f"PYTHONPATH={TOTUM_MOUNT}",
        "-e", "PYTHONDONTWRITEBYTECODE=1", "-e", "PYTHONUNBUFFERED=1",
        "--mount", mount_spec("bind", totum, TOTUM_MOUNT, readonly=True),
    ]  # fmt: skip
    if runtime:
        flags += ["--runtime", runtime]
    return flags


# --- HTTP --------------------------------------------------------------------------------------------


class _NoRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # a presigned link never redirects: refuse to follow one
        return None


OPENER = urllib.request.build_opener(_NoRedirects())


def retrying(action: Callable[[], T]) -> T:
    """Run an HTTP action, retrying network errors and 5xx answers three times with backoff."""
    for delay in (*RETRY_DELAYS, None):
        try:
            return action()
        except urllib.error.HTTPError as error:
            try:
                error.close()  # frees the connection; an error built without a body has nothing to close
            except Exception:
                pass
            if error.code < 500 or delay is None:
                raise Refused(f"HTTP {error.code}") from None
        except (OSError, http.client.HTTPException) as error:
            if delay is None:
                reason = getattr(error, "reason", None)
                raise Refused(type(reason if isinstance(reason, BaseException) else error).__name__) from None
        time.sleep(delay)
    raise AssertionError("unreachable")


def download(url: str, cap: int) -> bytes:
    """GET a presigned link, reading at most `cap` bytes."""

    def once() -> bytes:
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
        with OPENER.open(request, timeout=HTTP_TIMEOUT) as response:
            if response.status != 200:
                raise Refused(f"HTTP {response.status}")
            data = bytearray()
            while len(data) < cap:
                chunk = response.read(min(1 << 16, cap - len(data)))
                if not chunk:
                    break
                data += chunk
            return bytes(data)

    return retrying(once)


@dataclass(frozen=True)
class Form:
    """A presigned POST: the URL and the fields that must come before the file."""

    url: str
    fields: dict[str, str]


def parse_form(value: object) -> Form:
    if not isinstance(value, dict):
        raise ValueError("no upload form")
    url, fields = value.get("url"), value.get("fields", {})
    if not is_http_url(url) or not isinstance(fields, dict):
        raise ValueError("malformed upload form")
    for name, text in fields.items():
        if not FIELD_NAME.match(name) or name == "file" or not isinstance(text, str):
            raise ValueError("malformed upload form field")
    return Form(url, dict(fields))


def multipart(fields: dict[str, str], filename: str, content: bytes, content_type: str) -> tuple[str, bytes]:
    """A multipart/form-data body for a presigned POST: every field first, then the file, named `file`."""
    encoded = [(name, text.encode("utf-8")) for name, text in fields.items()]
    while True:
        boundary = "pol-" + secrets.token_hex(20)
        marker = boundary.encode("ascii")
        if marker not in content and not any(marker in text for _, text in encoded):
            break
    lines: list[bytes] = []
    for name, text in encoded:
        lines += [b"--" + marker, f'Content-Disposition: form-data; name="{name}"'.encode("ascii"), b"", text]
    lines += [
        b"--" + marker,
        f'Content-Disposition: form-data; name="file"; filename="{filename}"'.encode("ascii"),
        f"Content-Type: {content_type}".encode("ascii"),
        b"",
        content,
        b"--" + marker + b"--",
        b"",
    ]
    return boundary, b"\r\n".join(lines)


def upload(form: Form, filename: str, content: bytes, content_type: str) -> None:
    """POST one file to a presigned form. 200, 201 and 204 are success."""
    boundary, body = multipart(form.fields, filename, content, content_type)

    def once() -> None:
        request = urllib.request.Request(
            form.url,
            data=body,
            method="POST",
            headers={"Content-Type": f"multipart/form-data; boundary={boundary}", "User-Agent": USER_AGENT},
        )
        with OPENER.open(request, timeout=HTTP_TIMEOUT) as response:
            response.read(1 << 16)
            if response.status not in (200, 201, 204):
                raise Refused(f"HTTP {response.status}")

    retrying(once)


# --- setup, once per batch ---------------------------------------------------------------------------


@dataclass(frozen=True)
class Sandbox:
    image: str
    runtime: str | None
    totum: Path
    code: str  # the `python -c` line that starts totum's command, e.g. from totum.cli import main


def totum_tarball(spec: object) -> str:
    """Require an exact commit of Totum before installing code in the setup container."""
    match = TOTUM_SPEC.fullmatch(spec) if isinstance(spec, str) else None
    if not match:
        raise SetupError("the claim's totum spec must pin a full commit of tinyhumansai/totum")
    return f"https://github.com/tinyhumansai/totum/archive/{match[1]}.tar.gz"



def ensure_totum(docker: Docker, image: str, spec: object) -> tuple[Path, bool]:
    """The totum library for this spec, installed once into ~/.cache/pol-runner/totum-<sha256 of spec>.
    Returns the folder, and whether it was installed now."""
    url = totum_tarball(spec)
    assert isinstance(spec, str)
    final = CACHE / f"totum-{hashlib.sha256(spec.encode('utf-8')).hexdigest()}"
    if (final / READY).is_file():
        return final, False
    CACHE.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix=f"{final.name}.part-", dir=CACHE))
    docker.track(staging)
    try:
        staging.chmod(0o755)  # user 65534 reads it in every answer's container
        installed = docker.call(
            ["run", "--rm", "--name", f"pol-setup-{secrets.token_hex(4)}", *docker.labels,
             "--user", f"{os.getuid()}:{os.getgid()}", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
             "-e", "HOME=/tmp", "--mount", mount_spec("bind", staging, TOTUM_MOUNT),
             image, "sh", "-c", INSTALL_SCRIPT, "sh", url],
            900,
        )  # fmt: skip
        if installed.code != 0:
            raise SetupError(installed.why("totum install", last=True))
        (staging / READY).write_text(spec + "\n", encoding="utf-8")
        if final.exists() and not (final / READY).is_file():
            shutil.rmtree(final, ignore_errors=True)  # an unfinished copy left by an older version
        try:
            staging.rename(final)
        except OSError:
            if not (final / READY).is_file():  # another run finished the same install first: use that
                raise SetupError("could not keep the totum install") from None
        return final, True
    finally:
        docker.forget(staging)  # gone after the rename; a failed install is never kept


def entry_point(totum: Path) -> tuple[str, str]:
    """totum's console script as pip recorded it, e.g. ("totum.cli", "main"). A totum from before 3ae335d
    (2026-12-14) is the package `chemlean`, with no such script, and is refused here."""
    found = sorted(totum.glob("totum-*.dist-info/entry_points.txt"))
    if len(found) != 1:
        raise SetupError("the totum install has no single totum entry_points.txt")
    parser = configparser.ConfigParser(interpolation=None, delimiters=("=",))
    parser.optionxform = str  # type: ignore[assignment,method-assign]
    try:
        parser.read_string(found[0].read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, configparser.Error) as error:
        raise SetupError(f"cannot read totum's entry points: {type(error).__name__}") from None
    match = ENTRY_POINT.match(parser.get("console_scripts", "totum", fallback="").strip())
    if not match:
        raise SetupError("totum has no console script of the form module:function")
    return match[1], match[2]


def check_sandbox(docker: Docker, image: str, runtime: str | None, totum: Path, code: str) -> None:
    """Run `totum --help` the way every answer will run, with no network, before any answer runs."""
    checked = docker.call(
        ["run", "--rm", "--name", f"pol-check-{secrets.token_hex(4)}", *docker.labels,
         *sandbox_flags(256, runtime, totum), image, "sh", "-c", CHECK_SCRIPT, "sh", "60", "120", code],
        300,
    )  # fmt: skip
    if checked.code != 0:
        raise SetupError(checked.why("sandbox check", last=True))
    text = checked.out.decode("utf-8", "replace")
    if "--no-sorry" not in text or "--proofs" not in text:
        raise SetupError("this totum has no --no-sorry or --proofs option")


def prepare(docker: Docker, image: str, runtime: str | None, spec: object, work: Path) -> Sandbox:
    started = time.monotonic()
    version = docker.call(["version", "--format", "{{.Server.Version}}"], 60)
    if version.code != 0:
        raise SetupError(version.why("docker version"))
    if docker.call(["image", "inspect", "--format", "{{.Id}}", image], 60).code != 0:
        pulled = docker.call(["pull", "--quiet", image], 900)
        if pulled.code != 0:
            raise SetupError(pulled.why("docker pull", last=True))
    totum, fresh = ensure_totum(docker, image, spec)
    module, function = entry_point(totum)
    code = f"import sys; from {module} import {function}; sys.exit({function}())"
    check_sandbox(docker, image, runtime, totum, code)
    box = Sandbox(image, runtime, totum, code)
    self_test(docker, box, work)
    say(
        f"setup: docker {clean(version.out.decode('utf-8', 'replace'), 40)}, totum {'installed' if fresh else 'cached'}, "
        f"runs {module}:{function}, sandbox checked, self-test passed, {time.monotonic() - started:.1f} s"
    )
    return box


# --- one answer --------------------------------------------------------------------------------------


@dataclass(frozen=True)
class Limits:
    cpu: int
    wall: int
    memory: int
    proofs: int
    log: int


@dataclass
class Item:
    """One answer of the claim, after its file was downloaded and checked."""

    index: int
    short: str  # first 8 characters of the id, for names and the log
    ident: str = ""
    attempt: int = 0
    forms: dict[str, Form] | None = None
    limits: Limits | None = None
    folder: Path | None = None  # holds the checked problem.totum.py, or every file of a version 2 answer
    entry: str = ANSWER_NAME  # the file to run, relative to the folder
    reduction: bool = False  # a reduction (protocol 14): it runs without --no-sorry
    infra: Infra | None = None  # set when the answer cannot be run
    unreportable: str = ""  # set when there is no way to upload its meta.json
    started: bool = False  # its own container was started (or may have been): from then a failure counts


@dataclass
class Ran:
    exit_code: int
    timed_out: bool
    oom_killed: bool
    wall_ms: int
    proofs: bytes  # cut to proofsBytes
    proofs_size: int  # the full size the answer wrote: meta.json reports this, so the judge can say "too large"
    log: bytes  # cut to logBytes
    log_size: int
    extra: bytes = b""  # one more file from /out, read only by the self-test


@dataclass
class Outcome:
    short: str
    meta: dict | None
    uploaded: bool
    note: str = ""


def read_limits(entry: dict) -> Limits:
    limits = entry.get("limits")
    if not isinstance(limits, dict):
        raise Infra("docker_error", "the claim gives no limits")
    for key, (low, high) in LIMIT_RANGES.items():
        if not is_int(limits.get(key), low, high):
            raise Infra("docker_error", f"limit {key} is missing or out of range")
    return Limits(
        limits["cpuSeconds"], limits["wallSeconds"], limits["memoryMb"], limits["proofsBytes"], limits["logBytes"]
    )


def set_name_ok(name: object) -> bool:
    """Protocol 1.1: a plain relative path of 1-8 parts, at most 200 bytes, ending in .totum.py."""
    if not isinstance(name, str) or not 0 < len(name.encode("utf-8")) <= 200 or not name.endswith(".totum.py"):
        return False
    parts = name.split("/")
    return len(parts) <= 8 and all(NAME_PART.match(part) for part in parts)


def fetch_set(entry: dict, work: Path, item: Item, docker: Docker) -> Path:
    """A version 2 answer (protocol 4.1): download every file, check each size and SHA-256, and write them
    0644 at their names in a new folder under work. Names that could leave the folder are refused."""
    files, run = entry.get("files"), entry.get("entry")
    if not isinstance(files, list) or not 1 <= len(files) <= MAX_SET_FILES:
        raise Infra("download_failed", "the claim's file list is empty or too long")
    wanted: list[tuple[str, str, str, int]] = []
    seen: set[str] = set()
    for file in files:
        if not isinstance(file, dict):
            raise Infra("download_failed", "the claim's file list is malformed")
        name, url, digest, size = file.get("name"), file.get("url"), file.get("sha256"), file.get("size")
        if not set_name_ok(name) or not is_http_url(url) or not isinstance(digest, str) or not SHA256.match(digest.lower()):
            raise Infra("download_failed", "the claim's file list is malformed")
        if not is_int(size, 1, MAX_ANSWER_BYTES) or name.lower() in seen:
            raise Infra("download_failed", "the claim's file list is malformed")
        seen.add(name.lower())
        wanted.append((name, url, digest.lower(), size))
    for name, *_ in wanted:  # a name that is also another's folder
        parts = name.lower().split("/")
        if any("/".join(parts[:i]) in seen for i in range(1, len(parts))):
            raise Infra("download_failed", "the claim's file list is malformed")
    if sum(size for *_, size in wanted) > MAX_SET_BYTES:
        raise Infra("download_failed", "the claim's files are over the size limit")
    if run not in {name for name, *_ in wanted}:
        raise Infra("download_failed", "the claim's entry is not one of its files")
    got: list[tuple[str, bytes]] = []
    for name, url, digest, size in wanted:
        try:
            data = download(url, size + 1)
        except Refused as error:
            raise Infra("download_failed", f"download: {error}") from None
        if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
            raise Infra("hash_mismatch", "a file's size or sha256 differs from the claim")
        got.append((name, data))
    try:
        folder = store_answer(work, f"answer-{item.index + 1:04d}", got[0][1], docker, got[0][0])
        for name, data in got[1:]:
            write_file(folder, name, data)
    except OSError as error:
        raise Infra("download_failed", f"cannot store the files: {type(error).__name__}") from None
    item.entry = str(run)
    return folder


def fetch(entry: dict, work: Path, item: Item, docker: Docker) -> Path:
    """Download the answer, check its size and SHA-256, and write it 0644 into a new folder under work."""
    if entry.get("file") is None and "files" in entry:
        return fetch_set(entry, work, item, docker)
    file = entry.get("file")
    if not isinstance(file, dict):
        raise Infra("download_failed", "the claim gives no file")
    url, digest, size = file.get("url"), file.get("sha256"), file.get("size")
    if not is_http_url(url) or not isinstance(digest, str) or not SHA256.match(digest.lower()):
        raise Infra("download_failed", "the claim's file link or sha256 is malformed")
    if not is_int(size, 1, MAX_ANSWER_BYTES):
        raise Infra("download_failed", "the claim's file size is out of range")
    assert isinstance(url, str) and isinstance(size, int)
    try:
        data = download(url, size + 1)
    except Refused as error:
        raise Infra("download_failed", f"download: {error}") from None
    if len(data) != size or hashlib.sha256(data).hexdigest() != digest.lower():
        raise Infra("hash_mismatch", "the file's size or sha256 differs from the claim")
    try:
        return store_answer(work, f"answer-{item.index + 1:04d}", data, docker)
    except OSError as error:
        raise Infra("download_failed", f"cannot store the file: {type(error).__name__}") from None


def source_refusal(source: Path) -> bytes:
    """Return the source diagnostic before running the exact bytes stored by the runner."""
    try:
        review_program(source.read_bytes().decode("utf-8"))
    except UnicodeDecodeError:
        return b"The answer must be UTF-8 text.\n"
    except ProgramRefused as error:
        return f"Source refused: {error}\n".encode()
    return b""


def store_answer(work: Path, name: str, data: bytes, docker: Docker, file: str = ANSWER_NAME) -> Path:
    """Write an answer 0644 as problem.totum.py (or `file`) in a new folder under work, and return the folder."""
    folder = work / f"{name}-{secrets.token_hex(4)}"
    docker.track(folder)
    folder.mkdir(mode=0o755)
    folder.chmod(0o755)  # whatever the umask: user 65534 reads it
    write_file(folder, file, data)
    return folder


def write_file(folder: Path, name: str, data: bytes) -> None:
    """Write one file 0644 at a checked relative name under folder, making its folders 0755. A file that
    is already there, or a symlink on the way, is an error: nothing is written outside the folder."""
    parts = name.split("/")
    here = folder
    for part in parts[:-1]:
        here = here / part
        try:
            here.mkdir(mode=0o755)
            here.chmod(0o755)
        except FileExistsError:
            if here.is_symlink() or not here.is_dir():
                raise
    fd = os.open(here / parts[-1], os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o644)
    with os.fdopen(fd, "wb") as out:
        os.fchmod(out.fileno(), 0o644)
        out.write(data)


def take(index: int, entry: object, work: Path, docker: Docker) -> Item:
    """Phase one, for every answer at once: read its entry and download its file. Presigned links last
    15 minutes, and a batch can run for longer, so no download waits for an earlier answer to finish."""
    item = Item(index, f"#{index + 1}")
    if not isinstance(entry, dict):
        item.unreportable = "the entry is not an object"
        return item
    ident, attempt, uploads = entry.get("id"), entry.get("attempt"), entry.get("uploads")
    if isinstance(ident, str):
        item.short = re.sub(r"[^A-Za-z0-9]", "", ident[:8]) or item.short.lstrip("#")
    try:
        if not isinstance(ident, str) or not 0 < len(ident) <= 200 or not ident.isprintable():
            raise ValueError("no usable id")
        if not is_int(attempt, 1, 1_000_000):
            raise ValueError("no usable attempt")
        if not isinstance(uploads, dict):
            raise ValueError("no upload forms")
        meta_form = parse_form(uploads.get("meta"))
    except ValueError as error:
        item.unreportable = str(error)
        return item
    assert isinstance(attempt, int)
    item.ident, item.attempt, item.forms = ident, attempt, {"meta": meta_form}
    item.reduction = entry.get("reduction") is True
    try:
        try:
            item.forms["proofs"] = parse_form(uploads.get("proofs"))
            item.forms["log"] = parse_form(uploads.get("log"))
        except ValueError as error:
            raise Infra("output_read_failed", f"cannot upload outputs: {error}") from None
        item.limits = read_limits(entry)
        item.folder = fetch(entry, work, item, docker)
    except Infra as error:
        item.infra = error
    except Exception as error:  # a bug here must not stop the batch
        item.infra = Infra("download_failed", f"runner error: {type(error).__name__}")
    return item


def stamp(text: object) -> datetime | None:
    """A docker time (nanoseconds, Z) as a datetime. Python 3.11 reads at most 6 fraction digits."""
    match = STAMP.match(text) if isinstance(text, str) else None
    if not match:
        return None
    zone = "+00:00" if match[3] == "Z" else match[3]
    return datetime.fromisoformat(f"{match[1]}.{(match[2] or '').ljust(6, '0')[:6]}{zone}")


def container_ms(state: dict) -> int | None:
    """How long the container ran, from docker's own clock."""
    start, end = stamp(state.get("StartedAt")), stamp(state.get("FinishedAt"))
    if start is None or end is None or start.year < 2000 or end < start:
        return None
    return int((end - start) / timedelta(milliseconds=1))


def read_output(docker: Docker, reader: str, path: str, limit: int) -> tuple[int, bytes]:
    """One output file through the reader container: its full size, and its bytes cut to `limit`.
    (0, b"") when it is missing, a symlink or not a regular file."""
    result = docker.call(["exec", reader, "sh", "-c", READ_SCRIPT, "sh", path, str(limit)], 120)
    if result.code == 3:
        return 0, b""
    what = f"read {path.rsplit('/', 1)[-1]}"
    if result.code != 0:
        raise Infra("output_read_failed", result.why(what))
    size, newline, data = result.out.partition(b"\n")
    if not newline or not size.isdigit() or len(size) > 20:
        raise Infra("output_read_failed", f"{what}: the reader gave no size")
    return max(int(size), len(data[:limit])), data[:limit]


def run_sandboxed(docker: Docker, box: Sandbox, item: Item, extra: str | None = None) -> Ran:
    """Run one answer in its own container and read what it left in /out (and the file `extra`, if given).

    /out is a tmpfs volume. Docker unmounts a tmpfs volume, and so empties it, as soon as no container
    uses it, so the reader container (read-only, no network) mounts it first and holds it until the
    outputs are read.
    """
    assert item.limits is not None and item.folder is not None
    limits = item.limits
    tag = f"{item.short}-{secrets.token_hex(4)}"
    volume, reader, name = f"pol-out-{tag}", f"pol-read-{tag}", f"pol-ans-{tag}"
    size_mb = max(16, -(-(limits.proofs + limits.log) // (1 << 20)) + 4)
    try:
        made = docker.create(
            "volume", volume,
            ["volume", "create", "--driver", "local", "--opt", "type=tmpfs", "--opt", "device=tmpfs",
             "--opt", f"o=size={size_mb}m,uid=65534,gid=65534,nosuid,nodev,noexec", *docker.labels, volume],
        )  # fmt: skip
        if made.code != 0:
            raise Infra("docker_error", made.why("volume create"))
        made = docker.create(
            "container", reader,
            ["run", "-d", "--name", reader, *docker.labels, "--network", "none", "--read-only",
             "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--user", NOBODY,
             "--pids-limit", "16", "--memory", "64m", "--log-driver", "none",
             "--mount", mount_spec("volume", volume, "/out", readonly=True),
             box.image, "sleep", str(limits.wall + WATCHDOG_GRACE + 600)],
        )  # fmt: skip
        if made.code != 0:
            raise Infra("docker_error", made.why("start reader"))
        made = docker.create(
            "container", name,
            ["run", "-d", "--name", name, *docker.labels, *sandbox_flags(limits.memory, box.runtime, box.totum),
             "--mount", mount_spec("bind", item.folder, WORK_MOUNT, readonly=True),
             "--mount", mount_spec("volume", volume, "/out"),
             box.image, "sh", "-c", RUN_SCRIPT, "sh", str(limits.cpu), str(limits.wall), box.code,
             f"{WORK_MOUNT}/{item.entry}", "--sorries" if item.reduction else "--no-sorry"],
        )  # fmt: skip
        launched = time.monotonic()
        # From here the answer's code may have run, so a later failure is not "never started". A docker run
        # that did not finish in time (code None) may have started it too.
        item.started = made.code in (0, None)
        if made.code != 0:  # 125: docker itself failed; 126, 127: the container could not start
            raise Infra("docker_error", made.why("docker run"))
        watchdog = False
        waited = docker.call(["wait", name], limits.wall + WATCHDOG_GRACE)
        if waited.code is None:  # still running 15 s after the wall limit: the host kills it
            watchdog = True
            docker.call(["kill", name], 30)
            waited = docker.call(["wait", name], 60)
        if waited.code != 0:
            raise Infra("docker_error", waited.why("docker wait"))
        host_ms = int((time.monotonic() - launched) * 1000)
        inspected = docker.call(["inspect", "--format", "{{json .State}}", name], 30)
        if inspected.code != 0:
            raise Infra("docker_error", inspected.why("docker inspect"))
        try:
            state = json.loads(inspected.out)
        except ValueError:
            raise Infra("docker_error", "docker inspect gave no state") from None
        exit_code = state.get("ExitCode") if isinstance(state, dict) else None
        if not is_int(exit_code, -1_000, 1_000) or state.get("Running"):
            raise Infra("docker_error", "docker inspect gave no exit code")
        wall_ms = container_ms(state) or host_ms
        timed_out = watchdog or (exit_code == 137 and wall_ms >= limits.wall * 1000)
        proofs_size, proofs = read_output(docker, reader, "/out/proofs.json", limits.proofs)
        log_size, log = read_output(docker, reader, "/out/run.log", limits.log)
        more = read_output(docker, reader, extra, 4096)[1] if extra else b""
        return Ran(exit_code, timed_out, bool(state.get("OOMKilled")), wall_ms, proofs, proofs_size, log, log_size, more)
    finally:
        docker.remove([name, reader], [volume])


def self_test(docker: Docker, box: Sandbox, work: Path) -> None:
    """Run one known answer exactly as every answer runs (same runtime, flags, mounts and command), then
    read what it left back through the reader. If a runtime (gVisor, say) lost writes to /out, every
    answer would seem to have written nothing and be judged not proved; this stops the batch instead."""
    token = secrets.token_hex(16)
    item = Item(-1, "canary", "canary", 1, limits=Limits(30, CANARY_SECONDS, 512, 1 << 20, 1 << 16))
    try:
        item.folder = store_answer(work, "canary", CANARY_PROGRAM.replace("@TOKEN@", token).encode("utf-8"), docker)
        ran = run_sandboxed(docker, box, item, extra="/out/canary")
    except Infra as error:
        raise SetupError(f"{SELF_TEST_FAILED} ({error.why})") from None
    except OSError as error:
        raise SetupError(f"{SELF_TEST_FAILED} (cannot store its answer: {type(error).__name__})") from None
    finally:
        if item.folder is not None:
            docker.forget(item.folder)
    if ran.timed_out or ran.exit_code != 0:
        raise SetupError(f"{SELF_TEST_FAILED} (its answer exited {ran.exit_code}{', timed out' if ran.timed_out else ''})")
    if ran.extra != token.encode("ascii") or token.encode("ascii") not in ran.log:
        raise SetupError(f"{SELF_TEST_FAILED} (what its answer wrote to /out did not come back through the reader)")


def finish(item: Item, box: Sandbox | None, setup_error: str, docker: Docker) -> Outcome:
    """Phase two, at most `parallel` at a time: run the answer, upload its outputs, then meta.json last."""
    if item.unreportable or item.forms is None:
        outcome = Outcome(item.short, None, False, f"cannot report: {item.unreportable}")
        say(line(outcome))
        return outcome
    meta = {
        "v": 1, "submission": item.ident, "attempt": item.attempt, "exitCode": None, "timedOut": False,
        "oomKilled": False, "wallMs": 0, "proofsBytes": 0, "logBytes": 0, "infra": None, "started": False,
    }  # fmt: skip
    note = ""
    try:
        if item.infra is not None:
            raise item.infra
        if box is None:
            raise Infra("docker_error", "setup failed")  # the reason is in the setup line, once
        assert item.folder is not None
        refusal = next((reason for source in sorted(item.folder.rglob("*.totum.py"))
                        if (reason := source_refusal(source))), b"")
        ran = (Ran(1, False, False, 0, b"", 0, refusal, len(refusal)) if refusal
               else run_sandboxed(docker, box, item))
        meta.update(
            exitCode=ran.exit_code, timedOut=ran.timed_out, oomKilled=ran.oom_killed, wallMs=ran.wall_ms,
            proofsBytes=ran.proofs_size, logBytes=ran.log_size,  # full sizes; the uploads are cut
        )  # fmt: skip
        if docker.stopping:
            raise Stopping()
        try:
            if ran.proofs:
                upload(item.forms["proofs"], "proofs.json", ran.proofs, "application/json")
            upload(item.forms["log"], "run.log", ran.log, "text/plain; charset=utf-8")
        except Refused as error:  # without its outputs the judge could fail a good answer: report it
            raise Infra("output_read_failed", f"output upload: {error}") from None
    except Infra as error:
        meta["infra"], note = error.code, error.why
    except Stopping:
        return Outcome(item.short, meta, False, "stopped")
    except Exception as error:  # a bug here must not stop the batch
        meta["infra"], note = "docker_error", f"runner error: {type(error).__name__}"
    finally:
        if item.folder is not None:
            docker.forget(item.folder)
    # The judge tells the server a try does not count only when this says the answer never started.
    meta["started"] = item.started
    if docker.stopping:
        return Outcome(item.short, meta, False, "stopped")
    try:
        upload(item.forms["meta"], "meta.json", json.dumps(meta).encode("utf-8"), "application/json")
        outcome = Outcome(item.short, meta, True, note)
    except Refused as error:
        outcome = Outcome(item.short, meta, False, "; ".join(filter(None, [note, f"meta upload: {error}"])))
    say(line(outcome))
    return outcome


def line(outcome: Outcome) -> str:
    """One line for the public log: id prefix, exit code, wall time, and what went wrong, if anything."""
    meta = outcome.meta
    if meta is None:
        return f"{outcome.short:<8}  not reported ({outcome.note})"
    code = "-" if meta["exitCode"] is None else str(meta["exitCode"])
    flags = [text for text, on in (("timed out", meta["timedOut"]), ("out of memory", meta["oomKilled"])) if on]
    if meta["infra"]:
        flags.append(f"infra {meta['infra']}")
    elif not meta["started"]:
        flags.append("source refused")
    text = f"{outcome.short:<8}  exit {code:>3}  {meta['wallMs']:>7} ms  {', '.join(flags) or 'ran'}"
    if outcome.note:
        text += f" ({outcome.note})"
    if not outcome.uploaded:
        text += "  meta.json NOT uploaded"
    return text


# --- the batch ---------------------------------------------------------------------------------------


def arguments(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run a claimed batch of answers, each in its own container.")
    parser.add_argument("--claim", type=Path, required=True, help="the claim response (protocol 4.1), as JSON")
    parser.add_argument("--work", type=Path, help="where answers are written (default ~/.cache/pol-runner/<batchId>)")
    parser.add_argument("--image", default=DEFAULT_IMAGE, help="the image answers run in (default: pinned python:3.14-slim)")
    parser.add_argument("--runtime", choices=["runc", "runsc"], help="docker runtime for answers (default: docker's own)")
    parser.add_argument("--parallel", type=int, help=f"answers at a time, 1-{MAX_PARALLEL} (default: the claim's)")
    args = parser.parse_args(argv)
    if not IMAGE.match(args.image):
        parser.error("--image is not an image reference")
    if args.parallel is not None and not 1 <= args.parallel <= MAX_PARALLEL:
        parser.error(f"--parallel must be 1-{MAX_PARALLEL}")
    return args


def main(argv: list[str] | None = None) -> int:
    args = arguments(argv)
    started = time.monotonic()
    try:
        claim = json.loads(args.claim.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        print(f"run_batch: cannot read the claim: {type(error).__name__}", file=sys.stderr)
        return 2
    answers = claim.get("answers") if isinstance(claim, dict) else None
    if not isinstance(answers, list):
        print("run_batch: the claim has no answers list", file=sys.stderr)
        return 2
    if not answers:
        say("nothing to do: the batch has no answers")
        return 0

    batch = claim.get("batchId")
    if not isinstance(batch, str) or not BATCH_ID.match(batch):
        batch = "unnamed-" + secrets.token_hex(8)
        say("warning: the claim's batchId is not a plain id; this run's files use a random name")
    parallel = args.parallel or claim.get("parallel")
    if not is_int(parallel, 1, MAX_PARALLEL):
        say(f"warning: the claim's parallel is not 1-{MAX_PARALLEL}; running one answer at a time")
        parallel = 1
    work = (args.work or CACHE / batch).expanduser().resolve()
    if sys.platform == "darwin" and not work.is_relative_to(Path.home()):
        say("warning: --work is outside $HOME; Colima shares only $HOME with docker, so mounts may come up empty")

    docker = Docker(batch)
    atexit.register(docker.sweep)

    def on_signal(signum: int, _frame: object) -> None:
        signal.signal(signal.SIGINT, signal.SIG_IGN)
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        try:
            os.write(2, f"run_batch: signal {signum}: removing this run's containers and volumes\n".encode())
            docker.stop()
        finally:
            os._exit(128 + signum)

    signal.signal(signal.SIGINT, on_signal)
    signal.signal(signal.SIGTERM, on_signal)

    made_work = not work.exists()
    try:
        work.mkdir(parents=True, exist_ok=True)
    except OSError as error:
        say(f"warning: cannot make the work folder ({type(error).__name__}); no answer can be stored")
    say(f"batch: {len(answers)} answers, {parallel} at a time")
    with ThreadPoolExecutor(max_workers=min(DOWNLOADS_AT_ONCE, len(answers))) as pool:
        items = list(pool.map(lambda pair: take(pair[0], pair[1], work, docker), enumerate(answers)))

    box, setup_error = None, ""
    try:
        box = prepare(docker, args.image, args.runtime, claim.get("totum"), work)
    except SetupError as error:
        setup_error = str(error)
    except Exception as error:  # say so in every answer's meta.json rather than stop without reporting
        setup_error = f"runner error: {type(error).__name__}"
    if box is None:
        say(f"setup failed: {setup_error}. Every answer is reported with infra docker_error.")

    with ThreadPoolExecutor(max_workers=parallel) as pool:
        futures = [pool.submit(finish, item, box, setup_error, docker) for item in items]
        pending = set(futures)
        while pending:  # wake up now and then, so a signal is handled at once
            _, pending = wait(pending, timeout=1.0)
    outcomes = [future.result() for future in futures]

    if made_work:
        try:
            work.rmdir()  # only if empty: every answer's folder is removed when it is done
        except OSError:
            pass
    reported = [o.meta for o in outcomes if o.meta is not None]
    uploaded = sum(o.uploaded for o in outcomes)
    infra = sum(1 for m in reported if m["infra"])
    say(
        f"summary: {len(outcomes)} answers, {len(reported) - infra} ran "
        f"({sum(1 for m in reported if m['timedOut'])} timed out, {sum(1 for m in reported if m['oomKilled'])} out of memory), "
        f"{infra} infra errors; meta.json uploaded for {uploaded} of {len(outcomes)}; {time.monotonic() - started:.1f} s"
    )
    return 0 if uploaded == len(outcomes) else 1


if __name__ == "__main__":
    sys.exit(main())
