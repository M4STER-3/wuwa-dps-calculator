import { teamExamples, type TeamExample } from "@/data/team-examples";
import type { Sequence, UserBuild } from "./models";
import { rotationScenariosFor } from "./personal-rotation-selection";
import {
  actorIdForBuild,
  type TeamRotationDraft,
} from "./team-rotation-builder";

/** Validate references in shared links without loading the audit dataset or
 * accepting arbitrary builds, actions or timings from the URL. */
export function preparedFromLink(params: Pick<URLSearchParams, "get">) {
  const preparation = params.get("preparation");
  if (preparation !== "relais" && preparation !== "series") return;
  const plan = teamExamples.find((t) => t.id === params.get("trio"));
  if (plan) return { plan, finish: preparation === "series" };
}

export function referenceFromLink(params: Pick<URLSearchParams, "get">) {
  const owner = params.get("personnage");
  const raw = params.get("s");
  const scenario = params.get("rotation");
  if (!owner || !scenario || !raw || !/^[0-6]$/.test(raw)) return;
  const plan = teamExamples.find(
    (v) => v.id === params.get("trio") && v.members.includes(owner),
  );
  const sequence = Number(raw) as Sequence;
  if (
    !plan ||
    !rotationScenariosFor(owner, sequence).some((s) => s.id === scenario)
  )
    return;
  return { owner, plan, sequence, scenario };
}

/** Each actor keeps their own variant when reordering. No writes to the
 * personal rotation, even with multiple compositions using one build. */
export function prepareExample(
  plan: TeamExample,
  pool: readonly UserBuild[],
  reference?: ReturnType<typeof referenceFromLink>,
) {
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
  if (reference?.plan === plan) {
    const id = actorIds[plan.members.indexOf(reference.owner)];
    draft.scenariosByActorId = {
      ...scenariosByActorId,
      [id]: reference.scenario,
    };
    draft.sequencesByActorId = { [id]: reference.sequence };
  }
  return { builds, draft };
}
