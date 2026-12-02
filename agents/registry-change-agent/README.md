# Trial Registry Change Review Agent

A small, bounded agent that takes an NCT ID or a study goal, retrieves available
ClinicalTrials.gov records and prepares a source-backed change brief for a reviewer.
It is the third workflow in the [Life Sciences Agents portfolio](../../README.md).

**Live app:** [registry-change-review-agent.vercel.app](https://registry-change-review-agent.vercel.app/)

The hosted app currently uses its labelled deterministic workflow. Model-directed
SDK execution is available locally with a key; the hosted project needs its own
server-side credential before that mode can run.

## Your entered study takes priority

Enter any valid NCT ID. The agent retrieves that exact ClinicalTrials.gov record,
checks its identity and uses only that study's sources. The result prominently
links the reviewed ID; the browser rejects a response for a different requested
ID. Changing an example ID clears the example's dates and previous displayed review.
The optional example section is collapsed so it cannot be mistaken for your input.

KEYNOTE-024 is a real registered study (`NCT02142738`), not a fabricated lung-cancer
scenario. It has retained historical source captures. Those captures are never
substituted for another trial. Live checks of `NCT02569398` (atabecestat/Alzheimer's)
and `NCT04280705` (ACTT/COVID-19) returned their correct study titles and only their
own sources. Their historical comparisons were unavailable in those checks.
Reproduce these checks with `npm run test:identity:live`, or supply a specific ID
with `npm run test:identity:live -- NCT04280705`. The
[measured identity report](evals/study-identity-live.json) records the actual title,
returned ID, source links and comparison availability.
The source response limit is 4 MB, bounded independently from the review deadline.
This covers the 2.17 MB record observed for `NCT04368728`; it previously failed
under the 2 MB limit. The live report retains the failure before the fix separately.
The post-deployment run retrieved the correct current record for all three IDs
(`NCT02569398`, `NCT04280705`, `NCT04368728`), but **none completed a historical
comparison** because their history could not be accessed. This is an open source-
coverage limitation, not a passed end-to-end change review.
A valid ID guarantees a targeted retrieval attempt, not access to historical
records: missing history produces an explicit limitation, not an invented comparison.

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

## Try the working historical example

Click **Try a real study**, then **Review changes**:

> Review registry changes for NCT02142738

This is [KEYNOTE-024](https://clinicaltrials.gov/study/NCT02142738?tab=history),
a pembrolizumab lung cancer study. On November 30, 2026, its public history table
listed 49 versions. We captured the actual displayed records for versions 1
(2014-05-16), 48 (2021-06-08) and 49 (2022-05-17) through the normal public browser
interface. No history values were invented or embedded in production code.

The recorded model-directed comparison of versions 1 and 49 completed with nine
reported field differences, including enrollment from 300 estimated to 305 actual.
These are observations from that run, not clinical performance metrics.

To reproduce the working example from a clean checkout, explicitly restore the
[captured primary-source evidence](evals/keynote-history-capture.json):

```bash
npm run evidence:restore -- evals/keynote-history-capture.json
```

The restore checks the current live record against the retained capture binding and
retains original capture dates. If that check fails, refresh the browser capture;
do not edit the fingerprint to force a match. The app does not silently load this
report or use synthetic fixtures as evidence. This machine's source cache is
already populated. The three retained pages support the default first/latest and
latest-two scopes; other date ranges may require additional captured versions.

The app offers three dated comparison buttons for this same study:

| Retained versions | Submission dates | Observed differences in the live baseline run |
| --- | --- | --- |
| 1 → 48 | 2014-05-16 → 2021-06-08 | 9 |
| 1 → 49 | 2014-05-16 → 2022-05-17 | 9 |
| 48 → 49 | 2021-06-08 → 2022-05-17 | 3 |

These counts are observations, not expected values hardcoded into the agent.
Choices are generated from validated captured page metadata at build time and
locally from the same retained evidence. Selecting a button fills the study and
dates; it does not start a paid run. Select **Review changes** to retrieve the
current record and perform the comparison. Each choice links both original pages.
After deployment, `npm run test:hosted` exercises every published choice and saves
[the measured comparison report](evals/hosted-comparisons.json); this opt-in live
check is separate from the offline regression suite.
This compares a pair of records per run; it does not review every intervening update.

The **Help** panel explains the exact example flow and its source limits.
**Load the real example** fills a goal without starting a paid model run.

## Comparison scope

- **NCT ID alone:** first versus latest listed historical version.
- **“Review the latest update for NCT…”:** the two latest listed versions.
- **Two ISO dates or date controls:** the latest listed version at or before each
  boundary, using registry submission dates. These can precede public posting;
  this comparison does not establish what was publicly available on a given day.
  A single starting date compares its as-of submission with the latest version.
- Ambiguous natural-language dates require clarification. An ending date alone
  requires both dates using the controls. A missing baseline is not replaced with
  a future version. Chosen version numbers and dates are displayed in the brief.

The comparison covers 14 predefined registry fields across study status and stated
stopping reason, enrollment count/type, eligibility, primary/secondary outcome
definitions, and key dates with their estimated/actual types. It compares complete
reported outcome objects for JSON records. Browser captures compare the full
displayed primary/secondary outcome blocks, including assessment descriptions
and time windows. Displayed wording/order changes can be included; they are not
automatically clinical changes. Mixed page/JSON comparisons are refused.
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
| `browser-capture.ts` | Captured page parsing, provenance checks and persistent source cache | Replaceable evidence store |
| `compare.ts` | Deterministic changes with two source references | Evidence-based task evaluator |
| `http-app.ts`, `server.ts` and `public/` | Streaming local app and readable evidence views | UI independent of model prose |

Default limits: 8 research actions, a 45-second run deadline and at most 12 SDK
turns. Each source request is capped at 4 MB. Transient 429/502/503/504 responses
receive bounded retries; a 403 is reported without attempts to bypass access
controls. Runtime deadlines also bound providers that ignore cancellation.
There are no durable checkpoints, resumable jobs or shared model adapters across
all portfolio agents yet. These are the next harness work, not completed features.

## History retrieval and source provenance

The current record uses public API v2. The corrected website history adapter uses
`/api/int/studies/{id}?history=true` and reads `history.changes`. Historical record
URLs use **zero-based API version IDs**; public page links and reviewer labels use
**one-based display numbers**. The published [cthist implementation](https://github.com/cran/cthist/blob/master/R/clinicaltrials_gov_dates.R)
and [version reader](https://github.com/cran/cthist/blob/master/R/clinicaltrials_gov_version.R)
document these conventions. The website's internal endpoints remain an unstable
contract and direct downloads still return 403 in this environment.

The fallback uses records actually captured from the normal public history pages.
It does not circumvent access controls or present captures as fresh API downloads.
Source evidence includes original page text, URL, capture time, displayed version,
matching history-table date and exact passages for projected fields. The local source
cache is under ignored `.runs/history/`. Hosted builds package the same genuine
KEYNOTE-024 capture in `evidence/history/NCT02142738.json` as read-only evidence. An initial browser capture is an
**operator-assisted acquisition step**, not an autonomous browser capability of
the deployed SDK runtime. Other trials without accessible history or captures
still return an explicit limitation.

Before using captured history, the live record must match the retained current
source. Its original full JSON hash remains unchanged. When that hash differs,
a hash-verified copy of the original record permits comparison after excluding
only `derivedSection.miscInfoModule.versionHolder`, the daily dataset publication
marker. Every other field must still match, including all sponsor-submitted study
content; a study change invalidates the fallback. Legacy bundles without the
original record require an exact full hash match. A selected version missing from the
capture remains unavailable; the current record is never substituted. All history
index entries are preserved, so a partial cache cannot redefine “latest two”.

A local origin-checked import page at `/capture` accepts a capture bundle from a
trusted browser operator and binds it to a freshly retrieved current record.
It runs on loopback with the app; it is not an authenticated public ingestion API.
Do not expose it publicly without access controls. Capture identity, URLs, version
headings, dates, field projections and retained JSON integrity are checked.
These are consistency checks on an operator-supplied capture, **not independent
proof that a browser visited the URL**, a registry signature or clinical validation.

The [successful historical comparison](evals/history-comparison-live.json) records
the actual model-directed run and its captured source evidence. The earlier
[unavailable-history run](evals/live-run.json) is retained as an earlier observation.
Source hashes detect retained-data changes; they do not establish clinical truth.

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
workflow. The local server binds to loopback and checks browser origin. The public Vercel
app checks its HTTPS origin and excludes the local capture-import tools.
User authentication is not configured.

The no-model CLI uses the same source and comparison controls:

```bash
npm run review -- "Review registry changes for NCT02142738"
```

The CLI exports a JSON report to stdout. Add shell redirection to retain it.
Runs are in memory until downloaded or redirected; there is no hidden server-side
review database. The source-evidence cache persists independently of run state.
A browser disconnect aborts its active investigation.

## Hosted deployment

Vercel project: `registry-change-review-agent`, rooted at
`agents/registry-change-agent` in this repository. `npm run build:vercel` builds
only reviewer assets; `/api/health` and `/api/review/stream` are server functions
with a 60-second limit. Capture pages and their ingestion route return 404 on
the public deployment. Local capture import remains available on loopback.

The build validates the retained primary-source capture and packages it separately
from synthetic evaluation fixtures. Every historical review still retrieves the
current live record and checks freshness before using a capture. Other trials
need accessible history or additional genuine captures; missing history is never
reported as no changes. The hosted filesystem is read-only evidence, not a durable
run database. Download a report to retain it.

Set `OPENAI_API_KEY` and optionally `OPENAI_MODEL` as server-side Vercel environment
variables, then redeploy to enable model-directed execution. Never use a public
browser environment variable for the key. Without it, the UI labels the baseline.

The [hosted smoke report](../../evals/hosted-apps-smoke.json) records the tested URL,
actual runtime and observed comparison result.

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
The local verification run passed **55 tests** and **27 engineering scenarios**,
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
- bounded HTTP retries, access failures, response size and readable presentation;
- nested history metadata, API/display numbering, captured-source integrity, stale
  evidence rejection, exact passages, missing versions and mixed-representation refusal.

Synthetic engineering fixtures are explicitly labelled and kept under `evals/`;
they are not served as production evidence. Separately named live-run and capture
files retain actual retrieved primary-source evidence. Restoring the real capture
requires an explicit command and freshness checks. There are no expert-adjudicated clinical labels,
held-out clinical benchmark or accuracy/entailment/superiority claims. The live run
is a single integration observation, not a performance score.

## Next: deepen the shared harness

This agent provides a small consumer with replaceable source and model adapters.
The next work should extract the run controller and evidence contracts into shared
infrastructure, add durable checkpoints and replay, inject source/model failures,
and compare identical tasks with and without each harness control. Keep the tasks
and source snapshots fixed when testing harness changes. Clinical interpretation
requires separate expert-reviewed labels.
