import {
  investigateEndpoint,
  type EndpointRequest,
} from "./endpoint-investigation.ts";
import { retainedExamples } from "./examples.ts";
import { RegistryClient } from "./registry.ts";
import { saveBundle, type CaptureBundle } from "./browser-capture.ts";
import type { IncomingMessage, ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { RegistryChangeAgent } from "./agent.ts";

import type { Request } from "./types.ts";
const files: Record<string, [string, string]> = {
  "/": ["index.html", "text/html"],
  "/app.js": ["app.js", "text/javascript"],
  "/style.css": ["style.css", "text/css"],
  "/review-queue.js": ["review-queue.js", "text/javascript"],
  "/presentation.js": ["presentation.js", "text/javascript"],
  "/capture": ["capture.html", "text/html"],
  "/capture.js": ["capture.js", "text/javascript"],
};
const json = (
  res: import("node:http").ServerResponse,
  status: number,
  data: unknown,
) => {
  res.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(data));
};
export function createHandler(
  options: {
    makeAgent?: () => RegistryChangeAgent;
    modelAvailable?: boolean;
    hosted?: boolean;
  } = {},
) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = new URL(req.url ?? "/", "http://localhost").pathname;
    const hosted = options.hosted ?? Boolean(process.env.VERCEL);
    if (
      hosted &&
      [
        "/capture",
        "/capture.html",
        "/capture.js",
        "/api/history/capture",
      ].includes(path)
    ) {
      json(res, 404, { error: "Page not found." });
      return;
    }
    if (req.method === "GET" && path === "/api/health") {
      json(res, 200, {
        status: "ok",
        comparisonMode: "deterministic",
        endpointAgentEnabled:
          process.env.ENDPOINT_INVESTIGATION_MODE === "agent" &&
          Boolean(process.env.OPENAI_API_KEY),
        modelAvailable:
          options.modelAvailable ?? Boolean(process.env.OPENAI_API_KEY),
      });
      return;
    }
    if (req.method === "GET" && path === "/examples.json") {
      json(res, 200, await retainedExamples());
      return;
    }
    if (req.method === "GET" && files[path]) {
      const [name, type] = files[path]!;
      res.writeHead(200, {
        "content-type": `${type}; charset=utf-8`,
        "x-content-type-options": "nosniff",
        "content-security-policy":
          "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(await readFile(new URL(`../public/${name}`, import.meta.url)));
      return;
    }
    if (
      req.method !== "POST" ||
      ![
        "/api/review/stream",
        "/api/history/capture",
        "/api/investigate",
      ].includes(path)
    ) {
      json(res, 404, { error: "Page not found." });
      return;
    }
    const expected =
      process.env.APP_ORIGIN ??
      `${hosted ? "https" : "http"}://${req.headers.host}`;
    if (req.headers.origin && req.headers.origin !== expected) {
      json(res, 403, { error: "Start the review from this application." });
      return;
    }
    let started = false;
    try {
      let bytes = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        const buffer = Buffer.from(chunk);
        bytes += buffer.length;
        if (bytes > (path === "/api/history/capture" ? 2_000_000 : 12_000))
          throw new Error("The review request is too large.");
        chunks.push(buffer);
      }
      const input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (path === "/api/investigate") {
        const controller = new AbortController();
        res.on("close", () => {
          if (!res.writableEnded) controller.abort();
        });
        const result = await investigateEndpoint(input as EndpointRequest, {
          model:
            process.env.ENDPOINT_INVESTIGATION_MODE === "agent" &&
            Boolean(process.env.OPENAI_API_KEY),
          signal: controller.signal,
        });
        json(res, 200, result);
        return;
      }
      if (path === "/api/history/capture") {
        const nctId = input?.index?.nctId;
        if (typeof nctId !== "string" || !/^NCT\d{8}$/.test(nctId))
          throw new Error("Enter a valid NCT ID in the source capture.");
        const current = await new RegistryClient().current(
          nctId,
          AbortSignal.timeout(15000),
        );
        const bundle = {
          schemaVersion: 1,
          index: input.index,
          pages: input.pages,
          currentSha256: current.sha256,
          currentRecord: current.payload as Record<string, unknown>,
        } as CaptureBundle;
        await saveBundle(bundle);
        json(res, 200, {
          saved: true,
          nctId,
          historyEntries: bundle.index.rows.length,
          capturedPages: bundle.pages.length,
        });
        return;
      }
      const request = input as Request;
      // Validate before sending streaming headers.
      const { resolveGoal } = await import("./goal.ts");
      resolveGoal(request);
      const controller = new AbortController();
      res.on("close", () => {
        if (!res.writableEnded) controller.abort();
      });
      res.writeHead(200, {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-store, no-transform",
        "x-content-type-options": "nosniff",
      });
      started = true;
      const agent = options.makeAgent?.() ?? new RegistryChangeAgent();
      await agent.review(
        request,
        (event) => {
          if (!res.destroyed) res.write(JSON.stringify(event) + "\n");
        },
        controller.signal,
      );
      res.end();
    } catch (error) {
      const message =
        error instanceof SyntaxError
          ? "The review request could not be read."
          : error instanceof Error &&
              /Enter|NCT|date|comparison|starting|boundary|Specify|Provide|large|Review one/.test(
                error.message,
              )
            ? error.message
            : "The investigation could not be completed. Please retry.";
      if (started) res.end(JSON.stringify({ type: "error", message }) + "\n");
      else json(res, 400, { error: message });
    }
  };
}
