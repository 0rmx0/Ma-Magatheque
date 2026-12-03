import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { verifyPassword, DUMMY_HASH } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";
import { assertSameOrigin, checkRateLimit, clientIp } from "@/lib/oauth";

const loginSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(1).max(128),
});

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!checkRateLimit(`login:ip:${clientIp(req)}`, 10, 60_000)) {
    return NextResponse.json({ error: "Trop de tentatives, réessayez plus tard" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
  const email = parsed.data.email.trim().toLowerCase();
  if (!checkRateLimit(`login:email:${email}`, 5, 60_000)) {
    return NextResponse.json({ error: "Trop de tentatives, réessayez plus tard" }, { status: 429 });
  }
  const user = await prisma.user.findUnique({ where: { email } });
  // Always run a scrypt verify (dummy hash when the user is unknown) so the
  // response time does not reveal whether the e-mail exists.
  const ok = verifyPassword(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) {
    return NextResponse.json(
      { error: "E-mail ou mot de passe incorrect" },
      { status: 401 },
    );
  }
  await setSessionCookie(user.id, user.tokenVersion);
  return NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name },
  });
}
