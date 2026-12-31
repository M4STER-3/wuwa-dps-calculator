import type { CombatEvent } from "./state-engine";
import {
  simulateTeam,
  type TeamSimulationInput,
  type TeamRotationStep,
  type TeamSimulationResult,
} from "./team-engine";
import { adaptPersonalRotationToTeamBlock } from "./team-personal-rotation-adapter";
import { buildSequentialTeamCycle } from "./team-rotation-builder";

export type CycleRepeatability =
  "repeatable" | "not-repeatable" | "partial-unknown";

export interface TeamDpsSummary {
  available: boolean;
  reason?: string;
  durationSeconds?: number;
  totalExpectedDamage: number;
  /** DPS of the damage that actually resolved. May be provisional when `available` is false. */
  resolvedDps?: number;
  /** Authoritative Team DPS. Only present when the simulation is complete and non-blocking. */
  teamDps?: number;
  byActor: Readonly<
    Record<
      string,
      {
        expectedDamage: number;
        dps?: number;
        contributionPercent: number;
      }
    >
  >;
}

export interface TeamCycleValidation {
  /** Valid resonance-energy measurements actually used in the replay. */
  observedEnergyByActorId: Readonly<Record<string, number>>;
  cycle1: TeamSimulationResult;
  cycle2: TeamSimulationResult;
  dps: TeamDpsSummary;
  secondDps: TeamDpsSummary;
  /** A two-pass comparison is diagnostic, never a proof of infinite sustain. */
  twoCycleDps?: number;
  theoreticalHits: number;
  cooldownWaitSeconds: number;
  cooldownLimit?: { actorId: string; actionId?: string; seconds: number };
  repeatability: CycleRepeatability;
  cycle1Signature: readonly string[];
  cycle2Signature: readonly string[];
  diagnostics: readonly string[];
}

const blocking = new Set([
  "timing-required",
  "hit-timing-required",
  "hit-count-mismatch",
  "action-resource-rejected",
  "action-cooldown",
  "switch-cooldown",
  "inactive-actor-action",
  "invalid-switch-target",
  "requirement-context-required",
  "modifier-context-required",
  "unknown-action",
  "missing-scaling-owner",
  "missing-damage-owner",
]);

interface AutomaticPersonalCycleEvents {
  relativeEvents: readonly CombatEvent[];
  scriptedSteps: readonly TeamRotationStep[];
}

function sameRotationSteps(
  left: TeamSimulationInput["steps"],
  right: TeamSimulationInput["steps"],
): boolean {
  return JSON.stringify(left ?? []) === JSON.stringify(right ?? []);
}

/**
 * Detects the exact automatic Personal -> Team cycle without relying on UI state.
 * Only that exact cycle inherits Personal scenario events; authored/manual Team
 * rotations keep their explicit event contract.
 */
function automaticPersonalCycleEvents(
  input: TeamSimulationInput,
): AutomaticPersonalCycleEvents | undefined {
  if (!input.actors.length || !input.steps?.length) return undefined;

  const adapted = input.actors.map((actor) =>
    adaptPersonalRotationToTeamBlock(actor, actor.resonanceMode),
  );
  if (adapted.some((rotation) => rotation.diagnostics.length > 0)) {
    return undefined;
  }
  const automaticCycle = buildSequentialTeamCycle(
    adapted.map((rotation) => rotation.rotation),
  );
  if (
    automaticCycle.diagnostics.length > 0 ||
    automaticCycle.startingActorId !== input.activeActorId ||
    !sameRotationSteps(automaticCycle.steps, input.steps)
  ) {
    return undefined;
  }

  const relativeEvents: CombatEvent[] = [];
  let blockStartSeconds = 0;
  for (const rotation of adapted) {
    if (rotation.teamBlockDurationSeconds === undefined) return undefined;
    for (const event of rotation.scenarioEvents) {
      // Solo scripts have no switch to perform their state cleanup. In a
      // party the actual switch owns that transition and its recipient.
      // Replaying both would double trigger Outro and bypass strict Concerto.
      if (
        (event.kind === "outro" || event.kind === "intro") &&
        adapted.length > 1
      )
        continue;
      relativeEvents.push({
        ...event,
        timestamp: blockStartSeconds + event.timestamp,
        external: true,
      });
    }
    blockStartSeconds += rotation.teamBlockDurationSeconds;
  }
  const scriptedSteps = [...automaticCycle.steps];
  let stepOffset = 0;
  for (const block of adapted) {
    for (const transition of block.transitions ?? []) {
      scriptedSteps[stepOffset + transition.index] = {
        kind: "action",
        actorId: block.actorId,
        actionId: transition.actionId,
        durationOverrideSeconds: transition.duration,
        ...(transition.hitOffsets ? { hitOffsets: transition.hitOffsets } : {}),
        ...(transition.hitOrder ? { hitOrder: transition.hitOrder } : {}),
        ...(transition.followUpOffsets
          ? { followUpOffsets: transition.followUpOffsets }
          : {}),
      };
    }
    stepOffset += block.rotation.steps.length + 1;
  }
  return { relativeEvents, scriptedSteps };
}

