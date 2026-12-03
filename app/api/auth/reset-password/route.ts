import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";
import { assertSameOrigin, checkRateLimit, clientIp } from "@/lib/oauth";

const resetSchema = z.object({
  token: z.string().min(1).max(128),
  password: z.string().min(8).max(128),
});

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!checkRateLimit(`reset:ip:${clientIp(req)}`, 10, 60_000)) {
    return NextResponse.json({ error: "Trop de tentatives, réessayez plus tard" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!record || record.usedAt || record.expiresAt <= new Date()) {
    return NextResponse.json(
      { error: "Lien de réinitialisation invalide ou expiré" },
      { status: 400 },
    );
  }
  const newVersion = record.user.tokenVersion + 1;
  await prisma.user.update({
    where: { id: record.userId },
    data: {
      passwordHash: hashPassword(parsed.data.password),
      tokenVersion: newVersion,
    },
  });
  // A password reset revokes all existing sessions (tokenVersion) and all
  // OAuth refresh tokens of the user.
  await prisma.oAuthRefreshToken.updateMany({
    where: { userId: record.userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await prisma.passwordResetToken.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });
  await setSessionCookie(record.userId, newVersion);
  return NextResponse.json({ ok: true });
}
