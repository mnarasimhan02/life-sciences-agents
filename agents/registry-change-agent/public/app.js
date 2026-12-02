import {
  reviewQueue,
  appendHighlighted,
  highlightedDifference,
  changedPassages,
} from "./review-queue.js";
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
  for (const id of ["goal", "from-date", "to-date"]) $(id).disabled = false;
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
  if (report.nctId)
    $("reviewed-study").append(
      link(
        `Study reviewed: ${report.nctId}`,
        `https://clinicaltrials.gov/study/${report.nctId}`,
      ),
    );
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
  const queue = reviewQueue(report);
  if (report.comparison)
    $("summary").textContent = queue.length
      ? `${queue.map((row) => row.title).join(", ")} have recorded differences. Use the review queue to inspect the evidence before citing this trial as a precedent.`
      : "No differences found in the comparable reported fields. This does not establish clinical equivalence.";
  $("headline").textContent = report.comparison
    ? `${queue.length} review items`
    : text(report.headline);
  for (const row of queue) {
    const card = node("button", undefined, "queue-row");
    card.type = "button";
    const copy = node("span");
    copy.append(
      node("strong", row.title),
      node("span", row.summary, "queue-summary"),
    );
    card.append(copy, node("span", row.action, "queue-action"));
    card.addEventListener("click", () => openEvidence(row, report));
    $("changes").append(card);
  }
  $("archive-alignment").textContent = report.archiveAlignment ?? "";
  $("pair-form").hidden = !(report.versions?.length > 1);
  for (const id of ["before-version", "after-version"]) {
    $(id).replaceChildren();
    for (const v of report.versions ?? []) {
      const option = node(
        "option",
        `Version ${v.version + 1} · ${date(v.date)}`,
      );
      option.value = String(v.version);
      $(id).append(option);
    }
  }
  if (report.versions?.length) {
    $("before-version").value = String(
      report.sources.find((s) => s.id === report.comparison?.beforeId)
        ?.version ?? report.versions[0].version,
    );
    $("after-version").value = String(
      report.sources.find((s) => s.id === report.comparison?.afterId)
        ?.version ?? report.versions.at(-1).version,
    );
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
  for (const id of ["goal", "from-date", "to-date"]) $(id).disabled = true;
  $("start").disabled = true;
  $("cancel").hidden = false;
  $("error").hidden = true;
  $("result").hidden = true;
  $("activity").hidden = false;
  $("steps").replaceChildren();
  $("progress").open = true;
  $("progress").classList.add("running");
  $("progress-title").textContent = "Comparing archived records";
  $("progress-icon").textContent = "";
  began = performance.now();
  clock = setInterval(() => {
    $("elapsed").textContent =
      `${((performance.now() - began) / 1000).toFixed(1)}s`;
  }, 150);
  try {
    const request = {
      goal:
        $("goal").value +
        ($("pair-mode").value === "first-latest" ? " first to latest" : ""),
    };
    if ($("pair-mode").value === "custom") {
      request.beforeVersion = Number($("before-version").value);
      request.afterVersion = Number($("after-version").value);
    }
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
      throw new Error("The comparison ended without a result. Please retry.");
    assertRequestedStudy(request.goal, received);
    render(received);
    finish(
      received.status === "complete"
        ? "Review complete"
        : received.status === "needs-input"
          ? "Choose the study to continue"
          : "Comparison finished with limitations",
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
    $("mode").textContent =
      "Comparisons use reported registry values. Source gaps stay visible.";
  })
  .catch(() => {
    $("mode").textContent = "Service unavailable";
  });

$("try-example").addEventListener("click", () => {
  if (controller) return;
  $("result").hidden = true;
  $("activity").hidden = true;
  latest = null;
  $("custom-pair").hidden = true;
  exampleStudyId = "NCT02142738";
  $("goal").value = "NCT02142738";
  $("from-date").value = "";
  $("to-date").value = "";
  $("pair-mode").value = "latest-two";
  $("goal").focus();
});

$("help-open").addEventListener("click", () => $("help-dialog").showModal());
$("help-close").addEventListener("click", () => $("help-dialog").close());
$("help-example").addEventListener("click", () => {
  $("help-dialog").close();
  $("try-example").click();
});

$("goal").addEventListener("input", () => {
  const priorId = latest?.nctId ?? exampleStudyId;
  if (!controller) {
    $("result").hidden = true;
    $("activity").hidden = true;
    latest = null;
  }
  if (priorId && enteredStudyId($("goal").value) !== priorId) {
    $("from-date").value = "";
    $("to-date").value = "";
    exampleStudyId = null;
    $("pair-mode").value = "latest-two";
    $("pair-form").hidden = true;
    $("custom-pair").hidden = true;
  }
});

$("pair-mode").addEventListener("change", () => {
  $("custom-pair").hidden = $("pair-mode").value !== "custom";
});
$("pair-form").addEventListener("submit", (event) => {
  event.preventDefault();
  $("goal-form").requestSubmit();
});
$("evidence-close").addEventListener("click", () =>
  $("evidence-dialog").close(),
);
function appendTokens(parent, tokens) {
  appendHighlighted(document, parent, tokens);
}

function openEvidence(row, report) {
  $("evidence-title").textContent = row.title;
  const content = $("evidence-content");
  content.replaceChildren();
  for (const change of row.items) {
    content.append(node("h3", change.label));
    const before = change.before.passage ?? value(change.before.value),
      after = change.after.passage ?? value(change.after.value);
    const diff = highlightedDifference(before, after);
    const pair = node("div", undefined, "before-after");
    for (const [label, observation, tokens] of [
      ["Earlier record", change.before, diff.before],
      ["Later record", change.after, diff.after],
    ]) {
      const col = node("div");
      const source = report.sources.find(
        (source) => source.id === observation.sourceId,
      );
      col.append(
        node(
          "strong",
          `${label} · version ${(source?.version ?? 0) + 1} · ${date(source?.date)}`,
        ),
      );
      const excerpt = node("p", undefined, "value");
      appendTokens(excerpt, changedPassages(tokens));
      col.append(excerpt);
      if (source) col.append(link("Open registry source", source.recordUrl));
      pair.append(col);
    }
    content.append(pair);
    if (diff.limited)
      content.append(
        node(
          "p",
          "This text exceeds the phrase-highlighting limit. Open the full excerpts below.",
        ),
      );
    const full = node("details");
    full.append(
      node("summary", "Full retained excerpts"),
      node("h4", "Earlier"),
      node("pre", before),
      node("h4", "Later"),
      node("pre", after),
    );
    for (const observation of [change.before, change.after]) {
      const source = report.sources.find(
        (source) => source.id === observation.sourceId,
      );
      if (!source) continue;
      const recordDetails = node("details");
      recordDetails.append(
        node(
          "summary",
          `Retained record and retrieval details · version ${source.version + 1}`,
        ),
        node(
          "p",
          `Record date: ${date(source.date)}. ${source.retrievalMode === "browser-capture" ? "Captured" : "Retrieved"}: ${date(source.retrievedAt)}.`,
        ),
        link("Open full registry record", source.recordUrl),
      );
      if (source.payload?.browserCapture?.pageText)
        recordDetails.append(
          node("pre", source.payload.browserCapture.pageText),
        );
      full.append(recordDetails);
    }
    content.append(full);
  }
  if (row.id === "primary") {
    const term = node("input");
    term.setAttribute("aria-label", "Wording to locate");
    term.maxLength = 120;
    const primary = row.items[0];
    const later = value(primary.after.value);
    term.value = later.match(/(?:Month|Week|Year)\s+\d+/i)?.[0] ?? "";
    term.placeholder = "Exact wording to locate";
    content.append(
      node("h3", "Endpoint reporting question"),
      node(
        "p",
        "When did this wording first appear, and was it in registered primary outcomes or posted results?",
      ),
      term,
    );
    const investigate = node("button", "Investigate reporting history");
    investigate.type = "button";
    const output = node("div");
    investigate.addEventListener("click", async () => {
      if (!term.value.trim()) {
        output.replaceChildren(node("p", "Enter wording to locate."));
        return;
      }
      investigate.disabled = true;
      output.replaceChildren(
        node("p", "Inspecting available versions and supporting sources…"),
      );
      try {
        const afterSource = report.sources.find(
          (s) => s.id === report.comparison.afterId,
        );
        const response = await fetch("/api/investigate", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            nctId: report.nctId,
            term: term.value,
            throughVersion: afterSource.version,
          }),
        });
        const result = await response.json();
        if (!response.ok)
          throw new Error(result.error ?? "Investigation unavailable");
        if (result.nctId !== report.nctId)
          throw new Error("Study identity mismatch");
        output.replaceChildren(
          node("h3", "What the investigation found"),
          node("p", result.answer),
          node(
            "p",
            result.runtime === "tool-using-agent"
              ? "Tool-assisted endpoint investigation"
              : "Evidence search of the available archived records",
          ),
        );
        const supportingObservation = result.observations.find(
          (observation) =>
            observation.version + 1 === result.firstObservedVersion,
        );
        if (supportingObservation)
          output.append(
            link(
              `Source for the first observed match: version ${result.firstObservedVersion}`,
              supportingObservation.url,
            ),
          );
        for (const observation of result.observations) {
          const entry = node("div", undefined, "source");
          entry.append(
            link(
              `Version ${observation.version + 1} · ${date(observation.date)}`,
              observation.url,
            ),
          );
          if (observation.excerpt)
            entry.append(node("blockquote", observation.excerpt));
          entry.append(
            node(
              "p",
              `Wording in registered outcome text: ${observation.registeredMatch ? "found" : "not found"}. In posted results: ${observation.resultsMatch === null ? "not established" : observation.resultsMatch ? "found" : "not found"}.`,
            ),
          );
          if (observation.resultsFirstSubmitDate)
            entry.append(
              node(
                "p",
                `Recorded first results-submission date: ${date(observation.resultsFirstSubmitDate)}. This date alone does not explain the wording change.`,
              ),
            );
          output.append(entry);
        }
        output.append(node("h3", "What remains unresolved"));
        for (const gap of result.limitations) output.append(node("p", gap));
        if (result.supportingSources.length)
          output.append(node("h3", "Documents to review next"));
        for (const source of result.supportingSources) {
          const a = node("a", source.title);
          a.href = source.url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
          output.append(
            a,
            node(
              "p",
              "Located from retrieved metadata; full text not reviewed.",
            ),
          );
        }
      } catch (error) {
        output.replaceChildren(node("p", error.message));
      } finally {
        investigate.disabled = false;
      }
    });
    content.append(investigate, output);
  }
  $("evidence-dialog").showModal();
}
