"use client";
import { useState, type ReactNode } from "react";
import type { PersonalDamageAudit } from "@/domain/personal-combat-simulation";
import type { TeamDamageEvent } from "@/domain/team-engine";
import type { DamageAmounts } from "@/domain/damage-engine";
import type { CombatAction } from "@/domain/models";
import { number, seconds } from "./controls";
import s from "./lab.module.css";

export const titles: Record<string, string> = {
  direct: "Dégâts directs",
  coordinated: "Attaques coordonnées",
  "follow-up": "Attaques supplémentaires",
  "negative-status": "Altérations",
  echo: "Écho",
  tune: "Tune",
  periodic: "Périodiques",
  status: "Altérations",
  basicAttack: "Attaque normale",
  heavyAttack: "Attaque lourde",
  resonanceSkill: "Compétence",
  resonanceLiberation: "Libération",
  introSkill: "Intro",
  echoSkill: "Écho",
  outroSkill: "Outro",
  forteCircuit: "Circuit Forte",
  tuneRupture: "Tune Rupture",
};
export function Metric({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <div className={s.metric}>
      <span>{name}</span>
      <strong>{children}</strong>
    </div>
  );
}
export function Bars({
  rows,
  total,
}: {
  rows: readonly { label: string; value: number; color?: string }[];
  total: number;
}) {
  return (
    <div className={s.barList}>
      {rows
        .filter((r) => r.value > 0)
        .map(({ label, value, color }, i) => {
          const share = total > 0 ? (value * 100) / total : 0;
          return (
            <div key={i}>
              <div className={s.rowBetween}>
                <span>{label}</span>
                <b>
                  {number(value)} · {number(share, 1)} %
                </b>
              </div>
              <div className={s.bar}>
                <i
                  style={{
                    width: Math.min(share, 100) + "%",
                    background: color,
                  }}
                />
              </div>
            </div>
          );
        })}
    </div>
  );
}

