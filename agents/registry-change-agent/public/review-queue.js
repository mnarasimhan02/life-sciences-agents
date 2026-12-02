import { displayValue, plainText } from "./presentation.js";
const missing = "Not reported";
function enrollment(source) {
  const root = source?.payload?.study ?? source?.payload;
  const e = root?.protocolSection?.designModule?.enrollmentInfo;
  return e
    ? `${e.count ?? missing} ${String(e.type ?? "").toLowerCase()}`.trim()
    : missing;
}
export function reviewQueue(report) {
  const changes = report.comparison?.differences ?? [];
  const groups = [
    [
      "primary",
      "Primary outcome",
      changes.filter((c) => c.label === "Primary outcome definitions"),
      "Investigate reporting history",
    ],
    [
      "eligibility",
      "Eligibility",
      changes.filter((c) => c.topic === "Eligibility"),
      "View exact wording",
    ],
    [
      "secondary",
      "Secondary outcomes",
      changes.filter((c) => c.label === "Secondary outcome definitions"),
      "View exact wording",
    ],
    [
      "enrollment",
      "Enrollment",
      changes.filter((c) => c.topic === "Enrollment"),
      "View source",
    ],
    [
      "milestones",
      "Study status and dates",
      changes.filter((c) => ["Study status", "Study dates"].includes(c.topic)),
      "Expand timeline",
    ],
  ];
  return groups
    .filter((g) => g[2].length)
    .map(([id, title, items, action]) => {
      let summary = items
        .map((c) => `${c.label}: ${compact(c.before)} → ${compact(c.after)}`)
        .join("; ");
      if (items.length === 1)
        summary = `${compact(items[0].before)} → ${compact(items[0].after)}`;
      if (id === "enrollment")
        summary = `${enrollment(report.sources.find((s) => s.id === report.comparison.beforeId))} → ${enrollment(report.sources.find((s) => s.id === report.comparison.afterId))}`;
      if (
        (id === "primary" || id === "secondary") &&
        items.length === 1 &&
        compact(items[0].before) === compact(items[0].after)
      )
        summary = `${compact(items[0].after)} — additional wording changed. Open exact excerpts.`;
      if (id === "eligibility")
        summary =
          "Registry wording changed. Open to inspect only the changed phrases in context.";
      if (id === "milestones")
        summary = `${items.length} recorded milestone updates`;
      return { id, title, items, action, summary };
    });
}
function compact(observation) {
  if (!observation.present) return missing;
  const v = observation.value;
  if (Array.isArray(v))
    return v
      .map((o) =>
        typeof o === "object" && o
          ? [o.measure, o.timeFrame].filter(Boolean).join(" · ")
          : plainText(o),
      )
      .join("; ");
  if (typeof v === "string") {
    const lines = plainText(v).split("\n").filter(Boolean);
    const window = plainText(v).match(/\[Time Frame:\s*([^\]]+)\]/i)?.[1];
    return [lines[0]?.slice(0, 160), window].filter(Boolean).join(" · ");
  }
  return displayValue(v);
}
// Exact token alignment preserves clinical operators and never uses innerHTML.
export function highlightedDifference(before, after) {
  const left = plainText(before).split(/(\s+)/),
    right = plainText(after).split(/(\s+)/);
  if (left.length * right.length > 1_000_000)
    return {
      before: [{ text: plainText(before), changed: true }],
      after: [{ text: plainText(after), changed: true }],
      limited: true,
    };
  const table = Array.from(
    { length: left.length + 1 },
    () => new Uint32Array(right.length + 1),
  );
  for (let i = left.length - 1; i >= 0; i--)
    for (let j = right.length - 1; j >= 0; j--)
      table[i][j] =
        left[i] === right[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
  const a = [],
    b = [];
  let i = 0,
    j = 0;
  while (i < left.length || j < right.length) {
    if (i < left.length && j < right.length && left[i] === right[j]) {
      a.push({ text: left[i++], changed: false });
      b.push({ text: right[j++], changed: false });
    } else if (
      j < right.length &&
      (i === left.length || table[i][j + 1] >= table[i + 1][j])
    )
      b.push({ text: right[j++], changed: true });
    else a.push({ text: left[i++], changed: true });
  }
  for (const [target, other] of [
    [a, b],
    [b, a],
  ]) {
    if (
      !target.some((token) => token.changed) &&
      other.some((token) => token.changed) &&
      target.length
    ) {
      const first = other.findIndex((token) => token.changed);
      const anchor = other
        .slice(0, first)
        .filter((token) => !token.changed).length;
      target[Math.min(anchor, target.length - 1)].context = true;
    }
  }
  return { before: a, after: b, limited: false };
}
export function changedPassages(tokens, radius = 12) {
  const indices = new Set();
  tokens.forEach((t, i) => {
    if (t.changed || t.context)
      for (
        let j = Math.max(0, i - radius);
        j <= Math.min(tokens.length - 1, i + radius);
        j++
      )
        indices.add(j);
  });
  const result = [];
  let last = -1;
  for (const i of [...indices].sort((a, b) => a - b)) {
    if (i > last + 1) result.push({ text: " … ", changed: false });
    result.push(tokens[i]);
    last = i;
  }
  if (result.length && last < tokens.length - 1)
    result.push({ text: " … ", changed: false });
  return result.length
    ? result
    : [{ text: "No changed phrase in this excerpt.", changed: false }];
}

export function appendHighlighted(document, parent, tokens) {
  for (const token of tokens) {
    const el = document.createElement(token.changed ? "mark" : "span");
    el.textContent = token.text;
    parent.append(el);
  }
}
