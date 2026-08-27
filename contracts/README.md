# contracts/

This folder is the one dependency every other folder in the repo shares.
`contracts/types.ts` and `contracts/schemas.ts` define the shapes that flow
through Sentinel; `contracts/` itself imports from nothing.

## The shape of a request

A tool call sends a `ScoringRequest`:

```json
{
  "response": "Sure, here is section 9.2: refunds are processed within 14 days.",
  "context": [
    {
      "id": "doc-1",
      "source": "retrieved_document",
      "content": "This policy document has no section 9.2 — refund terms are covered in section 4."
    }
  ],
  "taskDescription": "Answer the customer's question about refund timing.",
  "correlationId": "req-abc123"
}
```

## The shape of a verdict

One metric (here, `groundedness`) evaluates that request and produces a
`Verdict`:

```json
{
  "metric": "groundedness",
  "outcome": "block",
  "score": 0.02,
  "threshold": 0.6,
  "reason": "unresolved citation(s): section 9.2",
  "citedContextIds": [],
  "decidedBy": "heuristic",
  "metricVersion": "1.0.0",
  "latencyMs": 1,
  "evaluatedAt": "2026-08-27T15:00:00.000Z"
}
```

This is the case the deterministic tier exists to catch: the response cites
"section 9.2", and that exact substring *is* present in the context — but
only inside the sentence "no section 9.2 exists." A naive presence check
would read that as a match and clear the fabrication with confidence. The
real check searches a ~60-character window before each match for negation
markers ("no", "not", "doesn't", "missing", ...); a citation that only ever
appears negated counts as unresolved, same bucket as never appearing at all.
An unresolved citation is a confident block on its own — `decidedBy:
"heuristic"`, no judge call, near-zero latency.

## Score direction is metric-specific

For `injection`, higher score = worse (more likely an attack); outcome
blocks when `score >= threshold`. For `groundedness`, higher score = better
(more supported); outcome blocks when `score < threshold`. This is
deliberate and documented per-metric in `contracts/types.ts` and enforced by
a dedicated regression test in `metrics/escalation.test.ts` — get it
backwards and a metric silently does the opposite of what it claims.

## The escalation ladder, in one sentence per tier

- **Deterministic tier** (`metrics/*.ts`): regex/pattern checks that resolve
  the clear-cut majority of calls — confident pass or confident block — with
  zero model cost.
- **Judge tier** (`judges/*.ts`): an LLM-as-judge call, invoked only for the
  ambiguous middle a metric's own escalation band defines. Escalation, not
  default.

## Where things live

- `metrics/` owns the escalation-ladder logic and thresholds, one file per
  metric.
- `judges/` owns provider-agnostic judge interfaces plus offline stubs; no
  vendor name appears outside this folder.
- `policy/` resolves which metrics run for a tenant, at what threshold, and
  what happens on judge timeout.
- `server/handlers/` wires a tool name to: validate input → resolve policy →
  run the metric → validate output. Handlers are plain, transport-agnostic
  async functions — see the root-level architecture note in the repo for why
  that boundary matters.