export function asCsv(filename: string, rows: readonly (string | number)[][]) {
  const csv =
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((cell) => {
            const str =
              typeof cell === "number"
                ? String(cell).replace(".", ",")
                : (/^[\s]*[=@+\-\t\r]/.test(cell) ? "'" : "") + cell;
            return '"' + str.replaceAll('"', '""') + '"';
          })
          .join(";"),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = filename + ".csv";
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const displayModifier: Record<string, string> = {
  "all-damage-bonus": "DGT",
  "elemental-damage-bonus": "DGT élémentaires",
  "damage-type-bonus": "DGT de catégorie",
  "damage-amplification": "Amplification",
  "defense-ignore": "DÉF ignorée",
  "resistance-ignore": "RÉS ignorée",
  "defense-reduction": "Baisse DÉF",
  "resistance-reduction": "Baisse RÉS",
  "crit-rate-bonus": "Taux CRIT",
  "crit-damage-bonus": "DGT CRIT",
  "fixed-crit-override": "CRIT fixe",
  "temporary-tune-break-boost": "Bonus Tune",
};
type Impact = PersonalDamageAudit | TeamDamageEvent;
function buffs(e: Impact) {
  const matches = e.effectAudit
    .filter(
      (x) =>
        x.status === "matched" && x.contributions.some((c) => c.value !== 0),
    )
    .map((x) => {
      const values = x.contributions
        .filter((c) => c.value !== 0)
        .map((c) => {
          const normalized = /^(defense|resistance)-(ignore|reduction)$/.test(
            c.kind,
          )
            ? 100
            : 1;
          return (
            (displayModifier[c.kind] ?? c.kind) +
            (c.value === undefined
              ? ""
              : " " + number(c.value * normalized, 2) + " %")
          );
        });
      return (
        x.sourceLabel + " · " + x.ruleLabel + " (" + values.join(", ") + ")"
      );
    });
  if ("motionValueContributions" in e)
    for (const item of e.motionValueContributions)
      matches.push(
        item.effectId + " · " + item.mode + " " + number(item.value, 3),
      );
  return [...new Set(matches)];
}
export function actionName(id: string, actions: readonly CombatAction[] = []) {
  return (
    actions.find((a) => a.id === id)?.name ??
    (id === "scenario-fixed-damage" ? "Dégâts fixes" : id.split("-").join(" "))
  );
}
export function Impacts({
  events,
  actions,
  actors = {},
  filename = "wuwa-impacts",
  start = 0,
}: {
  events: readonly Impact[];
  actions: readonly CombatAction[];
  actors?: Record<string, string>;
  filename?: string;
  start?: number;
}) {
  const [query, setQuery] = useState("");
  const [onlyBuffs, setOnlyBuffs] = useState(false);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(60);
  const rows = open
    ? events.flatMap((e, i) => {
        const hit = e.damage;
        if (hit.status !== "supported") return [];
        const active = buffs(e);
        const name = actionName(e.actionId, actions);
        const actor = actors[e.damageOwnerId] ?? e.damageOwnerId;
        const stats = "scalingStats" in e ? e.scalingStats : e.effectiveStats;
        const details =
          hit.formula === "standard-damage-v0.1"
            ? (titles[hit.effectiveDamageType] ?? hit.effectiveDamageType) +
              " · MV " +
              number(hit.totalMotionValue * 100, 2) +
              " % · Bonus " +
              number(hit.totalDamageBonusPercent, 2) +
              " % · Ampl. " +
              number(hit.damageAmplificationPercent, 2) +
              " % · DÉF ignorée " +
              number(hit.defenseIgnore * 100, 2) +
              " % · RÉS effective " +
              number(hit.effectiveResistance * 100, 2) +
              " %"
            : hit.formula;
        const audit =
          details +
          " · ATQ " +
          number(stats.attack) +
          " · CRIT " +
          number(stats.critRate, 1) +
          " / " +
          number(stats.critDamage, 1) +
          " %";
        if (
          (onlyBuffs && !active.length) ||
          ![name, actor, ...active, audit]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase())
        )
          return [];
        return [
          {
            i,
            name,
            actor,
            active,
            audit,
            total: hit.total,
            time: e.timestamp - start,
          },
        ];
      })
    : [];
  return (
    <details
      className={s.card}
      onToggle={(e) => {
        if (e.currentTarget === e.target) setOpen(e.currentTarget.open);
      }}
    >
      <summary>Impacts et bonus appliqués · {events.length}</summary>
      {open && (
        <>
          <div className={s.row}>
            <label className={s.field}>
              Rechercher un impact
              <input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(60);
                }}
                type="search"
                placeholder="Action, personnage, bonus…"
              />
            </label>
            <label className={s.check}>
              <input
                type="checkbox"
                checked={onlyBuffs}
                onChange={(e) => setOnlyBuffs(e.target.checked)}
              />
              Avec bonus de dégâts
            </label>
            <button
              className={s.button}
              disabled={!rows.length}
              onClick={() =>
                asCsv(filename, [
                  [
                    "Temps (s)",
                    "Personnage",
                    "Action",
                    "Non CRIT",
                    "CRIT",
                    "Attendu",
                    "Bonus",
                    "Calcul",
                  ],
                  ...rows.map((r) => [
                    r.time,
                    r.actor,
                    r.name,
                    r.total.nonCrit,
                    r.total.crit,
                    r.total.expected,
                    r.active.join(" / "),
                    r.audit,
                  ]),
                ])
              }
            >
              Exporter en CSV · {rows.length}
            </button>
          </div>
          <p className={s.hint}>
            Dégâts de chaque impact, avec ses bonus actifs et ses statistiques
            de combat. Les montants fixes liés au scénario peuvent être
            regroupés séparément dans le total.
          </p>
          <div className={s.scroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Temps</th>
                  <th>Action</th>
                  <th>Attendu</th>
                  <th>Calcul de l’impact</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((r) => (
                  <tr key={r.i}>
                    <td>{seconds(r.time)}</td>
                    <td>
                      <strong>{r.actor}</strong>
                      <br />
                      {r.name}
                    </td>
                    <td>
                      {number(r.total.expected)}
                      <br />
                      <span className={s.hint}>
                        {number(r.total.nonCrit)} / {number(r.total.crit)}
                      </span>
                    </td>
                    <td>
                      <span className={s.hint}>{r.audit}</span>
                      {r.active.map((label) => (
                        <div key={label}>{label}</div>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows.length && (
            <p className={s.hint}>Aucun impact pour ces filtres.</p>
          )}
          {rows.length > limit && (
            <button
              className={s.button}
              onClick={() => setLimit((n) => n + 80)}
            >
              Afficher plus
            </button>
          )}
        </>
      )}
    </details>
  );
}
export function Totals({ damage }: { damage: DamageAmounts }) {
  return (
    <div className={s.metrics}>
      <Metric name="Sans CRIT">{number(damage.nonCrit)}</Metric>
      <Metric name="Avec CRIT">{number(damage.crit)}</Metric>
      <Metric name="Moyenne">{number(damage.expected)}</Metric>
    </div>
  );
}
