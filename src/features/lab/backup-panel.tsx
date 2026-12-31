"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  addMissingBuilds,
  MAX_FILE_BYTES,
  parseBackup,
  readWorkspace,
  restoreWorkspace,
  serializeBackup,
  type ImportedData,
  type WorkspaceData,
} from "@/storage/backup";
import { boxStore } from "@/storage/character-box-storage";
import {
  localStorageHealth,
  quarantinedRecords,
  subscribeStorageHealth,
} from "@/storage/browser-store";
import { libraryStore } from "@/storage/saved-teams";
import { teamStore } from "@/storage/team-rotation-storage";
import { useLabSettings } from "./controls";
import { Metric } from "./report";
import { nameOf } from "./samples";
import s from "./lab.module.css";

function download(data: string, prefix = "wuwa-lab") {
  const link = document.createElement("a");
  link.download =
    prefix + "-" + new Date().toISOString().slice(0, 10) + ".json";
  link.href = URL.createObjectURL(
    new Blob([data], { type: "application/json" }),
  );
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}
function Summary({ data }: { data: ImportedData }) {
  const full = "team" in data;
  return (
    <div className={s.metrics}>
      <Metric name="Personnages">{data.box.builds.length}</Metric>
      {full && (
        <>
          <Metric name="Équipes enregistrées">
            {data.library.teams.length}
          </Metric>
          <Metric name="Rotations réglées">
            {Object.keys(data.settings.rotations).length}
          </Metric>
          <Metric name="Groupe actuel">
            {data.team.selectedBuildIds.length}/3
          </Metric>
        </>
      )}
    </div>
  );
}
export function BackupPanel() {
  const health = useSyncExternalStore(
    subscribeStorageHealth,
    localStorageHealth,
    () => "saved",
  );
  const box = useSyncExternalStore(
    boxStore.subscribe,
    boxStore.get,
    boxStore.server,
  );
  const library = useSyncExternalStore(
    libraryStore.subscribe,
    libraryStore.get,
    libraryStore.server,
  );
  const team = useSyncExternalStore(
    teamStore.subscribe,
    teamStore.get,
    teamStore.server,
  );
  const settings = useLabSettings();
  const [preview, setPreview] = useState<ImportedData>();
  const [replace, setReplace] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<{ before: WorkspaceData; after: string }>();
  const request = useRef(0);
  const fresh = preview
    ? addMissingBuilds(box, preview.box).builds.length - box.builds.length
    : 0;
  async function inspect(file?: File) {
    const id = ++request.current;
    setError("");
    setFeedback("");
    setPreview(undefined);
    setReplace(false);
    setConfirmed(false);
    if (!file) return;
    try {
      if (file.size > MAX_FILE_BYTES)
        throw Error("Fichier trop volumineux. La limite est de 8 Mo.");
      const text = await file.text();
      if (id !== request.current) return;
      const data = parseBackup(text);
      setPreview(data);
      setReplace(
        addMissingBuilds(box, data.box).builds.length === box.builds.length ||
          box.builds.length === 0,
      );
    } catch (e) {
      if (id === request.current)
        setError(e instanceof Error ? e.message : "Erreur de lecture.");
    }
  }
  function apply() {
    if (
      !preview ||
      (replace && !confirmed) ||
      (!replace && (!fresh || health === "unreadable"))
    )
      return;
    setError("");
    try {
      const before = readWorkspace();
      const saved = restoreWorkspace(
        replace ? preview : { box: addMissingBuilds(before.box, preview.box) },
      );
      setUndo({ before, after: JSON.stringify(readWorkspace()) });
      setPreview(undefined);
      setFeedback(
        saved
          ? "Données importées sur ce navigateur."
          : "Importé en mémoire seulement. Le navigateur n’a pas pu enregistrer la copie.",
      );
    } catch {
      setError(
        "Import impossible. Vérifie le poids du fichier et le format des données.",
      );
    }
  }
  function revert() {
    if (!undo) return;
    if (undo.after !== JSON.stringify(readWorkspace())) {
      setError(
        "Des données ont changé depuis l’import. Exporte une copie avant de poursuivre.",
      );
      return;
    }
    const saved = restoreWorkspace(undo.before);
    setUndo(undefined);
    setPreview(undefined);
    setError("");
    setFeedback(
      saved ? "Import annulé." : "Import annulé en mémoire seulement.",
    );
  }
  return (
    <div className={s.page}>
      <header className={s.rowBetween}>
        <div>
          <p className={s.kicker}>Espace personnel</p>
          <h1>Sauvegarde</h1>
        </div>
        <Link href="/character-box" className={s.button}>
          Ma Box →
        </Link>
      </header>
      <section className={s.hero}>
        <h2>Sur ce navigateur</h2>
        <Summary data={{ box, team, library, settings }} />
        <p className={s.hint}>
          La Box, les Échos, les équipes, la cible et les rotations sont liés à
          cette adresse sur cet appareil. Tes mesures sont incluses. Les vidéos
          restent sur ton appareil.
        </p>
        <div className={s.row}>
          <button
            className={s.primary}
            onClick={() => download(serializeBackup(readWorkspace()))}
          >
            Exporter en JSON
          </button>
          {health === "unreadable" && (
            <button
              className={s.button}
              onClick={() =>
                download(
                  JSON.stringify(quarantinedRecords()),
                  "wuwa-a-recuperer",
                )
              }
            >
              Récupérer les données illisibles
            </button>
          )}
        </div>
      </section>
      <section className={s.card}>
        <h2>Importer un fichier</h2>
        <p className={s.hint}>
          Choisis une sauvegarde WUWA LAB ou une ancienne Box au format JSON. Le
          fichier est vérifié sur ton appareil. Aucun changement avant ta
          validation.
        </p>
        <label className={s.field}>
          Sauvegarde JSON · 8 Mo maximum
          <input
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              void inspect(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
        {preview && (
          <>
            <div className={s.inset}>
              <h3>
                {"team" in preview
                  ? "Contenu de la sauvegarde"
                  : "Ancienne Box"}
              </h3>
              <Summary data={preview} />
              <div className={s.row}>
                {preview.box.builds.map((b) => (
                  <span className={s.badge} key={b.id}>
                    {nameOf(b)} · S{b.sequence}
                  </span>
                ))}
              </div>
            </div>
            <label className={s.check}>
              <input
                name="how"
                type="radio"
                checked={!replace}
                disabled={!fresh || health === "unreadable"}
                onChange={() => {
                  setReplace(false);
                  setConfirmed(false);
                }}
              />
              Ajouter les personnages absents ({fresh}) et garder mes réglages
            </label>
            <label className={s.check}>
              <input
                name="how"
                type="radio"
                checked={replace}
                onChange={() => setReplace(true)}
              />
              {"team" in preview
                ? "Restaurer la sauvegarde complète"
                : "Remplacer ma Box"}
            </label>
            {replace && (
              <>
                <p className={s.warning}>
                  {"team" in preview
                    ? "La Box, les équipes et les réglages actuels seront remplacés."
                    : "Les équipes liées à d’anciens personnages peuvent devenir indisponibles."}{" "}
                  Exporte d’abord une copie si tu veux les conserver.
                </p>
                <label className={s.check}>
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  Je confirme le remplacement des données indiquées
                </label>
              </>
            )}
            <div className={s.row}>
              <button
                className={s.primary}
                onClick={apply}
                disabled={
                  replace ? !confirmed : !fresh || health === "unreadable"
                }
              >
                Valider l’import
              </button>
              <button
                className={s.button}
                onClick={() => setPreview(undefined)}
              >
                Annuler
              </button>
            </div>
          </>
        )}
        {feedback && (
          <p role="status" className={s.success}>
            {feedback}
          </p>
        )}
        {error && (
          <p role="alert" className={s.warning}>
            {error}
          </p>
        )}
        {undo && (
          <div className={s.row}>
            <button className={s.button} onClick={revert}>
              Annuler le dernier import
            </button>
            <button
              className={s.textButton}
              onClick={() =>
                download(serializeBackup(undo.before), "wuwa-avant-import")
              }
            >
              Télécharger la copie précédente
            </button>
            <p className={s.hint}>
              L’annulation reste disponible tant que tu ne quittes pas cette
              page.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
