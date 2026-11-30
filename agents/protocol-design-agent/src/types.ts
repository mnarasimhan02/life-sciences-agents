export type SearchMode = "focused" | "broadened";
export type ToolName = "clinical-trials-search" | "pubmed-endpoint-search";

export type StudyConcept = {
  reviewQuestions?: ReviewQuestion[];
  condition: string;
  phase: string;
  intervention?: string;
  mechanism?: string;
  population?: string;
  populationCriteria?: { minimumAge?: string; maximumAge?: string; sex?: string; healthyVolunteers?: boolean };
  treatmentSetting?: string;
  endpointTimeFrame?: string;
  endpointAssessmentMethod?: string;
  primaryEndpoint?: string;
  comparator?: string;
  enrollmentTarget?: number;
  durationWeeks?: number;
  plannedVisitCount?: number;
  inclusionCriteria?: string[];
  exclusionCriteria?: string[];
};

export type Outcome = {
  measure: string;
  timeFrame: string | null;
  description?: string | null;
};

export type ComparableTrial = {
  nctId: string;
  recordUpdatedAt?: string | null;
  title: string;
  status: string;
  phase: string[];
  conditions: string[];
  interventions: string[];
  primaryOutcomes: Outcome[];
  enrollment: number | null;
  allocation: string | null;
  masking: string | null;
  eligibilityCriteria: string | null;
  populationCharacteristics?: { minimumAge: string | null; maximumAge: string | null; sex: string | null; healthyVolunteers: boolean | null };
  url: string;
};

export type LiteratureRecord = {
  pmid: string;
  title: string;
  journal: string | null;
  publicationDate: string | null;
  abstract: string | null;
  url: string;
};

export type EvidenceSource = {
  id: string;
  type: "Registry" | "Literature";
  title: string;
  passage: string;
  url: string;
  identifier: string;
  sourceDate: string | null;
  supportType: "structured-fields" | "abstract" | "citation-metadata";
  retrievedAt: string | null;
  retrievalAction: number | null;
  query: string | null;
  fields: EvidenceField[];
  retrievalMode?: "tool-result" | "snapshot-replay" | "synthetic-injection";
  snapshotSha256?: string | null;
};

export type DesignCheck = {
  choice: "Phase" | "Endpoint" | "Comparator" | "Enrollment" | "Duration";
  verdict: "supported" | "caution" | "gap";
  text: string;
  sourceIds: string[];
};

export type ToolResult = {
  sourceProvenance?: { retrievedAt: string; url: string; snapshotSha256: string; mode: "snapshot-replay" | "synthetic-injection" };
  tool: ToolName;
  ok: boolean;
  mode?: SearchMode;
  trials?: ComparableTrial[];
  literature?: LiteratureRecord[];
  query: string;
  error?: string;
};

export type TraceType =
  | "applicability-screened"
  | "verification-completed"
  | "evidence-conflict"
  | "run-started"
  | "model-decision"
  | "plan-created"
  | "tool-started"
  | "tool-completed"
  | "tool-failed"
  | "replanned"
  | "budget-exhausted"
  | "run-completed"
  | "run-failed";

export type TraceEvent = {
  sequence: number;
  timestamp: string;
  type: TraceType;
  message: string;
  tool?: ToolName;
  data?: Record<string, unknown>;
};

export type AgentBudget = {
  maxSteps: number;
  maxToolCalls: number;
  timeoutMs: number;
};

export type AgentState = {
  runId: string;
  concept: StudyConcept;
  status: "running" | "complete" | "failed";
  step: number;
  toolCalls: number;
  budget: AgentBudget;
  attemptedSearchModes: SearchMode[];
  attemptedTools: ToolName[];
  completedTools: ToolName[];
  failures: Array<{ tool: ToolName; error: string }>;
  comparables: ComparableTrial[];
  literature: LiteratureRecord[];
  evidenceGaps: string[];
  trace: TraceEvent[];
  stopReason: string | null;
};

export type PlanDecision =
  | { kind: "use-tool"; tool: "clinical-trials-search"; mode: SearchMode; reason: string }
  | { kind: "use-tool"; tool: "pubmed-endpoint-search"; reason: string }
  | { kind: "finish"; reason: string }
  | { kind: "fail"; reason: string };

