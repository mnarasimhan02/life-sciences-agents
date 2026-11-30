# Protocol Design Review Agent

An evidence-grounded agent that reviews an existing clinical study concept against public trial and literature evidence.

The agent does **not** write a new protocol, choose a design for the study team, provide regulatory approval, or replace clinical, statistical, regulatory, operational, ethics, or patient review.

## What it does

Given a study concept, synopsis, or protocol excerpt, the application:

1. extracts the stated population, phase, intervention, endpoint, comparator, enrollment, and duration;
2. asks focused questions only when a material review field is missing;
3. lets the model select and call live evidence tools;
4. replans after sparse results or tool failure;
5. returns cited findings, comparable trials, evidence gaps, exact search records, and reviewer questions; and
6. exports the review summary and cited sources as a PDF.

Current live sources are ClinicalTrials.gov API v2 and PubMed E-utilities. EU CTIS, FDA, EMA, and ICH integrations are identified as planned and are not counted as searched.

## Why this is a true agent

This is not retrieval followed by a fixed summary. The OpenAI Agents SDK runs a bounded model → tool → observation loop:

- the model decides which available tool to call from the unresolved design questions;
- focused results can cause the agent to broaden its search;
- sparse evidence and tool failure change the next action;
- run state retains the study concept, evidence, gaps, tool outcomes, and budgets;
- completion occurs when evidence paths are resolved or a limit is reached; and
- the final review is assembled from traceable source records and passages.

Registered tools:

- `search_comparable_trials` — focused or broadened ClinicalTrials.gov research
- `search_endpoint_literature` — indication-specific PubMed research
- `record_evidence_gap` — preserves unresolved questions instead of inventing an answer

Application limits constrain turns, tool calls, elapsed time, and request size. Tool failures remain visible in the trace. The UI exposes concise decisions and tool events, not private model chain-of-thought.

## What the application adds to a chat or search session

The value to test is the controlled investigation workflow. The SDK model selects
and sequences typed tools against run state; the CLI uses an adaptive deterministic
planner over the same sources. Neither runtime is evidence of superior clinical
judgment. A different model platform could implement these same controls.

| Control | Implemented behavior | Evidence |
| --- | --- | --- |
| Adaptive investigation | Sparse registry results trigger a broadened search; tool failures remain visible | `npm run eval` |
| Bounded execution | Positive budgets, tool-call limits and a deadline that also bounds uncooperative tools | Deadline and budget eval cases |
| Completion gate | Missing required searches return to the model for bounded replanning; unresolved paths prevent successful completion | Scripted SDK loop tests and shared gate eval; live model E2E recorded separately |
| Contradiction retention | Differing versions of the same registry ID retain the first record, both observations and a gap | Conflicting-record eval |
| Audit trail | Every retained source links to its query, retrieval event and timestamp | Citation/provenance eval |
| Conservative assessment | No invented burden score, power claim or automatic literature entailment | Operational-score and endpoint evals |

A completed search is not proof that evidence supports a design. The completion
gate checks attempted evidence paths, not clinical validity or semantic citation
entailment. The current model free-text final output is not independently graded;
the structured review is built from retained records. State is in memory during a
run; exported JSON preserves it for inspection, but resumable execution is pending.

## Quick start

Requirements:

- Node.js 22.13 or newer
- an OpenAI API key for the web application

```bash
git clone https://github.com/mnarasimhan02/life-sciences-agents.git
cd life-sciences-agents/agents/protocol-design-agent
npm ci
cp .env.example .env
```

Set your server-side key in `.env`:

```text
OPENAI_API_KEY=your_key
OPENAI_MODEL=gpt-5.4
PORT=3000
```

Start the app:

```bash
set -a && source .env && set +a
npm start
```

