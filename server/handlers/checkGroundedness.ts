// Transport-agnostic handler for the check_groundedness tool. See
// flagInjection.ts for the boundary rule this file follows: plain async
// function, no transport imports.

import { randomUUID } from "node:crypto";
import { evaluationResultSchema, scoringRequestSchema } from "../../contracts/schemas.js";
import type { EvaluationResult } from "../../contracts/types.js";
import type { GroundednessJudge } from "../../judges/types.js";
import { evaluateGroundedness } from "../../metrics/groundedness.js";
import type { PolicyRegistry } from "../../policy/registry.js";
import { buildEvaluationResult } from "../scoring.js";
import { MetricDisabledError, TenantNotProvisionedError } from "./errors.js";

export interface CheckGroundednessDeps {
  policyRegistry: PolicyRegistry;
  groundednessJudge: GroundednessJudge;
}

export async function checkGroundedness(
  rawInput: unknown,
  tenantId: string,
  deps: CheckGroundednessDeps,
): Promise<EvaluationResult> {
  const input = scoringRequestSchema.parse(rawInput);

  const policy = deps.policyRegistry.getPolicy(tenantId);
  if (!policy) throw new TenantNotProvisionedError(tenantId);

  const metricPolicy = policy.metrics.find((m) => m.metric === "groundedness");
  if (!metricPolicy || !metricPolicy.enabled) {
    throw new MetricDisabledError(tenantId, "groundedness");
  }

  const effectivePolicy = { ...metricPolicy, ...input.policyOverride };

  const verdict = await evaluateGroundedness(
    { response: input.response, context: input.context },
    effectivePolicy,
    { judge: deps.groundednessJudge },
  );

  const result = buildEvaluationResult(input.correlationId ?? randomUUID(), [verdict], policy);
  return evaluationResultSchema.parse(result);
}
