// Vercel/Next.js HTTP entrypoint, wired to the same handler functions the
// stdio entrypoint uses. This is the thin registration glue for the HTTP
// deploy target — all the actual logic lives in server/handlers/.

import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { scoringRequestSchema } from "../../../contracts/schemas.js";
import { stubGroundednessJudge, stubInjectionJudge } from "../../../judges/stub.js";
import { seedLocalDevRegistry } from "../../../policy/registry.js";
import { checkGroundedness } from "../../../server/handlers/checkGroundedness.js";
import { flagInjection } from "../../../server/handlers/flagInjection.js";
import { verifyBearerToken } from "../../../server/http/auth.js";

const policyRegistry = seedLocalDevRegistry();

function errorResult(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true as const };
}

const baseHandler = createMcpHandler(
  (server) => {
    server.registerTool(
      "flag_injection",
      {
        title: "Flag Injection",
        description:
          "Scores a response against its context for prompt-injection risk, using Sentinel's deterministic-first escalation ladder.",
        inputSchema: scoringRequestSchema,
      },
      async (input, ctx) => {
        // Note: ctx.http.authInfo, not ctx.authInfo — verified against the
        // installed @modelcontextprotocol/server types, not assumed.
        const tenantId = ctx.http?.authInfo?.extra?.tenantId;
        if (typeof tenantId !== "string") return errorResult("no tenant resolved from auth info");
        const result = await flagInjection(input, tenantId, {
          policyRegistry,
          injectionJudge: stubInjectionJudge,
        });
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      },
    );

    server.registerTool(
      "check_groundedness",
      {
        title: "Check Groundedness",
        description:
          "Scores a response against its context for groundedness/hallucination risk, using Sentinel's deterministic-first escalation ladder.",
        inputSchema: scoringRequestSchema,
      },
      async (input, ctx) => {
        const tenantId = ctx.http?.authInfo?.extra?.tenantId;
        if (typeof tenantId !== "string") return errorResult("no tenant resolved from auth info");
        const result = await checkGroundedness(input, tenantId, {
          policyRegistry,
          groundednessJudge: stubGroundednessJudge,
        });
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      },
    );
  },
  { serverInfo: { name: "sentinel", version: "0.1.0" } },
);

const authedHandler = withMcpAuth(baseHandler, verifyBearerToken, { required: true });

export { authedHandler as GET, authedHandler as POST };
