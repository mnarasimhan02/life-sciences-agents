import {readFile,readdir} from "node:fs/promises";
import {validateBundle,pagePayload,type CaptureBundle} from "./browser-capture.ts";

// Choices describe retained source records, never precomputed clinical findings.
export function comparisonChoices(bundle: CaptureBundle) {
  validateBundle(bundle);
  const pages = bundle.pages.map(page => {
    const displayVersion = pagePayload(page).studyVersion + 1;
    const row = bundle.index.rows.find(row => row.displayVersion === displayVersion)!;
    return {displayVersion,date:row.date,url:page.url,capturedAt:page.capturedAt};
  }).sort((a,b) => a.displayVersion-b.displayVersion);
  const comparisons = [];
  for (let i=0;i<pages.length;i++) for(let j=i+1;j<pages.length;j++) {
    const before=pages[i]!,after=pages[j]!;
    comparisons.push({nctId:bundle.index.nctId,fromDate:before.date,toDate:after.date,before,after});
  }
  return comparisons;
}
export async function retainedExamples() {
  const directory = new URL("../evidence/history/",import.meta.url);
  const comparisons = [];
  for (const name of (await readdir(directory)).filter(name => /^NCT\d{8}\.json$/.test(name)).sort()) {
    const bundle = JSON.parse(await readFile(new URL(name,directory),"utf8")) as CaptureBundle;
    comparisons.push(...comparisonChoices(bundle));
  }
  return {evidenceType:"dated-browser-captures",note:"Choose a pair of retained records. The current study record is checked when you run the review; changed study content can make a comparison unavailable.",comparisons};
}
