# Agents

Runnable agents live in this directory.

## Available

1. [`trial-evidence-agent`](trial-evidence-agent) — bounded investigation loop with ClinicalTrials.gov and PubMed tools, explicit state, replanning, budgets, abstention, and machine-readable traces.
2. [`protocol-design-agent`](protocol-design-agent) — adaptive protocol-design review with focused and broadened comparator searches, endpoint literature research, evidence gaps, budgets, and a machine-readable trace.
3. [`registry-change-agent`](registry-change-agent) — goal/ID-driven registry version review with bounded SDK tools, exact before/after evidence and explicit unavailable-history outcomes.

The Trial Evidence product also includes the [WhyDidThisTrialFail web app](why-did-this-trial-fail),
with its source, tests and evaluation fixtures consolidated here. Its existing
production deployment remains separate.

## Planned

1. `regulatory-precedent-agent`
2. `safety-signal-scout`
3. `biomarker-to-trial-agent`
