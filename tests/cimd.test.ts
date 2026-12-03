import { test } from "node:test";
import assert from "node:assert/strict";

const { isHttpUrl, isPublicIp, normalizeIp, parseClientMetadataDocument } = await import(
  "../lib/cimd.ts"
);

test("isHttpUrl accepts only http(s) URLs", () => {
  assert.equal(isHttpUrl("https://client.example.com/metadata.json"), true);
  assert.equal(isHttpUrl("http://localhost:9000/doc"), true);
  assert.equal(isHttpUrl("mcp_abc123"), false);
  assert.equal(isHttpUrl("ai.mistral.vibe://oauth/callback"), false);
  assert.equal(isHttpUrl("not a url"), false);
});

test("isPublicIp refuses loopback/private/link-local/CGNAT", () => {
  assert.equal(isPublicIp("8.8.8.8"), true);
  assert.equal(isPublicIp("1.1.1.1"), true);
  assert.equal(isPublicIp("82.65.28.87"), true);
  assert.equal(isPublicIp("127.0.0.1"), false);
  assert.equal(isPublicIp("10.0.0.5"), false);
  assert.equal(isPublicIp("172.16.0.1"), false);
  assert.equal(isPublicIp("172.31.255.255"), false);
  assert.equal(isPublicIp("172.32.0.1"), true);
  assert.equal(isPublicIp("192.168.1.10"), false);
  assert.equal(isPublicIp("169.254.1.1"), false);
  assert.equal(isPublicIp("100.64.0.1"), false);
  assert.equal(isPublicIp("::1"), false);
  assert.equal(isPublicIp("fd00::1"), false);
  assert.equal(isPublicIp("fe80::1"), false);
  assert.equal(isPublicIp("0.0.0.0"), false);
  // IPv4-mapped IPv6 must be re-checked as IPv4
  assert.equal(isPublicIp("::ffff:127.0.0.1"), false);
  assert.equal(isPublicIp("::ffff:10.0.0.1"), false);
  assert.equal(isPublicIp("::ffff:8.8.8.8"), true);
  // NAT64 encodes any IPv4, including private ones
  assert.equal(isPublicIp("64:ff9b::127.0.0.1"), false);
  assert.equal(isPublicIp("64:ff9b::8.8.8.8"), false);
  // other reserved ranges
  assert.equal(isPublicIp("192.0.0.8"), false);
  assert.equal(isPublicIp("198.18.0.1"), false);
  assert.equal(isPublicIp("224.0.0.1"), false);
  assert.equal(isPublicIp("240.0.0.1"), false);
  assert.equal(isPublicIp("2001:db8::1"), false);
});

test("normalizeIp unwraps IPv4-mapped IPv6", () => {
  assert.equal(normalizeIp("::ffff:127.0.0.1"), "127.0.0.1");
  assert.equal(normalizeIp("8.8.8.8"), "8.8.8.8");
  assert.equal(normalizeIp("2606:4700::1"), "2606:4700::1");
});

test("parseClientMetadataDocument accepts a valid CIMD document", () => {
  const doc = parseClientMetadataDocument({
    client_name: "Vibe",
    redirect_uris: ["https://chat.mistral.ai/connector/oauth/cb", "http://localhost:9876/cb"],
  });
  assert.ok(doc);
  assert.equal(doc.client_name, "Vibe");
  assert.equal(doc.redirect_uris.length, 2);
});

test("parseClientMetadataDocument rejects invalid documents", () => {
  assert.equal(parseClientMetadataDocument(null), null);
  assert.equal(parseClientMetadataDocument({}), null);
  assert.equal(parseClientMetadataDocument({ redirect_uris: [] }), null);
  assert.equal(
    parseClientMetadataDocument({ redirect_uris: ["javascript:alert(1)"] }),
    null,
  );
  assert.equal(
    parseClientMetadataDocument({ redirect_uris: ["https://ok.example/cb#frag"] }),
    null,
  );
  assert.equal(parseClientMetadataDocument({ redirect_uris: "not-an-array" }), null);
});
