import { prisma } from "@/lib/db";
import { getAppVersion } from "@/lib/version";
import { REGISTRATION_OPEN_KEY, isRegistrationOpenValue } from "@/lib/settings";
import SettingsPanel from "@/components/SettingsPanel";
import McpPanel from "@/components/McpPanel";
import ReadersPanel from "@/components/ReadersPanel";

export const metadata = { title: "Paramètres — Ma Mangathèque" };

export const dynamic = "force-dynamic";

export default async function ParametresPage() {
  const readers = await prisma.reader.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { series: true } } },
  });
  const setting = await prisma.appSetting.findUnique({
    where: { key: REGISTRATION_OPEN_KEY },
  });
  return (
    <main className="container">
      <header className="app-header">
        <div className="app-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="app-logo" />
          <h1>Paramètres</h1>
        </div>
      </header>
      <ReadersPanel readers={readers} />
      <SettingsPanel
        version={getAppVersion()}
        registrationOpen={isRegistrationOpenValue(setting?.value)}
      />
      <McpPanel />
    </main>
  );
}
