import type { IncomingMessage, ServerResponse } from "node:http";
import { handleRequest } from "../src/http-app.ts";

export default async function handler(request: IncomingMessage, response: ServerResponse): Promise<void> {
  request.url = "/api/health";
  await handleRequest(request, response);
}
