// Presentation only: the original source records and audit fields remain unchanged.
const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  le: "≤",
  ge: "≥",
  times: "×",
  plusmn: "±",
  micro: "µ",
  alpha: "α",
  beta: "β",
};
export function plainText(value) {
  let text = String(value ?? "");
  for (let pass = 0; pass < 3; pass += 1) {
    text = text
      .replace(
        /<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->/gi,
        "",
      )
      .replace(/<\/?(?:p|div|br|li|ul|ol|section|h[1-6])\b[^>]*\/?>/gi, "\n")
      .replace(/<\/?[a-z][\w:-]*(?:\s[^<>]*?)?\s*\/?>/gi, "")
      .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
        if (code[0] !== "#") return ENTITIES[code.toLowerCase()] ?? match;
        const point =
          code[1].toLowerCase() === "x"
            ? parseInt(code.slice(2), 16)
            : parseInt(code.slice(1), 10);
        return point > 0 &&
          point <= 0x10ffff &&
          !(point >= 0xd800 && point <= 0xdfff)
          ? String.fromCodePoint(point)
          : "";
      });
  }
  return text
    .replace(
      /<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>/gi,
      "",
    )
    .replace(/<\/?[a-z][\w:-]*(?:\s[^<>]*?)?\s*\/?>/gi, "")
    .replace(/[\t\r ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const names = {
  measure: "Measure",
  timeFrame: "Assessment window",
  description: "Description",
  date: "Date",
  type: "Date or enrollment type",
};
const codes = {
  RECRUITING: "Recruiting",
  NOT_YET_RECRUITING: "Not yet recruiting",
  ACTIVE_NOT_RECRUITING: "Active, not recruiting",
  COMPLETED: "Completed",
  TERMINATED: "Terminated",
  WITHDRAWN: "Withdrawn",
  SUSPENDED: "Suspended",
  UNKNOWN: "Unknown",
  ANTICIPATED: "Estimated",
  ESTIMATED: "Estimated",
  ACTUAL: "Actual",
  ALL: "All",
  FEMALE: "Female",
  MALE: "Male",
};
export function displayValue(value) {
  if (value == null) return "Not reported";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value))
    return value.length
      ? value.map(displayValue).join("\n\n")
      : "Reported as an empty list";
  if (typeof value === "object")
    return Object.entries(value)
      .map(
        ([key, v]) => `${names[key] ?? "Reported value"}: ${displayValue(v)}`,
      )
      .join("\n");
  return (
    codes[value] ?? (value === "" ? "Reported as blank" : plainText(value))
  );
}
export function readableDate(value) {
  if (!value) return "Date unavailable";
  const d = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value,
  );
  return Number.isNaN(d.getTime())
    ? "Date unavailable"
    : d.toLocaleString(undefined, {
        dateStyle: "medium",
        ...(value.includes("T") ? { timeStyle: "short" } : {}),
      });
}

export function enteredStudyId(goal) {
  const ids = [...new Set(String(goal).toUpperCase().match(/\bNCT\d{8}\b/g) ?? [])];
  return ids.length === 1 ? ids[0] : null;
}
export function assertRequestedStudy(goal, report) {
  const requested = enteredStudyId(goal);
  if (requested && (report.nctId !== requested || report.sources.some(source => source.nctId !== requested))) {
    throw new Error(`The returned evidence does not match ${requested}. No review has been displayed. Please retry.`);
  }
}
