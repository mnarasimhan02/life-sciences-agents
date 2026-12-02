import type { IncomingMessage, ServerResponse } from "node:http";
import { createHandler } from "../src/http-app.ts";
const handle = createHandler({ hosted: true });
export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
) {
  request.url = "/api/investigate";
  await handle(request, response);
}
