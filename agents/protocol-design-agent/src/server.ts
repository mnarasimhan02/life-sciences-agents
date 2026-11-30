import { createServer } from "node:http";
import { handleRequest } from "./http-app.ts";

const port = Number(process.env.PORT ?? 3000);
createServer(handleRequest).listen(port, "0.0.0.0", () => {
  console.log(`Protocol Design Agent app listening on http://0.0.0.0:${port}`);
});
