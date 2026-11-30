import test from "node:test";
import { scenarios } from "../evals/scenarios.ts";
for (const scenario of scenarios) test(scenario.id, scenario.check);
