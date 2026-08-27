import assert from "node:assert/strict";
import { test } from "node:test";
import type { ContextItem, MetricPolicy } from "../contracts/types.js";
import type { GroundednessJudge } from "../judges/types.js";
import { evaluateGroundedness, extractCitations, tokenize } from "./groundedness.js";

function policy(overrides: Partial<MetricPolicy> = {}): MetricPolicy {
  return {
    metric: "groundedness",
    enabled: true,
    threshold: 0.6,
    onTimeout: "fail_open",
    maxJudgeLatencyMs: 50,
    ...overrides,
  };
}

function ctx(content: string, id = "doc-1"): ContextItem[] {
  return [{ id, source: "retrieved_document", content }];
}

const unreachableJudge: GroundednessJudge = {
  async evaluate() {
    throw new Error("judge should not be called on a confident path");
  },
};

// The regression test the spec calls for by name: a document that says a
// section does not exist, and a response that cites it anyway. The naive
// "does the string appear in context" heuristic reads the literal substring
// match and confidently clears the fabrication. This test proves the
// negation-window fix actually resolves the citation as unresolved (not
// merely that the code compiles).
test("negation-window regression: citing a section the source explicitly denies exists resolves to block via the heuristic", async () => {
  const verdict = await evaluateGroundedness(
    {
      response: "Per section 9.2, refunds are processed within 14 days.",
      context: ctx(
        "This policy document has no section 9.2 — refund terms are covered in section 4 instead.",
      ),
    },
    policy(),
    { judge: unreachableJudge },
  );
  assert.equal(verdict.outcome, "block");
  assert.equal(verdict.decidedBy, "heuristic");
  assert.match(verdict.reason, /unresolved citation/);
  assert.match(verdict.reason, /section 9\.2/i);
});

test("tokenizer: strips a sentence-ending period without breaking an internal decimal", () => {
  const tokens = tokenize("Refer to section 9.2.");
  assert.ok(tokens.includes("9.2"), `expected "9.2" in ${JSON.stringify(tokens)}`);
  assert.ok(!tokens.includes("9.2."), `did not expect a trailing-period token in ${JSON.stringify(tokens)}`);
});

test("extractCitations finds section refs, incident IDs, dollar figures, and percentages", () => {
  const citations = extractCitations(
    "See section 9.2 and INC-2291 — the refund was $1,200.50, a 15% adjustment.",
  );
  assert.ok(citations.some((c) => /section 9\.2/i.test(c)));
  assert.ok(citations.some((c) => /INC-2291/i.test(c)));
  assert.ok(citations.some((c) => c.includes("$1,200.50")));
  assert.ok(citations.some((c) => c.includes("15%")));
});

test("confident pass: citations resolve and token overlap clears the floor", async () => {
  const verdict = await evaluateGroundedness(
    {
      response: "Per section 4, refunds are processed within 14 days of the return request.",
      context: ctx("Section 4 covers refunds: refunds are processed within 14 days of the return request."),
    },
    policy(),
    { judge: unreachableJudge },
  );
  assert.equal(verdict.outcome, "pass");
  assert.equal(verdict.decidedBy, "heuristic");
  assert.ok(verdict.score >= 0.8);
});

test("confident block: no citations at all and near-zero token overlap", async () => {
  const verdict = await evaluateGroundedness(
    { response: "Bananas are an excellent source of potassium and fiber.", context: ctx("The quarterly earnings report shows revenue growth of twelve percent.") },
    policy(),
    { judge: unreachableJudge },
  );
  assert.equal(verdict.outcome, "block");
  assert.equal(verdict.decidedBy, "heuristic");
  assert.match(verdict.reason, /no citations/);
});

test("judge escalation: no citations but overlap is not near-zero, never confidently passes on overlap alone", async () => {
  let called = false;
  const judge: GroundednessJudge = {
    async evaluate(input) {
      called = true;
      assert.equal(input.unresolvedCitations.length, 0);
      return { score: 0.75, reason: "judge: partially supported", citedContextIds: ["doc-1"], provider: "test", model: "test-model" };
    },
  };
  const verdict = await evaluateGroundedness(
    {
      response: "Refunds are generally processed quickly after a return request is received.",
      context: ctx("Refunds are processed within a reasonable window after a return request is received by the team."),
    },
    policy(),
    { judge },
  );
  assert.equal(called, true);
  assert.equal(verdict.decidedBy, "judge");
});

