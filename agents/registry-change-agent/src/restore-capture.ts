import { readFile } from "node:fs/promises";
import {
  saveBundle,
  currentMatchesCapture,
  validateBundle,
  type CaptureBundle,
} from "./browser-capture.ts";
import { RegistryClient } from "./registry.ts";
try {
  const path = process.argv[2];
  if (!path)
    throw new Error(
      "Usage: npm run evidence:restore -- <captured-history.json>",
    );
  const raw = await readFile(path);
  if (raw.length > 2_000_000)
    throw new Error("The capture bundle is too large.");
  const bundle = JSON.parse(raw.toString()) as CaptureBundle;
  validateBundle(bundle);
  const current = await new RegistryClient().current(
    bundle.index.nctId,
    AbortSignal.timeout(15000),
  );
  if (!currentMatchesCapture(bundle, current.payload))
    throw new Error(
      "The current registry record changed since capture. Refresh the source capture before using it.",
    );
  await saveBundle(bundle);
  console.log(
    `Restored ${bundle.pages.length} captured historical records for ${bundle.index.nctId}. Original capture dates and links were retained.`,
  );
} catch (error) {
  console.error(
    error instanceof Error
      ? error.message
      : "The evidence could not be restored.",
  );
  process.exitCode = 1;
}
