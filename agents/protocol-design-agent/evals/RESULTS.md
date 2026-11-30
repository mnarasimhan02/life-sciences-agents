# Recorded validation

## Hosted model review — November 30, 2026

The [production smoke report](hosted-smoke-result.json) records a live extraction
and streamed SDK review after server-side credentials were configured. Health
reported model mode available, extraction retained the stated phase, review
completed, the confirmed question persisted and retained sources had HTTPS URLs.
The run observed 99 candidate trials, 0 included comparators and 109 source records.
These are run-specific counts, not quality scores. Conservative applicability
limits remain explicit. One earlier test request used numeric strings instead
of browser-style numeric inputs and was correctly rejected; the harness was fixed.
This check does not establish clinical suitability or citation entailment.

## Vercel deployment adapter — November 30, 2026

- Typecheck passed; 47 regression tests passed, with 2 opt-in live checks skipped.
- The new HTTP test exercises all four Vercel adapters without a model call.
- Reviewer checks: 9 / 9; agent engineering: 13 / 13; frozen-source replay: 10 / 10.
- A built preview returned a healthy response and a valid streamed validation error.
- TypeScript import rewriting was enabled after the first hosted smoke test exposed
  a missing-module error. The rebuilt preview passed both endpoint checks.
- Hosted model extraction and evidence review have not been run: server-side key
  configuration remains required. No clinical performance claim follows from these checks.

## README architecture and reviewer evaluations — November 30, 2026

- High-level architecture is documented inline in the agent README.
- New reviewer-experience suite: 9 / 9 passed (7 behavior checks, 2 source contracts).
- Agent engineering suite: 13 / 13 passed.
- Frozen public-record replay: 10 / 10 passed; expert adjudication remains pending.
- Regression tests: 46 passed, 2 opt-in live checks skipped. Typecheck passed.
- [Reviewer report](reviewer-latest-results.json) records individual outcomes and
  evaluated-file hashes. GitHub Actions runs the suite and retains each report.
- No live model/API run or full browser test was performed for this documentation
  and evaluation change. These results measure engineering contracts, not clinical
  accuracy, semantic citation entailment or superiority over another workflow.

## Reviewer-facing presentation update — November 30, 2026

- Typecheck and JavaScript syntax checks passed.
- Regression suite: 46 passed; 2 opt-in integration checks skipped.
- Synthetic engineering suite: 13 / 13 passed; frozen-source scenarios: 10 / 10 passed.
- A live browser review checked the summary, study comparisons, evidence, search
  history and progress views. A complete rendered-text scan found no raw field
  paths, tool identifiers, query syntax, debug details or literal markup.
- Source cards use reviewer labels, readable values and local-format dates.
  Original source fields and passages remain unchanged in the audit record.
- A reviewer-report export was generated from a live public-source review. All
  nine pages were checked for technical-content leakage; the first and last pages
  were rendered for layout review. The report contains summary, answers, limits
  and source references rather than full source-record dumps.
- Clinical comparisons and symbols are preserved during markup cleanup. A
  literature-progress count issue found during browser inspection was corrected
  and covered by a regression test.

These checks validate presentation and data handling, not clinical correctness.
Earlier integration results below retain their original run context.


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
