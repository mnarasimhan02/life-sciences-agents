import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {verifySource} from "../src/registry.ts";
import type {Report} from "../src/types.ts";
const base=process.env.REGISTRY_BASE_URL ?? "https://registry-change-review-agent.vercel.app";
const ids=process.argv.slice(2).length ? process.argv.slice(2).map(id=>id.toUpperCase()) : ["NCT02569398","NCT04280705","NCT04368728"];
const results=[];
for(const id of ids){
  assert.match(id,/^NCT\d{8}$/);
  try {
    const response=await fetch(`${base}/api/review/stream`,{method:"POST",headers:{"content-type":"application/json",origin:base},body:JSON.stringify({goal:id}),signal:AbortSignal.timeout(60000)});
    assert.equal(response.status,200);
    const events=(await response.text()).trim().split("\n").map(line=>JSON.parse(line));
    const report=events.reverse().find(event=>event.type==="result")?.report as Report|undefined;
    assert.ok(report);assert.equal(report.nctId,id);
    assert.ok(report.sources.some(source=>source.kind==="current"));
    for(const source of report.sources){assert.equal(source.nctId,id);verifySource(source);}
    results.push({requestedId:id,returnedId:report.nctId,title:report.title,identityPassed:true,comparisonStatus:report.status,runId:report.runId,sourceUrls:report.sources.map(source=>source.recordUrl),limitations:report.gaps});
  } catch(error){results.push({requestedId:id,identityPassed:false,error:error instanceof Error?error.message:String(error)});}
}
const report={suite:"live-requested-study-identity-v1",runAt:new Date().toISOString(),baseUrl:base,clinicalValidation:false,note:"Checks identity and current source retrieval, not historical comparison availability. Historical evidence must belong to the requested study.",results};
await writeFile(new URL("../evals/study-identity-live.json",import.meta.url),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report,null,2));
if(results.some(result=>!result.identityPassed))process.exitCode=1;
