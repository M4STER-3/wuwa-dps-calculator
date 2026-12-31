import { handoffGains } from "@/data/effects/energy";
import {
  creditCast,
  creditEchoHit,
  crimsonAtCast,
  liberationCost,
  type LiberationAttempt,
  type EnergyTransfer,
} from "./energy-model";
import { compareCombatEvents } from "./event-engine";
import {
  calculateActionOutcomes,
  type HealingResult,
  type ShieldResult,
} from "./action-outcome-engine";
import {
  type ActionResourceAuditEntry,
  resolveActionResourceTransaction,
  resourceCostAtSequence,
} from "./action-resource-transactions";
import {
  calculateActionDamage,
  calculateTuneBreakDamage,
  calculateTuneRuptureDamage,
  type TuneDamageResult,
  type TuneEnemyClass,
  type DamageAmounts,
  type DamageResult,
  type DamageTarget,
} from "./damage-engine";
import {
  calculateNegativeStatusDamage,
  type NegativeStatusDamageResult,
} from "./negative-status-damage";
import type { EffectAuditEntry } from "./effect-engine";
import { resolveStatusTick } from "./status-tick";
import { pulseStillActive } from "./state-engine";
import type {
  ActiveEffectInstance,
  EffectDefinition,
  EffectTargetScope,
  StatusDefinition,
} from "./effect-models";
import type {
  CombatAction,
  CombatResource,
  FinalStats,
  MainEcho,
  Resonator,
  Sonata,
  UserBuild,
  Weapon,
} from "./models";
import { initialRuntimeStates } from "./runtime-initial-states";
import type {
  ActiveStatus,
  CombatEvent,
  StateTransition,
  TargetState,
} from "./state-engine";
import type { CoordinatedResponseDefinition } from "./coordinated-response-engine";
import {
  bindTeamActorRuntime,
  discoverTeamIntroActions,
  resolveTeamActorAction,
  type BoundCoordinatedResponse,
  type BoundTeamActorRuntime,
} from "./team-runtime-binding";
import {
  countActionHits,
  resolveActionHitSchedule,
  sliceActionToHit,
} from "./team-hit-timeline";
import type { CombatContext, RuntimeBaseStatBasis } from "./combat-context";
import {
  resolveUniversalActionPipeline,
  resolveUniversalActionReplacement,
} from "./universal-action-pipeline";
import { advanceTeamRuntime, applyTeamEvent } from "./team-state-engine-bridge";

export const TEAM_SIZE_LIMIT = 3;
export const SWITCH_BACK_COOLDOWN_SECONDS = 1;

export type TeamDiagnosticCode =
  | "unknown-team-actor"
  | "duplicate-actor-id"
  | "invalid-team-size"
  | "inactive-actor-action"
  | "invalid-switch-target"
  | "switch-cooldown"
  | "missing-scaling-owner"
  | "missing-damage-owner"
  | "timing-required"
  | "missing-exact-talent-data"
  | "team-context-unsupported"
  | "team-energy-propagation-required"
  | "unknown-action"
  | "invalid-wait"
  | "unbound-runtime-owner"
  | "action-resource-rejected"
  | "action-cooldown"
  | "requirement-context-required"
  | "modifier-context-required"
  | "hit-timing-required"
  | "hit-count-mismatch";
export interface TeamDiagnostic {
  shortage?: {
    actorId: string;
    actionId: string;
    resourceId: string;
    semantic: TeamResourceState["semantic"];
    current: number;
    needed: number;
  };
  code: TeamDiagnosticCode;
  message: string;
  stepIndex?: number;
  eventId?: string;
}
export interface TeamResourceState {
  current: number;
  max: number;
  semantic: NonNullable<CombatResource["semantic"]>;
}
export interface TeamActorState {
  actorId: string;
  resonatorId: string;
  resonator: Resonator;
  build: UserBuild;
  finalStats: FinalStats;
  sequence: UserBuild["sequence"];
  talentLevels: UserBuild["skillLevels"];
  resources: Record<string, TeamResourceState>;
  forms: readonly string[];
  currentForm?: string;
  resonanceMode?: string;
  states: readonly string[];
  switchReadyAtSeconds: number;
  baseStatBasis?: RuntimeBaseStatBasis;
  actions: Readonly<Record<string, CombatAction>>;
  effects: readonly EffectDefinition[];
  runtime: BoundTeamActorRuntime;
  coordinatedResponses: readonly BoundCoordinatedResponse[];
  switchReadiness?: readonly TeamSwitchReadinessRule[];
}
export type TeamSwitchReadinessRule =
  | { kind: "full-resource"; semantic: "concerto-energy" }
  | { kind: "state-token"; stateId: string; consumeOnUse?: boolean };
export type TeamDamageAttribution =
  | "direct"
  | "echo"
  | "follow-up"
  | "coordinated"
  | "summon"
  | "status"
  | "tune";
export interface TeamEmittedAction {
  actorId: string;
  actionId: string;
  targetId: string;
  damageOwnerId?: string;
  scalingOwnerId?: string;
  triggeringActorId?: string;
  delaySeconds?: number;
  attribution?: TeamDamageAttribution;
  contextEventKind?: CombatEvent["kind"];
  snapshotEffects?: readonly ActiveEffectInstance[];
  snapshotStats?: boolean;
  snapshotStacks?: boolean;
}
export interface TeamQueuedEvent {
  /** Trigger reactions only, the damage for this hit was already resolved. */
  resolvedHit?: boolean;
  refund?: { recipient: string; amount: number; label: string };
  event: CombatEvent;
  execute?: TeamEmittedAction;
  hitIndex?: number;
  recordOutcomes?: boolean;
}
export interface TeamState {
  activeActorId: string;
  actorsById: Record<string, TeamActorState>;
  actorHpRatio?: number;
  situation?: readonly string[];
  currentTimeSeconds: number;
  targetsById: Record<string, TargetState>;
  activeEffects: ActiveEffectInstance[];
  cooldowns: Record<string, number>;
  eventQueue: TeamQueuedEvent[];
  queuedEventSerial: number;
  diagnostics: TeamDiagnostic[];
  coverage: { supported: number; unsupported: number };
}
export interface TeamActorInput {
  rotationOptions?: import("./personal-rotation-selection").RotationOptions;
  /** Immediate handoff for an unmeasured, final Outro in a scripted party. */
  overlapOutros?: boolean;
  concertoPreparation?: import("./concerto-preparation").ConcertoPreparation;
  actorId: string;
  resonator: Resonator;
  build: UserBuild;
  initialResources?: Readonly<Record<string, number>>;
  actions?: readonly CombatAction[];
  effects?: readonly EffectDefinition[];
  weapon?: Weapon;
  sonata?: Sonata;
  mainEcho?: MainEcho;
  coordinatedResponses?: readonly CoordinatedResponseDefinition[];
  switchReadiness?: readonly TeamSwitchReadinessRule[];
  initialForm?: string;
  resonanceMode?: string;
  baseStatBasis?: RuntimeBaseStatBasis;
}
export interface TeamSimulationInput {
  /** Controlled comparison only. Mute outgoing modifiers in the damage
   * formula. Keep recipients, gains, triggers and direct attacks unchanged. */
  mutedAllyModifiers?: readonly string[];
  trackEnergy?: boolean;
  /** Observed end-of-cycle resonance energy, replacing the estimate before the intermission. */
  observedEnergyByActorId?: Readonly<Record<string, number>>;
  /** An authored manual draft cannot implicitly acquire automatic extra hits. */
  scenarioPolicy?: "automatic" | "manual";
  actors: readonly TeamActorInput[];
  activeActorId: string;
  targetIds?: readonly string[];
  target: DamageTarget & { tuneEnemyClass?: TuneEnemyClass };
  /** Only the opted-in, automatic rotation may estimate missing hit offsets. */
  timingPolicy?: "theoretical" | "strict";
  /** Scripted mode assumes a successful handoff. Resource mode never grants free Intros. */
  handoffPolicy?: "scripted" | "resources";
  /** validateTeamCycle may insert one intermission before the second pass. */
  waitForCooldowns?: boolean;
  steps?: readonly TeamRotationStep[];
  scheduledActions?: readonly TeamEmittedAction[];
  externalEvents?: readonly CombatEvent[];
  initialEffects?: readonly ActiveEffectInstance[];
  initialTargetsById?: Readonly<Record<string, TargetState>>;
  initialState?: TeamState;
}
export type TeamRotationStep =
  | {
      kind: "action";
      actorId: string;
      actionId: string;
      targetId?: string;
      durationOverrideSeconds?: number;
      hitOffsets?: readonly number[];
      hitOrder?: readonly number[];
      followUpOffsets?: Readonly<Record<string, number>>;
    }
  | { kind: "switch"; toActorId: string }
  | { kind: "wait"; seconds: number };
