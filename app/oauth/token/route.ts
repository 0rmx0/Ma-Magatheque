import { timingSafeEqual } from "crypto";
import { prisma } from "@/lib/db";
import {
  assertSameOrigin,
  checkRateLimit,
  clientIp,
  hashToken,
  isValidCodeVerifier,
  mcpResourceUrl,
  pkceChallengeFromVerifier,
  sameResource,
} from "@/lib/oauth";
import { authenticateClient, issueTokens, oauthError } from "@/app/oauth/_lib";

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return oauthError(403, "invalid_request", "Forbidden");
  }
  if (!checkRateLimit(`${clientIp(req)}:token`, 20, 60_000)) {
    return oauthError(429, "temporarily_unavailable", "Too many requests");
  }
  const form = await req.formData();
  const grantType = String(form.get("grant_type") ?? "");
  const auth = await authenticateClient(req, form);
  if ("error" in auth) return auth.error;
  const client = auth.client;

  if (grantType === "authorization_code") {
    const code = String(form.get("code") ?? "");
    const redirectUri = String(form.get("redirect_uri") ?? "");
    const verifier = String(form.get("code_verifier") ?? "");
    const resource = form.get("resource") ? String(form.get("resource")) : null;
    if (resource && !sameResource(resource, mcpResourceUrl(req))) {
      return oauthError(400, "invalid_target", "resource must be this MCP server");
    }
    const record = await prisma.oAuthAuthorizationCode.findUnique({
      where: { codeHash: hashToken(code) },
    });
    if (
      !record ||
      record.usedAt ||
      record.expiresAt <= new Date() ||
      record.clientId !== client.id ||
      !safeEqual(record.redirectUri, redirectUri)
    ) {
      return oauthError(400, "invalid_grant", "Invalid or expired authorization code");
    }
    if (
      !isValidCodeVerifier(verifier) ||
      !safeEqual(pkceChallengeFromVerifier(verifier), record.codeChallenge)
    ) {
      return oauthError(400, "invalid_grant", "PKCE verification failed");
    }
    await prisma.oAuthAuthorizationCode.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    });
    return issueTokens(record.userId, client, record.scope, record.resource);
  }

  if (grantType === "refresh_token") {
    const refreshToken = String(form.get("refresh_token") ?? "");
    const record = await prisma.oAuthRefreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    });
    if (
      !record ||
      record.revokedAt ||
      record.expiresAt <= new Date() ||
      record.clientId !== client.id
    ) {
      return oauthError(400, "invalid_grant", "Invalid or revoked refresh token");
    }
    // Rotation: the old refresh token is revoked, a new pair is issued.
    await prisma.oAuthRefreshToken.update({
      where: { id: record.id },
      data: { revokedAt: new Date() },
    });
    return issueTokens(record.userId, client, record.scope, record.resource);
  }

  return oauthError(400, "unsupported_grant_type");
}
