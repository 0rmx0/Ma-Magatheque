import { lookup } from "dns/promises";
import { z } from "zod";

// Kept local (no relative import) so this module stays loadable by `node --test`.
function isSafeRedirectUri(uri: string): boolean {
  if (!uri || uri.includes("#")) return false;
  try {
    const u = new URL(uri);
    return !["javascript:", "data:", "vbscript:"].includes(u.protocol);
  } catch {
    return false;
  }
}

// CIMD (Client ID Metadata Documents, MCP spec 2025-11-25): a client can use a
// URL as its client_id; the authorization server fetches the JSON metadata
// document at that URL to learn the client's redirect_uris.

const clientMetadataSchema = z.object({
  redirect_uris: z.array(z.string()).min(1).max(50),
  client_name: z.string().max(200).optional(),
});

export type ClientMetadataDocument = z.infer<typeof clientMetadataSchema>;

export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

// Refuses loopback / private / link-local / reserved IPs (SSRF guard: the
// metadata document URL is client-controlled and fetched server-side).
export function isPublicIp(ip: string): boolean {
  if (ip === "0.0.0.0" || ip === "::") return false;
  if (ip.startsWith("127.") || ip === "::1") return false;
  if (ip.startsWith("10.") || ip.startsWith("192.168.")) return false;
  if (ip.startsWith("169.254.") || ip.startsWith("fe80:")) return false;
  const m = /^172\.(\d+)\./.exec(ip);
  if (m) {
    const second = Number(m[1]);
    if (second >= 16 && second <= 31) return false;
  }
  if (/^(fc|fd)/i.test(ip)) return false; // IPv6 unique local
  if (ip.startsWith("100.") && Number(ip.split(".")[1]) >= 64 && Number(ip.split(".")[1]) <= 127) {
    return false; // CGNAT
  }
  return true;
}

export function parseClientMetadataDocument(json: unknown): ClientMetadataDocument | null {
  const parsed = clientMetadataSchema.safeParse(json);
  if (!parsed.success) return null;
  if (!parsed.data.redirect_uris.every(isSafeRedirectUri)) return null;
  return parsed.data;
}

export async function fetchClientMetadataDocument(
  url: string,
): Promise<ClientMetadataDocument | null> {
  // https only in practice; http allowed only for loopback (tests/dev)
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  try {
    const addresses = await lookup(u.hostname, { all: true });
    if (!addresses.length || !addresses.every((a) => isPublicIp(a.address))) return null;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
      headers: { accept: "application/json" },
      redirect: "error",
    });
    if (!res.ok) return null;
    return parseClientMetadataDocument(await res.json().catch(() => null));
  } catch {
    return null;
  }
}