export interface TeamDamageEvent {
  timestamp: number;
  eventId: string;
  actionId: string;
  sourceEntityId: string;
  triggeringActorId: string;
  damageOwnerId: string;
  scalingOwnerId: string;
  targetId: string;
  scalingStats: FinalStats;
  attribution?: TeamDamageAttribution;
  runtimeStatContributions?: readonly import("./derived-stats").Change[];
  motionValueContributions?: readonly import("./derived-stats").AuditedMotion[];
  effectAudit: readonly EffectAuditEntry[];
  damage:
    | DamageResult
    | ((
        | TuneDamageResult
        | NegativeStatusDamageResult
        | { status: "supported"; formula: "fixed"; total: DamageAmounts }
      ) & { totalMotionValue: number });
}
export interface TeamHealingEvent {
  timestamp: number;
  eventId: string;
  sourceEntityId: string;
  outcomeOwnerId: string;
  scalingOwnerId: string;
  recipientActorIds: readonly string[];
  result: HealingResult;
}
export interface TeamShieldEvent {
  timestamp: number;
  eventId: string;
  sourceEntityId: string;
  outcomeOwnerId: string;
  scalingOwnerId: string;
  recipientActorIds: readonly string[];
  result: ShieldResult;
}
export interface TeamSimulationResult {
  energyTransfers?: readonly EnergyTransfer[];
  liberations?: readonly LiberationAttempt[];
  currentTimeSeconds: number;
  resolvedDurationSeconds?: number;
  activeActorId: string;
  actorsById: Readonly<Record<string, TeamActorState>>;
  targetsById: Readonly<Record<string, TargetState>>;
  activeEffects: readonly ActiveEffectInstance[];
  eventLog: readonly CombatEvent[];
  damageEvents: readonly TeamDamageEvent[];
  healingEvents: readonly TeamHealingEvent[];
  shieldEvents: readonly TeamShieldEvent[];
  stateTransitions: readonly StateTransition[];
  diagnostics: readonly TeamDiagnostic[];
  coverage: { supported: number; unsupported: number };
  partial: boolean;
  totalResolvedDamage: DamageAmounts;
  damageByActorId: Readonly<Record<string, DamageAmounts>>;
  finalState: TeamState;
}

const zero = (): DamageAmounts => ({ nonCrit: 0, crit: 0, expected: 0 });
const add = (a: DamageAmounts, b: DamageAmounts): DamageAmounts => ({
  nonCrit: a.nonCrit + b.nonCrit,
  crit: a.crit + b.crit,
  expected: a.expected + b.expected,
});
const emptyTarget = (): TargetState => ({ statuses: {}, marks: {} });
function semantic(
  resource: CombatResource,
): NonNullable<CombatResource["semantic"]> {
  return resource.semantic ?? "character-resource";
}
function teamCombatContext(
  state: TeamState,
  input: {
    actorId: string;
    ownerId: string;
    targetId: string;
    panelStats: FinalStats;
    actionId?: string;
    damageType?: CombatContext["damageType"];
    sourceId?: string;
    sourceEntityId?: string;
    triggeringActorId?: string;
    damageOwnerId?: string;
    scalingOwnerId?: string;
    event?: CombatEvent;
  },
): CombatContext {
  const actor = state.actorsById[input.actorId],
    owner = state.actorsById[input.ownerId],
    target = state.targetsById[input.targetId] ?? emptyTarget();
  const ownedEffects = state.activeEffects.filter(
    (effect) => effect.ownerId === input.ownerId,
  );
  return {
    timestamp: state.currentTimeSeconds,
    actorId: input.actorId,
    actorResonatorId: actor?.resonatorId,
    ownerId: input.ownerId,
    targetId: input.targetId,
    sourceId: input.sourceId,
    sourceEntityId: input.sourceEntityId,
    triggeringActorId: input.triggeringActorId,
    damageOwnerId: input.damageOwnerId,
    scalingOwnerId: input.scalingOwnerId,
    actionId: input.actionId,
    damageType: input.damageType,
    element:
      (input.actionId && actor?.actions[input.actionId]?.elementOverride) ||
      actor?.resonator.element,
    resonanceMode: actor?.resonanceMode,
    eventKind: input.event?.kind,
    eventSourceId: input.event?.sourceId,
    eventTargetId: input.event?.targetId ?? input.targetId,
    panelStats: input.panelStats,
    skillLevels: owner?.talentLevels,
    resources: owner?.resources,
    states: actor ? [...actor.states, ...(state.situation ?? [])] : undefined,
    actorHpRatio: state.actorHpRatio ?? 1,
    form: actor?.currentForm,
    onField: actor ? state.activeActorId === actor.actorId : undefined,
    targetHpRatio:
      target.hp !== undefined && target.maxHp
        ? target.hp / target.maxHp
        : undefined,
    targetStatuses: Object.fromEntries(
      Object.values(target.statuses).map((status) => [
        status.definition.id,
        status.stacks,
      ]),
    ),
    activeEffectIds: ownedEffects.map((effect) => effect.definition.id),
    activeEffectStacks: Object.fromEntries(
      ownedEffects.map((effect) => [
        effect.definition.id,
        effect.definition.lifecycle?.stacks ? (effect.stacks ?? 0) : 1,
      ]),
    ),
  };
}

