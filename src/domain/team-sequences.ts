import { assessTeam, prepareTeam } from "./team-lab";
import type { UserBuild, Sequence } from "./models";
import type { LabTarget } from "./personal-dps-lab";
import type { RotationOptions } from "./personal-rotation-selection";
import type { TeamRotationDraft } from "./team-rotation-builder";

/** Compare the same variant on the same first pass. Effects on another
 * actor are visible as a change in allies' DPS and never added to self. */
export function compareTeamSequences(
  builds: readonly UserBuild[],
  draft: TeamRotationDraft,
  rotations: Readonly<Record<string, RotationOptions>>,
  target: LabTarget,
  actorId: string,
  history: Readonly<Record<string, RotationOptions>> = {},
) {
  const index = draft.actorIds.indexOf(actorId);
  if (index < 0 || !builds[index]) return [];
  const scenario = prepareTeam(builds, draft, rotations, history, target)
    .blocks[index]?.scenarioId;
  return ([0, 1, 2, 3, 4, 5, 6] as const).map((sequence: Sequence) => {
    try {
      const input = prepareTeam(
        builds,
        {
          ...draft,
          observedEnergyByActorId: undefined,
          sequencesByActorId: {
            ...draft.sequencesByActorId,
            [actorId]: sequence,
          },
        },
        rotations,
        history,
        target,
      );
      if (!input.manual && input.blocks[index]?.scenarioId !== scenario)
        return { sequence, error: "Variante indisponible" };
      const report = assessTeam(input, target);
      const group = report?.dps.teamDps;
      if (!report || group === undefined)
        return { sequence, error: "Passage incomplet" };
      const self = report.dps.byActor[actorId]?.dps ?? 0;
      const healing = report.cycle1.healingEvents.reduce(
        (sum, e) => sum + e.result.amount,
        0,
      );
      const shield = report.cycle1.shieldEvents.reduce(
        (sum, e) => sum + e.result.amount,
        0,
      );
      return {
        sequence,
        group,
        self,
        allies: Math.max(0, group - self),
        healing,
        shield,
        duration: report.dps.durationSeconds,
      };
    } catch {
      return { sequence, error: "Données insuffisantes" };
    }
  });
}
