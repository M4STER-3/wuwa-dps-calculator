import type { CombatAction } from "./models";
import { selectPersonalRotationScenario } from "./personal-rotation-selection";
import { compilePersonalScenarioEvents } from "./personal-scenario-events";
import { withPreciseMainEchoCast } from "./precise-main-echo-scenarios";
import type { CombatEvent } from "./state-engine";
import type { TeamActorInput } from "./team-engine";
import type {
  SequentialTeamActorRotation,
  SequentialTeamLocalStep,
} from "./team-rotation-builder";
import { scenarioRotationTarget } from "./rotation-contract";
import { buildTheoreticalRotationTimeline } from "./theoretical-rotation";
import { extendForConcerto } from "./concerto-preparation";

export interface TeamPersonalRotationDiagnostic {
  code: string;
  message: string;
}

export interface AdaptedTeamPersonalRotation {
  preparation?: NonNullable<ReturnType<typeof extendForConcerto>>["detail"];
  actorId: string;
  resonatorId: string;
  scenarioId?: string;
  scenarioName?: string;
  resonanceMode?: string;
  rotation: SequentialTeamActorRotation;
  /** Actor-local timestamps; the Team cycle compiler shifts them globally. */
  scenarioEvents: readonly CombatEvent[];
  /** Only the explicitly selected theoretical handoff mode can execute these. */
  transitions?: readonly {
    index: number;
    actionId: string;
    duration: number;
    hitOffsets?: readonly number[];
    hitOrder?: readonly number[];
    followUpOffsets?: Readonly<Record<string, number>>;
  }[];
  clock?: "animation" | "combat";
  sourcedDurations?: number;
  frozenSeconds?: number;
  sourceDurationSeconds?: number;
  teamBlockDurationSeconds?: number;
  overlapSeconds?: number;
  diagnostics: readonly TeamPersonalRotationDiagnostic[];
}

function runtimeActions(actor: TeamActorInput): readonly CombatAction[] {
  const values = [
    ...(actor.resonator.combat?.actions ?? []),
    ...(actor.mainEcho?.action ? [actor.mainEcho.action] : []),
    ...(actor.actions ?? []),
  ];
  return [...new Map(values.map((action) => [action.id, action])).values()];
}

function teamOwnsTransition(
  action: CombatAction | undefined,
  profileId: string | undefined,
): boolean {
  return (
    action?.talent === "introSkill" ||
    action?.talent === "outroSkill" ||
    profileId === "intro" ||
    profileId === "outro"
  );
}

/**
 * Converts the same theoretical Personal DPS rotation into one contiguous Team
 * on-field block. Intro/Outro actions are not authored as Team actions because
 * the switch lifecycle owns them; their theoretical occupancy is preserved as
 * waits so the shared rotation duration is not silently shortened.
 */
