"use client";
import { relayCounts } from "@/domain/concerto-preparation";
import { describeWindow } from "@/domain/community-timing";
import { energyBalance } from "@/domain/energy-model";
import type { PreparedTeam } from "@/domain/team-lab";
import type { TeamCycleValidation } from "@/domain/team-dps-cycle";
import { number, seconds } from "@/features/lab/controls";
import { asCsv } from "@/features/lab/report";
import s from "@/features/lab/lab.module.css";

export function HandoffPanel({
  team,
  result,
}: {
  team: PreparedTeam;
  result: TeamCycleValidation;
}) {
  if (team.manual || team.strict || !team.trackEnergy || team.actors.length < 2)
    return null;
  const first = relayCounts(result.cycle1),
    second = relayCounts(result.cycle2);
  if (!team.source.draft.prepareHandoffs)
    return first.assumed ? (
      <p className={s.hint}>
        Coche <strong>Préparer les relais</strong> pour essayer des actions
        supplémentaires avant les changements qui manquent de Concerto. Leur
        durée, leurs dégâts et leurs gains seront inclus.
      </p>
    ) : null;
  const details = team.blocks.flatMap((b, i) => {
    const p = b.preparation;
    const a = team.actors[i]!;
    const hand = energyBalance(result.cycle1, a.actorId).handoffs[0];
    if (!p && !hand?.assumed) return [];
    return [{ name: a.resonator.name, hand, p }];
  });
  const duration = details.reduce((n, d) => n + (d.p?.duration ?? 0), 0);
  const before = team.unpreparedDps,
    after = result.dps.teamDps;
  return (
    <section className={s.card}>
      <div className={s.rowBetween}>
        <h3>Préparation des relais</h3>
        <span
          className={first.assumed || second.assumed ? s.warning : s.success}
        >
          Relais justifiés · {first.earned}/{first.total} puis {second.earned}/
          {second.total}
        </span>
      </div>
      {duration > 0 && (
        <p className={s.hint}>
          {team.source.draft.finishChains
            ? "Les séries ajoutées continuent après 100 de Concerto pour donner plus d’énergie à l’équipe."
            : "Si une Libération manque encore, essaie « Finir les séries ajoutées » pour rendre plus d’énergie aux alliés."}
        </p>
      )}
      {duration > 0 && (
        <p>
          <b>+{seconds(duration)}</b> par passage
          {before && after ? (
            <>
              {" "}
              · {number(before)} → {number(after)} DPS au premier passage (
              {after > before ? "+" : ""}
              {number((after / before - 1) * 100, 1)} %)
            </>
          ) : null}
        </p>
      )}
      {details.length > 0 ? (
        <div className={s.scroll}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Membre</th>
                <th>Actions ajoutées</th>
                <th>Temps</th>
                <th>Concerto au départ du terrain</th>
              </tr>
            </thead>
            <tbody>
              {details.map(({ name, hand, p }, i) => (
                <tr key={i}>
                  <td>{name}</td>
                  <td>
                    {p ? (
                      <>
                        <b>Après {p.after}</b>
                        <br />
                        {p.entries.map((e) => e.label).join(" → ")}
                      </>
                    ) : (
                      "Aucun enchaînement compatible"
                    )}
                  </td>
                  <td>{p ? "+" + seconds(p.duration) : "—"}</td>
                  <td>
                    {p && <>{number(p.before, 2)} → </>}
                    {hand?.before === undefined
                      ? "—"
                      : number(hand.before, 2)}{" "}
                    / 100 {hand?.assumed ? "· supposé" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className={s.hint}>
          La première rotation ne demande aucune action supplémentaire.
        </p>
      )}
      <p className={s.hint}>
        L’essai conserve la rotation personnelle. Les gestes ajoutés prennent
        leur propre temps. Les interruptions, les enchaînements libres et les
        ressources propres à chaque forme restent à vérifier en jeu.
      </p>
      {duration > 0 && (
        <button
          className={s.button}
          onClick={() =>
            asCsv("wuwa-relais", [
              [
                "Personnage",
                "Après",
                "Action ajoutée",
                "Départ local (s)",
                "Durée (s)",
                "Source",
                "Concerto sans ajout",
                "Concerto au relais",
                "Relais supposé",
              ],
              ...details.flatMap(
                ({ name, hand, p }) =>
                  p?.entries.map((e) => [
                    name,
                    p.after,
                    e.label,
                    e.startTimeSeconds,
                    e.effectiveDurationSeconds,
                    e.window
                      ? describeWindow(e.window).source
                      : "Estimation",
                    p.before,
                    hand?.before ?? "",
                    hand?.assumed ? "Oui" : "Non",
                  ]) ?? [],
              ),
            ])
          }
        >
          Exporter les ajouts · CSV
        </button>
      )}
    </section>
  );
}
