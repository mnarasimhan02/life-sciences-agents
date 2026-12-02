export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };
export type Request = {
  goal: string;
  fromDate?: string;
  toDate?: string;
  beforeVersion?: number;
  afterVersion?: number;
};
export type Scope = {
  mode: "first-latest" | "latest-two" | "date-range";
  beforeVersion?: number;
  afterVersion?: number;
  fromDate: string | null;
  toDate: string | null;
};
export type Version = { version: number; date: string | null };
export type Candidate = { nctId: string; title: string; url: string };
export type Source = {
  boundCurrentSha256?: string;
  retrievalMode?: "live" | "browser-capture";
  sourceFormat?: "registry-json" | "registry-page";
  id: string;
  kind: "current" | "history-index" | "historical";
  nctId: string;
  version: number | null;
  date: string | null;
  url: string;
  recordUrl: string;
  retrievedAt: string;
  sha256: string;
  payload: unknown;
};
export type Observation = {
  passage?: string;
  present: boolean;
  value: Json;
  sourceId: string;
  field: string;
};
export type FieldDifference = {
  id: string;
  label: string;
  topic: string;
  status: "changed" | "reporting-gap";
  before: Observation;
  after: Observation;
  nextStep: string;
};
export type Trace = {
  sequence: number;
  at: string;
  kind: "decision" | "observation" | "limitation" | "complete";
  message: string;
  details?: Record<string, Json>;
};
export type Comparison = {
  beforeId: string;
  afterId: string;
  fieldsChecked: number;
  unchanged: number;
  unreported: string[];
  differences: FieldDifference[];
};
export type State = {
  runId: string;
  goal: string;
  nctId: string | null;
  scope: Scope;
  candidates: Candidate[];
  sources: Source[];
  versions: Version[];
  selected: Version[];
  comparison: Comparison | null;
  gaps: string[];
  trace: Trace[];
  attempted: string[];
  calls: number;
  maxCalls: number;
  runtime: "model-directed" | "deterministic" | "deterministic-fallback";
  terminal: boolean;
};
export type Report = {
  runId: string;
  goal: string;
  nctId: string | null;
  title: string;
  status: "complete" | "limited" | "needs-input" | "failed";
  runtime: State["runtime"];
  headline: string;
  currentFacts: { label: string; observation: Observation }[];
  summary: string;
  scopeNote: string;
  comparison: Comparison | null;
  sources: Source[];
  gaps: string[];
  trace: Trace[];
  candidates: Candidate[];
  toolCalls: number;
  versions?: Version[];
  archiveAlignment?: string;
};
export type Event =
  | { type: "progress"; trace: Trace }
  | { type: "result"; report: Report };
export interface Registry {
  current(nctId: string, signal: AbortSignal): Promise<Source>;
  history(nctId: string, signal: AbortSignal): Promise<Source>;
  version(
    nctId: string,
    version: Version,
    signal: AbortSignal,
  ): Promise<Source>;
  search(query: string, signal: AbortSignal): Promise<Candidate[]>;
  retainedVersionIds?(nctId: string): number[] | null;
}
