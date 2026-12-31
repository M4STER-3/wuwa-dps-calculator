"use client";
import { useMemo, useState } from "react";
import type { TeamCycleValidation } from "@/domain/team-dps-cycle";
import type { PreparedTeam } from "@/domain/team-lab";
import { replayWithEchoes, type PieceChange } from "@/domain/recharge-gear";
import { reviewedEchoStatTableV1 as table } from "@/game-data/echo-stats-v1";
import catalog from "../../../public/data/wuwa/echo-catalog-v1.json";
import { statLabel } from "@/features/echo-editor/stat-label";
import { number, useLabSettings } from "@/features/lab/controls";
import { asCsv } from "@/features/lab/report";
import { nameOf } from "@/features/lab/samples";
import { teamStore } from "@/storage/team-rotation-storage";
import s from "@/features/lab/lab.module.css";

const percent = (v: number) => number(v, 2) + " %";
function describe(change: PieceChange) {
  const { before, primary, next, replaced, previous } = change;
  const piece =
    catalog.echoes.find((e) => e.id === before.echoId)?.name ?? before.echoId;
  const parts: string[] = [];
  if (primary) {
    const old = table.primaryMainStatsByCost[3].find(
      (v) => v.id === before.primaryMainStatId,
    );
    parts.push(
      "Principale · " +
        (old
          ? statLabel(old.stat) +
            " " +
            percent(old.progression.points[0]!.value)
          : "ancienne valeur") +
        " → recharge 32 %",
    );
  }
  if (next) {
    const old = before.substats.find((x) => x.statId === replaced);
    const def = table.substatRolls.find((x) => x.statId === replaced);
    const was = previous
      ? "recharge " + percent(previous)
      : old && def
        ? statLabel(def.stat) +
          " " +
          (def.application === "flat" ? number(old.value) : percent(old.value))
        : "emplacement libre";
    parts.push("Secondaire · " + was + " → recharge " + percent(next));
  }
  return { piece, parts };
}
function outcome(r: TeamCycleValidation) {
  return r.twoCycleDps !== undefined
    ? number(r.twoCycleDps) + " DPS"
    : r.repeatability === "not-repeatable"
      ? "Passage incomplet"
      : "Indéterminé";
}

const exportHeaders = [
  "Personnage",
  "Recharge initiale (%)",
  "Cible (%)",
  "Recharge finale (%)",
  "Emplacement",
  "Écho",
  "Changements",
];
const restore = (team: PreparedTeam) =>
  teamStore.save({
    ...team.source.draft,
    trialByBuildId: undefined,
    erByActorId: undefined,
    observedEnergyByActorId: undefined,
  });

export function TrialNotice({ team }: { team: PreparedTeam }) {
  if (!team.trials.length) return null;
  const rows = team.trials.flatMap(
    ({ build, trial, proposal }) =>
      proposal?.changes.map((change) => {
        const { piece, parts } = describe(change);
        return [
          nameOf(build),
          build.finalStats.energyRegen,
          trial.target,
          proposal.build.finalStats.energyRegen,
          change.index + 1,
          piece,
          parts.join(" / "),
        ];
      }) ?? [],
  );
  return (
    <div className={s.card} aria-label="Échos d’essai" role="region">
      <div className={s.rowBetween}>
        <div>
          <p className={s.kicker}>
            {rows.length ? "Échos d’essai actifs" : "Essai désactivé"}
          </p>
          {team.trials.map(({ build, proposal }) => (
            <p key={build.id} className={proposal ? s.hint : s.warning}>
              <strong>{nameOf(build)}</strong>
              {" · "}
              {proposal
                ? percent(build.finalStats.energyRegen) +
                  " → " +
                  percent(proposal.build.finalStats.energyRegen) +
                  " de recharge"
                : "Fiche modifiée ou essai indisponible. Le calcul utilise la fiche actuelle."}
            </p>
          ))}
        </div>
        <button
          type="button"
          className={s.button}
          onClick={() => restore(team)}
        >
          Revenir aux fiches
        </button>
      </div>
      {rows.length > 0 && (
        <details>
          <summary>Voir les pièces de cet essai</summary>
          {rows.map(([name, , , , slot, piece, changes]) => (
            <p key={String(name) + "-" + slot} className={s.hint}>
              <strong>
                {name} · {slot} · {piece}
              </strong>
              {" · "}
              {changes}
            </p>
          ))}
          <button
            type="button"
            className={s.button}
            onClick={() => asCsv("wuwa-echos-equipe", [exportHeaders, ...rows])}
          >
            Exporter l’essai actif en CSV
          </button>
        </details>
      )}
      <p className={s.hint}>
        Ces pièces restent dans cette équipe. Ta Box est intacte. Revenir aux
        fiches réinitialise aussi les valeurs d’énergie saisies.
      </p>
    </div>
  );
}

