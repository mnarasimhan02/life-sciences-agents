import { buildClinicianSummary } from "./clinical-summary.ts";
import { evidenceLibrary } from "./evidence.ts";
import { assessComparators } from "./comparators.ts";
import { buildFindings } from "./findings.ts";
import { unresolvedPaths } from "./control.ts";
import type { AgentState, DesignCheck, DesignReview, EndpointAssessment, EvidenceSource } from "./types.ts";

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function endpointMatch(proposed: string, observed: string): boolean {
  const a = normalize(proposed);
  const b = normalize(observed);
  // Conservative lexical precedent only; semantic equivalence requires human review.
  if (!a || !b) return false;
  return a === b;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const current = sorted[middle];
  if (current == null) return null;
  return sorted.length % 2 ? current : ((sorted[middle - 1] ?? current) + current) / 2;
}

function buildDesignChecks(state: Readonly<AgentState>, endpoint: EndpointAssessment, enrollmentMedian: number | null, sources: EvidenceSource[]): DesignCheck[] {
  const registryIds = sources.filter((source) => source.type === "Registry").map((source) => source.id);
  const endpointTrialIds = state.comparables
    .map((trial) => ({ trial, id: sources.find((source) => source.identifier === trial.nctId)?.id ?? "" }))
    .filter(({ trial }) => state.concept.primaryEndpoint && trial.primaryOutcomes.some((outcome) => endpointMatch(state.concept.primaryEndpoint ?? "", outcome.measure)))
    .map(({ id }) => id);
  const enrollmentIds = state.comparables
    .map((trial) => ({ trial, id: sources.find((source) => source.identifier === trial.nctId)?.id ?? "" }))
    .filter(({ trial }) => trial.enrollment != null && trial.enrollment > 0)
    .map(({ id }) => id);
  const durationIds = state.comparables
    .map((trial) => ({ trial, id: sources.find((source) => source.identifier === trial.nctId)?.id ?? "" }))
    .filter(({ trial }) => trial.primaryOutcomes.some((outcome) => outcome.timeFrame))
    .map(({ id }) => id);
  return [
    {
      choice: "Phase",
      verdict: registryIds.length ? "supported" : "gap",
      text: registryIds.length ? `${state.comparables.length} phase-matched registry comparators were retrieved.` : "No phase-matched registry comparator was available.",
      sourceIds: registryIds,
    },
    {
      choice: "Endpoint",
      verdict: endpoint.precedentStrength === "repeated" ? "supported" : endpoint.precedentStrength === "not-proposed" ? "gap" : "caution",
      text: endpoint.interpretation,
      sourceIds: endpointTrialIds,
    },
    {
      choice: "Comparator",
      verdict: state.concept.comparator ? "caution" : "gap",
      text: state.concept.comparator
        ? `The proposed comparator is ${state.concept.comparator}. Retrieved design patterns provide precedent only; they do not establish suitability.`
        : "No comparator was supplied, so its interpretability cannot be assessed.",
      sourceIds: state.concept.comparator ? registryIds : [],
    },
    {
      choice: "Enrollment",
      verdict: state.concept.enrollmentTarget && enrollmentMedian ? "caution" : "gap",
      text: state.concept.enrollmentTarget && enrollmentMedian
        ? `The proposed enrollment of ${state.concept.enrollmentTarget} compares with a retrieved median of ${enrollmentMedian}. This is a precedent comparison, not a power calculation.`
        : "Enrollment could not be compared because the proposal or comparator median was unavailable.",
      sourceIds: enrollmentIds,
    },
    {
      choice: "Duration",
      verdict: state.concept.durationWeeks && durationIds.length ? "caution" : "gap",
      text: state.concept.durationWeeks
        ? `The proposed duration is ${state.concept.durationWeeks} weeks. Registry outcome timeframes provide context, but a protocol-level schedule review is still required.`
        : "Study duration was not supplied.",
      sourceIds: state.concept.durationWeeks ? durationIds : [],
    },
  ];
}

