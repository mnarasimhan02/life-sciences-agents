# Protocol Design Review Agent

An evidence-grounded agent that reviews an existing clinical study concept against public trial and literature evidence.

The agent does **not** write a new protocol, choose a design for the study team, provide regulatory approval, or replace clinical, statistical, regulatory, operational, ethics, or patient review.

## What it does

Given a study concept, synopsis, or protocol excerpt, the application:

1. extracts the stated population, phase, intervention, endpoint, comparator, enrollment, and duration;
2. presents one form to confirm study details, missing inputs and the questions to investigate before searching;
3. lets the model select and call live evidence tools;
4. replans after sparse results or tool failure;
5. screens every retrieved candidate with cited include/exclude/uncertain reasons, verifies structured findings, and returns explicit gaps; and
6. exports the review summary and cited sources as a PDF.

Current live sources are ClinicalTrials.gov API v2 and PubMed E-utilities. EU CTIS, FDA, EMA, and ICH integrations are identified as planned and are not counted as searched.

## High-level architecture

```mermaid
flowchart TD
    A[Study concept or protocol excerpt] --> B[Extract stated study details]
    B --> C[Reviewer confirms details and questions]
    C --> D[Bounded agent investigation]
    D --> E[Search ClinicalTrials.gov and PubMed]
    E --> F[Retain records, passages, queries and retrieval times]
    F --> G[Screen study applicability and verify source fields]
    G --> H{Evidence paths resolved or limit reached?}
    H -- More research needed --> D
    H -- Ready or stopped --> I[Summary, question answers and explicit gaps]
    I --> J[Reviewer inspects cited evidence and exports PDF]
```

The browser collects the review scope; the Node server keeps the model key and
runs the OpenAI Agents SDK tool loop. Questions are confirmed before evidence
search. Sparse results or failures can trigger another bounded search. Shared
state retains inputs, source observations, decisions, gaps and execution budgets.
The verification layer screens applicability and checks retained source fields;
it does not establish clinical suitability or semantic entailment of all prose.
The reviewer receives a summary first, followed by answers, next steps and cited
evidence. Search completion can still leave unanswered questions.

The web runtime uses `src/sdk-agent.ts`; `src/agent.ts` supplies the deterministic
CLI/evaluation planner. Both use the shared evidence, comparison and analysis
modules. The browser's presentation layer translates source fields into readable
labels while preserving the underlying audit record. Run state is in memory;
resumable execution is not implemented.

## Comparator applicability and claim verification

A registry hit is a **candidate**, not automatically a comparable trial. The
review retains every candidate and reports seven dimensions: condition, phase,
population, treatment setting, intervention, endpoint definition and the reported
primary-outcome assessment window. Each dimension records the proposed value,
observed value, reason and exact source-field references.

- **Include** means the required supplied text/field constraints pass conservative
  screening. It does not establish clinical suitability. Unspecified treatment
  setting and unprovided eligibility details remain explicit limitations.
- **Exclude** records a direct phase-set discrepancy or an explicit incompatible
  sex/healthy-volunteer constraint. Exclusion is scoped to proposed-design precedent.
- **Uncertain** preserves missing inputs, differing names or definitions, unresolved
  setting, ambiguous outcomes, incomplete provenance and conflicting record versions.

Only included candidates contribute to enrollment medians or endpoint precedent.
Uncertain and excluded records remain visible in the **Candidates** tab with
reasons and source citations. Search broadening uses included counts, not raw hits.

Endpoint review compares the reported measure, assessment description and window.
It preserves punctuation, inequalities and negation. Shared names alone are not
equivalence, and synonyms, time-unit conversions and line-of-therapy inference are
not guessed. Population inclusion currently requires an identical normalized full
eligibility narrative, with any additional supplied structured constraints also
matching. Matching age fields alone is insufficient. These deliberately strict
rules can leave all live candidates uncertain; they are an auditable baseline,
not a validated semantic comparator model.

`findings` distinguish observations, inferences and unknowns. They retain exact
source fields/passages, observed values, applicability limits, missing information,
and contradictory evidence. Verification checks field/value agreement, passages,
entity scope, canonical registry URL and retrieval provenance. Invalid support
suppresses the finding; deterministic applicability inferences remain narrowed.
This checks structural support and generated field statements, **not semantic
entailment of arbitrary model prose or clinical validity**. Conflicting versions
are retained as separately cited evidence and cannot support inclusion.

## Benchmark development set

[Ten public-record-derived cases](evals/benchmark/README.md) ship with frozen raw
registry responses, exact field provenance, source timestamps and SHA-256 hashes.
Controlled perturbations are explicitly labelled; they are not historical clinical
errors. All ten cases remain pending expert adjudication, with no clinical gold
labels or reported clinical accuracy. An [adjudication template](evals/benchmark/ADJUDICATION_TEMPLATE.json)
is provided. All cases are development cases, not held-out evaluation data.

```bash
npm run benchmark:check
npm run benchmark:check -- /tmp/protocol-benchmark-results
```

