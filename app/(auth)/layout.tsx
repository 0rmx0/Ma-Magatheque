import Link from "next/link";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="auth-layout">
      <Link href="/login" className="auth-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="" className="app-logo" />
        <span>Ma Mangathèque</span>
      </Link>
      {children}
    </main>
  );
}
