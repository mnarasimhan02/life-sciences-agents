import { normalizeText } from "./comparators.ts";
import { reference } from "./evidence.ts";
import type { AgentState, ClinicianSummary, ComparatorAssessment, EvidenceReference, EvidenceSource, QuestionAnswer, ReviewQuestion } from "./types.ts";
export const DEFAULT_REVIEW_QUESTIONS: ReviewQuestion[] = [
    { id: "endpoint", topic: "endpoint", text: "What public precedent exists for the proposed endpoint and its assessment?" },
    { id: "population", topic: "population", text: "How applicable are the retrieved study populations to this proposal?" },
    { id: "comparator", topic: "comparator", text: "What evidence is available to review the proposed control or comparator?" },
    { id: "enrollment", topic: "enrollment", text: "Can the proposed enrollment be compared with applicable studies?" },
    { id: "duration", topic: "duration", text: "What do the retrieved outcome assessment windows tell us about timing?" },
];
export function buildClinicianSummary(state: Readonly<AgentState>, assessments: ComparatorAssessment[], sources: EvidenceSource[], enrollmentMedian: number | null): ClinicianSummary {
    const concept = state.concept;
    const questions = concept.reviewQuestions?.length ? concept.reviewQuestions : DEFAULT_REVIEW_QUESTIONS;
    const topics = new Set(questions.map((question) => question.topic));
    const inputGaps: ClinicianSummary["inputGaps"] = [];
    const gap = (field: keyof typeof concept, label: string, consequence: string) => { if (!concept[field] && !inputGaps.some((item) => item.field === field)) inputGaps.push({ field, label, consequence }); };
    if (topics.has("endpoint")) {
        gap("primaryEndpoint", "Primary endpoint", "Endpoint precedent cannot be assessed without a proposed measure.");
        gap("endpointTimeFrame", "Endpoint assessment window", "A matching endpoint name does not establish comparable measurement timing.");
        gap("endpointAssessmentMethod", "Endpoint assessment method", "The measurement definition or assessment method is not yet specified.");
    }
    if (topics.has("population") || topics.has("comparator")) {
        gap("population", "Target population", "Population applicability cannot be established from the supplied description.");
        gap("treatmentSetting", "Treatment setting / prior therapy", "Line of therapy and prior-treatment eligibility need review.");
    }
    if (topics.has("comparator")) gap("comparator", "Control / comparator", "Control-group interpretation cannot be assessed without the proposed design.");
    if (topics.has("enrollment")) gap("enrollmentTarget", "Planned enrollment", "An enrollment comparison needs the proposed participant count.");
    if (topics.has("duration")) gap("endpointTimeFrame", "Endpoint assessment window", "Measurement timing must be distinguished from overall study duration.");
    const included = assessments.filter((assessment) => assessment.decision === "include");
    const usable = assessments.filter((assessment) => assessment.decision !== "exclude" && !assessment.contradictoryEvidence.length && !assessment.reasons.some((reason) => /verification failed|provenance is incomplete/i.test(reason)));
    const trials = usable.map((assessment) => ({ assessment, trial: state.comparables.find((trial) => trial.nctId === assessment.nctId)!, source: sources.find((source) => source.id === assessment.sourceId)! }));
    const collect = (paths: (typeof trials)[number][], getPaths: (item: (typeof trials)[number]) => string[]): EvidenceReference[] => paths.flatMap((item) => getPaths(item).flatMap((path) => reference(item.source, path)));
    const answer = (question: ReviewQuestion): QuestionAnswer => {
        let status: QuestionAnswer["status"] = "limited-evidence";
        let text: string;
        let nextStep: string;
        let refs: EvidenceReference[] = [];
        if (question.topic === "endpoint") {
            const hits = trials.filter(({ trial }) => concept.primaryEndpoint && trial.primaryOutcomes.some((outcome) => normalizeText(outcome.measure) === normalizeText(concept.primaryEndpoint!)));
            refs = collect(hits, ({ trial }) => trial.primaryOutcomes.flatMap((outcome, i) => normalizeText(outcome.measure) === normalizeText(concept.primaryEndpoint ?? "") ? [`protocolSection.outcomesModule.primaryOutcomes[${i}].measure`, `protocolSection.outcomesModule.primaryOutcomes[${i}].timeFrame`, `protocolSection.outcomesModule.primaryOutcomes[${i}].description`] : []));
            text = !concept.primaryEndpoint ? "A primary endpoint has not been specified, so the proposal cannot yet be compared with reported outcomes." : hits.length ? `${hits.length} retrieved registry record(s) name the same primary outcome as the proposal. This shows reported use, not validation or a match in how and when the outcome was assessed.` : "The studies found do not yet establish a comparable outcome definition. Review differences in naming and measurement before drawing conclusions.";
            status = !concept.primaryEndpoint || !concept.endpointTimeFrame || !concept.endpointAssessmentMethod ? "needs-input" : hits.length ? "evidence-found" : "limited-evidence";
            nextStep = !concept.endpointTimeFrame || !concept.endpointAssessmentMethod ? "Specify the endpoint assessment method and assessment window, then compare the complete definitions." : "Review the cited measurement definitions and population context before adopting an endpoint precedent.";
        }
        else if (question.topic === "population") {
            const records = trials.filter(({ trial }) => trial.eligibilityCriteria);
            refs = collect(records, () => ["protocolSection.eligibilityModule.eligibilityCriteria"]);
            text = !concept.population ? "The target population is missing. Retrieved eligibility criteria cannot establish applicability without it." : records.length ? `Eligibility criteria are available for ${records.length} study record(s). Review age, prior treatment and disease setting to establish how closely these populations match the proposal.` : "No usable eligibility text was retained for population comparison.";
            status = !concept.population || !concept.treatmentSetting ? "needs-input" : records.length ? "limited-evidence" : "not-assessed";
            nextStep = "Confirm the disease setting, prior therapies and key eligibility restrictions; review differences in the cited records.";
        }
        else if (question.topic === "comparator") {
            const records = trials.filter(({ trial }) => trial.allocation);
            refs = collect(records, () => ["protocolSection.designModule.designInfo.allocation", "protocolSection.armsInterventionsModule.interventions[*].name"]);
            text = !concept.comparator ? "A control or comparator has not been specified." : records.length ? `Allocation and intervention information is available for ${records.length} study record(s). These details provide design context; they do not justify the proposed comparator (${concept.comparator}) or establish clinical equipoise.` : `The proposed comparator is ${concept.comparator}; the retained records do not establish its suitability.`;
            status = !concept.comparator ? "needs-input" : "limited-evidence";
            nextStep = "Review control-group differences against the intended population and obtain targeted clinical or regulatory evidence where needed.";
        }
        else if (question.topic === "enrollment") {
            const records = trials.filter(({ assessment, trial }) => assessment.decision === "include" && trial.enrollment != null && trial.enrollment > 0);
            refs = collect(records, () => ["protocolSection.designModule.enrollmentInfo.count"]);
            text = !concept.enrollmentTarget ? "Planned enrollment was not supplied." : enrollmentMedian != null ? `The proposal enrolls ${concept.enrollmentTarget} participants; the median enrollment among the studies used for comparison is ${enrollmentMedian}. This is a descriptive comparison, not a power or feasibility assessment.` : "Enrollment has not been benchmarked because an appropriate comparison group of studies has not yet been confirmed. The number of participants in a search result alone does not justify the proposed sample size.";
            status = !concept.enrollmentTarget ? "needs-input" : enrollmentMedian != null ? "evidence-found" : "limited-evidence";
            nextStep = "Establish an applicable comparator set and review the statistical assumptions separately before relying on a sample-size comparison.";
        }
        else if (question.topic === "duration") {
            const records = trials.filter(({ trial }) => trial.primaryOutcomes.some((outcome) => outcome.timeFrame));
            refs = collect(records, ({ trial }) => trial.primaryOutcomes.flatMap((outcome, i) => outcome.timeFrame ? [`protocolSection.outcomesModule.primaryOutcomes[${i}].timeFrame`] : []));
            text = records.length ? `Primary-outcome assessment windows are available for ${records.length} study record(s). These are measurement windows; they do not establish overall participant follow-up or an appropriate study duration.` : "The retained evidence did not provide a usable primary-outcome assessment window.";
            status = !concept.endpointTimeFrame ? "needs-input" : records.length ? "evidence-found" : "limited-evidence";
            nextStep = "Keep the primary endpoint assessment window separate from overall study duration and follow-up requirements.";
        }
        else {
            text = "This question was retained in the review scope. The available trial records and publications do not provide a confirmed answer to this question.";
            status = "not-assessed";
            nextStep = "Commission a targeted evidence review for this question; do not infer an answer from the number of studies found.";
        }
        // Failed searches cannot become an affirmative answer or evidence of absence.
        if (!state.completedTools.includes("clinical-trials-search")) {
            status = "not-assessed";
            text = "The registry search was unavailable or did not complete. This question cannot be answered from registry evidence in this run.";
            refs = [];
        }
        return { question, status, answer: text, nextStep, sourceIds: [...new Set(refs.map((ref) => ref.sourceId))], evidence: refs };
    };
    const priorities = inputGaps.slice(0, 3).map((item) => `Clarify ${item.label.toLowerCase()}: ${item.consequence}`);
    if (assessments.some((assessment) => assessment.contradictoryEvidence.length))
        priorities.unshift("Resolve conflicting source versions before using affected records as precedent.");
    if (!priorities.length)
        priorities.push(included.length ? "Review the patient, treatment and outcome differences before applying these studies to the proposal." : "Confirm which studies are appropriate for comparison before relying on their estimates.");
    const missingEndpointDefinition = topics.has("endpoint") && (!concept.primaryEndpoint || !concept.endpointTimeFrame || !concept.endpointAssessmentMethod);
    return {
        headline: !state.completedTools.includes("clinical-trials-search") ? "Evidence review interrupted" : missingEndpointDefinition ? "Preliminary review: clarify the endpoint definition" : included.length ? "Reported design precedent identified; clinical review remains necessary" : "Preliminary review: comparator applicability needs review",
        overview: !state.completedTools.includes("clinical-trials-search") ? "The registry evidence could not be assessed in this run. Review the source failure and repeat the investigation before drawing conclusions." : included.length ? "Some studies provide relevant design context. The answers below distinguish reported study details from decisions that need clinical or statistical review." : "Studies were found, but their fit with the proposed design has not yet been confirmed. The answers below separate available evidence from missing input and decisions requiring further review.",
        evidenceNote: `${state.comparables.length} study record(s) found. ${state.completedTools.includes("pubmed-endpoint-search") ? `${state.literature.length} publications found through PubMed.` : state.failures.some((failure) => failure.tool === "pubmed-endpoint-search") ? "PubMed search was unavailable." : "PubMed was not searched."} Literature retrieval alone is not an endpoint-validation finding.`,
        priorities: priorities.slice(0, 3),
        questionAnswers: questions.map(answer),
        inputGaps,
        screeningNote: "Studies that need more reviewer assessment can still provide useful context. Check the patient population, treatments and outcome definitions before using another study to justify a design choice. Study comparisons and original sources are available in the other tabs.",
    };
}