export function createTeamState(
  input: Omit<TeamSimulationInput, "steps">,
): TeamState {
  const diagnostics: TeamDiagnostic[] = [],
    actorsById: Record<string, TeamActorState> = {};
  if (input.actors.length < 1 || input.actors.length > TEAM_SIZE_LIMIT)
    diagnostics.push({
      code: "invalid-team-size",
      message: "A team requires one to three actor instances.",
    });
  for (const actor of input.actors) {
    if (actorsById[actor.actorId]) {
      diagnostics.push({
        code: "duplicate-actor-id",
        message: `Actor instance id ${actor.actorId} is duplicated.`,
      });
      continue;
    }
    const runtime = bindTeamActorRuntime(actor),
      resources = Object.fromEntries(
        runtime.resources.map((r) => [
          r.id,
          {
            current: Math.min(
              r.cap,
              Math.max(0, actor.initialResources?.[r.id] ?? 0),
            ),
            max: r.cap,
            semantic: semantic(r),
          },
        ]),
      ),
      effects = runtime.effects.map((effect) => effect.definition);
    actorsById[actor.actorId] = {
      actorId: actor.actorId,
      resonatorId: actor.resonator.id,
      resonator: actor.resonator,
      build: actor.build,
      finalStats: {
        ...actor.build.finalStats,
        elementalDamageBonus: {
          ...actor.build.finalStats.elementalDamageBonus,
        },
        damageTypeBonus: { ...actor.build.finalStats.damageTypeBonus },
      },
      sequence: actor.build.sequence,
      talentLevels: { ...actor.build.skillLevels },
      resources,
      forms: [...(actor.resonator.combat?.forms ?? [])],
      currentForm: actor.initialForm ?? actor.resonator.combat?.defaultForm,
      resonanceMode: actor.resonanceMode,
      states: initialRuntimeStates(actor.build.sequence),
      switchReadyAtSeconds: 0,
      baseStatBasis: actor.baseStatBasis,
      actions: runtime.actionsById,
      effects,
      runtime,
      coordinatedResponses: runtime.coordinatedResponses,
      switchReadiness: actor.switchReadiness,
    };
  }
  if (!actorsById[input.activeActorId])
    diagnostics.push({
      code: "unknown-team-actor",
      message: `Active actor ${input.activeActorId} is not in the team.`,
    });
  const actorIds = Object.keys(actorsById),
    targetIds = input.targetIds?.length ? input.targetIds : ["target"];
  const initiallyActive = Object.values(actorsById).flatMap((actor) =>
    actor.effects
      .filter(
        (e) =>
          e.activationPolicy === "initially-active" &&
          e.rules.some((r) => r.accounting === "runtime"),
      )
      .map((e) => ({
        id: `initial:${actor.actorId}:${e.id}`,
        definition: e,
        ownerId: actor.actorId,
        affectedEntityIds: resolveInitialRecipients(
          e.target,
          actor.actorId,
          actorIds,
          input.activeActorId,
          targetIds,
        ),
        stacks: e.lifecycle?.stacks?.initial,
        startTimeSeconds: 0,
        endTimeSeconds:
          e.lifecycle?.duration.kind === "fixed"
            ? e.lifecycle.duration.seconds
            : undefined,
      })),
  );
  return {
    activeActorId: input.activeActorId,
    actorsById,
    actorHpRatio: input.target.actorHpRatio,
    situation: [
      "boss-" + input.target.tuneEnemyClass,
      ...[...new Set(input.actors.map((x) => x.resonator.element))].map(
        (e) =>
          "team-" +
          e +
          "-" +
          input.actors.filter((x) => x.resonator.element === e).length,
      ),
    ],
    currentTimeSeconds: 0,
    targetsById: input.initialTargetsById
      ? structuredClone(input.initialTargetsById)
      : Object.fromEntries(
          targetIds.map((id) => [
            id,
            { ...emptyTarget(), hp: input.target.targetHpRatio ?? 1, maxHp: 1 },
          ]),
        ),
    activeEffects: [...initiallyActive, ...(input.initialEffects ?? [])],
    cooldowns: {},
    eventQueue: [],
    queuedEventSerial: 0,
    diagnostics,
    coverage: { supported: 0, unsupported: diagnostics.length },
  };
}
function resolveInitialRecipients(
  scope: EffectTargetScope,
  owner: string,
  actors: readonly string[],
  active: string,
  targets: readonly string[],
): readonly string[] {
  if (scope === "self") return [owner];
  if (scope === "team") return actors;
  if (scope === "other-team-members")
    return actors.filter((id) => id !== owner);
  if (scope === "active-resonator") return [active];
  if (scope === "enemy") return targets;
  return [];
}
export function resolveTeamRecipients(
  scope: EffectTargetScope,
  sourceActorId: string,
  state: TeamState,
  context: { incomingActorId?: string; targetId?: string } = {},
): readonly string[] {
  const ids = Object.keys(state.actorsById);
  switch (scope) {
    case "self":
      return [sourceActorId];
    case "team":
      return ids;
    case "other-team-members":
      return ids.filter((id) => id !== sourceActorId);
    case "incoming-resonator":
      return context.incomingActorId ? [context.incomingActorId] : [];
    case "active-resonator":
      return [state.activeActorId];
    case "enemy":
      return context.targetId
        ? [context.targetId]
        : Object.keys(state.targetsById);
  }
}
export function activateTeamEffect(
  state: TeamState,
  definition: EffectDefinition,
  ownerId: string,
  context: { incomingActorId?: string; targetId?: string } = {},
): void {
  const affectedEntityIds = resolveTeamRecipients(
      definition.target,
      ownerId,
      state,
      context,
    ),
    life = definition.lifecycle,
    existing = state.activeEffects.find(
      (effect) =>
        effect.ownerId === ownerId && effect.definition.id === definition.id,
    ),
    endTimeSeconds =
      life?.duration.kind === "fixed"
        ? state.currentTimeSeconds + life.duration.seconds
        : undefined;
  if (
    existing &&
    (life?.uniqueness === "refresh-existing" ||
      life?.refresh === "reset-duration")
  ) {
    state.activeEffects = state.activeEffects.map((effect) =>
      effect === existing
        ? {
            ...effect,
            affectedEntityIds,
            startTimeSeconds: state.currentTimeSeconds,
            endTimeSeconds,
          }
        : effect,
    );
    return;
  }
  if (existing && life?.uniqueness === "reject-duplicate") return;
  if (existing && life?.uniqueness === "replace-existing")
    state.activeEffects = state.activeEffects.filter(
      (effect) => effect !== existing,
    );
  state.activeEffects.push({
    id: `${definition.id}:${ownerId}:${state.currentTimeSeconds}`,
    definition,
    ownerId,
    affectedEntityIds,
    stacks: life?.stacks?.initial,
    startTimeSeconds: state.currentTimeSeconds,
    endTimeSeconds,
  });
}
function pushStateDiagnostic(
  state: TeamState,
  code: TeamDiagnosticCode,
  message: string,
  eventId?: string,
) {
  state.diagnostics.push({ code, message, eventId });
  state.coverage.unsupported++;
}
function hasHitDependentTeamSemantics(
  state: TeamState,
  action: CombatAction,
): boolean {
  const effects = Object.values(state.actorsById).flatMap(
    (actor) => actor.runtime.effects,
  );
  if (
    effects.some((bound) =>
      bound.definition.triggers?.some(
        (trigger) => trigger.event === "action-hit",
      ),
    )
  )
    return true;
  if (countActionHits(action) <= 1) return false;
  return (
    effects.some((bound) =>
      bound.definition.triggers?.some(
        (trigger) => trigger.event === "damage-dealt",
      ),
    ) ||
    Object.values(state.actorsById).some(
      (actor) => actor.coordinatedResponses.length > 0,
    )
  );
}
function enqueueTeamEvent(state: TeamState, queued: TeamQueuedEvent) {
  state.eventQueue.push(queued);
  state.eventQueue.sort((a, b) => compareCombatEvents(a.event, b.event));
}
export function scheduleTeamAction(
  state: TeamState,
  action: TeamEmittedAction,
  options: {
    recordOutcomes?: boolean;
    theoreticalDuration?: number;
    hitOffsets?: readonly number[];
    hitOrder?: readonly number[];
    followUpOffsets?: Readonly<Record<string, number>>;
    coordinatedAtTrigger?: boolean;
  } = {},
): void {
  const source = state.actorsById[action.actorId];
  if (!source) {
    pushStateDiagnostic(
      state,
      "unbound-runtime-owner",
      `Action owner ${action.actorId} is not bound.`,
    );
    return;
  }
  const resolution = resolveTeamActorAction(
    source.runtime,
    source.build,
    action.actionId,
  );
  if (resolution.status === "unsupported") {
    pushStateDiagnostic(state, resolution.code, resolution.message);
    return;
  }
  const baseTime = state.currentTimeSeconds + (action.delaySeconds ?? 0),
    original = resolveActionHitSchedule(
      options.hitOffsets
        ? {
            ...resolution.action,
            hitTimingsSeconds: {
              ...resolution.action.hitTimingsSeconds,
              value: options.hitOffsets,
            },
          }
        : resolution.action,
    ),
    count = countActionHits(resolution.action),
    duration = options.theoreticalDuration,
    estimated =
      original.status === "missing" &&
      duration !== undefined &&
      Number.isFinite(duration) &&
      duration > 0,
    schedule = estimated
      ? {
          status: "supported" as const,
          hits: Array.from({ length: count }, (_, hitIndex) => ({
            hitIndex,
            offsetSeconds: (duration * (hitIndex + 1)) / (count + 1),
          })),
        }
      : original,
    attribution = action.attribution ?? "coordinated",
    recordOutcomes = options.recordOutcomes ?? true;
  const payload = {
    damageOwnerId: action.damageOwnerId,
    scalingOwnerId: action.scalingOwnerId,
    attribution,
    ...(estimated ? { estimatedHit: true } : {}),
  };
  if (schedule.status === "supported") {
    for (const [scheduledIndex, requested] of schedule.hits.entries()) {
      const hit = options.hitOrder
        ? {
            ...requested,
            hitIndex: options.hitOrder[scheduledIndex] ?? requested.hitIndex,
          }
        : requested;
      const serial = state.queuedEventSerial++,
        event: CombatEvent = {
          id: `team-queued-hit:${serial}:${action.actorId}:${action.actionId}:${hit.hitIndex}`,
          timestamp: baseTime + hit.offsetSeconds,
          kind: "action-hit",
          ...(hit.offsetSeconds > 0 ? { incomingHit: true } : {}),
          ownerId: action.actorId,
          actorId: action.actorId,
          triggeringActorId: action.triggeringActorId,
          targetId: action.targetId,
          actionId: action.actionId,
          hitIndex: hit.hitIndex,
          ...(options.followUpOffsets
            ? {
                followUpAt: Object.fromEntries(
                  Object.entries(options.followUpOffsets).map(([id, t]) => [
                    id,
                    baseTime + t,
                  ]),
                ),
              }
            : {}),
          payload,
        };
      enqueueTeamEvent(state, {
        event,
        execute: action,
        hitIndex: hit.hitIndex,
        recordOutcomes: recordOutcomes && scheduledIndex === 0,
      });
    }
    return;
  }
  if (schedule.status === "unsupported")
    pushStateDiagnostic(
      state,
      schedule.code === "hit-count-mismatch"
        ? "hit-count-mismatch"
        : "hit-timing-required",
      schedule.message,
    );
  else if (
    !options.coordinatedAtTrigger &&
    hasHitDependentTeamSemantics(state, resolution.action)
  )
    pushStateDiagnostic(state, "hit-timing-required", schedule.message);
  const serial = state.queuedEventSerial++;
  enqueueTeamEvent(state, {
    event: {
      id: `team-queued-aggregate:${serial}:${action.actorId}:${action.actionId}`,
      timestamp: baseTime,
      kind: "custom",
      ownerId: action.actorId,
      actorId: action.actorId,
      triggeringActorId: action.triggeringActorId,
      targetId: action.targetId,
      actionId: action.actionId,
      payload: { ...payload, aggregateDamage: true },
    },
    execute: action,
    recordOutcomes,
  });
}

