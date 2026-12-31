import type { TeamExample } from "@/data/team-examples";
import type { UserBuild } from "./models";
import { rotationScenariosFor } from "./personal-rotation-selection";
import {
  actorIdForBuild,
  type TeamRotationDraft,
} from "./team-rotation-builder";

/** Each actor keeps their own variant when reordering. No writes to the
 * personal rotation, even with multiple compositions using one build. */
export function prepareExample(plan: TeamExample, pool: readonly UserBuild[]) {
  const builds = plan.members.flatMap(
    (id) => pool.find((b) => b.resonatorId === id) ?? [],
  );
  if (builds.length !== 3) return;
  const actorIds = builds.map((b) => actorIdForBuild(b.id));
  const scenariosByActorId = Object.fromEntries(
    builds.map((b, i) => {
      const suggested = plan.variants[b.resonatorId];
      const available = rotationScenariosFor(b.resonatorId, b.sequence);
      const id =
        available.find((s) => s.id === suggested)?.id ?? available[0]?.id;
      if (!id) throw Error("Aucune variante pour " + b.resonatorId);
      return [actorIds[i], id];
    }),
  );
  const draft: TeamRotationDraft = {
    version: 1,
    mode: "automatic",
    selectedBuildIds: builds.map((b) => b.id),
    actorIds,
    startingActorId: actorIds[0],
    steps: [],
    trackEnergy: true,
    waitForCooldowns: true,
    clock: "combat",
    scenariosByActorId,
  };
  return { builds, draft };
}
