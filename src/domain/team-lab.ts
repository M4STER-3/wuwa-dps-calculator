import { rotationCaveats } from "@/data/rotation-caveats";
import { isExperimental } from "@/data/lab-projection";
import { resonators, weapons, sonatas, mainEchoes } from "@/data/lab-catalog";
import type { UserBuild } from "./models";
import { DEFAULT_LAB_TARGET, type LabTarget } from "./personal-dps-lab";
import { planConcerto, type ConcertoPreparation } from "./concerto-preparation";
import {
  rotationScenariosFor,
  type RotationOptions,
} from "./personal-rotation-selection";
import {
  buildSequentialTeamCycle,
  buildTeamActorInputs,
  type TeamRotationDraft,
} from "./team-rotation-builder";
import { adaptPersonalRotationToTeamBlock } from "./team-personal-rotation-adapter";
import { validateTeamCycle } from "./team-dps-cycle";
import { resolveRechargeTrial } from "./recharge-optimizer";

function assembleTeam(
  builds: readonly UserBuild[],
  draft: TeamRotationDraft,
  rotations: Readonly<Record<string, RotationOptions>>,
  history: Readonly<Record<string, RotationOptions>> = {},
  preparation?: Readonly<Record<string, ConcertoPreparation | undefined>>,
) {
  const manual = draft.mode === "manual";
  const ids = Object.fromEntries(
    draft.selectedBuildIds.map((id, i) => [id, draft.actorIds[i]!]),
  );
  const trackEnergy = Boolean(draft.trackEnergy || draft.strict);
  const trials = builds.flatMap((build) => {
    const trial = draft.trialByBuildId?.[build.id];
    return trial
      ? [{ build, trial, proposal: resolveRechargeTrial(build, trial) }]
      : [];
  });
  const selected = builds.map((sheet) => {
    const build =
      trials.find((entry) => entry.build === sheet)?.proposal?.build ?? sheet;
    const actorId = ids[build.id];
    const sequence = actorId ? draft.sequencesByActorId?.[actorId] : undefined;
    const er =
      trackEnergy && actorId ? draft.erByActorId?.[actorId] : undefined;
    if (er === undefined && sequence === undefined) return build;
    return {
      ...build,
      sequence: sequence ?? build.sequence,
      finalStats:
        er === undefined
          ? build.finalStats
          : { ...build.finalStats, energyRegen: er },
    };
  });
  const selectedRotations: Record<string, RotationOptions> = {};
  for (const b of selected) {
    const pinned = draft.scenariosByActorId?.[ids[b.id]];
    const selectedId = rotationScenariosFor(b.resonatorId, b.sequence).find(
      (sc) => sc.id === pinned,
    )?.id;
    const current = rotations[b.id];
    // Presets use their authored sequence of actions. Reuse manual timings
    // only for that same sequence. Never carry the previous variant across.
    const matching =
      selectedId && selectedId !== current?.scenarioId
        ? history[JSON.stringify([b.id, selectedId])]
        : current;
    const options = selectedId
      ? matching?.customActions?.length || matching?.scenarioId !== selectedId
        ? {
            scenarioId: selectedId,
            ...(["combat", "animation"].includes(current?.calibration ?? "")
              ? { calibration: current?.calibration }
              : {}),
          }
        : matching
      : current;
    if (options || (!manual && draft.clock))
      selectedRotations[b.id] =
        !manual && draft.clock
          ? { ...options, calibration: draft.clock }
          : (options ?? {});
  }
  const prepared = buildTeamActorInputs(
    selected,
    { resonators, weapons, sonatas, mainEchoes },
    draft.initialResourcesByActorId,
    ids,
    {},
    selectedRotations,
    manual || draft.strict,
    trackEnergy,
  );
  const overlap =
    draft.overlapOutros &&
    !manual &&
    !draft.strict &&
    prepared.actors.length > 1;
  const actors = prepared.actors.map((a) => ({
    ...a,
    ...(overlap ? { overlapOutros: true } : {}),
    ...(preparation?.[a.actorId]
      ? { concertoPreparation: preparation[a.actorId] }
      : {}),
  }));
  const blocks = actors.map((actor) =>
    adaptPersonalRotationToTeamBlock(actor, actor.resonanceMode),
  );
  const cycle = buildSequentialTeamCycle(blocks.map((b) => b.rotation));
  const diagnostics = [
    ...prepared.diagnostics,
    ...(!manual
      ? [
          ...blocks.flatMap((b) => b.diagnostics.map((d) => d.message)),
          ...cycle.diagnostics,
        ]
      : []),
  ];
  const steps = manual ? draft.steps : cycle.steps;
  const starting = manual ? draft.startingActorId : cycle.startingActorId;
  return {
    source: { builds, draft, rotations, history },
    trials,
    actors,
    blocks,
    steps,
    starting,
    diagnostics,
    manual,
    strict: draft.strict ?? false,
    trackEnergy,
    erByActorId: draft.erByActorId,
    waitForCooldowns: draft.waitForCooldowns ?? true,
    observedEnergyByActorId: draft.observedEnergyByActorId,
  };
}

