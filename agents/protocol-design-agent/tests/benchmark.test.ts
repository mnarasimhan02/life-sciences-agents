import assert from "node:assert/strict";
import test from "node:test";
import { cp, mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadBenchmark } from "../evals/benchmark/dataset.ts";
test("ten public-record-derived cases retain exact source values and pending expert labels", async () => {
    const { dataset, manifest } = await loadBenchmark();
    assert.equal(dataset.cases.length, 10);
    assert.equal(manifest.sources.length, 10);
    assert.ok(dataset.cases.every((item) => item.adjudication.status === "pending" && item.knownIssues === null));
    assert.equal(dataset.clinicalGold, false);
    assert.equal(dataset.split, "development");
});
test("snapshot and input tampering are detected before benchmark execution", async () => {
    const directory = await mkdtemp(join(tmpdir(), "protocol-benchmark-"));
    const url = pathToFileURL(directory + "/");
    try {
        await cp(new URL("../evals/benchmark/", import.meta.url), directory, { recursive: true });
        const path = new URL("cases.json", url);
        const original = await readFile(path, "utf8");
        const cases = JSON.parse(original);
        cases.cases[0].input.condition = "Unrecorded transformation";
        await writeFile(path, JSON.stringify(cases));
        await assert.rejects(() => loadBenchmark(url), /Unrecorded input transformation/);
        await writeFile(path, original);
        const manifest = JSON.parse(await readFile(new URL("sources.json", url), "utf8"));
        await writeFile(new URL(manifest.sources[0].path, url), "{}");
        await assert.rejects(() => loadBenchmark(url), /checksum mismatch/);
    }
    finally {
        await rm(directory, { recursive: true, force: true });
    }
});
