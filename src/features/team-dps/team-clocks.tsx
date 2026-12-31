"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  teamClocks,
  signature,
  clockSignature,
  clockWarnings,
  referenceGroups,
  publicSource,
  prepareClockTeam,
  type TeamClock,
} from "@/domain/team-clocks";
import type { PreparedTeam } from "@/domain/team-lab";
import type { TeamRotationDraft } from "@/domain/team-rotation-builder";
import { samples, nameOf } from "@/features/lab/samples";
import { asCsv } from "@/features/lab/report";
import { number, seconds } from "@/features/lab/controls";
import s from "@/features/lab/lab.module.css";
import css from "./team-clocks.module.css";

const names = Object.fromEntries(
  samples.map((b) => [b.resonatorId, nameOf(b)]),
);
const people = [
  ...new Set(teamClocks.flatMap((c) => c.members.map((m) => m.id))),
].sort((a, b) => names[a].localeCompare(names[b], "fr"));
const phases = ["opening", "first", "avg"] as const;
const phaseNames = {
  opening: "Ouverture",
  first: "Première boucle",
  avg: "Boucle moyenne",
};
const lineup = (c: TeamClock) =>
  c.members.map((m) => names[m.id] + " S" + m.sequence).join(" · ");
const type = (c: TeamClock) =>
  c.type === "optimized" ? "Optimisée" : "Standard";
const display = (c: TeamClock) =>
  lineup(c) +
  " · " +
  type(c) +
  " · " +
  seconds(c.avg.total) +
  (c.warnings ? " · avertissement" : "");
const order = (c: TeamClock, ids?: number[]) =>
  ids?.map((i) => names[c.members[i].id]).join(" → ") ?? "";
