import { z } from "zod";
import { prisma } from "@/lib/db";
import { REGISTRATION_OPEN_KEY, isRegistrationOpenValue } from "@/lib/settings";
import { assertSameOrigin } from "@/lib/oauth";

// Authenticated (session cookie required by the middleware): read and toggle
// whether new accounts can be created from /login.

const putSchema = z.object({ open: z.boolean() });

export async function GET() {
  const setting = await prisma.appSetting.findUnique({
    where: { key: REGISTRATION_OPEN_KEY },
  });
  return Response.json({ open: isRegistrationOpenValue(setting?.value) });
}

export async function PUT(req: Request) {
  if (!assertSameOrigin(req)) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const parsed = putSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: "Données invalides" }, { status: 400 });
  }
  await prisma.appSetting.upsert({
    where: { key: REGISTRATION_OPEN_KEY },
    update: { value: String(parsed.data.open) },
    create: { key: REGISTRATION_OPEN_KEY, value: String(parsed.data.open) },
  });
  return Response.json({ open: parsed.data.open });
}
