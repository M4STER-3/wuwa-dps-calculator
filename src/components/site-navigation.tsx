"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

type NavigationIcon =
  | "home"
  | "character"
  | "personal"
  | "team"
  | "audit"
  | "data"
  | "echo"
  | "save"
  | "guide";

const primaryNavigation = [
  { href: "/", label: "Accueil", icon: "home" },
  { href: "/character-box", label: "Ma Box", icon: "character" },
  { href: "/echoes", label: "Échos", icon: "echo" },
  { href: "/personal-dps", label: "DPS personnel", icon: "personal" },
  { href: "/team-dps", label: "DPS équipe", icon: "team" },
  { href: "/audit", label: "Audit des DPS", icon: "audit" },
  { href: "/data", label: "Catalogue", icon: "data" },
  { href: "/methode", label: "Méthode", icon: "guide" },
  { href: "/sauvegarde", label: "Sauvegarde", icon: "save" },
] as const satisfies ReadonlyArray<{
  href: string;
  label: string;
  icon: NavigationIcon;
}>;

function isRouteActive(pathname: string, href: string) {
  if (href === "/") {
    return pathname === "/";
  }

  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavIcon({ icon }: { icon: NavigationIcon }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (icon) {
    case "home":
      return (
        <svg {...common}>
          <path d="m3.5 10.5 8.5-7 8.5 7" />
          <path d="M5.5 9.5V21h13V9.5" />
          <path d="M9.5 21v-6h5v6" />
        </svg>
      );
    case "character":
      return (
        <svg {...common}>
          <circle cx="12" cy="8" r="3.2" />
          <path d="M5.5 20c.7-4 2.8-6 6.5-6s5.8 2 6.5 6" />
        </svg>
      );
    case "personal":
      return (
        <svg {...common}>
          <path d="M5 18 10 13l3 2 6-8" />
          <path d="M16 7h3v3" />
          <path d="M5 6v12h14" />
        </svg>
      );
    case "team":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="2.5" />
          <circle cx="16.5" cy="10" r="2" />
          <path d="M3.8 19c.5-3.4 2.2-5 5.2-5s4.7 1.6 5.2 5" />
          <path d="M14.5 15c2.8-.4 4.7.9 5.2 3.5" />
        </svg>
      );
    case "audit":
      return (
        <svg {...common}>
          <path d="M3 19.5h18M5.5 16v-5m6.5 5V4m6.5 12V8" />
        </svg>
      );
    case "echo":
      return (
        <svg {...common}>
          <path d="M2 12h3l2-5 3 12 4-15 3 12 2-4h3" />
          <path d="M5 4a11 11 0 0 1 4-2m10 18a11 11 0 0 1-4 2" />
        </svg>
      );
    case "save":
      return (
        <svg {...common}>
          <path d="M12 3v12M7 10l5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
        </svg>
      );
    case "guide":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5m0-9v.4" />
        </svg>
      );
    case "data":
      return (
        <svg {...common}>
          <path d="M5 4h14v16H5z" />
          <path d="M8 8h8M8 12h8M8 16h5" />
        </svg>
      );
  }
}

export function SiteNavigation({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label={mobile ? "Navigation mobile" : "Navigation principale"}
      className={
        mobile ? "wuwa-shell-nav wuwa-shell-nav--mobile" : "wuwa-shell-nav"
      }
    >
      {primaryNavigation.map((item) => {
        const active = isRouteActive(pathname, item.href);

        return (
          <Link
            key={item.href}
            onClick={
              mobile
                ? (e) =>
                    e.currentTarget.closest("details")?.removeAttribute("open")
                : undefined
            }
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "wuwa-shell-nav__link wuwa-shell-nav__link--active"
                : "wuwa-shell-nav__link"
            }
          >
            <span className="wuwa-shell-nav__icon">
              <NavIcon icon={item.icon} />
            </span>
            <span className="wuwa-shell-nav__label">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function MobileNavigation() {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (e.target instanceof Node && !ref.current?.contains(e.target))
        ref.current?.removeAttribute("open");
    }
    function close(e: KeyboardEvent) {
      if (e.key === "Escape" && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details className="wuwa-shell-mobile-menu" ref={ref}>
      <summary>Navigation</summary>
      <div className="wuwa-shell-mobile-menu__panel">
        <SiteNavigation mobile />
      </div>
    </details>
  );
}