const time = (t: number) => number(t, 2) + " s";
function exportTimes(list: readonly TeamClock[]) {
  const rows = list.flatMap((c) =>
    phases.map((k) => [
      lineup(c),
      type(c),
      phaseNames[k],
      c[k].total,
      c[k].wait,
      ...c.members.flatMap((m, i) => [
        names[m.id],
        m.sequence,
        m.mode ?? "",
        m.weapon,
        m.echo,
        c[k].field[i],
      ]),
      order(c, k === "opening" ? c.startOrder : c.loopOrder),
      c.author,
      c.warnings,
      publicSource(c, "rotations"),
      publicSource(c),
    ]),
  );
  asCsv("wuwa-chronos-trios", [
    [
      "Trio",
      "Variante",
      "Phase",
      "Durée (s)",
      "Attente (s)",
      ...[1, 2, 3].flatMap((i) =>
        [
          "Personnage",
          "Séquence",
          "Mode",
          "Arme R1",
          "Écho",
          "Présence (s)",
        ].map((v) => v + " " + i),
      ),
      "Passages sur le terrain",
      "Auteur",
      "Avertissements",
      "Rotation publiée",
      "Temps publiés",
    ],
    ...rows,
  ]);
}
export function TeamClocks({
  team,
  load,
}: {
  team: PreparedTeam;
  load: (draft: TeamRotationDraft) => void;
}) {
  const params = useSearchParams();
  const initial = teamClocks.find((c) => c.slug === params.get("chrono"));
  const [open, setOpen] = useState(
    !!initial || params.get("chrono") === "tous",
  );
  const [choice, choose] = useState(initial?.slug ?? "");
  const [who, filter] = useState("");
  const [kind, pick] = useState("");
  const [experimental, include] = useState(!!initial?.warnings);
  const key = signature(team.actors.map((x) => x.resonator.id));
  const exact = teamClocks.filter((c) => clockSignature(c) === key);
  const [mine, limit] = useState<boolean>();
  const activeOnly =
    exact.length > 0 && (mine ?? (!initial && params.get("chrono") !== "tous"));
  const pool = activeOnly ? exact : teamClocks;
  const available = pool.filter(
    (c) =>
      (activeOnly || !who || c.members.some((m) => m.id === who)) &&
      (!kind || c.type === kind),
  );
  const list = available.filter((c) => experimental || !c.warnings);
  const current = list.find((c) => c.slug === choice) ?? list[0];
  const local =
    current &&
    key === clockSignature(current) &&
    !team.manual &&
    team.blocks.every((b) => b.teamBlockDurationSeconds !== undefined)
      ? Object.fromEntries(
          team.blocks.map((b) => [b.resonatorId, b.teamBlockDurationSeconds!]),
        )
      : undefined;
  const totalLocal = local && Object.values(local).reduce((a, b) => a + b, 0);
  const model = current && prepareClockTeam(current, samples);
  function reset() {
    choose("");
    filter("");
    pick("");
    limit(false);
    include(false);
  }
  return (
    <details
      className={s.card}
      id="chronos"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>
        Chronos publics ·{" "}
        {exact.length
          ? exact.length + " pour ton trio"
          : referenceGroups + " trios"}
      </summary>
      {open && (
        <>
          <div className={s.rowBetween}>
            <p className={s.hint}>
              {teamClocks.length} rotations publiées sur WuWa Calc ·{" "}
              {people.length} personnages · cible niv. 100, résistance 20 %.
            </p>
            <button type="button" className={s.link} onClick={reset}>
              Voir tous les trios
            </button>
          </div>
          <div className={s.row}>
            {exact.length > 0 && (
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={activeOnly}
                  onChange={(e) => limit(e.target.checked)}
                />
                Mon trio uniquement
              </label>
            )}
            <label className={s.check}>
              <input
                type="checkbox"
                checked={experimental}
                onChange={(e) => include(e.target.checked)}
              />
              Inclure les essais avec avertissement ({clockWarnings} au total)
            </label>
          </div>
          <div className={s.grid}>
            {!activeOnly && (
              <label className={s.field}>
                Personnage dans la référence
                <select value={who} onChange={(e) => filter(e.target.value)}>
                  <option value="">Tous les personnages</option>
                  {people.map((p) => (
                    <option key={p} value={p}>
                      {names[p]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className={s.field}>
              Type de rotation
              <select value={kind} onChange={(e) => pick(e.target.value)}>
                <option value="">Tous les types</option>
                <option value="default">Standard</option>
                <option value="optimized">Optimisée</option>
              </select>
            </label>
          </div>
          {current ? (
            <>
              <label className={s.field}>
                Rotation publique · {list.length} résultat
                {list.length > 1 ? "s" : ""}
                <select
                  value={current.slug}
                  onChange={(e) => choose(e.target.value)}
                >
                  {list.map((c, i) => (
                    <option key={c.slug} value={c.slug}>
                      {i + 1} · {display(c)}
                    </option>
                  ))}
                </select>
              </label>
              <div className={css.title}>
                <p className={s.kicker}>
                  {type(current)} · {current.author}
                </p>
                <h3>{lineup(current)}</h3>
              </div>
              {current.warnings > 0 && (
                <p className={s.warning}>
                  Rotation expérimentale · la source signale {current.warnings}{" "}
                  avertissement{current.warnings > 1 ? "s" : ""}. Ouvre ses
                  résultats pour vérifier les conditions manquantes.
                </p>
              )}
              <div className={css.clocks}>
                {phases.map((k) => {
                  const p = current[k];
                  return (
                    <div key={k}>
                      <p>{phaseNames[k]}</p>
                      <strong>{time(p.total)}</strong>
                      <div className={css.bar} aria-hidden="true">
                        {p.field.map((t, i) => (
                          <i
                            key={i}
                            style={{ width: (100 * t) / p.total + "%" }}
                          />
                        ))}
                      </div>
                      <dl>
                        {current.members.map((m, i) => (
                          <div key={m.id}>
                            <dt>{names[m.id]}</dt>
                            <dd>{time(p.field[i])}</dd>
                          </div>
                        ))}
                        <div>
                          <dt>Attente</dt>
                          <dd>{time(p.wait)}</dd>
                        </div>
                      </dl>
                    </div>
                  );
                })}
              </div>
              {local && totalLocal !== undefined && (
                <div className={s.inset}>
                  <b>Ton premier passage · {seconds(totalLocal)}</b>
                  <p>
                    {current.members
                      .map((m) => names[m.id] + " " + time(local[m.id]))
                      .join(" · ")}
                  </p>
                  <p className={s.hint}>
                    Écart avec la première boucle publiée ·{" "}
                    {number(totalLocal - current.first.total, 2)} s. L’ordre,
                    les équipements, les jauges et les annulations d’animation
                    peuvent varier.
                  </p>
                </div>
              )}
              <details className={s.inset}>
                <summary>Ordre, armes et Échos de la source</summary>
                {current.startOrder && (
                  <p>Ouverture · {order(current, current.startOrder)}</p>
                )}
                {current.loopOrder ? (
                  <p>Boucle · {order(current, current.loopOrder)}</p>
                ) : (
                  <p>
                    La source ne sépare pas les deux enchaînements. Consulte sa
                    liste d’actions pour vérifier les passages.
                  </p>
                )}
                {current.members.map((m) => (
                  <p key={m.id}>
                    <b>
                      {names[m.id]} S{m.sequence}
                    </b>
                    {m.mode && " · " + m.mode} · {m.weapon} R1 · {m.echo}
                  </p>
                ))}
              </details>
              <p className={s.hint}>
                Ces durées proviennent d’un autre simulateur, avec énergie
                pleine et Concerto vide au départ. L’essai ci-dessous charge les
                trois personnages, leurs séquences et les modes reconnus sur les
                modèles du site. La rotation locale reste séquentielle. Tes
                mesures et ta cible sont conservées.
              </p>
              <div className={s.row}>
                {model && (
                  <button
                    type="button"
                    className={s.primary}
                    onClick={() => load(model.draft)}
                  >
                    Essayer ces trois modèles
                  </button>
                )}
                <button
                  type="button"
                  className={s.button}
                  onClick={() => exportTimes(list)}
                >
                  Exporter les chronos ({list.length})
                </button>
                <a
                  className={s.link}
                  target="_blank"
                  rel="noreferrer"
                  href={publicSource(current, "rotations")}
                >
                  Actions publiées →
                </a>
                <a
                  className={s.link}
                  target="_blank"
                  rel="noreferrer"
                  href={publicSource(current)}
                >
                  Résultats →
                </a>
              </div>
            </>
          ) : (
            <p className={s.warning}>
              {available.length
                ? "Les références de cette sélection comportent toutes des avertissements. Active l’option ci-dessus pour les examiner."
                : "Aucune rotation pour cette sélection. Essaie un autre filtre."}
            </p>
          )}
        </>
      )}
    </details>
  );
}
