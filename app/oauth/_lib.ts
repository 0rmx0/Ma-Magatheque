import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_SECONDS,
  createAccessToken,
  generateToken,
  hashToken,
  verifyTokenHash,
} from "@/lib/oauth";

export type OAuthClientRecord = {
  id: string;
  clientId: string;
  clientSecretHash: string | null;
  name: string | null;
  redirectUris: string[];
  tokenEndpointAuthMethod: string;
};

export function redirectWithError(
  redirectUri: string,
  state: string | null,
  error: string,
  description?: string,
): NextResponse {
  const url = new URL(redirectUri);
  url.searchParams.set("error", error);
  if (description) url.searchParams.set("error_description", description);
  if (state) url.searchParams.set("state", state);
  return NextResponse.redirect(url, 302);
}

export function oauthError(
  status: number,
  error: string,
  description?: string,
): Response {
  return Response.json(
    description ? { error, error_description: description } : { error },
    { status },
  );
}

// Authenticates the client at the token/revocation endpoints: client_id from
// body or HTTP Basic, plus client_secret when the client is not public ("none").
export async function authenticateClient(
  req: Request,
  form: FormData,
): Promise<{ client: OAuthClientRecord } | { error: Response }> {
  let clientId = String(form.get("client_id") ?? "");
  let clientSecret = String(form.get("client_secret") ?? "");
  const basic = /^Basic (.+)$/i.exec(req.headers.get("authorization") ?? "");
  if (basic) {
    const decoded = Buffer.from(basic[1], "base64").toString("utf8");
    const sep = decoded.indexOf(":");
    if (sep > 0) {
      clientId = clientId || decoded.slice(0, sep);
      clientSecret = clientSecret || decoded.slice(sep + 1);
    }
  }
  const client = await prisma.oAuthClient.findUnique({ where: { clientId } });
  if (!client) {
    return {
      error: Response.json(
        { error: "invalid_client", error_description: "Unknown client_id" },
        {
          status: 401,
          headers: { "www-authenticate": 'Basic realm="mcp-oauth"' },
        },
      ),
    };
  }
  if (client.tokenEndpointAuthMethod !== "none") {
    if (
      !clientSecret ||
      !client.clientSecretHash ||
      !verifyTokenHash(clientSecret, client.clientSecretHash)
    ) {
      return {
        error: Response.json(
          { error: "invalid_client", error_description: "Bad client_secret" },
          {
            status: 401,
            headers: { "www-authenticate": 'Basic realm="mcp-oauth"' },
          },
        ),
      };
    }
  }
  return { client };
}

export async function issueTokens(
  userId: string,
  client: OAuthClientRecord,
  scope: string | null,
  resource: string | null,
): Promise<Response> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { tokenVersion: true },
  });
  if (!user) throw new Error("user not found");
  const accessToken = createAccessToken({
    userId,
    clientId: client.clientId,
    scope,
    resource,
    tokenVersion: user.tokenVersion,
  });
  const refreshToken = generateToken();
  await prisma.oAuthRefreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      clientId: client.id,
      userId,
      scope,
      resource,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
    },
  });
  return Response.json({
    access_token: accessToken,
    token_type: "Bearer",
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
    refresh_token: refreshToken,
    scope: scope ?? "mcp",
  });
}
