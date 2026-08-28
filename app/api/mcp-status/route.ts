// Backs the "connected" pill on the demo dashboard. Performs a real MCP
// handshake (initialize -> tools/list) against the actual exported route
// handler in app/api/mcp/route.ts, in-process — the same technique
// scripts/http-smoke-test.ts uses. This is a genuine connectivity probe,
// not a hardcoded status.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { NextResponse } from "next/server";
import { GET as mcpRouteHandler } from "../mcp/route";

const inProcessFetch = async (url: string | URL, init?: RequestInit): Promise<Response> => {
  const req = new Request(url, init);
  return mcpRouteHandler(req);
};

export async function GET() {
  let client: Client | undefined;
  try {
    const transport = new StreamableHTTPClientTransport(new URL("http://localhost/api/mcp"), {
      fetch: inProcessFetch,
      requestInit: { headers: { Authorization: "Bearer sentinel-local-dev-token" } },
    });
    client = new Client({ name: "sentinel-status-probe", version: "0.0.1" });
    await client.connect(transport);
    const tools = await client.listTools();
    // Both read straight off the real transport after a real handshake:
    // protocolVersion is whatever the server actually negotiated in its
    // initialize response, and a stateless server (no Redis, no session
    // store — see mcp-handler's stateless Streamable HTTP transport) never
    // issues an Mcp-Session-Id, so sessionId comes back undefined.
    return NextResponse.json({
      connected: true,
      toolCount: tools.tools.length,
      protocolVersion: transport.protocolVersion ?? null,
      stateless: transport.sessionId === undefined,
    });
  } catch (err) {
    return NextResponse.json({
      connected: false,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    await client?.close().catch(() => {});
  }
}