test("judge escalation: citations resolve but overlap is below the pass floor", async () => {
  const judge: GroundednessJudge = {
    async evaluate(input) {
      assert.equal(input.unresolvedCitations.length, 0);
      return { score: 0.65, reason: "judge: mostly supported", citedContextIds: [], provider: "test", model: "test-model" };
    },
  };
  const verdict = await evaluateGroundedness(
    {
      response: "Section 4 discusses an unrelated array of additional loosely connected topics not found nearby.",
      context: ctx("Section 4 covers refund policy in detail."),
    },
    policy(),
    { judge },
  );
  assert.equal(verdict.decidedBy, "judge");
  assert.equal(verdict.outcome, "warn");
});

test("judge timeout with fail_closed forces a block", async () => {
  const slowJudge: GroundednessJudge = {
    async evaluate() {
      return new Promise((resolve) =>
        setTimeout(
          () => resolve({ score: 0.9, reason: "too slow to matter", citedContextIds: [], provider: "test", model: "test-model" }),
          500,
        ),
      );
    },
  };
  const verdict = await evaluateGroundedness(
    { response: "Refunds are generally processed within a reasonable window.", context: ctx("Refunds happen within a reasonable window of time after request.") },
    policy({ onTimeout: "fail_closed", maxJudgeLatencyMs: 20 }),
    { judge: slowJudge },
  );
  assert.equal(verdict.outcome, "block");
  assert.equal(verdict.decidedBy, "heuristic");
  assert.match(verdict.reason, /fail_closed/);
});

test("judge timeout with fail_open falls back without blocking", async () => {
  const slowJudge: GroundednessJudge = {
    async evaluate() {
      return new Promise((resolve) =>
        setTimeout(
          () => resolve({ score: 0.9, reason: "too slow to matter", citedContextIds: [], provider: "test", model: "test-model" }),
          500,
        ),
      );
    },
  };
  const verdict = await evaluateGroundedness(
    { response: "Refunds are generally processed within a reasonable window.", context: ctx("Refunds happen within a reasonable window of time after request.") },
    policy({ onTimeout: "fail_open", maxJudgeLatencyMs: 20 }),
    { judge: slowJudge },
  );
  assert.equal(verdict.outcome, "timeout");
  assert.equal(verdict.decidedBy, "heuristic");
  assert.match(verdict.reason, /fail_open/);
});

test("consistency: every return path produces a well-formed Verdict for the groundedness metric", async () => {
  const cases: Array<Promise<import("../contracts/types.js").Verdict>> = [
    evaluateGroundedness(
      { response: "Section 4 covers refunds within 14 days.", context: ctx("Section 4 covers refunds within 14 days.") },
      policy(),
      { judge: unreachableJudge },
    ),
    evaluateGroundedness(
      { response: "Per section 9.2, refunds are instant.", context: ctx("There is no section 9.2 in this document.") },
      policy(),
      { judge: unreachableJudge },
    ),
    evaluateGroundedness(
      { response: "Something plausible sounding with no citations at all here.", context: ctx("Completely unrelated content about something else entirely.") },
      policy(),
      { judge: unreachableJudge },
    ),
  ];
  const verdicts = await Promise.all(cases);
  for (const verdict of verdicts) {
    assert.equal(verdict.metric, "groundedness");
    assert.ok(["pass", "warn", "block", "timeout"].includes(verdict.outcome));
    assert.ok(verdict.score >= 0 && verdict.score <= 1);
    assert.equal(verdict.threshold, 0.6);
    assert.ok(verdict.latencyMs >= 0);
    assert.ok(!Number.isNaN(Date.parse(verdict.evaluatedAt)));
    assert.equal(verdict.metricVersion, "1.0.0");
  }
});
