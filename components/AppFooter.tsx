import { getAppVersion } from "@/lib/version";

export default function AppFooter() {
  return <footer className="app-footer muted">Ma Mangathèque — v{getAppVersion()}</footer>;
}
