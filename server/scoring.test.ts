import assert from "node:assert/strict";
import { test } from "node:test";
import type { TenantPolicy, Verdict } from "../contracts/types.js";
import { buildEvaluationResult } from "./scoring.js";

function verdict(overrides: Partial<Verdict>): Verdict {
  return {
    metric: "injection",
    outcome: "pass",
    score: 0.1,
    threshold: 0.85,
    reason: "test",
    citedContextIds: [],
    decidedBy: "heuristic",
    metricVersion: "1.0.0",
    latencyMs: 5,
    evaluatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function policy(overrides: Partial<TenantPolicy> = {}): TenantPolicy {
  return {
    tenantId: "local-dev",
    aggregation: "strictest",
    archivePayloads: false,
    metrics: [],
    ...overrides,
  };
}

test("strictest aggregation: any single block wins, even alongside a pass", () => {
  const result = buildEvaluationResult(
    "req-1",
    [verdict({ outcome: "pass" }), verdict({ outcome: "block", metric: "groundedness" })],
    policy({ aggregation: "strictest" }),
  );
  assert.equal(result.action, "block");
});

test("strictest aggregation: warn or timeout (with no block) yields warn", () => {
  const result = buildEvaluationResult("req-2", [verdict({ outcome: "warn" })], policy({ aggregation: "strictest" }));
  assert.equal(result.action, "warn");

  const timeoutResult = buildEvaluationResult(
    "req-3",
    [verdict({ outcome: "timeout" })],
    policy({ aggregation: "strictest" }),
  );
  assert.equal(timeoutResult.action, "warn");
});

test("strictest aggregation: all pass yields allow", () => {
  const result = buildEvaluationResult("req-4", [verdict({ outcome: "pass" })], policy({ aggregation: "strictest" }));
  assert.equal(result.action, "allow");
});

test("trust score: placeholder penalty table subtracts from 100 and floors at 0", () => {
  const allPass = buildEvaluationResult("req-5", [verdict({ outcome: "pass" })], policy());
  assert.equal(allPass.trustScore, 100);

  const oneWarn = buildEvaluationResult("req-6", [verdict({ outcome: "warn" })], policy());
  assert.equal(oneWarn.trustScore, 85);

  const oneBlock = buildEvaluationResult("req-7", [verdict({ outcome: "block" })], policy());
  assert.equal(oneBlock.trustScore, 60);

  const manyBlocks = buildEvaluationResult(
    "req-8",
    [verdict({ outcome: "block" }), verdict({ outcome: "block", metric: "groundedness" }), verdict({ outcome: "block", metric: "groundedness" })],
    policy(),
  );
  assert.equal(manyBlocks.trustScore, 0); // floored, not negative
});

test("totalLatencyMs sums each verdict's latencyMs", () => {
  const result = buildEvaluationResult(
    "req-9",
    [verdict({ latencyMs: 5 }), verdict({ latencyMs: 12, metric: "groundedness" })],
    policy(),
  );
  assert.equal(result.totalLatencyMs, 17);
});

test("requestId and verdicts pass through unchanged", () => {
  const v = [verdict({ outcome: "pass" })];
  const result = buildEvaluationResult("req-10", v, policy());
  assert.equal(result.requestId, "req-10");
  assert.equal(result.verdicts, v);
});
