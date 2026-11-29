import { getAppVersion } from "@/lib/version";
import SettingsPanel from "@/components/SettingsPanel";

export const metadata = { title: "Paramètres — Ma Mangathèque" };

export const dynamic = "force-dynamic";

export default function ParametresPage() {
  return (
    <main className="container">
      <header className="app-header">
        <div className="app-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="" className="app-logo" />
          <h1>Paramètres</h1>
        </div>
      </header>
      <SettingsPanel version={getAppVersion()} />
    </main>
  );
}
