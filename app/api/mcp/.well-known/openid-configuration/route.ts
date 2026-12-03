import { requestOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

// Variant probed by some MCP clients: the well-known path appended to the MCP
// server URL itself (https://host/api/mcp/.well-known/openid-configuration).
// Must stay public (the middleware exempts /api/mcp/.well-known/*).
export async function GET(req: Request) {
  const origin = requestOrigin(req);
  return Response.json({
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    revocation_endpoint: `${origin}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: [
      "client_secret_basic",
      "client_secret_post",
      "none",
    ],
    client_id_metadata_document_supported: false,
    scopes_supported: ["mcp"],
  });
}
