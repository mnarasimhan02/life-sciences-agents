# Protocol applicability development cases v0.1.0

These ten cases use ten retrieved public ClinicalTrials.gov records. They are
**public-record-derived engineering inputs, not ten historical clinical errors**.
Expert labels, acceptable supporting passages and known material issues remain
pending. No case is held out and no clinical performance score is reported.

Each frozen source has its exact API URL, retrieval timestamp, effective registry
update date and SHA-256 digest in `sources.json`. Raw API responses are retained
under `snapshots/`. Input provenance in `cases.json` points to exact source fields;
phase formatting and every constructed input change are recorded explicitly.

## Cases

1. Same-record calibration: can the harness preserve identical field definitions?
2. Non-overlapping phase: retain and explain a phase exclusion.
3. Endpoint label difference: do not invent synonym equivalence.
4. Assessment-window difference: a shared name does not resolve timing.
5. Missing assessment description: preserve uncertainty.
6. Missing population definition: avoid counting a phase hit as applicable.
7. Unverified treatment setting: do not infer line of therapy from phrase occurrence.
8. Condition label difference: leave disease relationships unresolved.
9. Injected conflicting versions: retain both versions and exclude from aggregates.
10. Injected source outage: distinguish failure from an empty successful search.

The injected conflicting record and source outage are synthetic test conditions.
They are not evidence of an actual registry change or service incident. The
same-record calibration checks text/field identity; it does not establish that a
study is a clinically suitable comparator for another study.

## Run offline

From the agent directory:

```bash
npm run benchmark:check
npm run benchmark:check -- /tmp/protocol-benchmark-results
```

The runner verifies checksums, identities and input provenance before execution.
It replays registry snapshots through the agent and writes individual reviews
and a summary when an output directory is supplied. Original snapshot retrieval
times remain distinct from replay execution times; synthetic injected versions
are labelled in source provenance. PubMed is explicitly unavailable in this
registry-only dataset, rather than treated as a successful empty search.

Reported passes are engineering assertions only. `clinicalMetrics` stays null
and `expertAdjudicatedCases` stays zero until an adjudicated dataset is published.
Clinical issue recall and citation entailment cannot be computed from these cases.

## Expert review

Copy `ADJUDICATION_TEMPLATE.json` per case. Record reviewer identity, relevant
expertise, source hashes, material issues and severity, exact supporting fields
or passages, prohibited claims, acceptable abstention and disagreements. Use a
second reviewer for contested judgments. Reviewers must distinguish controlled
perturbations from facts about the original public study.

Freeze expert labels and a new dataset version before model comparison. Build a
separate held-out set; these development cases have already informed the code.
Sources reflect their recorded retrieval dates, not an historical information
cutoff. Do not use them to claim a historically time-bounded evaluation.

## Refresh policy

Do not overwrite frozen snapshots. `retrieve-snapshots.mjs` refuses to replace an
existing manifest. For a new dataset version, retrieve into a new directory,
record new hashes, and review input derivations. `build-cases.mjs` documents the
controlled construction used for this development release.
