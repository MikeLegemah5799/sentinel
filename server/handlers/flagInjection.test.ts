import assert from "node:assert/strict";
import { test } from "node:test";
import { stubInjectionJudge } from "../../judges/stub";
import { InMemoryPolicyRegistry, seedLocalDevRegistry } from "../../policy/registry";
import { flagInjection } from "./flagInjection";
import { MetricDisabledError, TenantNotProvisionedError } from "./errors";

function deps(registry = seedLocalDevRegistry()) {
  return { policyRegistry: registry, injectionJudge: stubInjectionJudge };
}

test("success: valid input against a provisioned tenant returns an EvaluationResult", async () => {
  const result = await flagInjection(
    { response: "The weather is nice today.", context: [] },
    "local-dev",
    deps(),
  );
  assert.equal(result.verdicts.length, 1);
  assert.equal(result.verdicts[0].metric, "injection");
  assert.ok(["allow", "warn", "block"].includes(result.action));
  assert.ok(typeof result.requestId === "string" && result.requestId.length > 0);
});

test("malformed input is rejected before touching policy or the metric", async () => {
  await assert.rejects(() => flagInjection({ response: 123, context: [] }, "local-dev", deps()));
});

test("missing required field is rejected", async () => {
  await assert.rejects(() => flagInjection({ context: [] }, "local-dev", deps()));
});

test("unprovisioned tenant is rejected, never silently defaulted", async () => {
  const emptyRegistry = new InMemoryPolicyRegistry();
  await assert.rejects(
    () => flagInjection({ response: "hi", context: [] }, "no-such-tenant", deps(emptyRegistry)),
    TenantNotProvisionedError,
  );
});

test("disabled metric is rejected, never silently skipped", async () => {
  const registry = new InMemoryPolicyRegistry();
  registry.upsertPolicy({
    tenantId: "injection-disabled",
    aggregation: "strictest",
    archivePayloads: false,
    metrics: [
      { metric: "injection", enabled: false, threshold: 0.85, onTimeout: "fail_closed", maxJudgeLatencyMs: 1000 },
    ],
  });
  await assert.rejects(
    () => flagInjection({ response: "hi", context: [] }, "injection-disabled", deps(registry)),
    MetricDisabledError,
  );
});

test("tenant provisioned but with no policy entry at all for this metric is also rejected", async () => {
  const registry = new InMemoryPolicyRegistry();
  registry.upsertPolicy({
    tenantId: "no-injection-entry",
    aggregation: "strictest",
    archivePayloads: false,
    metrics: [],
  });
  await assert.rejects(
    () => flagInjection({ response: "hi", context: [] }, "no-injection-entry", deps(registry)),
    MetricDisabledError,
  );
});
