import { assessTeam, prepareTeam, type PreparedTeam } from "./team-lab";
import { rechargeWindow } from "./energy-model";
import type { LabTarget } from "./personal-dps-lab";
import type { TeamCycleValidation } from "./team-dps-cycle";
import { suggestRecharge } from "./recharge-optimizer";
import type { RechargeTrial, TeamRotationDraft } from "./team-rotation-builder";
export {
  estimateEchoCeiling,
  suggestRecharge,
  type PieceChange,
} from "./recharge-optimizer";

export function replayWithEchoes(
  team: PreparedTeam,
  result: TeamCycleValidation,
  target: LabTarget,
  allowReplacement: boolean,
) {
  const { builds, draft, rotations, history } = team.source;
  const reset: TeamRotationDraft = {
    ...draft,
    erByActorId: undefined,
    observedEnergyByActorId: undefined,
    trialByBuildId: undefined,
  };
  const baseline =
    Object.keys(draft.trialByBuildId ?? {}).length ||
    Object.keys(draft.erByActorId ?? {}).length ||
    Object.keys(draft.observedEnergyByActorId ?? {}).length
      ? assessTeam(
          prepareTeam(builds, reset, rotations, history, target),
          target,
        )
      : result;
  if (!baseline?.dps.available) return;
  const suggestions = builds.map((build, i) => {
    const actor = team.actors[i];
    const id = actor.actorId;
    const budget = rechargeWindow(baseline, id);
    const name = actor.resonator.name;
    const base = build.finalStats.energyRegen;
    try {
      const proposal =
        budget?.target !== undefined
          ? suggestRecharge(build, budget.target, allowReplacement)
          : undefined;
      return { id, name, base, budget, proposal };
    } catch {
      return { id, name, base, budget, proposal: undefined };
    }
  });
  const trialByBuildId: Record<string, RechargeTrial> = {};
  for (const [i, s] of suggestions.entries()) {
    if (!s.proposal?.changes.length) continue;
    const { id, updatedAt } = builds[i];
    trialByBuildId[id] = {
      updatedAt,
      target: s.proposal.target,
      allowReplacement,
    };
  }
  const trialDraft = { ...reset, trialByBuildId };
  const replay = assessTeam(
    prepareTeam(builds, trialDraft, rotations, history, target),
    target,
  );
  if (!replay) return;
  return { suggestions, replay, baseline, trialDraft };
}
