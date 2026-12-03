import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { clearSessionCookie } from "@/lib/auth";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/session";
import { assertSameOrigin } from "@/lib/oauth";

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  // Revoke server-side: bumping tokenVersion invalidates the cookie everywhere
  // (middleware checks it) and all OAuth access tokens embedding it.
  const store = await cookies();
  const session = verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (session) {
    await prisma.user.update({
      where: { id: session.userId },
      data: { tokenVersion: { increment: 1 } },
    });
    await prisma.oAuthRefreshToken.updateMany({
      where: { userId: session.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
