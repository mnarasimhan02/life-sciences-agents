# Protocol Design Agent evaluation set

This directory is the start of an expert-adjudicated gold set. It deliberately does not label unreviewed examples as gold.

## Target

Build 20–30 historical study-design cases reviewed by at least one qualified clinical, statistical, regulatory, or operational expert. Each case must contain:

- the study concept available at the review date;
- known design issues and the reviewer role that identified each issue;
- acceptable source passages for each issue;
- claims the agent must not make;
- the adjudicator and adjudication date.

## Metrics

1. **Issue recall** — known issues detected / adjudicated known issues.
2. **Citation entailment** — supported claims / sampled cited claims.
3. **False assertion rate** — unsupported factual assertions / factual assertions.
4. **Abstention accuracy** — missing-evidence cases where the agent states the limitation.
5. **Reproducibility** — runs retaining queries, timestamps, source identifiers and evidence passages.

`cases.example.json` is a schema-shaped starter, not a completed or validated benchmark. Do not publish performance numbers until cases are adjudicated.

See [EVALUATION_PLAN.md](EVALUATION_PLAN.md) for dataset composition, adjudication requirements, metric definitions, citation and severity rubrics, release gates, and the report template.

## Executable engineering scenarios

Run `npm run eval -- evals/latest-results.json` from the agent directory.
`run.ts` executes 13 synthetic scenarios covering focused/sparse/empty evidence,
thrown source failures, conflicting registry versions, endpoint mismatch,
citation completeness and provenance, budget limits, uncooperative tool timeout,
missing endpoint input, invalid numeric input, completion gates and unsupported
operational scoring. The process exits nonzero on any failed assertion and
writes individual outcomes, runtime metadata and a source hash.

These are engineering checks, not expert clinical labels. A passing case cannot
establish issue recall, semantic citation entailment or superiority to any model.
CI runs this suite and retains its JSON report. See [RESULTS.md](RESULTS.md).

## Frozen public-record development cases

The [benchmark directory](benchmark/README.md) contains ten registry-derived
inputs, frozen source responses and field-level input provenance. It is separate
from the fully synthetic engineering fixtures in `run.ts`. Run
`npm run benchmark:check` to validate hashes and replay scenarios offline.
All expert labels remain pending. The ten passing engineering contracts are not
clinical accuracy or citation-entailment results.

## Reviewer-experience regression evaluations

```bash
npm run eval:reviewer -- evals/reviewer-latest-results.json
```

Nine synthetic scenarios track seven executable presentation behaviors and two
source contracts. Behaviors cover static completed-stage checkmarks, stopping
progress animation for completed/interrupted runs, readable source facts without
mutating audit inputs, missing versus zero/false values, clinical operators and
negation, safe source-failure messages, and literature counts. Source contracts
check confirmation-before-search and summary/answers-before-detail ordering.
These two checks inspect code/HTML and cannot prove end-to-end browser behavior.
The behavior harness executes the production progress functions in an isolated
Node VM with a minimal DOM substitute; it does not measure rendered CSS or layout.

The JSON report records case IDs, check kind, pass/fail, errors, run timestamp,
Node version, CI commit when available, and a hash of the evaluated client,
HTML, formatter and runner. This is not a latency benchmark. CI retains a report per workflow run. Compare stable case IDs
across artifacts to track regressions. To add coverage, add a uniquely named case
and rerun the suite; do not update results without executing it. All nine checks
must pass. No API key, network, clinical gold labels or fabricated source evidence
is required. This suite provides no clinical performance metric.
