"use client";
import { useMemo, useState } from "react";
import { analyzeBuffCoverage } from "@/domain/impact-buffs";
import { compareTeamBuffs } from "@/domain/team-buff-comparison";
import type { PreparedTeam } from "@/domain/team-lab";
import type { TeamCycleValidation } from "@/domain/team-dps-cycle";
import { number, seconds, useLabSettings } from "@/features/lab/controls";
import { asCsv, Metric } from "@/features/lab/report";
import s from "@/features/lab/lab.module.css";

const signed = (x: number, digits = 0) =>
  (x > 0 ? "+" : "") + number(x, digits);
function percent(v?: number) {
  return v === undefined ? "—" : signed(v, 2) + " %";
}
export function BuffPanel({
  team,
  result,
  labels,
  second,
}: {
  team: PreparedTeam;
  result: TeamCycleValidation;
  labels: Record<string, string>;
  second: boolean;
}) {
  const { target } = useLabSettings();
  const [chosen, pick] = useState("");
  const [active, open] = useState(false);
  const [mine, showMine] = useState(false);
  const [member, receive] = useState("");
  const provider = Object.hasOwn(labels, chosen) ? chosen : undefined;
  const recipient = Object.hasOwn(labels, member) ? member : undefined;
  const cycle = second ? result.cycle2 : result.cycle1;
  const start = second ? result.cycle1.currentTimeSeconds : 0;
  const pass = second ? 2 : 1;
  const comparisons = useMemo(
    () =>
      active
        ? compareTeamBuffs(team, result, target, provider, second)
        : undefined,
    [team, result, target, provider, second, active],
  );
  const all = useMemo(
    () => (active ? analyzeBuffCoverage(cycle.damageEvents) : []),
    [active, cycle],
  );
  const coverage = all.filter(
    (e) =>
      (mine || e.provider !== e.receiver) &&
      (!provider || e.provider === provider) &&
      (!recipient || e.receiver === recipient),
  );
  const names = Object.entries(labels);
  const selected = provider ? labels[provider] : "Tous les membres";
  return (
    <details className={s.card} onToggle={(e) => open(e.currentTarget.open)}>
      <summary>Apport des bonus d’équipe · Passage {pass}</summary>
      {active && (
        <>
          <div className={s.row}>
            <label className={s.field}>
              Personnage qui donne les bonus
              <select
                value={provider ?? ""}
                onChange={(e) => pick(e.currentTarget.value)}
              >
                <option value="">Tous les membres</option>
                {names.map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className={s.button}
              disabled={!comparisons}
              onClick={() => {
                if (!comparisons) return;
                const rows = [
                  ...comparisons.members,
                  { id: "", ...comparisons.total },
                ];
                asCsv("wuwa-apport-passage-" + pass, [
                  [
                    "Passage",
                    "Source des bonus",
                    "Bénéficiaire",
                    "Durée (s)",
                    "Dégâts avec",
                    "Dégâts sans",
                    "Écart de DPS",
                    "Gain (%)",
                  ],
                  ...rows.map((m) => [
                    pass,
                    selected,
                    labels[m.id] ?? "Équipe",
                    comparisons.duration,
                    m.withBuffs,
                    m.without,
                    m.dps,
                    m.percent ?? "",
                  ]),
                ]);
              }}
            >
              Exporter l’apport en CSV
            </button>
          </div>
          {comparisons ? (
            <>
              <div className={s.metrics}>
                <Metric name="DPS d’équipe avec bonus">
                  {number(comparisons.total.withBuffs / comparisons.duration)}
                </Metric>
                <Metric name="Sans les bonus transmis">
                  {number(comparisons.total.without / comparisons.duration)}
                </Metric>
                <Metric name="Écart de DPS">
                  {signed(comparisons.total.dps)}
                </Metric>
                <Metric name="Gain d’équipe">
                  {percent(comparisons.total.percent)}
                </Metric>
              </div>
              <div className={s.scroll}>
                <table className={s.table}>
                  <thead>
                    <tr>
                      {[
                        "Membre",
                        "Dégâts avec",
                        "Dégâts sans",
                        "Écart de DPS",
                        "Gain",
                      ].map((h) => (
                        <th key={h}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {comparisons.members.map((m) => (
                      <tr key={m.id}>
                        <th scope="row">{labels[m.id]}</th>
                        <td>{number(m.withBuffs)}</td>
                        <td>{number(m.without)}</td>
                        <td>{signed(m.dps)}</td>
                        <td>
                          <strong>{percent(m.percent)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className={s.warning}>
              Comparaison indisponible. Il faut deux essais complets de ce
              passage avec les mêmes impacts aux mêmes instants.
            </p>
          )}
          <p className={s.hint}>
            Le second essai retire du calcul des dégâts les bonus de la source
            choisie qui profitent aux autres membres, y compris les malus sur la
            cible. Chacun garde ses bonus personnels. Les coups, attaques
            coordonnées, soins et gains d’énergie restent en place. Le gain est
            calculé par rapport à l’essai sans les bonus transmis. Les gains des
            différents membres interagissent et ne s’additionnent pas.
          </p>
          <div className={s.rowBetween}>
            <h3>Couverture des bonus</h3>
            <button
              type="button"
              className={s.button}
              disabled={!coverage.length}
              onClick={() =>
                asCsv("wuwa-couverture-passage-" + pass, [
                  [
                    "Passage",
                    "Source",
                    "Bénéficiaire",
                    "Effet",
                    "Règle",
                    "Premier impact (s)",
                    "Dernier impact (s)",
                    "Impacts couverts",
                    "Impacts infligeant des dégâts",
                    "Dégâts couverts",
                    "Part des dégâts (%)",
                  ],
                  ...coverage.map((v) => [
                    pass,
                    labels[v.provider] ?? v.source,
                    labels[v.receiver],
                    v.source,
                    v.label,
                    v.first - start,
                    v.last - start,
                    v.count,
                    v.of,
                    v.amount,
                    v.percent,
                  ]),
                ])
              }
            >
              Exporter la couverture en CSV
            </button>
          </div>
          <div className={s.row}>
            <label className={s.field}>
              Bénéficiaire de la couverture
              <select
                value={recipient ?? ""}
                onChange={(e) => receive(e.currentTarget.value)}
              >
                <option value="">Tous les bénéficiaires</option>
                {names.map(([id, n]) => (
                  <option key={id} value={id}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={mine}
                onChange={(e) => showMine(e.currentTarget.checked)}
              />{" "}
              Inclure les bonus personnels dans la couverture
            </label>
          </div>
          <p className={s.hint}>
            La part couverte correspond aux dégâts du personnage infligés
            pendant les impacts qui reçoivent cet effet. Un même impact peut
            profiter de plusieurs effets. Un bonus de recharge ou de soins peut
            être actif sans augmenter directement les dégâts.
          </p>
          {coverage.length ? (
            <div className={s.scroll}>
              <table className={s.table}>
                <thead>
                  <tr>
                    {[
                      "Source → bénéficiaire",
                      "Effet",
                      "Premier / dernier impact",
                      "Impacts",
                      "Dégâts couverts",
                    ].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {coverage.map((v, i) => (
                    <tr key={i}>
                      <td>
                        {labels[v.provider] ?? v.source} → {labels[v.receiver]}
                      </td>
                      <td>
                        {v.source}
                        {v.source !== v.label && (
                          <p className={s.hint}>{v.label}</p>
                        )}
                      </td>
                      <td>
                        {seconds(v.first - start)} / {seconds(v.last - start)}
                      </td>
                      <td>
                        {v.count} / {v.of}
                      </td>
                      <td>
                        <b>{number(v.percent, 1)} %</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={s.hint}>
              Aucun bonus appliqué aux impacts avec ces filtres.
            </p>
          )}
        </>
      )}
    </details>
  );
}
