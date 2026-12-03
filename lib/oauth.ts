import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";


// Same secret as the session cookie (lib/session.ts), duplicated here so this
// module stays importable by `node --test` without path aliases/extensions.
let devSecret: string | null = null;

function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is not set");
  }
  if (!devSecret) devSecret = randomBytes(32).toString("hex");
  return devSecret;
}

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 h, stateless HMAC
export const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 j
export const AUTH_CODE_TTL_SECONDS = 10 * 60; // 10 min
export const SUPPORTED_SCOPES = ["mcp"];
export const MCP_RESOURCE_PATH = "/api/mcp";

type HeaderLike = { get(name: string): string | null };

// Canonical public origin. APP_URL (e.g. "https://mamangatheque.t4rdis.xyz")
// is authoritative when set — required in production — so that public URLs
// (reset links, OAuth issuer/resource, redirects, WWW-Authenticate) can never
// be poisoned via client-controlled Host / X-Forwarded-Host headers.
// Without APP_URL (dev), fall back to request headers.
export function canonicalOrigin(): string {
  const appUrl = process.env.APP_URL;
  if (appUrl) {
    try {
      return new URL(appUrl).origin;
    } catch {
      throw new Error("APP_URL is not a valid URL");
    }
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("APP_URL is not set");
  }
  return "";
}

export function originFromHeaders(h: HeaderLike): string {
  const canonical = canonicalOrigin();
  if (canonical) return canonical;
  const proto = h.get("x-forwarded-proto") ?? "http";
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}

export function requestOrigin(req: Request): string {
  return originFromHeaders(req.headers);
}

// Rejects cross-origin requests on mutating endpoints (login CSRF guard):
// if an Origin header is present, its host must match APP_URL.
export function assertSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser clients (curl, MCP) send no Origin
  const canonical = canonicalOrigin();
  if (canonical) {
    try {
      return new URL(origin).host === new URL(canonical).host;
    } catch {
      return false;
    }
  }
  return true; // dev without APP_URL: skip
}

export function mcpResourceUrl(req: Request): string {
  return `${requestOrigin(req)}${MCP_RESOURCE_PATH}`;
}

export function protectedResourceMetadataUrl(req: Request): string {
  return `${requestOrigin(req)}/.well-known/oauth-protected-resource${MCP_RESOURCE_PATH}`;
}

export function generateToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function sha256(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

export function safeEqualSha256(a: string, b: string): boolean {
  return timingSafeEqual(sha256(a), sha256(b));
}

// Compares a plain token against its stored sha256 hex hash.
export function verifyTokenHash(token: string, storedHash: string): boolean {
  const given = sha256(token);
  const expected = Buffer.from(storedHash, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function pkceChallengeFromVerifier(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function isValidCodeChallenge(challenge: string): boolean {
  return /^[A-Za-z0-9\-_]{43}$/.test(challenge);
}

export function isValidCodeVerifier(verifier: string): boolean {
  return /^[A-Za-z0-9\-_]{43,128}$/.test(verifier);
}

// Allowed redirect URIs: https, http loopback for desktop MCP clients
// (http://localhost:<port>/callback), and custom schemes for native apps
// (e.g. ai.mistral.vibe://oauth/callback, RFC 8252). A host is required for
// custom schemes so host-less dangerous schemes (javascript:, data:) are
// rejected. No fragment ever.
export function isValidRedirectUri(uri: string): boolean {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return true;
    if (u.protocol === "http:") {
      const h = u.hostname;
      return (
        h === "localhost" ||
        h === "127.0.0.1" ||
        h === "[::1]" ||
        h.endsWith(".localhost")
      );
    }
    const special = new Set(["http:", "https:", "ws:", "wss:", "ftp:", "file:"]);
    return (
      !special.has(u.protocol) &&
      /^[a-z][a-z0-9+.-]*:$/i.test(u.protocol) &&
      u.host !== ""
    );
  } catch {
    return false;
  }
}

export function isValidScope(scope: string | null | undefined): boolean {
  if (!scope) return true;
  return scope
    .split(/\s+/)
    .filter(Boolean)
    .every((s) => SUPPORTED_SCOPES.includes(s));
}

export type AccessTokenPayload = {
  userId: string;
  clientId: string;
  scope: string | null;
  resource: string | null;
  tokenVersion: number;
};

function sign(payload: string): string {
  return createHmac("sha256", getAuthSecret()).update(payload).digest("hex");
}

export function createAccessToken(
  payload: AccessTokenPayload,
  now: number = Date.now(),
): string {
  const exp = now + ACCESS_TOKEN_TTL_SECONDS * 1000;
  const body = Buffer.from(
    JSON.stringify({
      sub: payload.userId,
      cid: payload.clientId,
      scope: payload.scope,
      res: payload.resource,
      v: payload.tokenVersion,
      exp,
    }),
    "utf8",
  ).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function verifyAccessToken(
  token: string | null | undefined,
  now: number = Date.now(),
): AccessTokenPayload | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = Buffer.from(sign(body), "utf8");
  const given = Buffer.from(signature, "utf8");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (
      typeof data?.sub !== "string" ||
      typeof data?.cid !== "string" ||
      typeof data?.exp !== "number" ||
      typeof data?.v !== "number" ||
      data.exp <= now
    ) {
      return null;
    }
    return {
      userId: data.sub,
      clientId: data.cid,
      scope: typeof data.scope === "string" ? data.scope : null,
      resource: typeof data.res === "string" ? data.res : null,
      tokenVersion: data.v,
    };
  } catch {
    return null;
  }
}

// Compare resource URLs ignoring a fragment and one trailing slash (per MCP spec).
export function sameResource(a: string, b: string): boolean {
  const norm = (u: string) => u.replace(/#.*$/, "").replace(/\/$/, "");
  return norm(a) === norm(b);
}

// Simple in-memory fixed-window rate limiter (per-process, fine for a single-instance deploy).
const buckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(
  key: string,
  max: number,
  windowMs: number,
  now: number = Date.now(),
): boolean {
  if (buckets.size > 10000) buckets.clear();
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= max) return false;
  bucket.count += 1;
  return true;
}

export function clientIp(req: Request): string {
  // The reverse proxy appends the real peer IP at the END of X-Forwarded-For
  // (proxy_add_x_forwarded_for), so the last entry is the one to trust;
  // x-real-ip (set by nginx) wins when present.
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return "unknown";
}
