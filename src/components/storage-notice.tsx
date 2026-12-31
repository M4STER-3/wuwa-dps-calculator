"use client";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import {
  localStorageHealth,
  subscribeStorageHealth,
} from "@/storage/browser-store";

export function StorageNotice() {
  const health = useSyncExternalStore(
    subscribeStorageHealth,
    localStorageHealth,
    () => "saved",
  );
  return health === "saved" ? null : (
    <div role="status" className="wuwa-storage-alert">
      <strong>
        {health === "unreadable"
          ? "Une sauvegarde illisible a été préservée."
          : "Le stockage du navigateur est indisponible ou plein."}
      </strong>{" "}
      Certains changements sont temporaires.{" "}
      <Link href="/sauvegarde">
        Exporte une copie avant de fermer cette page.
      </Link>
    </div>
  );
}