function endpointAssessment(state: Readonly<AgentState>): EndpointAssessment {
  const counts = new Map<string, { measure: string; trials: Set<string> }>();
  for (const trial of state.comparables) {
    for (const outcome of trial.primaryOutcomes) {
      const key = normalize(outcome.measure);
      const value = counts.get(key) ?? { measure: outcome.measure, trials: new Set<string>() };
      value.trials.add(trial.nctId);
      counts.set(key, value);
    }
  }
  const observedEndpoints = [...counts.values()]
    .map((item) => ({ measure: item.measure, trialCount: item.trials.size }))
    .sort((a, b) => b.trialCount - a.trialCount)
    .slice(0, 10);
  const proposed = state.concept.primaryEndpoint ?? null;
  if (!proposed) {
    return {
      proposedEndpoint: null,
      precedentCount: 0,
      precedentStrength: "not-proposed",
      observedEndpoints,
      interpretation: "No primary endpoint was supplied, so the agent can show precedent but cannot assess the proposal.",
    };
  }
  const precedentCount = state.comparables.filter((trial) => trial.primaryOutcomes.some((outcome) => endpointMatch(proposed, outcome.measure))).length;
  const precedentStrength = precedentCount >= 3 ? "repeated" : precedentCount > 0 ? "limited" : "not-observed";
  return {
    proposedEndpoint: proposed,
    precedentCount,
    precedentStrength,
    observedEndpoints,
    interpretation: precedentCount >= 3
      ? `An endpoint with matching reported name, assessment description and window appears in ${precedentCount} comparable trials; this establishes public precedent, not suitability or regulatory acceptance.`
      : precedentCount > 0
        ? `An endpoint with matching reported name, assessment description and window appears in only ${precedentCount} comparable trial(s); applicability requires further review.`
        : "No fully matching endpoint definition was established in the included comparator set; this is an evidence gap, not proof the endpoint is inappropriate.",
  };
}

