"""Score an agent tool trajectory or run a real local Agent Learning Kit eval.

Reads JSON from stdin:
  Trajectory mode (default, instant & deterministic):
  {
    "actual": ["omega.input", "search_docs"],
    "expected": ["omega.input", "search_docs"],
    "mode": "strict" | "unordered" | "subset" | "superset"
  }

  Agent Learning Kit eval mode (invokes fi.alk.evals when "metric" is provided):
  {
    "metric": "contains" | "equals" | "regex" | "is_json" | "bleu_score" | "rouge_score" | "levenshtein_similarity",
    "output": "agent response text",
    "expected_output": "expected text or keyword"
  }

Writes a structured JSON result to stdout. Never fakes SDK availability or which scorer ran.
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


def detect_sdk() -> tuple[bool, str | None]:
    try:
        import importlib.metadata as importlib_metadata

        return True, importlib_metadata.version("agent-learning-kit")
    except Exception:
        return False, None


def run_alk_metric(
    metric: str,
    output_text: str,
    expected_output: str,
    extra_config: dict | None = None,
) -> dict:
    from fi.alk.evals import evaluate

    kwargs: dict = {"output": output_text}
    if expected_output:
        if metric.lower() == "contains":
            kwargs["keyword"] = expected_output
        else:
            kwargs["expected_output"] = expected_output
    if extra_config:
        kwargs.update(extra_config)
    res = evaluate(metric, **kwargs)
    score = getattr(res, "score", None)
    passed = getattr(res, "passed", None)
    reason = getattr(res, "reason", None)
    return {
        "ok": True,
        "metric": metric,
        "score": score,
        "passed": passed,
        "reason": str(reason) if reason is not None else None,
        "scorer": "fi.alk.evals.evaluate",
    }


def main() -> None:
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"Invalid input JSON: {exc}"}))
        sys.exit(1)

    sdk_available, sdk_version = detect_sdk()

    metric = str(payload.get("metric", "")).strip()
    if metric:
        if not sdk_available:
            print(
                json.dumps(
                    {
                        "ok": False,
                        "error": "agent-learning-kit is not installed in this Python environment.",
                        "sdk_available": False,
                        "sdk_version": None,
                    }
                )
            )
            sys.exit(1)
        try:
            output_text = str(payload.get("output", ""))
            expected_output = str(payload.get("expected_output", ""))
            extra_config = payload.get("config") if isinstance(payload.get("config"), dict) else None
            res = run_alk_metric(metric, output_text, expected_output, extra_config)
            res.update({"sdk_available": True, "sdk_version": sdk_version})
            print(json.dumps(res))
            return
        except Exception as exc:
            print(
                json.dumps(
                    {
                        "ok": False,
                        "metric": metric,
                        "error": str(exc),
                        "sdk_available": True,
                        "sdk_version": sdk_version,
                        "scorer": "fi.alk.evals.evaluate",
                    }
                )
            )
            sys.exit(1)

    try:
        actual = [str(x) for x in payload.get("actual", [])]
        expected = [str(x) for x in payload.get("expected", [])]
        mode = str(payload.get("mode", "strict"))
        result = local_trajectory_match(actual, expected, mode)
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}))
        sys.exit(1)

    result.update(
        {
            "ok": True,
            "sdk_available": sdk_available,
            "sdk_version": sdk_version,
            "scorer": "local_trajectory_match",
        }
    )
    print(json.dumps(result))


if __name__ == "__main__":
    main()
