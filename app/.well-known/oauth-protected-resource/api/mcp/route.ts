import { mcpResourceUrl, requestOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

// RFC 9728 protected resource metadata for the MCP endpoint.
export async function GET(req: Request) {
  return Response.json({
    resource: mcpResourceUrl(req),
    authorization_servers: [requestOrigin(req)],
    bearer_methods_supported: ["header"],
    scopes_supported: ["mcp"],
    resource_name: "Ma Mangathèque MCP",
  });
}
