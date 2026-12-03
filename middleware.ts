import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";

const PUBLIC_PAGES = ["/login", "/forgot-password", "/reset-password", "/oauth/consent"];
const PUBLIC_API = [
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/forgot-password",
  "/api/auth/reset-password",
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
  if (pathname.startsWith("/.well-known/")) {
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
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("redirect", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon.svg|logo.svg|logo-192.png|logo-512.png).*)",
  ],
};