export type PreparedTeam = ReturnType<typeof assembleTeam> & {
  unpreparedDps?: number;
};
export function prepareTeam(
  builds: readonly UserBuild[],
  draft: TeamRotationDraft,
  rotations: Readonly<Record<string, RotationOptions>>,
  history: Readonly<Record<string, RotationOptions>> = {},
  target: LabTarget = DEFAULT_LAB_TARGET,
): PreparedTeam {
  const initial = assembleTeam(builds, draft, rotations, history);
  if (
    !draft.prepareHandoffs ||
    !initial.trackEnergy ||
    initial.manual ||
    initial.strict ||
    initial.actors.length < 2 ||
    initial.diagnostics.length
  )
    return initial;
  let trial;
  try {
    trial = assessTeam(initial, target);
  } catch {
    return initial;
  }
  if (!trial?.dps.available) return initial;
  const plan = Object.fromEntries(
    initial.actors.map((a) => [
      a.actorId,
      planConcerto(a, trial, draft.finishChains),
    ]),
  );
  if (!Object.values(plan).some(Boolean)) return initial;
  return {
    ...assembleTeam(builds, draft, rotations, history, plan),
    unpreparedDps: trial.dps.teamDps,
  };
}
export function assessTeam(
  team: PreparedTeam,
  target: LabTarget,
  mutedAllyModifiers?: readonly string[],
) {
  const { actors, steps, starting, diagnostics, manual, strict } = team;
  if (!actors.length || !starting || !steps.length || diagnostics.length)
    return;
  return validateTeamCycle({
    mutedAllyModifiers,
    actors,
    steps,
    activeActorId: starting,
    target,
    handoffPolicy: manual || strict ? "resources" : "scripted",
    timingPolicy: strict ? "strict" : "theoretical",
    scenarioPolicy: manual ? "manual" : "automatic",
    waitForCooldowns: team.waitForCooldowns,
    trackEnergy: team.trackEnergy,
    observedEnergyByActorId: team.observedEnergyByActorId,
  });
}

export function permutations<T>(items: readonly T[]): T[][] {
  if (items.length > 3) return [];
  return items.length < 2
    ? [[...items]]
    : items.flatMap((first, i) =>
        permutations(items.filter((_, k) => i !== k)).map((tail) => [
          first,
          ...tail,
        ]),
      );
}

export function teamLimitations(team: PreparedTeam) {
  const notes = new Set<string>();
  for (const actor of team.actors) {
    const caution = rotationCaveats[actor.resonator.id];
    if (caution) notes.add(actor.resonator.name + " · " + caution);
    if (isExperimental(actor.resonator.id))
      notes.add(
        actor.resonator.name +
          " · Rotation expérimentale. Certains prérequis, effets et séquences peuvent être absents.",
      );

    for (const note of actor.mainEcho?.action?.notes ?? [])
      notes.add(
        actor.resonator.name + " · " + actor.mainEcho?.name + " · " + note,
      );
    for (const note of actor.weapon?.notes ?? [])
      notes.add(actor.resonator.name + " · " + note);
    const effects = [
      ...(actor.resonator.combat?.effects ?? []),
      ...(actor.mainEcho?.effects ?? []),
      ...(actor.weapon?.effects ?? []),
      ...(actor.sonata?.effects ?? []),
    ];
    const defs = [
      ...effects.flatMap((e) =>
        e.structuredEffect ? [e.structuredEffect] : [],
      ),
      ...(actor.effects ?? []),
    ];
    for (const d of defs) {
      if (
        !d.teamContextRequired ||
        d.triggers?.some((t) => t.operations.length) ||
        d.rules.some((r) => r.accounting === "runtime")
      )
        continue;
      if (
        d.rules.length &&
        d.rules.every(
          (r) =>
            (r.requiredSequence ?? 0) > actor.build.sequence ||
            r.selectors?.some(
              (s) =>
                s.kind === "resonance-mode" &&
                actor.resonanceMode &&
                !s.anyOf.includes(actor.resonanceMode),
            ),
        )
      )
        continue;
      notes.add(actor.resonator.name + " · " + d.label);
    }
    if (!actor.baseStatBasis)
      notes.add(
        actor.resonator.name +
          " · Base de calcul des bonus en pourcentage indisponible à ce niveau.",
      );
  }
  return [...notes];
}
