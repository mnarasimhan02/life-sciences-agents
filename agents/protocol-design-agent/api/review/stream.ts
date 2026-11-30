import type { IncomingMessage, ServerResponse } from "node:http";
import { handleRequest } from "../../src/http-app.ts";

export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  request.url = "/api/review/stream";
  await handleRequest(request, response);
}
