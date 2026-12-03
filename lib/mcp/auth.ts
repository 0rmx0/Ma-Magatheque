import { createHash, timingSafeEqual } from "crypto";
import { getSessionUser } from "@/lib/auth";
import { mcpResourceUrl, sameResource, verifyAccessToken } from "@/lib/oauth";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

// /api/mcp accepts three credentials:
// - an OAuth 2.1 access token issued by this app's authorization server
//   (flow: /.well-known/oauth-protected-resource -> /oauth/authorize -> /oauth/token);
// - the static MCP_API_KEY bearer (legacy, for clients that cannot do OAuth);
// - the browser session cookie (same-origin use).
// The app sits behind a YunoHost reverse proxy (SSOwat) as an outer layer, but
// /api/mcp is exempted from the session middleware so MCP clients can reach it.
export async function isMcpRequestAuthorized(req: Request): Promise<boolean> {
  const bearer = /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "");
  if (bearer) {
    const token = bearer[1].trim();
    const access = verifyAccessToken(token);
    if (access) {
      // RFC 8707: a token carrying a resource must target this MCP server.
      if (!access.resource || sameResource(access.resource, mcpResourceUrl(req))) {
        return true;
      }
      return false;
    }
    const apiKey = process.env.MCP_API_KEY;
    if (apiKey && timingSafeEqual(sha256(token), sha256(apiKey))) return true;
    return false;
  }
  return (await getSessionUser()) !== null;
}
