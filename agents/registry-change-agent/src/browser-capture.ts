import { readFile, mkdir, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomUUID } from "node:crypto";
import { validDate } from "./goal.ts";

export type IndexCapture = {
  nctId: string;
  url: string;
  capturedAt: string;
  tableText: string;
  identityText: string;
  rows: Array<{ displayVersion: number; date: string }>;
};
export type PageCapture = {
  nctId: string;
  url: string;
  capturedAt: string;
  pageText: string;
  identityText: string;
};
export type CaptureBundle = {
  schemaVersion: 1;
  index: IndexCapture;
  pages: PageCapture[];
  currentSha256: string;
  currentRecord?: Record<string, unknown>;
};
export type BrowserPayload = {
  studyVersion: number;
  study: { protocolSection: Record<string, unknown> };
  browserCapture: PageCapture;
  browserFields: Record<string, { label: string; passage: string }>;
};
const obj = (v: unknown): Record<string, any> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, any>)
    : {};
const compact = (s: string) => s.replace(/\s+/g, " ").trim();
export const defaultCaptureDirectory = fileURLToPath(
  new URL(process.env.VERCEL ? "../evidence/history/" : "../.runs/history/", import.meta.url),
);
function identity(c: {
  nctId: string;
  url: string;
  capturedAt: string;
  identityText: string;
}): URL {
  if (
    !/^NCT\d{8}$/.test(c.nctId) ||
    typeof c.identityText !== "string" ||
    !c.identityText.includes(c.nctId) ||
    !Number.isFinite(Date.parse(c.capturedAt))
  )
    throw new Error(
      "The browser capture has incomplete identity or retrieval information.",
    );
  const url = new URL(c.url);
  if (
    url.origin !== "https://clinicaltrials.gov" ||
    url.pathname !== `/study/${c.nctId}` ||
    url.searchParams.get("tab") !== "history"
  )
    throw new Error(
      "The browser capture must reference the study's official history page.",
    );
  return url;
}
export function indexPayload(c: IndexCapture): object {
  const url = identity(c);
  if (
    url.searchParams.has("a") ||
    typeof c.tableText !== "string" ||
    !Array.isArray(c.rows) ||
    c.rows.length < 1
  )
    throw new Error("Capture the complete registry history table.");
  const changes = c.rows.map((row) => {
    if (
      !Number.isInteger(row.displayVersion) ||
      row.displayVersion < 1 ||
      !validDate(row.date) ||
      !compact(c.tableText).includes(`${row.displayVersion} ${row.date}`)
    )
      throw new Error(
        "A history entry lacks its matching displayed version and date.",
      );
    return { version: row.displayVersion - 1, date: row.date };
  });
  if (new Set(changes.map((r) => r.version)).size !== changes.length)
    throw new Error("Duplicate versions in captured history.");
  return { history: { changes }, browserCapture: c };
}
export function pagePayload(c: PageCapture): BrowserPayload {
  const url = identity(c);
  if (typeof c.pageText !== "string" || c.pageText.length > 1_000_000)
    throw new Error("Invalid captured record text.");
  const heading = c.pageText.match(/^Viewing V(\d+) \((\d{4}-\d{2}-\d{2})\)/);
  if (
    !heading ||
    url.searchParams.get("a") !== heading[1] ||
    !validDate(heading[2]!)
  )
    throw new Error(
      "The displayed record version and source link do not agree.",
    );
  const version = Number(heading[1]) - 1;
  if (!Number.isInteger(version) || version < 0)
    throw new Error("Invalid displayed version.");
  const text = "\n" + c.pageText.replace(/\r/g, "") + "\n";
  const fields: BrowserPayload["browserFields"] = {};
  const protocol: Record<string, any> = {
    identificationModule: { nctId: c.nctId },
    statusModule: {},
    designModule: { enrollmentInfo: {} },
    eligibilityModule: {},
    outcomesModule: {},
  };
  const section = (label: string, ends: string[]) => {
    const marker = `\n${label}\n`;
    const start = text.indexOf(marker);
    if (start < 0) return null;
    const begin = start + marker.length;
    const limits = ends
      .map((e) => text.indexOf(`\n${e}\n`, begin))
      .filter((i) => i >= begin);
    if (!limits.length) return null;
    return text.slice(begin, Math.min(...limits)).trim() || null;
  };
  const put = (
    path: string,
    value: unknown,
    label: string,
    passage: string | null,
  ) => {
    if (passage === null || value === null || value === undefined) return;
    let at = protocol;
    const bits = path.split(".");
    for (const key of bits.slice(0, -1)) at = at[key] ?? (at[key] = {});
    at[bits.at(-1)!] = value;
    fields[path] = { label, passage };
  };
  const status = section("Overall Status", [
    "Why Study Stopped",
    "Why Stopped",
    "Study Start",
  ]);
  const statuses: Record<string, string> = {
    "Not yet recruiting": "NOT_YET_RECRUITING",
    Recruiting: "RECRUITING",
    "Active, not recruiting": "ACTIVE_NOT_RECRUITING",
    Completed: "COMPLETED",
    Terminated: "TERMINATED",
    Withdrawn: "WITHDRAWN",
    Suspended: "SUSPENDED",
    "Unknown status": "UNKNOWN",
  };
  if (status)
    put(
      "statusModule.overallStatus",
      statuses[status] ?? status,
      "Study Status > Overall Status",
      status,
    );
  const why =
    section("Why Study Stopped", ["Study Start"]) ??
    section("Why Stopped", ["Study Start"]);
  put("statusModule.whyStopped", why, "Study Status > Why Stopped", why);
  const enrollment = section("Enrollment", [
    "Arms and Interventions",
    "Outcome Measures",
  ]);
  const count = enrollment?.match(/^(\d+)(?: \[(Estimated|Actual)\])?$/);
  if (count) {
    put(
      "designModule.enrollmentInfo.count",
      Number(count[1]),
      "Study Design > Enrollment",
      enrollment!,
    );
    if (count[2])
      put(
        "designModule.enrollmentInfo.type",
        count[2] === "Actual" ? "ACTUAL" : "ESTIMATED",
        "Study Design > Enrollment",
        enrollment!,
      );
  }
  const dates = [
    ["Study Start", "startDateStruct", ["Primary Completion"]],
    ["Primary Completion", "primaryCompletionDateStruct", ["Study Completion"]],
    ["Study Completion", "completionDateStruct", ["First Submitted"]],
  ] as const;
  for (const [label, key, ends] of dates) {
    const raw = section(label, [...ends]);
    const m = raw?.match(
      /^(\d{4}(?:-\d{2})?(?:-\d{2})?)(?: \[(Estimated|Actual)\])?$/,
    );
    if (m)
      put(
        `statusModule.${key}`,
        {
          date: m[1],
          ...(m[2] ? { type: m[2] === "Actual" ? "ACTUAL" : "ESTIMATED" } : {}),
        },
        `Study Status > ${label}`,
        raw!,
      );
  }
  const elig = [
    ["Minimum Age", "minimumAge", ["Maximum Age"]],
    ["Maximum Age", "maximumAge", ["Sex"]],
    ["Sex", "sex", ["Gender-based Eligibility", "Accepts Healthy Volunteers"]],
    ["Accepts Healthy Volunteers", "healthyVolunteers", ["Criteria"]],
    [
      "Criteria",
      "eligibilityCriteria",
      ["Contacts/Locations", "IPD Sharing", "References", "Document Section"],
    ],
  ] as const;
  for (const [label, key, ends] of elig) {
    const raw = section(label, [...ends]);
    if (!raw) continue;
    let value: unknown = raw;
    if (key === "healthyVolunteers") {
      if (!["Yes", "No"].includes(raw)) continue;
      value = raw === "Yes";
    }
    if (key === "sex")
      value =
        (
          { All: "ALL", Female: "FEMALE", Male: "MALE" } as Record<
            string,
            string
          >
        )[raw] ?? raw;
    put(`eligibilityModule.${key}`, value, `Eligibility > ${label}`, raw);
  }
  for (const [label, key, ends] of [
    [
      "Primary Outcome Measures",
      "primaryOutcomes",
      ["Secondary Outcome Measures", "Other Outcome Measures", "Eligibility"],
    ],
    [
      "Secondary Outcome Measures",
      "secondaryOutcomes",
      ["Other Outcome Measures", "Eligibility"],
    ],
  ] as const) {
    const raw = section(label, [...ends]);
    put(`outcomesModule.${key}`, raw, `Outcome Measures > ${label}`, raw);
  }
  if (Object.keys(fields).length < 1)
    throw new Error(
      "No supported fields could be read from the captured record.",
    );
  return {
    studyVersion: version,
    study: { protocolSection: protocol },
    browserCapture: c,
    browserFields: fields,
  };
}
const digest = (payload: unknown) => createHash("sha256").update(JSON.stringify(payload)).digest("hex");
function withoutDatasetMarker(payload: unknown): unknown {
  const copy = JSON.parse(JSON.stringify(payload));
  // Dataset publication metadata changes daily without a sponsor submission.
  // Preserve every other byte of the parsed record, including all study fields.
  if (copy?.derivedSection?.miscInfoModule) delete copy.derivedSection.miscInfoModule.versionHolder;
  return copy;
}
export function currentMatchesCapture(bundle: CaptureBundle, payload: unknown): boolean {
  if (digest(payload) === bundle.currentSha256) return true;
  if (!bundle.currentRecord || digest(bundle.currentRecord) !== bundle.currentSha256) return false;
  return digest(withoutDatasetMarker(bundle.currentRecord)) === digest(withoutDatasetMarker(payload));
}
export function validateBundle(bundle: CaptureBundle): void {
  if (
    bundle.schemaVersion !== 1 ||
    !/^[a-f0-9]{64}$/.test(bundle.currentSha256) ||
    !Array.isArray(bundle.pages)
  )
    throw new Error("Invalid capture bundle.");
  if (bundle.currentRecord && (
    digest(bundle.currentRecord) !== bundle.currentSha256 ||
    obj(obj(bundle.currentRecord.protocolSection).identificationModule).nctId !== bundle.index.nctId
  )) throw new Error("The retained current record does not match its original fingerprint and study ID.");
  const history = obj(obj(indexPayload(bundle.index)).history)
    .changes as Array<{ version: number; date: string }>;
  const seen = new Set<number>();
  for (const page of bundle.pages) {
    const normalized = pagePayload(page);
    const entry = history.find((v) => v.version === normalized.studyVersion);
    if (
      page.nctId !== bundle.index.nctId ||
      !entry ||
      !page.pageText.startsWith(
        `Viewing V${entry.version + 1} (${entry.date})`,
      ) ||
      seen.has(entry.version)
    )
      throw new Error("A captured page does not match the history table.");
    seen.add(entry.version);
  }
  if (seen.size < 2)
    throw new Error("Capture at least two distinct historical records.");
}
export async function saveBundle(
  bundle: CaptureBundle,
  directory = defaultCaptureDirectory,
): Promise<void> {
  validateBundle(bundle);
  const body = JSON.stringify(bundle);
  if (Buffer.byteLength(body) > 2_000_000)
    throw new Error("The capture bundle is too large.");
  await mkdir(directory, { recursive: true });
  const temporary = join(
    directory,
    `${bundle.index.nctId}.${randomUUID()}.tmp`,
  );
  await writeFile(temporary, body, { mode: 0o600 });
  await rename(temporary, join(directory, `${bundle.index.nctId}.json`));
}
export async function loadBundle(
  nctId: string,
  currentSha256: string,
  directory = defaultCaptureDirectory,
  currentPayload?: unknown,
): Promise<CaptureBundle> {
  if (!/^NCT\d{8}$/.test(nctId)) throw new Error("Invalid study ID.");
  const raw = await readFile(join(directory, `${nctId}.json`));
  if (raw.length > 2_000_000)
    throw new Error("The capture bundle is too large.");
  const bundle = JSON.parse(raw.toString()) as CaptureBundle;
  validateBundle(bundle);
  if (bundle.index.nctId !== nctId || (bundle.currentSha256 !== currentSha256 &&
    (currentPayload === undefined || digest(currentPayload) !== currentSha256 || !currentMatchesCapture(bundle, currentPayload))))
    throw new Error(
      "The saved history no longer matches the current study record. Refresh its browser capture.",
    );
  return bundle;
}
