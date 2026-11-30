import { plainText, displayValue, sourceSections, readableDate, sourceName, businessText, reviewError, traceSummary, dimensionView, decisionLabel, searchFocus } from "./presentation.js";
const $ = (id) => document.getElementById(id);
const esc = (value) => plainText(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
const EXAMPLE = "Planning a randomized phase 2 trial of a PD-1 inhibitor versus docetaxel in adults with previously treated advanced non-small cell lung cancer. The primary endpoint is progression-free survival. We plan to enroll 180 participants and follow them for 52 weeks.";

const FIELDS = [
  { key: "condition", label: "Condition", question: "Which condition is this study in?", options: [] },
  { key: "phase", label: "Phase", question: "Which trial phase is it?", options: ["Phase 1", "Phase 2", "Phase 3"] },
  { key: "intervention", label: "Intervention", question: "What is being tested?", options: [] },
  { key: "primaryEndpoint", label: "Endpoint", question: "What is the proposed primary endpoint?", options: [] },
  { key: "population", label: "Population", optional: true },
  { key: "treatmentSetting", label: "Treatment setting", optional: true },
  { key: "endpointTimeFrame", label: "Endpoint window", optional: true },
  { key: "endpointAssessmentMethod", label: "Endpoint assessment", optional: true },
  { key: "comparator", label: "Comparator", question: "What comparator or control design is planned?", options: [] },
  { key: "enrollmentTarget", label: "Enrollment", question: "How many participants do you plan to enroll?", options: [] },
  { key: "durationWeeks", label: "Duration", question: "How long does the study run, in weeks?", options: [] },
];
const STAGES = ["Read description", "Confirm questions", "Search sources", "Verify claims", "Review ready"];
const ICON = { you: "↑", read: "◎", ask: "?", think: "⟳", tool: "▶", obs: "●", rep: "↺", done: "✓" };

let fields = {};
let originalText = "";
let runId = 0;
let timer;
let startedAt = 0;
let lastPayload = null;
let thinkingPanel = null;
let activityCount = 0;
let confirmedQuestions = [];

function setStage(active) {
  $("stage-list").innerHTML = STAGES.map((label, index) => {
    const className = index < active ? "done" : index === active ? "active" : "";
    return `<div class="stage-item ${className}"><span class="si">${index < active ? "✓" : index === active ? "" : index + 1}</span>${label}</div>`;
  }).join("");
}

function renderFields(askingKey = null) {
  $("field-list").innerHTML = FIELDS.map((definition) => {
    const field = fields[definition.key];
    let value = "Not specified";
    let className = "missing";
    if (askingKey === definition.key) { value = "Asking…"; className = "asking"; }
    else if (field?.value) {
      value = definition.key === "durationWeeks" ? `${field.value} wks` : field.value;
      className = "";
    }
    return `<div class="field-row"><span class="fl">${definition.label}</span><span class="fv ${className}" title="${esc(field?.sourceQuote ?? "")}">${esc(value)}</span></div>`;
  }).join("");
}

function ensureThinkingPanel() {
  if (thinkingPanel) return thinkingPanel;
  thinkingPanel = document.createElement("details");
  thinkingPanel.className = "thinking-group is-running";
  thinkingPanel.innerHTML = `<summary class="thinking-summary"><span class="thinking-indicator" aria-hidden="true"></span><span class="thinking-heading"><span class="thinking-title">Thinking…</span><span class="thinking-status" role="status" aria-live="polite">Reading the study design</span></span><span class="thinking-meta"><span class="thinking-duration">0.0s</span><span class="thinking-count">0 updates</span></span><span class="thinking-chevron" aria-hidden="true">⌄</span></summary><div class="thinking-content"><p class="thinking-note">Research progress, study comparisons and evidence checks.</p><ol class="thinking-steps"></ol></div>`;
  $("log").appendChild(thinkingPanel);
  return thinkingPanel;
}

function setThinkingStatus(message) {
  if (thinkingPanel) thinkingPanel.querySelector(".thinking-status").textContent = plainText(message);
}

function syncActivity() {
  $("activity-log").innerHTML = $("log").innerHTML;
  $("activity-log").querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"));
}

function finishThinking(complete, message) {
  if (!thinkingPanel) return;
  thinkingPanel.classList.remove("is-running");
  thinkingPanel.classList.add(complete ? "is-complete" : "is-stopped");
  thinkingPanel.querySelector(".thinking-title").textContent = complete ? "Review complete" : "Review stopped";
  thinkingPanel.querySelector(".thinking-duration").textContent = `${((performance.now() - startedAt) / 1000).toFixed(1)}s`;
  setThinkingStatus(complete ? "Evidence, findings and remaining gaps are ready to inspect." : message || "Open the activity to inspect the interruption.");
  thinkingPanel.open = !complete;
  syncActivity();
}

function addTimeline(kind, html) {
  $("trace-empty").style.display = "none";
  const item = document.createElement(kind === "you" ? "div" : "li");
  if (kind === "you") {
    item.className = "tl n-you anim";
    item.innerHTML = `<div class="tl-node">${ICON.you}</div><div class="tl-label">You</div><div class="tl-body">${html}</div>`;
    $("log").appendChild(item);
  } else {
    const panel = ensureThinkingPanel();
    item.className = `activity-step n-${kind}`;
    item.innerHTML = `<span class="activity-step-icon" aria-hidden="true">${ICON[kind]}</span><div class="tl-body">${html}</div>`;
    panel.querySelector(".thinking-steps").appendChild(item);
    activityCount += 1;
    panel.querySelector(".thinking-count").textContent = `${activityCount} ${activityCount === 1 ? "update" : "updates"}`;
    if (kind === "ask") {
      panel.open = true;
      setThinkingStatus("Waiting for a study detail");
      item.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }
  return item.querySelector(".tl-body");
}

function startClock() {
  clearInterval(timer);
  startedAt = performance.now();
  timer = setInterval(() => {
    const elapsed = `${((performance.now() - startedAt) / 1000).toFixed(1)}s`;
    $("c-el").textContent = elapsed;
    if (thinkingPanel) thinkingPanel.querySelector(".thinking-duration").textContent = elapsed;
  }, 100);
}
function stopClock() { clearInterval(timer); }

const REVIEW_AGENDA = [
  { topic: "endpoint", text: "What public precedent exists for the proposed endpoint and its assessment?" },
  { topic: "population", text: "How applicable are the retrieved study populations to this proposal?" },
  { topic: "comparator", text: "What evidence is available to review the proposed control or comparator?" },
  { topic: "enrollment", text: "Can the proposed enrollment be compared with applicable studies?" },
  { topic: "duration", text: "What do the retrieved outcome assessment windows tell us about timing?" },
];

function confirmReviewScope() {
  const panel = ensureThinkingPanel();
  panel.classList.remove("is-running");
  panel.classList.add("is-paused");
  $("workspace").classList.add("awaiting-scope");
  panel.querySelector(".thinking-title").textContent = "Confirm the review";
  const body = addTimeline("ask", `<form class="review-intake"><h2>What should this review answer?</h2><p>Confirm the study details and select your questions before the evidence search starts.</p><fieldset><legend>Study details</legend><div class="intake-grid">${FIELDS.map((definition) => {
    const numeric = ["enrollmentTarget", "durationWeeks"].includes(definition.key);
    const required = ["condition", "phase"].includes(definition.key);
    const value = fields[definition.key]?.value ?? "";
    return `<label>${esc(definition.label)}${required ? ' <span class="required-note">required</span>' : ''}<input name="${esc(definition.key)}" data-study-field="${esc(definition.key)}" type="${numeric ? "number" : "text"}" ${numeric ? 'min="0.01" step="any"' : ''} ${required ? "required" : ""} value="${esc(value)}" placeholder="${required ? "Required to search" : "Leave blank if not known"}"></label>`;
  }).join("")}</div><p class="intake-note">The endpoint window is the time of its assessment, not necessarily the overall study duration. Missing details stay explicit in the review.</p></fieldset><fieldset><legend>Questions for the agent to investigate</legend><div class="agenda-options">${REVIEW_AGENDA.map((question) => `<label><input type="checkbox" name="review-topic" value="${question.topic}" checked><span>${esc(question.text)}</span></label>`).join("")}</div><label class="custom-question-label">Other questions (optional; one per line)<textarea name="custom-questions" rows="2" placeholder="A specific question for this review"></textarea></label><p class="intake-note">Questions outside the available source tools will be marked as needing a targeted review.</p></fieldset><p class="intake-error" role="alert" hidden></p><button class="btn-primary" type="submit">Search evidence and review</button></form>`);
  setThinkingStatus("Confirm study details and review questions. Evidence searching has not started.");
  return new Promise((resolve) => {
    const form = body.querySelector("form");
    form.onsubmit = (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const selected = [...form.querySelectorAll('[name="review-topic"]:checked')].map((input) => REVIEW_AGENDA.find((question) => question.topic === input.value));
      const custom = form.elements["custom-questions"].value.split(/\r?\n/).map((text) => text.trim()).filter(Boolean);
      const error = form.querySelector(".intake-error");
      if (!selected.length && !custom.length) { error.textContent = "Select or enter at least one review question."; error.hidden = false; return; }
      if (selected.length + custom.length > 10 || custom.some((text) => text.length > 500)) { error.textContent = "Use at most ten questions, each up to 500 characters."; error.hidden = false; return; }
      for (const input of form.querySelectorAll("[data-study-field]")) {
        const key = input.dataset.studyField;
        const value = input.value.trim();
        const previous = fields[key];
        fields[key] = { value: value || null, sourceQuote: previous?.value === value ? previous.sourceQuote : null };
      }
      confirmedQuestions = [...selected.map((question) => ({ id: question.topic, ...question })), ...custom.map((text, index) => ({ id: `custom-${index + 1}`, topic: "other", text }))];
      body.innerHTML = `<div class="scope-confirmed"><b>Review scope confirmed</b><ul>${confirmedQuestions.map((question) => `<li>${esc(question.text)}</li>`).join("")}</ul><p>Unspecified study details will remain explicit limitations.</p></div>`;
      panel.classList.remove("is-paused");
      $("workspace").classList.remove("awaiting-scope");
      panel.classList.add("is-running");
      panel.querySelector(".thinking-title").textContent = "Thinking…";
      panel.open = false;
      renderFields();
      resolve();
    };
    form.querySelector("input").focus({ preventScroll: true });
  });
}

function conceptFromFields() {
  const get = (key, fallback = "") => fields[key]?.value || fallback;
  const concept = { condition: get("condition"), phase: get("phase"), reviewQuestions: confirmedQuestions };
  for (const key of ["intervention", "primaryEndpoint", "comparator", "population", "treatmentSetting", "endpointTimeFrame", "endpointAssessmentMethod"]) if (get(key)) concept[key] = get(key);
  for (const key of ["enrollmentTarget", "durationWeeks"]) { const value = Number(get(key)); if (value > 0) concept[key] = value; }
  return concept;
}

function traceEvent(event) {
  const mapping = {
    "applicability-screened": ["obs", "Applicability screening"], "verification-completed": ["obs", "Field verification"],
    "run-started": ["think", "Starting"], "model-decision": ["think", "Decision"],
    "tool-started": ["tool", "Tool call"], "tool-completed": ["obs", "Observation"],
    "tool-failed": ["rep", "Tool unavailable"], replanned: ["rep", "Replanning"],
    "budget-exhausted": ["rep", "Budget reached"], "run-completed": ["done", "Complete"], "run-failed": ["rep", "Stopped"],
  };
  const [kind] = mapping[event.type] ?? ["think"];
  const update = traceSummary(event);
  addTimeline(kind, `<span class="activity-step-label">${esc(update.label)}</span>${esc(update.message)}`);
  setThinkingStatus(update.message);
  if (event.type === "tool-completed") {
    const count = event.data?.trialCount || event.data?.literatureCount || 0;
    $("c-src").textContent = String(Number($("c-src").textContent) + 1);
    $("c-scr").textContent = String(Number($("c-scr").textContent) + count);
  }
}

async function runResearch(concept) {
  const response = await fetch("/api/review/stream", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ concept }) });
  if (!response.ok || !response.body) throw new Error("Could not start the research agent.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = null;
  while (true) {
    const chunk = await reader.read();
    buffer += decoder.decode(chunk.value ?? new Uint8Array(), { stream: !chunk.done });
    const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line);
      if (event.type === "trace" && event.trace) traceEvent(event.trace);
      if (event.type === "result") result = event.result;
      if (event.type === "error" && event.result) result = event.result;
      else if (event.type === "error") throw new Error(event.message || "Agent run failed.");
    }
    if (chunk.done) break;
  }
  if (!result) throw new Error("The agent stopped without returning a review.");
  return result;
}

