import { protocol, record, verifySource } from "./registry.ts";
import type { Comparison, Json, Observation, Source } from "./types.ts";
const fields = [
  [
    "statusModule.overallStatus",
    "Study status",
    "Study status",
    "Review the recorded status change and any stated explanation.",
  ],
  [
    "statusModule.whyStopped",
    "Stated stopping reason",
    "Study status",
    "Read the registry's stated reason; do not infer a broader program outcome.",
  ],
  [
    "designModule.enrollmentInfo.count",
    "Number of participants",
    "Enrollment",
    "Check the enrollment rationale and whether a statistical review is needed.",
  ],
  [
    "designModule.enrollmentInfo.type",
    "Planned or actual enrollment",
    "Enrollment",
    "Check whether the count now represents actual rather than planned enrollment.",
  ],
  [
    "eligibilityModule.eligibilityCriteria",
    "Who could join the study",
    "Eligibility",
    "Review the exact criteria changes with the study team.",
  ],
  [
    "eligibilityModule.minimumAge",
    "Minimum age",
    "Eligibility",
    "Check the intended patient population.",
  ],
  [
    "eligibilityModule.maximumAge",
    "Maximum age",
    "Eligibility",
    "Check the intended patient population.",
  ],
  [
    "eligibilityModule.sex",
    "Eligible sex",
    "Eligibility",
    "Check the intended patient population.",
  ],
  [
    "eligibilityModule.healthyVolunteers",
    "Healthy volunteers",
    "Eligibility",
    "Check who may participate.",
  ],
  [
    "outcomesModule.primaryOutcomes",
    "Primary outcome definitions",
    "Outcomes",
    "Review measures, assessment methods and time windows together.",
  ],
  [
    "outcomesModule.secondaryOutcomes",
    "Secondary outcome definitions",
    "Outcomes",
    "Review the reported outcome definitions and time windows.",
  ],
  [
    "statusModule.startDateStruct",
    "Study start",
    "Study dates",
    "Distinguish estimated dates from actual dates.",
  ],
  [
    "statusModule.primaryCompletionDateStruct",
    "Primary completion",
    "Study dates",
    "Review the revised schedule and estimated or actual date status.",
  ],
  [
    "statusModule.completionDateStruct",
    "Study completion",
    "Study dates",
    "Review the revised schedule and estimated or actual date status.",
  ],
] as const;
export function readField(source: Source, path: string): Observation {
  let value: unknown = protocol(source.payload);
  let present = true;
  for (const key of path.split(".")) {
    const node = record(value);
    if (!Object.hasOwn(node, key)) {
      present = false;
      value = null;
      break;
    }
    value = node[key];
  }
  // Null is unreported, not proof that a criterion or outcome was removed.
  const browserField = record(record(source.payload).browserFields)[path];
  const citation = record(browserField);
  return {
    ...(typeof citation.passage === "string"
      ? { passage: citation.passage }
      : {}),
    present: present && value !== null && value !== undefined,
    value: (value ?? null) as Json,
    sourceId: source.id,
    field:
      source.sourceFormat === "registry-page"
        ? `Registry page: ${String(citation.label ?? path)}`
        : `protocolSection.${path}`,
  };
}
export function canonical(value: Json): string {
  if (typeof value === "string")
    return JSON.stringify(value.replace(/\s+/g, " ").trim());
  if (Array.isArray(value)) return `[${value.map(canonical).sort().join(",")}]`;
  if (value !== null && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + canonical(value[k]!))
      .join(",")}}`;
  return JSON.stringify(value);
}
export function compareRecords(before: Source, after: Source): Comparison {
  verifySource(before);
  verifySource(after);
  if (
    (before.sourceFormat ?? "registry-json") !==
    (after.sourceFormat ?? "registry-json")
  )
    throw new Error(
      "Record representations differ; they cannot establish a reliable field comparison.",
    );
  if (
    before.kind !== "historical" ||
    after.kind !== "historical" ||
    before.nctId !== after.nctId ||
    before.version === null ||
    after.version === null ||
    before.version >= after.version
  )
    throw new Error(
      "Two verified, ordered historical records for the same study are required.",
    );
  const differences: Comparison["differences"] = [];
  const unreported: string[] = [];
  let unchanged = 0;
  for (const [path, label, topic, nextStep] of fields) {
    const left = readField(before, path),
      right = readField(after, path);
    if (!left.present && !right.present) {
      unreported.push(label);
      continue;
    }
    if (
      left.present &&
      right.present &&
      canonical(left.value) === canonical(right.value)
    ) {
      unchanged++;
      continue;
    }
    differences.push({
      id: `change-${differences.length + 1}`,
      label,
      topic,
      status: left.present && right.present ? "changed" : "reporting-gap",
      before: left,
      after: right,
      nextStep,
    });
  }
  return {
    beforeId: before.id,
    afterId: after.id,
    fieldsChecked: fields.length,
    unchanged,
    unreported,
    differences,
  };
}
