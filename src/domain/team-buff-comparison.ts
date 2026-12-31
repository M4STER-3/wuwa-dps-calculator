import type { LabTarget } from "./personal-dps-lab";
import type { TeamSimulationResult } from "./team-engine";
import type { TeamCycleValidation } from "./team-dps-cycle";
import { assessTeam, type PreparedTeam } from "./team-lab";

function sameImpacts(a: TeamSimulationResult, b: TeamSimulationResult) {
  return (
    a.currentTimeSeconds === b.currentTimeSeconds &&
    a.damageEvents.length === b.damageEvents.length &&
    a.damageEvents.every((x, i) => {
      const y = b.damageEvents[i]!;
      return (
        x.actionId === y.actionId &&
        x.timestamp === y.timestamp &&
        x.damageOwnerId === y.damageOwnerId &&
        x.triggeringActorId === y.triggeringActorId &&
        x.scalingOwnerId === y.scalingOwnerId &&
        x.targetId === y.targetId
      );
    })
  );
}
function delta(withBuffs: number, without: number, duration: number) {
  return {
    withBuffs,
    without,
    damage: withBuffs - without,
    dps: (withBuffs - without) / duration,
    percent: without > 0 ? (withBuffs / without - 1) * 100 : undefined,
  };
}
/** A paired replay is meaningful only on the same timeline and exactly
 * the same landed hits. Damage multipliers interact, so individual deltas
 * must never be added to reconstruct the total. */
export function compareTeamBuffs(
  team: PreparedTeam,
  report: TeamCycleValidation,
  target: LabTarget,
  provider?: string,
  second = false,
) {
  const ids = team.actors.map((x) => x.actorId);
  if (
    ids.length < 2 ||
    (provider !== undefined && !ids.includes(provider)) ||
    !report.dps.available ||
    (second && !report.secondDps.available)
  )
    return;
  const muted = assessTeam(team, target, provider ? [provider] : ids);
  if (
    !muted?.dps.available ||
    !sameImpacts(report.cycle1, muted.cycle1) ||
    (second &&
      (!muted.secondDps.available || !sameImpacts(report.cycle2, muted.cycle2)))
  )
    return;
  const full = second ? report.secondDps : report.dps;
  const base = second ? muted.secondDps : muted.dps;
  const duration = full.durationSeconds;
  if (
    !duration ||
    duration !== base.durationSeconds ||
    ids.some((id) => !base.byActor[id] || !full.byActor[id])
  )
    return;
  return {
    duration,
    total: delta(full.totalExpectedDamage, base.totalExpectedDamage, duration),
    members: ids.map((id) => ({
      id,
      ...delta(
        full.byActor[id].expectedDamage,
        base.byActor[id].expectedDamage,
        duration,
      ),
    })),
  };
}
