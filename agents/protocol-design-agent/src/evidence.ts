import type { AgentState, ComparableTrial, EvidenceField, EvidenceReference, EvidenceSource } from "./types.ts";
export const canonical = (value: unknown): string => typeof value === "string" ? value : JSON.stringify(value) ?? "null";
export function registryFields(trial: ComparableTrial): EvidenceField[] {
    const fields: Array<[
        string,
        unknown
    ]> = [
        ["protocolSection.identificationModule.nctId", trial.nctId],
        ["protocolSection.conditionsModule.conditions", trial.conditions],
        ["protocolSection.designModule.phases", trial.phase],
        ["protocolSection.designModule.enrollmentInfo.count", trial.enrollment],
        ["protocolSection.designModule.designInfo.allocation", trial.allocation],
        ["protocolSection.armsInterventionsModule.interventions[*].name", trial.interventions],
        ["protocolSection.eligibilityModule.eligibilityCriteria", trial.eligibilityCriteria],
    ];
    for (const [key, value] of Object.entries(trial.populationCharacteristics ?? {}))
        fields.push([`protocolSection.eligibilityModule.${key}`, value]);
    trial.primaryOutcomes.forEach((outcome, i) => {
        fields.push([`protocolSection.outcomesModule.primaryOutcomes[${i}].measure`, outcome.measure]);
        fields.push([`protocolSection.outcomesModule.primaryOutcomes[${i}].timeFrame`, outcome.timeFrame]);
        fields.push([`protocolSection.outcomesModule.primaryOutcomes[${i}].description`, outcome.description ?? null]);
    });
    return fields.map(([path, value]) => ({ path, value, passage: canonical(value) }));
}
export function reference(source: EvidenceSource, fieldPath: string): EvidenceReference[] {
    const field = source.fields.find((field) => field.path === fieldPath && field.value != null);
    return field ? [{ sourceId: source.id, fieldPath, passage: field.passage }] : [];
}
function provenance(event: AgentState["trace"][number] | undefined) {
    const original = event?.data?.sourceProvenance as {
        retrievedAt: string;
        snapshotSha256: string;
        mode: "snapshot-replay" | "synthetic-injection";
    } | undefined;
    return { retrievalMode: original?.mode ?? "tool-result" as const, snapshotSha256: original?.snapshotSha256 ?? null, retrievedAt: original?.retrievedAt ?? event?.timestamp ?? null, retrievalAction: event?.sequence ?? null, query: typeof event?.data?.query === "string" ? event.data.query : null };
}
export function evidenceLibrary(state: Readonly<AgentState>): EvidenceSource[] {
    const sources: EvidenceSource[] = state.comparables.map((trial, index) => {
        const action = state.trace.find((event) => event.type === "tool-completed" && Array.isArray(event.data?.identifiers) && event.data.identifiers.includes(trial.nctId));
        const fields = registryFields(trial);
        return { id: `R${index + 1}`, type: "Registry", title: `${trial.nctId}: ${trial.title}`, passage: fields.map((field) => `${field.path}: ${field.passage}`).join("\n"), fields, url: trial.url, identifier: trial.nctId, sourceDate: trial.recordUpdatedAt ?? null, supportType: "structured-fields", ...provenance(action) };
    });
    for (const event of state.trace.filter((event) => event.type === "evidence-conflict")) {
        const trial = event.data?.conflicting as ComparableTrial | undefined;
        if (!trial)
            continue;
        const fields = registryFields(trial);
        sources.push({ id: `C${event.sequence}`, type: "Registry", title: `${trial.nctId}: conflicting retrieved version`, passage: fields.map((field) => `${field.path}: ${field.passage}`).join("\n"), fields, url: trial.url, identifier: trial.nctId, sourceDate: trial.recordUpdatedAt ?? null, supportType: "structured-fields", ...provenance(event) });
    }
    state.literature.forEach((record, i) => {
        const action = state.trace.find((event) => event.type === "tool-completed" && Array.isArray(event.data?.identifiers) && event.data.identifiers.includes(record.pmid));
        const fields = [["title", record.title], ["abstract", record.abstract], ["publicationDate", record.publicationDate]].map(([path, value]) => ({ path: String(path), value, passage: canonical(value) }));
        sources.push({ id: `L${i + 1}`, type: "Literature", title: record.title, passage: record.abstract ?? "Abstract unavailable; citation metadata only.", fields, url: record.url, identifier: `PMID ${record.pmid}`, sourceDate: record.publicationDate, supportType: record.abstract ? "abstract" : "citation-metadata", ...provenance(action) });
    });
    return sources;
}