export function adaptPersonalRotationToTeamBlock(
  actor: TeamActorInput,
  resonanceMode?: string,
): AdaptedTeamPersonalRotation {
  const diagnostics: TeamPersonalRotationDiagnostic[] = [];
  const baseScenario = selectPersonalRotationScenario(
    actor.resonator.id,
    resonanceMode,
    actor.rotationOptions,
    actor.build.sequence,
    runtimeActions(actor),
  );
  if (!baseScenario) {
    diagnostics.push({
      code: "missing-personal-rotation-scenario",
      message: `No Personal DPS rotation scenario is registered for ${actor.resonator.id}.`,
    });
    return {
      actorId: actor.actorId,
      resonatorId: actor.resonator.id,
      resonanceMode,
      rotation: { actorId: actor.actorId, steps: [] },
      scenarioEvents: [],
      diagnostics,
    };
  }

  const availableActions = runtimeActions(actor);
  const scenario = withPreciseMainEchoCast(
    baseScenario,
    actor.resonator.id,
    actor.mainEcho,
    availableActions,
  );
  const timelineActions = [
    ...availableActions,
    ...(scenario.extraActions ?? []),
  ];
  const runtimeById = new Map(
    availableActions.map((action) => [action.id, action]),
  );
  const timelineById = new Map(
    timelineActions.map((action) => [action.id, action]),
  );

  let timeline: ReturnType<typeof buildTheoreticalRotationTimeline>;
  let scenarioEvents: readonly CombatEvent[];
  let extension: ReturnType<typeof extendForConcerto>;
  try {
    timeline = buildTheoreticalRotationTimeline(
      scenario.rotation,
      timelineActions,
      scenarioRotationTarget(scenario, actor.resonator, actor.build.sequence),
    );
    extension = extendForConcerto(
      timeline,
      actor.concertoPreparation,
      availableActions,
    );
    if (extension) timeline = extension.timeline;
    scenarioEvents = compilePersonalScenarioEvents({
      effectIds: actor.resonator.combat?.effects.map(
        (e) => e.structuredEffect?.id ?? e.id,
      ),
      scenario,
      timeline: extension?.anchors ?? timeline,
      sequence: actor.build.sequence,
      actorId: actor.actorId,
      targetId: "target",
      external: true,
    });
  } catch (error) {
    diagnostics.push({
      code: "personal-rotation-timeline-error",
      message: error instanceof Error ? error.message : String(error),
    });
    return {
      actorId: actor.actorId,
      resonatorId: actor.resonator.id,
      scenarioId: scenario.id,
      scenarioName: scenario.name,
      resonanceMode: scenario.resonanceMode ?? resonanceMode,
      rotation: { actorId: actor.actorId, steps: [] },
      scenarioEvents: [],
      diagnostics,
    };
  }

  const steps: SequentialTeamLocalStep[] = [];
  const transitions: {
    index: number;
    actionId: string;
    duration: number;
    hitOffsets?: readonly number[];
    hitOrder?: readonly number[];
    followUpOffsets?: Readonly<Record<string, number>>;
  }[] = [];
  let overlapSeconds = 0;
  for (const entry of timeline.entries) {
    const timelineAction = entry.actionId
      ? timelineById.get(entry.actionId)
      : undefined;

    if (teamOwnsTransition(timelineAction, entry.profileId)) {
      // Only a final, estimated exit can be superimposed. Keep the original
      // contact offsets for the event queue, even when they are estimates.
      // Explicit video timings and calibrated totals must not be shortened.
      const overlap =
        actor.overlapOutros &&
        timeline.clock &&
        !scenario.custom &&
        entry === timeline.entries.at(-1) &&
        entry.profileId === "outro" &&
        entry.confidence !== "measured";
      if (overlap) overlapSeconds = entry.effectiveDurationSeconds;
      const duration = overlap ? 0 : entry.effectiveDurationSeconds;
      if (timelineAction && runtimeById.has(timelineAction.id))
        transitions.push({
          index: steps.length,
          actionId: timelineAction.id,
          duration,
          ...((overlap ||
            entry.hitsMeasured ||
            entry.hitsDocumented ||
            entry.hitsEstimatedFromRange) &&
          entry.hitTimingsSeconds
            ? {
                hitOffsets: entry.hitTimingsSeconds,
                ...(entry.hitOrder ? { hitOrder: entry.hitOrder } : {}),
                ...(entry.followUpOffsets
                  ? { followUpOffsets: entry.followUpOffsets }
                  : {}),
              }
            : {}),
        });
      steps.push({ kind: "wait", seconds: duration });
      continue;
    }

    if (!entry.actionId) {
      steps.push({ kind: "wait", seconds: entry.effectiveDurationSeconds });
      continue;
    }

    if (!runtimeById.has(entry.actionId)) {
      diagnostics.push({
        code: "personal-rotation-action-not-bound",
        message: `${scenario.id} requires ${entry.actionId}, but that action is not bound to Team runtime for ${actor.actorId}.`,
      });
      continue;
    }

    steps.push({
      kind: "action",
      actionId: entry.actionId,
      durationOverrideSeconds: entry.effectiveDurationSeconds,
      ...((entry.hitsMeasured ||
        entry.hitsDocumented ||
        entry.hitsEstimatedFromRange) &&
      entry.hitTimingsSeconds
        ? {
            hitOffsets: entry.hitTimingsSeconds,
            ...(entry.hitOrder ? { hitOrder: entry.hitOrder } : {}),
            ...(entry.followUpOffsets
              ? { followUpOffsets: entry.followUpOffsets }
              : {}),
          }
        : {}),
    });
  }

  if (diagnostics.length) {
    return {
      actorId: actor.actorId,
      resonatorId: actor.resonator.id,
      scenarioId: scenario.id,
      scenarioName: scenario.name,
      resonanceMode: scenario.resonanceMode ?? resonanceMode,
      rotation: { actorId: actor.actorId, steps: [] },
      scenarioEvents: [],
      sourceDurationSeconds: timeline.finalDurationSeconds,
      diagnostics,
    };
  }

  const teamBlockDurationSeconds = steps.reduce(
    (total, step) =>
      total +
      (step.kind === "wait"
        ? step.seconds
        : (step.durationOverrideSeconds ?? 0)),
    0,
  );

  return {
    actorId: actor.actorId,
    resonatorId: actor.resonator.id,
    scenarioId: scenario.id,
    scenarioName: scenario.name,
    resonanceMode: scenario.resonanceMode ?? resonanceMode,
    rotation: { actorId: actor.actorId, steps },
    scenarioEvents,
    ...(extension ? { preparation: extension.detail } : {}),
    ...(timeline.clock
      ? {
          clock: timeline.clock,
          sourcedDurations: timeline.entries.filter((e) => e.window).length,
          frozenSeconds: timeline.frozenSeconds,
        }
      : {}),
    sourceDurationSeconds: timeline.finalDurationSeconds,
    teamBlockDurationSeconds,
    ...(overlapSeconds ? { overlapSeconds } : {}),
    transitions,
    diagnostics,
  };
}
