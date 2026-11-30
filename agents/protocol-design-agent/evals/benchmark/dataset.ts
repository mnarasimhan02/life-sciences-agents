import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { z } from "zod";
import { canonical } from "../../src/evidence.ts";
import { validateConcept } from "../../src/control.ts";
import type { StudyConcept } from "../../src/types.ts";
const sourceSchema = z.object({ identifier: z.string().regex(/^NCT\d{8}$/), url: z.string().url(), retrievedAt: z.string().datetime(), sha256: z.string().regex(/^[a-f0-9]{64}$/), path: z.string().regex(/^snapshots\/NCT\d{8}\.json$/), title: z.string(), recordUpdatedAt: z.string().nullable() });
const caseSchema = z.object({ id: z.string(), title: z.string(), caseType: z.literal("public-record-derived-engineering-case"), scenario: z.enum(["baseline", "phase", "endpoint-name", "window", "method", "population", "setting", "condition", "conflict", "outage"]), sourceIds: z.array(z.string()).length(1), input: z.object({ condition: z.string(), phase: z.string() }).passthrough(), inputProvenance: z.array(z.object({ field: z.string(), sourceId: z.string(), fieldPath: z.string(), sourceValue: z.unknown(), transformation: z.string() })), controlledModifications: z.array(z.object({ target: z.string(), field: z.string(), original: z.unknown(), replacement: z.unknown(), reason: z.string() })), reviewQuestions: z.array(z.string()), knownIssues: z.null(), acceptableSupportingPassages: z.null(), prohibitedClaims: z.array(z.string()), adjudication: z.object({ status: z.literal("pending"), primaryReviewer: z.null(), reviewerRole: z.null(), secondReviewer: z.null(), date: z.null(), disagreements: z.null() }) });
const datasetSchema = z.object({ schemaVersion: z.literal(1), datasetVersion: z.string(), split: z.literal("development"), clinicalGold: z.literal(false), description: z.string(), cases: z.array(caseSchema).length(10) });
function valueAt(record: unknown, path: string): unknown {
    return path.replace(/\[(\d+)\]/g, ".$1").split(".").reduce<unknown>((value, key) => value != null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined, record);
}
export async function loadBenchmark(directory = new URL("./", import.meta.url)) {
    const dataset = datasetSchema.parse(JSON.parse(await readFile(new URL("cases.json", directory), "utf8")));
    const manifest = z.object({ schemaVersion: z.literal(1), sources: z.array(sourceSchema).length(10) }).parse(JSON.parse(await readFile(new URL("sources.json", directory), "utf8")));
    if (new Set(dataset.cases.map((item) => item.id)).size !== 10 || new Set(manifest.sources.map((item) => item.identifier)).size !== 10)
        throw new Error("Case and source identifiers must be unique.");
    const records = new Map<string, unknown>();
    for (const source of manifest.sources) {
        if (source.url !== `https://clinicaltrials.gov/api/v2/studies/${source.identifier}` || source.path !== `snapshots/${source.identifier}.json`)
            throw new Error("Source identity/URL/path mismatch.");
        const raw = await readFile(new URL(source.path, directory));
        if (createHash("sha256").update(raw).digest("hex") !== source.sha256)
            throw new Error(`Snapshot checksum mismatch: ${source.identifier}.`);
        const record: unknown = JSON.parse(raw.toString("utf8"));
        if (valueAt(record, "protocolSection.identificationModule.nctId") !== source.identifier)
            throw new Error("Snapshot identifier mismatch.");
        records.set(source.identifier, record);
    }
    for (const item of dataset.cases) {
        validateConcept(item.input as StudyConcept);
        if (!records.has(item.sourceIds[0]!))
            throw new Error(`Missing case source: ${item.id}.`);
        for (const provenance of item.inputProvenance) {
            if (!item.sourceIds.includes(provenance.sourceId) || canonical(valueAt(records.get(provenance.sourceId), provenance.fieldPath)) !== canonical(provenance.sourceValue))
                throw new Error(`Input provenance mismatch: ${item.id}:${provenance.field}.`);
            const modification = item.controlledModifications.find((change) => change.target === "input" && change.field === provenance.field);
            const original = provenance.field === "phase" ? (provenance.sourceValue as string[]).join("/").replaceAll("PHASE", "Phase ") : provenance.sourceValue;
            const expected = modification ? modification.replacement : original;
            if (canonical(item.input[provenance.field] ?? null) !== canonical(expected))
                throw new Error(`Unrecorded input transformation: ${item.id}:${provenance.field}.`);
        }
        for (const field of Object.keys(item.input)) {
            if (!item.inputProvenance.some((entry) => entry.field === field) && !item.controlledModifications.some((change) => change.target === "input" && change.field === field))
                throw new Error(`Untraceable input: ${item.id}:${field}.`);
        }
    }
    return { dataset, manifest, records };
}