function citationButtons(ids = []) {
  return ids.map((id) => `<button class="cite-btn" type="button" data-cite="${esc(id)}">${esc(id)}</button>`).join("");
}
function median(values) { const sorted = values.filter(Number.isFinite).sort((a, b) => a - b); if (!sorted.length) return null; const mid = Math.floor(sorted.length / 2); return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2; }
function standardRows() {
  return ["ICH E8(R1)", "ICH E9(R1)", "ICH E10", "SPIRIT"].map((standard) => [standard, "Not assessed", "A source-based standards assessment was not performed in this review."]);
}

function supportingSources(ids = []) {
  return ids.length ? `<details class="answer-sources"><summary>Supporting records (${ids.length})</summary>${citationButtons(ids)}</details>` : "";
}

function pdfText(value) {
  return plainText(value)
    .replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/±/g, "+/-").replace(/×/g, " x ").replace(/[µμ]/g, "micro").replace(/α/g, "alpha").replace(/β/g, "beta")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...")
    .normalize("NFKD").replace(/[^\x20-\x7E]/g, "?");
}
function wrapPdfText(value, width) {
  const words = pdfText(plainText(value)).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length <= width) line = candidate;
    else { if (line) lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}
function pdfEscape(value) { return pdfText(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)"); }
function createReviewPdf(review) {
  const referencedIds = new Set([
    ...(review.bottomLine.sourceIds ?? []),
    ...review.designChecks.flatMap((check) => check.sourceIds ?? []),
    ...review.clinicianSummary.questionAnswers.flatMap((item) => item.sourceIds),
  ]);
  const sources = review.evidenceLibrary.filter((source) => referencedIds.has(source.id));
  const blocks = [
    { text: "Protocol Design Review", size: 20, bold: true, after: 12 },
    { text: [review.concept.condition, review.concept.phase, review.concept.primaryEndpoint].filter(Boolean).join(" | "), size: 10, after: 14 },
    { text: "SUMMARY", size: 11, bold: true, after: 6 },
    { text: review.clinicianSummary.headline, size: 12, bold: true, after: 6 },
    { text: review.clinicianSummary.overview, size: 11, after: 10 },
    { text: "PRIORITIES", size: 11, bold: true, after: 6 },
    ...review.clinicianSummary.priorities.map((text) => ({ text, size: 10, after: 6 })),
    { text: "ANSWERS TO REVIEW QUESTIONS", size: 11, bold: true, after: 6 },
    ...review.clinicianSummary.questionAnswers.flatMap((item) => [{ text: item.question.text, size: 10, bold: true, after: 3 }, { text: `${item.answer} Next: ${item.nextStep} ${item.sourceIds.map((id) => `[${id}]`).join(" ")}`, size: 10, after: 8 }]),
    { text: "DESIGN FINDINGS", size: 11, bold: true, after: 6 },
    ...review.designChecks.flatMap((check) => [
      { text: `${check.choice} - ${check.verdict}`, size: 10, bold: true, after: 3 },
      { text: `${businessText(check.text)} ${(check.sourceIds ?? []).map((id) => `[${id}]`).join(" ")}`, size: 10, indent: 10, after: 8 },
    ]),
    { text: "EVIDENCE GAPS", size: 11, bold: true, after: 6 },
    ...(review.evidenceGaps.length ? review.evidenceGaps : ["No material gap was recorded in this bounded run."]).map((gap) => ({ text: `- ${businessText(gap)}`, size: 10, after: 5 })),
    { text: "CITED SOURCES", size: 11, bold: true, after: 6 },
    ...sources.flatMap((source) => [
      { text: `[${source.id}] ${source.title}`, size: 10, bold: true, after: 3 },
      { text: `Retrieved ${readableDate(source.retrievedAt)}. Read the original source for the full study details.`, size: 9, indent: 10, after: 3 },
      { text: source.url, size: 8, indent: 10, after: 9 },
    ]),
    { text: "Decision support only. This review does not create or approve a protocol and requires qualified clinical, statistical, regulatory and operational review.", size: 8, after: 0 },
  ];
  const pages = [[]];
  let y = 744;
  for (const [blockIndex, block] of blocks.entries()) {
    const size = block.size ?? 10;
    const indent = block.indent ?? 0;
    const maxChars = Math.max(28, Math.floor((504 - indent) / (size * .52)));
    const lines = wrapPdfText(block.text, maxChars);
    const needed = lines.length * (size + 4) + (block.after ?? 0);
    const nextBlock = blocks[blockIndex + 1];
    const nextSize = nextBlock?.size ?? 10;
    const nextWidth = Math.max(28, Math.floor((504 - (nextBlock?.indent ?? 0)) / (nextSize * .52)));
    const keepWithNext = block.bold && nextBlock ? Math.min(600, wrapPdfText(nextBlock.text, nextWidth).length * (nextSize + 4) + (nextBlock.after ?? 0)) : 0;
    if (y - needed - keepWithNext < 52) { pages.push([]); y = 744; }
    for (const line of lines) {
      if (y - (size + 4) < 52) { pages.push([]); y = 744; }
      pages.at(-1).push({ text: line, x: 54 + indent, y, size, bold: block.bold });
      y -= size + 4;
    }
    y -= block.after ?? 0;
  }
  const objects = ["", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"];
  const pageIds = [];
  pages.forEach((page) => {
    const stream = page.map((line) => `BT /${line.bold ? "F2" : "F1"} ${line.size} Tf ${line.x} ${line.y} Td (${pdfEscape(line.text)}) Tj ET`).join("\n");
    const contentId = objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageIds.push(pageId);
  });
  objects[0] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(pdf.length); pdf += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map((offset) => `${String(offset).padStart(10, "0")} 00000 n `).join("\n")}\ntrailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: "application/pdf" });
}
function exportReviewPdf() {
  if (!lastPayload) return;
  const blob = createReviewPdf(lastPayload.review);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `protocol-design-review-${lastPayload.review.runId}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderReview(payload) {
  lastPayload = payload;
  const review = payload.review;
  const trials = review.candidateTrials ?? review.comparableTrials ?? [];
  const enrollments = (review.comparableTrials ?? []).map((trial) => trial.enrollment).filter(Number.isFinite);
  const enrollmentMedian = median(enrollments);
  $("c-kep").textContent = String(review.comparableTrials.length);
  $("c-scr").textContent = String(trials.length);
  $("run-title").textContent = [review.concept.condition, review.concept.phase, review.concept.primaryEndpoint].filter(Boolean).join(" · ");

  const brief = review.clinicianSummary;
  $("rv-bottom").innerHTML = `<section class="clinical-summary"><h2>${esc(brief.headline)}</h2><p>${esc(brief.overview)}</p><p class="summary-coverage">${esc(brief.evidenceNote)}</p></section>`;
  $("rv-priorities").innerHTML = brief.priorities.map((priority) => `<li>${esc(priority)}</li>`).join("");
  const statusLabels = { "evidence-found": "Reported evidence", "needs-input": "Clarify protocol details", "limited-evidence": "Further review needed", "not-assessed": "Not answered by this search" };
  $("rv-answers").innerHTML = brief.questionAnswers.map((item) => `<article class="question-answer"><div class="answer-label"><span class="verdict ${item.status === "evidence-found" ? "v-ok" : "v-caution"}">${statusLabels[item.status]}</span></div><h3>${esc(item.question.text)}</h3><p>${esc(businessText(item.answer))}</p><p class="answer-next"><b>Next:</b> ${esc(businessText(item.nextStep))}</p>${supportingSources(item.sourceIds)}</article>`).join("");
  $("rv-screening-note").textContent = businessText(brief.screeningNote);
  $("rv-study-details").innerHTML = FIELDS.map((definition) => `<p><b>${esc(definition.label)}:</b> ${esc(review.concept[definition.key] ?? "Not specified")}</p>`).join("");
  $("rv-checks").innerHTML = review.designChecks.map((check) => {
    const label = check.verdict === "supported" ? "Direct precedent" : check.verdict === "caution" ? "Needs review" : "No evidence";
    const className = check.verdict === "supported" ? "v-ok" : check.verdict === "caution" ? "v-caution" : "v-gap";
    return `<tr><td>${esc(check.choice)}</td><td><span class="verdict ${className}">${label}</span></td><td>${esc(businessText(check.text))} ${citationButtons(check.sourceIds)}</td></tr>`;
  }).join("");
  $("rv-actions").innerHTML = (review.designOptions.length ? review.designOptions : ["Review the evidence and remaining gaps with the study team."]).map((action, index) => `<div class="action-card"><div class="ac-label">Action ${index + 1}</div><div class="ac-title">Design decision</div><div class="ac-body">${esc(action)}</div></div>`).join("");
  $("rv-std").innerHTML = standardRows(review).map(([standard, status, text]) => `<tr><td>${standard}</td><td><span class="verdict ${status === "Missing" ? "v-gap" : "v-caution"}">${status}</span></td><td style="color:var(--mute);font-size:13px">${esc(text)}</td></tr>`).join("");
  const conflictIds = [...new Set((review.findings ?? []).flatMap((finding) => finding.contradictoryEvidence.map((ref) => ref.sourceId)))];
  $("rv-contra").innerHTML = conflictIds.length ? `Conflicting retrieved versions require review. ${citationButtons(conflictIds)}` : "No conflicting versions were observed in this run; agreement across all evidence was not established.";
  $("rv-limits").innerHTML = (review.evidenceGaps.length ? review.evidenceGaps : ["No material gap was recorded in this bounded run."]).map((gap) => `<li>${esc(businessText(gap))}</li>`).join("");

  const assessments = review.comparatorAssessments ?? [];
  $("bench-stat").textContent = `${trials.length} candidates · ${review.comparableTrials.length} included`;
  $("bench-note").textContent = `Uncertain and excluded candidates do not contribute to endpoint or enrollment precedent. ${enrollments.length ? `Included-set enrollment median: ${enrollmentMedian}.` : "No included-set enrollment comparison is available."}`;
  $("bench-body").innerHTML = trials.map((trial) => {
    const assessment = assessments.find((assessment) => assessment.nctId === trial.nctId);
    return `<tr><td><a href="${esc(trial.url)}" target="_blank" rel="noopener">${esc(trial.nctId)}</a></td><td><span class="verdict ${assessment?.decision === "include" ? "v-ok" : assessment?.decision === "exclude" ? "v-gap" : "v-caution"}">${esc(decisionLabel(assessment?.decision))}</span></td><td>${esc(displayValue(trial.phase, "phase"))}</td><td>${esc(trial.enrollment ?? "—")}</td><td>${esc(trial.primaryOutcomes?.[0]?.measure ?? "—")}</td></tr><tr><td colspan="5"><details><summary>Applicability reasons and evidence</summary>${(assessment?.dimensions ?? []).map((dimension) => { const view = dimensionView(dimension); return `<p><b>${esc(view.label)} · ${esc(view.status)}</b><br>${esc(view.note)} ${citationButtons([...new Set(dimension.evidence.map((ref) => ref.sourceId))])}</p>`; }).join("")}<p>Review patient, treatment and measurement differences before applying this study to the proposal.</p></details></td></tr>`;
  }).join("") || "<tr><td colspan='5'>No registry candidates were retrieved.</td></tr>";

  const coverage = review.sourceCoverage.map((source) => `${sourceName(source.source)}: ${{ completed: "searched", failed: "unavailable", "not-run": "not searched" }[source.status]}${source.status === "completed" ? ` (${source.records} records)` : ""}`).join(" · ");
  $("ev-banner").textContent = `Supporting evidence. ${coverage}. Unavailable sources were not assessed.`;
  $("ev-list").innerHTML = review.evidenceLibrary.map((source) => {
    const sections = sourceSections(source);
    const content = sections.map((section) => section.long ? `<details class="evidence-section"><summary>${esc(section.label)}</summary><div class="source-excerpt">${esc(section.text)}</div></details>` : `<dl class="evidence-fact"><dt>${esc(section.label)}</dt><dd>${esc(section.text)}</dd></dl>`).join("");
    return `<article class="ev-card" id="ev-${esc(source.id)}" data-source="${esc(source.id)}"><div class="ev-head"><span class="ev-id">[${esc(source.id)}]</span><span class="tag t-${source.type}">${source.type === "Registry" ? "Trial record" : "Research article"}</span><span class="ev-title">${esc(source.title.startsWith(source.identifier + ": ") ? source.title.slice(source.identifier.length + 2) : source.title)}</span></div><div class="evidence-facts">${content || "<p>Details are available in the original source.</p>"}</div><div class="ev-foot"><a href="${esc(source.url)}" target="_blank" rel="noopener">Read original source</a><span>${esc(source.identifier)}</span><span>Retrieved ${esc(readableDate(source.retrievedAt))}</span><button class="mark-source" type="button" title="Add a follow-up flag; this does not change the study comparison.">Flag for follow-up</button></div></article>`;
  }).join("") || "<p>No supporting study record was available in this review.</p>";
  $("ev-list").querySelectorAll(".mark-source").forEach((button) => { button.onclick = () => { const card = button.closest(".ev-card"); card.classList.toggle("excluded"); button.textContent = card.classList.contains("excluded") ? "Clear flag" : "Flag for follow-up"; }; });

  const completed = review.trace.filter((event) => event.type === "tool-completed");
  $("sf-rows").innerHTML = completed.map((event) => `<div class="sf-row"><span>${esc(sourceName(event.tool))}</span><span>${esc(searchFocus(event, review.concept))}</span><span>${esc(readableDate(event.timestamp))}</span><b>${esc(event.data?.trialCount || event.data?.literatureCount || 0)}</b></div>`).join("") || "<p>No completed search was recorded.</p>";
  $("sf-note").textContent = "This history shows the sources searched, the study topics used and the number of results returned during this review.";

  review.trace.filter((event) => ["applicability-screened", "verification-completed"].includes(event.type)).forEach(traceEvent);
  syncActivity();
  $("workspace").classList.add("review-mode");
  selectPane("p-review");
  $("rp-content").scrollTop = 0;
  $("review-panel").classList.remove("empty"); $("rp-empty").hidden = true; $("rp-main").hidden = false; $("rp-main").style.display = "flex";
  document.querySelectorAll("[data-cite]").forEach((button) => { button.onclick = () => highlightEvidence(button.dataset.cite); });
}

function selectPane(id) {
  document.querySelectorAll(".rp-tab").forEach((tab) => tab.classList.toggle("on", tab.dataset.pane === id));
  document.querySelectorAll(".rp-pane").forEach((pane) => pane.classList.toggle("on", pane.id === id));
}
function highlightEvidence(id) {
  selectPane("p-evidence");
  document.querySelectorAll(".ev-card").forEach((card) => card.classList.remove("hl"));
  setTimeout(() => { const card = $(`ev-${id}`); if (card) { card.classList.add("hl"); card.scrollIntoView({ block: "center", behavior: "smooth" }); } }, 40);
}

async function start(text) {
  const currentRun = ++runId;
  originalText = text;
  fields = {};
  thinkingPanel = null;
  activityCount = 0;
  confirmedQuestions = [];
  $("workspace").classList.remove("awaiting-scope");
  $("landing").hidden = true; $("workspace").hidden = false; $("workspace").classList.remove("review-mode"); $("log").innerHTML = '<div class="trace-empty" id="trace-empty"><div class="te-icon" aria-hidden="true">ACT</div><div>Agent trace will appear here</div></div>';
  $("c-src").textContent = "0"; $("c-scr").textContent = "0"; $("c-kep").textContent = "0"; $("c-el").textContent = "0.0s";
  $("rp-main").hidden = true; $("rp-empty").hidden = false; $("review-panel").classList.add("empty");
  setStage(0); renderFields(); startClock();
  addTimeline("you", `<div class="tl-input-block">${esc(text)}</div>`);
  const reading = addTimeline("read", "Extracting the study choices and their supporting phrases…");
  try {
    const response = await fetch("/api/extract", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Extraction failed.");
    if (currentRun !== runId) return;
    fields = payload.extraction;
    const found = FIELDS.filter((definition) => fields[definition.key]?.value).length;
    reading.textContent = `Found ${found} study details. Confirm the review questions and fill any known gaps before searching.`;
    renderFields(); setStage(1);
    await confirmReviewScope();
    if (currentRun !== runId) return;
    setStage(2); addTimeline("think", "Preparing the searches for your review questions.");
    const result = await runResearch(conceptFromFields());
    if (currentRun !== runId) return;
    const complete = result.review.status === "complete";
    setStage(3); addTimeline(complete ? "done" : "rep", complete ? "The review summary and supporting evidence are ready." : "The investigation stopped; available evidence and gaps remain reviewable.");
    renderReview(result); setStage(complete ? STAGES.length : 3); stopClock();
    finishThinking(complete, complete ? null : reviewError(result.review.stopReason));
  } catch (error) {
    stopClock(); addTimeline("rep", `<span style="color:var(--red)">${esc(reviewError(error.message))}</span>`);
    finishThinking(false, reviewError(error.message));
  }
}

document.querySelectorAll(".rp-tab").forEach((tab) => { tab.onclick = () => selectPane(tab.dataset.pane); });
$("start-btn").onclick = () => { const text = $("txt").value.trim(); if (text) start(text); else $("txt").focus(); };
$("ex-btn").onclick = () => { $("txt").value = EXAMPLE; $("txt").focus(); };
$("help-btn").onclick = () => $("help-dialog").showModal();
$("help-close").onclick = () => $("help-dialog").close();
$("help-dialog").onclick = (event) => { if (event.target === $("help-dialog")) $("help-dialog").close(); };
$("calc-btn").onclick = () => {
  const p0 = Number($("p0").value), p1 = Number($("p1").value), alpha = Number($("alpha").value), power = Number($("power").value);
  if (!(p0 > 0 && p0 < 1 && p1 > 0 && p1 < 1 && p0 !== p1 && alpha > 0 && alpha < 1 && power > .5 && power < 1)) { $("calc-result").textContent = "Enter valid probabilities."; return; }
  const zAlpha = alpha <= .01 ? 2.576 : alpha <= .05 ? 1.96 : 1.645;
  const zPower = power >= .9 ? 1.282 : power >= .8 ? .842 : .674;
  const sampleSize = Math.ceil(((zAlpha * Math.sqrt(p0 * (1 - p0)) + zPower * Math.sqrt(p1 * (1 - p1))) ** 2) / ((p1 - p0) ** 2));
  $("calc-result").textContent = `Exploratory n = ${sampleSize}. One-sample proportion normal approximation; no attrition adjustment. Validate with a statistician.`;
};
$("export-pdf").onclick = exportReviewPdf;

fetch("/api/health").then((response) => response.json()).then((health) => {
  document.querySelector("#topbar .badge").title = health.agentModeAvailable ? "Agent ready" : "Review service unavailable. Please contact your administrator.";
  $("start-btn").disabled = !health.agentModeAvailable;
}).catch(() => { document.querySelector("#topbar .badge").title = "Agent unavailable"; $("start-btn").disabled = true; });
