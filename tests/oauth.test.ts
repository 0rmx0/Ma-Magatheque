import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "crypto";

process.env.AUTH_SECRET = "test-secret";
const {
  createAccessToken,
  verifyAccessToken,
  pkceChallengeFromVerifier,
  isValidCodeChallenge,
  isValidCodeVerifier,
  isValidRedirectUri,
  isValidScope,
  sameResource,
  hashToken,
  generateToken,
  verifyTokenHash,
  checkRateLimit,
  canonicalOrigin,
  ACCESS_TOKEN_TTL_SECONDS,
} = await import("../lib/oauth.ts");

test("PKCE S256 challenge matches RFC 7636 appendix B example", () => {
  // RFC 7636 example: verifier "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
  // -> challenge "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
  const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  assert.equal(
    pkceChallengeFromVerifier(verifier),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
  );
  assert.equal(isValidCodeVerifier(verifier), true);
  assert.equal(isValidCodeChallenge(pkceChallengeFromVerifier(verifier)), true);
  assert.equal(isValidCodeChallenge("too-short"), false);
  assert.equal(isValidCodeVerifier("short"), false);
});

test("access token round trip", () => {
  const now = Date.now();
  const token = createAccessToken(
    { userId: "u1", clientId: "mcp_x", scope: "mcp", resource: "https://h/api/mcp", tokenVersion: 3 },
    now,
  );
  const payload = verifyAccessToken(token, now + 1000);
  assert.deepEqual(payload, {
    userId: "u1",
    clientId: "mcp_x",
    scope: "mcp",
    resource: "https://h/api/mcp",
    tokenVersion: 3,
  });
});

test("access token expires and rejects tampering / wrong secret", () => {
  const now = Date.now();
  const token = createAccessToken({ userId: "u1", clientId: "c", scope: null, resource: null, tokenVersion: 0 }, now);
  assert.equal(verifyAccessToken(token, now + ACCESS_TOKEN_TTL_SECONDS * 1000 + 1), null);
  const [body, sig] = token.split(".");
  assert.equal(verifyAccessToken(`${body}.${sig.slice(0, -2)}aa`, now), null);
  assert.equal(verifyAccessToken("garbage", now), null);
  assert.equal(verifyAccessToken(undefined, now), null);
  process.env.AUTH_SECRET = "other";
  assert.equal(verifyAccessToken(token, now), null);
  process.env.AUTH_SECRET = "test-secret";
});

test("redirect URI validation: https ok, http loopback ok, custom schemes with host ok, others rejected", () => {
  assert.equal(isValidRedirectUri("https://claude.ai/api/mcp/callback"), true);
  assert.equal(isValidRedirectUri("http://localhost:8976/callback"), true);
  assert.equal(isValidRedirectUri("http://127.0.0.1:8976/cb"), true);
  assert.equal(isValidRedirectUri("http://[::1]:8976/cb"), true);
  // Native apps (RFC 8252): custom scheme with a host is allowed
  assert.equal(isValidRedirectUri("ai.mistral.vibe://oauth/callback"), true);
  assert.equal(isValidRedirectUri("com.example.app://cb"), true);
  assert.equal(isValidRedirectUri("com.example.app:/cb"), false); // no host
  // Dangerous host-less schemes and non-http(s) without host are rejected
  assert.equal(isValidRedirectUri("javascript:alert(1)"), false);
  assert.equal(isValidRedirectUri("data:text/html,x"), false);
  assert.equal(isValidRedirectUri("ftp://example.com"), false);
  assert.equal(isValidRedirectUri("http://evil.example.com/cb"), false);
  assert.equal(isValidRedirectUri("https://example.com/cb#frag"), false);
  assert.equal(isValidRedirectUri("ai.mistral.vibe://cb#frag"), false);
  assert.equal(isValidRedirectUri("not a url"), false);
});

test("scope validation against supported scopes", () => {
  assert.equal(isValidScope(null), true);
  assert.equal(isValidScope("mcp"), true);
  assert.equal(isValidScope("mcp mcp"), true);
  assert.equal(isValidScope("admin"), false);
});

test("sameResource ignores trailing slash and fragment", () => {
  assert.equal(sameResource("https://h/api/mcp", "https://h/api/mcp/"), true);
  assert.equal(sameResource("https://h/api/mcp#f", "https://h/api/mcp"), true);
  assert.equal(sameResource("https://h/api/mcp", "https://h/api/other"), false);
});

test("tokens are random and hashed deterministically", () => {
  assert.notEqual(generateToken(), generateToken());
  assert.equal(hashToken("abc"), createHash("sha256").update("abc").digest("hex"));
});

test("verifyTokenHash checks a token against its stored sha256 hash", () => {
  const token = generateToken();
  assert.equal(verifyTokenHash(token, hashToken(token)), true);
  assert.equal(verifyTokenHash(token + "x", hashToken(token)), false);
  assert.equal(verifyTokenHash(token, "not-hex"), false);
});

test("canonicalOrigin uses APP_URL when set, throws in production without it", () => {
  const nodeEnv = process.env.NODE_ENV;
  delete process.env.APP_URL;
  process.env.NODE_ENV = "development";
  assert.equal(canonicalOrigin(), "");
  process.env.APP_URL = "https://mamangatheque.t4rdis.xyz";
  assert.equal(canonicalOrigin(), "https://mamangatheque.t4rdis.xyz");
  process.env.NODE_ENV = "production";
  delete process.env.APP_URL;
  assert.throws(() => canonicalOrigin(), /APP_URL/);
  process.env.NODE_ENV = nodeEnv;
  delete process.env.APP_URL;
});

test("rate limiter allows max then blocks, resets after window", () => {
  const now = Date.now();
  assert.equal(checkRateLimit("k", 2, 1000, now), true);
  assert.equal(checkRateLimit("k", 2, 1000, now + 1), true);
  assert.equal(checkRateLimit("k", 2, 1000, now + 2), false);
  assert.equal(checkRateLimit("k", 2, 1000, now + 1001), true);
  assert.equal(checkRateLimit("other", 2, 1000, now), true);
});
