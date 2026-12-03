import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";

const resetSchema = z.object({
  token: z.string().min(1).max(128),
  password: z.string().min(8).max(128),
});

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = resetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Données invalides", details: parsed.error.flatten() },
      { status: 400 },
    );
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
  await prisma.passwordResetToken.update({
    where: { id: record.id },
    data: { usedAt: new Date() },
  });
  await setSessionCookie(record.userId, newVersion);
  return NextResponse.json({ ok: true });
}
