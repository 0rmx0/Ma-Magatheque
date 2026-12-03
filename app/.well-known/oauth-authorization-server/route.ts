import { requestOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

// RFC 8414 authorization server metadata (MCP spec: OAuth 2.1, PKCE S256, DCR).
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
    // CIMD (client_id = URL of a metadata document) is supported: /oauth/authorize
    // fetches and registers it on the fly; dynamic client registration also works.
    client_id_metadata_document_supported: true,
    scopes_supported: ["mcp"],
    service_documentation: `${origin}/parametres`,
  });
}
