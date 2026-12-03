import { NextResponse } from "next/server";
import { createHash, randomBytes } from "crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { sendPasswordResetEmail } from "@/lib/mail";
import { assertSameOrigin, checkRateLimit, clientIp } from "@/lib/oauth";

const forgotSchema = z.object({
  email: z.string().email().max(255),
});

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

function requestOrigin(req: Request): string {
  const proto = req.headers.get("x-forwarded-proto") ?? "http";
  const host =
    req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "localhost:3000";
  return `${proto}://${host}`;
}

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!checkRateLimit(`forgot:ip:${clientIp(req)}`, 5, 60_000)) {
    return NextResponse.json({ error: "Trop de tentatives, réessayez plus tard" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = forgotSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
  const email = parsed.data.email.trim().toLowerCase();
  if (!checkRateLimit(`forgot:email:${email}`, 3, 60_000)) {
    // Same uniform response as the success path (no enumeration).
    return NextResponse.json({ ok: true });
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    const token = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
      },
    });
    const resetUrl = `${requestOrigin(req)}/reset-password?token=${token}`;
    const sent = await sendPasswordResetEmail(email, resetUrl);
    if (!sent) {
      if (process.env.NODE_ENV === "production") {
        console.error(`[auth] unable to send password reset e-mail to ${email}`);
      } else if (process.env.DEV_RESET_LINK === "1") {
        // Explicit opt-in only; never log the token itself.
        console.log(`[auth] password reset requested for ${email} (token hash ${tokenHash.slice(0, 12)}…)`);
        return NextResponse.json({ ok: true, devResetUrl: resetUrl });
      }
    }
  }
  return NextResponse.json({ ok: true });
}
