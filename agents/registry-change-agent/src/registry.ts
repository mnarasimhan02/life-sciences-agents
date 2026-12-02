import {
  indexPayload,
  pagePayload,
  loadBundle,
  type CaptureBundle,
} from "./browser-capture.ts";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { validDate } from "./goal.ts";
import type { Candidate, Registry, Source, Version } from "./types.ts";
export const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
export function protocol(payload: unknown): Record<string, unknown> {
  const p = record(payload);
  return record(record(p.study ?? p).protocolSection);
}
export function identifier(payload: unknown): string | null {
  const id = record(protocol(payload).identificationModule).nctId;
  return typeof id === "string" ? id : null;
}
export function parseVersions(payload: unknown): Version[] {
  const root = record(payload);
  const rows = record(root.history).changes ?? root.changes;
  if (!Array.isArray(rows))
    throw new Error("The version history response could not be read.");
  const versions: Version[] = rows.map((raw) => {
    const row = record(raw);
    if (!Number.isInteger(row.version) || Number(row.version) < 0)
      throw new Error(
        "The version history contains an invalid version number.",
      );
    const date =
      typeof row.date === "string" && validDate(row.date) ? row.date : null;
    return { version: Number(row.version), date };
  });
  if (new Set(versions.map((v) => v.version)).size !== versions.length)
    throw new Error("The version history contains duplicate version numbers.");
  return versions.sort((a, b) => a.version - b.version);
}
export function makeSource(
  kind: Source["kind"],
  nctId: string,
  payload: unknown,
  url: string,
  version: number | null = null,
  date: string | null = null,
): Source {
  if (kind !== "history-index") {
    if (identifier(payload) !== nctId)
      throw new Error(
        "The retrieved record does not match the requested study.",
      );
    const reported = record(payload).studyVersion;
    if (
      kind === "historical" &&
      reported !== undefined &&
      Number(reported) !== version
    )
      throw new Error(
        "The retrieved record does not match the requested version.",
      );
  }
  return {
    id: `${nctId}-${kind}-${version ?? "record"}`,
    kind,
    nctId,
    version,
    date,
    url,
    recordUrl: `https://clinicaltrials.gov/study/${nctId}${kind === "historical" ? `?tab=history&a=${version! + 1}` : kind === "history-index" ? "?tab=history" : ""}`,
    retrievedAt: new Date().toISOString(),
    sha256: createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
    payload,
  };
}
export class RegistryClient implements Registry {
  private readonly transport: typeof fetch;
  private readonly currentPayloads = new Map<string, unknown>();
  private readonly fingerprints = new Map<string, string>();
  private readonly captures = new Map<string, CaptureBundle>();
  private readonly captureDirectory: string | undefined;
  constructor(transport: typeof fetch = fetch, captureDirectory?: string) {
    this.transport = transport;
    this.captureDirectory = captureDirectory;
  }
  async json(url: string, signal: AbortSignal): Promise<unknown> {
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      const response = await this.transport(url, {
        signal,
        headers: {
          accept: "application/json",
          "user-agent":
            "LifeSciencesAgents-RegistryChange/0.1 (public research)",
        },
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (![429, 502, 503, 504].includes(response.status) || attempt === 2)
          throw new Error(`Registry request failed (${response.status}).`);
        const header = response.headers.get("retry-after");
        const seconds = header !== null ? Number(header) : NaN;
        const wait = Number.isFinite(seconds)
          ? Math.max(0, seconds * 1000)
          : 300 * (attempt + 1);
        await delay(Math.min(wait, 3000), undefined, { signal });
        continue;
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error("The registry returned an empty response.");
      let size = 0;
      const chunks: Uint8Array[] = [];
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.length;
          if (size > 4_000_000)
            throw new Error("The source record exceeded the retrieval limit.");
          chunks.push(part.value);
        }
      } finally {
        await reader.cancel();
      }
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    }
    throw new Error("The registry is unavailable.");
  }
  async current(nctId: string, signal: AbortSignal): Promise<Source> {
    const url = `https://clinicaltrials.gov/api/v2/studies/${nctId}`;
    const payload = await this.json(url, signal);
    const status = record(protocol(payload).statusModule);
    const date = record(status.lastUpdatePostDateStruct).date;
    const source = makeSource(
      "current",
      nctId,
      payload,
      url,
      null,
      typeof date === "string" ? date : null,
    );
    this.fingerprints.set(nctId, source.sha256);
    this.currentPayloads.set(nctId, payload);
    return source;
  }
  async history(nctId: string, signal: AbortSignal): Promise<Source> {
    const url = `https://clinicaltrials.gov/api/int/studies/${nctId}?history=true`;
    try {
      const payload = await this.json(url, signal);
      parseVersions(payload);
      return makeSource("history-index", nctId, payload, url);
    } catch (error) {
      signal.throwIfAborted();
      const fingerprint = this.fingerprints.get(nctId);
      if (!fingerprint) throw error;
      let bundle: CaptureBundle;
      try {
        bundle = await loadBundle(
          nctId,
          fingerprint,
          this.captureDirectory,
          this.currentPayloads.get(nctId),
        );
      } catch {
        throw error;
      }
      this.captures.set(nctId, bundle);
      const source = makeSource(
        "history-index",
        nctId,
        indexPayload(bundle.index),
        bundle.index.url,
      );
      source.sourceFormat = "registry-page";
      source.retrievalMode = "browser-capture";
      source.boundCurrentSha256 = bundle.currentSha256;
      source.retrievedAt = bundle.index.capturedAt;
      verifySource(source);
      return source;
    }
  }
  retainedVersionIds(nctId: string): number[] | null {
    const bundle = this.captures.get(nctId);
    return bundle
      ? bundle.pages.map((page) => pagePayload(page).studyVersion)
      : null;
  }
  async version(
    nctId: string,
    version: Version,
    signal: AbortSignal,
  ): Promise<Source> {
    signal.throwIfAborted();
    const bundle = this.captures.get(nctId);
    if (bundle) {
      const capture = bundle.pages.find(
        (page) => pagePayload(page).studyVersion === version.version,
      );
      if (!capture)
        throw new Error(
          "The requested version is not in the verified browser capture.",
        );
      const source = makeSource(
        "historical",
        nctId,
        pagePayload(capture),
        capture.url,
        version.version,
        version.date,
      );
      source.sourceFormat = "registry-page";
      source.retrievalMode = "browser-capture";
      source.boundCurrentSha256 = bundle.currentSha256;
      source.retrievedAt = capture.capturedAt;
      verifySource(source);
      return source;
    }
    const url = `https://clinicaltrials.gov/api/int/studies/${nctId}/history/${version.version}`;
    return makeSource(
      "historical",
      nctId,
      await this.json(url, signal),
      url,
      version.version,
      version.date,
    );
  }
  async search(query: string, signal: AbortSignal): Promise<Candidate[]> {
    const url = new URL("https://clinicaltrials.gov/api/v2/studies");
    url.searchParams.set("query.term", query.slice(0, 1000));
    url.searchParams.set("pageSize", "6");
    const payload = record(await this.json(url.toString(), signal));
    if (!Array.isArray(payload.studies))
      throw new Error("The study search response could not be read.");
    return payload.studies
      .map((study) => {
        const id = identifier(study);
        const title = record(protocol(study).identificationModule).briefTitle;
        return id && /^NCT\d{8}$/.test(id)
          ? {
              nctId: id,
              title: typeof title === "string" ? title : id,
              url: `https://clinicaltrials.gov/study/${id}`,
            }
          : null;
      })
      .filter((v): v is Candidate => v !== null);
  }
}

