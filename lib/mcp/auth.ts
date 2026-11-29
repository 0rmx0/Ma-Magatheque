import { createHash, timingSafeEqual } from "crypto";

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

// The app sits behind a YunoHost reverse proxy (SSOwat): unauthenticated
// requests never reach Next.js. MCP_API_KEY adds an app-level bearer check on
// top of it, so /api/mcp can also be exposed as a public path for MCP clients
// that cannot complete the SSOwat login flow.
export function isMcpRequestAuthorized(req: Request): boolean {
  const apiKey = process.env.MCP_API_KEY;
  if (!apiKey) return true;
  const match = /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!match) return false;
  return timingSafeEqual(sha256(match[1].trim()), sha256(apiKey));
}
