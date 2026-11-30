# Clinical Development Agent Benchmarks

A framework-independent harness for testing clinical development agents on reproducible workflow decisions and the evidence behind them.

The first pack asks an agent to reconcile a synthetic visit schedule against EDC records. It covers overdue visits, inclusive window boundaries, optional visits, incomplete forms, conflicting records, and records for the wrong participant. All records and scoring labels were authored for this benchmark.

## Run

From the repository root with Python 3.10 or newer:

```sh
python3 benchmarks/run.py benchmarks/visit-reconciliation \
  --agent python3 benchmarks/visit-reconciliation/baseline.py
```

Replace the command after `--agent` with your adapter. The runner starts one process per case and sends one JSON document on stdin with `contract_version`, the `task` instructions, and the `case`. Your adapter can call any model, workflow, or local program. It must write one JSON response to stdout and send logs to stderr.

```json
{
  "findings": [
    {"target": "P01/V2", "action": "query_missing", "evidence": ["S1"]}
  ]
}
```

## What the score measures

A case passes when every expected target/action pair is present, there are no extra findings, and each finding cites exactly the expected source IDs. Ordering does not affect the score. Each report records missing and unexpected actions, citation differences, timeouts, invalid responses, and per-case wall time. The report fingerprints the cases and answer key. A failing case produces exit code 1.

The rule-based baseline tests the pack and runner. The eight cases and their answers are public development fixtures. The command executes locally with your permissions and can access local files, so this mode assumes a trusted adapter. It does not measure generalization, tool selection, or recovery from tool failures.

## Add a workflow pack

Create a directory with `cases.json` containing a pack ID, a version, task instructions, and a list of uniquely identified cases. Add `answers.json` keyed by case ID, with the expected findings for each case. Define target IDs, an action vocabulary, and evidence IDs in your pack. Increment the pack version when inputs or expected outputs change.

The same contract can score source-to-target mapping review or protocol amendment impact review when the workflow can be expressed as target/action/evidence findings. Use a new contract version if a workflow needs a different result structure.

## Toward a research release

Build independently reviewed holdouts and evaluate through a service that sends cases without exposing the answer key. Compare deterministic heuristics, a single model call, and an agent with tool access under matched budgets. Add simulated tools to test recovery from stale exports and conflicting records, and score trace behavior separately from final decisions. Publish case provenance, adjudication rules, run configurations, and per-case outcomes. Show where agent scaffolding changes the rate of missed queries, unnecessary queries, and unsupported decisions.
