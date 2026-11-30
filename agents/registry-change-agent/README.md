# Trial Registry Change Review Agent

A small, bounded agent that takes an NCT ID or a study goal, retrieves available
ClinicalTrials.gov records and prepares a source-backed change brief for a reviewer.
It is the third workflow in the [Life Sciences Agents portfolio](../../README.md).

## Reviewer workflow

1. Enter a single NCT ID, or a trial-identifying goal. No prompt configuration is required.
2. Without an ID, the agent searches for the study. A single match continues;
   multiple matches require the reviewer to select the intended study.
3. The agent verifies the current record and requests the history index.
4. It selects and retrieves two historical records, checks their identity and
   retained-source integrity, then compares the supported fields.
5. The brief shows the summary, exact earlier/later values, suggested reviewer
   follow-up, source links and explicit limitations. Review and evidence downloads
   retain the outcome for inspection.

The UI groups research actions in one expandable progress panel. It shows concise
actions and observations, not private chain-of-thought. The indicator stops for
completed, limited, failed and cancelled runs. Developer fields and source paths
are retained in the downloadable evidence record rather than the normal review.

## Try a real study

Click **Try a real study** in the app, then **Review changes**. This loads:

> Review registry changes for NCT02569398

This is the [atabecestat Alzheimer’s prevention study](https://clinicaltrials.gov/study/NCT02569398)
whose current record was verified in the recorded live run. The button loads only
a goal; the agent retrieves evidence afresh. No result is preloaded. If registry
history remains inaccessible, expect current study details and an explicit
limitation rather than a historical change claim.

### Help and the example flow

The header **Help** button explains the full flow: load the real study, choose
scope, start the investigation, inspect the summary and source-backed differences,
then download the brief or evidence record. **Load the real example** closes Help
and fills the goal without starting a paid model run. Help includes actual goal
examples, reporting-gap explanations and the observed unavailable-history outcome.

## Comparison scope

- **NCT ID alone:** first versus latest listed historical version.
- **“Review the latest update for NCT…”:** the two latest listed versions.
- **Two ISO dates or date controls:** the latest listed version at or before each
  boundary. A single starting date compares its as-of record with the latest version.
- Ambiguous natural-language dates require clarification. An ending date alone
  requires both dates using the controls. A missing baseline is not replaced with
  a future version. Chosen version numbers and dates are displayed in the brief.

The comparison covers 14 predefined registry fields across study status and stated
stopping reason, enrollment count/type, eligibility, primary/secondary outcome
definitions, and key dates with their estimated/actual types. It compares complete
reported outcome objects, including assessment descriptions and time windows.
Whitespace and array ordering are normalized for equality; substantive wording,
negation, numeric values and clinical operators remain distinct. The audit retains
original values and exact field paths.

A one-sided missing value is a **reporting gap**, not proof of addition or removal.
Fields absent in both records remain limitations. A clean comparison means no
difference was found in the supported, reported fields of the selected pair; it
does not establish that the trial never changed. Intermediate changes and reversions
are not enumerated. The full protocol, amendment rationale, clinical importance,
statistical adequacy and regulatory acceptance are not established.

## High-level architecture

```mermaid
flowchart TD
    A[NCT ID or study goal] --> B[Resolve study and comparison scope]
    B --> C[Bounded model-directed investigation]
    C --> D[Study search, current record and version history]
    D --> E{Required historical records available?}
    E -- Yes --> F[Verify source identity, versions and retained JSON hashes]
    F --> G[Deterministic field comparison]
    G --> H[Summary, before and after evidence, reviewer follow-up]
    E -- No --> I[Current facts and explicit evidence limitations]
    H --> J[Download review and evidence record]
    I --> J
```

`src/model.ts` uses the OpenAI Agents SDK to choose typed tools in response to the
user goal and tool outcomes. The runtime enforces evidence prerequisites and a
completion gate. Tool descriptions and search results guide the next model action;
free-text model output never becomes a factual change claim. This is deliberately
a constrained workflow: the model does not invent new sources, choose unbounded
comparison scopes, or override verification. A deterministic driver is available
as an explicit baseline and fallback, not presented as a model-directed run.

| Module | Responsibility | Shared-harness seam |
| --- | --- | --- |
| `goal.ts` | Study ID and date/scope validation | Typed task input |
| `model.ts` | SDK model/tool loop and bounded continuation | Replaceable model driver |
| `agent.ts` | State, action prerequisites, budgets, completion and progress events | Run controller and event log |
| `registry.ts` | Bounded retrieval, retry rules, source identity and hashes | Injected source/tool adapter |
| `compare.ts` | Deterministic changes with two source references | Evidence-based task evaluator |
| `http-app.ts`, `server.ts` and `public/` | Streaming local app and readable evidence views | UI independent of model prose |

Default limits: 8 research actions, a 45-second run deadline and at most 12 SDK
turns. Each source request is capped at 2 MB. Transient 429/502/503/504 responses
receive bounded retries; a 403 is reported without attempts to bypass access
controls. Runtime deadlines also bound providers that ignore cancellation.
There are no durable checkpoints, resumable jobs or shared model adapters across
all portfolio agents yet. These are the next harness work, not completed features.

## Source availability and observed live result

The current record uses the public ClinicalTrials.gov API v2. Version history uses
the website's internal history endpoints, which are not a stable public API
contract and may be blocked. See the official [record-history explanation](https://clinicaltrials.gov/study-basics/how-to-read-study-record).

On November 30, 2026, a live model-directed run retrieved and verified the current
record for NCT02569398, then encountered unavailable history. It correctly returned
**limited evidence**, one retained current source and no historical comparison.
The [live run record](evals/live-run.json) preserves the actual source payload,
retrieval time, parsed-JSON hash, progress and limitation. The browser was checked
for readable current facts, citations and a stopped completion indicator.

**A successful live historical comparison has not been demonstrated in this
environment.** Synthetic engineering scenarios exercise that path; they are not
live evidence or clinical gold labels. The agent never substitutes the current
record for a historical version or interprets inaccessible history as no changes.

Hashes detect changes to retained parsed JSON; they are not registry signatures,
proof of source truth or clinical validation.

## Run locally

Requires Node.js 22.13+.

```bash
cd agents/registry-change-agent
npm ci
cp .env.example .env
# Set OPENAI_API_KEY locally in .env; never commit or paste the key.
node --env-file=.env --experimental-strip-types src/server.ts
```

Open [http://localhost:3001](http://localhost:3001). `PORT=3001` is supplied in the
environment template so the protocol agent can remain on port 3000. The model key
stays on the server. Without a key, the app runs the labelled deterministic evidence
workflow. The server binds to loopback and checks browser origin; public hosting,
user authentication and hosted access controls are not configured for this agent.

The no-model CLI uses the same source and comparison controls:

```bash
npm run review -- "Review registry changes for NCT02569398"
```

The CLI exports a JSON report to stdout. Add shell redirection to retain it.
Runs are in memory until downloaded or redirected; there is no hidden server-side
review database. A browser disconnect aborts its active investigation.

## Evaluations and tracking

```bash
npm run typecheck
npm test
npm run eval -- evals/latest-results.json
```

The [engineering report](evals/latest-results.json) records individual scenario
IDs and outcomes, a run timestamp, Node version and SHA-256 of evaluated source,
UI and evaluation files. CI runs typecheck, tests and evaluations independently
of the other apps, then retains the JSON artifact for per-run regression tracking.
The local verification run passed **32 tests** and **22 engineering scenarios**,
with typecheck and JavaScript syntax checks passing. These checks include the HTTP
streaming adapter and a static completion indicator.

Tests reuse the scenario assertions; test and evaluation counts are not independent
clinical samples.

Coverage includes:

- verified field values and earlier/later source references;
- unavailable history, missing selected records and one-version-only history;
- wrong-study and tampered records;
- missing versus zero/false values, missing fields and endpoint definition changes;
- outcome ordering, negation and clinical inequalities;
- as-of date selection and ambiguous date rejection;
- ambiguous and uniquely resolved study searches;
- tool budgets, deadlines, pre-cancelled runs and premature model completion;
- actual SDK tool execution using a clearly scripted test model;
- bounded HTTP retries, access failures, response size and readable presentation.

All engineering inputs are explicitly synthetic and kept under `evals/`. They are
not served as production evidence. There are no expert-adjudicated clinical labels,
held-out clinical benchmark or accuracy/entailment/superiority claims. The live run
is a single integration observation, not a performance score.

## Next: deepen the shared harness

This agent provides a small consumer with replaceable source and model adapters.
The next work should extract the run controller and evidence contracts into shared
infrastructure, add durable checkpoints and replay, inject source/model failures,
and compare identical tasks with and without each harness control. Keep the tasks
and source snapshots fixed when testing harness changes. Clinical interpretation
requires separate expert-reviewed labels.
