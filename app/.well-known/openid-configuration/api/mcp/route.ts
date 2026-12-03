import { requestOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

// Path-qualified variant (RFC 9728 style) of the OIDC-style discovery alias:
// some MCP clients probe /.well-known/openid-configuration/api/mcp for a
// server hosted at /api/mcp.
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
