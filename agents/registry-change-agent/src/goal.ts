import type { Request, Scope, Version } from "./types.ts";

export function validDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function resolveGoal(request: Request): {
  nctId: string | null;
  scope: Scope;
} {
  if (
    typeof request.goal !== "string" ||
    !request.goal.trim() ||
    request.goal.length > 3000
  )
    throw new Error(
      "Enter an NCT ID or a short review goal (up to 3,000 characters).",
    );
  const ids = [
    ...new Set(request.goal.toUpperCase().match(/\bNCT\d{8}\b/g) ?? []),
  ];
  if (ids.length > 1)
    throw new Error("Review one study at a time. Enter a single NCT ID.");
  if (/\bNCT\d/i.test(request.goal) && !ids.length)
    throw new Error("An NCT ID must contain NCT followed by eight digits.");
  const explicit =
    request.beforeVersion !== undefined || request.afterVersion !== undefined;
  if (
    explicit &&
    (!Number.isInteger(request.beforeVersion) ||
      !Number.isInteger(request.afterVersion) ||
      request.beforeVersion! < 0 ||
      request.beforeVersion! >= request.afterVersion!)
  )
    throw new Error("Choose two ordered archived versions.");
  const dates = request.goal.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  if (dates.length > 2)
    throw new Error("Specify at most two comparison dates.");
  if (
    dates.length === 1 &&
    !request.fromDate &&
    !request.toDate &&
    /\b(before|until|as of)\b/i.test(request.goal)
  )
    throw new Error(
      "For an ending-date comparison, provide both dates using the From and To controls.",
    );
  const fromDate = request.fromDate ?? dates[0] ?? null;
  const toDate = request.toDate ?? dates[1] ?? null;
  for (const date of [fromDate, toDate])
    if (date !== null && !validDate(date))
      throw new Error("Use valid calendar dates in YYYY-MM-DD format.");
  if (toDate && !fromDate)
    throw new Error("Provide a starting date as well as an ending date.");
  if (fromDate && toDate && fromDate >= toDate)
    throw new Error("The starting date must be earlier than the ending date.");
  if (
    !dates.length &&
    !request.fromDate &&
    /\b(since|between|before|after|as of|last year|last month|last week|yesterday|today)\b/i.test(
      request.goal,
    )
  )
    throw new Error(
      "For a dated comparison, specify the boundary dates in YYYY-MM-DD format.",
    );
  const firstLatest = /\b(first|earliest)\b/i.test(request.goal);
  return {
    nctId: ids[0] ?? null,
    scope: {
      ...(explicit
        ? {
            beforeVersion: request.beforeVersion!,
            afterVersion: request.afterVersion!,
          }
        : {}),
      mode: fromDate
        ? "date-range"
        : firstLatest
          ? "first-latest"
          : "latest-two",
      fromDate,
      toDate,
    },
  };
}
export function selectVersions(versions: Version[], scope: Scope): Version[] {
  const ordered = [...versions].sort((a, b) => a.version - b.version);
  if (scope.beforeVersion !== undefined) {
    const pair = [
      ordered.find((v) => v.version === scope.beforeVersion),
      ordered.find((v) => v.version === scope.afterVersion),
    ];
    if (!pair[0] || !pair[1])
      throw new Error("The chosen versions are not listed for this study.");
    return pair as Version[];
  }
  if (ordered.length < 2)
    throw new Error(
      "At least two historical versions are needed for a comparison.",
    );
  if (scope.mode === "latest-two") return ordered.slice(-2);
  if (scope.mode === "first-latest") return [ordered[0]!, ordered.at(-1)!];
  const at = (date: string) =>
    ordered.filter((v) => v.date && v.date <= date).at(-1);
  const before = at(scope.fromDate!);
  const after = scope.toDate ? at(scope.toDate) : ordered.at(-1);
  if (!before || !after)
    throw new Error(
      "No historical version was available at or before one of the requested dates.",
    );
  if (before.version >= after.version)
    throw new Error(
      "The requested boundaries resolve to the same version or cannot be ordered. Choose a wider date range.",
    );
  return [before, after];
}
