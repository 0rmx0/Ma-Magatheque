import { prisma } from "@/lib/db";
import { getAppVersion } from "@/lib/version";
import SettingsPanel from "@/components/SettingsPanel";
import ReadersPanel from "@/components/ReadersPanel";

export const metadata = { title: "Paramètres — Ma Mangathèque" };

export const dynamic = "force-dynamic";

export default async function ParametresPage() {
  const readers = await prisma.reader.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { series: true } } },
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
      <SettingsPanel version={getAppVersion()} />
    </main>
  );
}
