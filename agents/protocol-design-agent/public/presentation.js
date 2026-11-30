// Presentation only: the original source records and audit fields remain unchanged.
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', le: '≤', ge: '≥', times: '×', plusmn: '±', micro: 'µ', alpha: 'α', beta: 'β' };
export function plainText(value) {
  let text = String(value ?? '');
  for (let pass = 0; pass < 3; pass += 1) {
    text = text.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->/gi, '')
      .replace(/<\/?(?:p|div|br|li|ul|ol|section|h[1-6])\b[^>]*\/?>/gi, '\n')
      .replace(/<\/?[a-z][\w:-]*(?:\s[^<>]*?)?\s*\/?>/gi, '')
      .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
        if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? match;
        const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : '';
      });
  }
  return text.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '').replace(/<\/?[a-z][\w:-]*(?:\s[^<>]*?)?\s*\/?>/gi, '').replace(/[\t\r ]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
export function displayValue(value, kind = '') {
  if (value == null || value === '' || (Array.isArray(value) && !value.length)) return 'Not reported';
  if (Array.isArray(value)) return value.map((item) => displayValue(item, kind)).join('; ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return 'See the original record';
  const text = plainText(value);
  if (kind === 'phase') return text.replace(/EARLY_PHASE1/g, 'Early Phase 1').replace(/PHASE([1-4])/g, 'Phase $1').replace(/^NA$/, 'Not applicable');
  const enums = { RANDOMIZED: 'Randomized', NON_RANDOMIZED: 'Not randomized', ALL: 'All sexes', FEMALE: 'Female', MALE: 'Male', NA: 'Not applicable' };
  return ['allocation', 'sex'].includes(kind) ? enums[text] ?? text : text;
}
const FIELD_LABELS = {
  'protocolSection.conditionsModule.conditions': ['Condition studied', ''],
  'protocolSection.designModule.phases': ['Study phase', 'phase'],
  'protocolSection.designModule.enrollmentInfo.count': ['Reported enrollment', ''],
  'protocolSection.designModule.designInfo.allocation': ['Group assignment', 'allocation'],
  'protocolSection.armsInterventionsModule.interventions[*].name': ['Treatments studied', ''],
  'protocolSection.eligibilityModule.eligibilityCriteria': ['Who could join the study', ''],
  'protocolSection.eligibilityModule.minimumAge': ['Minimum age', ''],
  'protocolSection.eligibilityModule.maximumAge': ['Maximum age', ''],
  'protocolSection.eligibilityModule.sex': ['Eligible sex', 'sex'],
  'protocolSection.eligibilityModule.healthyVolunteers': ['Healthy volunteers allowed', ''],
  abstract: ['Abstract', ''], publicationDate: ['Publication date', ''],
};
export function sourceSections(source) {
  const sections = [];
  for (const field of source.fields ?? []) {
    let mapping = FIELD_LABELS[field.path];
    const outcome = field.path.match(/^protocolSection\.outcomesModule\.primaryOutcomes\[(\d+)\]\.(measure|timeFrame|description)$/);
    if (outcome) mapping = [`Primary outcome ${Number(outcome[1]) + 1} — ${{ measure: 'measure', timeFrame: 'assessment window', description: 'description' }[outcome[2]]}`, ''];
    if (!mapping || field.value == null || field.value === '' || (Array.isArray(field.value) && !field.value.length)) continue;
    sections.push({ label: mapping[0], text: displayValue(field.value, mapping[1]), long: field.path.endsWith('eligibilityCriteria') || field.path === 'abstract' || field.path.endsWith('.description') });
  }
  if (!sections.length && source.type === 'Literature' && source.passage) sections.push({ label: 'Abstract', text: plainText(source.passage), long: true });
  if (source.type === "Literature" && !sections.some((section) => section.label === "Abstract")) sections.push({ label: "Abstract", text: "An abstract was not available in this record. Read the original article before assessing its findings.", long: false });
  return sections;
}
export function readableDate(value) {
  if (!value) return 'Date unavailable';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', ...(/^\d{4}-\d{2}-\d{2}$/.test(value) ? {} : { timeStyle: 'short' }) }).format(date);
}
export function sourceName(tool) { return tool === 'clinical-trials-search' ? 'ClinicalTrials.gov' : tool === 'pubmed-endpoint-search' ? 'PubMed' : 'Evidence source'; }
export function businessText(value) {
  let text = plainText(value);
  if (/protocolSection\.|\b\w+Module\.|\[Title\/Abstract\]|OPENAI_API_KEY|\bHTTP\s*\d|\bJSON\b|\bSDK\b|https?:\/\//i.test(text)) return 'Further source review is needed. The original study record is available through its source link.';
  return text.replace(/clinical-trials-search/g, 'trial search').replace(/pubmed-endpoint-search/g, 'literature search')
    .replace(/structured fields?/gi, 'reported study details').replace(/source provenance/gi, 'source information')
    .replace(/retrieved comparators?/gi, 'studies found').replace(/retained candidates?/gi, 'studies reviewed')
    .replace(/included-set/gi, 'comparison studies’').replace(/\bregistry candidate\(s\)/gi, 'study record(s)');
}
export function reviewError(value) {
  const message = String(value ?? '');
  if (/api.?key|401|403|credential|unauthor/i.test(message)) return 'The review service is unavailable. Please contact your administrator.';
  if (/timeout|timed out|abort/i.test(message)) return 'The review took longer than expected. Please try again; any available evidence remains in the review.';
  if (/fetch|network|HTTP|connect/i.test(message)) return 'A research source could not be reached. Please try again.';
  if (/supporting input quote|extract/i.test(message)) return 'Some study details could not be read reliably. Please check the description and try again.';
  return 'The review could not finish. Please check the study details and try again.';
}
export function traceSummary(event) {
  const source = sourceName(event.tool);
  const count = event.tool === 'pubmed-endpoint-search' ? event.data?.literatureCount : event.data?.trialCount;
  const labels = {
    'model-decision': ['Reviewing questions', 'Considering the evidence needed for the remaining review questions.'],
    'run-started': ['Starting review', 'Reviewing the confirmed study details and questions.'],
    'tool-started': ['Searching evidence', `Searching ${source} for relevant evidence.`],
    'tool-completed': ['Search completed', Number.isFinite(count) ? `${source} returned ${count} record(s) for review.` : `${source} search completed.`],
    'tool-failed': ['Source unavailable', `${source} could not be searched. This limitation will be included in the review.`],
    replanned: ['Updating the review', 'Checking whether additional research is needed to address the remaining questions.'],
    'applicability-screened': ['Comparing studies', 'Compared the studies with the proposed population, treatment and outcome details.'],
    'verification-completed': ['Checking support', 'Checked the source information supporting the review and retained any remaining gaps.'],
    'run-completed': ['Research completed', 'Preparing the summary, source links and remaining questions.'],
    'run-failed': ['Review interrupted', 'The research could not finish. Available evidence and remaining gaps have been retained.'],
    'budget-exhausted': ['Research limit reached', 'The review stopped at its research limit. Remaining questions are identified in the results.'],
    'evidence-conflict': ['Different reports found', 'Two versions of a study record differ and need reviewer assessment.'],
  };
  if (labels[event.type]) return { label: labels[event.type][0], message: labels[event.type][1] };
  const message = businessText(event.message);
  return { label: 'Reviewing evidence', message: /\b(?:API|tool|gpt-|model|field|normalized|schema)\b/i.test(message) ? 'Considering the available evidence and whether further research is needed.' : message };
}
export function dimensionView(dimension) {
  const labels = { condition: 'Condition', phase: 'Study phase', population: 'Patient population', 'treatment-setting': 'Disease setting and prior therapy', intervention: 'Treatments', endpoint: 'Primary outcome', 'follow-up': 'Assessment timing' };
  const notes = {
    condition: ['The study reports the same condition name; disease subtype and setting still need consideration.', 'Confirm whether the reported condition and subtype match the proposal.'],
    phase: ['The study phase matches the proposal.', 'The study phase differs, overlaps only partly, or was not reported.'],
    population: ['The supplied patient criteria agree as written; other eligibility differences still need consideration.', 'Review who could join this study and how that compares with the proposed population.'],
    'treatment-setting': ['The reported treatment setting agrees with the proposal.', 'Confirm the disease setting and prior-treatment requirements before applying this study.'],
    intervention: ['A treatment name matches; dose, schedule and combinations may still differ.', 'Confirm the treatment, dose, schedule and combinations before drawing a comparison.'],
    endpoint: ['The outcome description and assessment timing agree as written; clinical comparability still needs review.', 'Confirm the outcome definition, measurement method and timing before using this study as precedent.'],
    'follow-up': ['The reported outcome assessment window agrees with the proposal.', 'Confirm when the outcome was measured; this is not necessarily overall participant follow-up.'],
  };
  return { label: labels[dimension.dimension] ?? 'Study detail', status: dimension.status === 'match' ? 'Reported agreement' : dimension.status === 'mismatch' ? 'Difference to review' : dimension.status === 'not-specified' ? 'Not specified' : 'Needs assessment', note: dimension.status === 'not-specified' ? 'This detail was not supplied for the proposed study.' : (notes[dimension.dimension] ?? ['', 'Further reviewer assessment is needed.'])[dimension.status === 'match' ? 0 : 1] };
}
export function decisionLabel(value) { return { include: 'Used for comparison', exclude: 'Not used for comparison', uncertain: 'Needs assessment' }[value] ?? 'Needs assessment'; }
export function searchFocus(event, concept) {
  const terms = event.tool === 'pubmed-endpoint-search' ? [concept.condition, concept.primaryEndpoint] : [concept.condition, concept.phase, ...(event.data?.mode === 'focused' ? [concept.intervention || concept.mechanism] : [])];
  return terms.filter(Boolean).map(plainText).join(' · ');
}
