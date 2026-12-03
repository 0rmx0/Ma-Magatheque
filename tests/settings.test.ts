import { test } from "node:test";
import assert from "node:assert/strict";

const {
  parseBoolSetting,
  isRegistrationOpenValue,
  REGISTRATION_OPEN_KEY,
  MCP_API_KEY_HASH_KEY,
  MCP_API_KEY_LAST4_KEY,
  generateApiKey,
} = await import("../lib/settings.ts");

test("missing setting falls back to the default", () => {
  assert.equal(parseBoolSetting(null, true), true);
  assert.equal(parseBoolSetting(undefined, false), false);
  assert.equal(parseBoolSetting("", true), true);
});

test("only the exact string 'true' is true", () => {
  assert.equal(parseBoolSetting("true", false), true);
  assert.equal(parseBoolSetting("false", true), false);
  assert.equal(parseBoolSetting("1", true), false);
  assert.equal(parseBoolSetting("yes", true), false);
});

test("registration is open by default (existing installs unchanged)", () => {
  assert.equal(isRegistrationOpenValue(null), true);
  assert.equal(isRegistrationOpenValue(undefined), true);
  assert.equal(isRegistrationOpenValue("true"), true);
  assert.equal(isRegistrationOpenValue("false"), false);
});

test("setting key is stable", () => {
  assert.equal(REGISTRATION_OPEN_KEY, "registrationOpen");
  assert.equal(MCP_API_KEY_HASH_KEY, "mcpApiKeyHash");
  assert.equal(MCP_API_KEY_LAST4_KEY, "mcpApiKeyLast4");
});

test("generateApiKey produces unique prefixed keys", () => {
  const a = generateApiKey();
  const b = generateApiKey();
  assert.ok(a.startsWith("mgtq_"));
  assert.ok(a.length > 40);
  assert.notEqual(a, b);
});
