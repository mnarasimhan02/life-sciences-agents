import { canonical } from "./evidence.ts";
import type { ComparatorAssessment, EvidenceSource, ReviewFinding } from "./types.ts";
export function verifyFinding(finding: ReviewFinding, sources: EvidenceSource[]): ReviewFinding {
    const issues: string[] = [];
    if (finding.claimType !== "unknown" && !finding.evidence.length)
        issues.push("A material supported claim has no evidence reference.");
    for (const ref of [...finding.evidence, ...finding.contradictoryEvidence]) {
        const source = sources.find((source) => source.id === ref.sourceId);
        const field = source?.fields.find((field) => field.path === ref.fieldPath);
        if (!source || !field) {
            issues.push(`Unresolved reference ${ref.sourceId}:${ref.fieldPath}.`);
            continue;
        }
        if (field.passage !== ref.passage || canonical(field.value) !== field.passage)
            issues.push(`Passage/value mismatch at ${ref.sourceId}:${ref.fieldPath}.`);
        if (!source.query || !source.retrievedAt || !Number.isFinite(Date.parse(source.retrievedAt)) || !Number.isSafeInteger(source.retrievalAction) || (source.retrievalAction ?? 0) <= 0)
            issues.push(`Missing retrieval provenance for ${ref.sourceId}.`);
        if (source.type === "Registry" && source.url !== `https://clinicaltrials.gov/study/${source.identifier}`)
            issues.push(`Registry source URL/identifier mismatch for ${ref.sourceId}.`);
        if (finding.scope.nctId && source.identifier !== finding.scope.nctId)
            issues.push(`Entity mismatch for ${ref.sourceId}.`);
    }
    for (const observation of finding.observations) {
        const field = sources.find((source) => source.id === observation.reference.sourceId)?.fields.find((field) => field.path === observation.reference.fieldPath);
        if (!field || canonical(field.value) !== canonical(observation.value))
            issues.push("The stated observation differs from the cited structured value.");
        if (!finding.evidence.some((ref) => ref.sourceId === observation.reference.sourceId && ref.fieldPath === observation.reference.fieldPath && ref.passage === observation.reference.passage))
            issues.push("An observation is not linked to the finding's evidence references.");
    }
    if (finding.claimType === "observation" && !finding.observations.length)
        issues.push("An observation has no structured value assertion.");
    const status = issues.length ? "suppressed" : finding.claimType === "unknown" ? "unresolved" : finding.claimType === "inference" || finding.contradictoryEvidence.length ? "narrowed" : "verified";
    return { ...finding, statement: issues.length ? "This finding was withheld because its evidence failed verification." : finding.claimType === "observation" ? finding.observations.map((observation) => `${finding.scope.nctId ?? "Source"} reports ${observation.reference.fieldPath}: ${canonical(observation.value)}`).join(" ") : finding.statement, verification: { mode: "structural-and-deterministic", status, issues } };
}
export function buildFindings(assessments: ComparatorAssessment[], sources: EvidenceSource[]): ReviewFinding[] {
    const findings: ReviewFinding[] = [];
    for (const assessment of assessments) {
        const source = sources.find((source) => source.id === assessment.sourceId)!;
        const refs = [...assessment.dimensions.flatMap((dimension) => dimension.evidence), ...source.fields.filter((field) => field.value != null).map((field) => ({ sourceId: source.id, fieldPath: field.path, passage: field.passage }))].filter((ref, i, all) => all.findIndex((other) => other.sourceId === ref.sourceId && other.fieldPath === ref.fieldPath) === i);
        for (const [index, ref] of refs.entries()) {
            const field = source.fields.find((field) => field.path === ref.fieldPath)!;
            findings.push(verifyFinding({ id: `${source.id}-observation-${index + 1}`, claimType: "observation", statement: `${assessment.nctId} reports ${ref.fieldPath}: ${ref.passage}`, scope: { nctId: assessment.nctId, aspect: ref.fieldPath }, evidence: [ref], observations: [{ reference: ref, value: field.value }], contradictoryEvidence: assessment.contradictoryEvidence.filter((conflict) => conflict.fieldPath === ref.fieldPath), applicabilityLimits: ["An observation describes the retrieved record, not independently verified clinical truth."], missingInformation: [], verification: { mode: "structural-and-deterministic", status: "unresolved", issues: [] } }, sources));
        }
        findings.push(verifyFinding({ id: `${source.id}-applicability`, claimType: assessment.decision === "uncertain" ? "unknown" : "inference", statement: `${assessment.nctId}: ${assessment.decision} for ${assessment.scope}. ${assessment.reasons.join(" ")}`, scope: { nctId: assessment.nctId, aspect: "applicability" }, evidence: refs, observations: [], contradictoryEvidence: assessment.contradictoryEvidence, applicabilityLimits: assessment.applicabilityLimits, missingInformation: assessment.missingInformation, verification: { mode: "structural-and-deterministic", status: "unresolved", issues: [] } }, sources));
    }
    if (!assessments.length)
        findings.push({ id: "no-candidates", claimType: "unknown", statement: "No registry candidates were available for applicability review.", scope: { nctId: null, aspect: "applicability" }, evidence: [], observations: [], contradictoryEvidence: [], applicabilityLimits: ["An empty retrieved set is not proof that no relevant studies exist."], missingInformation: ["Comparable public trial evidence."], verification: { mode: "structural-and-deterministic", status: "unresolved", issues: [] } });
    return findings;
}
