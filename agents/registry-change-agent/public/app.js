import {
  plainText as text,
  enteredStudyId,
  assertRequestedStudy,
  displayValue as value,
  readableDate as date,
} from "./presentation.js";
const $ = (id) => document.getElementById(id);
let controller = null,
  latest = null,
  clock = null,
  began = 0,
  exampleStudyId = null;
function node(tag, content, cls) {
  const el = document.createElement(tag);
  if (content !== undefined) el.textContent = text(content);
  if (cls) el.className = cls;
  return el;
}
function link(label, url) {
  const el = node("a", label, "citation");
  if (/^https:\/\/clinicaltrials\.gov\//.test(url)) {
    el.href = url;
    el.target = "_blank";
    el.rel = "noopener noreferrer";
  }
  return el;
}
function finish(label) {
  clearInterval(clock);
  $("progress").classList.remove("running");
  $("progress-icon").textContent = "✓";
  $("progress-title").textContent = label;
  $("start").disabled = false;
  for (const id of ["goal","from-date","to-date"]) $(id).disabled = false;
  $("cancel").hidden = true;
  controller = null;
}
function render(report) {
  latest = report;
  $("result").hidden = false;
  $("result-status").textContent =
    report.status === "complete"
      ? "COMPARISON READY"
      : report.status === "needs-input"
        ? "STUDY SELECTION NEEDED"
        : "REVIEW FINISHED · LIMITED EVIDENCE";
  $("headline").textContent = text(report.headline);
  $("reviewed-study").replaceChildren();
  if (report.nctId) $("reviewed-study").append(link(`Study reviewed: ${report.nctId}`, `https://clinicaltrials.gov/study/${report.nctId}`));
  $("study-title").textContent = text(report.title);
  $("summary").textContent = text(report.summary);
  $("scope-note").textContent = text(report.scopeNote);
  $("current-section").hidden =
    report.status === "complete" || !report.currentFacts?.length;
  $("current-facts").replaceChildren(
    ...(report.currentFacts ?? []).map((f) => {
      const item = node("div", undefined, "source");
      item.append(
        node("strong", f.label),
        node(
          "div",
          f.observation.present ? value(f.observation.value) : "Not reported",
          "value",
        ),
      );
      return item;
    }),
  );
  $("gaps").replaceChildren(...report.gaps.map((g) => node("li", g)));
  $("changes").replaceChildren();
  $("changes-section").hidden = !report.comparison?.differences.length;
  for (const change of report.comparison?.differences ?? []) {
    const card = node("article", undefined, "change");
    card.append(
      node(
        "span",
        change.status === "changed" ? "Reported difference" : "Reporting gap",
        `tag ${change.status === "changed" ? "" : "gap"}`,
      ),
      node("h4", change.label),
    );
    const row = node("div", undefined, "before-after");
    for (const [label, observation] of [
      ["Earlier record", change.before],
      ["Later record", change.after],
    ]) {
      const col = node("div");
      col.append(
        node("strong", label),
        node(
          "div",
          observation.present ? value(observation.value) : "Not reported",
          "value",
        ),
      );
      const source = report.sources.find((s) => s.id === observation.sourceId);
      if (source)
        col.append(
          link(`Registry version ${source.version + 1}`, source.recordUrl),
        );
      row.append(col);
    }
    card.append(
      row,
      node("p", `Reviewer follow-up: ${change.nextStep}`, "next"),
    );
    $("changes").append(card);
  }
  $("sources").replaceChildren();
  for (const source of report.sources) {
    const card = node("div", undefined, "source");
    card.append(
      link(
        source.kind === "current"
          ? "Current study record"
          : source.kind === "history-index"
            ? "Available record history"
            : `Registry version ${source.version + 1}`,
        source.recordUrl,
      ),
      node(
        "p",
        `${source.retrievalMode === "browser-capture" ? "Browser-captured evidence · " : ""}Record date: ${date(source.date)} · Retrieved: ${date(source.retrievedAt)}`,
      ),
    );
    $("sources").append(card);
  }
  if (!report.sources.length)
    $("sources").append(
      node("p", "No source record was retained in this investigation."),
    );
  $("candidates").replaceChildren();
  if (report.status === "needs-input") {
    for (const candidate of report.candidates) {
      const button = node(
        "button",
        `${candidate.nctId} · ${candidate.title}`,
        "candidate",
      );
      button.type = "button";
      button.addEventListener("click", () => {
        $("goal").value = `${report.goal} (study ID: ${candidate.nctId})`;
        $("goal-form").requestSubmit();
      });
      $("candidates").append(button);
    }
  }
}
$("goal-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (controller) return;
  controller = new AbortController();
  const active = controller;
  for (const id of ["goal","from-date","to-date"]) $(id).disabled = true;
  $("start").disabled = true;
  $("cancel").hidden = false;
  $("error").hidden = true;
  $("result").hidden = true;
  $("activity").hidden = false;
  $("steps").replaceChildren();
  $("progress").open = true;
  $("progress").classList.add("running");
  $("progress-title").textContent = "Investigation in progress";
  $("progress-icon").textContent = "";
  began = performance.now();
  clock = setInterval(() => {
    $("elapsed").textContent =
      `${((performance.now() - began) / 1000).toFixed(1)}s`;
  }, 150);
  try {
    const request = { goal: $("goal").value };
    if ($("from-date").value) request.fromDate = $("from-date").value;
    if ($("to-date").value) request.toDate = $("to-date").value;
    const response = await fetch("/api/review/stream", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal: active.signal,
    });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error ?? "The review could not start.");
    }
    const reader = response.body.getReader(),
      decoder = new TextDecoder();
    let buffer = "",
      received = null;
    const consume = (line) => {
      if (!line.trim()) return;
      const event = JSON.parse(line);
      if (event.type === "progress")
        $("steps").append(node("li", event.trace.message));
      if (event.type === "result") {
        received = event.report;
      }
      if (event.type === "error") throw new Error(event.message);
    };
    while (true) {
      const part = await reader.read();
      buffer += decoder.decode(part.value ?? new Uint8Array(), {
        stream: !part.done,
      });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      lines.forEach(consume);
      if (part.done) {
        consume(buffer);
        break;
      }
    }
    if (!received)
      throw new Error(
        "The investigation ended without a review. Please retry.",
      );
    assertRequestedStudy(request.goal, received);
    render(received);
    finish(
      received.status === "complete"
        ? "Review complete"
        : received.status === "needs-input"
          ? "Choose the study to continue"
          : "Investigation finished with limitations",
    );
    $("progress").open = false;
  } catch (error) {
    finish(
      error.name === "AbortError"
        ? "Review stopped"
        : "Review could not finish",
    );
    $("error").textContent =
      error.name === "AbortError"
        ? "Review stopped. Start a new investigation when ready."
        : text(error.message);
    $("error").hidden = false;
  }
});
$("cancel").addEventListener("click", () => controller?.abort());
function download(name, type, content) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$("audit").addEventListener("click", () => {
  if (latest)
    download(
      `registry-review-${latest.runId}.json`,
      "application/json",
      JSON.stringify(latest, null, 2),
    );
});
$("download").addEventListener("click", () => {
  if (!latest) return;
  const r = latest;
  const lines = [`# ${r.headline}`, r.title, r.summary, r.scopeNote];
  for (const d of r.comparison?.differences ?? []) {
    lines.push(
      `## ${d.label}`,
      `Earlier: ${d.before.present ? value(d.before.value) : "Not reported"}`,
      `Later: ${d.after.present ? value(d.after.value) : "Not reported"}`,
      `Follow-up: ${d.nextStep}`,
    );
  }
  lines.push(
    "## Limitations",
    ...r.gaps.map((g) => `- ${g}`),
    "## Sources",
    ...r.sources.map(
      (s) =>
        `- ${s.kind === "historical" ? `Version ${s.version + 1}` : "Registry record"}: ${s.recordUrl} (retrieved ${s.retrievedAt})`,
    ),
  );
  download(
    `registry-review-${r.runId}.md`,
    "text/markdown",
    lines.join("\n\n"),
  );
});
fetch("/api/health")
  .then((r) => r.json())
  .then((h) => {
    $("mode").textContent = h.modelAvailable
      ? "Autonomous investigation available"
      : "Bounded evidence workflow · model not configured";
  })
  .catch(() => {
    $("mode").textContent = "Service unavailable";
  });

