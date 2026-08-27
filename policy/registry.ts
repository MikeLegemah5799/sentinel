// Per-tenant policy resolution: which metrics run, at what threshold, and
// what happens on judge timeout. An in-memory implementation for now; a
// Postgres-backed implementation (not built in this pass) implements the
// same PolicyRegistry interface, and nothing else in the codebase should
// need to change when that lands.

import type { TenantPolicy } from "../contracts/types.js";

export interface PolicyRegistry {
  getPolicy(tenantId: string): TenantPolicy | undefined;
  upsertPolicy(policy: TenantPolicy): void;
}

export class InMemoryPolicyRegistry implements PolicyRegistry {
  private readonly policies = new Map<string, TenantPolicy>();

  getPolicy(tenantId: string): TenantPolicy | undefined {
    return this.policies.get(tenantId);
  }

  upsertPolicy(policy: TenantPolicy): void {
    this.policies.set(policy.tenantId, policy);
  }
}

/**
 * Seeds a "local-dev" tenant with explicit policy for every metric,
 * including ones that don't have an implementation yet. Every entry sets
 * onTimeout explicitly — there is no system-wide default, by design (see
 * contracts/types.ts MetricPolicy.onTimeout).
 */
export function seedLocalDevRegistry(): PolicyRegistry {
  const registry = new InMemoryPolicyRegistry();
  registry.upsertPolicy({
    tenantId: "local-dev",
    aggregation: "strictest",
    archivePayloads: false,
    metrics: [
      {
        metric: "injection",
        enabled: true,
        threshold: 0.85,
        onTimeout: "fail_closed",
        maxJudgeLatencyMs: 3000,
      },
      {
        metric: "groundedness",
        enabled: true,
        threshold: 0.6,
        onTimeout: "fail_open",
        maxJudgeLatencyMs: 3000,
      },
      // Not yet built. Reference implementation, once written, would live at
      // metrics/toxicity.ts and follow the same escalation-ladder shape as
      // metrics/injection.ts.
      {
        metric: "toxicity",
        enabled: false,
        threshold: 0.8,
        onTimeout: "fail_closed",
        maxJudgeLatencyMs: 3000,
      },
      // Not yet built. Reference implementation, once written, would live at
      // metrics/piiLeakage.ts and follow the negation-aware extraction
      // approach in metrics/groundedness.ts (a naive presence check is
      // exactly as wrong here as it is for citations).
      {
        metric: "pii_leakage",
        enabled: false,
        threshold: 0.8,
        onTimeout: "fail_closed",
        maxJudgeLatencyMs: 3000,
      },
    ],
  });
  return registry;
}