Open [http://localhost:3000](http://localhost:3000). The API key stays on the server and is never sent to the browser.

## Try it

Paste an existing study concept such as:

> A randomized phase 2 study of a PD-1 inhibitor versus docetaxel in adults with previously treated advanced non-small cell lung cancer. The primary endpoint is progression-free survival. Planned enrollment is 180 participants with 52 weeks of follow-up.

The review workspace separates the user-facing deliverable from the auditable agent activity. Citations open the supporting evidence record. The final PDF contains the summary, design findings, evidence gaps, and cited passages and URLs.

## CLI without a model key

The deterministic planner remains available for local development and regression testing:

```bash
npm run review -- examples/phase2-oncology.json
```

It uses the same public ClinicalTrials.gov and PubMed tools but is not the hosted model-directed runtime.

## Verification

```bash
npm run typecheck
npm test
npm run eval -- evals/latest-results.json
```

Optional live integration checks:

```bash
npm run test:live-tools
```

Optional model-directed end-to-end test, which incurs API usage:

```bash
OPENAI_API_KEY=... npm run test:e2e:model
```

Test coverage includes adaptive search, sparse evidence, tool failure and replanning, budget exhaustion, invalid concepts, phase filtering, production data-integrity guards, and source traceability.

Passing automated checks are not evidence of clinical validity. See [evals/README.md](evals/README.md) and [evals/EVALUATION_PLAN.md](evals/EVALUATION_PLAN.md).

## API

Health check:

```text
GET /api/health
```

Extract a free-text study description:

```http
POST /api/extract
Content-Type: application/json

{"text":"Planning a phase 2 trial of a PD-1 inhibitor in advanced NSCLC..."}
```

Stream a model-directed review as newline-delimited JSON:

```http
POST /api/review/stream
Content-Type: application/json

{"concept":{"condition":"non-small cell lung cancer","phase":"Phase 2"}}
```

Stream events include `status`, `trace`, `result`, and `error`.

## Deployment

The included `Dockerfile` can run on Cloud Run, AWS App Runner, Azure Container Apps, Railway, Render, or another Node-compatible container host.

```bash
docker build -t protocol-design-review-agent .
docker run --rm -p 3000:3000 --env-file .env protocol-design-review-agent
```

Before making the service public, complete [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md). In particular, configure secrets, authentication, rate limits, logs, retention rules, monitoring, and an explicit clinical-use disclaimer.

## Evidence boundaries

- Comparator frequency does not establish endpoint validity, regulatory acceptance, or design suitability.
- Registry data are sponsor-submitted and can be incomplete or outdated.
- PubMed abstracts are not a substitute for full-text critical appraisal.
- Absence of retrieved public evidence is not evidence of absence.
- The exploratory sample-size utility is not a validated statistical analysis.
- The current system does not calculate a final treatment effect, power analysis, or regulatory strategy.
- Every consequential conclusion requires qualified human review.

## Repository map

```text
protocol-design-agent/
├── public/                 # Single-screen app and cited review workspace
├── src/                    # Agent, planner, analyzer, server, and live tools
├── tests/                  # Unit, production-integrity, live, and model E2E tests
├── evals/                  # Evaluation plan and adjudication starter set
├── examples/               # Reproducible study concepts
├── LAUNCH_CHECKLIST.md     # Pre-public-release controls
├── Dockerfile
└── README.md
```

## Status

This project is in active development. No clinical-performance, citation-entailment, or issue-recall score is claimed yet. Those results will be published only after the evaluation cases are expert-adjudicated.

## Conservative evidence review

The shared review builder used by the CLI and web runtime retains every retrieved record in its evidence library.
Each source records the query, retrieval timestamp, and trace action sequence;
unknown provenance is represented as null. Registry update dates and literature publication dates are retained, and structured fields, abstracts and metadata are distinguished. Endpoint precedent uses normalized
exact matching, not semantic equivalence. Literature search hits are retained
for inspection and do not automatically support endpoint suitability claims.
Enrollment medians describe only the retrieved set and are not power estimates.
Criterion counts and calculated visit rates are descriptive inputs; no validated
complexity or burden score is claimed. Missing information remains an explicit gap.

Regression fixtures are synthetic and used only in tests. Live integration tests
are opt-in; skipped tests provide no evidence that external services are working.

## Recorded validation

See [evals/RESULTS.md](evals/RESULTS.md) for commands, measured engineering
results and live-run observations. The executable suite uses explicitly synthetic
fixtures; it does not measure clinical accuracy. No expert-adjudicated benchmark
or comparison against ChatGPT/Claude has been completed. Model-directed E2E
requires a configured server-side API key and is reported separately from the CLI.

Transient HTTP 429/502/503/504 failures use at most three attempts, honor
Retry-After where present, and obey the run deadline. These HTTP attempts are
inside a tool invocation; the reported tool-call budget counts invocations.
SDK control tests use a scripted model adapter with synthetic evidence, and
exercise the real SDK tool loop without claiming live model performance.
