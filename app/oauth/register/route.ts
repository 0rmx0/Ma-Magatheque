import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  checkRateLimit,
  clientIp,
  generateToken,
  hashToken,
  isValidRedirectUri,
  isValidScope,
} from "@/lib/oauth";
import { oauthError } from "@/app/oauth/_lib";

const registerSchema = z.object({
  redirect_uris: z.array(z.string().url()).min(1).max(20),
  client_name: z.string().min(1).max(200).optional(),
  client_uri: z.string().url().optional(),
  grant_types: z
    .array(z.enum(["authorization_code", "refresh_token"]))
    .optional(),
  response_types: z.array(z.literal("code")).optional(),
  token_endpoint_auth_method: z
    .enum(["none", "client_secret_post", "client_secret_basic"])
    .optional(),
  scope: z.string().max(200).optional(),
});

// RFC 7591 dynamic client registration, as required by the MCP spec.
export async function POST(req: Request) {
  if (!checkRateLimit(`${clientIp(req)}:register`, 5, 60_000)) {
    return oauthError(429, "temporarily_unavailable", "Too many requests");
  }
  const body = await req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return oauthError(400, "invalid_client_metadata", "Invalid registration payload");
  }
  const { redirect_uris, scope } = parsed.data;
  if (!redirect_uris.every(isValidRedirectUri)) {
    return oauthError(
      400,
      "invalid_redirect_uri",
      "Only https URIs, http loopback (desktop clients) or custom schemes with a host (native apps), without fragment",
    );
  }
  if (!isValidScope(scope)) {
    return oauthError(400, "invalid_scope", "Supported scopes: mcp");
  }
  const authMethod = parsed.data.token_endpoint_auth_method ?? "client_secret_post";
  const clientId = `mcp_${generateToken()}`;
  const clientSecret = authMethod === "none" ? null : generateToken();
  await prisma.oAuthClient.create({
    data: {
      clientId,
      clientSecretHash: clientSecret ? hashToken(clientSecret) : null,
      name: parsed.data.client_name ?? null,
      redirectUris: redirect_uris,
      tokenEndpointAuthMethod: authMethod,
    },
  });
  return Response.json(
    {
      client_id: clientId,
      ...(clientSecret ? { client_secret: clientSecret } : {}),
      client_name: parsed.data.client_name ?? "MCP client",
      redirect_uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: authMethod,
      scope: scope ?? "mcp",
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_secret_expires_at: 0,
    },
    { status: 201 },
  );
}
