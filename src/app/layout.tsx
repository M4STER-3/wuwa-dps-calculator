import type { Metadata } from "next";
import { SiteShell } from "@/components/site-shell";
import "./globals.css";
import "./site-shell.css";
import "./background-system.css";
import "./illustrated-card.css";
import "./site-shell-focus.css";
import "./v4-design-system.css";
import "./v4-design-system-fixes.css";
import "./v4-site-shell.css";
import "./character-box-modal-viewport.css";
import "./character-box-stats-v4.css";

export const metadata: Metadata = {
  title: "WUWA LAB · Calculateur de DPS pour Wuthering Waves",
  description:
    "Prépare tes builds Wuthering Waves, mesure tes rotations et compare le DPS de tes personnages en solo et en équipe.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr">
      <body>
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  );
}