export function verifySource(source: Source): void {
  const isPage = source.sourceFormat === "registry-page";
  const expected = isPage
    ? `https://clinicaltrials.gov/study/${source.nctId}?tab=history${source.kind === "historical" ? `&a=${source.version! + 1}` : ""}`
    : source.kind === "current"
      ? `https://clinicaltrials.gov/api/v2/studies/${source.nctId}`
      : source.kind === "history-index"
        ? `https://clinicaltrials.gov/api/int/studies/${source.nctId}?history=true`
        : `https://clinicaltrials.gov/api/int/studies/${source.nctId}/history/${source.version}`;
  if (isPage) {
    if (
      source.kind === "current" ||
      source.retrievalMode !== "browser-capture" ||
      !/^[a-f0-9]{64}$/.test(source.boundCurrentSha256 ?? "")
    )
      throw new Error(
        "Browser evidence is missing its origin and freshness binding.",
      );
    const raw = record(source.payload).browserCapture;
    const reconstructed =
      source.kind === "history-index"
        ? indexPayload(raw as any)
        : pagePayload(raw as any);
    if (
      JSON.stringify(reconstructed) !== JSON.stringify(source.payload) ||
      record(raw).capturedAt !== source.retrievedAt ||
      (source.kind === "historical" &&
        !String(record(raw).pageText).startsWith(
          `Viewing V${source.version! + 1} (${source.date})`,
        ))
    )
      throw new Error(
        "Browser evidence does not match its retained source capture.",
      );
  }
  if (
    source.url !== expected ||
    !Number.isFinite(Date.parse(source.retrievedAt)) ||
    source.sha256 !==
      createHash("sha256").update(JSON.stringify(source.payload)).digest("hex")
  )
    throw new Error("Source provenance did not pass verification.");
  if (source.kind === "history-index") parseVersions(source.payload);
  else if (identifier(source.payload) !== source.nctId)
    throw new Error("Source identity did not pass verification.");
  if (
    source.kind === "historical" &&
    (!Number.isInteger(source.version) ||
      source.version! < 0 ||
      (record(source.payload).studyVersion !== undefined &&
        Number(record(source.payload).studyVersion) !== source.version))
  )
    throw new Error("Historical version did not pass verification.");
}
