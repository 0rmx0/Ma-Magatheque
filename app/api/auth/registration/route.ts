import { prisma } from "@/lib/db";
import { REGISTRATION_OPEN_KEY, isRegistrationOpenValue } from "@/lib/settings";

// Public read-only endpoint so the login page can hide the "create account"
// tab when registration is disabled. Exposes no sensitive data.
export async function GET() {
  const setting = await prisma.appSetting.findUnique({
    where: { key: REGISTRATION_OPEN_KEY },
  });
  return Response.json({ open: isRegistrationOpenValue(setting?.value) });
}
