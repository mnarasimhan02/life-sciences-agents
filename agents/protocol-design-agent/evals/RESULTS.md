# Recorded engineering validation

Run locally on November 29, 2026 (America/New_York), using Node v26.13.1.
These observations describe this run; public API counts can change.

| Check | Observed result |
| --- | --- |
| `npm run typecheck` | Passed, including evaluation harness |
| `npm test` | 21 passed; 2 optional integration tests skipped |
| `npm run eval -- evals/latest-results.json` | 13 / 13 synthetic engineering scenarios passed |
| `npm run test:live-tools` | 6 passed, including live registry and PubMed retrieval |
| `node --experimental-strip-types src/cli.ts examples/phase2-oncology.json` | Completed; 31 registry records and 10 PubMed records |
| Live source provenance | Query, retrieval timestamp and action link present for 41 / 41 retained sources |
| `RUN_MODEL_E2E=1 node --env-file=.env --experimental-strip-types --test tests/model-e2e.test.ts` | 1 passed, 0 skipped; live gpt-5.4 extraction and evidence review; test duration 20.44 seconds |
| Expert clinical benchmark | Pending adjudication; no performance result available |

The committed [JSON evaluation report](latest-results.json) contains individual
scenario outcomes, a source hash and the exact run timestamp. CI reruns the suite
and uploads its own report. The [live run summary](live-run-summary.json) retains
input, run ID, coverage, stop reason and sample source provenance. Full live
records are generated at runtime and are not bundled as application evidence.

Three SDK tests use the actual Agents SDK with a scripted model adapter: an
early final answer triggers a bounded continuation and tool execution; repeated
completion without evidence fails; and a stalled model invocation times out.
These tests validate control logic, not live model reasoning or clinical quality.

A separate repeat run encountered HTTP 429 from PubMed. The output retained a
failed-source status and explicit gap. Bounded HTTP retries were then added and
fixture-tested; the subsequent live run retrieved both source families. This is
not a reliability estimate, and live service availability is not guaranteed.

No clinical accuracy, issue recall, semantic citation-entailment score, cost
advantage or head-to-head advantage over ChatGPT or Claude is claimed.
The expert benchmark requirements remain in [EVALUATION_PLAN.md](EVALUATION_PLAN.md).

The live model E2E test was subsequently run with the locally configured key.
It passed assertions for extracted phase, condition and endpoint, a completed
review, retrieved registry evidence, source URLs, cited design checks and query
provenance. This is one integration run, not an expert benchmark or reliability
estimate. No key or secret value is included in the report.
See [model-e2e-result.json](model-e2e-result.json) for the recorded outcome.
