import type { AgentBudget, AgentState, StudyConcept } from "./types.ts";

export function validateConcept(concept: StudyConcept): void {
  if (!concept || typeof concept.condition !== "string" || !concept.condition.trim()) throw new Error("A condition is required.");
  if (typeof concept.phase !== "string" || !concept.phase.trim()) throw new Error("A phase is required.");
  for (const key of ["enrollmentTarget", "durationWeeks", "plannedVisitCount"] as const) {
    const value = concept[key];
    if (value != null && (typeof value !== "number" || !Number.isFinite(value) || value <= 0)) throw new Error(`${key} must be a finite positive number.`);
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
  if (state.comparables.length < 5 && !state.attemptedSearchModes.includes("broadened")) missing.push("broadened comparator search after sparse evidence");
  if (state.concept.primaryEndpoint && !state.attemptedTools.includes("pubmed-endpoint-search")) missing.push("endpoint literature search");
  return missing;
}