$("try-example").addEventListener("click", () => {
  if (controller) return;
  exampleStudyId = "NCT02142738";
  $("goal").value = "Review registry changes for NCT02142738";
  $("from-date").value = "";
  $("to-date").value = "";
  $("goal").focus();
});

$("help-open").addEventListener("click", () => $("help-dialog").showModal());
$("help-close").addEventListener("click", () => $("help-dialog").close());
$("help-example").addEventListener("click", () => {
  $("help-dialog").close();
  $("try-example").click();
});

fetch("/examples.json")
  .then(response => { if (!response.ok) throw new Error("Examples unavailable"); return response.json(); })
  .then(catalog => {
    $("example-selection").textContent = catalog.note;
    for (const choice of catalog.comparisons) {
      const card = node("div",undefined,"comparison-choice");
      const button = node("button",`Version ${choice.before.displayVersion} → ${choice.after.displayVersion}`,"secondary");
      button.type = "button";
      button.addEventListener("click",() => {
        if (controller) return;
        exampleStudyId = choice.nctId;
        $("goal").value = `Review registry changes for ${choice.nctId}`;
        $("from-date").value = choice.fromDate;
        $("to-date").value = choice.toDate;
        $("result").hidden = true;
        $("activity").hidden = true;
        $("error").hidden = true;
        latest = null;
        $("example-selection").textContent = `Loaded ${choice.nctId}: ${date(choice.fromDate)} to ${date(choice.toDate)}. Select Review changes to retrieve and compare the records.`;
        $("start").focus();
      });
      card.append(button,node("p",`${date(choice.fromDate)} → ${date(choice.toDate)}`),link("Earlier source",choice.before.url),document.createTextNode(" · "),link("Later source",choice.after.url));
      $("comparison-examples").append(card);
    }
  })
  .catch(() => { $("example-selection").textContent = "Comparison choices could not be loaded. Retry or enter a study ID and dates above."; });

$("goal").addEventListener("input", () => {
  if (!controller) {
    $("result").hidden = true;
    $("activity").hidden = true;
    latest = null;
  }
  if (exampleStudyId && enteredStudyId($("goal").value) !== exampleStudyId) {
    $("from-date").value = "";
    $("to-date").value = "";
    exampleStudyId = null;
    $("example-selection").textContent = "Example dates cleared. Your entered study will be retrieved independently; choose dates if needed.";
  }
});
