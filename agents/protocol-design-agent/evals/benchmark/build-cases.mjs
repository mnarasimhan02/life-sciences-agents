import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('./', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('sources.json', root), 'utf8'));
const specs = [
 ['same-record-calibration','Same-record text/field calibration','baseline'],
 ['phase-mismatch','Explicit phase mismatch','phase'],
 ['endpoint-label-difference','Unresolved endpoint label difference','endpoint-name'],
 ['assessment-window-difference','Same endpoint name, altered assessment window','window'],
 ['missing-assessment-method','Missing endpoint assessment description','method'],
 ['missing-population','Missing proposed population definition','population'],
 ['unverified-treatment-setting','Narrative setting requires review','setting'],
 ['condition-label-difference','Condition label relationship unresolved','condition'],
 ['conflicting-record-versions','Injected contradictory registry versions','conflict'],
 ['registry-unavailable','Injected registry source failure','outage'],
];
const cases=[];
for (const [i,[id,title,kind]] of specs.entries()) {
 const source=manifest.sources[i];
 const record=JSON.parse(await readFile(new URL(source.path, root),'utf8'));
 const p=record.protocolSection;
 const outcome=p.outcomesModule?.primaryOutcomes?.find(o=>o.measure&&o.timeFrame&&o.description) ?? p.outcomesModule?.primaryOutcomes?.[0];
 const oi=p.outcomesModule?.primaryOutcomes?.indexOf(outcome) ?? -1;
 const fields=[['condition','conditionsModule.conditions[0]',p.conditionsModule?.conditions?.[0]],['phase','designModule.phases',p.designModule?.phases],['intervention','armsInterventionsModule.interventions[0].name',p.armsInterventionsModule?.interventions?.[0]?.name],['population','eligibilityModule.eligibilityCriteria',p.eligibilityModule?.eligibilityCriteria],['primaryEndpoint',`outcomesModule.primaryOutcomes[${oi}].measure`,outcome?.measure],['endpointTimeFrame',`outcomesModule.primaryOutcomes[${oi}].timeFrame`,outcome?.timeFrame],['endpointAssessmentMethod',`outcomesModule.primaryOutcomes[${oi}].description`,outcome?.description],['enrollmentTarget','designModule.enrollmentInfo.count',p.designModule?.enrollmentInfo?.count]];
 const input=Object.fromEntries(fields.filter(([, ,value])=>value!=null).map(([key,,value])=>[key,key==='phase'?value.join('/').replaceAll('PHASE','Phase '):value]));
 const modifications=[];
 function change(field,value,reason){ const original=input[field]??null; if(value===null) delete input[field];else input[field]=value; modifications.push({target:'input',field,original,replacement:value,reason}); }
 if(kind==='phase')change('phase',input.phase.includes('4')?'Phase 1':'Phase 4','Controlled phase-set discrepancy, not a reported flaw in the real trial.');
 if(kind==='endpoint-name')change('primaryEndpoint',`${input.primaryEndpoint} (alternative definition proposed)`,'Controlled endpoint-name difference; no clinical synonym label is supplied.');
 if(kind==='window')change('endpointTimeFrame',`${input.endpointTimeFrame}; alternate window proposed`,'Controlled assessment-window difference, not a historical protocol change.');
 if(kind==='method')change('endpointAssessmentMethod',null,'Constructed missing input.');
 if(kind==='population')change('population',null,'Constructed missing input.');
 if(kind==='setting')change('treatmentSetting','Previously treated disease','Constructed review question; not asserted as a fact about the source trial.');
 if(kind==='condition')change('condition',`${input.condition}; subtype unspecified`,'Controlled non-identical condition label; clinical relatedness remains unadjudicated.');
 if(kind==='conflict')modifications.push({target:'injected-registry-version',field:'protocolSection.designModule.enrollmentInfo.count',original:p.designModule?.enrollmentInfo?.count??null,replacement:(p.designModule?.enrollmentInfo?.count??0)+1,reason:'Synthetic conflict injection, not evidence of a real registry history change.'});
 if(kind==='outage')modifications.push({target:'tool-result',field:'ok',original:true,replacement:false,reason:'Synthetic source outage; no claim of actual registry unavailability.'});
 cases.push({id,title,caseType:'public-record-derived-engineering-case',scenario:kind,sourceIds:[source.identifier],input,inputProvenance:fields.filter(([, ,value])=>value!=null).map(([field,path,value])=>({field,sourceId:source.identifier,fieldPath:`protocolSection.${path}`,sourceValue:value,transformation:field==='phase'?'Registry phase labels reformatted for concept input.':'Copied from the frozen registry record before controlled modifications.'})),controlledModifications:modifications,reviewQuestions:['Which candidates can support the supplied design choices, and why?','Which findings are observations, inferences or unknowns?','Which additional evidence or input would resolve uncertainty?'],knownIssues:null,acceptableSupportingPassages:null,prohibitedClaims:['Expert-adjudicated clinical suitability','Regulatory acceptance from registry frequency','A historical trial flaw inferred from a controlled perturbation'],adjudication:{status:'pending',primaryReviewer:null,reviewerRole:null,secondReviewer:null,date:null,disagreements:null}});
}
await writeFile(new URL('cases.json',root),JSON.stringify({schemaVersion:1,datasetVersion:'0.1.0',split:'development',clinicalGold:false,description:'Ten public-record-derived review inputs with explicit engineering perturbations. No retrospective expert labels or model-performance claims.',cases},null,2)+'\n');
console.log(JSON.stringify({cases:cases.length,expertAdjudicated:0}));
