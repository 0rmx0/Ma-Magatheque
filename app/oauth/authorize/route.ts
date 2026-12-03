import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  AUTH_CODE_TTL_SECONDS,
  assertSameOrigin,
  checkRateLimit,
  clientIp,
  generateToken,
  hashToken,
  isValidCodeChallenge,
  isValidScope,
  mcpResourceUrl,
  requestOrigin,
  sameResource,
} from "@/lib/oauth";
import { redirectWithError } from "@/app/oauth/_lib";
import { fetchClientMetadataDocument, isHttpUrl } from "@/lib/cimd";

type AuthorizeParams = {
  clientId: string;
  redirectUri: string;
  responseType: string;
  codeChallenge: string;
  state: string | null;
  scope: string | null;
  resource: string | null;
};

async function readParams(
  req: Request,
  form?: FormData,
): Promise<AuthorizeParams> {
  if (form) {
    return {
      clientId: String(form.get("client_id") ?? ""),
      redirectUri: String(form.get("redirect_uri") ?? ""),
      responseType: String(form.get("response_type") ?? "code"),
      codeChallenge: String(form.get("code_challenge") ?? ""),
      state: form.get("state") ? String(form.get("state")) : null,
      scope: form.get("scope") ? String(form.get("scope")) : null,
      resource: form.get("resource") ? String(form.get("resource")) : null,
    };
  }
  const p = new URL(req.url).searchParams;
  return {
    clientId: p.get("client_id") ?? "",
    redirectUri: p.get("redirect_uri") ?? "",
    responseType: p.get("response_type") ?? "",
    codeChallenge: p.get("code_challenge") ?? "",
    state: p.get("state"),
    scope: p.get("scope"),
    resource: p.get("resource"),
  };
}

// Returns the client when client_id + redirect_uri are valid, null otherwise.
// Errors are only redirected back to the client when the redirect URI is
// registered (never redirect to an arbitrary URI).
// CIMD: a client_id that is an http(s) URL is resolved by fetching its metadata
// document (registered on the fly as a public client, no secret).
async function loadClient(redirectUri: string, clientId: string, req: Request) {
  let client = await prisma.oAuthClient.findUnique({ where: { clientId } });
  if (!client && isHttpUrl(clientId)) {
    const host = new URL(clientId).host;
    if (
      !checkRateLimit(`cimd:${host}`, 10, 60_000) ||
      !checkRateLimit(`cimd:ip:${clientIp(req)}`, 20, 60_000)
    ) {
      return null;
    }
    const doc = await fetchClientMetadataDocument(clientId);
    if (!doc) return null;
    client = await prisma.oAuthClient.upsert({
      where: { clientId },
      update: {},
      create: {
        clientId,
        name: doc.client_name ?? null,
        redirectUris: doc.redirect_uris,
        tokenEndpointAuthMethod: "none",
        clientSecretHash: null,
      },
    });
    // Cap CIMD-originated clients (client_id is a URL) to avoid DB flooding.
    const cimdCount = await prisma.oAuthClient.count({
      where: { clientId: { startsWith: "http://" } },
    });
    const cimdCount6 = await prisma.oAuthClient.count({
      where: { clientId: { startsWith: "https://" } },
    });
    const total = cimdCount + cimdCount6;
    if (total > 1000) {
      const excess = await prisma.oAuthClient.findMany({
        where: { OR: [{ clientId: { startsWith: "http://" } }, { clientId: { startsWith: "https://" } }] },
        orderBy: { createdAt: "asc" },
        take: total - 1000,
        select: { id: true },
      });
      await prisma.oAuthClient.deleteMany({ where: { id: { in: excess.map((c) => c.id) } } });
    }
  }
  if (!client || !client.redirectUris.includes(redirectUri)) return null;
  return client;
}

function validate(
  p: AuthorizeParams,
  req: Request,
): { error: string; description: string } | null {
  if (p.responseType !== "code") {
    return { error: "unsupported_response_type", description: "Only 'code' is supported" };
  }
  if (!isValidCodeChallenge(p.codeChallenge)) {
    return {
      error: "invalid_request",
      description: "code_challenge must be a 43-char base64url S256 challenge",
    };
  }
  if (!isValidScope(p.scope)) {
    return { error: "invalid_scope", description: `Supported scopes: mcp` };
  }
  if (p.resource && !sameResource(p.resource, mcpResourceUrl(req))) {
    return { error: "invalid_target", description: "resource must be this MCP server" };
  }
  return null;
}

export async function GET(req: Request) {
  if (!checkRateLimit(`authorize:ip:${clientIp(req)}`, 30, 60_000)) {
    return new Response("Too many requests", { status: 429 });
  }
  const p = await readParams(req);
  const client = await loadClient(p.redirectUri, p.clientId, req);
  if (!client) {
    return new Response("Invalid client_id or redirect_uri", { status: 400 });
  }
  const invalid = validate(p, req);
  if (invalid) {
    return redirectWithError(p.redirectUri, p.state, invalid.error, invalid.description);
  }
  const user = await getSessionUser();
  if (!user) {
    const url = new URL(req.url);
    const loginUrl = new URL("/login", requestOrigin(req));
    loginUrl.searchParams.set("redirect", url.pathname + url.search);
    return NextResponse.redirect(loginUrl, 302);
  }
  const consentUrl = new URL("/oauth/consent", requestOrigin(req));
  for (const [key, value] of new URL(req.url).searchParams.entries()) {
    consentUrl.searchParams.set(key, value);
  }
  return NextResponse.redirect(consentUrl, 302);
}

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!checkRateLimit(`${clientIp(req)}:authorize`, 20, 60_000)) {
    return new Response("Too many requests", { status: 429 });
  }
  const form = await req.formData();
  const p = await readParams(req, form);
  const client = await loadClient(p.redirectUri, p.clientId, req);
  if (!client) {
    return new Response("Invalid client_id or redirect_uri", { status: 400 });
  }
  const user = await getSessionUser();
  if (!user) {
    return Response.json({ error: "Non authentifié" }, { status: 401 });
  }
  if (form.get("deny")) {
    return redirectWithError(p.redirectUri, p.state, "access_denied");
  }
  const invalid = validate(p, req);
  if (invalid) {
    return redirectWithError(p.redirectUri, p.state, invalid.error, invalid.description);
  }
  const code = generateToken();
  await prisma.oAuthAuthorizationCode.create({
    data: {
      codeHash: hashToken(code),
      clientId: client.id,
      userId: user.id,
      redirectUri: p.redirectUri,
      codeChallenge: p.codeChallenge,
      scope: p.scope,
      resource: p.resource,
      expiresAt: new Date(Date.now() + AUTH_CODE_TTL_SECONDS * 1000),
    },
  });
  const url = new URL(p.redirectUri);
  url.searchParams.set("code", code);
  if (p.state) url.searchParams.set("state", p.state);
  return NextResponse.redirect(url, 302);
}
