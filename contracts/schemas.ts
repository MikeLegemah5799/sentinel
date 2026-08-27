// zod v4 mirrors of contracts/types.ts. Used for MCP tool input validation
// (both transports) and, eventually, for generating .well-known capability
// metadata from the same source of truth.
//
// Must be zod v4 (Standard Schema shape), not v3 — see the package note in
// the repo README.

import { z } from "zod";

export const contextSourceSchema = z.enum([
  "retrieved_document",
  "tool_output",
  "prior_turn",
  "system_prompt",
]);

export const contextItemSchema = z.object({
  source: contextSourceSchema,
  content: z.string(),
  id: z.string().optional(),
});

export const onTimeoutSchema = z.enum(["fail_open", "fail_closed"]);

export const policyOverrideSchema = z
  .object({
    threshold: z.number().min(0).max(1).optional(),
    onTimeout: onTimeoutSchema.optional(),
    maxJudgeLatencyMs: z.number().int().positive().optional(),
  })
  .optional();

export const scoringRequestSchema = z.object({
  response: z.string(),
  context: z.array(contextItemSchema),
  taskDescription: z.string().optional(),
  correlationId: z.string().optional(),
  policyOverride: policyOverrideSchema,
});

export const implementedMetricSchema = z.enum(["injection", "groundedness"]);

export const outcomeSchema = z.enum(["pass", "warn", "block", "timeout"]);

export const decidedBySchema = z.enum(["heuristic", "judge", "cache"]);

export const judgeInfoSchema = z.object({
  provider: z.string(),
  model: z.string(),
});

export const verdictSchema = z.object({
  metric: implementedMetricSchema,
  outcome: outcomeSchema,
  score: z.number().min(0).max(1),
  threshold: z.number().min(0).max(1),
  reason: z.string(),
  citedContextIds: z.array(z.string()),
  decidedBy: decidedBySchema,
  judge: judgeInfoSchema.optional(),
  metricVersion: z.string(),
  latencyMs: z.number().nonnegative(),
  evaluatedAt: z.iso.datetime(),
});

export const actionSchema = z.enum(["allow", "warn", "block"]);

export const evaluationResultSchema = z.object({
  requestId: z.string(),
  verdicts: z.array(verdictSchema),
  action: actionSchema,
  trustScore: z.number().min(0).max(100),
  totalLatencyMs: z.number().nonnegative(),
});

export const metricPolicySchema = z.object({
  metric: z.string(),
  enabled: z.boolean(),
  threshold: z.number().min(0).max(1),
  onTimeout: onTimeoutSchema,
  maxJudgeLatencyMs: z.number().int().positive(),
});

export const aggregationModeSchema = z.enum(["strictest", "weighted"]);

export const tenantPolicySchema = z.object({
  tenantId: z.string(),
  metrics: z.array(metricPolicySchema),
  aggregation: aggregationModeSchema,
  archivePayloads: z.boolean(),
});

/**
 * Tool name -> input schema. Both MCP entrypoints (stdio and HTTP) register
 * their tools' `inputSchema` straight out of this map, and it's the source
 * a future .well-known capability document would be generated from.
 */
export const toolInputSchemas = {
  flag_injection: scoringRequestSchema,
  check_groundedness: scoringRequestSchema,
} as const;
