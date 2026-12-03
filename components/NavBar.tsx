"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import AccountNavItem from "@/components/AccountNavItem";

// Icons drawn in VectorCraft (design/icons-nav.svg / icons-nav.vectorcraft).
function HomeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
      <path
        d="M4 11 L12 4 L20 11 M6 10.5 V19 a1 1 0 0 0 1 1 H17 a1 1 0 0 0 1-1 V10.5 M10 20 V14 h4 v6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
      <path
        d="M12 5 V19 M5 12 H19"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" className="nav-icon" aria-hidden="true">
      <circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 2.5 V5 M12 19 V21.5 M2.5 12 H5 M19 12 H21.5 M5.3 5.3 L7 7 M17 17 L18.7 18.7 M18.7 5.3 L17 7 M7 17 L5.3 18.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

const ITEMS = [
  { href: "/", label: "Accueil", icon: <HomeIcon /> },
  { href: "/ajouter", label: "Ajouter", icon: <PlusIcon /> },
  { href: "/parametres", label: "Paramètres", icon: <GearIcon /> },
] as const;

export default function NavBar() {
  const pathname = usePathname();
  return (
    <nav className="nav-bar" aria-label="Navigation principale">
      {ITEMS.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`nav-item${active ? " active" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            {item.icon}
            <span className="nav-label">{item.label}</span>
            {/* Active indicator; motion prototyped in EffectCraft (design/nav-anim.ecproj) */}
            <span className="nav-indicator" aria-hidden="true" />
          </Link>
        );
      })}
      <AccountNavItem />
    </nav>
  );
}
