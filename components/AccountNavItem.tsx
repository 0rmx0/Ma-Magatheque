"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
      <circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M4.5 20 C4.5 16 8 14.5 12 14.5 C16 14.5 19.5 16 19.5 20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

type Me = { id: string; email: string; name: string | null };

export default function AccountNavItem() {
  const router = useRouter();
  const [user, setUser] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setUser(data?.user ?? null))
      .catch(() => setUser(null));
  }, []);

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  if (!user) return null;
  const label = user.name ?? user.email;
  return (
    <button
      type="button"
      className="nav-item"
      onClick={logout}
      disabled={busy}
      title={`Se déconnecter (${user.email})`}
      aria-label={`Se déconnecter, compte ${user.email}`}
    >
      <UserIcon />
      <span className="nav-label nav-account-label">{label}</span>
    </button>
  );
}