## Agent execution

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
npm run eval:reviewer -- evals/reviewer-latest-results.json
npm run benchmark:check
```

Optional live integration checks:

```bash
npm run test:live-tools
```

Optional model-directed end-to-end test, which incurs API usage:

```bash
OPENAI_API_KEY=... npm run test:e2e:model
```

Test coverage includes adaptive search, sparse evidence, tool failure and replanning, budget exhaustion, invalid concepts, phase screening, candidate applicability, claim verification, frozen-source integrity, production data-integrity guards, and source traceability.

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
unknown provenance is represented as null. Registry update dates and literature publication dates are retained, and structured fields, abstracts and metadata are distinguished. Endpoint precedent requires matching reported name, assessment description and window after conservative text normalization; semantic equivalence is not inferred. Literature search hits are retained
for inspection and do not automatically support endpoint suitability claims.
Enrollment medians describe only the included set and are not power estimates.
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

Registry searches are bounded to one page of at most 50 records per search mode.
Coverage is not exhaustive, and negative findings apply only to the retained set.

## Investigation display

Each run appears in one expandable Thinking panel. Searches, tool observations,
replanning and field verification are nested inside it. The collapsed header
shows the current activity, elapsed time and observed update count; successful
completion collapses the panel, and interruptions keep it open. Clarification
inputs open within the same panel. Activity contains concise public execution
events and tool results, not private model chain-of-thought.

## Clinician-facing review flow

The workflow is **confirm questions → search evidence → review summary**. After
extracting the study description, the app presents all study fields and review
questions together. The reviewer can correct the extraction, add endpoint timing
and assessment details, choose review topics and enter custom questions. No
registry or PubMed search starts until the reviewer submits this scope form.
Unknown study facts may remain blank and are carried into the result as limitations.

Results lead with a plain-language summary and a short priority list, followed by
answers to the confirmed questions. Answers distinguish reported evidence,
missing protocol input, further review and questions not answered by these tools.
Reported endpoint-label use can be shown as a narrow observation even when full
comparator applicability has not been established; it is not endpoint validation.
Enrollment comparisons still use only fully included candidates.

Per-trial source facts and links live under Evidence; raw technical claim checks remain in machine-readable audit output. Candidate
screening remains under Candidates; the main review no longer leads with a long
list of unresolved records. Standards are marked unassessed rather than given
unsupported compliance verdicts. Custom questions outside current tool coverage
remain explicit requests for a targeted review. The summary is deterministic and
source-linked; it does not supply an unsupported clinical recommendation.

The JSON/API accepts optional `reviewQuestions` (one to ten entries containing
`id`, `topic`, and `text`). Supported topics are `endpoint`, `population`,
`comparator`, `enrollment`, `duration`, and `other`. CLI callers that omit them
receive the default review agenda. `clinicianSummary.questionAnswers` retains the
confirmed question text, answer scope, next step and exact evidence references.

## Reviewer-facing language

Study evidence is presented with plain-language labels such as Condition studied,
Treatments studied, Who could join the study and Primary outcome. Arrays and
registry codes are formatted for reading; article and source text is rendered as
plain text, with markup removed while clinical comparisons and symbols are
preserved. Dates are displayed in a readable local format.

The review, study comparisons, search history, progress log and PDF share these
presentation rules. Raw schema paths, search syntax, tool names, JSON details and
service errors are not shown in the reviewer interface. Original source records,
exact fields, queries and full traces remain available in machine-readable API
and CLI output for engineering audit. Presentation does not change evidence
values or convert an uncertain comparison into a supported finding.

PDF reports contain the review summary, answers, limitations and cited source references. Full study criteria remain accessible from Evidence and the original source links.

### Evaluation tracking

| Suite | Tracks | Report |
| --- | --- | --- |
| Agent engineering | Adaptive search, evidence gaps, provenance, contradictions and budgets | [Latest engineering run](evals/latest-results.json) |
| Reviewer experience | Completed indicators, readable evidence, preserved clinical symbols, missing values, safe failure messages, publication counts, scope-before-search and summary ordering | [Latest reviewer run](evals/reviewer-latest-results.json) |
| Frozen-source replay | Ten public-record-derived development cases and source integrity | [Replay results](evals/benchmark/last-replay.json) |

The reviewer suite has nine scenarios: seven execute presentation behavior and
two inspect client/HTML workflow contracts. It is not a full browser test. Each
run records individual pass/fail outcomes, timestamp, Node version and a SHA-256
of the evaluated files. CI runs all three suites and uploads JSON artifacts for
per-run comparison; a failure blocks the verification job. Reports are snapshots,
not a longitudinal performance dashboard. See [evaluation details](evals/README.md)
and [recorded validation](evals/RESULTS.md). No clinical accuracy or expert
citation-entailment score is available; expert adjudication remains pending.

## Vercel deployment

Hosted application: [Protocol Design Review Agent](https://protocol-design-review-agent.vercel.app).
The server-side key is configured. A [hosted smoke run](evals/hosted-smoke-result.json)
completed model extraction and a streamed, cited review on November 30, 2026.
This is an integration check, not clinical validation.

Deploy this agent as its own Vercel project with root directory
`agents/protocol-design-agent`. The existing trial-evidence site can remain a
separate project. `vercel.json` serves the reviewer UI from `public/` and runs the
four `api/` entry points as Node functions. These use the same request handler as
the local server, including streamed review progress. Each function has a 60-second
execution limit; the agent retains its own shorter investigation budget.

Configure `OPENAI_API_KEY` as a server-side Vercel environment variable and
optionally `OPENAI_MODEL`. Never put these values in browser code or commit them.
Local `.env` files are excluded from deployment uploads. From the repository root
(the directory containing `agents/`), link the dedicated Vercel project:

```bash
npx vercel login
npx vercel link --project protocol-design-review-agent
npx vercel deploy
# After checking the preview and configuring server-side environment variables:
npx vercel deploy --prod
```

Check `/api/health`, confirm study details, then run a cited review after deployment.
Run state remains in memory for each request; deployments do not add a persistent
review store. Vercel project access controls determine who can use the hosted app.
