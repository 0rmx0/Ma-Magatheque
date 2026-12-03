import { lookup } from "dns/promises";
import http from "http";
import https from "https";
import { z } from "zod";

// CIMD (Client ID Metadata Documents, MCP spec 2025-11-25): a client can use a
// URL as its client_id; the authorization server fetches the JSON metadata
// document at that URL to learn the client's redirect_uris.
//
// SSRF hardening: the URL is client-controlled and fetched server-side, so
//  - DNS is validated AT CONNECT TIME via a custom `lookup` passed to
//    https.request (no lookup-then-fetch TOCTOU / rebinding window);
//  - only public IPs are allowed (loopback/private/link-local/NAT64/etc. refused);
//  - https only, except literal loopback hostnames (dev/tests);
//  - no userinfo, no non-standard ports, no redirects;
//  - response body capped at 64 KB.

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

// Normalizes IPv4-mapped IPv6 (::ffff:a.b.c.d) to IPv4 for re-checking.
export function normalizeIp(ip: string): string {
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  return m ? m[1] : ip;
}

// Refuses loopback / private / link-local / CGNAT / multicast / reserved IPs.
export function isPublicIp(ip: string): boolean {
  ip = normalizeIp(ip);
  if (ip.includes(":")) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return false;
    if (lower.startsWith("fe80:") || lower.startsWith("ff")) return false; // link-local / multicast
    if (/^(fc|fd)/.test(lower)) return false; // IPv6 ULA
    if (lower.startsWith("64:ff9b::")) return false; // NAT64 encodes any IPv4
    if (lower.startsWith("::")) return false; // ::/96 IPv4-compatible (deprecated)
    if (lower.startsWith("2001:db8::")) return false; // documentation
    return true;
  }
  const parts = ip.split(".");
  if (parts.length !== 4 || parts.some((p) => !/^\d+$/.test(p) || Number(p) > 255)) return false;
  const [a, b] = parts.map(Number);
  if (a === 0 || a === 10 || a === 127) return false; // 0.0.0.0/8, private, loopback
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT 100.64.0.0/10
  if (a === 169 && b === 254) return false; // link-local
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && (b === 0 || b === 168)) return false; // 192.0.0.0/24, private
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmark 198.18.0.0/15
  if (a >= 224) return false; // multicast 224/4 + reserved 240/4
  return true;
}

// Same strict rule as DCR (duplicated here to keep this module loadable by
// `node --test`, which cannot resolve extensionless relative imports).
function isSafeRedirectUri(uri: string): boolean {
  if (!uri || uri.includes("#")) return false;
  try {
    const u = new URL(uri);
    if (["javascript:", "data:", "vbscript:"].includes(u.protocol)) return false;
    if (u.protocol === "https:") return true;
    if (u.protocol === "http:") {
      const h = u.hostname;
      return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h.endsWith(".localhost");
    }
    const special = new Set(["http:", "https:", "ws:", "wss:", "ftp:", "file:"]);
    return !special.has(u.protocol) && /^[a-z][a-z0-9+.-]*:$/i.test(u.protocol) && u.host !== "";
  } catch {
    return false;
  }
}

export function parseClientMetadataDocument(json: unknown): ClientMetadataDocument | null {
  const parsed = clientMetadataSchema.safeParse(json);
  if (!parsed.success) return null;
  if (!parsed.data.redirect_uris.every(isSafeRedirectUri)) return null;
  return parsed.data;
}

const MAX_BODY = 64 * 1024;
const FETCH_TIMEOUT_MS = 10_000;

// Custom lookup used at connect time: every resolved address must be public.
const validatingLookup = (async (
  hostname: string,
  options: { all?: boolean },
  callback: (err: Error | null, address?: unknown, family?: number) => void,
) => {
  try {
    const all = options.all
      ? await lookup(hostname, { all: true })
      : [await lookup(hostname)];
    const bad = all.find((a) => !isPublicIp(a.address));
    if (bad) {
      callback(new Error(`blocked non-public IP ${bad.address} for ${hostname}`), null as never);
      return;
    }
    if (options.all) {
      callback(null, all as never);
    } else {
      callback(null, all[0].address, all[0].family as never);
    }
  } catch (err) {
    callback(err as Error);
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
}) as any;

function fetchText(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    let u: URL;
    try {
      u = new URL(url);
    } catch {
      resolve(null);
      return;
    }
    if (u.username || u.password) return resolve(null);
    if (u.port && u.port !== "443" && u.port !== "80") return resolve(null);
    const isLoopbackHost =
      u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
    if (u.protocol === "https:") {
      // https only, except literal loopback (dev/tests)
    } else if (u.protocol === "http:" && isLoopbackHost) {
      // allowed for local tests
    } else {
      resolve(null);
      return;
    }
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === "https:" ? 443 : 80),
        path: u.pathname + u.search,
        method: "GET",
        lookup: validatingLookup as never,
        timeout: FETCH_TIMEOUT_MS,
        headers: { accept: "application/json", "user-agent": "ma-magatheque-cimd/1.0" },
        rejectUnauthorized: true,
      },
      (res) => {
        // Never follow redirects (redirect target would bypass the lookup guard).
        if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400) {
          res.resume();
          resolve(null);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          resolve(null);
          return;
        }
        const len = Number(res.headers["content-length"] ?? 0);
        if (len > MAX_BODY) {
          res.resume();
          resolve(null);
          return;
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk: string) => {
          body += chunk;
          if (body.length > MAX_BODY) {
            req.destroy();
            resolve(null);
          }
        });
        res.on("end", () => resolve(body));
        res.on("error", () => resolve(null));
      },
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(null);
    });
    req.on("error", () => resolve(null));
    req.end();
  });
}

export async function fetchClientMetadataDocument(
  url: string,
): Promise<ClientMetadataDocument | null> {
  if (!isHttpUrl(url)) return null;
  try {
    const text = await fetchText(url);
    if (!text) return null;
    return parseClientMetadataDocument(JSON.parse(text));
  } catch {
    return null;
  }
}
