import { createLocalStore } from "./browser-store";
import {
  actorIdForBuild,
  parseTeamRotationDraft,
  type TeamRotationDraft,
} from "@/domain/team-rotation-builder";

export const TEAM_ROTATION_STORAGE_KEY = "wuwa-team-rotation:v1";

export function sanitizeTeamRotationDraft(
  draft: TeamRotationDraft,
  availableBuildIds: readonly string[],
): TeamRotationDraft {
  const available = new Set(availableBuildIds);
  const seen = new Set<string>();
  const selectedBuildIds: string[] = [];
  const actorIds: string[] = [];

  draft.selectedBuildIds.forEach((buildId, index) => {
    if (
      selectedBuildIds.length >= 3 ||
      seen.has(buildId) ||
      !available.has(buildId)
    ) {
      return;
    }
    seen.add(buildId);
    selectedBuildIds.push(buildId);
    actorIds.push(draft.actorIds[index] ?? actorIdForBuild(buildId));
  });

  const validActorIds = new Set(actorIds);
  const changed =
    selectedBuildIds.length !== draft.selectedBuildIds.length ||
    selectedBuildIds.some(
      (buildId, index) => buildId !== draft.selectedBuildIds[index],
    ) ||
    actorIds.some((actorId, index) => actorId !== draft.actorIds[index]);
  const startingActorId = validActorIds.has(draft.startingActorId)
    ? draft.startingActorId
    : (actorIds[0] ?? "");
  const initialResourcesByActorId = Object.fromEntries(
    Object.entries(draft.initialResourcesByActorId ?? {}).filter(([actorId]) =>
      validActorIds.has(actorId),
    ),
  );

  return {
    ...draft,
    ...(draft.trialByBuildId
      ? {
          trialByBuildId: Object.fromEntries(
            Object.entries(draft.trialByBuildId).filter(([id]) =>
              selectedBuildIds.includes(id),
            ),
          ),
        }
      : {}),
    ...(draft.scenariosByActorId
      ? {
          scenariosByActorId: Object.fromEntries(
            Object.entries(draft.scenariosByActorId).filter(([id]) =>
              validActorIds.has(id),
            ),
          ),
        }
      : {}),
    ...(draft.erByActorId
      ? {
          erByActorId: Object.fromEntries(
            Object.entries(draft.erByActorId).filter(([id]) =>
              validActorIds.has(id),
            ),
          ),
        }
      : {}),
    ...(draft.sequencesByActorId
      ? {
          sequencesByActorId: Object.fromEntries(
            Object.entries(draft.sequencesByActorId).filter(([id]) =>
              validActorIds.has(id),
            ),
          ),
        }
      : {}),
    ...(changed ? { observedEnergyByActorId: undefined } : {}),
    selectedBuildIds,
    actorIds,
    startingActorId,
    steps: changed ? [] : draft.steps,
    initialResourcesByActorId,
  };
}

export const emptyTeam: TeamRotationDraft = {
  version: 1,
  trackEnergy: true,
  selectedBuildIds: [],
  actorIds: [],
  startingActorId: "",
  steps: [],
};
export const teamStore = createLocalStore(
  TEAM_ROTATION_STORAGE_KEY,
  emptyTeam,
  parseTeamRotationDraft,
  "wuwa-team-rotation:changed",
);
