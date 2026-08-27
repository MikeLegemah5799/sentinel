// Shared escalation-ladder mechanics used by every metric in this folder:
// racing a judge call against its own maxJudgeLatencyMs, falling back on
// timeout per tenant policy, and deriving pass/warn/block from a score whose
// direction is metric-specific. Metric-specific detection logic (patterns,
// citation extraction, ...) stays in each metric's own file — this file only
// owns the plumbing that would otherwise be duplicated between them.

import type { DecidedBy, MetricPolicy, OnTimeout, Outcome, Verdict } from "../contracts/types.js";

export type ScoreDirection = "higher_is_worse" | "higher_is_better";

/**
 * Derives pass/warn/block from a score.
 *
 * `threshold` is the tenant-configured block boundary; get its comparison
 * backwards for either direction and the metric silently does the opposite
 * of what it claims — see escalation.test.ts for the regression test.
 *
 * `confidentBoundary` is the metric's own escalation-band edge for the
 * *opposite* end (the confident-pass ceiling for a higher_is_worse metric,
 * or the confident-pass floor for a higher_is_better metric). Everything
 * between the two boundaries is "warn" — resolved, but not with the
 * confidence of either extreme.
 */
export function deriveOutcome(
  score: number,
  threshold: number,
  direction: ScoreDirection,
  confidentBoundary: number,
): Outcome {
  if (direction === "higher_is_worse") {
    if (score >= threshold) return "block";
    if (score < confidentBoundary) return "pass";
    return "warn";
  }
  if (score < threshold) return "block";
  if (score >= confidentBoundary) return "pass";
  return "warn";
}

export type JudgeRaceResult<T> = { timedOut: false; result: T } | { timedOut: true };

/**
 * Races a judge call against the metric's own maxJudgeLatencyMs — not the
 * whole request's budget. If the judge resolves after the timeout, its
 * result is simply ignored (stub/real judges here have no network resource
 * that needs explicit cleanup).
 */
export async function callJudgeWithTimeout<T>(
  call: () => Promise<T>,
  maxJudgeLatencyMs: number,
): Promise<JudgeRaceResult<T>> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<JudgeRaceResult<T>>((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), maxJudgeLatencyMs);
  });
  const attempt = call().then((result): JudgeRaceResult<T> => ({ timedOut: false, result }));
  const winner = await Promise.race([attempt, timeout]);
  clearTimeout(timer!);
  return winner;
}

export interface TimeoutFallback {
  outcome: Outcome;
  score: number;
  reason: string;
  decidedBy: DecidedBy;
}

/**
 * What a metric returns when its judge call times out: falls back to the
 * heuristic's own estimate, forcing a block only when the tenant's policy is
 * fail_closed. On fail_open, the outcome is literally "timeout" — resolved,
 * but not with confidence either way, and explicitly not blocked.
 */
export function buildTimeoutFallback(
  heuristicEstimate: number,
  onTimeout: OnTimeout,
  metricLabel: string,
): TimeoutFallback {
  if (onTimeout === "fail_closed") {
    return {
      outcome: "block",
      score: heuristicEstimate,
      reason: `${metricLabel}: judge call exceeded maxJudgeLatencyMs; tenant policy onTimeout=fail_closed forces block`,
      decidedBy: "heuristic",
    };
  }
  return {
    outcome: "timeout",
    score: heuristicEstimate,
    reason: `${metricLabel}: judge call exceeded maxJudgeLatencyMs; tenant policy onTimeout=fail_open falls back to heuristic estimate`,
    decidedBy: "heuristic",
  };
}

export interface VerdictParts {
  score: number;
  decidedBy: DecidedBy;
  reason: string;
  citedContextIds: string[];
  judge?: { provider: string; model: string };
  /** Set only by timeout fallback paths, which bypass normal derivation. */
  outcomeOverride?: Outcome;
}

/** Builds a full Verdict from a metric's decision plus its policy/timing context. */
export function finalizeVerdict(
  metric: "injection" | "groundedness",
  metricVersion: string,
  direction: ScoreDirection,
  confidentBoundary: number,
  parts: VerdictParts,
  policy: MetricPolicy,
  startedAtMs: number,
): Verdict {
  const outcome = parts.outcomeOverride ?? deriveOutcome(parts.score, policy.threshold, direction, confidentBoundary);
  return {
    metric,
    outcome,
    score: parts.score,
    threshold: policy.threshold,
    reason: parts.reason,
    citedContextIds: parts.citedContextIds,
    decidedBy: parts.decidedBy,
    judge: parts.judge,
    metricVersion,
    latencyMs: Date.now() - startedAtMs,
    evaluatedAt: new Date().toISOString(),
  };
}