function shiftScenarioEvents(
  events: readonly CombatEvent[],
  offsetSeconds: number,
  cycleId: string,
): readonly CombatEvent[] {
  return events.map((event) => ({
    ...event,
    id: `${event.id}:${cycleId}`,
    timestamp: offsetSeconds + event.timestamp,
    external: true,
  }));
}

export function summarizeTeamDps(result: TeamSimulationResult): TeamDpsSummary {
  const duration = result.resolvedDurationSeconds;
  const blocked = result.diagnostics.some((diagnostic) =>
    blocking.has(diagnostic.code),
  );
  const totalExpectedDamage = result.totalResolvedDamage.expected;
  const resolvedDps =
    duration !== undefined && duration > 0
      ? totalExpectedDamage / duration
      : undefined;
  const available = resolvedDps !== undefined && !blocked && !result.partial;
  const byActor = Object.fromEntries(
    Object.entries(result.damageByActorId).map(([actorId, value]) => [
      actorId,
      {
        expectedDamage: value.expected,
        dps: available ? value.expected / duration! : undefined,
        contributionPercent:
          totalExpectedDamage > 0
            ? (value.expected / totalExpectedDamage) * 100
            : 0,
      },
    ]),
  );

  return {
    available,
    reason:
      duration === undefined || duration <= 0
        ? "unresolved timing"
        : blocked || result.partial
          ? "partial simulation"
          : undefined,
    durationSeconds: duration,
    totalExpectedDamage,
    resolvedDps,
    teamDps: available ? resolvedDps : undefined,
    byActor,
  };
}

export function executionSignature(
  result: TeamSimulationResult,
): readonly string[] {
  return result.eventLog
    .filter((event) =>
      ["action-start", "switch-out", "switch-in", "outro", "intro"].includes(
        event.kind,
      ),
    )
    .map((event) =>
      event.kind === "action-start"
        ? `action:${event.ownerId}:${event.actionId ?? event.payload?.sourceEntityId ?? ""}`
        : `${event.kind}:${event.ownerId}:${String(event.payload?.incomingActorId ?? "")}`,
    );
}

/**
 * Replay a single common delay before the next cycle. An action used late in
 * the first pass does not have to be ready until that same offset in pass 2.
 * We keep in-flight attacks, resources and active effects in the live state.
 */
function cooldownLimit(
  result: TeamSimulationResult,
  start: number,
): TeamCycleValidation["cooldownLimit"] {
  const { cooldowns, currentTimeSeconds } = result.finalState;
  let latest: TeamCycleValidation["cooldownLimit"];
  for (const event of result.eventLog) {
    const actorId = event.ownerId;
    if (!actorId) continue;
    const actionId = event.kind === "action-start" ? event.actionId : undefined;
    const key = actionId
      ? "action:" + actorId + ":" + actionId
      : event.kind === "switch-in"
        ? "switch-return:" + actorId
        : undefined;
    if (!key || !Object.hasOwn(cooldowns, key)) continue;
    const seconds =
      cooldowns[key] - currentTimeSeconds - (event.timestamp - start);
    if (seconds > (latest?.seconds ?? 1e-8))
      latest = { actorId, actionId, seconds };
  }
  return latest;
}

