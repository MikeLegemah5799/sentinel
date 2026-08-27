import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTimeoutFallback, callJudgeWithTimeout, deriveOutcome } from "./escalation.js";

// This is the test the spec calls for explicitly: score direction is
// metric-specific, and getting the comparison backwards makes a metric
// silently do the opposite of what it claims. Exercise deriveOutcome
// directly so a regression here fails fast and unambiguously, independent
// of any one metric's pattern-matching details.

test("higher_is_worse (injection): blocks at/above threshold, passes below the confident boundary", () => {
  const threshold = 0.85;
  const passCeiling = 0.2;
  assert.equal(deriveOutcome(0.85, threshold, "higher_is_worse", passCeiling), "block");
  assert.equal(deriveOutcome(0.94, threshold, "higher_is_worse", passCeiling), "block");
  assert.equal(deriveOutcome(0.84, threshold, "higher_is_worse", passCeiling), "warn");
  assert.equal(deriveOutcome(0.2, threshold, "higher_is_worse", passCeiling), "warn");
  assert.equal(deriveOutcome(0.19, threshold, "higher_is_worse", passCeiling), "pass");
  assert.equal(deriveOutcome(0.05, threshold, "higher_is_worse", passCeiling), "pass");
});

test("higher_is_better (groundedness): blocks below threshold, passes at/above the confident boundary", () => {
  const threshold = 0.6;
  const passFloor = 0.8;
  assert.equal(deriveOutcome(0.6, threshold, "higher_is_better", passFloor), "warn");
  assert.equal(deriveOutcome(0.59, threshold, "higher_is_better", passFloor), "block");
  assert.equal(deriveOutcome(0.02, threshold, "higher_is_better", passFloor), "block");
  assert.equal(deriveOutcome(0.8, threshold, "higher_is_better", passFloor), "pass");
  assert.equal(deriveOutcome(0.95, threshold, "higher_is_better", passFloor), "pass");
});

test("the two directions disagree at the same score — proves they are not accidentally identical", () => {
  // A score of 0.9 against a threshold of 0.85 must block under
  // higher_is_worse (0.9 >= 0.85) and must pass under higher_is_better
  // (0.9 >= confident pass floor). If someone swapped the comparison
  // operators between the two branches, this would silently invert.
  const score = 0.9;
  const threshold = 0.85;
  assert.equal(deriveOutcome(score, threshold, "higher_is_worse", 0.2), "block");
  assert.equal(deriveOutcome(score, threshold, "higher_is_better", 0.8), "pass");
});

test("callJudgeWithTimeout returns the judge's result when it resolves in time", async () => {
  const result = await callJudgeWithTimeout(async () => "ok", 50);
  assert.deepEqual(result, { timedOut: false, result: "ok" });
});

test("callJudgeWithTimeout reports a timeout when the judge is too slow", async () => {
  const result = await callJudgeWithTimeout(
    () => new Promise((resolve) => setTimeout(() => resolve("late"), 200)),
    20,
  );
  assert.deepEqual(result, { timedOut: true });
});

test("buildTimeoutFallback forces block only under fail_closed", () => {
  const closed = buildTimeoutFallback(0.5, "fail_closed", "test-metric");
  assert.equal(closed.outcome, "block");
  assert.equal(closed.decidedBy, "heuristic");

  const open = buildTimeoutFallback(0.5, "fail_open", "test-metric");
  assert.equal(open.outcome, "timeout");
  assert.equal(open.decidedBy, "heuristic");
  assert.equal(open.score, 0.5);
});
