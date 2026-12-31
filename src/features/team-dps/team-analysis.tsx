"use client";
import { BuffPanel } from "./buff-panel";
import { ResourceLedger } from "./resource-ledger";
import { EnergyPanel } from "./energy-panel";
import { useMemo, useState } from "react";
import type { UserBuild } from "@/domain/models";
import {
  prepareTeam,
  assessTeam,
  teamLimitations,
  permutations,
  type PreparedTeam,
} from "@/domain/team-lab";
import type { TeamRotationDraft } from "@/domain/team-rotation-builder";
import type { TeamCycleValidation } from "@/domain/team-dps-cycle";
import { relayCounts } from "@/domain/concerto-preparation";
import { HandoffPanel } from "./handoff-panel";
import type { TeamDiagnostic } from "@/domain/team-engine";
import {
  seconds,
  number,
  NumberField,
  useLabSettings,
} from "@/features/lab/controls";
import {
  Metric,
  Bars,
  Impacts,
  actionName,
  asCsv,
} from "@/features/lab/report";
import { nameOf } from "@/features/lab/samples";
import s from "@/features/lab/lab.module.css";

const feedback: Partial<Record<TeamDiagnostic["code"], string>> = {
  "action-cooldown": "Compétence en recharge",
  "action-resource-rejected": "Ressources insuffisantes",
  "hit-timing-required": "Instant des impacts manquant",
  "timing-required": "Durée d’action manquante",
  "team-energy-propagation-required": "Gain d’énergie de groupe incomplet",
  "requirement-context-required": "Condition non vérifiée",
  "modifier-context-required": "Bonus non résolu",
  "inactive-actor-action": "Personnage hors terrain",
  "switch-cooldown": "Retour trop rapide",
  "missing-exact-talent-data": "Niveau de talent non documenté",
  "unknown-action": "Aptitude inconnue",
  "team-context-unsupported": "Contexte de combat incomplet",
};
const label = (t: TeamCycleValidation) =>
  t.repeatability === "repeatable"
    ? relayCounts(t.cycle1).assumed || relayCounts(t.cycle2).assumed
      ? "Deux passages · relais supposés"
      : "Deux passages exécutés"
    : t.repeatability === "not-repeatable"
      ? "Boucle interrompue"
      : "Boucle à vérifier";
