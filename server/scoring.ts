// Rolls up N verdicts into one EvaluationResult: an aggregated action and a
// trust score. Both are explicitly simple placeholders, not calibrated
// metrics — see the penalty table below.

import type { Action, EvaluationResult, TenantPolicy, Verdict } from "../contracts/types.js";

/**
 * PLACEHOLDER penalty table: not calibrated against any incident data, just
 * a starting point. Revisit once there's real verdict volume to tune
 * against — don't read more precision into 100 - penalties than is there.
 */
const TRUST_SCORE_PENALTIES: Record<Verdict["outcome"], number> = {
  pass: 0,
  warn: 15,
  block: 40,
  timeout: 25,
};

function aggregateAction(verdicts: Verdict[], aggregation: TenantPolicy["aggregation"]): Action {
  const hasBlock = verdicts.some((v) => v.outcome === "block");
  if (hasBlock) return "block";

  if (aggregation === "strictest") {
    const hasWarnOrTimeout = verdicts.some((v) => v.outcome === "warn" || v.outcome === "timeout");
    return hasWarnOrTimeout ? "warn" : "allow";
  }

  // "weighted": same placeholder spirit as the trust score table below —
  // any non-zero total penalty warrants a warn, short of an outright block.
  const totalPenalty = verdicts.reduce((sum, v) => sum + TRUST_SCORE_PENALTIES[v.outcome], 0);
  return totalPenalty > 0 ? "warn" : "allow";
}

function computeTrustScore(verdicts: Verdict[]): number {
  const totalPenalty = verdicts.reduce((sum, v) => sum + TRUST_SCORE_PENALTIES[v.outcome], 0);
  return Math.max(0, 100 - totalPenalty);
}

export function buildEvaluationResult(
  requestId: string,
  verdicts: Verdict[],
  policy: TenantPolicy,
): EvaluationResult {
  return {
    requestId,
    verdicts,
    action: aggregateAction(verdicts, policy.aggregation),
    trustScore: computeTrustScore(verdicts),
    totalLatencyMs: verdicts.reduce((sum, v) => sum + v.latencyMs, 0),
  };
}
