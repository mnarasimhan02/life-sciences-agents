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
  const rows = record(payload).changes;
  if (!Array.isArray(rows))
    throw new Error("The version history response could not be read.");
  const versions: Version[] = rows.map((raw) => {
    const row = record(raw);
    if (!Number.isInteger(row.version) || Number(row.version) < 1)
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
    recordUrl: `https://clinicaltrials.gov/study/${nctId}${kind === "historical" ? `?tab=history&a=${version}` : kind === "history-index" ? "?tab=history" : ""}`,
    retrievedAt: new Date().toISOString(),
    sha256: createHash("sha256").update(JSON.stringify(payload)).digest("hex"),
    payload,
  };
}
export class RegistryClient implements Registry {
  private readonly transport: typeof fetch;
  constructor(transport: typeof fetch = fetch) {
    this.transport = transport;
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
          if (size > 2_000_000)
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
    return makeSource(
      "current",
      nctId,
      payload,
      url,
      null,
      typeof date === "string" ? date : null,
    );
  }
  async history(nctId: string, signal: AbortSignal): Promise<Source> {
    const url = `https://clinicaltrials.gov/api/int/studies/${nctId}/history`;
    const payload = await this.json(url, signal);
    parseVersions(payload);
    return makeSource("history-index", nctId, payload, url);
  }
  async version(
    nctId: string,
    version: Version,
    signal: AbortSignal,
  ): Promise<Source> {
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
  const expected =
    source.kind === "current"
      ? `https://clinicaltrials.gov/api/v2/studies/${source.nctId}`
      : `https://clinicaltrials.gov/api/int/studies/${source.nctId}/history${source.kind === "historical" ? `/${source.version}` : ""}`;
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
      source.version! < 1 ||
      (record(source.payload).studyVersion !== undefined &&
        Number(record(source.payload).studyVersion) !== source.version))
  )
    throw new Error("Historical version did not pass verification.");
}
