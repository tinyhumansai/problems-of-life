"""A small DeepSeek client: JSON replies, retries, and what every call cost.

The key comes from the environment (DEEPSEEK_API_KEY) or from a file named by DEEPSEEK_API_KEY_FILE. It is never
written to a batch folder, a log or an error message.
"""

from __future__ import annotations

import datetime
import http.client
import json
import os
import random
import re
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

URL = "https://api.deepseek.com/chat/completions"
# US dollars per million tokens, off-peak: (input from cache, input, output). Peak hours cost twice as much.
# https://api-docs.deepseek.com/quick_start/pricing, read on 2026-12-29. Check it before quoting a cost.
PRICES = {"deepseek-flash": (0.003, 0.15, 0.60), "deepseek-v4-pro": (0.022, 0.66, 1.98)}
RETRY = {408, 429, 500, 502, 503, 504}
TRIES = 5


class ModelError(RuntimeError):
    """The model could not be reached, refused the request, or did not answer with JSON."""


class Stop(RuntimeError):
    """No call can go on: the budget is spent, the account is empty, or the key is refused. The batch ends here."""


def is_peak(when: datetime.datetime) -> bool:
    """01:00-04:00 and 06:00-10:00 UTC, Monday to Friday. Chinese public holidays are cheaper than this says."""
    return when.weekday() < 5 and (1 <= when.hour < 4 or 6 <= when.hour < 10)


def cost(model: str, usage: dict, when: datetime.datetime) -> float:
    cached, fresh, out = PRICES[model]
    hit = usage.get("prompt_cache_hit_tokens", 0)
    miss = usage.get("prompt_cache_miss_tokens", usage.get("prompt_tokens", 0) - hit)
    dollars = (hit * cached + miss * fresh + usage.get("completion_tokens", 0) * out) / 1e6
    return dollars * (2 if is_peak(when) else 1)


def read_key() -> str:
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key and os.environ.get("DEEPSEEK_API_KEY_FILE"):
        key = Path(os.environ["DEEPSEEK_API_KEY_FILE"]).expanduser().read_text(encoding="utf-8").strip()
    if not key:
        raise ModelError("No DeepSeek key. Set DEEPSEEK_API_KEY, or DEEPSEEK_API_KEY_FILE to a file that holds it.")
    if not re.fullmatch(r"[!-~]+", key):  # http.client would quote the whole key in its error
        raise ModelError("The DeepSeek key has a space, a line break or another character that no key has. Its file must hold the key alone.")
    return key


def read_ledger(path: Path) -> list[dict]:
    """The calls that were paid for. A line cut off by a crash or a full disk is left out."""
    calls = []
    for line in path.read_text(encoding="utf-8").splitlines() if path.exists() else []:
        try:
            calls.append({**json.loads(line), "usd": float(json.loads(line)["usd"])})
        except (ValueError, KeyError, TypeError):
            print(f"Left out an unreadable line of {path.name}: the cost shown is too low by one call.")
    return calls


class DeepSeek:
    """`ask` sends a conversation and returns (the JSON object, the reply's text, a record of the call)."""

    def __init__(self, model: str = "deepseek-flash", max_usd: float | None = None, timeout: int = 600,
                 ledger: Path | None = None):
        if model not in PRICES:
            raise ModelError(f"No price is known for {model}. Known: {', '.join(PRICES)}.")
        self.model, self.max_usd, self.timeout = model, max_usd, timeout
        # Every call goes to the ledger as it is paid for, so the budget and the report also hold after a crash.
        self.ledger = ledger
        self.spent = sum(call["usd"] for call in read_ledger(ledger)) if ledger is not None else 0.0
        self.halted = ""
        self._lock = threading.Lock()
        self._key = read_key()

    def _post(self, body: dict) -> dict:
        data = json.dumps(body).encode()
        for attempt in range(TRIES):
            last = attempt == TRIES - 1
            request = urllib.request.Request(URL, data=data, method="POST", headers={
                "Authorization": f"Bearer {self._key}", "Content-Type": "application/json"})
            try:
                with urllib.request.urlopen(request, timeout=self.timeout) as reply:
                    return json.loads(reply.read())
            except urllib.error.HTTPError as error:
                detail = error.read()[:300].decode("utf-8", "replace")
                if error.code in (401, 402, 403):
                    why = {401: "it refuses the key", 402: "the account has no balance"}.get(error.code, "it refuses this account")
                    raise Stop(f"DeepSeek answered HTTP {error.code}: {why}.") from None  # its own text quotes part of the key
                if error.code not in RETRY or last:
                    raise ModelError(f"DeepSeek answered HTTP {error.code}: {detail}") from None
            except (OSError, http.client.HTTPException, json.JSONDecodeError) as error:
                if last:
                    raise ModelError(f"DeepSeek could not be reached: {type(error).__name__}") from None
            time.sleep(2 ** attempt + random.random())
        raise AssertionError("unreachable")

    def ask(self, messages: list[dict], *, stage: str, effort: str = "high", max_tokens: int = 64_000):
        records = []
        for _ in range(2):  # JSON mode can answer with blanks only: ask once more
            with self._lock:
                if self.halted:
                    raise Stop(self.halted)
                if self.max_usd is not None and self.spent >= self.max_usd:
                    raise Stop(f"The batch has spent ${self.spent:.2f} of ${self.max_usd:.2f}.")
            began = time.monotonic()
            when = datetime.datetime.now(datetime.UTC)
            reply = self._post({"model": self.model, "messages": messages, "max_tokens": max_tokens,
                                "reasoning_effort": effort, "response_format": {"type": "json_object"}})
            usage = reply.get("usage") or {}
            dollars = cost(self.model, usage, when)
            choice = (reply.get("choices") or [{}])[0] or {}
            text = (choice.get("message") or {}).get("content") or ""
            records.append({"stage": stage, "model": self.model, "usd": dollars, "seconds": time.monotonic() - began,
                            "usage": usage, "finish": choice.get("finish_reason"),
                            "at": when.isoformat(timespec="seconds")})
            with self._lock:
                self.spent += dollars
                if self.ledger is not None:
                    self.ledger.parent.mkdir(parents=True, exist_ok=True)
                    whole = not self.ledger.exists() or self.ledger.read_bytes()[-1:] in (b"", b"\n")
                    with self.ledger.open("a", encoding="utf-8") as out:  # never on the end of a line that was cut off
                        out.write(("" if whole else "\n") + json.dumps(records[-1]) + "\n")
            try:
                found = json.loads(text)
            except json.JSONDecodeError:
                if choice.get("finish_reason") == "length":  # the same request would be cut off again
                    break
                continue
            if isinstance(found, dict):
                return found, text, records
        error = ModelError(f"The reply at stage {stage} was not a JSON object (finish: {records[-1]['finish']}).")
        error.records = records
        raise error
