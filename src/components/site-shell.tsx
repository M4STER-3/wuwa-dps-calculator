import Link from "next/link";
import Form from "next/form";
import type { ReactNode } from "react";

import { StorageNotice } from "./storage-notice";
import { SiteNavigation, MobileNavigation } from "@/components/site-navigation";

function SearchIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.2 4.2" />
    </svg>
  );
}

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="wuwa-site-shell v4-theme">
      <a href="#contenu" className="wuwa-skip">
        Aller au contenu
      </a>
      <aside className="wuwa-shell-rail" aria-label="Navigation WUWA LAB">
        <Link href="/" className="wuwa-shell-brand">
          <span className="wuwa-shell-brand__mark" aria-hidden="true">
            W
          </span>
          <span className="wuwa-shell-brand__copy">
            <span className="wuwa-shell-brand__title">WUWA LAB</span>
            <span className="wuwa-shell-brand__subtitle">Wuthering Waves</span>
          </span>
        </Link>

        <SiteNavigation />

        <div className="wuwa-shell-status">
          <span className="wuwa-shell-status__label">
            <span className="wuwa-shell-status__dot" aria-hidden="true" />
            Données locales
          </span>
          <span className="wuwa-shell-status__copy">
            Tes builds restent sur cet appareil. Exporte une copie pour les
            transférer.
          </span>
        </div>
      </aside>

      <div className="wuwa-shell-workspace">
        <header className="wuwa-shell-mobile-header">
          <Link href="/" className="wuwa-shell-brand">
            <span className="wuwa-shell-brand__mark" aria-hidden="true">
              W
            </span>
            <span className="wuwa-shell-brand__copy">
              <span className="wuwa-shell-brand__title">WUWA LAB</span>
              <span className="wuwa-shell-brand__subtitle">
                Wuthering Waves
              </span>
            </span>
          </Link>

          <MobileNavigation />
        </header>

        <div
          className="wuwa-shell-context"
          aria-label="Barre d’outils WUWA LAB"
        >
          <Form role="search" action="/data" className="wuwa-shell-search">
            <SearchIcon />
            <input
              name="q"
              type="search"
              autoComplete="off"
              maxLength={100}
              aria-label="Rechercher dans le catalogue"
              className="wuwa-shell-search__text"
              placeholder="Personnage, arme, Écho, ensemble…"
            />
            <button type="submit" className="wuwa-shell-search__hint">
              Rechercher
            </button>
          </Form>
          <div className="wuwa-shell-actions">
            <Link href="/character-box" className="wuwa-shell-action-link">
              Ma Box
            </Link>
          </div>
        </div>

        <StorageNotice />
        <main id="contenu" tabIndex={-1} className="wuwa-shell-main">
          {children}
        </main>

        <footer className="wuwa-shell-footer">
          <div className="wuwa-shell-footer__inner">
            <p>
              <span className="wuwa-shell-footer__brand">WUWA LAB</span> ·
              calculateur communautaire indépendant.
            </p>
            <p>
              <Link href="/audit">Audit des DPS</Link> ·{" "}
              <Link href="/methode">Sources et méthode</Link> ·{" "}
              <Link href="/sauvegarde">Sauvegarde</Link>
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