function Notices({ notes }: { notes: readonly TeamDiagnostic[] }) {
  const rows = [...new Map(notes.map((n) => [n.code + n.message, n])).values()];
  return rows.length ? (
    <details className={s.card}>
      <summary>
        {rows.length} points à vérifier ·{" "}
        {feedback[rows[0]!.code] ?? rows[0]!.code}
      </summary>
      {rows.map((n, i) => (
        <div key={i}>
          <b>
            {feedback[n.code] ?? n.code}
            {n.stepIndex !== undefined ? " · Étape " + (n.stepIndex + 1) : ""}
          </b>
          <p className={s.hint}>{n.message}</p>
        </div>
      ))}
    </details>
  ) : null;
}
export function TeamAnalysis({
  team,
  result,
  onMeasure,
  onRecharge,
}: {
  team: PreparedTeam;
  result: TeamCycleValidation;
  onRecharge: (er: Record<string, number>) => void;
  onMeasure: (values: Record<string, number>) => void;
}) {
  const [second, setSecond] = useState(false);
  const actors = team.actors;
  const readings = result.observedEnergyByActorId;
  const energy = actors.flatMap((a) => {
    const id = a.actorId;
    const state = result.cycle1.finalState.actorsById[id];
    const meter = Object.values(state?.resources ?? {}).find(
      (r) => r.semantic === "resonance-energy",
    );
    const shortage = result.cycle2.diagnostics.find(
      (d) =>
        d.shortage?.actorId === id &&
        d.shortage.semantic === "resonance-energy",
    )?.shortage;
    return meter ? [{ id, name: a.resonator.name, meter, shortage }] : [];
  });
  const errors = teamLimitations(team);
  const labels = Object.fromEntries(
    actors.map((a) => [a.actorId, a.resonator.name]),
  );
  const actions = actors.flatMap((a) => [
    ...(a.resonator.combat?.actions ?? []),
    ...(a.actions ?? []),
    ...(a.mainEcho?.action ? [a.mainEcho.action] : []),
    ...(a.mainEcho?.followUps ?? []),
  ]);
  const cycle = second ? result.cycle2 : result.cycle1;
  const relays = relayCounts(result.cycle1);
  const nextRelays = relayCounts(result.cycle2);
  const start = second ? result.cycle1.currentTimeSeconds : 0;
  const dps = second ? result.secondDps : result.dps;
  const rows = actors.map((a, i) => ({
    label: a.resonator.name,
    value: dps.byActor[a.actorId]?.expectedDamage ?? 0,
    color: ["#386aec", "#7457ce", "#198673"][i],
  }));
  const heal = cycle.healingEvents.reduce((t, e) => t + e.result.amount, 0);
  const shields = cycle.shieldEvents.reduce((t, e) => t + e.result.amount, 0);
  const statuses = cycle.stateTransitions.filter((e) =>
    /effect|status|stack|form|mark/.test(e.kind),
  );
  const counts = cycle.eventLog.filter(
    (e) => e.kind === "action-hit" && e.payload?.estimatedHit,
  ).length;
  return (
    <>
      <section className={s.hero}>
        <div className={s.rowBetween}>
          <div>
            <p className={s.kicker}>
              {team.manual ? "Script manuel" : "Rotation automatique"} ·{" "}
              {team.strict ? "Vérification stricte" : "Estimation"}
              {Object.keys(readings).length > 0 &&
                " · Énergie personnalisée au passage 2"}
            </p>
            <h2>{actors.map((a) => a.resonator.name).join(" → ")}</h2>
          </div>
          <span
            className={
              result.repeatability === "repeatable" &&
              !relays.assumed &&
              !nextRelays.assumed
                ? s.success
                : s.warning
            }
          >
            {label(result)}
          </span>
        </div>
        <div className={s.metrics} aria-live="polite">
          <Metric
            name={result.dps.available ? "DPS · Passage 1" : "DPS 1 · Partiel"}
          >
            {result.dps.available && result.dps.teamDps !== undefined
              ? number(result.dps.teamDps)
              : "—"}
          </Metric>
          <Metric name="DPS · Passage 2">
            {result.secondDps.teamDps !== undefined
              ? number(result.secondDps.teamDps)
              : "—"}
          </Metric>
          <Metric name="DPS sur 2 passages">
            {result.twoCycleDps === undefined
              ? "—"
              : number(result.twoCycleDps)}
          </Metric>
          <Metric name="Durée du premier passage">
            {result.dps.durationSeconds
              ? seconds(result.dps.durationSeconds)
              : "—"}
          </Metric>
        </div>
        <p className={s.hint}>
          {team.strict
            ? "Les fenêtres sans impacts vérifiés et les prérequis manquants peuvent bloquer le calcul. "
            : team.manual
              ? "Les impacts manquants sont estimés. Les relais dépendent des jauges. "
              : team.trackEnergy && relays.total
                ? "Relais justifiés par les jauges ou une aptitude spéciale au premier passage · " +
                  relays.earned +
                  "/" +
                  relays.total +
                  ". " +
                  (relays.assumed || nextRelays.assumed
                    ? "Les relais manquants sont supposés réussis. "
                    : "")
                : actors.length > 1
                  ? "Les relais sont supposés réussis. "
                  : ""}
          Le deuxième passage reprend les jauges, les bonus et les temps de
          recharge restants. Deux passages réussis ne garantissent pas une
          boucle infinie.
        </p>
        {result.cooldownLimit && (
          <p className={s.hint}>
            <b>
              {result.cooldownWaitSeconds > 0
                ? "Attente incluse dans le passage 2"
                : "Attente conseillée"}{" "}
              · {seconds(result.cooldownLimit.seconds)}
            </b>
            {" · "}
            {labels[result.cooldownLimit.actorId]} ·{" "}
            {result.cooldownLimit.actionId
              ? actionName(result.cooldownLimit.actionId, actions)
              : "Retour sur le terrain"}
            {result.cooldownWaitSeconds > 0 && result.secondDps.durationSeconds
              ? " · Durée totale du passage 2 avec attente " +
                seconds(result.secondDps.durationSeconds)
              : ""}
          </p>
        )}
        {errors.length > 0 && (
          <p className={s.hint}>
            {errors.length} effets ou données restent à vérifier dans les
            limites du calcul.
          </p>
        )}
      </section>
      <HandoffPanel team={team} result={result} />
      <EnergyPanel team={team} result={result} onRecharge={onRecharge} />
      {energy.length > 0 && (
        <details
          className={s.card}
          open={
            energy.some((e) => e.shortage || readings[e.id] !== undefined) ||
            undefined
          }
        >
          <summary>Énergie de Libération avant le passage 2</summary>
          <p className={s.hint}>
            Les gains d’énergie de groupe sont partiellement connus. L’attente
            des recharges ne remplit pas la jauge. Si tu as relevé sa valeur en
            jeu à la fin du premier passage, tu peux remplacer l’estimation
            avant l’attente. Le Concerto reste indépendant.
          </p>
          {energy.map(({ id, name, meter, shortage }) => {
            const measured = readings[id] !== undefined;
            return (
              <div key={id} className={s.inset}>
                <div className={s.rowBetween}>
                  <b>
                    {name} · {number(readings[id] ?? meter.current, 2)} /{" "}
                    {meter.max}
                  </b>
                  <label className={s.check}>
                    <input
                      type="checkbox"
                      checked={measured}
                      onChange={(e) => {
                        const next = { ...readings };
                        if (e.target.checked) next[id] = meter.current;
                        else delete next[id];
                        onMeasure(next);
                      }}
                    />
                    Utiliser ma mesure pour {name}
                  </label>
                </div>
                {measured && (
                  <NumberField
                    label={"Énergie observée · " + name}
                    min={0}
                    max={meter.max}
                    value={readings[id]!}
                    onChange={(value) =>
                      onMeasure({ ...readings, [id]: value })
                    }
                  />
                )}
                {shortage && (
                  <p className={s.warning}>
                    Il manque {number(shortage.needed - shortage.current, 2)}{" "}
                    points à {name} pour lancer{" "}
                    {actionName(shortage.actionId, actions)} (
                    {number(shortage.current, 2)} sur{" "}
                    {number(shortage.needed, 2)} requis au moment de l’action).
                  </p>
                )}
              </div>
            );
          })}
          <p className={s.hint}>
            Vérifie la mesure si tu changes un build ou ses actions. Modifier
            l’ordre, les modalités du passage ou les jauges de départ la retire.
            Le comparatif des ordres utilise les valeurs simulées.
          </p>
        </details>
      )}
      <div className={s.rowBetween}>
        <div className={s.row}>
          {[false, true].map((v, i) => (
            <button
              className={s.chip}
              key={i}
              aria-pressed={second === v}
              onClick={() => setSecond(v)}
            >
              Passage {i + 1}
            </button>
          ))}
        </div>
        <span className={s.hint}>
          {counts} impacts estimés · {cycle.damageEvents.length} événements de
          dégâts
        </span>
      </div>
      {!dps.available && (
        <p className={s.warning} role="status">
          Le total ci-dessous ne comprend que les dégâts résolus. Ce passage ne
          permet pas de publier un DPS fiable.
        </p>
      )}
      <Notices notes={cycle.diagnostics} />
      {!second && !result.secondDps.available && (
        <div className={s.row}>
          <span className={s.warning}>
            Passage 2 ·{" "}
            {feedback[result.cycle2.diagnostics[0]?.code] ?? "Calcul partiel"}
          </span>
          <button className={s.textButton} onClick={() => setSecond(true)}>
            Voir le détail
          </button>
        </div>
      )}
      <div className={s.grid}>
        <section className={s.card}>
          <h2>{number(dps.totalExpectedDamage)} dégâts</h2>
          <Bars rows={rows} total={dps.totalExpectedDamage} />
          <div className={s.scroll}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Personnage</th>
                  <th>DPS sur le cycle</th>
                  <th>Impacts</th>
                </tr>
              </thead>
              <tbody>
                {actors.map((a) => (
                  <tr key={a.actorId}>
                    <td>{a.resonator.name}</td>
                    <td>
                      {dps.byActor[a.actorId]?.dps !== undefined
                        ? number(dps.byActor[a.actorId]!.dps!)
                        : "—"}
                    </td>
                    <td>
                      {
                        cycle.damageEvents.filter(
                          (e) => e.damageOwnerId === a.actorId,
                        ).length
                      }
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className={s.card}>
          <h2>Soutien et relais</h2>
          <div className={s.metrics}>
            <Metric name="Soins bruts émis">{number(heal)}</Metric>
            <Metric name="Boucliers émis">{number(shields)}</Metric>
          </div>
          <div className={s.row}>
            {cycle.eventLog
              .filter((e) => ["intro", "outro", "switch-in"].includes(e.kind))
              .map((e, i) => (
                <span className={s.badge} key={i}>
                  {seconds(e.timestamp - start)} · {labels[e.actorId]} ·{" "}
                  {e.kind === "switch-in"
                    ? "Entrée"
                    : e.kind === "intro"
                      ? "Intro"
                      : "Outro"}
                </span>
              ))}
          </div>
          <p className={s.hint}>
            Montants cumulés par activation. Les soins excédentaires, les
            remplacements de bouclier et les dégâts reçus ne sont pas déduits.
          </p>
        </section>
      </div>
      <details className={s.card}>
        <summary>Ressources après le passage {second ? 2 : 1}</summary>
        <div className={s.scroll}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Personnage</th>
                <th>Ressource</th>
                <th>Début</th>
                <th>Fin</th>
                <th>Capacité</th>
              </tr>
            </thead>
            <tbody>
              {actors.flatMap((a) =>
                Object.entries(
                  cycle.finalState.actorsById[a.actorId]?.resources ?? {},
                ).map(([id, r]) => (
                  <tr key={a.actorId + id}>
                    <td>{a.resonator.name}</td>
                    <td>
                      {a.resonator.combat?.resources.find((x) => x.id === id)
                        ?.name ?? id}
                    </td>
                    <td>
                      {number(
                        (second
                          ? ((r.semantic === "resonance-energy"
                              ? readings[a.actorId]
                              : undefined) ??
                            result.cycle1.finalState.actorsById[a.actorId]
                              ?.resources[id]?.current)
                          : a.initialResources?.[id]) ?? 0,
                        2,
                      )}
                    </td>
                    <td>{number(r.current, 2)}</td>
                    <td>{r.max}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </div>
      </details>
      <ResourceLedger
        actors={actors}
        labels={labels}
        cycle={cycle}
        actions={actions}
        start={start}
        pass={second ? 2 : 1}
      />
      {team.actors.length > 1 && (
        <BuffPanel
          team={team}
          result={result}
          second={second}
          labels={labels}
        />
      )}
      <Impacts
        events={cycle.damageEvents}
        actions={actions}
        actors={labels}
        start={start}
        filename={"wuwa-equipe-passage-" + (second ? 2 : 1)}
      />
      <details className={s.card}>
        <summary>
          Actions et changements de bonus · {statuses.length} changements
        </summary>
        <div className={s.scroll}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Temps</th>
                <th>Source</th>
                <th>Événement</th>
              </tr>
            </thead>
            <tbody>
              {[
                ...cycle.eventLog
                  .filter((e) => e.kind === "action-start")
                  .map((e) => ({
                    time: e.timestamp,
                    name: labels[e.actorId],
                    label: actionName(e.actionId ?? "", actions),
                  })),
                ...statuses.map((e) => ({
                  time: e.timestamp,
                  name: labels[e.ownerId ?? ""] ?? "Cible",
                  label: e.kind + " · " + e.detail,
                })),
              ]
                .sort((a, b) => a.time - b.time)
                .map((e, i) => (
                  <tr key={i}>
                    <td>{seconds(e.time - start)}</td>
                    <td>{e.name}</td>
                    <td>{e.label}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </details>
      {errors.length > 0 && (
        <details className={s.card}>
          <summary>Limites du calcul · {errors.length}</summary>
          <p className={s.hint}>
            Effets documentés dont le calcul complet demande encore une
            condition, une base ou une formule.
          </p>
          {errors.map((n) => (
            <p key={n}>{n}</p>
          ))}
        </details>
      )}
    </>
  );
}
export function OrderTable({
  builds,
  draft,
  choose,
}: {
  builds: UserBuild[];
  draft: TeamRotationDraft;
  choose: (items: UserBuild[]) => void;
}) {
  const { target, rotations, history } = useLabSettings();
  const runs = useMemo(
    () =>
      permutations(builds)
        .map((order) => {
          const name = order.map(nameOf).join(" → ");
          try {
            const t = assessTeam(
              prepareTeam(
                order,
                { ...draft, observedEnergyByActorId: undefined },
                rotations,
                history,
                target,
              ),
              target,
            );
            return {
              order,
              name,
              dps: t?.dps.teamDps,
              two: t?.twoCycleDps,
              loop: t ? label(t) : "Indisponible",
            };
          } catch {
            return { order, name, loop: "Calcul impossible" };
          }
        })
        .sort((a, b) => (b.dps ?? -1) - (a.dps ?? -1)),
    [builds, draft, target, rotations, history],
  );
  return (
    <>
      <p className={s.hint}>
        Tri par DPS du premier passage. Chaque essai reprend la même cible, les
        mêmes builds et les mêmes jauges initiales. Le gain d’un changement
        d’ordre dépend des bonus transmis.
        {Object.keys(draft.observedEnergyByActorId ?? {}).length > 0 &&
          " Les mesures d’énergie de fin de passage sont exclues de ce comparatif."}
      </p>
      <div className={s.scroll}>
        <table className={s.table}>
          <thead>
            <tr>
              <th>Ordre de passage</th>
              <th>DPS 1</th>
              <th>DPS sur 2</th>
              <th>Projection</th>
              <th>Choix</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((row) => {
              const current = row.order.every((b, i) => builds[i] === b);
              return (
                <tr key={row.name} data-active={current}>
                  <td>{row.name}</td>
                  <td>{row.dps === undefined ? "—" : number(row.dps)}</td>
                  <td>{row.two === undefined ? "—" : number(row.two)}</td>
                  <td>{row.loop}</td>
                  <td>
                    <button
                      className={s.chip}
                      disabled={current}
                      onClick={() => choose(row.order)}
                    >
                      {current ? "Actuel" : "Appliquer"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <button
        className={s.textButton}
        onClick={() =>
          asCsv("wuwa-ordres", [
            ["Ordre", "DPS 1", "DPS sur 2", "État"],
            ...runs.map((r) => [r.name, r.dps ?? "", r.two ?? "", r.loop]),
          ])
        }
      >
        Exporter le comparatif CSV
      </button>
    </>
  );
}
