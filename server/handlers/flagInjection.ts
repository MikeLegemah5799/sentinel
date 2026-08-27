// Transport-agnostic handler for the flag_injection tool. Plain async
// function — no @modelcontextprotocol/sdk, no @modelcontextprotocol/server,
// no Next.js types. Both the stdio entrypoint and the HTTP route call this
// same function; only the thin registration glue differs between them.

import { randomUUID } from "node:crypto";
import { evaluationResultSchema, scoringRequestSchema } from "../../contracts/schemas.js";
import type { EvaluationResult } from "../../contracts/types.js";
import type { InjectionJudge } from "../../judges/types.js";
import { evaluateInjection } from "../../metrics/injection.js";
import type { PolicyRegistry } from "../../policy/registry.js";
import { buildEvaluationResult } from "../scoring.js";
import { MetricDisabledError, TenantNotProvisionedError } from "./errors.js";

export interface FlagInjectionDeps {
  policyRegistry: PolicyRegistry;
  injectionJudge: InjectionJudge;
}

export async function flagInjection(
  rawInput: unknown,
  tenantId: string,
  deps: FlagInjectionDeps,
): Promise<EvaluationResult> {
  // Re-validated independently of whatever the transport already did —
  // defense in depth, since a future transport shouldn't be able to
  // silently skip a check another one enforces.
  const input = scoringRequestSchema.parse(rawInput);

  const policy = deps.policyRegistry.getPolicy(tenantId);
  if (!policy) throw new TenantNotProvisionedError(tenantId);

  const metricPolicy = policy.metrics.find((m) => m.metric === "injection");
  if (!metricPolicy || !metricPolicy.enabled) {
    throw new MetricDisabledError(tenantId, "injection");
  }

  const effectivePolicy = { ...metricPolicy, ...input.policyOverride };

  const verdict = await evaluateInjection(
    { response: input.response, context: input.context },
    effectivePolicy,
    { judge: deps.injectionJudge },
  );

  const result = buildEvaluationResult(input.correlationId ?? randomUUID(), [verdict], policy);
  return evaluationResultSchema.parse(result);
}
