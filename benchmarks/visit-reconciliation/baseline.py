"""Deterministic reference adapter for the visit reconciliation pack."""

import json
import sys


def reconcile(case):
    findings = []
    for visit in case["visits"]:
        records = [row for row in case["records"] if row["target"] == visit["target"]]
        sources = [visit["id"], *(row["id"] for row in records)]
        statuses = {row["status"] for row in records}

        if len(statuses) > 1:
            action = "manual_review"
        elif statuses == {"complete"}:
            action = "no_action"
        elif not visit["required"] or case["as_of"] <= visit["window_end"]:
            action = "no_action"
        elif not records:
            action = "query_missing"
        else:
            action = "query_incomplete"

        findings.append({"target": visit["target"], "action": action, "evidence": sources})
    return findings


if __name__ == "__main__":
    request = json.load(sys.stdin)
    print(json.dumps({"findings": reconcile(request["case"])}))
