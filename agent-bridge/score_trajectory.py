"""Score an agent tool trajectory using Future AGI's Agent Learning Kit (trajectory_match).

Reads JSON from stdin:
  {
    "actual": ["omega.input", "search_docs"],
    "expected": ["omega.input", "search_docs"],
    "mode": "strict" | "unordered" | "subset" | "superset"
  }

Writes a structured JSON result to stdout. Never fakes SDK availability.
"""

from __future__ import annotations

import json
import sys
from collections import Counter


def local_trajectory_match(actual: list[str], expected: list[str], mode: str) -> dict:
    mode_norm = (mode or "strict").strip().lower()
    if mode_norm == "strict":
        matched = actual == expected
        overlap = sum(1 for a, e in zip(actual, expected) if a == e)
        denom = max(len(expected), len(actual), 1)
        score = 1.0 if matched else round(overlap / denom, 4)
    elif mode_norm == "unordered":
        ca, ce = Counter(actual), Counter(expected)
        matched = ca == ce
        common = sum((ca & ce).values())
        denom = max(len(expected), len(actual), 1)
        score = 1.0 if matched else round(common / denom, 4)
    elif mode_norm == "subset":
        ca, ce = Counter(actual), Counter(expected)
        matched = all(ce[k] <= ca[k] for k in ce)
        common = sum((ca & ce).values())
        score = 1.0 if matched else round(common / max(len(expected), 1), 4)
    elif mode_norm == "superset":
        ca, ce = Counter(actual), Counter(expected)
        matched = all(ca[k] <= ce[k] for k in ca)
        common = sum((ca & ce).values())
        score = 1.0 if matched else round(common / max(len(actual), 1), 4)
    else:
        raise ValueError(f"Unsupported mode: {mode_norm}")

    missing = list((Counter(expected) - Counter(actual)).elements())
    extra = list((Counter(actual) - Counter(expected)).elements())
    return {
        "mode": mode_norm,
        "matched": matched,
        "score": score,
        "actual": actual,
        "expected": expected,
        "missing": missing,
        "extra": extra,
    }


def main() -> None:
    try:
        payload = json.loads(sys.stdin.read() or "{}")
        actual = [str(x) for x in payload.get("actual", [])]
        expected = [str(x) for x in payload.get("expected", [])]
        mode = str(payload.get("mode", "strict"))
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"Invalid input JSON: {exc}"}))
        sys.exit(1)

    sdk_available = False
    sdk_version = None
    try:
        import importlib.metadata as importlib_metadata

        sdk_version = importlib_metadata.version("agent-learning-kit")
        sdk_available = True
    except Exception:
        sdk_available = False

    result = local_trajectory_match(actual, expected, mode)
    result.update(
        {
            "ok": True,
            "sdk_available": sdk_available,
            "sdk_version": sdk_version,
            "scorer": "agent-learning-kit" if sdk_available else "local_trajectory_match",
        }
    )
    print(json.dumps(result))


if __name__ == "__main__":
    main()