export type EndpointAssessment = {
  proposedEndpoint: string | null;
  precedentCount: number;
  precedentStrength: "repeated" | "limited" | "not-observed" | "not-proposed";
  observedEndpoints: Array<{ measure: string; trialCount: number }>;
  interpretation: string;
};

export type DesignReview = {
  clinicianSummary: ClinicianSummary;
  candidateTrials: ComparableTrial[];
  comparatorAssessments: ComparatorAssessment[];
  findings: ReviewFinding[];
  verificationSummary: { mode: "structural-and-deterministic"; verified: number; narrowed: number; suppressed: number; unresolved: number; limitations: string[] };
  stopReason: string | null;
  unresolvedPaths: string[];
  runId: string;
  status: "complete" | "failed";
  concept: StudyConcept;
  summary: string;
  endpointAssessment: EndpointAssessment;
  populationAssessment: {
    criterionCount: number;
    complexity: "not-assessable" | "lower" | "moderate" | "higher";
    observations: string[];
  };
  operationalAssessment: {
    comparableEnrollmentMedian: number | null;
    proposedEnrollment: number | null;
    annualizedVisitRate: number | null;
    observations: string[];
  };
  designOptions: string[];
  evidenceGaps: string[];
  comparableTrials: ComparableTrial[];
  literature: LiteratureRecord[];
  bottomLine: { text: string; sourceIds: string[] };
  designChecks: DesignCheck[];
  evidenceLibrary: EvidenceSource[];
  sourceCoverage: Array<{ source: ToolName; status: "completed" | "failed" | "not-run"; records: number }>;
  budget: AgentBudget & { stepsUsed: number; toolCallsUsed: number };
  trace: TraceEvent[];
};

export interface AgentTool {
  readonly name: ToolName;
  execute(state: Readonly<AgentState>, decision: Extract<PlanDecision, { kind: "use-tool" }>, signal: AbortSignal): Promise<ToolResult>;
}

export type EvidenceField = { path: string; value: unknown; passage: string };
export type EvidenceReference = { sourceId: string; fieldPath: string; passage: string };
export type ComparisonDimension = {
  dimension: "condition" | "phase" | "population" | "treatment-setting" | "intervention" | "endpoint" | "follow-up";
  status: "match" | "mismatch" | "uncertain" | "not-specified";
  proposed: string | null;
  observed: string | null;
  reason: string;
  evidence: EvidenceReference[];
};
export type EndpointComparison = {
  measure: "text-match" | "different-text" | "missing";
  timeFrame: "text-match" | "different-text" | "missing";
  assessmentMethod: "text-match" | "different-text" | "missing";
  outcomeIndex: number | null;
  decision: "same-reported-definition" | "uncertain";
  limitations: string[];
};
export type ComparatorAssessment = {
  nctId: string;
  sourceId: string;
  decision: "include" | "exclude" | "uncertain";
  scope: "proposed-design-precedent";
  reasons: string[];
  dimensions: ComparisonDimension[];
  endpoint: EndpointComparison;
  missingInformation: string[];
  applicabilityLimits: string[];
  contradictoryEvidence: EvidenceReference[];
};
export type ReviewFinding = {
  id: string;
  claimType: "observation" | "inference" | "unknown";
  statement: string;
  scope: { nctId: string | null; aspect: string };
  evidence: EvidenceReference[];
  observations: Array<{ reference: EvidenceReference; value: unknown }>;
  contradictoryEvidence: EvidenceReference[];
  applicabilityLimits: string[];
  missingInformation: string[];
  verification: {
    mode: "structural-and-deterministic";
    status: "verified" | "narrowed" | "suppressed" | "unresolved";
    issues: string[];
  };
};

export type ReviewTopic = "endpoint" | "population" | "comparator" | "enrollment" | "duration" | "other";
export type ReviewQuestion = { id: string; topic: ReviewTopic; text: string };
export type QuestionAnswer = {
  question: ReviewQuestion;
  status: "evidence-found" | "needs-input" | "limited-evidence" | "not-assessed";
  answer: string;
  nextStep: string;
  sourceIds: string[];
  evidence: EvidenceReference[];
};
export type ClinicianSummary = {
  headline: string;
  overview: string;
  evidenceNote: string;
  priorities: string[];
  questionAnswers: QuestionAnswer[];
  inputGaps: Array<{ field: string; label: string; consequence: string }>;
  screeningNote: string;
};