export function simulateTeam(input: TeamSimulationInput): TeamSimulationResult {
  const energyTransfers: EnergyTransfer[] = [];
  const liberations: LiberationAttempt[] = [];
  const state = input.initialState
      ? cloneTeamState(input.initialState)
      : createTeamState(input),
    startTimeSeconds = state.currentTimeSeconds,
    eventLog: CombatEvent[] = [],
    damageEvents: TeamDamageEvent[] = [],
    healingEvents: TeamHealingEvent[] = [],
    shieldEvents: TeamShieldEvent[] = [],
    stateTransitions: StateTransition[] = [];
  let serial = 0,
    timingComplete = true;
  function recordTransactions(
    actor: TeamActorState,
    action: CombatAction,
    audit: readonly ActionResourceAuditEntry[],
  ) {
    for (const entry of audit)
      stateTransitions.push({
        timestamp: state.currentTimeSeconds,
        kind: "action-resource-" + entry.operation,
        ownerId: actor.actorId,
        detail: entry.resourceId,
        resourceChange: {
          before: entry.before,
          after: entry.after,
          triggeringActorId: actor.actorId,
          source: action.name,
          actionId: action.id,
          element: action.elementOverride ?? actor.resonator.element,
        },
      });
  }
  const diagnostic = (
    code: TeamDiagnosticCode,
    message: string,
    stepIndex?: number,
    eventId?: string,
    shortage?: TeamDiagnostic["shortage"],
  ) => {
    state.diagnostics.push({
      code,
      message,
      stepIndex,
      eventId,
      ...(shortage ? { shortage } : {}),
    });
    state.coverage.unsupported++;
  };
  const emit = (
    kind: CombatEvent["kind"],
    ownerId: string,
    actorId: string,
    targetId = "target",
    payload?: Record<string, unknown>,
    actionId?: string,
  ) => {
    const e: CombatEvent = {
      id: `team:${serial++}`,
      timestamp: state.currentTimeSeconds,
      kind,
      ownerId,
      actorId,
      targetId,
      actionId,
      payload,
    };
    eventLog.push(e);
    return e;
  };
  const ownerSequences = Object.fromEntries(
    Object.values(state.actorsById).map((actor) => [
      actor.actorId,
      actor.sequence,
    ]),
  );
  const evaluateTeamAction = (
    emitted: TeamEmittedAction,
    event: CombatEvent,
    evaluateDamage = false,
  ) => {
    const eventId = event.id,
      owner = state.actorsById[emitted.damageOwnerId ?? ""];
    if (!emitted.damageOwnerId || !owner) {
      diagnostic(
        "missing-damage-owner",
        `Damage owner ${emitted.damageOwnerId ?? "(missing)"} is not a team actor.`,
        undefined,
        eventId,
      );
      return undefined;
    }
    const scaler = state.actorsById[emitted.scalingOwnerId ?? ""];
    if (!emitted.scalingOwnerId || !scaler) {
      diagnostic(
        "missing-scaling-owner",
        `Scaling owner ${emitted.scalingOwnerId ?? "(missing)"} is not a team actor.`,
        undefined,
        eventId,
      );
      return undefined;
    }
    const source = state.actorsById[emitted.actorId];
    if (!source) {
      diagnostic(
        "unbound-runtime-owner",
        `Action owner ${emitted.actorId} is not bound.`,
        undefined,
        eventId,
      );
      return undefined;
    }
    const resolvedAction = resolveTeamActorAction(
      source.runtime,
      source.build,
      emitted.actionId,
    );
    if (resolvedAction.status === "unsupported") {
      diagnostic(
        resolvedAction.code,
        resolvedAction.message,
        undefined,
        eventId,
      );
      return undefined;
    }
    const action = resolvedAction.action,
      target = state.targetsById[emitted.targetId] ?? emptyTarget(),
      pipelineEvent = emitted.contextEventKind
        ? { ...event, kind: emitted.contextEventKind }
        : event;
    const context = teamCombatContext(state, {
      actorId: source.actorId,
      ownerId: owner.actorId,
      targetId: emitted.targetId,
      panelStats: scaler.finalStats,
      sourceEntityId: resolvedAction.sourceEntityId,
      triggeringActorId: emitted.triggeringActorId,
      damageOwnerId: owner.actorId,
      scalingOwnerId: scaler.actorId,
      actionId: action.id,
      damageType:
        action.damageType === "tuneRupture" ? undefined : action.damageType,
      event: pipelineEvent,
    });
    context.actionCategories = [
      action.talent,
      emitted.attribution ?? "direct",
      ...(action.categories ?? []),
      ...(pipelineEvent.payload?.negativeStatusKind === "glacioChafe"
        ? ["glacio-chafe"]
        : []),
      ...(pipelineEvent.kind === "fusion-burst" ? ["fusion-burst"] : []),
    ];
    const statusEffects = Object.values(target.statuses)
      .filter((status) => status.definition.modifiers?.length)
      .map((status) => ({
        id: `status:${emitted.targetId}:${status.sourceOwnerId}:${status.definition.id}`,
        definition: {
          id: `status:${status.definition.id}`,
          label: status.definition.label,
          source: {
            id: status.sourceOwnerId,
            type: "system" as const,
            label: status.definition.label,
          },
          target: "enemy" as const,
          activationPolicy: "triggered" as const,
          rules: [
            {
              id: `status-rule:${status.definition.id}`,
              label: status.definition.label,
              accounting: "runtime" as const,
              modifiers: status.definition.modifiers!,
            },
          ],
        },
        ownerId: status.sourceOwnerId,
        sourceId: status.definition.id,
        affectedEntityIds: [emitted.targetId],
        stacks: status.stacks,
      }));
    const snapshot = emitted.snapshotEffects;
    const instances =
      emitted.snapshotStats && snapshot ? snapshot : state.activeEffects;
    const stackSource =
      emitted.snapshotStacks && snapshot ? snapshot : state.activeEffects;
    const liveEffects =
      instances === stackSource
        ? instances
        : instances.map((e) => {
            const match = stackSource.find((x) => x.id === e.id);
            return match ? { ...e, stacks: match.stacks } : e;
          });
    const contextForOwner = (ownerId: string): CombatContext | undefined => {
      if (ownerId === context.ownerId) return undefined;
      const provider = state.actorsById[ownerId];
      if (!provider) return undefined;
      const owned = liveEffects.filter((e) => e.ownerId === ownerId);
      return {
        ...context,
        ownerId,
        resources: provider.resources,
        states: [...provider.states, ...(state.situation ?? [])],
        panelStats: provider.finalStats,
        skillLevels: provider.talentLevels,
        resonanceMode: provider.resonanceMode,
        activeEffectIds: owned.map((e) => e.definition.id),
        activeEffectStacks: Object.fromEntries(
          owned.map((e) => [
            e.definition.id,
            e.definition.lifecycle?.stacks ? (e.stacks ?? 0) : 1,
          ]),
        ),
      };
    };
    const modifiers = [...liveEffects, ...statusEffects];
    const pipeline = resolveUniversalActionPipeline({
      contextForOwner,
      action,
      actionsById: source.actions,
      effects:
        evaluateDamage && input.mutedAllyModifiers?.length
          ? modifiers.filter(
              (m) =>
                m.ownerId === owner.actorId ||
                !input.mutedAllyModifiers!.includes(m.ownerId),
            )
          : modifiers,
      context,
      finalStats: scaler.finalStats,
      baseStatBasis: scaler.baseStatBasis,
      sequence: source.sequence,
      ownerSequences,
      teamMemberIds: Object.keys(state.actorsById),
    });
    if (pipeline.status === "unsupported") {
      diagnostic(
        pipeline.code as TeamDiagnosticCode,
        pipeline.message,
        undefined,
        eventId,
      );
      return undefined;
    }
    return {
      action,
      owner,
      source,
      scaler,
      target,
      eventId,
      resolvedAction,
      pipeline,
    };
  };
  const damage = (
    emitted: TeamEmittedAction,
    event: CombatEvent,
    hitIndex?: number,
  ): boolean => {
    const evaluated = evaluateTeamAction(emitted, event, true);
    if (!evaluated) return false;
    const {
      action,
      owner,
      source,
      scaler,
      target,
      eventId,
      resolvedAction,
      pipeline,
    } = evaluated;
    let damageAction = pipeline.action;
    if (hitIndex !== undefined) {
      const slice = sliceActionToHit(pipeline.action, hitIndex);
      if (slice.status === "unsupported") {
        diagnostic(slice.code, slice.message, undefined, eventId);
        return false;
      }
      damageAction = slice.action;
    }
    const common = {
      attackerLevel: scaler.build.characterLevel,
      target: input.target,
    };
    const enemyClass = input.target.tuneEnemyClass;
    const negative =
      event.kind === "fusion-burst"
        ? "fusionBurst"
        : event.payload?.negativeStatusKind;
    const modifiers = pipeline.effects.damageModifiers;
    const specialStatus = event.payload?.negativeStatusStacksFromStatusId;
    const status = Object.values(target.statuses).find(
      (x) =>
        x.definition.id === specialStatus && x.sourceOwnerId === owner.actorId,
    );
    const result =
      event.kind === "tune-break" && enemyClass
        ? calculateTuneBreakDamage({
            ...common,
            enemyClass,
            finalStats: pipeline.finalStats,
            modifiers: pipeline.effects.tuneDamageModifiers,
          })
        : (event.kind === "tune-rupture" ||
              damageAction.damageType === "tuneRupture") &&
            enemyClass
          ? calculateTuneRuptureDamage({
              ...common,
              enemyClass,
              action: damageAction,
              finalStats: pipeline.finalStats,
              element: action.elementOverride ?? source.resonator.element,
              modifiers: pipeline.effects.tuneDamageModifiers,
              critOverride: pipeline.effects.overrides.fixedCrit,
            })
          : negative === "fusionBurst" || negative === "glacioChafe"
            ? calculateNegativeStatusDamage({
                ...common,
                kind: negative,
                stacks: Number(status?.stacks ?? event.payload?.stacks ?? 10),
                motionValueBasisPointsOverride:
                  event.payload?.motionValueBasisPointsOverride === undefined
                    ? undefined
                    : Number(event.payload.motionValueBasisPointsOverride),
                multiplierIncreasePercent: Number(
                  event.payload?.multiplierIncreasePercent ?? 0,
                ),
                damageAmplificationPercent:
                  (modifiers.damageAmplificationPercent ?? 0) +
                  Number(event.payload?.damageAmplificationPercent ?? 0),
                totalDamageBonusPercent:
                  (modifiers.allDamageBonusPercent ?? 0) +
                  Number(event.payload?.totalDamageBonusPercent ?? 0),
                defenseReduction: modifiers.defenseReduction,
                resistanceReduction: modifiers.resistanceReduction,
                critOverride: pipeline.effects.overrides.fixedCrit,
              })
            : calculateActionDamage({
                action: damageAction,
                finalStats: pipeline.finalStats,
                attackerLevel: scaler.build.characterLevel,
                scalingAttribute: pipeline.action.scalingAttribute ?? "attack",
                element: action.elementOverride ?? source.resonator.element,
                target: input.target,
                effectiveDamageType: pipeline.damageType,
                modifiers: pipeline.effects.damageModifiers,
              });
    if (result.status === "supported") {
      damageEvents.push({
        timestamp: state.currentTimeSeconds,
        eventId,
        actionId: pipeline.action.id,
        sourceEntityId: resolvedAction.sourceEntityId,
        triggeringActorId: emitted.triggeringActorId ?? emitted.actorId,
        damageOwnerId: owner.actorId,
        scalingOwnerId: scaler.actorId,
        targetId: emitted.targetId,
        scalingStats: pipeline.finalStats,
        attribution: emitted.attribution,
        runtimeStatContributions: pipeline.runtimeStatContributions,
        motionValueContributions: pipeline.motionValueContributions,
        effectAudit: pipeline.effects.audit,
        damage:
          result.formula === "standard-damage-v0.1"
            ? result
            : { ...result, totalMotionValue: 0 },
      });
      state.coverage.supported++;
      if (
        input.trackEnergy &&
        action.creditOnEmission &&
        emitted.attribution === "follow-up" &&
        hitIndex === undefined
      ) {
        energyTransfers.push(...creditCast(state, source, action));
      }
      return true;
    }
    if (
      damageAction.multipliers.length ||
      event.kind === "tune-break" ||
      event.kind === "tune-rupture"
    )
      diagnostic(
        "team-context-unsupported",
        damageAction.id + ": " + result.message,
        undefined,
        eventId,
      );
    return false;
  };
  const recordActionOutcomes = (
    emitted: TeamEmittedAction,
    event: CombatEvent,
  ) => {
    if (!state.actorsById[emitted.actorId]?.actions[emitted.actionId]?.outcomes)
      return;
    const evaluated = evaluateTeamAction(emitted, event);
    if (!evaluated) return;
    const { owner, scaler, pipeline, resolvedAction: resolved } = evaluated;
    const outcomes = calculateActionOutcomes(
      pipeline.action.outcomes,
      pipeline.action.level,
      pipeline.finalStats,
      scaler.sequence,
    );
    for (const message of outcomes.diagnostics)
      diagnostic(
        "team-context-unsupported",
        pipeline.action.id + " · " + message,
        undefined,
        event.id,
      );
    for (const o of outcomes.outcomes) {
      const recipients = resolveTeamRecipients(
        o.target === "self" ? "self" : "team",
        owner.actorId,
        state,
      );
      if (o.kind === "healing") {
        healingEvents.push({
          timestamp: state.currentTimeSeconds,
          eventId: event.id,
          sourceEntityId: resolved.sourceEntityId,
          outcomeOwnerId: owner.actorId,
          scalingOwnerId: scaler.actorId,
          recipientActorIds: recipients,
          result: o,
        });
        const healed = emit(
          "heal-applied",
          owner.actorId,
          emitted.actorId,
          emitted.targetId,
          undefined,
          resolved.action.id,
        );
        fireStructuredTriggers(
          "heal-applied",
          emitted.actorId,
          resolved.action.id,
          emitted.targetId,
          { ...healed, external: true },
        );
      } else {
        shieldEvents.push({
          timestamp: state.currentTimeSeconds,
          eventId: event.id,
          sourceEntityId: resolved.sourceEntityId,
          outcomeOwnerId: owner.actorId,
          scalingOwnerId: scaler.actorId,
          recipientActorIds: recipients,
          result: o,
        });
        const shield = emit(
          "shield-gained",
          owner.actorId,
          emitted.actorId,
          emitted.targetId,
          undefined,
          resolved.action.id,
        );
        fireStructuredTriggers(
          "shield-gained",
          emitted.actorId,
          resolved.action.id,
          emitted.targetId,
          shield,
        );
      }
    }
  };
  const triggerCoordinated = (triggeringActorId: string, targetId: string) => {
    for (const actor of Object.values(state.actorsById))
      for (const bound of actor.coordinatedResponses) {
        const targetState = state.targetsById[targetId],
          status = Object.values(targetState?.statuses ?? {}).find(
            (candidate) =>
              candidate.definition.id === bound.definition.targetStatusId &&
              candidate.sourceOwnerId === bound.ownerActorId,
          );
        if (
          !status ||
          (status.expiresAt !== undefined &&
            status.expiresAt <= state.currentTimeSeconds)
        )
          continue;
        const key = `coordinated:${bound.ownerActorId}:${bound.definition.id}:${targetId}`;
        if ((state.cooldowns[key] ?? -Infinity) > state.currentTimeSeconds)
          continue;
        state.cooldowns[key] =
          state.currentTimeSeconds + bound.definition.internalCooldownSeconds;
        scheduleTeamAction(
          state,
          {
            actorId: bound.ownerActorId,
            actionId: bound.definition.action.id,
            targetId,
            triggeringActorId,
            damageOwnerId: bound.ownerActorId,
            scalingOwnerId: bound.ownerActorId,
            attribution: "coordinated",
            contextEventKind: "action-hit",
          },
          { coordinatedAtTrigger: input.timingPolicy === "theoretical" },
        );
      }
  };
  const commitRuntimeState = (next: TeamState) => {
    const actors = state.actorsById;
    for (const [actorId, nextActor] of Object.entries(next.actorsById)) {
      if (actors[actorId]) Object.assign(actors[actorId], nextActor);
      else actors[actorId] = nextActor;
    }
    Object.assign(state, next);
    state.actorsById = actors;
  };
  const queueStructuredEmission = (event: CombatEvent) => {
    const snapshot = event.payload?.snapshot as
      { stats?: string; stacks?: string } | undefined;
    if (event.kind === "action-hit" && event.actionId && snapshot) {
      const rawAttribution = event.payload?.attribution,
        attribution: TeamDamageAttribution =
          typeof rawAttribution === "string" &&
          [
            "direct",
            "echo",
            "follow-up",
            "coordinated",
            "summon",
            "status",
            "tune",
          ].includes(rawAttribution)
            ? (rawAttribution as TeamDamageAttribution)
            : "follow-up",
        damageOwnerId =
          typeof event.payload?.damageOwnerId === "string"
            ? event.payload.damageOwnerId
            : event.ownerId,
        scalingOwnerId =
          typeof event.payload?.scalingOwnerId === "string"
            ? event.payload.scalingOwnerId
            : event.ownerId;
      enqueueTeamEvent(state, {
        event,
        execute: {
          actorId: event.actorId,
          actionId: event.actionId,
          targetId: event.targetId,
          triggeringActorId: event.triggeringActorId ?? event.ownerId,
          damageOwnerId,
          scalingOwnerId,
          attribution,
          contextEventKind: event.kind,
          ...(snapshot.stats === "trigger" || snapshot.stacks === "trigger"
            ? {
                snapshotStats: snapshot.stats === "trigger",
                snapshotStacks: snapshot.stacks === "trigger",
                snapshotEffects: state.activeEffects.map((e) => ({ ...e })),
              }
            : {}),
        },
        recordOutcomes: true,
      });
      return;
    }
    enqueueTeamEvent(state, { event });
  };
  const fireStructuredTriggers = (
    eventKind: CombatEvent["kind"],
    eventActorId: string,
    actionId: string | undefined,
    targetId: string,
    sourceEvent?: CombatEvent,
    incomingActorId?: string,
    ownerActorFilter?: string,
  ) => {
    for (const boundActor of Object.values(state.actorsById)) {
      if (ownerActorFilter && boundActor.actorId !== ownerActorFilter) continue;
      if (
        !boundActor.effects.some((d) =>
          d.triggers?.some((t) => t.event === eventKind),
        )
      )
        continue;
      const eventActor = state.actorsById[eventActorId],
        triggerEvent = sourceEvent ?? {
          id: `trigger-context:${eventKind}:${eventActorId}:${actionId ?? "none"}`,
          timestamp: state.currentTimeSeconds,
          kind: eventKind,
          ownerId: boundActor.actorId,
          actorId: eventActorId,
          targetId,
          actionId,
        };
      const result = applyTeamEvent({
        state,
        event: triggerEvent,
        ownerActorId: boundActor.actorId,
        ownerDefinitions: boundActor.effects,
        accepts: (_source, trigger) => {
          if (!trigger.operations.length) return false;
          if (
            trigger.requireRecipient &&
            !state.activeEffects.some(
              (e) =>
                e.ownerId === boundActor.actorId &&
                e.definition.id === trigger.requireRecipient &&
                e.affectedEntityIds?.includes(eventActorId),
            )
          )
            return false;
          if (
            boundActor.actorId !== eventActorId &&
            !trigger.externalContextRequired &&
            trigger.operationOwner !== "definition-source" &&
            !trigger.listenToTeam
          )
            return false;
          // Mark responses already have a target-local ICD in the coordinated engine.
          return !(
            eventKind === "damage-dealt" &&
            trigger.operations.every(
              (op) =>
                op.kind === "emit-action" &&
                boundActor.coordinatedResponses.some(
                  (x) => x.definition.action.id === op.action.actionId,
                ),
            )
          );
        },
        sequence: boundActor.sequence,
        panelStats: boundActor.finalStats,
        resonanceMode: eventActor?.resonanceMode,
        element:
          (actionId && eventActor?.actions[actionId]?.elementOverride) ||
          eventActor?.resonator.element,
        incomingActorId,
      });
      if (!result) continue;
      commitRuntimeState(result.state);
      stateTransitions.push(...result.transitions);
      if (input.trackEnergy)
        for (const tr of result.transitions) {
          const g = tr.resourceGain;
          if (!g || !tr.ownerId || !g.requested) continue;
          energyTransfers.push({
            timestamp: tr.timestamp,
            actorId: tr.ownerId,
            recipient: tr.ownerId,
            actionId: actionId ?? "",
            label: g.source,
            source: "flat",
            base: 0,
            er: 0,
            amount: g.requested,
            credited: g.after - g.before,
            before: g.before,
            after: g.after,
            concerto: 0,
          });
        }
      for (const entry of result.diagnostics)
        diagnostic(
          "team-context-unsupported",
          `${entry.code}: ${entry.message}`,
          undefined,
          entry.eventId ?? triggerEvent.id,
        );
      for (const emitted of result.emittedEvents)
        queueStructuredEmission(emitted);
    }
  };
  const expireRuntimeAt = (to: number) => {
    const result = advanceTeamRuntime(state, to);
    commitRuntimeState(result.state);
    stateTransitions.push(...result.transitions);
    for (const entry of result.diagnostics)
      diagnostic(
        "team-context-unsupported",
        `${entry.code}: ${entry.message}`,
        undefined,
        entry.eventId,
      );
  };
  const advance = (to: number) => {
    while (
      state.eventQueue[0] &&
      state.eventQueue[0].event.timestamp <= to + 1e-10
    ) {
      if (
        eventLog.length > 30000 ||
        (state.eventQueue[0].event.depth ?? 0) > 32
      ) {
        diagnostic(
          "team-context-unsupported",
          "Limite de propagation des événements atteinte.",
        );
        state.eventQueue.length = 0;
        break;
      }
      const queued = state.eventQueue.shift()!;
      // Equivalent frame sums can differ by one floating point rounding.
      if (
        queued.event.timestamp > to ||
        queued.event.timestamp < state.currentTimeSeconds
      )
        queued.event = {
          ...queued.event,
          timestamp: Math.min(
            to,
            Math.max(queued.event.timestamp, state.currentTimeSeconds),
          ),
        };
      expireRuntimeAt(queued.event.timestamp);
      if (!pulseStillActive(queued.event, state.activeEffects)) continue;
      eventLog.push(queued.event);
      if (queued.event.kind === "status-tick") {
        const event = queued.event;
        const tick = resolveStatusTick({
          event,
          target: input.target,
          state: state.targetsById[event.targetId],
          members: Object.fromEntries(
            Object.values(state.actorsById).map((a) => [
              a.actorId,
              {
                level: a.build.characterLevel,
                stats: a.finalStats,
                sequence: a.sequence,
              },
            ]),
          ),
          active: state.activeEffects,
          activeActorId: state.activeActorId,
          muted: input.mutedAllyModifiers,
        });
        if (tick) {
          const { actorId, actionId, damage, source } = tick;
          state.targetsById[event.targetId] = tick.updated;
          if (tick.next) queueStructuredEmission(tick.next);
          damageEvents.push({
            timestamp: event.timestamp,
            eventId: event.id,
            actionId,
            sourceEntityId: actorId,
            triggeringActorId: event.triggeringActorId ?? actorId,
            damageOwnerId: actorId,
            scalingOwnerId: actorId,
            targetId: event.targetId,
            scalingStats: source.stats,
            attribution: "status",
            effectAudit: tick.audit,
            damage: { ...damage, totalMotionValue: 0 },
          });
          fireStructuredTriggers(
            "status-tick",
            actorId,
            actionId,
            event.targetId,
            event,
          );
        }
        continue;
      }
      if (queued.resolvedHit) {
        const e = queued.event;
        fireStructuredTriggers(
          "damage-dealt",
          e.actorId,
          e.actionId,
          e.targetId,
          e,
        );
        if (
          !e.payload?.aggregateDamage &&
          e.payload?.attribution !== "coordinated"
        )
          triggerCoordinated(e.actorId, e.targetId);
        continue;
      }
      if (queued.refund) {
        if (!input.trackEnergy) continue;
        const { recipient, amount, label } = queued.refund;
        const meter =
          state.actorsById[recipient]?.resources["resonance-energy"];
        if (!meter) continue;
        const before = meter.current;
        meter.current = Math.min(meter.max, before + amount);
        energyTransfers.push({
          timestamp: state.currentTimeSeconds,
          actorId: queued.event.ownerId,
          recipient,
          actionId: "",
          label,
          source: "flat",
          base: 0,
          er: 0,
          amount,
          credited: meter.current - before,
          before,
          after: meter.current,
          concerto: 0,
        });
        continue;
      }
      if (queued.execute) {
        if (queued.recordOutcomes)
          recordActionOutcomes(queued.execute, queued.event);
        if (queued.hitIndex !== undefined && queued.event.actionId)
          fireStructuredTriggers(
            "action-hit",
            queued.event.actorId,
            queued.event.actionId,
            queued.event.targetId,
            queued.event,
          );
        const supported = damage(queued.execute, queued.event, queued.hitIndex);
        if (supported) {
          if (input.trackEnergy && queued.hitIndex !== undefined) {
            const owner =
              state.actorsById[
                queued.execute.damageOwnerId ?? queued.execute.actorId
              ];
            const action = owner?.actions[queued.execute.actionId];
            if (action?.talent === "echoSkill")
              energyTransfers.push(
                ...creditEchoHit(state, owner, action, queued.hitIndex),
              );
          }
          // Match Personal's event queue. A damage-dealt proc cannot
          // retroactively strengthen another hit on the very same frame.
          const hit = queued.event;
          enqueueTeamEvent(state, {
            resolvedHit: true,
            event: {
              id: hit.id + ":damage",
              kind: "damage-dealt",
              timestamp: hit.timestamp,
              hitIndex: hit.hitIndex,
              incomingHit: hit.incomingHit,
              originEventId: hit.id,
              depth: (hit.depth ?? 0) + 1,
              ownerId: queued.execute.damageOwnerId ?? queued.execute.actorId,
              actorId: queued.execute.actorId,
              targetId: queued.execute.targetId,
              actionId: queued.execute.actionId,
              payload: {
                ...(queued.hitIndex === undefined
                  ? { aggregateDamage: true }
                  : {}),
                damageOwnerId: queued.execute.damageOwnerId,
                scalingOwnerId: queued.execute.scalingOwnerId,
                attribution: queued.execute.attribution,
              },
            },
          });
        }
      } else if (queued.event.external || queued.event.originEventId) {
        fireStructuredTriggers(
          queued.event.kind,
          queued.event.actorId,
          queued.event.actionId,
          queued.event.targetId,
          queued.event,
        );
        // The same reviewed scenario payloads drive personal and team damage.
        // Never reinterpret unrelated external signals or status applications as hits.
        const ev = queued.event,
          member = state.actorsById[ev.actorId];
        if (
          ((ev.external && ev.payload?.scenarioId) || ev.originEventId) &&
          ev.actionId &&
          member &&
          !ev.payload?.noDamage &&
          !ev.payload?.applicationOnly
        ) {
          const fixed = ev.payload?.fixedDamageAmount;
          if (
            typeof fixed === "number" &&
            Number.isFinite(fixed) &&
            fixed >= 0
          ) {
            damageEvents.push({
              timestamp: ev.timestamp,
              eventId: ev.id,
              actionId: ev.actionId,
              sourceEntityId: ev.actionId,
              triggeringActorId: ev.actorId,
              damageOwnerId: ev.actorId,
              scalingOwnerId: ev.actorId,
              targetId: ev.targetId,
              scalingStats: member.finalStats,
              effectAudit: [],
              damage: {
                status: "supported",
                formula: "fixed",
                totalMotionValue: 0,
                total: { crit: fixed, nonCrit: fixed, expected: fixed },
              },
            });
            state.coverage.supported++;
          } else if (
            ["tune-break", "tune-rupture", "fusion-burst"].includes(ev.kind) ||
            (ev.kind === "custom" && ev.payload?.negativeStatusKind)
          ) {
            try {
              if (
                damage(
                  {
                    actorId: ev.actorId,
                    actionId: ev.actionId,
                    targetId: ev.targetId,
                    damageOwnerId: ev.actorId,
                    scalingOwnerId: ev.actorId,
                    triggeringActorId: ev.actorId,
                    contextEventKind: ev.kind,
                  },
                  ev,
                )
              ) {
                const dealt = emit(
                  "damage-dealt",
                  ev.actorId,
                  ev.actorId,
                  ev.targetId,
                  { damageOwnerId: ev.actorId },
                  ev.actionId,
                );
                fireStructuredTriggers(
                  "damage-dealt",
                  ev.actorId,
                  ev.actionId,
                  ev.targetId,
                  dealt,
                );
              }
            } catch (error) {
              diagnostic(
                "team-context-unsupported",
                String(error),
                undefined,
                ev.id,
              );
            }
          }
        }
        if (queued.event.kind === "damage-dealt")
          triggerCoordinated(queued.event.actorId, queued.event.targetId);
      }
    }
    expireRuntimeAt(to);
  };

  for (const action of input.scheduledActions ?? [])
    scheduleTeamAction(state, action);
  for (const event of input.externalEvents ?? [])
    enqueueTeamEvent(state, { event });
  advance(state.currentTimeSeconds);
  for (const [index, step] of (input.steps ?? []).entries()) {
    if (step.kind === "wait") {
      if (!Number.isFinite(step.seconds) || step.seconds < 0)
        diagnostic(
          "invalid-wait",
          "Wait must be finite and non-negative.",
          index,
        );
      else advance(state.currentTimeSeconds + step.seconds);
      continue;
    }
    if (step.kind === "switch") {
      const incoming = state.actorsById[step.toActorId],
        outgoing = state.actorsById[state.activeActorId];
      if (!incoming) {
        diagnostic(
          "invalid-switch-target",
          `${step.toActorId} is not in the team.`,
          index,
        );
        continue;
      }
      if (step.toActorId === state.activeActorId) {
        diagnostic(
          "invalid-switch-target",
          `${step.toActorId} is already active.`,
          index,
        );
        continue;
      }
      if (incoming.switchReadyAtSeconds > state.currentTimeSeconds + 1e-8) {
        diagnostic(
          "switch-cooldown",
          `${step.toActorId} cannot return before ${incoming.switchReadyAtSeconds}.`,
          index,
        );
        continue;
      }
      if (!outgoing) {
        diagnostic("unknown-team-actor", state.activeActorId, index);
        continue;
      }
      const concertoBefore = Object.values(outgoing.resources).find(
        (r) => r.semantic === "concerto-energy",
      )?.current;
      const left = emit(
        "switch-out",
        outgoing.actorId,
        outgoing.actorId,
        "target",
        input.trackEnergy
          ? { concertoBefore, incomingActorId: incoming.actorId }
          : undefined,
      );
      fireStructuredTriggers(
        "switch-out",
        outgoing.actorId,
        undefined,
        "target",
        left,
      );
      const handoffEffect = state.activeEffects.find(
        (e) => e.ownerId === outgoing.actorId && e.definition.useForHandoff,
      );
      const readiness = (
        outgoing.switchReadiness?.length
          ? outgoing.switchReadiness
          : [{ kind: "full-resource", semantic: "concerto-energy" } as const]
      ).find((rule) =>
        rule.kind === "full-resource"
          ? Object.values(outgoing.resources).some(
              (r) => r.semantic === rule.semantic && r.current === r.max,
            )
          : outgoing.states.includes(rule.stateId),
      );
      if (handoffEffect || readiness || input.handoffPolicy === "scripted") {
        const outroEvent = emit(
          "outro",
          outgoing.actorId,
          outgoing.actorId,
          "target",
          {
            incomingActorId: incoming.actorId,
            ...(input.trackEnergy
              ? {
                  concertoBefore,
                  assumedConcerto: !readiness && !handoffEffect,
                  ...(handoffEffect
                    ? { handoffEffect: handoffEffect.definition.source.label }
                    : {}),
                }
              : {}),
            structuredEffectIds: outgoing.runtime.outroEffects.map(
              (effect) => effect.definition.id,
            ),
          },
        );
        if (handoffEffect) {
          state.activeEffects = state.activeEffects.filter(
            (e) => e !== handoffEffect,
          );
          stateTransitions.push({
            ownerId: outgoing.actorId,
            timestamp: state.currentTimeSeconds,
            kind: "effect-consumed-handoff",
            detail: handoffEffect.definition.id,
          });
        } else if (readiness?.kind === "full-resource") {
          for (const r of Object.values(outgoing.resources))
            if (r.semantic === readiness.semantic) r.current = 0;
        } else if (
          !readiness &&
          input.trackEnergy &&
          input.handoffPolicy === "scripted"
        ) {
          // A forced handoff assumes and spends the missing Concerto.
          // Carry over only gains triggered by the Outro itself.
          for (const r of Object.values(outgoing.resources))
            if (r.semantic === "concerto-energy") r.current = 0;
        } else if (readiness?.consumeOnUse)
          outgoing.states = outgoing.states.filter(
            (s) => s !== readiness.stateId,
          );
        fireStructuredTriggers(
          "outro",
          outgoing.actorId,
          undefined,
          "target",
          outroEvent,
          incoming.actorId,
          outgoing.actorId,
        );
        if (input.trackEnergy && incoming.resources["resonance-energy"]) {
          const grants = handoffGains(outgoing.resonatorId);
          for (const { delay, amount, label } of grants)
            enqueueTeamEvent(state, {
              event: {
                kind: "resource-gained",
                id: outroEvent.id + "-energy-" + delay,
                ownerId: outgoing.actorId,
                actorId: incoming.actorId,
                targetId: "target",
                timestamp: state.currentTimeSeconds + delay,
              },
              refund: { recipient: incoming.actorId, amount, label },
            });
          // An immediate handoff is paid before the incoming Intro or cast.
          if (grants.some((g) => g.delay === 0))
            advance(state.currentTimeSeconds);
        }
      }
      outgoing.switchReadyAtSeconds =
        state.currentTimeSeconds + SWITCH_BACK_COOLDOWN_SECONDS;
      state.cooldowns[`switch-return:${outgoing.actorId}`] =
        outgoing.switchReadyAtSeconds;
      for (const effect of [...state.activeEffects]) {
        const life = effect.definition.lifecycle?.endOnSwitchOut;
        if (
          (life === "owner" && effect.ownerId === outgoing.actorId) ||
          (life === "affected-recipient" &&
            effect.affectedEntityIds?.includes(outgoing.actorId))
        ) {
          state.activeEffects = state.activeEffects.filter((e) => e !== effect);
          stateTransitions.push({
            timestamp: state.currentTimeSeconds,
            kind: "effect-expired-switch-out",
            detail: effect.definition.id,
            ownerId: effect.ownerId,
          });
        }
      }
      state.activeActorId = incoming.actorId;
      const entered = emit("switch-in", incoming.actorId, incoming.actorId);
      fireStructuredTriggers(
        "switch-in",
        incoming.actorId,
        undefined,
        "target",
        entered,
      );
      if ((readiness || handoffEffect) && input.handoffPolicy !== "scripted") {
        const candidates = discoverTeamIntroActions(incoming.runtime).filter(
          (action) =>
            !action.requiredForm ||
            action.requiredForm === incoming.currentForm,
        );

        const introEvent = emit(
          "intro",
          incoming.actorId,
          incoming.actorId,
          "target",
          { actionIds: candidates.map((action) => action.id) },
          candidates.length === 1 ? candidates[0].id : undefined,
        );
        if (candidates.length !== 1)
          diagnostic(
            "requirement-context-required",
            `Expected one valid structured Intro for ${incoming.actorId}; found ${candidates.length}.`,
            index,
          );
        else {
          const intro = candidates[0]!,
            resolved = resolveTeamActorAction(
              incoming.runtime,
              incoming.build,
              intro.id,
            );
          if (resolved.status === "unsupported")
            diagnostic(resolved.code, resolved.message, index);
          else {
            const before = resolveActionResourceTransaction(
              incoming.resources,
              resolved.action.resourceOperations ?? [],
              "before-action",
              incoming.sequence,
            );
            if (before.status === "rejected")
              diagnostic(
                "action-resource-rejected",
                `Intro resource transaction rejected for ${resolved.action.id}.`,
                index,
              );
            else {
              recordTransactions(incoming, resolved.action, before.audit);
              incoming.resources = Object.fromEntries(
                Object.entries(before.resources).map(([id, r]) => [
                  id,
                  { ...incoming.resources[id], ...r },
                ]),
              );
              fireStructuredTriggers(
                "intro",
                incoming.actorId,
                resolved.action.id,
                "target",
                introEvent,
              );
              const introStart = emit(
                "action-start",
                incoming.actorId,
                incoming.actorId,
                "target",
                { sourceEntityId: resolved.sourceEntityId },
                resolved.action.id,
              );
              fireStructuredTriggers(
                "action-start",
                incoming.actorId,
                resolved.action.id,
                "target",
                introStart,
              );
              const emitted: TeamEmittedAction = {
                actorId: incoming.actorId,
                actionId: resolved.action.id,
                targetId: "target",
                damageOwnerId: incoming.actorId,
                scalingOwnerId: incoming.actorId,
                triggeringActorId: outgoing.actorId,
                attribution: "direct",
                contextEventKind: "action-start",
              };
              recordActionOutcomes(emitted, introStart);
              scheduleTeamAction(state, emitted, { recordOutcomes: false });
              advance(state.currentTimeSeconds);
              const after = resolveActionResourceTransaction(
                incoming.resources,
                resolved.action.resourceOperations ?? [],
                "after-action",
                incoming.sequence,
              );
              if (after.status === "applied")
                incoming.resources = Object.fromEntries(
                  Object.entries(after.resources).map(([id, r]) => [
                    id,
                    { ...incoming.resources[id], ...r },
                  ]),
                );
              if (after.status === "applied")
                recordTransactions(incoming, resolved.action, after.audit);
              if (after.status === "applied" && input.trackEnergy)
                energyTransfers.push(
                  ...creditCast(state, incoming, resolved.action),
                );
            }
          }
        }
      }
      continue;
    }
    const actor = state.actorsById[step.actorId];
    if (!actor) {
      diagnostic("unknown-team-actor", step.actorId, index);
      continue;
    }
    if (step.actorId !== state.activeActorId) {
      diagnostic(
        "inactive-actor-action",
        `${step.actorId} cannot directly execute an on-field action.`,
        index,
      );
      continue;
    }
    // A blocked action deals no damage, but a scripted time slot still
    // elapses. Keep later effects, scenario events and DPS denominators aligned.
    const preserveWindow = () => {
      if (
        input.timingPolicy === "theoretical" &&
        step.durationOverrideSeconds !== undefined &&
        Number.isFinite(step.durationOverrideSeconds) &&
        step.durationOverrideSeconds > 0
      )
        advance(state.currentTimeSeconds + step.durationOverrideSeconds);
    };
    const stepEvent = emit(
      "rotation-step-start",
      actor.actorId,
      actor.actorId,
      step.targetId ?? "target",
      undefined,
      step.actionId,
    );
    fireStructuredTriggers(
      "rotation-step-start",
      actor.actorId,
      step.actionId,
      step.targetId ?? "target",
      stepEvent,
    );
    const resolution = resolveTeamActorAction(
      actor.runtime,
      actor.build,
      step.actionId,
    );
    if (resolution.status === "unsupported") {
      diagnostic(resolution.code, resolution.message, index);
      preserveWindow();
      continue;
    }
    const targetId = step.targetId ?? "target",
      replacement = resolveUniversalActionReplacement(
        resolution.action,
        actor.actions,
        state.activeEffects,
        teamCombatContext(state, {
          actorId: actor.actorId,
          ownerId: actor.actorId,
          targetId,
          panelStats: actor.finalStats,
          actionId: resolution.action.id,
          damageType:
            resolution.action.damageType === "tuneRupture"
              ? undefined
              : resolution.action.damageType,
        }),
        actor.sequence,
        ownerSequences,
        Object.keys(state.actorsById),
      );
    if (replacement.status === "unsupported") {
      diagnostic(
        replacement.code as TeamDiagnosticCode,
        replacement.message,
        index,
      );
      preserveWindow();
      continue;
    }
    const replacementResolution = resolveTeamActorAction(
      actor.runtime,
      actor.build,
      replacement.action.id,
    );
    if (replacementResolution.status === "unsupported") {
      diagnostic(
        replacementResolution.code,
        replacementResolution.message,
        index,
      );
      preserveWindow();
      continue;
    }
    const action = replacementResolution.action;
    const crimson = input.trackEnergy
      ? crimsonAtCast(state, actor, action)
      : undefined;
    if (action.requiredForm && actor.currentForm !== action.requiredForm) {
      diagnostic(
        "requirement-context-required",
        `${action.id} requires form ${action.requiredForm}; current form is ${actor.currentForm ?? "unknown"}.`,
        index,
      );
      preserveWindow();
      continue;
    }
    if (action.requiredState?.length) {
      diagnostic(
        "requirement-context-required",
        `${action.id} has legacy requirements that Team Engine cannot prove.`,
        index,
      );
      preserveWindow();
      continue;
    }
    const cooldownKey = `action:${actor.actorId}:${action.id}`;
    if (
      (state.cooldowns[cooldownKey] ?? -Infinity) >
      state.currentTimeSeconds + 1e-8
    ) {
      diagnostic(
        "action-cooldown",
        `${action.id} is unavailable until ${state.cooldowns[cooldownKey]}.`,
        index,
      );
      preserveWindow();
      continue;
    }
    const before = resolveActionResourceTransaction(
      actor.resources,
      action.resourceOperations ?? [],
      "before-action",
      actor.sequence,
    );
    const cost = input.trackEnergy
      ? liberationCost(actor.resonatorId)
      : undefined;
    if (cost?.action === action.id && actor.resources["resonance-energy"]) {
      liberations.push({
        actorId: actor.actorId,
        actionId: action.id,
        timestamp: state.currentTimeSeconds,
        available: actor.resources["resonance-energy"].current,
        cost: cost.cost,
        paid: before.status === "applied",
        position: energyTransfers.length,
      });
    }
    if (before.status === "rejected") {
      const resource = actor.resources[before.resourceId];
      diagnostic(
        "action-resource-rejected",
        `Before-action resource transaction rejected for ${action.id}: ${before.diagnostic}.`,
        index,
        undefined,
        resource && before.diagnostic === "insufficient-action-resource"
          ? {
              actorId: actor.actorId,
              actionId: action.id,
              resourceId: before.resourceId,
              semantic: resource.semantic,
              current: resource.current,
              needed: (action.resourceOperations ?? [])
                .filter(
                  (op) =>
                    op.stage === "before-action" &&
                    op.resourceId === before.resourceId &&
                    op.operation === "consume",
                )
                .reduce(
                  (sum, op) =>
                    sum +
                    (op.requireFull
                      ? resource.max
                      : resourceCostAtSequence(op, actor.sequence)),
                  0,
                ),
            }
          : undefined,
      );
      preserveWindow();
      continue;
    }
    recordTransactions(actor, action, before.audit);
    actor.resources = Object.fromEntries(
      Object.entries(before.resources).map(([id, r]) => [
        id,
        { ...actor.resources[id], ...r },
      ]),
    );
    if (input.handoffPolicy === "scripted" && action.talent === "introSkill") {
      const intro = emit(
        "intro",
        actor.actorId,
        actor.actorId,
        targetId,
        { actionIds: [action.id] },
        action.id,
      );
      fireStructuredTriggers(
        "intro",
        actor.actorId,
        action.id,
        targetId,
        intro,
      );
    }
    const start = emit(
      "action-start",
      actor.actorId,
      actor.actorId,
      targetId,
      { sourceEntityId: replacementResolution.sourceEntityId },
      action.id,
    );
    if (step.followUpOffsets)
      start.followUpAt = Object.fromEntries(
        Object.entries(step.followUpOffsets).map(([id, t]) => [
          id,
          start.timestamp + t,
        ]),
      );
    fireStructuredTriggers(
      "action-start",
      actor.actorId,
      action.id,
      targetId,
      start,
    );
    if (action.cooldownSeconds !== undefined)
      state.cooldowns[cooldownKey] =
        state.currentTimeSeconds + action.cooldownSeconds;
    const emitted: TeamEmittedAction = {
      actorId: actor.actorId,
      actionId: action.id,
      targetId,
      damageOwnerId: actor.actorId,
      scalingOwnerId: actor.actorId,
      triggeringActorId: actor.actorId,
      attribution: "direct",
      contextEventKind: "action-start",
    };
    recordActionOutcomes(emitted, start);
    scheduleTeamAction(state, emitted, {
      recordOutcomes: false,
      hitOffsets: step.hitOffsets,
      hitOrder: step.hitOrder,
      followUpOffsets: step.followUpOffsets,
      theoreticalDuration:
        input.timingPolicy === "theoretical"
          ? step.durationOverrideSeconds
          : undefined,
    });
    const verified = action.castDurationSeconds.value,
      duration = step.durationOverrideSeconds ?? verified;
    if (duration === null || duration === undefined) {
      diagnostic(
        "timing-required",
        `Action ${action.id} requires an explicit duration.`,
        index,
        start.id,
      );
      timingComplete = false;
      advance(state.currentTimeSeconds);
    } else if (!Number.isFinite(duration) || duration < 0) {
      diagnostic(
        "timing-required",
        `${step.durationOverrideSeconds !== undefined ? "Manual duration override" : "Verified duration"} for ${action.id} must be finite and non-negative.`,
        index,
        start.id,
      );
      timingComplete = false;
      advance(state.currentTimeSeconds);
    } else {
      if (step.durationOverrideSeconds !== undefined)
        stateTransitions.push({
          timestamp: state.currentTimeSeconds,
          kind: "duration-override",
          detail: `${action.id}:${step.durationOverrideSeconds}`,
          eventId: start.id,
          ownerId: actor.actorId,
        });
      advance(state.currentTimeSeconds + duration);
    }
    const ended = emit(
      "action-end",
      actor.actorId,
      actor.actorId,
      targetId,
      undefined,
      action.id,
    );
    if (
      action.talent === "echoSkill" &&
      !state.eventQueue.some(
        (q) =>
          q.event.kind === "echo-skill" &&
          q.event.actorId === actor.actorId &&
          Math.abs(state.currentTimeSeconds - q.event.timestamp) < 0.001,
      )
    ) {
      const echo = emit(
        "echo-skill",
        actor.actorId,
        actor.actorId,
        targetId,
        { noDamage: true },
        action.id,
      );
      fireStructuredTriggers(
        "echo-skill",
        actor.actorId,
        action.id,
        targetId,
        echo,
      );
    }
    const springReady =
      actor.resonatorId === "suisui" &&
      state.activeEffects.some(
        (e) =>
          e.ownerId === actor.actorId &&
          e.definition.id === "lab-suisui-spring",
      );
    fireStructuredTriggers(
      "action-end",
      actor.actorId,
      action.id,
      targetId,
      ended,
    );
    const after = resolveActionResourceTransaction(
      actor.resources,
      action.resourceOperations ?? [],
      "after-action",
      actor.sequence,
    );
    if (after.status === "applied")
      actor.resources = Object.fromEntries(
        Object.entries(after.resources).map(([id, r]) => [
          id,
          { ...actor.resources[id], ...r },
        ]),
      );
    if (after.status === "applied")
      recordTransactions(actor, action, after.audit);
    if (after.status === "applied" && input.trackEnergy)
      energyTransfers.push(
        ...creditCast(state, actor, action, springReady, crimson),
      );
    if (after.status === "rejected")
      diagnostic(
        "action-resource-rejected",
        `After-action transaction rejected for ${action.id}: ${after.diagnostic}.`,
        index,
      );
  }
  advance(state.currentTimeSeconds);
  const damageByActorId: Record<string, DamageAmounts> = {};
  for (const e of damageEvents)
    if (e.damage.status === "supported")
      damageByActorId[e.damageOwnerId] = add(
        damageByActorId[e.damageOwnerId] ?? zero(),
        e.damage.total,
      );
  const totalResolvedDamage = Object.values(damageByActorId).reduce(
    add,
    zero(),
  );
  return {
    currentTimeSeconds: state.currentTimeSeconds,
    resolvedDurationSeconds: timingComplete
      ? state.currentTimeSeconds - startTimeSeconds
      : undefined,
    activeActorId: state.activeActorId,
    actorsById: state.actorsById,
    targetsById: state.targetsById,
    activeEffects: state.activeEffects,
    eventLog,
    damageEvents,
    healingEvents,
    shieldEvents,
    stateTransitions,
    diagnostics: state.diagnostics,
    coverage: state.coverage,
    partial: state.diagnostics.length > 0,
    ...(input.trackEnergy ? { energyTransfers, liberations } : {}),
    totalResolvedDamage,
    damageByActorId,
    finalState: state,
  };
}

