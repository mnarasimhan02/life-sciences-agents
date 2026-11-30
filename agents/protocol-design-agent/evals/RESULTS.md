# Recorded validation

Clinician-facing review workflow release candidate, run on November 29, 2026
(America/New_York), using Node v26.13.1. These are engineering observations,
not clinical performance measurements.

| Check | Observed result |
| --- | --- |
| `npm run typecheck` | Passed, including benchmark loading and replay |
| `npm test` | 39 passed, 2 opt-in integration checks skipped |
| `npm run eval -- evals/latest-results.json` | 13 / 13 synthetic engineering scenarios passed |
| `npm run benchmark:check -- evals/benchmark-results` | 10 / 10 public-record-derived engineering scenarios passed; 0 expert-adjudicated cases |
| `npm run test:live-tools` | 6 passed, including live ClinicalTrials.gov and PubMed retrieval |
| Live model extraction and review | Passed with confirmed review-question persistence; see model-e2e-result.json |
| Live CLI review of example concept | 97 retrieved candidates; 0 included, 32 excluded, 65 uncertain; 10 PubMed records |
| JavaScript syntax and diff checks | Passed |
| Browser workflow | Confirmed questions before searching; summary first; five selected questions answered; technical findings under Evidence |

[Engineering results](latest-results.json) retain outcomes, source hash and run
time. [Benchmark replay results](benchmark/last-replay.json) report engineering
contracts with clinical grades left null. [Model E2E result](model-e2e-result.json)
records the live integration command and code hash. [Live applicability summary](applicability-live-summary.json)
records input, source coverage, screening counts, explicit gaps and budgets.
Public source counts may change between runs and are not acceptance thresholds.

The stricter applicability rules left no included comparator for the live example.
No median or endpoint precedent was inferred from the excluded or uncertain set.
A separate browser example also returned no included comparator. This demonstrates
application behavior for these runs; it is not expert evidence that every
exclusion or uncertainty judgment is clinically correct.

Verification checks retained field values, exact passages, entity identity,
registry URLs and retrieval provenance. It does not establish semantic entailment
of arbitrary model prose or clinical suitability. The conservative text baseline
can miss valid synonyms, equivalent definitions and applicable populations.

All ten benchmark cases are development inputs based on frozen public records,
with controlled changes explicitly marked. Expert labels are pending, no held-out
set exists, and no clinical accuracy, issue recall, citation-entailment percentage
or advantage over another model or workflow is claimed.
See [benchmark/README.md](benchmark/README.md) and [EVALUATION_PLAN.md](EVALUATION_PLAN.md).

The earlier pre-applicability run summary remains in `live-run-summary.json` as
an historical artifact; its raw search-hit counts must not be interpreted as
included comparator counts under the current rules.

## Clinician workflow checks

The browser test verified zero source searches while the scope form was awaiting
confirmation. The reviewer could edit study details and select questions together.
After confirmation, the live review opened at the summary, with priorities and
answers to all five selected questions. The per-record technical findings were
absent from the main Review pane and retained under Evidence.

The example reported three retained registry records with the same endpoint label,
while preserving the missing assessment method/window and unresolved applicability.
This is a narrow source observation, not endpoint validation. Seven regression
cases check question persistence and validation, scope-specific priorities, source
failure, invalid/conflicting evidence, and separation of reported use from fully
included comparators. No clinical-performance score is implied by these tests.
