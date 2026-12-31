"use client";
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { TeamRotationDraft } from "@/domain/team-rotation-builder";
import type { UserBuild } from "@/domain/models";
import {
  libraryStore,
  MAX_SAVED_TEAMS,
  type SavedTeam,
} from "@/storage/saved-teams";
import { nameOf } from "@/features/lab/samples";
import s from "@/features/lab/lab.module.css";

export function TeamLibrary({
  draft,
  all,
  load,
}: {
  draft: TeamRotationDraft;
  all: readonly UserBuild[];
  load: (draft: TeamRotationDraft) => void;
}) {
  const { teams } = useSyncExternalStore(
    libraryStore.subscribe,
    libraryStore.get,
    libraryStore.server,
  );
  const [name, setName] = useState("");
  const [feedback, setFeedback] = useState("");
  const [removed, setRemoved] = useState<SavedTeam>();
  const find = (id: string) => all.find((b) => b.id === id);
  const members = (d: TeamRotationDraft) =>
    d.selectedBuildIds
      .map((id, i) => {
        const build = find(id);
        return build
          ? nameOf(build) +
              " S" +
              (d.sequencesByActorId?.[d.actorIds[i]] ?? build.sequence)
          : "Build absent";
      })
      .join(" → ");
  const proposed = members(draft).slice(0, 80);
  const save = (next: SavedTeam[], notice: string) => {
    try {
      const persistent = libraryStore.save({ version: 1, teams: next });
      setFeedback(notice + (persistent ? "" : " · Session temporaire"));
      return true;
    } catch {
      setFeedback(
        "Espace insuffisant. Exporte tes données avant de retirer des équipes.",
      );
      return false;
    }
  };
  return (
    <details className={s.card}>
      <summary>Mes équipes · {teams.length}</summary>
      <p className={s.hint}>
        Chaque composition garde l’ordre, les séquences, les Échos d’essai, la
        recharge testée, les jauges, les variantes choisies et le brouillon
        manuel. Les builds, la cible et les rotations réglées sur « Fiche »
        suivent tes réglages personnels.
      </p>
      <form
        className={s.row}
        onSubmit={(e) => {
          e.preventDefault();
          if (!proposed || teams.length >= MAX_SAVED_TEAMS) return;
          const label = name.trim() || proposed;
          const saved = {
            draft,
            id: crypto.randomUUID(),
            date: new Date().toISOString(),
            name: label,
          };
          if (save([saved, ...teams], "Équipe enregistrée · " + label))
            setName("");
        }}
      >
        <label className={s.field} style={{ flex: "1 1 255px" }}>
          Nom de l’équipe
          <input
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={proposed || "Choisis des personnages dans le groupe"}
          />
        </label>
        <button
          className={s.button}
          disabled={!proposed || teams.length >= MAX_SAVED_TEAMS}
        >
          Enregistrer l’équipe
        </button>
      </form>
      {teams.length >= MAX_SAVED_TEAMS && (
        <p className={s.warning}>
          Les {MAX_SAVED_TEAMS} emplacements sont occupés.
        </p>
      )}
      <div className={s.rowBetween}>
        {feedback && (
          <span role="status" className={s.hint}>
            {feedback}
          </span>
        )}
        {removed && (
          <button
            className={s.textButton}
            disabled={teams.length >= MAX_SAVED_TEAMS}
            onClick={() => {
              if (save([removed, ...teams], "Équipe restaurée"))
                setRemoved(undefined);
            }}
          >
            Annuler la suppression
          </button>
        )}
      </div>
      {teams.map((t) => {
        const stale = t.draft.selectedBuildIds.some((id) => !find(id));
        return (
          <div key={t.id} className={s.inset}>
            <div className={s.rowBetween}>
              <div style={{ overflowWrap: "anywhere" }}>
                <h3>{t.name}</h3>
                <p className={s.hint}>
                  {members(t.draft)} ·{" "}
                  {t.draft.mode === "manual"
                    ? t.draft.steps.length + " étapes"
                    : "Automatique"}{" "}
                  {!!Object.keys(t.draft.trialByBuildId ?? {}).length &&
                    "· Échos d’essai "}
                  · {new Date(t.date).toLocaleDateString("fr-FR")}
                </p>
              </div>
              <div className={s.row}>
                <button
                  type="button"
                  className={s.button}
                  disabled={stale}
                  onClick={() => {
                    load(t.draft);
                    setFeedback("Équipe chargée · " + t.name);
                  }}
                >
                  Charger
                </button>
                <button
                  className={s.textButton}
                  onClick={() => {
                    if (
                      save(
                        teams.filter((x) => x.id !== t.id),
                        "Équipe retirée · " + t.name,
                      )
                    )
                      setRemoved(t);
                  }}
                >
                  Retirer
                </button>
              </div>
            </div>
            {stale && (
              <p className={s.warning}>
                Ce groupe utilise un build retiré de ta Box. Tu peux restaurer
                une sauvegarde qui le contient.
              </p>
            )}
          </div>
        );
      })}
      <Link href="/sauvegarde" className={s.link}>
        Exporter ou importer mes données →
      </Link>
    </details>
  );
}