export function setTeamTargetStatus(
  state: TeamState,
  targetId: string,
  statusId: string,
  status: ActiveStatus,
): void {
  const target = state.targetsById[targetId] ?? emptyTarget();
  state.targetsById[targetId] = {
    ...target,
    statuses: { ...target.statuses, [statusId]: status },
  };
}
export function applyTeamTargetStatus(
  state: TeamState,
  targetId: string,
  definition: StatusDefinition,
  ownerActorId: string,
  timestamp: number,
  stacks = 1,
): void {
  if (!state.actorsById[ownerActorId]) {
    state.diagnostics.push({
      code: "unbound-runtime-owner",
      message: `Status owner ${ownerActorId} is not in the team.`,
    });
    return;
  }
  const target = state.targetsById[targetId] ?? emptyTarget(),
    key = `${definition.id}::${ownerActorId}`,
    current = target.statuses[key];
  state.targetsById[targetId] = {
    ...target,
    statuses: {
      ...target.statuses,
      [key]: {
        definition,
        sourceOwnerId: ownerActorId,
        stacks: Math.min(definition.maxStacks, (current?.stacks ?? 0) + stacks),
        expiresAt:
          definition.durationSeconds === undefined
            ? undefined
            : timestamp + definition.durationSeconds,
      },
    },
  };
}
export function cloneTeamState(state: TeamState): TeamState {
  return {
    ...state,
    actorsById: Object.fromEntries(
      Object.entries(state.actorsById).map(([id, actor]) => [
        id,
        {
          ...actor,
          resources: Object.fromEntries(
            Object.entries(actor.resources).map(([resourceId, resource]) => [
              resourceId,
              { ...resource },
            ]),
          ),
          states: [...actor.states],
        },
      ]),
    ),
    targetsById: structuredClone(state.targetsById),
    activeEffects: state.activeEffects.map((effect) => ({
      ...effect,
      affectedEntityIds: effect.affectedEntityIds
        ? [...effect.affectedEntityIds]
        : undefined,
    })),
    cooldowns: { ...state.cooldowns },
    eventQueue: state.eventQueue.map((item) => ({
      event: {
        ...item.event,
        payload: item.event.payload ? { ...item.event.payload } : undefined,
      },
      ...(item.refund ? { refund: { ...item.refund } } : {}),
      ...(item.resolvedHit ? { resolvedHit: true } : {}),
      execute: item.execute ? { ...item.execute } : undefined,
      hitIndex: item.hitIndex,
      recordOutcomes: item.recordOutcomes,
    })),
    queuedEventSerial: state.queuedEventSerial,
    diagnostics: [],
    coverage: { supported: 0, unsupported: 0 },
  };
}
export function simulateTeamContinuation(
  finalState: TeamState,
  steps: readonly TeamRotationStep[],
  target: DamageTarget,
): TeamSimulationResult {
  return simulateTeam({
    actors: [],
    activeActorId: finalState.activeActorId,
    target,
    steps,
    initialState: finalState,
  });
}
