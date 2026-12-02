import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {verifySource} from "../src/registry.ts";
import type {Report} from "../src/types.ts";
import type {retainedExamples} from "../src/examples.ts";
const base = process.env.REGISTRY_BASE_URL ?? "https://registry-change-review-agent.vercel.app";
const response = await fetch(`${base}/examples.json`,{signal:AbortSignal.timeout(15000)});
assert.equal(response.status,200);
const catalog = await response.json() as Awaited<ReturnType<typeof retainedExamples>>;
assert.ok(catalog.comparisons.length>1,"No multiple comparison choices published");
const results=[];
for(const choice of catalog.comparisons){
  try {
    const response=await fetch(`${base}/api/review/stream`,{method:"POST",headers:{"content-type":"application/json",origin:base},body:JSON.stringify({goal:`Review registry changes for ${choice.nctId}`,fromDate:choice.fromDate,toDate:choice.toDate}),signal:AbortSignal.timeout(60000)});
    assert.equal(response.status,200);
    const events=(await response.text()).trim().split("\n").map(line=>JSON.parse(line));
    const report=events.reverse().find(event=>event.type==="result")?.report as Report|undefined;
    assert.ok(report,"No result in stream");
    assert.equal(report.status,"complete");
    assert.ok(report.comparison);
    report.sources.forEach(verifySource);
    const before=report.sources.find(source=>source.id===report.comparison!.beforeId)!;
    const after=report.sources.find(source=>source.id===report.comparison!.afterId)!;
    assert.equal(before.version!+1,choice.before.displayVersion);
    assert.equal(after.version!+1,choice.after.displayVersion);
    for(const difference of report.comparison.differences) for(const observation of [difference.before,difference.after]) assert.ok(report.sources.some(source=>source.id===observation.sourceId));
    results.push({nctId:choice.nctId,fromDate:choice.fromDate,toDate:choice.toDate,beforeVersion:before.version!+1,afterVersion:after.version!+1,passed:true,runtime:report.runtime,runId:report.runId,differenceCount:report.comparison.differences.length,sourceUrls:report.sources.map(source=>source.recordUrl),limitations:report.gaps});
  } catch(error) { results.push({nctId:choice.nctId,fromDate:choice.fromDate,toDate:choice.toDate,passed:false,error:error instanceof Error?error.message:String(error)}); }
}
const report={suite:"hosted-retained-comparisons-v1",runAt:new Date().toISOString(),baseUrl:base,clinicalValidation:false,note:"Live engineering observations using dated primary-source captures. Counts are not hardcoded expectations or clinical performance metrics.",attempted:results.length,passed:results.filter(result=>result.passed).length,results};
await writeFile(new URL("../evals/hosted-comparisons.json",import.meta.url),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report,null,2));
if(report.passed!==report.attempted)process.exitCode=1;
