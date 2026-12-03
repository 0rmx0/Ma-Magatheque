import { createHmac, randomBytes, timingSafeEqual } from "crypto";

export const SESSION_COOKIE = "magatheque_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

let devSecret: string | null = null;

export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is not set");
  }
  // Random per boot in dev: tokens signed with one dev instance's fallback
  // secret are not valid on another.
  if (!devSecret) {
    devSecret = randomBytes(32).toString("hex");
  }
  return devSecret;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export function createSessionToken(
  userId: string,
  tokenVersion: number,
  now: number = Date.now(),
): string {
  const exp = now + SESSION_MAX_AGE_SECONDS * 1000;
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, v: tokenVersion, exp }),
    "utf8",
  ).toString("base64url");
  return `${payload}.${sign(payload, getAuthSecret())}`;
}

export function verifySessionToken(
  token: string | null | undefined,
  now: number = Date.now(),
): { userId: string; tokenVersion: number } | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  if (!safeEqualHex(signature, sign(payload, getAuthSecret()))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      typeof data?.uid !== "string" ||
      typeof data?.v !== "number" ||
      typeof data?.exp !== "number" ||
      data.exp <= now
    ) {
      return null;
    }
    return { userId: data.uid, tokenVersion: data.v };
  } catch {
    return null;
  }
}
