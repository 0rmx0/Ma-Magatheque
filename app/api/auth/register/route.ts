import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { setSessionCookie } from "@/lib/auth";
import { REGISTRATION_OPEN_KEY, isRegistrationOpenValue } from "@/lib/settings";
import { assertSameOrigin, checkRateLimit, clientIp } from "@/lib/oauth";

const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(100).optional(),
});

export async function POST(req: Request) {
  if (!assertSameOrigin(req)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (!checkRateLimit(`register:ip:${clientIp(req)}`, 5, 60_000)) {
    return NextResponse.json({ error: "Trop de tentatives, réessayez plus tard" }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides" }, { status: 400 });
  }
  const email = parsed.data.email.trim().toLowerCase();
  const setting = await prisma.appSetting.findUnique({
    where: { key: REGISTRATION_OPEN_KEY },
  });
  if (!isRegistrationOpenValue(setting?.value)) {
    return NextResponse.json(
      { error: "La création de compte est désactivée." },
      { status: 403 },
    );
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return NextResponse.json(
      { error: "Un compte existe déjà avec cet e-mail" },
      { status: 409 },
    );
  }
  const user = await prisma.user.create({
    data: {
      email,
      name: parsed.data.name?.trim() || null,
      passwordHash: hashPassword(parsed.data.password),
    },
  });
  await setSessionCookie(user.id, user.tokenVersion);
  return NextResponse.json(
    { user: { id: user.id, email: user.email, name: user.name } },
    { status: 201 },
  );
}
