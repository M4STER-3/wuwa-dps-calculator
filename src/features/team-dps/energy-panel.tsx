"use client";
import Link from "next/link";
import type { TeamCycleValidation } from "@/domain/team-dps-cycle";
import type { PreparedTeam } from "@/domain/team-lab";
import { RechargeGear } from "./recharge-gear";
import { energyBalance, rechargeWindow } from "@/domain/energy-model";
import { NumberField, number, seconds } from "@/features/lab/controls";
import { asCsv } from "@/features/lab/report";
import s from "@/features/lab/lab.module.css";

const sources: Record<string, string> = {
  flat: "Restitution fixe",
  calc: "WuWa Calc · impact d’Écho",
  lab: "WuwaLAB",
  iris: "I.R.I.S.",
  raw: "Jeu 3.8 · coups",
  sim: "WuWaSim",
  mixed: "WuwaLAB + WuWaSim",
  pistils: "WuwaLAB + pistils consommés",
  game: "Données de compétence",
};

export function EnergyPanel({
  team,
  result,
  onRecharge,
}: {
  team: PreparedTeam;
  result: TeamCycleValidation;
  onRecharge: (er: Record<string, number>) => void;
}) {
  if (!team.trackEnergy)
    return (
      <p className={s.hint}>
        Suivi d’énergie désactivé. Seuls les prérequis propres à certains
        personnages sont appliqués. La répétition du passage peut être
        surestimée.
      </p>
    );
  const balances = team.actors.map((x) => ({
    ...energyBalance(result.cycle1, x.actorId),
    budget: rechargeWindow(result, x.actorId),
  }));
  const update = (id: string, v?: number) => {
    const next = { ...team.erByActorId };
    if (v === undefined) delete next[id];
    else next[id] = v;
    onRecharge(next);
  };
  const rows = [result.cycle1, result.cycle2].flatMap((cycle, i) =>
    (cycle.energyTransfers ?? []).map((t) => {
      const a = cycle.actorsById[t.actorId]!,
        target = cycle.actorsById[t.recipient]!;
      return [
        i + 1,
        Number(t.timestamp.toFixed(5)),
        a.resonator.name,
        t.label ?? a.actions[t.actionId]?.name ?? t.actionId,
        target.resonator.name,
        t.base,
        t.source === "flat" ? "" : Number(t.er.toFixed(4)),
        Number(t.amount.toFixed(6)),
        t.credited,
        t.before,
        t.after,
        t.concerto,
        sources[t.source] ?? t.source,
      ];
    }),
  );
  const assumed = balances.flatMap((b) =>
    b.handoffs.filter((h) => h.assumed),
  ).length;
  const unknown = balances.filter((b) => b.unknown.length);
  return (
    <details className={s.card}>
      <summary>
        Bilan de recharge et Concerto
        {assumed > 0
          ? " · " + assumed + " relais supposé" + (assumed > 1 ? "s" : "")
          : ""}
      </summary>
      <div className={s.rowBetween}>
        <h3>Gains de Libération · Passage 1</h3>
        <button
          className={s.button}
          disabled={!rows.length}
          onClick={() =>
            asCsv("wuwa-recharge", [
              [
                "Passage",
                "Temps cumulé (s)",
                "Lanceur",
                "Action",
                "Destinataire",
                "Base après partage",
                "Recharge (%)",
                "Gain potentiel",
                "Gain crédité",
                "Avant",
                "Après",
                "Concerto de base",
                "Source",
              ],
              ...rows,
            ])
          }
        >
          Exporter les gains en CSV
        </button>
      </div>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              {[
                "Membre",
                "Recharge",
                "Perso.",
                "Alliés",
                "Reçus",
                "Excédent",
                "Dépense",
                "Seuil brut",
              ].map((l) => (
                <th key={l}>{l}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {balances.map((b) => (
              <tr key={b.id}>
                <th scope="row">{b.name}</th>
                {b.meter ? (
                  <>
                    <td>{number(b.er, 2)} %</td>
                    <td>{number(b.own, 2)}</td>
                    <td>{number(b.shared, 2)}</td>
                    <td>{number(b.earned, 2)}</td>
                    <td>{number(b.overflow, 2)}</td>
                    <td>{b.uses ? b.uses + " × " + b.meter.max : "—"}</td>
                    <td>{b.threshold ? number(b.threshold, 1) + " %" : "—"}</td>
                  </>
                ) : (
                  <td colSpan={7}>
                    Jauge spéciale, coût standard non modélisé.
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={s.hint}>
        Les colonnes Perso. et Alliés incluent les gains potentiels et les
        restitutions fixes. L’excédent est perdu quand la jauge est pleine. Le
        seuil brut est la recharge nécessaire pour couvrir les dépenses du
        passage avec ces gains, hors plafonnement, bonus temporaires et
        remboursements fixes. Il ne garantit pas une Libération disponible au
        bon moment.{" "}
        <Link className={s.link} href="/methode#energie">
          Calcul et sources
        </Link>
      </p>
      <div className={s.slots}>
        {balances.map((b) => (
          <div key={b.id} className={s.inset}>
            <h3>{b.name}</h3>
            {b.handoffs.length ? (
              b.handoffs.map((h, i) => (
                <p
                  key={i}
                  className={h.assumed || !h.granted ? s.warning : s.hint}
                >
                  {seconds(h.timestamp)} · Concerto{" "}
                  {h.before === undefined ? "—" : number(h.before, 2)} / 100 ·{" "}
                  {h.assumed
                    ? "Relais supposé"
                    : h.granted
                      ? h.via
                        ? h.via + " · Concerto conservé"
                        : "Relais activé"
                      : "Sans Outro"}
                </p>
              ))
            ) : (
              <p className={s.hint}>
                Concerto final ·{" "}
                {b.concerto ? number(b.concerto.current, 2) : "—"} / 100
              </p>
            )}
            {b.meter && (
              <>
                {b.budget && (
                  <div className={s.stack}>
                    <p className={b.budget.paid ? s.hint : s.warning}>
                      Deuxième Libération à {seconds(b.budget.end)} ·{" "}
                      {number(b.budget.available, 2)} /{" "}
                      {number(b.budget.cost, 2)}
                    </p>
                    <p className={s.hint}>
                      Entre les deux lancements, {number(b.budget.base, 2)}{" "}
                      points de base, {number(b.budget.fixed, 2)} fixes et{" "}
                      {number(b.budget.extra, 2)} liés aux bonus de recharge
                      actifs.
                    </p>
                  </div>
                )}
                <NumberField
                  label={"Recharge simulée (%) · " + b.name}
                  min={0}
                  max={1000}
                  value={b.er}
                  onChange={(v) => update(b.id, v)}
                />
                <div className={s.row}>
                  {b.budget?.target !== undefined &&
                    b.budget.target > b.er &&
                    b.budget.target <= 1000 && (
                      <button
                        className={s.chip}
                        onClick={() => update(b.id, b.budget?.target)}
                      >
                        Tester {number(b.budget.target, 1)} %
                      </button>
                    )}
                  {team.erByActorId?.[b.id] !== undefined && (
                    <button
                      className={s.textButton}
                      onClick={() => update(b.id)}
                    >
                      Reprendre la fiche
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
      <p className={s.hint}>
        Ces réglages recalculent aussi les aptitudes liées à la recharge. Ils
        restent propres à cette composition et ne modifient pas la Box. Un
        changement efface les mesures de fin de passage.
      </p>
      <RechargeGear team={team} result={result} />
      {unknown.map((b) => (
        <p key={b.id} className={s.hint}>
          {b.name} · Gains non renseignés pour {b.unknown.join(", ")}.
        </p>
      ))}
    </details>
  );
}
