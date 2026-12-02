# Registry Change Review · trial precedent workflow

**Audience:** clinical scientists and evidence analysts deciding whether a trial is a useful protocol precedent.

**Live app:** [registry-change-review-agent.vercel.app](https://registry-change-review-agent.vercel.app/)

The product is a compact, deterministic review queue. One optional endpoint-reporting investigation asks a narrower question: **when did particular wording appear in the available registered primary outcomes, and what can the records establish about reporting context?** It does not decide clinical suitability.

## Reviewer flow

1. Enter an NCT ID or a ClinicalTrials.gov study link, or select **Try KEYNOTE-024**.
2. **Review changes** defaults to the newest two listed archived versions, not the current record against an archive. The header shows the pair and dates.
3. After the study loads, choose **First → latest** or two exact archived versions. Unavailable selected records remain unavailable; current data are never substituted.
4. The queue puts primary outcome wording first, groups eligibility wording, combines enrollment count/type into one update, and groups study status/dates into milestones. This ordering supports the precedent-review task; it is not a clinical severity score.
5. Open a row for changed phrases, date-labelled sources, and full retained excerpts. Clinical operators, negation and whitespace are preserved. Large excerpts exceeding the alignment limit are labelled and retain their full source text.
6. For the primary outcome, select **Investigate reporting history**. Enter literal wording, such as `Month 6`. The result separates observations, unresolved questions and supporting sources.

The current registry posting date and newest archived submission date are shown separately. If directly comparable registered content differs, the header says so. Captured-page and API representations do not establish equivalence merely because dates or titles match; that uncertainty is explicit.

## Deterministic comparison, bounded investigation

Comparison always uses verified source fields, without a model. A model is not needed to compute a diff or show the review queue.

The endpoint investigation has two modes:

- **Default: bounded evidence search.** Inspect available source records in version order, retain literal wording observations, and locate supporting document metadata. It is labelled as a bounded search, not a model-directed agent.
- **Opt-in tool-using agent.** Set `ENDPOINT_INVESTIGATION_MODE=agent` and a server-side `OPENAI_API_KEY`. An actual Agents SDK loop chooses version inspections and supporting-source lookups. Runtime controls bind all tools to the verified study and reconstruct findings from the evidence ledger; model prose cannot establish facts.

The model loop remains experimental. The recorded small-archive benchmark does not establish an advantage over a single call, so the more complex mode is not the default. An available key alone does not turn deterministic comparison into a model task.

### What the investigation can establish

It tracks literal wording in **registered primary outcome text** separately from **posted results content** when that representation is available. It reports the earliest match among inspected records. A first registry appearance is established only when every earlier listed version in scope was inspected and actually reported primary outcome text without that wording. A missing version or unreported field blocks that claim. Wording can disappear and reappear; the workflow does not assume monotonicity or use binary search to prove a first occurrence.

Each observation has a version, date, registry link, retained-source SHA-256 and exact excerpt. Results submission dates are retained when available. These fields do not establish whether a measure was originally planned in a protocol, whether a change was an amendment, why a change happened, or whether entries are semantically equivalent.

Registry-linked protocol PDFs and exact-ID Europe PMC publication candidates can be located. **Their full texts are not reviewed in this iteration.** A located link or search hit is never promoted to an explanation. Findings retain that unresolved next step.

The investigation is capped at 12 historical read attempts, 16 model turns in opt-in mode, and a 45-second deadline. Each registry response is limited to 4 MB. A browser disconnect cancels the request. Optional publication lookup is separately bounded and its failure is disclosed.

## Real KEYNOTE-024 evidence and limitations

[KEYNOTE-024 (NCT02142738)](https://clinicaltrials.gov/study/NCT02142738) is a real registered pembrolizumab trial. The retained [primary-source capture](evidence/history/NCT02142738.json) contains the public history index and displayed versions **1 (2014-05-16), 48 (2021-06-08), and 49 (2022-05-17)**, captured on November 30, 2026. It is not a complete 49-version archive. No clinical source values are embedded in production logic or generated from synthetic fixtures.

The newest-pair default compares versions 48 and 49. First → latest compares versions 1 and 49. The earlier successful [pairwise checks](evals/hosted-comparisons.json) are retained with their dates; they are observations from those runs, not expected clinical performance.

For literal `Month 6`, the available captures support an observed registered-primary-outcome match in **version 48**. They do not establish that version 48 was the first registry appearance: **46 earlier versions remain uninspected**. Nor do those captures establish whether the planned endpoint changed or how results reporting explains the wording. The investigation must preserve these limits.

### Evidence acquisition and freshness

Current records come from public API v2. The history adapter reads `/api/int/studies/{id}?history=true` and its `history.changes`; API version IDs are zero-based while public display labels are one-based. Website internal endpoints are unstable and direct history downloads can be unavailable. Captures come from normal public browser pages; the SDK does not independently acquire them in this iteration.

Local captures live under ignored `.runs/history/`. Hosted builds package validated, read-only captures under `evidence/history/`. Before a fallback is used, the live current record must match its retained current source. The original full JSON fingerprint is retained; only the daily `derivedSection.miscInfoModule.versionHolder` marker may differ when a hash-verified original current record is present. All other study content must match. Legacy bundles without that original record require an exact full hash match. These are consistency checks, not registry signatures or clinical validation.

A local `/capture` import page supports an operator-assisted acquisition step. Hosted builds exclude its assets and return 404 for its ingestion route. To restore the genuine local capture:

```bash
npm run evidence:restore -- evals/keynote-history-capture.json
```

The current record is verified against the retained binding; a changed study requires a refreshed source capture, not an edited fingerprint. Other IDs retrieve their own current record and never reuse KEYNOTE evidence. [Three live identity checks](evals/study-identity-live.json) passed current-record identity but did not complete historical comparisons; [the earlier size-limit failure](evals/study-identity-before-size-fix.json) is retained. General history availability remains an open source-coverage gap.

## High-level architecture

```mermaid
flowchart TD
    I[NCT ID or registry link] --> V[Verify identity, freshness and available archives]
    V --> D[Deterministic field comparison]
    D --> Q[Review queue: outcomes, eligibility, enrollment, milestones]
    Q --> E[Evidence panel: highlighted excerpts and source links]
    E -->|Endpoint question| B[Default bounded evidence search]
    E -->|Explicit opt-in| A[Agents SDK tool loop]
    B --> H[Inspect available versions and locate supporting metadata]
    A --> H
    H --> G[Check source identity, citations and archive gaps]
    G --> R[Findings, unresolved questions and supporting sources]
```

The comparison path does not invoke a model. Both investigation modes share the
same source verification and coverage rules; neither can turn a missing version
into proof of first appearance. Protocol and publication links are candidates
until their contents are reviewed.

`src/compare.ts` retains exact field differences. `public/review-queue.js` groups them without changing their evidence. `src/endpoint-investigation.ts` bounds research and checks source identity. Model output cannot create a field change, an amendment claim or a clinical recommendation.

## Evaluation and reproducibility

```bash
npm ci
npm run typecheck
npm test
npm run build:vercel
npm run eval -- evals/latest-results.json
npm run benchmark:endpoint
```

The [engineering scenario report](evals/latest-results.json) records source hashes and case-level outcomes. Unit/integration checks cover source identity, freshness, unavailable versions, exact pair selection, grouped enrollment, preserved inequalities, highlighted-text spacing, results-only wording, reversion, missing earlier outcomes, and first-appearance overclaims. Tests are engineering checks, not clinical validation; overlapping test and scenario counts are not independent samples.

### Frozen-archive comparison benchmark

The [measured model run](evals/endpoint-benchmark-results.json) compares:

1. Plain diff using the two selected snapshots.
2. One actual model call, with the complete small frozen archive supplied in context.
3. An actual tool-using model loop, starting with the same snapshots and able to retrieve the same archive.

It includes four explicitly synthetic engineering archives and the genuine incomplete KEYNOTE capture. Both model systems use the same configured model. Frozen archive hashes, raw predictions and independent checks are retained. The tool runtime computes literal observations; this benchmarks the whole workflow, not isolated model intelligence. The full-archive single-call baseline is intentionally strong. The archive fits in context; this does not evaluate large-archive cost, latency, monitoring or clinical judgment.

Observed results in the linked run (five cases, including the incomplete real capture):

| Workflow | Earliest observed version correct | First-appearance scope correct |
| --- | --- | --- |
| plain-two-snapshot-diff | 3/5 | 2/5 |
| single-model-call | 5/5 | 5/5 |
| tool-using-agent | 5/5 | 5/5 |

The single call and tool agent tied on these checks. This is not evidence that an agent is required. No clinical accuracy, latency or cost advantage is claimed.

Checks distinguish earliest observed version, appropriate first-appearance scope, valid citations, unsupported amendment claims, and overclaiming. A correctly cited later observation can still miss the earliest one. Abstaining because earlier evidence was not inspected differs from inventing a first appearance.

`npm run benchmark:endpoint` does not invoke models: it writes a separate offline report and marks model systems **not run**. To reproduce actual model runs locally:

```bash
node --env-file=.env --experimental-strip-types evals/endpoint-benchmark.ts --models
```

Never commit the key. One small run is not a superiority claim, an expert-adjudicated clinical benchmark or a comparison against ChatGPT/Claude products. The default remains the simpler bounded search unless further evidence supports the tool-using mode.

Opt-in live checks:

```bash
npm run test:hosted
npm run test:identity:live
npm run test:endpoint:live
```

Live availability may change. Reports retain actual source links, limitations and runtime. CI runs offline checks without secrets and uploads per-run reports separately from the recorded model run.

## Run locally and deploy

Requires Node.js 22.13+:

```bash
cp .env.example .env
node --env-file=.env --experimental-strip-types src/server.ts
```

Open [localhost:3001](http://localhost:3001). To enable the experimental investigator, set `ENDPOINT_INVESTIGATION_MODE=agent` and `OPENAI_API_KEY` on the server. Comparison stays deterministic.

Vercel project: `registry-change-review-agent`; repository root directory: `agents/registry-change-agent`. Build: `npm run build:vercel`. Reviewer assets are static; `/api/health`, `/api/review/stream` and `/api/investigate` are functions with a 60-second limit. Keys are server-side only. The public deployment currently uses bounded investigation. It has no user authentication, durable run database or monitoring scheduler. Download the review/evidence record to retain a run. This iteration targets precedent review, not competitive-intelligence monitoring.
