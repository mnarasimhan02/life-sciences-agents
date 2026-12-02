# Agents

Runnable agents live in this directory.

## Available

| Reviewer app | Launch | Source |
| --- | --- | --- |
| WhyDidThisTrialFail | [Custom domain](https://www.whydidthistrialfail.ai/) | [why-did-this-trial-fail](why-did-this-trial-fail) |
| Protocol Design Review | [Vercel app](https://protocol-design-review-agent.vercel.app/) | [protocol-design-agent](protocol-design-agent) |
| Trial Registry Change Review | [Vercel app](https://registry-change-review-agent.vercel.app/) | [registry-change-agent](registry-change-agent) |

Each project builds from its own directory in this repository. See each README
for evidence limits, setup and evaluations. Registry comparison is deterministic; its endpoint investigator defaults to a
bounded evidence search with an opt-in model tool loop.

The [trial-evidence-agent CLI](trial-evidence-agent) is a supporting investigation
prototype with explicit state, bounded tools, replanning and machine-readable traces.
It is not an additional public app.

## Planned

1. `regulatory-precedent-agent`
2. `safety-signal-scout`
3. `biomarker-to-trial-agent`
