import { includedCount } from "./comparators.ts";
import type { AgentBudget, AgentState, StudyConcept } from "./types.ts";

export function validateConcept(concept: StudyConcept): void {
  if (!concept || typeof concept.condition !== "string" || !concept.condition.trim()) throw new Error("A condition is required.");
  if (typeof concept.phase !== "string" || !concept.phase.trim()) throw new Error("A phase is required.");
  for (const key of ["enrollmentTarget", "durationWeeks", "plannedVisitCount"] as const) {
    const value = concept[key];
    if (value != null && (typeof value !== "number" || !Number.isFinite(value) || value <= 0)) throw new Error(`${key} must be a finite positive number.`);
  }
  for (const key of ["population", "treatmentSetting", "endpointTimeFrame", "endpointAssessmentMethod", "primaryEndpoint", "intervention"] as const) {
    if (concept[key] != null && typeof concept[key] !== "string") throw new Error(`${key} must be text.`);
  }
  if (concept.populationCriteria != null) {
    if (typeof concept.populationCriteria !== "object" || Array.isArray(concept.populationCriteria)) throw new Error("populationCriteria must be an object.");
    for (const [key, value] of Object.entries(concept.populationCriteria)) {
      if (!["minimumAge", "maximumAge", "sex", "healthyVolunteers"].includes(key)) throw new Error(`Unsupported population criterion: ${key}.`);
      if (typeof value !== (key === "healthyVolunteers" ? "boolean" : "string")) throw new Error(`Invalid population criterion: ${key}.`);
    }
  }
}

export function validateBudget(budget: AgentBudget): void {
  for (const [key, value] of Object.entries(budget)) {
    if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${key} must be a positive integer.`);
  }
}

// Also bounds tools that fail to cooperate with AbortSignal.
export function withinDeadline<T>(operation: () => Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason ?? new Error("Agent run timed out."));
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve().then(operation).then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

export function unresolvedPaths(state: Readonly<AgentState>): string[] {
  const missing: string[] = [];
  if (!state.attemptedSearchModes.includes("focused")) missing.push("focused comparator search");
  if (includedCount(state) < 5 && !state.attemptedSearchModes.includes("broadened")) missing.push("broadened comparator search after sparse evidence");
  if (state.concept.primaryEndpoint && !state.attemptedTools.includes("pubmed-endpoint-search")) missing.push("endpoint literature search");
  return missing;
}
