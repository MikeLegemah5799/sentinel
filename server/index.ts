#!/usr/bin/env node
// stdio entrypoint (local/desktop — Claude Desktop, Cursor). Zero-config
// local dev: hardcodes the tenant to "local-dev" because stdio is
// single-user — accepting a tenant ID as an argument would let a caller
// impersonate a different tenant for no reason. Only registers tools whose
// metric actually exists; a tool with no working handler behind it is worse
// than not listing it.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { scoringRequestSchema } from "../contracts/schemas.js";
import { stubGroundednessJudge, stubInjectionJudge } from "../judges/stub.js";
import { seedLocalDevRegistry } from "../policy/registry.js";
import { checkGroundedness } from "./handlers/checkGroundedness.js";
import { flagInjection } from "./handlers/flagInjection.js";

const TENANT_ID = "local-dev";

const policyRegistry = seedLocalDevRegistry();

const server = new McpServer({ name: "sentinel", version: "0.1.0" });

server.registerTool(
  "flag_injection",
  {
    title: "Flag Injection",
    description:
      "Scores a response against its context for prompt-injection risk, using Sentinel's deterministic-first escalation ladder.",
    inputSchema: scoringRequestSchema,
  },
  async (input) => {
    const result = await flagInjection(input, TENANT_ID, {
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
  async (input) => {
    const result = await checkGroundedness(input, TENANT_ID, {
      policyRegistry,
      groundednessJudge: stubGroundednessJudge,
    });
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
