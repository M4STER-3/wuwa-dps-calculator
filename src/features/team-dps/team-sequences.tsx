"use client";
import { useMemo, useState } from "react";
import { compareTeamSequences } from "@/domain/team-sequences";
import type { Sequence, UserBuild } from "@/domain/models";
import type { TeamRotationDraft } from "@/domain/team-rotation-builder";
import { number, seconds, useLabSettings } from "@/features/lab/controls";
import { asCsv } from "@/features/lab/report";
import { nameOf } from "@/features/lab/samples";
import s from "@/features/lab/lab.module.css";

function relative(value?: number, base?: number) {
  if (value === undefined || !base) return "—";
  const delta = (value / base - 1) * 100;
  return (delta > 0.005 ? "+" : "") + number(delta, 2) + " %";
}
export function TeamSequencePanel({
  builds,
  draft,
  apply,
}: {
  builds: UserBuild[];
  draft: TeamRotationDraft;
  apply: (actorId: string, n: Sequence) => void;
}) {
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState(false);
  const { rotations, target, history } = useLabSettings();
  const id = draft.actorIds.includes(picked) ? picked : draft.actorIds[0];
  const build = builds[draft.actorIds.indexOf(id)]!;
  const rows = useMemo(
    () =>
      open
        ? compareTeamSequences(builds, draft, rotations, target, id, history)
        : [],
    [open, builds, draft, rotations, target, id, history],
  );
  const active = draft.sequencesByActorId?.[id] ?? build.sequence;
  const name = nameOf(build);
  const peak = Math.max(1, ...rows.map((row) => row.group ?? 0));
  return (
    <details className={s.card} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Comparer les séquences en équipe · S0 à S6</summary>
      {open && (
        <>
          <div className={s.rowBetween}>
            <div className={s.row}>
              {builds.map((b, i) => (
                <button
                  key={b.id}
                  className={s.chip}
                  aria-pressed={id === draft.actorIds[i]}
                  onClick={() => setPicked(draft.actorIds[i])}
                >
                  {nameOf(b)}
                </button>
              ))}
            </div>
            <button
              className={s.button}
              onClick={() =>
                asCsv("wuwa-equipe-" + build.resonatorId, [
                  [
                    "Personnage",
                    "Séquence",
                    "DPS équipe",
                    "DPS du personnage en équipe",
                    "DPS des alliés",
                    "Soins du groupe",
                    "Boucliers du groupe",
                    "Durée (s)",
                    "Diagnostic",
                  ],
                  ...rows.map((r) => [
                    name,
                    "S" + r.sequence,
                    r.group ?? "",
                    r.self ?? "",
                    r.allies ?? "",
                    r.healing ?? "",
                    r.shield ?? "",
                    r.duration ?? "",
                    r.error ?? "",
                  ]),
                ])
              }
            >
              Exporter les séquences CSV
            </button>
          </div>
          <p className={s.hint}>
            Seule la séquence de {name} varie. Les DPS du personnage et de ses
            alliés utilisent la durée complète du premier passage. La variation
            des alliés inclut les bonus transmis et les éventuels changements de
            durée. Une séquence sans écart peut agir dans une autre situation ou
            être partiellement modélisée.
          </p>
          <div className={s.scroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Séquence</th>
                  <th>DPS équipe</th>
                  <th>Sur S0</th>
                  <th>{name}</th>
                  <th>Alliés</th>
                  <th>Alliés sur S0</th>
                  <th>Soins</th>
                  <th>Boucliers</th>
                  <th>Durée</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.sequence} data-active={active === r.sequence}>
                    <td>
                      <button
                        className={s.chip}
                        disabled={!!r.error}
                        aria-label={"Simuler " + name + " S" + r.sequence}
                        aria-pressed={active === r.sequence}
                        onClick={() => apply(id, r.sequence)}
                      >
                        S{r.sequence}
                      </button>
                    </td>
                    {r.group === undefined ? (
                      <td colSpan={8}>{r.error}</td>
                    ) : (
                      <>
                        <td>
                          <strong>{number(r.group)}</strong>
                          <div className={s.bar}>
                            <i
                              style={{ width: (100 * r.group) / peak + "%" }}
                            />
                          </div>
                        </td>
                        <td>{relative(r.group, rows[0].group)}</td>
                        <td>{number(r.self!)}</td>
                        <td>{number(r.allies!)}</td>
                        <td>{relative(r.allies, rows[0].allies)}</td>
                        <td>{number(r.healing!)}</td>
                        <td>{number(r.shield!)}</td>
                        <td>{seconds(r.duration!)}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={s.hint}>
            Choisis une séquence dans le tableau pour la simuler. Ta fiche dans
            la Box reste inchangée.
          </p>
        </>
      )}
    </details>
  );
}
