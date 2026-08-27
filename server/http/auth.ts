// Bearer-token verification for the HTTP deploy target.
//
// This is a hardcoded token -> tenant map. That is fine for a bootstrap
// build and nothing more — it is explicitly NOT a real OAuth authorization
// server. It is the seam a real one (CIMD discovery, RFC 8414 metadata,
// actual token issuance/revocation) slots into later: swap the body of
// verifyBearerToken for a call to that server's introspection endpoint and
// nothing else in the HTTP entrypoint needs to change.

import type { AuthInfo } from "@modelcontextprotocol/server";

const TOKEN_TO_TENANT: Record<string, string> = {
  "sentinel-local-dev-token": "local-dev",
};

export async function verifyBearerToken(
  _req: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined;
  const tenantId = TOKEN_TO_TENANT[bearerToken];
  if (!tenantId) return undefined;
  return {
    token: bearerToken,
    clientId: tenantId,
    scopes: ["sentinel:score"],
    extra: { tenantId },
  };
}
