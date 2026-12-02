import { randomUUID } from "node:crypto";
import { resolveGoal, selectVersions } from "./goal.ts";
import { compareRecords, readField, canonical } from "./compare.ts";
import {
  parseVersions,
  protocol,
  record,
  RegistryClient,
  verifySource,
} from "./registry.ts";
import type {
  Event,
  Registry,
  Report,
  Request,
  Source,
  State,
  Trace,
  Json,
} from "./types.ts";

export type Action =
  | "search"
  | "current"
  | "history"
  | "read-before"
  | "read-after"
  | "compare";
export type Driver = (session: Session) => Promise<void>;
export function addGap(state: State, message: string): void {
  if (!state.gaps.includes(message)) state.gaps.push(message);
}
export async function bounded<T>(
  action: () => Promise<T>,
  signal: AbortSignal,
): Promise<T> {
  signal.throwIfAborted();
  let stop: () => void = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    stop = () => reject(signal.reason ?? new Error("Review interrupted."));
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    return await Promise.race([action(), cancelled]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}
export class Session {
  readonly state: State;
  finished = false;
  readonly registry: Registry;
  readonly signal: AbortSignal;
  readonly emit: (event: Event) => void;
  constructor(
    request: Request,
    registry: Registry,
    signal: AbortSignal,
    emit: (event: Event) => void,
    maxCalls: number,
  ) {
    this.registry = registry;
    this.signal = signal;
    this.emit = emit;
    const resolved = resolveGoal(request);
    this.state = {
      runId: randomUUID(),
      goal: request.goal.trim(),
      nctId: resolved.nctId,
      scope: resolved.scope,
      candidates: [],
      sources: [],
      versions: [],
      selected: [],
      comparison: null,
      gaps: [],
      trace: [],
      attempted: [],
      calls: 0,
      maxCalls,
      runtime: "deterministic",
      terminal: false,
    };
  }
  trace(
    kind: Trace["kind"],
    message: string,
    details?: Record<string, Json>,
  ): void {
    if (this.finished) return;
    const trace: Trace = {
      ...(details ? { details } : {}),
      sequence: this.state.trace.length + 1,
      at: new Date().toISOString(),
      kind,
      message,
    };
    this.state.trace.push(trace);
    this.emit({ type: "progress", trace });
  }
  next(): Action | null {
    const s = this.state;
    if (s.terminal || s.comparison) return null;
    if (!s.nctId) return s.attempted.includes("search") ? null : "search";
    if (!s.attempted.includes("current")) return "current";
    if (!s.sources.some((v) => v.kind === "current")) return null;
    if (!s.attempted.includes("history")) return "history";
    if (s.selected.length !== 2) return null;
    if (!s.attempted.includes("read-before")) return "read-before";
    if (!s.attempted.includes("read-after")) return "read-after";
    return this.selectedSources().length === 2 ? "compare" : null;
  }
  selectedSources(): Source[] {
    return this.state.selected
      .map((v) =>
        this.state.sources.find(
          (s) => s.kind === "historical" && s.version === v.version,
        ),
      )
      .filter((s): s is Source => Boolean(s));
  }
  async act(action: Action, query?: string): Promise<object> {
    const s = this.state;
    if (this.finished || s.terminal || s.comparison) return { stopped: true };
    if (this.next() !== action)
      return {
        error: "That action does not satisfy the next evidence prerequisite.",
        next: this.next(),
      };
    this.signal.throwIfAborted();
    if (s.calls >= s.maxCalls) {
      addGap(
        s,
        "The investigation reached its research-step limit before all evidence could be checked.",
      );
      s.terminal = true;
      return { stopped: true };
    }
    s.calls++;
    s.attempted.push(action);
    const messages: Record<Action, string> = {
      search: "Finding the study described in your goal.",
      current: "Checking the study identity and current registry record.",
      history: "Looking for the study's available record versions.",
      "read-before": "Retrieving the earlier record for the comparison.",
      "read-after": "Retrieving the later record for the comparison.",
      compare: "Comparing the reported fields and checking source references.",
    };
    this.trace("decision", messages[action]);
    try {
      if (action === "search") {
        const searchQuery = (query?.trim() || s.goal).slice(0, 1000);
        s.candidates = await bounded(
          () => this.registry.search(searchQuery, this.signal),
          this.signal,
        );
        const url = new URL("https://clinicaltrials.gov/api/v2/studies");
        url.searchParams.set("query.term", searchQuery);
        url.searchParams.set("pageSize", "6");
        this.trace("observation", "The study search completed.", {
          query: searchQuery,
          url: url.toString(),
          retrievedAt: new Date().toISOString(),
        });
        if (s.candidates.length === 1) {
          s.nctId = s.candidates[0]!.nctId;
          this.trace(
            "observation",
            "One study matched the search. Checking its registry record.",
          );
        } else {
          addGap(
            s,
            s.candidates.length
              ? "Several studies match the goal. Choose the intended study before comparing records."
              : "No study matched the search. Supply an NCT ID or a more specific trial title.",
          );
          s.terminal = true;
        }
        return { candidates: s.candidates, resolvedId: s.nctId };
      }
      if (action === "current") {
        const source = await bounded(
          () => this.registry.current(s.nctId!, this.signal),
          this.signal,
        );
        verifySource(source);
        if (source.kind !== "current" || source.nctId !== s.nctId)
          throw new Error("Study identity mismatch.");
        if (source.retrievalMode === "browser-capture")
          addGap(
            s,
            "Historical evidence uses records captured from the registry’s public history pages. Direct history downloads were unavailable; check the source dates and linked records before relying on the comparison.",
          );
        s.sources.push(source);
      }
      if (action === "history") {
        const source = await bounded(
          () => this.registry.history(s.nctId!, this.signal),
          this.signal,
        );
        verifySource(source);
        if (source.kind !== "history-index" || source.nctId !== s.nctId)
          throw new Error("History identity mismatch.");
        if (source.retrievalMode === "browser-capture")
          addGap(
            s,
            "Historical evidence uses records captured from the registry’s public history pages. Direct history downloads were unavailable; check the source dates and linked records before relying on the comparison.",
          );
        s.sources.push(source);
        s.versions = parseVersions(source.payload);
        try {
          s.selected = selectVersions(s.versions, s.scope);
        } catch (error) {
          addGap(
            s,
            error instanceof Error
              ? error.message
              : "The comparison boundaries could not be selected.",
          );
          s.terminal = true;
        }
        this.trace(
          "observation",
          `${s.versions.length} historical versions were listed.${s.selected.length ? ` Selected versions ${s.selected[0]!.version + 1} and ${s.selected[1]!.version + 1}.` : ""}`,
        );
      }
      if (action === "read-before" || action === "read-after") {
        const selected = s.selected[action === "read-before" ? 0 : 1]!;
        const source = await bounded(
          () => this.registry.version(s.nctId!, selected, this.signal),
          this.signal,
        );
        verifySource(source);
        if (
          source.kind !== "historical" ||
          source.nctId !== s.nctId ||
          source.version !== selected.version
        )
          throw new Error("Source identity mismatch.");
        if (source.retrievalMode === "browser-capture")
          addGap(
            s,
            "Historical evidence uses records captured from the registry’s public history pages. Direct history downloads were unavailable; check the source dates and linked records before relying on the comparison.",
          );
        s.sources.push(source);
      }
      if (action === "compare") {
        const [left, right] = this.selectedSources();
        s.comparison = compareRecords(left!, right!);
        s.terminal = true;
        this.trace(
          "observation",
          "The source-backed comparison is ready. Reporting gaps remain separate from confirmed field differences.",
        );
      }
      return {
        ok: true,
        next: this.next(),
        selected: s.selected,
        comparison: s.comparison
          ? {
              differences: s.comparison.differences.length,
              reportingGaps: s.comparison.unreported,
            }
          : null,
      };
    } catch (error) {
      const gap =
        action === "history"
          ? "Historical records could not be accessed. The current record does not establish what changed."
          : action === "current"
            ? "The current study record could not be verified. Check the NCT ID or retry later."
            : action === "search"
              ? "The study search was unavailable. Supply an NCT ID or retry later."
              : "One of the selected historical records could not be verified. A complete before-and-after comparison is unavailable.";
      addGap(s, gap);
      this.trace("limitation", gap);
      if (["current", "history", "search", "compare"].includes(action))
        s.terminal = true;
      return { ok: false, limitation: gap, next: this.next() };
    }
  }
}
export async function deterministicDriver(session: Session): Promise<void> {
  while (session.next()) {
    await session.act(session.next()!);
  }
}
export function reportFor(state: State): Report {
  const source = state.sources.find((s) => s.kind === "current");
  const newest = state.versions.at(-1);
  const archived = state.sources.find(
    (s) => s.kind === "historical" && s.version === newest?.version,
  );
  const alignment =
    source &&
    archived &&
    (source.sourceFormat ?? "registry-json") ===
      (archived.sourceFormat ?? "registry-json")
      ? canonical(protocol(source.payload) as Json) ===
        canonical(protocol(archived.payload) as Json)
        ? "Newest archived study content matches the current registered study content."
        : "The newest archived study content differs from the current record. This comparison still uses the two archived versions shown."
      : "Current-to-archive content equivalence has not been verified. Submission and posting dates alone do not establish a content change.";
  const title = record(
    protocol(source?.payload).identificationModule,
  ).briefTitle;
  const status: Report["status"] = state.comparison
    ? "complete"
    : !state.nctId
      ? "needs-input"
      : source
        ? "limited"
        : "failed";
  const changes =
    state.comparison?.differences.filter((d) => d.status === "changed")
      .length ?? 0;
  const missing =
    state.comparison?.differences.filter((d) => d.status === "reporting-gap")
      .length ?? 0;
  if (state.comparison?.unreported.length)
    addGap(
      state,
      `Not reported in either selected version: ${state.comparison.unreported.join("; ")}.`,
    );
  if (missing)
    addGap(
      state,
      `${missing} fields were not reported in one of the selected versions. Missing values do not prove removal or addition.`,
    );
  if (state.comparison)
    addGap(
      state,
      "This is a net comparison of two registry versions. Intermediate changes or reversions are not enumerated, and the full protocol and amendment rationale were not reviewed.",
    );
  if (state.scope.mode === "date-range")
    addGap(
      state,
      "Comparison boundaries use registry submission dates. The date a version became publicly available has not been established by this comparison.",
    );
  const scopeNote =
    state.selected.length === 2
      ? `Compared registry version ${state.selected[0]!.version + 1} (${state.selected[0]!.date ?? "date unavailable"}) with version ${state.selected[1]!.version + 1} (${state.selected[1]!.date ?? "date unavailable"}).${state.scope.mode === "date-range" ? " Versions were selected by submission date at or before your requested dates." : ""}`
      : state.scope.mode === "latest-two"
        ? "Requested scope: the two latest listed historical versions."
        : state.scope.mode === "date-range"
          ? `Requested scope: ${state.scope.fromDate} to ${state.scope.toDate ?? "latest listed version"}.`
          : "Default scope: the first and latest listed historical versions.";
  return {
    runId: state.runId,
    goal: state.goal,
    nctId: state.nctId,
    title:
      typeof title === "string"
        ? title
        : (state.nctId ?? "Study selection needed"),
    status,
    runtime: state.runtime,
    currentFacts: source
      ? (
          [
            ["Study status", "statusModule.overallStatus"],
            ["Participants", "designModule.enrollmentInfo.count"],
            ["Primary outcomes", "outcomesModule.primaryOutcomes"],
          ] as const
        ).map(([label, path]) => ({
          label,
          observation: readField(source, path),
        }))
      : [],
    headline: state.comparison
      ? changes
        ? `${changes} reported changes to review`
        : state.comparison.unchanged
          ? "No differences found in the fields reported in both selected versions"
          : "The selected records lack comparable reported fields"
      : status === "needs-input"
        ? "Confirm the study to continue"
        : status === "failed"
          ? "The study record could not be verified"
          : "A historical comparison is not available",
    summary: state.comparison
      ? `Enrollment, eligibility, outcomes, study status and key dates reviewed. ${missing} one-sided reporting gaps. These are recorded differences, not a judgment of clinical importance or evidence of why a change occurred.`
      : "No before-and-after conclusion has been drawn. Review the available evidence and the limitations below.",
    scopeNote,
    comparison: state.comparison,
    sources: state.sources,
    gaps: state.gaps,
    trace: state.trace,
    candidates: state.candidates,
    toolCalls: state.calls,
    versions: state.versions,
    archiveAlignment: `Newest archived submission: ${newest ? `version ${newest.version + 1}, ${newest.date ?? "date unavailable"}` : "unavailable"}. Current registry posting: ${source?.date ?? "date unavailable"}. ${alignment}`,
  };
}
export class RegistryChangeAgent {
  private readonly options: {
    registry?: Registry;
    driver?: Driver;
    timeoutMs?: number;
    maxCalls?: number;
  };
  constructor(
    options: {
      registry?: Registry;
      driver?: Driver;
      timeoutMs?: number;
      maxCalls?: number;
    } = {},
  ) {
    this.options = options;
  }
  async review(
    request: Request,
    emit: (event: Event) => void = () => {},
    externalSignal?: AbortSignal,
  ): Promise<Report> {
    const timeoutMs = this.options.timeoutMs ?? 45_000,
      maxCalls = this.options.maxCalls ?? 8;
    if (
      !Number.isInteger(timeoutMs) ||
      timeoutMs < 1 ||
      timeoutMs > 120_000 ||
      !Number.isInteger(maxCalls) ||
      maxCalls < 1 ||
      maxCalls > 20
    )
      throw new Error("Invalid execution budget.");
    const deadlineController = new AbortController();
    const signal = externalSignal
      ? AbortSignal.any([deadlineController.signal, externalSignal])
      : deadlineController.signal;
    const session = new Session(
      request,
      this.options.registry ?? new RegistryClient(),
      signal,
      emit,
      maxCalls,
    );
    const deadline = setTimeout(
      () =>
        deadlineController.abort(
          new Error("Investigation time limit reached."),
        ),
      timeoutMs,
    );
    try {
      if (this.options.driver) session.state.runtime = "model-directed";
      session.trace(
        "decision",
        "Reviewing your goal and selecting the evidence needed for a verifiable comparison.",
      );
      try {
        await bounded(
          () => (this.options.driver ?? deterministicDriver)(session),
          signal,
        );
        if (session.next()) {
          if (this.options.driver) {
            session.state.runtime = "deterministic-fallback";
            addGap(
              session.state,
              "The planning service left required evidence steps unfinished. Runtime safeguards completed a bounded evidence workflow.",
            );
          }
          session.trace(
            "decision",
            "The completion check found missing evidence steps. Continuing the bounded investigation.",
          );
          await bounded(() => deterministicDriver(session), signal);
        }
      } catch {
        if (!signal.aborted && this.options.driver) {
          session.state.runtime = "deterministic-fallback";
          addGap(
            session.state,
            "Autonomous planning was unavailable. The remaining steps used a bounded evidence workflow.",
          );
          try {
            await bounded(() => deterministicDriver(session), signal);
          } catch {
            addGap(
              session.state,
              "The investigation stopped at its time limit or was cancelled. Available records have been retained.",
            );
          }
        } else
          addGap(
            session.state,
            "The investigation stopped at its time limit or was cancelled. Available records have been retained.",
          );
      }
      const report = reportFor(session.state);
      session.trace(
        "complete",
        report.status === "complete"
          ? "Comparison complete. Source evidence and remaining limitations are ready."
          : "Investigation finished with the available evidence and explicit limitations.",
      );
      session.finished = true;
      emit({ type: "result", report });
      return report;
    } finally {
      clearTimeout(deadline);
    }
  }
}