export function RechargeGear({
  team,
  result,
}: {
  team: PreparedTeam;
  result: TeamCycleValidation;
}) {
  const [active, show] = useState(false);
  const [replace, setReplace] = useState(
    team.trials[0]?.trial.allowReplacement ?? true,
  );
  const { target } = useLabSettings();
  const test = useMemo(
    () =>
      active ? replayWithEchoes(team, result, target, replace) : undefined,
    [active, team, result, target, replace],
  );
  const original = test?.baseline.dps.teamDps;
  const next = test?.replay.dps.teamDps;
  const inUse =
    !!test &&
    team.trials.length > 0 &&
    team.trials.length === Object.keys(test.trialDraft.trialByBuildId).length &&
    !Object.keys(team.erByActorId ?? {}).length &&
    !Object.keys(team.observedEnergyByActorId ?? {}).length &&
    team.trials.every(
      ({ build, trial, proposal }) =>
        proposal &&
        trial.allowReplacement === replace &&
        trial.target === test.trialDraft.trialByBuildId[build.id]?.target,
    );
  const delta =
    original && next !== undefined ? (next / original - 1) * 100 : undefined;
  const changes =
    test?.suggestions.flatMap(
      (x) =>
        x.proposal?.changes.map((change) => {
          const { piece, parts } = describe(change);
          return [
            x.name,
            x.base,
            x.budget?.target ?? "",
            x.proposal?.build.finalStats.energyRegen ?? "",
            change.index + 1,
            piece,
            parts.join(" / "),
          ];
        }) ?? [],
    ) ?? [];
  return (
    <details className={s.card} onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Tester la recharge avec d’autres Échos</summary>
      <p className={s.hint}>
        Cet essai repart des fiches, sans les recharges simulées ni les jauges
        saisies. Il propose des pièces hypothétiques de même coût et de même
        ensemble. Ta Box reste intacte.
      </p>
      <div className={s.rowBetween}>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={replace}
            onChange={(e) => setReplace(e.currentTarget.checked)}
          />{" "}
          Autoriser le remplacement d’une sous-statistique sur les pièces
          complètes
        </label>
        <button
          type="button"
          className={s.button}
          disabled={!changes.length}
          onClick={() => asCsv("wuwa-essai-echos", [exportHeaders, ...changes])}
        >
          Exporter les changements en CSV
        </button>
      </div>
      {test ? (
        <>
          <div className={s.scroll}>
            <table className={[s.table, s.gearTable].join(" ")}>
              <thead>
                <tr>
                  <th>Équipement</th>
                  <th>Premier passage</th>
                  <th>Deux passages réunis</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">Fiches actuelles</th>
                  <td>
                    {original !== undefined ? number(original) + " DPS" : "—"}
                  </td>
                  <td>{outcome(test.baseline)}</td>
                </tr>
                <tr>
                  <th scope="row">Essai</th>
                  <td>
                    {next !== undefined ? number(next) + " DPS" : "—"}{" "}
                    {delta !== undefined &&
                      " (" + (delta > 0 ? "+" : "") + percent(delta) + ")"}
                  </td>
                  <td>{outcome(test.replay)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {changes.length > 0 && (
            <div className={s.rowBetween}>
              <button
                type="button"
                className={inUse ? s.button : s.primary}
                onClick={() =>
                  inUse ? restore(team) : teamStore.save(test.trialDraft)
                }
              >
                {inUse ? "Retirer l’essai" : "Utiliser ces Échos dans l’équipe"}
              </button>
              <p className={s.hint} role="status">
                {inUse
                  ? "Essai actif pour les deux passages, les ordres et les séquences. Tu peux enregistrer cette équipe."
                  : "Appliquer l’essai remplace les recharges simulées et réinitialise les jauges saisies."}
              </p>
            </div>
          )}
          <div className={s.slots}>
            {test.suggestions.map(({ id, name, base, budget, proposal }) => {
              const shortage = test.replay.cycle2.diagnostics.find(
                (d) =>
                  d.shortage?.actorId === id &&
                  d.shortage.semantic === "resonance-energy",
              )?.shortage;
              return (
                <div key={id} className={s.slot}>
                  <h3>{name}</h3>
                  <strong>
                    {percent(base)}
                    {proposal &&
                      " → " + percent(proposal.build.finalStats.energyRegen)}
                  </strong>
                  {budget?.target === undefined ? (
                    <p className={s.hint}>
                      Pas de coût standard comparable entre les deux passages.
                    </p>
                  ) : (
                    <>
                      <p className={s.hint}>
                        Cible entre deux Libérations · {percent(budget.target)}{" "}
                        {proposal && (
                          <>
                            <br />
                            Plafond des pièces ·{" "}
                            {percent(proposal.ceiling.maximum)}
                          </>
                        )}
                      </p>
                      {!proposal ? (
                        <p className={s.hint}>
                          Équipement détaillé manquant ou incompatible avec les
                          statistiques de la fiche.
                        </p>
                      ) : (
                        <>
                          {!proposal.reached && (
                            <p className={s.warning}>
                              Il manque{" "}
                              {number(
                                budget.target -
                                  proposal.build.finalStats.energyRegen,
                                2,
                              )}{" "}
                              points de recharge avec ces options.
                            </p>
                          )}
                          {proposal.changes.length ? (
                            proposal.changes.map((change) => {
                              const { piece, parts } = describe(change);
                              return (
                                <div key={change.index}>
                                  <b>
                                    {change.index + 1} · {piece}
                                  </b>
                                  {parts.map((v) => (
                                    <p className={s.hint} key={v}>
                                      {v}
                                    </p>
                                  ))}
                                </div>
                              );
                            })
                          ) : (
                            <p className={s.hint}>
                              {proposal.reached
                                ? "Recharge déjà suffisante."
                                : "Aucun gain supplémentaire possible."}
                            </p>
                          )}
                        </>
                      )}
                    </>
                  )}
                  {shortage && (
                    <p className={s.warning}>
                      Au deuxième passage, il reste{" "}
                      {number(shortage.current, 2)} points sur{" "}
                      {number(shortage.needed, 2)} requis.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          <p className={s.hint}>
            Les valeurs sont celles d’Échos 5 étoiles à +25. Le calcul conserve
            les statistiques CRIT et privilégie les sous-statistiques avant les
            principales. Les pièces peuvent devoir être obtenues à nouveau. Cet
            essai ne vérifie ni ton inventaire ni la possibilité d’enchaîner les
            rotations à l’infini.
            {!team.manual && !team.strict
              ? " Les relais automatiques restent supposés."
              : ""}
          </p>
        </>
      ) : (
        active && (
          <p className={s.hint}>
            Il faut un premier passage complet avec les fiches d’origine pour
            comparer l’équipement.
          </p>
        )
      )}
    </details>
  );
}