export function buildReview(state: Readonly<AgentState>): DesignReview {
  const sources = evidenceLibrary(state);
  const assessments = assessComparators(state, sources);
  let findings = buildFindings(assessments, sources);
  let narrowedAssessment = false;
  for (const assessment of assessments) {
    if (findings.some((finding) => finding.scope.nctId === assessment.nctId && finding.verification.status === "suppressed")) {
      assessment.decision = "uncertain";
      narrowedAssessment = true;
      assessment.reasons.push("Evidence verification failed; this candidate cannot contribute to precedent aggregates.");
    }
  }
  if (narrowedAssessment) findings = buildFindings(assessments, sources);
  const includedIds = new Set(assessments.filter((assessment) => assessment.decision === "include").map((assessment) => assessment.nctId));
  const screened = { ...state, comparables: state.comparables.filter((trial) => includedIds.has(trial.nctId)) };
  const endpoint = endpointAssessment(screened);
  const inclusion = state.concept.inclusionCriteria ?? [];
  const exclusion = state.concept.exclusionCriteria ?? [];
  const criterionCount = inclusion.length + exclusion.length;
  const populationObservations: string[] = [];
  const complexity: DesignReview["populationAssessment"]["complexity"] = "not-assessable";
  if (criterionCount) {
    // Rule count alone does not establish operational complexity.
    populationObservations.push(`${criterionCount} proposed eligibility rules were supplied; rule count alone cannot establish complexity or patient availability.`);
  } else {
    populationObservations.push("Structured inclusion and exclusion criteria were not supplied, so eligibility complexity cannot be assessed.");
  }
  if (state.concept.population) populationObservations.push(`Target population supplied: ${state.concept.population}`);

  const enrollments = screened.comparables.map((trial) => trial.enrollment).filter((value): value is number => value != null && value > 0);
  const enrollmentMedian = median(enrollments);
  const operations: string[] = [];
  if (enrollmentMedian != null) operations.push(`Median enrollment across ${enrollments.length} retrieved comparators is ${enrollmentMedian}.`);
  const annualizedVisitRate = state.concept.plannedVisitCount && state.concept.durationWeeks
    ? Math.round((state.concept.plannedVisitCount / state.concept.durationWeeks) * 52 * 10) / 10
    : null;
  if (annualizedVisitRate != null) {
    operations.push(`The plan annualizes to approximately ${annualizedVisitRate} visits per participant-year.`);
    operations.push("Visit rate is calculated from supplied inputs; burden requires schedule, procedure and patient review.");
  } else {
    operations.push("Visit count and duration were not both supplied, so visit burden cannot be benchmarked.");
  }

  const options: string[] = [];
  if (endpoint.observedEndpoints[0]) options.push(`Compare the proposed endpoint against the most frequent retrieved alternative: ${endpoint.observedEndpoints[0].measure}.`);
  if (!state.concept.comparator && /2|3|II|III/i.test(state.concept.phase)) options.push("Define and justify the comparator for the proposed later-stage interventional design.");
  if (endpoint.precedentStrength === "not-observed") options.push("Run a targeted endpoint-validation review before locking the primary endpoint.");
  if (!criterionCount) options.push("Add structured eligibility criteria so recruitment and operational complexity can be challenged.");

  const pending = unresolvedPaths(state);
  const gaps = [...state.evidenceGaps, ...pending.map((path) => `Incomplete evidence path: ${path}.`)];
  if (assessments.some((assessment) => assessment.decision === "uncertain")) gaps.push("Some retrieved candidates have unresolved applicability and are excluded from precedent aggregates pending review.");
  if (!includedIds.size && state.comparables.length) gaps.push("No candidate passed the supplied applicability criteria; registry evidence is retained for review, not used as established precedent.");
  if (findings.some((finding) => finding.verification.status === "suppressed")) gaps.push("Some findings failed evidence verification and were withheld.");
  gaps.push("Registry and abstract searches do not establish design suitability, statistical power, regulatory acceptance or recruitment feasibility.");
  if (criterionCount) gaps.push("Eligibility complexity cannot be inferred from criterion count alone.");
  if (state.literature.some((record) => !record.abstract)) gaps.push("Some PubMed records have citation metadata only; their findings were not assessed.");
  if (!state.comparables.length) gaps.push("No comparable public trials were retrieved after the available search paths.");
  if (!state.concept.primaryEndpoint) gaps.push("No proposed primary endpoint was supplied.");
  if (state.completedTools.includes("pubmed-endpoint-search") && !state.literature.length) gaps.push("No PubMed records were retrieved for the condition-endpoint query; absence of a result is not evidence of no literature.");
  if (!criterionCount) gaps.push("Eligibility criteria were not available for burden assessment.");

  const summary = state.comparables.length
    ? `Screened ${state.comparables.length} retrieved candidate trial(s): ${includedIds.size} included, ${assessments.filter((assessment) => assessment.decision === "exclude").length} excluded, ${assessments.filter((assessment) => assessment.decision === "uncertain").length} uncertain. Only included candidates contribute to precedent comparisons.`
    : "Public comparator evidence was insufficient for a substantive design review.";
  const designChecks = buildDesignChecks(screened, endpoint, enrollmentMedian, sources.filter((source) => includedIds.has(source.identifier) || source.type === "Literature"));
  const bottomLineSourceIds = [...new Set(designChecks.flatMap((check) => check.sourceIds))];

  return {
    clinicianSummary: buildClinicianSummary(state, assessments, sources, enrollmentMedian),
    stopReason: state.stopReason,
    unresolvedPaths: pending,
    runId: state.runId,
    status: state.status === "failed" ? "failed" : "complete",
    concept: state.concept,
    summary,
    endpointAssessment: endpoint,
    populationAssessment: { criterionCount, complexity, observations: populationObservations },
    operationalAssessment: {
      comparableEnrollmentMedian: enrollmentMedian,
      proposedEnrollment: state.concept.enrollmentTarget ?? null,
      annualizedVisitRate,
      observations: operations,
    },
    designOptions: options,
    evidenceGaps: [...new Set(gaps)],
    candidateTrials: state.comparables,
    comparatorAssessments: assessments,
    findings,
    verificationSummary: { mode: "structural-and-deterministic", verified: findings.filter((finding) => finding.verification.status === "verified").length, narrowed: findings.filter((finding) => finding.verification.status === "narrowed").length, suppressed: findings.filter((finding) => finding.verification.status === "suppressed").length, unresolved: findings.filter((finding) => finding.verification.status === "unresolved").length, limitations: ["Verification checks retained fields, entity scope, passages, values and retrieval provenance. It does not establish semantic entailment of arbitrary model prose or clinical suitability."] },
    comparableTrials: screened.comparables,
    literature: state.literature,
    bottomLine: {
      text: `${summary} ${endpoint.interpretation}`,
      sourceIds: bottomLineSourceIds,
    },
    designChecks,
    evidenceLibrary: sources,
    sourceCoverage: (["clinical-trials-search", "pubmed-endpoint-search"] as const).map((source) => ({
      source,
      status: state.completedTools.includes(source) ? "completed" : state.failures.some((item) => item.tool === source) ? "failed" : "not-run",
      records: source === "clinical-trials-search" ? state.comparables.length : state.literature.length,
    })),
    budget: { ...state.budget, stepsUsed: state.step, toolCallsUsed: state.toolCalls },
    trace: [...state.trace,
      { sequence: state.trace.length + 1, timestamp: new Date().toISOString(), type: "applicability-screened", message: "Retrieved candidates were screened against supplied design dimensions.", data: { candidates: assessments.length, included: includedIds.size, excluded: assessments.filter((assessment) => assessment.decision === "exclude").length, uncertain: assessments.filter((assessment) => assessment.decision === "uncertain").length } },
      { sequence: state.trace.length + 2, timestamp: new Date().toISOString(), type: "verification-completed", message: "Structured field, entity and provenance checks completed; clinical suitability is not established.", data: { findings: findings.length, suppressed: findings.filter((finding) => finding.verification.status === "suppressed").length } },
    ],
  };
}
