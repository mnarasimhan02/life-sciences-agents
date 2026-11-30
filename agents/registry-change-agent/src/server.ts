import { createServer } from "node:http";
import { createHandler } from "./http-app.ts";

const port = Number(process.env.PORT ?? 3001);
createServer(createHandler()).listen(port, "127.0.0.1", () => {
  console.log(`Trial Registry Change Review Agent: http://localhost:${port}`);
});
