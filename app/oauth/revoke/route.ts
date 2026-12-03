import { prisma } from "@/lib/db";
import { checkRateLimit, clientIp, hashToken } from "@/lib/oauth";
import { authenticateClient } from "@/app/oauth/_lib";

// RFC 7009 token revocation (refresh tokens). Always answers 200 on a
// well-formed request, even for unknown tokens.
export async function POST(req: Request) {
  if (!checkRateLimit(`${clientIp(req)}:revoke`, 20, 60_000)) {
    return new Response("Too many requests", { status: 429 });
  }
  const form = await req.formData();
  const auth = await authenticateClient(req, form);
  if ("error" in auth) return auth.error;
  const token = String(form.get("token") ?? "");
  if (token) {
    await prisma.oAuthRefreshToken.updateMany({
      where: { tokenHash: hashToken(token), clientId: auth.client.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  return Response.json({}, { status: 200 });
}
