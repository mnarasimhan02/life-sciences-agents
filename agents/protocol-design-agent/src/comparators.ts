import { evidenceLibrary, reference } from "./evidence.ts";
import type { AgentState, ComparableTrial, ComparatorAssessment, ComparisonDimension, EndpointComparison, EvidenceSource, StudyConcept } from "./types.ts";
export const normalizeText = (value: string): string => value.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();
const same = (a: string | null | undefined, b: string | null | undefined) => Boolean(a && b && normalizeText(a) && normalizeText(a) === normalizeText(b));
const phaseTokens = (value: string) => [...value.toUpperCase().replace(/\bIV\b/g, "4").replace(/\bIII\b/g, "3").replace(/\bII\b/g, "2").replace(/\bI\b/g, "1").matchAll(/[1-4]/g)].map((match) => match[0]);
export function compareEndpoint(concept: StudyConcept, trial: ComparableTrial): EndpointComparison {
    const candidates = trial.primaryOutcomes.map((outcome, i) => ({ outcome, i })).filter(({ outcome }) => same(concept.primaryEndpoint, outcome.measure));
    const selected = candidates.find(({ outcome }) => same(concept.endpointTimeFrame, outcome.timeFrame) && same(concept.endpointAssessmentMethod, outcome.description)) ?? candidates[0];
    const measure = !concept.primaryEndpoint || !trial.primaryOutcomes.length ? "missing" : candidates.length ? "text-match" : "different-text";
    const timeFrame = !concept.endpointTimeFrame || !selected?.outcome.timeFrame ? "missing" : same(concept.endpointTimeFrame, selected.outcome.timeFrame) ? "text-match" : "different-text";
    const assessmentMethod = !concept.endpointAssessmentMethod || !selected?.outcome.description ? "missing" : same(concept.endpointAssessmentMethod, selected.outcome.description) ? "text-match" : "different-text";
    const conflictingDefinitions = candidates.length > 1 && new Set(candidates.map(({ outcome }) => JSON.stringify([outcome.timeFrame, outcome.description]))).size > 1;
    return { measure, timeFrame, assessmentMethod, outcomeIndex: selected?.i ?? null, decision: measure === "text-match" && timeFrame === "text-match" && assessmentMethod === "text-match" && !conflictingDefinitions ? "same-reported-definition" : "uncertain", limitations: ["Text agreement is not clinical or statistical equivalence; synonyms and alternate measurement definitions require human review.", ...(conflictingDefinitions ? ["Multiple same-named primary outcomes have differing definitions; the match is ambiguous."] : [])] };
}
export function assessComparators(state: Readonly<AgentState>, sources = evidenceLibrary(state)): ComparatorAssessment[] {
    return state.comparables.map((trial, i) => assessComparator(state.concept, trial, sources.find((source) => source.id === `R${i + 1}`)!, sources.filter((source) => source.id.startsWith("C") && source.identifier === trial.nctId)));
}
export function assessComparator(concept: StudyConcept, trial: ComparableTrial, source: EvidenceSource, conflicts: EvidenceSource[] = []): ComparatorAssessment {
    const dimensions: ComparisonDimension[] = [];
    const add = (dimension: ComparisonDimension["dimension"], status: ComparisonDimension["status"], proposed: string | null, observed: string | null, reason: string, paths: string[]) => dimensions.push({ dimension, status, proposed, observed, reason, evidence: paths.flatMap((path) => reference(source, path)) });
    const conditionsMatch = trial.conditions.some((value) => same(concept.condition, value));
    add("condition", conditionsMatch ? "match" : "uncertain", concept.condition, trial.conditions.join("; ") || null, conditionsMatch ? "An exact normalized registry condition label matches; disease subtypes and setting remain separate questions." : "No exact condition label match. Synonymy and disease relationships are not inferred.", ["protocolSection.conditionsModule.conditions"]);
    const requested = new Set(phaseTokens(concept.phase));
    const observed = new Set(trial.phase.flatMap(phaseTokens));
    const shared = [...requested].some((phase) => observed.has(phase));
    const phaseStatus = !requested.size || !observed.size ? "uncertain" : !shared ? "mismatch" : !trial.phase.some((phase) => phase.includes("EARLY")) && requested.size === observed.size && [...requested].every((phase) => observed.has(phase)) ? "match" : "uncertain";
    add("phase", phaseStatus, concept.phase, trial.phase.join("; ") || null, phaseStatus === "mismatch" ? "Reported phases do not overlap the proposed phase." : phaseStatus === "match" ? "Reported phase sets match." : "Phase coverage is missing, unrecognized or only partially overlapping.", ["protocolSection.designModule.phases"]);
    const populationPaths: string[] = [];
    const populationChecks: boolean[] = [];
    let populationMismatch = false;
    if (concept.population) {
        populationPaths.push("protocolSection.eligibilityModule.eligibilityCriteria");
        populationChecks.push(same(concept.population, trial.eligibilityCriteria));
    }
    for (const [key, value] of Object.entries(concept.populationCriteria ?? {})) {
        const actual = trial.populationCharacteristics?.[key as keyof NonNullable<ComparableTrial["populationCharacteristics"]>];
        populationPaths.push(`protocolSection.eligibilityModule.${key}`);
        const matched = typeof value === "boolean" ? actual === value : typeof actual === "string" && same(value, actual);
        populationChecks.push(matched);
        if (key === "healthyVolunteers" && typeof actual === "boolean" && actual !== value)
            populationMismatch = true;
        if (key === "sex" && typeof value === "string" && typeof actual === "string" && ["MALE", "FEMALE"].includes(value.toUpperCase()) && ["MALE", "FEMALE"].includes(actual.toUpperCase()) && !same(value, actual))
            populationMismatch = true;
    }
    add("population", populationMismatch ? "mismatch" : Boolean(concept.population) && populationChecks.length > 0 && populationChecks.every(Boolean) ? "match" : "uncertain", concept.population ?? (concept.populationCriteria ? JSON.stringify(concept.populationCriteria) : null), trial.eligibilityCriteria ?? (trial.populationCharacteristics ? JSON.stringify(trial.populationCharacteristics) : null), populationMismatch ? "An explicit sex or healthy-volunteer constraint conflicts with the registry." : Boolean(concept.population) && populationChecks.length > 0 && populationChecks.every(Boolean) ? "Supplied population text or structured constraints agree exactly; unprovided eligibility features are not assessed." : "Population applicability is incomplete. Narrative similarity or matching ages alone does not establish cohort equivalence.", populationPaths.length ? populationPaths : ["protocolSection.eligibilityModule.eligibilityCriteria"]);
    add("treatment-setting", concept.treatmentSetting ? "uncertain" : "not-specified", concept.treatmentSetting ?? null, trial.eligibilityCriteria, concept.treatmentSetting ? "Treatment setting requires narrative review; a phrase occurring in eligibility text does not establish line of therapy or prior-treatment eligibility." : "Treatment setting was not specified; no setting-specific conclusion is made.", ["protocolSection.eligibilityModule.eligibilityCriteria"]);
    const interventionMatch = trial.interventions.some((value) => same(concept.intervention, value));
    add("intervention", interventionMatch ? "match" : "uncertain", concept.intervention ?? null, trial.interventions.join("; ") || null, interventionMatch ? "A named registry intervention matches exactly; dose, regimen and mechanism equivalence are not inferred." : "Intervention identity is missing or differs textually; brand, class and mechanism mappings require review.", ["protocolSection.armsInterventionsModule.interventions[*].name"]);
    const endpoint = compareEndpoint(concept, trial);
    const index = endpoint.outcomeIndex;
    const outcome = index == null ? undefined : trial.primaryOutcomes[index];
    add("endpoint", endpoint.decision === "same-reported-definition" ? "match" : "uncertain", concept.primaryEndpoint ?? null, outcome?.measure ?? (trial.primaryOutcomes.map((o) => o.measure).join("; ") || null), endpoint.decision === "same-reported-definition" ? "Endpoint name, assessment description and assessment window have identical normalized text." : `Endpoint definition is unresolved: name ${endpoint.measure}, window ${endpoint.timeFrame}, assessment description ${endpoint.assessmentMethod}.`, index == null ? trial.primaryOutcomes.map((_, i) => `protocolSection.outcomesModule.primaryOutcomes[${i}].measure`) : ["measure", "description", "timeFrame"].map((key) => `protocolSection.outcomesModule.primaryOutcomes[${index}].${key}`));
    add("follow-up", endpoint.timeFrame === "text-match" ? "match" : "uncertain", concept.endpointTimeFrame ?? null, outcome?.timeFrame ?? null, "This compares the reported primary-outcome assessment window only. Overall study duration or participant follow-up is not inferred from it.", index == null ? [] : [`protocolSection.outcomesModule.primaryOutcomes[${index}].timeFrame`]);
    const contradictoryEvidence = conflicts.flatMap((conflict) => conflict.fields.filter((field) => source.fields.find((original) => original.path === field.path)?.passage !== field.passage).map((field) => ({ sourceId: conflict.id, fieldPath: field.path, passage: field.passage })));
    const provenancePresent = Boolean(source.retrievedAt && source.retrievalAction && source.query);
    const decision = contradictoryEvidence.length || !provenancePresent ? "uncertain" : dimensions.some((dimension) => dimension.status === "mismatch") ? "exclude" : dimensions.some((dimension) => dimension.status === "uncertain") ? "uncertain" : "include";
    return { nctId: trial.nctId, sourceId: source.id, decision, scope: "proposed-design-precedent", reasons: [...dimensions.filter((dimension) => dimension.status !== "match").map((dimension) => `${dimension.dimension}: ${dimension.reason}`), ...(!provenancePresent ? ["Retrieval provenance is incomplete."] : []), ...(contradictoryEvidence.length ? ["Conflicting retrieved versions prevent an inclusion decision."] : []), ...(decision === "include" ? ["All required supplied dimensions passed conservative text/field screening. This is not an expert suitability decision."] : [])], dimensions, endpoint, missingInformation: dimensions.filter((dimension) => dimension.status === "uncertain" || dimension.status === "not-specified").map((dimension) => `${dimension.dimension}: ${dimension.reason}`), applicabilityLimits: ["Inclusion is a narrow screening result, not clinical, regulatory or statistical suitability.", "Unspecified treatment setting and eligibility features remain outside the assessed scope.", ...endpoint.limitations], contradictoryEvidence };
}
export function includedCount(state: Readonly<AgentState>): number { return assessComparators(state).filter((assessment) => assessment.decision === "include").length; }
