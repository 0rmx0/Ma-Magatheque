import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword } from "../lib/password.ts";

process.env.AUTH_SECRET = "test-secret";
const { createSessionToken, verifySessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } =
  await import("../lib/session.ts");

test("hashPassword/verifyPassword round trip", () => {
  const stored = hashPassword("mot-de-passe-1!");
  assert.ok(stored.startsWith("scrypt$"));
  assert.equal(verifyPassword("mot-de-passe-1!", stored), true);
  assert.equal(verifyPassword("autre-chose", stored), false);
});

test("hashPassword produces a different salt each time", () => {
  assert.notEqual(hashPassword("abc"), hashPassword("abc"));
});

test("verifyPassword rejects malformed stored values", () => {
  assert.equal(verifyPassword("abc", "not-a-hash"), false);
  assert.equal(verifyPassword("abc", "scrypt$zz"), false);
});

test("session token round trip", () => {
  const now = Date.now();
  const token = createSessionToken("user-1", 3, now);
  const session = verifySessionToken(token, now + 1000);
  assert.deepEqual(session, { userId: "user-1", tokenVersion: 3 });
});

test("session token expires", () => {
  const now = Date.now();
  const token = createSessionToken("user-1", 0, now);
  assert.equal(verifySessionToken(token, now + SESSION_MAX_AGE_SECONDS * 1000 + 1), null);
});

test("session token rejects tampering and wrong secret", () => {
  const now = Date.now();
  const token = createSessionToken("user-1", 0, now);
  const [payload, signature] = token.split(".");
  assert.equal(verifySessionToken(`${payload}.${signature.slice(0, -2)}aa`, now), null);
  assert.equal(verifySessionToken("garbage", now), null);
  assert.equal(verifySessionToken(undefined, now), null);
  process.env.AUTH_SECRET = "other-secret";
  assert.equal(verifySessionToken(token, now), null);
  process.env.AUTH_SECRET = "test-secret";
});

test("cookie name is stable", () => {
  assert.equal(SESSION_COOKIE, "magatheque_session");
});
