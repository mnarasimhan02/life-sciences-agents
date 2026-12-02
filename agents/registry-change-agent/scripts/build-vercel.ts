import { retainedExamples } from "../src/examples.ts";
import { mkdir, copyFile, readFile, writeFile } from "node:fs/promises";
import { validateBundle, type CaptureBundle } from "../src/browser-capture.ts";
const evidence = new URL(
  "../evidence/history/NCT02142738.json",
  import.meta.url,
);
validateBundle(JSON.parse(await readFile(evidence, "utf8")) as CaptureBundle);
const output = new URL("../dist/public/", import.meta.url);
await mkdir(output, { recursive: true });
for (const file of [
  "index.html",
  "app.js",
  "style.css",
  "presentation.js",
  "review-queue.js",
]) {
  await copyFile(
    new URL(`../public/${file}`, import.meta.url),
    new URL(file, output),
  );
}
console.log(
  "Prepared reviewer UI and validated source-linked historical evidence. Capture import tools are excluded.",
);

await writeFile(
  new URL("examples.json", output),
  JSON.stringify(await retainedExamples()),
);
