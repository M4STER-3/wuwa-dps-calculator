"use client";
import { useState } from "react";
import type { PreparedTeam } from "@/domain/team-lab";
import {
  walkRotationActiveActors,
  type TeamRotationDraft,
} from "@/domain/team-rotation-builder";
import type { TeamRotationStep } from "@/domain/team-engine";
import { resourceCapForSequence } from "@/domain/rotation-contract";
import { temporalProfilesV01 } from "@/domain/temporal-engine";
import { inferTheoreticalProfile } from "@/domain/theoretical-rotation";
import { NumberField } from "@/features/lab/controls";
import { actionName } from "@/features/lab/report";
import s from "@/features/lab/lab.module.css";

type Common = {
  team: PreparedTeam;
  patch: (p: Partial<TeamRotationDraft>) => void;
};
export function Resources({
  team,
  draft,
  patch,
}: Common & { draft: TeamRotationDraft }) {
  const initial = draft.initialResourcesByActorId ?? {};
  return (
    <details className={s.card}>
      <summary>Ressources initiales et prérequis</summary>
      <p className={s.hint}>
        Les quantités proposées par le scénario ne sont accordées qu’au premier
        passage. Les valeurs personnalisées ont priorité, y compris si tu
        changes de variante.
      </p>
      {team.actors.map((actor) => (
        <div className={s.inset} key={actor.actorId}>
          <h3>{actor.resonator.name}</h3>
          <div className={s.fields}>
            {actor.resonator.combat?.resources.map((resource) => {
              const id = actor.actorId;
              const cap = resourceCapForSequence(
                resource,
                actor.build.sequence,
              );
              return (
                <NumberField
                  key={resource.id}
                  label={resource.name + " / " + cap}
                  min={0}
                  max={cap}
                  value={actor.initialResources?.[resource.id] ?? 0}
                  onChange={(v) =>
                    patch({
                      initialResourcesByActorId: {
                        ...initial,
                        [id]: { ...initial[id], [resource.id]: v },
                      },
                    })
                  }
                />
              );
            })}
          </div>
          {!actor.resonator.combat?.resources.length && (
            <p className={s.hint}>Aucune jauge modélisée pour ce personnage.</p>
          )}
        </div>
      ))}
      <button
        className={s.button}
        onClick={() => patch({ initialResourcesByActorId: {} })}
      >
        Reprendre les jauges du scénario
      </button>
    </details>
  );
}
export function ManualEditor({ team, patch }: Common) {
  const { actors, steps } = team;
  const [action, setAction] = useState("");
  const expected = walkRotationActiveActors(team.starting ?? "", steps);
  const activeId = steps.reduce(
    (id, e) => (e.kind === "switch" ? e.toActorId : id),
    team.starting,
  );
  const active = actors.find((a) => a.actorId === activeId) ?? actors[0];
  const all = (id: string) => {
    const a = actors.find((a) => a.actorId === id);
    return [
      ...(a?.resonator.combat?.actions ?? []),
      ...(a?.mainEcho?.action ? [a.mainEcho.action] : []),
    ];
  };
  const available = all(active?.actorId ?? "").filter(
    (a) => a.talent !== "introSkill" && a.talent !== "outroSkill",
  );
  const selected = available.find((a) => a.id === action) ?? available[0];
  const actorLabel = (id: string) =>
    actors.find((a) => a.actorId === id)?.resonator.name ?? id;
  const append = (step: TeamRotationStep) => patch({ steps: [...steps, step] });
  function move(i: number, d: number) {
    const next = [...steps];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    patch({ steps: next });
  }
  function duration(i: number, v: number) {
    patch({
      steps: steps.map((e, k) =>
        i !== k
          ? e
          : e.kind === "wait"
            ? { ...e, seconds: v }
            : e.kind === "action"
              ? { ...e, durationOverrideSeconds: v }
              : e,
      ),
    });
  }
  return (
    <section className={s.card}>
      <div className={s.rowBetween}>
        <h2>Brouillon manuel</h2>
        <span className={s.badge}>{steps.length}/300</span>
      </div>
      <p className={s.hint}>
        Les Intros et Outros dépendent du Concerto ou d’un état de relais. Une
        rotation libre n’hérite pas des coups spéciaux du scénario automatique.
        Termine par un retour au premier personnage pour tester la boucle.
      </p>
      <div className={s.row}>
        <label className={s.field}>
          Départ
          <select
            value={team.starting}
            onChange={(e) => patch({ startingActorId: e.target.value })}
          >
            {actors.map((a) => (
              <option key={a.actorId} value={a.actorId}>
                {a.resonator.name}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          Action de {active?.resonator.name}
          <select
            value={selected?.id ?? ""}
            onChange={(e) => setAction(e.target.value)}
          >
            {available.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <button
          className={s.primary}
          disabled={!selected || !active || steps.length >= 300}
          onClick={() =>
            append({
              kind: "action",
              actorId: active.actorId,
              actionId: selected.id,
              durationOverrideSeconds:
                selected.castDurationSeconds.value ??
                temporalProfilesV01[inferTheoreticalProfile(selected)]
                  .durationSeconds,
            })
          }
        >
          Ajouter l’action
        </button>
      </div>
      <div className={s.row}>
        {actors
          .filter((a) => a.actorId !== activeId)
          .map((a) => (
            <button
              key={a.actorId}
              className={s.chip}
              disabled={steps.length >= 300}
              onClick={() => append({ kind: "switch", toActorId: a.actorId })}
            >
              Passer à {a.resonator.name}
            </button>
          ))}
        <button
          className={s.chip}
          disabled={steps.length >= 300}
          onClick={() => append({ kind: "wait", seconds: 1 })}
        >
          + Attendre
        </button>
      </div>
      <div className={s.queue}>
        {steps.map((step, i) => (
          <div className={s.rowBetween} key={i}>
            <span>
              {i + 1} ·{" "}
              {step.kind === "switch"
                ? "Relais vers " + actorLabel(step.toActorId)
                : step.kind === "wait"
                  ? "Attente"
                  : actorLabel(step.actorId) +
                    " · " +
                    actionName(step.actionId, all(step.actorId))}
            </span>
            {step.kind === "action" && expected[i] !== step.actorId && (
              <span className={s.warning}>Personnage hors terrain</span>
            )}
            <div className={s.row}>
              {step.kind !== "switch" && (
                <NumberField
                  label="Durée (s)"
                  min={0.001}
                  max={600}
                  value={
                    step.kind === "wait"
                      ? step.seconds
                      : (step.durationOverrideSeconds ?? 0)
                  }
                  onChange={(v) => duration(i, v)}
                />
              )}
              <button
                className={s.chip}
                aria-label={"Monter " + (i + 1)}
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                ↑
              </button>
              <button
                className={s.chip}
                aria-label={"Descendre " + (i + 1)}
                disabled={i === steps.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                className={s.chip}
                aria-label={"Supprimer " + (i + 1)}
                onClick={() =>
                  patch({ steps: steps.filter((_, k) => k !== i) })
                }
              >
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
      {steps.length > 0 && (
        <button className={s.textButton} onClick={() => patch({ steps: [] })}>
          Vider le brouillon
        </button>
      )}
    </section>
  );
}
