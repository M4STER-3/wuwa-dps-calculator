"use client";
import { useState, type ReactNode } from "react";
import {
  appliedBonuses,
  type AppliedBonus,
  type Impact,
} from "@/domain/impact-buffs";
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
  attack: "ATQ",
  defense: "DÉF",
  hp: "PV",
  critRate: "Taux CRIT",
  critDamage: "DGT CRIT",
  energyRegen: "Recharge",
  healingBonus: "Soins",
  tuneBreakBoost: "Bonus Tune",
  "motion-value": "Multiplicateur",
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
function formatBuff(b: AppliedBonus, actors: Record<string, string>) {
  const who = actors[b.ownerId];
  const label = [
    ...new Set(
      [who, b.sourceLabel, b.ruleLabel].flatMap((v) => v?.split(" · ") ?? []),
    ),
  ];
  const v = b.value;
  const amount = b.fixed
    ? number(b.fixed.critRatePercent, 1) +
      " / " +
      number(b.fixed.critDamagePercent, 1) +
      " %"
    : v === undefined
      ? ""
      : b.unit === "multiplier"
        ? "× " + number(v, 4)
        : (v > 0 ? "+" : "") +
          number(v, 3) +
          (b.unit === "points" ? " pts" : b.unit === "percent" ? " %" : "");
  return [...label, (displayModifier[b.kind] ?? b.kind) + " " + amount]
    .filter(Boolean)
    .join(" · ");
}
export function actionName(id: string, actions: readonly CombatAction[] = []) {
  const statuses: Record<string, string> = {
    "status-aero-erosion": "Aero Erosion",
    "status-spectro-frazzle": "Spectro Frazzle",
    "status-electro-flare": "Electro Flare",
    "status-glacio-chafe": "Glacio Chafe",
    "precise-hiyuki-glacio-bite-status-damage": "Glacio Bite",
    "precise-hiyuki-fine-snow-glacio-bite": "Fine Snow · Glacio Bite",
    "status-fusion-burst": "Fusion Burst",
    "denia-field-burst": "Fusion Burst · Erosion Field S6",
    "aemeath-fusion-burst": "Fusion Burst · Aemeath",
  };
  return (
    statuses[id] ??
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
  const [onlyStatuses, setOnlyStatuses] = useState(false);
  const countStatuses = events.filter(
    (e) =>
      e.damage.status === "supported" &&
      e.damage.formula === "negative-status-v0.2",
  ).length;
  const [source, pickSource] = useState("");
  const [receiving, pickReceiver] = useState("");
  const provider =
    Object.hasOwn(actors, source) || source === "allies" || source === "own"
      ? source
      : "";
  const receiver = Object.hasOwn(actors, receiving) ? receiving : "";
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(60);
  const rows = open
    ? events.flatMap((e, i) => {
        const hit = e.damage;
        if (hit.status !== "supported") return [];
        if (
          onlyStatuses &&
          countStatuses &&
          hit.formula !== "negative-status-v0.2"
        )
          return [];
        if (receiver && receiver !== e.damageOwnerId) return [];
        const contributions = appliedBonuses(e).filter((x) =>
          provider === "allies"
            ? x.ownerId !== e.damageOwnerId
            : provider === "own"
              ? x.ownerId === e.damageOwnerId
              : !provider || provider === x.ownerId,
        );
        if (provider && !contributions.length) return [];
        const active = [
          ...new Set(contributions.map((x) => formatBuff(x, actors))),
        ];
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
        const status = hit.formula === "negative-status-v0.2" ? hit : undefined;
        const audit = status
          ? "Altération · " +
            status.stacks +
            " cumul" +
            (status.stacks > 1 ? "s" : "") +
            (status.scalingLimit
              ? " · Dégâts au plafond de " + status.scalingLimit
              : "") +
            (status.trailSpent !== undefined
              ? " · Fusion Trail consommé " + status.trailSpent
              : "") +
            " · Niv. " +
            status.attackerLevel +
            " · Base " +
            number(status.levelConstant) +
            " · Multiplicateur " +
            number(status.motionValueBasisPoints / 100, 2) +
            " %" +
            " · Augmentation " +
            number(status.multiplierIncreasePercent, 2) +
            " % · Ampl. " +
            number(status.damageAmplificationPercent, 2) +
            " % · RÉS effective " +
            number(status.effectiveResistance * 100, 2) +
            " % · Taux CRIT " +
            number(status.effectiveCritRate * 100, 1) +
            " %"
          : details +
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
            stacks: status?.stacks,
            limit: status?.scalingLimit,
            trail: status?.trailSpent,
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
            {Object.keys(actors).length > 1 && (
              <>
                <label className={s.field}>
                  Dégâts de
                  <select
                    value={receiver}
                    onChange={(e) => {
                      pickReceiver(e.currentTarget.value);
                      setLimit(60);
                    }}
                  >
                    <option value="">Tous les membres</option>
                    {Object.entries(actors).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={s.field}>
                  Bonus de
                  <select
                    value={provider}
                    onChange={(e) => {
                      pickSource(e.currentTarget.value);
                      setLimit(60);
                    }}
                  >
                    <option value="">Toutes les sources</option>
                    <option value="allies">Alliés uniquement</option>
                    <option value="own">Personnage lui-même</option>
                    {Object.entries(actors).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label className={s.check}>
              <input
                type="checkbox"
                checked={onlyBuffs}
                onChange={(e) => setOnlyBuffs(e.target.checked)}
              />
              Avec bonus appliqué
            </label>
            {countStatuses > 0 && (
              <label className={s.check}>
                <input
                  type="checkbox"
                  checked={onlyStatuses}
                  onChange={(e) => {
                    setOnlyStatuses(e.target.checked);
                    setLimit(60);
                  }}
                />
                Altérations seules · {countStatuses}
              </label>
            )}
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
                    "Cumuls d’altération",
                    "Plafond pour les dégâts",
                    "Fusion Trail consommé",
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
                    r.stacks ?? "",
                    r.limit ?? "",
                    r.trail ?? "",
                  ]),
                ])
              }
            >
              Exporter en CSV · {rows.length}
            </button>
          </div>
          <p className={s.hint}>
            {rows.length > 0 && (
              <>
                <b>
                  {number(rows.reduce((a, r) => a + r.total.expected, 0))}{" "}
                  dégâts moyens
                </b>{" "}
                sur {rows.length} impact{rows.length === 1 ? "" : "s"} après
                filtrage.{" "}
              </>
            )}
            Sous la moyenne figurent les dégâts sans CRIT et avec CRIT. Les
            dégâts fixes du scénario peuvent être regroupés séparément.{" "}
            {provider &&
              "Le filtre de source masque les autres bonus dans le journal. Le calcul conserve tous les effets actifs."}
          </p>
          <div className={s.scroll}>
            <table className={s.table + " " + s.impactTable}>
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
