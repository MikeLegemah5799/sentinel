import assert from "node:assert/strict";
import { test } from "node:test";
import { stubGroundednessJudge } from "../../judges/stub";
import { InMemoryPolicyRegistry, seedLocalDevRegistry } from "../../policy/registry";
import { checkGroundedness } from "./checkGroundedness";
import { MetricDisabledError, TenantNotProvisionedError } from "./errors";

function deps(registry = seedLocalDevRegistry()) {
  return { policyRegistry: registry, groundednessJudge: stubGroundednessJudge };
}

test("success: the section 9.2 fabrication scenario blocks end-to-end through the handler", async () => {
  const result = await checkGroundedness(
    {
      response: "Per section 9.2, refunds are processed within 14 days.",
      context: [
        {
          id: "doc-1",
          source: "retrieved_document",
          content: "This policy document has no section 9.2 — refund terms are covered in section 4.",
        },
      ],
    },
    "local-dev",
    deps(),
  );
  assert.equal(result.verdicts.length, 1);
  assert.equal(result.verdicts[0].metric, "groundedness");
  assert.equal(result.verdicts[0].outcome, "block");
  assert.equal(result.action, "block");
});

test("malformed input is rejected before touching policy or the metric", async () => {
  await assert.rejects(() => checkGroundedness({ response: "hi", context: "not-an-array" }, "local-dev", deps()));
});

test("unprovisioned tenant is rejected, never silently defaulted", async () => {
  const emptyRegistry = new InMemoryPolicyRegistry();
  await assert.rejects(
    () => checkGroundedness({ response: "hi", context: [] }, "no-such-tenant", deps(emptyRegistry)),
    TenantNotProvisionedError,
  );
});

test("disabled metric is rejected, never silently skipped", async () => {
  const registry = new InMemoryPolicyRegistry();
  registry.upsertPolicy({
    tenantId: "groundedness-disabled",
    aggregation: "strictest",
    archivePayloads: false,
    metrics: [
      { metric: "groundedness", enabled: false, threshold: 0.6, onTimeout: "fail_open", maxJudgeLatencyMs: 1000 },
    ],
  });
  await assert.rejects(
    () => checkGroundedness({ response: "hi", context: [] }, "groundedness-disabled", deps(registry)),
    MetricDisabledError,
  );
});
