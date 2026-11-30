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
