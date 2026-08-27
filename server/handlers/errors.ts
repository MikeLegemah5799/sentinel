// Shared handler errors. Kept out of individual handler files so handlers
// don't import from each other.

export class TenantNotProvisionedError extends Error {
  constructor(tenantId: string) {
    super(`Tenant '${tenantId}' is not provisioned`);
    this.name = "TenantNotProvisionedError";
  }
}

export class MetricDisabledError extends Error {
  constructor(tenantId: string, metric: string) {
    super(`Metric '${metric}' is disabled (or not configured) for tenant '${tenantId}'`);
    this.name = "MetricDisabledError";
  }
}