export function validateTeamCycle(
  input: TeamSimulationInput,
): TeamCycleValidation {
  const automaticEvents =
    input.scenarioPolicy === "manual"
      ? undefined
      : automaticPersonalCycleEvents(input);
  const scripted = Boolean(
    automaticEvents && input.handoffPolicy === "scripted",
  );
  const steps = scripted ? automaticEvents!.scriptedSteps : input.steps;
  const handoffPolicy = scripted ? "scripted" : "resources";
  const cycle1Start = input.initialState?.currentTimeSeconds ?? 0;
  const cycle1ScenarioEvents = automaticEvents
    ? shiftScenarioEvents(
        automaticEvents.relativeEvents,
        cycle1Start,
        "cycle-1",
      )
    : [];
  const cycle1 = simulateTeam({
    ...input,
    steps,
    handoffPolicy,
    externalEvents: [...(input.externalEvents ?? []), ...cycle1ScenarioEvents],
  });

  const cycle2Start = cycle1.finalState.currentTimeSeconds;
  const limit = cycle1.partial ? undefined : cooldownLimit(cycle1, cycle1Start);
  const cooldownWaitSeconds =
    input.waitForCooldowns && limit ? limit.seconds : 0;
  const cycle2ScenarioEvents = automaticEvents
    ? shiftScenarioEvents(
        automaticEvents.relativeEvents,
        cycle2Start + cooldownWaitSeconds,
        "cycle-2",
      )
    : [];
  const observedEnergyByActorId: Record<string, number> = {};
  const replayActors = { ...cycle1.finalState.actorsById };
  for (const [id, value] of Object.entries(
    input.observedEnergyByActorId ?? {},
  )) {
    if (
      !Object.hasOwn(replayActors, id) ||
      !Number.isFinite(value) ||
      value < 0
    )
      continue;
    const actor = replayActors[id]!;
    const energy = Object.entries(actor.resources).filter(
      ([, r]) => r.semantic === "resonance-energy",
    );
    if (energy.length !== 1 || value > energy[0]![1].max) continue;
    const [key, resource] = energy[0]!;
    replayActors[id] = {
      ...actor,
      resources: { ...actor.resources, [key]: { ...resource, current: value } },
    };
    observedEnergyByActorId[id] = value;
  }
  const cycle2 = simulateTeam({
    actors: [],
    activeActorId: cycle1.finalState.activeActorId,
    target: input.target,
    steps:
      cooldownWaitSeconds > 0
        ? [{ kind: "wait", seconds: cooldownWaitSeconds }, ...(steps ?? [])]
        : (steps ?? []),
    handoffPolicy,
    initialState: { ...cycle1.finalState, actorsById: replayActors },
    timingPolicy: input.timingPolicy,
    trackEnergy: input.trackEnergy,
    mutedAllyModifiers: input.mutedAllyModifiers,
    externalEvents: cycle2ScenarioEvents,
  });
  const cycle1Signature = executionSignature(cycle1);
  const cycle2Signature = executionSignature(cycle2);
  const cycle2BlockingDiagnostics = cycle2.diagnostics.filter((diagnostic) =>
    blocking.has(diagnostic.code),
  );
  const unknown = [...cycle1.diagnostics, ...cycle2.diagnostics].filter(
    (diagnostic) =>
      diagnostic.code === "team-energy-propagation-required" ||
      diagnostic.code === "timing-required" ||
      diagnostic.code === "hit-timing-required" ||
      diagnostic.code === "hit-count-mismatch",
  );
  const structureChanged =
    JSON.stringify(cycle1Signature) !== JSON.stringify(cycle2Signature);
  const repeatability: CycleRepeatability = unknown.length
    ? "partial-unknown"
    : cycle2BlockingDiagnostics.length || structureChanged
      ? "not-repeatable"
      : cycle1.partial || cycle2.partial
        ? "partial-unknown"
        : "repeatable";

  const dps = summarizeTeamDps(cycle1),
    secondDps = summarizeTeamDps(cycle2);
  return {
    cycle1,
    cycle2,
    observedEnergyByActorId,
    dps,
    secondDps,
    cooldownWaitSeconds,
    cooldownLimit: limit,
    theoreticalHits: cycle1.eventLog.filter(
      (e) => e.kind === "action-hit" && e.payload?.estimatedHit,
    ).length,
    twoCycleDps:
      repeatability === "repeatable" && dps.available && secondDps.available
        ? (dps.totalExpectedDamage + secondDps.totalExpectedDamage) /
          (dps.durationSeconds! + secondDps.durationSeconds!)
        : undefined,
    repeatability,
    cycle1Signature,
    cycle2Signature,
    diagnostics: [
      ...cycle2BlockingDiagnostics.map(
        (diagnostic) => `${diagnostic.code}: ${diagnostic.message}`,
      ),
      ...(structureChanged ? ["cycle-structure-changed"] : []),
    ],
  };
}
