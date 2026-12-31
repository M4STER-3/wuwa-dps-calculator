"use client";
import { useState } from "react";
import type {
  TeamSimulationResult,
  TeamActorInput,
} from "@/domain/team-engine";
import type { CombatAction } from "@/domain/models";
import { asCsv, actionName } from "@/features/lab/report";
import { number, seconds, elementName } from "@/features/lab/controls";
import s from "@/features/lab/lab.module.css";

export function ResourceLedger({
  cycle,
  actors,
  actions,
  labels,
  start,
  pass,
}: {
  cycle: TeamSimulationResult;
  actors: readonly TeamActorInput[];
  actions: readonly CombatAction[];
  labels: Record<string, string>;
  start: number;
  pass: number;
}) {
  const [open, setOpen] = useState(false);
  const [selected, select] = useState("");
  const events = cycle.stateTransitions.filter(
    (t) =>
      t.resourceChange &&
      t.detail !== "resonance-energy" &&
      t.detail !== "concerto",
  );
  const members = actors.flatMap(
    (a) =>
      a.resonator.combat?.resources.flatMap((r) =>
        events.some((t) => t.ownerId === a.actorId && t.detail === r.id)
          ? [
              {
                id: JSON.stringify([a.actorId, r.id]),
                label: a.resonator.name + " · " + r.name,
                owner: a.actorId,
                resource: r.id,
              },
            ]
          : [],
      ) ?? [],
  );
  if (!members.length) return null;
  const chosen = members.find((x) => x.id === selected) ?? members[0]!;
  const rows = open
    ? events.flatMap((t) => {
        if (t.ownerId !== chosen.owner || t.detail !== chosen.resource)
          return [];
        const c = t.resourceChange!;
        const element = c.element
          ? (elementName[c.element as keyof typeof elementName] ?? c.element)
          : "";
        const action = c.actionId ? actionName(c.actionId, actions) : "";
        return [
          {
            time: t.timestamp - start,
            actor: labels[c.triggeringActorId] ?? "—",
            element,
            action,
            source: c.source === action ? "" : c.source,
            before: c.before,
            after: c.after,
            delta: c.after - c.before,
          },
        ];
      })
    : [];
  return (
    <details className={s.card} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Journal des charges · Passage {pass}</summary>
      <div className={s.row}>
        <label className={s.field}>
          Ressource à examiner
          <select
            value={chosen.id}
            onChange={(e) => select(e.currentTarget.value)}
          >
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
        <button
          className={s.button}
          type="button"
          onClick={() =>
            asCsv("wuwa-charges-passage-" + pass, [
              [
                "Ressource",
                "Temps (s)",
                "Déclencheur",
                "Attribut",
                "Action",
                "Origine",
                "Avant",
                "Variation",
                "Après",
              ],
              ...rows.map((r) => [
                chosen.label,
                Number(r.time.toFixed(7)),
                r.actor,
                r.element,
                r.action,
                r.source,
                r.before,
                Number(r.delta.toFixed(7)),
                r.after,
              ]),
            ])
          }
        >
          Exporter les charges en CSV
        </button>
      </div>
      <p className={s.hint}>
        Seules les opérations modélisées apparaissent. La variation indique le
        gain ou la dépense après application du plafond. Les jauges de
        Libération et de Concerto ont leur propre bilan.
      </p>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              {[
                "Temps",
                "Déclencheur",
                "Action et origine",
                "Avant",
                "Variation",
                "Après",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>{seconds(r.time)}</td>
                <td>
                  {r.actor}
                  {r.element && " · " + r.element}
                </td>
                <td>
                  {r.action}
                  {r.source && <p className={s.hint}>{r.source}</p>}
                </td>
                <td>{number(r.before, 2)}</td>
                <td>
                  {r.delta > 0 ? "+" : ""}
                  {number(r.delta, 2)}
                </td>
                <td>
                  <b>{number(r.after, 2)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
