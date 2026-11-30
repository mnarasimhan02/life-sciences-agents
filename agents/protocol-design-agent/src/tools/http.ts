import { setTimeout as delay } from "node:timers/promises";

async function request(url: string, accept: string, signal: AbortSignal): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    signal.throwIfAborted();
    const response = await fetch(url, {
      headers: { accept, "user-agent": "LifeSciencesAgents-ProtocolDesign/0.1 (public research tool)" }, signal,
    });
    if (response.ok) return response;
    const retryable = [429, 502, 503, 504].includes(response.status);
    if (!retryable || attempt >= 2) throw new Error(`HTTP ${response.status} from ${new URL(url).hostname}`);
    const header = response.headers.get("retry-after");
    const seconds = header == null ? NaN : Number(header);
    const retryMs = Number.isFinite(seconds) ? Math.max(0, seconds * 1000)
      : header && Number.isFinite(Date.parse(header)) ? Math.max(0, Date.parse(header) - Date.now())
      : 1000 * (attempt + 1);
    await response.body?.cancel();
    await delay(retryMs, undefined, { signal });
  }
}

export async function getJson(url: string, signal: AbortSignal): Promise<unknown> {
  return (await request(url, "application/json", signal)).json();
}

export async function getText(url: string, signal: AbortSignal): Promise<string> {
  return (await request(url, "application/xml, text/xml, text/plain", signal)).text();
}

export function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function string(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function number(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}
