"""Evaluate command-line agents against a versioned benchmark pack."""

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import time


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


def index_findings(findings):
    indexed = {}
    if not isinstance(findings, list):
        raise ValueError("findings must be a list")
    for finding in findings:
        if not isinstance(finding, dict):
            raise ValueError("each finding must be an object")
        key = (finding.get("target"), finding.get("action"))
        evidence = finding.get("evidence")
        if not all(isinstance(value, str) and value for value in key):
            raise ValueError("target and action must be nonempty strings")
        if not isinstance(evidence, list) or not all(isinstance(source, str) and source for source in evidence):
            raise ValueError("evidence must be a list of nonempty strings")
        if key in indexed or len(evidence) != len(set(evidence)):
            raise ValueError("duplicate finding or citation")
        indexed[key] = set(evidence)
    return indexed


def evaluate(command, case, task, expected, timeout):
    started = time.monotonic()
    case_id = case["id"]
    result = {"case_id": case_id, "passed": False, "status": "ok"}
    try:
        request = {"contract_version": 1, "task": task, "case": case}
        completed = subprocess.run(
            command, input=json.dumps(request), capture_output=True,
            encoding="utf-8", timeout=timeout, check=True,
        )
        response = json.loads(completed.stdout)
        if not isinstance(response, dict) or "findings" not in response:
            raise ValueError("response requires a findings field")
        actual = index_findings(response["findings"])
        matched = actual.keys() & expected.keys()
        result.update(
            passed=actual == expected,
            missing_actions=sorted(expected.keys() - actual.keys()),
            unexpected_actions=sorted(actual.keys() - expected.keys()),
            evidence_mismatches=[
                {"target": key[0], "action": key[1],
                 "missing": sorted(expected[key] - actual[key]),
                 "unexpected": sorted(actual[key] - expected[key])}
                for key in sorted(matched) if actual[key] != expected[key]
            ],
        )
    except subprocess.TimeoutExpired:
        result["status"] = "timeout"
    except subprocess.CalledProcessError as error:
        result.update(status="agent_error", exit_code=error.returncode)
    except (ValueError, UnicodeError) as error:
        result.update(status="invalid_response", detail=str(error))
    result["wall_ms"] = round((time.monotonic() - started) * 1000)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pack", type=Path)
    parser.add_argument("--timeout", type=int, default=30, help="seconds per case")
    parser.add_argument("--agent", nargs=argparse.REMAINDER, required=True)
    args = parser.parse_args()
    if not args.agent or args.timeout <= 0:
        parser.error("provide an agent command and a positive timeout")

    inputs = args.pack / "cases.json"
    answers = args.pack / "answers.json"
    try:
        pack, gold = load(inputs), load(answers)
        case_ids = [case["id"] for case in pack["cases"]]
        if not case_ids or len(case_ids) != len(set(case_ids)) or set(case_ids) != gold.keys():
            raise ValueError("case IDs must be unique and match the answer key")
        expected = {case_id: index_findings(gold[case_id]) for case_id in case_ids}
        results = [
            evaluate(args.agent, case, pack["task"], expected[case["id"]], args.timeout)
            for case in pack["cases"]
        ]
    except (OSError, KeyError, TypeError, ValueError) as error:
        parser.error(str(error))

    passed = sum(case["passed"] for case in results)
    print(json.dumps({
        "contract_version": 1,
        "pack": pack["id"],
        "pack_version": pack["version"],
        "pack_sha256": {
            path.name: hashlib.sha256(path.read_bytes()).hexdigest()
            for path in (inputs, answers)
        },
        "passed": passed,
        "total": len(results),
        "cases": results,
    }, indent=2))
    return int(passed != len(results))


if __name__ == "__main__":
    raise SystemExit(main())
