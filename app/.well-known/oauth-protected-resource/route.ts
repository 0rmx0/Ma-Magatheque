import { mcpResourceUrl, requestOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

// Root protected-resource metadata (RFC 9728 without path): some MCP clients
// probe this URL first before the path-qualified one
// (/.well-known/oauth-protected-resource/api/mcp).
export async function GET(req: Request) {
  return Response.json({
    resource: mcpResourceUrl(req),
    authorization_servers: [requestOrigin(req)],
    bearer_methods_supported: ["header"],
    scopes_supported: ["mcp"],
    resource_name: "Ma Mangathèque MCP",
  });
}
