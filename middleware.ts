import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

// node:crypto is used to verify the session cookie; the default edge runtime
// cannot load it.
export const runtime = "nodejs";

const PUBLIC_PAGES = ["/login", "/forgot-password", "/reset-password", "/oauth/consent"];
const PUBLIC_API = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
  "/api/auth/registration",
  // /api/mcp and the OAuth endpoints handle their own auth in the route
  // handler (bearer OAuth token, MCP_API_KEY, or session cookie).
  "/api/mcp",
  "/oauth/authorize",
  "/oauth/token",
  "/oauth/register",
  "/oauth/revoke",
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/.well-known/") || pathname.startsWith("/api/mcp/.well-known/")) {
    return NextResponse.next();
  }
  if (PUBLIC_PAGES.includes(pathname) || PUBLIC_API.includes(pathname)) {
    return NextResponse.next();
  }
  const session = verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (session) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  // Build the redirect URL from the forwarded headers: behind the nginx/YunoHost
  // reverse proxy, req.nextUrl.host is the internal one (localhost:3000).
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  const host =
    req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host;
  const loginUrl = new URL("/login", `${proto}://${host}`);
  loginUrl.searchParams.set("redirect", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|logo.svg|logo-192.png|logo-512.png).*)",
  ],
};
