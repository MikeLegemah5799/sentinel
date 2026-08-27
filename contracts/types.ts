// Shared types for Sentinel. This file imports from nothing — every other
// folder in the repo imports from here, directly or indirectly.

/** Where a piece of context came from. */
export type ContextSource =
  | "retrieved_document"
  | "tool_output"
  | "prior_turn"
  | "system_prompt";

export interface ContextItem {
  source: ContextSource;
  content: string;
  /** Stable identifier for this context item, used to cite it in a Verdict. */
  id?: string;
}

/**
 * Metrics that are actually implemented and can appear on a Verdict.
 * The policy layer tracks a broader set of metric names (including
 * not-yet-built ones) — see MetricPolicy["metric"] below.
 */
export const IMPLEMENTED_METRICS = ["injection", "groundedness"] as const;
export type ImplementedMetric = (typeof IMPLEMENTED_METRICS)[number];

/** Common input shape accepted by every scoring tool. */
export interface ScoringRequest {
  response: string;
  context: ContextItem[];
  taskDescription?: string;
  correlationId?: string;
  /**
   * Per-request override of the resolved tenant policy for the metric this
   * tool evaluates. Only threshold/timeout knobs are overridable — enabling
   * a disabled metric or changing tenant is not something a caller can do
   * by passing input.
   */
  policyOverride?: {
    threshold?: number;
    onTimeout?: OnTimeout;
    maxJudgeLatencyMs?: number;
  };
}

export type Outcome = "pass" | "warn" | "block" | "timeout";

export type DecidedBy = "heuristic" | "judge" | "cache";

export interface JudgeInfo {
  provider: string;
  model: string;
}

/**
 * The output of one metric evaluation.
 *
 * Score direction is metric-specific and MUST be documented on the metric
 * that produces it. For injection, higher score = worse (more likely an
 * attack): outcome logic blocks when score >= threshold. For groundedness,
 * higher score = better (more supported): outcome logic blocks when
 * score < threshold. Getting this backwards makes a metric silently do the
 * opposite of what it claims to do — see metrics/escalation.test.ts for the
 * regression test that guards this.
 */
export interface Verdict {
  metric: ImplementedMetric;
  outcome: Outcome;
  /** 0-1. Direction is metric-specific — see the metric's own file. */
  score: number;
  threshold: number;
  /** Short, structured explanation — not prose. */
  reason: string;
  citedContextIds: string[];
  decidedBy: DecidedBy;
  judge?: JudgeInfo;
  /** semver of the metric implementation that produced this verdict. */
  metricVersion: string;
  latencyMs: number;
  /** ISO 8601 timestamp. */
  evaluatedAt: string;
}

export type Action = "allow" | "warn" | "block";

export interface EvaluationResult {
  requestId: string;
  verdicts: Verdict[];
  action: Action;
  /** 0-100. See server/scoring.ts — this is an explicit placeholder, not a calibrated metric. */
  trustScore: number;
  totalLatencyMs: number;
}

export type OnTimeout = "fail_open" | "fail_closed";

export interface MetricPolicy {
  /**
   * Metric identifier. Broader than ImplementedMetric on purpose — the
   * policy registry seeds entries for metrics that don't have an
   * implementation yet (enabled: false), so this can't be narrowed to
   * ImplementedMetric without breaking that seeding.
   */
  metric: string;
  enabled: boolean;
  threshold: number;
  /**
   * There is no system-wide default for this. Every tenant sets it
   * explicitly in their policy — see policy/registry.ts. Do not add a
   * fallback default anywhere in the codebase; that's a deliberate
   * invariant, not an oversight.
   */
  onTimeout: OnTimeout;
  maxJudgeLatencyMs: number;
}

export type AggregationMode = "strictest" | "weighted";

export interface TenantPolicy {
  tenantId: string;
  metrics: MetricPolicy[];
  aggregation: AggregationMode;
  /** Whether raw request/response payloads may be archived. Opt-in only. */
  archivePayloads: boolean;
}
