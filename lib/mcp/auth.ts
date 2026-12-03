import { createHash, timingSafeEqual } from "crypto";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { mcpResourceUrl, sameResource, verifyAccessToken, verifyTokenHash } from "@/lib/oauth";
import { MCP_API_KEY_HASH_KEY } from "@/lib/settings";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

// /api/mcp accepts these credentials:
// - an OAuth 2.1 access token issued by this app's authorization server
//   (flow: /.well-known/oauth-protected-resource -> /oauth/authorize -> /oauth/token);
// - a static bearer API key: either the MCP_API_KEY env var (legacy) or the key
//   generated from the settings page (SHA-256 hash stored in AppSetting);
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
      if (access.resource && !sameResource(access.resource, mcpResourceUrl(req))) {
        return false;
      }
      // Revocation: the token embeds the user's tokenVersion; a password reset
      // or logout bumps it, which invalidates all outstanding access tokens.
      const user = await prisma.user.findUnique({
        where: { id: access.userId },
        select: { tokenVersion: true },
      });
      if (user && user.tokenVersion === access.tokenVersion) return true;
      return false;
    }
    const envKey = process.env.MCP_API_KEY;
    if (envKey && timingSafeEqual(sha256(token), sha256(envKey))) return true;
    const setting = await prisma.appSetting.findUnique({
      where: { key: MCP_API_KEY_HASH_KEY },
    });
    if (setting && verifyTokenHash(token, setting.value)) return true;
    return false;
  }
  return (await getSessionUser()) !== null;
}
