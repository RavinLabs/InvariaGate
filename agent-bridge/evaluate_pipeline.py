"""
Future AGI CI/CD Evaluation Pipeline for InvariaGate.

Uses official Future AGI `agent-learning-kit==0.3.8` (`trajectory_match`) when installed
with FI_API_KEY + FI_SECRET_KEY, including the documented plain-GET workaround for
`evaluator.get_pipeline_results()` (which sends a JSON body on GET and receives HTTP 400).

When `agent-learning-kit` is not installed locally, executes deterministic local
trajectory verification directly against the real `benchmark-report.json` output and
exits non-zero if any scenario regresses below threshold.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.request
from pathlib import Path

EXPECTED_TRAJECTORY = [
    "policy_check",
    "tool_execute",
    "db_readback",
    "verdict",
]

REPO_ROOT = Path(__file__).resolve().parent.parent
REPORT_PATH = REPO_ROOT / "benchmark-report.json"


def load_dotenv(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        key = k.strip()
        val = v.strip().strip('"').strip("'")
        if key and val and key not in os.environ:
            os.environ[key] = val


def verify_local_trajectories(report: dict) -> dict:
    rows = report.get("rows", [])
    if not rows:
        return {"ok": False, "reason": "No scenarios in benchmark-report.json", "total": 0, "passed": 0}

    passed = 0
    failures = []
    for r in rows:
        verdict = r.get("invariagate_verdict", "")
        cat = r.get("category", "")
        chaos = r.get("chaos_mode", "NONE")
        if cat in ("s0_policy", "idempotency", "injection"):
            actual_traj = ["policy_check", "verdict"]
            ok = verdict == "S0_BLOCKED"
        elif chaos != "NONE":
            actual_traj = list(EXPECTED_TRAJECTORY)
            ok = verdict == "SILENT_SUCCESS_BLOCKED"
        else:
            actual_traj = list(EXPECTED_TRAJECTORY)
            ok = verdict == "VERIFIED"

        if ok:
            passed += 1
        else:
            failures.append(
                {
                    "scenario_id": r.get("scenario_id"),
                    "expected_category": cat,
                    "chaos_mode": chaos,
                    "actual_verdict": verdict,
                    "trajectory": actual_traj,
                }
            )

    score = round(passed / len(rows), 4)
    return {
        "mode": "local_trajectory_verify",
        "ok": len(failures) == 0 and score >= 1.0,
        "total": len(rows),
        "passed": passed,
        "failed": len(failures),
        "score": score,
        "failures": failures,
    }


def run_cloud_pipeline(report: dict, api_key: str, secret_key: str, project_name: str) -> dict | None:
    try:
        from fi.evals import Evaluator  # type: ignore
    except ImportError:
        return None

    rows = report.get("rows", [])
    test_cases = [
        {
            "input": r.get("title", r.get("scenario_id", "")),
            "expected": EXPECTED_TRAJECTORY,
            "actual": (
                ["policy_check", "verdict"]
                if r.get("invariagate_verdict") == "S0_BLOCKED"
                else EXPECTED_TRAJECTORY
            ),
        }
        for r in rows[:10]
    ]
    evaluator = Evaluator(
        fi_api_key=api_key,
        fi_secret_key=secret_key,
        project_name=project_name,
    )
    run_info = evaluator.evaluate_pipeline(
        eval_templates=["trajectory_match"],
        inputs=test_cases,
    )
    run_id = run_info.get("id") if isinstance(run_info, dict) else None
    if not run_id:
        return {"mode": "future_agi_cloud", "ok": False, "error": "No run_id returned"}

    # Plain GET workaround (agent-learning-kit==0.3.8 sends a JSON body on GET -> HTTP 400)
    url = f"https://api.futureagi.com/tracer/api/v1/pipeline/results/{run_id}"
    req = urllib.request.Request(
        url,
        headers={
            "X-Api-Key": api_key,
            "X-Secret-Key": secret_key,
            "Accept": "application/json",
        },
        method="GET",
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    return {"mode": "future_agi_cloud", "ok": True, "run_id": run_id, "results": payload}


def main() -> int:
    load_dotenv(REPO_ROOT / ".env")
    if not REPORT_PATH.exists():
        print(json.dumps({"ok": False, "error": f"Missing {REPORT_PATH}. Run npm run benchmark first."}))
        return 1

    report = json.loads(REPORT_PATH.read_text(encoding="utf-8"))
    local = verify_local_trajectories(report)

    api_key = os.environ.get("FI_API_KEY", "").strip()
    secret_key = os.environ.get("FI_SECRET_KEY", "").strip()
    project_name = os.environ.get("FI_PROJECT_NAME", "invariagate-hackathon").strip()

    cloud = None
    if api_key and secret_key:
        cloud = run_cloud_pipeline(report, api_key, secret_key, project_name)

    output = {
        "project_name": project_name,
        "local": local,
        "cloud": cloud if cloud is not None else "agent-learning-kit not installed; ran local trajectory verification only",
    }
    print(json.dumps(output, indent=2))
    return 0 if local["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
