import {
  evaluatePredicate,
  evaluateValueExpression,
  type CombatContext,
  type ResourceView,
} from "./combat-context";
import type {
  ActiveEffectInstance,
  CombatEventKind,
  CooldownDefinition,
  EffectDefinition,
  EffectLifecycle,
  SnapshotPolicy,
  StatusDefinition,
  TriggerDefinition,
  TriggerOperation,
} from "./effect-models";

export interface CombatEvent {
  id: string;
  timestamp: number;
  kind: CombatEventKind;
  ownerId: string;
  actorId: string;
  targetId: string;
  sourceId?: string;
  sourceEntityId?: string;
  triggeringActorId?: string;
  actionId?: string;
  element?: string;
  external?: boolean;
  originEventId?: string;
  depth?: number;
  occurrence?: string;
  /** Landing from an earlier cast, before the next cast at this instant. */
  incomingHit?: boolean;
  /** Timing of an explicit child action from the same animation, in the current clock. */
  followUpAt?: Readonly<Record<string, number>>;
  fieldInstance?: { effectId: string; startedAt: number };
  hitIndex?: number;
  payload?: Readonly<Record<string, unknown>>;
}
export interface ActiveRuntimeEffect extends ActiveEffectInstance {
  activatedAt: number;
  expiresAt?: number;
  stackExpirations?: readonly number[];
  extensionCount?: number;
}
export interface ActorState {
  hp?: number;
  maxHp?: number;
  shield?: number;
  onField?: boolean;
  form?: string;
  namedStates: readonly string[];
  resources: Readonly<Record<string, ResourceView>>;
}
export interface ActiveStatus {
  /** Stable while this instance is present, even if a different ally adds a stack. */
  clockId?: string;
  stackExpirations?: readonly number[];
  stacks: number;
  expiresAt?: number;
  definition: StatusDefinition;
  sourceOwnerId: string;
}
export interface TargetState {
  hp?: number;
  maxHp?: number;
  shield?: number;
  statuses: Readonly<Record<string, ActiveStatus>>;
  marks: Readonly<Record<string, number>>;
}
export interface CombatState {
  time: number;
  actors: Readonly<Record<string, ActorState>>;
  targets: Readonly<Record<string, TargetState>>;
  activeEffects: readonly ActiveRuntimeEffect[];
  cooldowns: Readonly<Record<string, number>>;
  triggerCounters: Readonly<Record<string, number>>;
  registries: Readonly<Record<string, readonly string[]>>;
}
export interface StateDiagnostic {
  code: string;
  message: string;
  eventId?: string;
  triggerId?: string;
}
export interface StateTransition {
  appliedCount?: number;
  resourceChange?: {
    before: number;
    after: number;
    source: string;
    triggeringActorId: string;
    element?: string;
    actionId?: string;
  };
  resourceGain?: {
    before: number;
    after: number;
    requested: number;
    source: string;
  };

  timestamp: number;
  kind: string;
  detail: string;
  eventId?: string;
  ownerId?: string;
  targetId?: string;
}
export interface StateResult {
  state: CombatState;
  emittedEvents: readonly CombatEvent[];
  transitions: readonly StateTransition[];
  diagnostics: readonly StateDiagnostic[];
}
export interface StateEngineRuntimeOptions {
  notifyStatusListeners?: boolean;
  statusStorageKey?: (
    statusId: string,
    ownerId: string,
    targetId: string,
  ) => string;
}

export function pulseStillActive(
  event: CombatEvent,
  effects: readonly ActiveEffectInstance[],
) {
  const field = event.fieldInstance;
  return (
    !field ||
    effects.some(
      (e) =>
        e.ownerId === event.ownerId &&
        e.definition.id === field.effectId &&
        ((e as ActiveRuntimeEffect).activatedAt ?? e.startTimeSeconds) ===
          field.startedAt,
    )
  );
}

function stackLimit(
  state: CombatState,
  definition: StatusDefinition,
  sourceId = definition.id,
) {
  const caps = new Map<string, number>();
  for (const effect of state.activeEffects) {
    const change = effect.definition.lifecycle?.statusLimit;
    if (change?.ids.includes(sourceId))
      caps.set(effect.definition.id, change.extra);
  }
  return definition.maxStacks + [...caps.values()].reduce((a, b) => a + b, 0);
}

export const emptyCombatState = (
  actors: Readonly<Record<string, Partial<ActorState>>> = {},
  targets: readonly string[] = [],
): CombatState => ({
  time: 0,
  actors: Object.fromEntries(
    Object.entries(actors).map(([id, a]) => [
      id,
      { namedStates: [], resources: {}, ...a },
    ]),
  ),
  targets: Object.fromEntries(
    targets.map((id) => [id, { statuses: {}, marks: {} }]),
  ),
  activeEffects: [],
  cooldowns: {},
  triggerCounters: {},
  registries: {},
});

export function cooldownKey(
  def: CooldownDefinition | string,
  event: CombatEvent,
  triggerId: string,
  legacyCustomKey?: string,
): string | undefined {
  def =
    typeof def === "string"
      ? {
          scope: def as CooldownDefinition["scope"],
          seconds: 0,
          customKey: legacyCustomKey,
        }
      : def;
  const suffix =
    def.scope === "custom" ? def.customKey : `${def.scope}:${triggerId}`;
  if (!suffix) return;
  switch (def.scope) {
    case "global":
      return `global:${triggerId}`;
    case "owner":
      return `owner:${event.ownerId}:${triggerId}`;
    case "source":
      return event.sourceId && `source:${event.sourceId}:${triggerId}`;
    case "action":
      return event.actionId && `action:${event.actionId}:${triggerId}`;
    case "target":
      return `target:${event.targetId}:${triggerId}`;
    case "action-target":
      return (
        event.actionId &&
        `action-target:${event.actionId}:${event.targetId}:${triggerId}`
      );
    case "source-target":
      return (
        event.sourceId &&
        `source-target:${event.sourceId}:${event.targetId}:${triggerId}`
      );
    case "element":
      return event.element && `element:${event.element}:${triggerId}`;
    case "custom":
      return `custom:${def.customKey}`;
  }
}
export function triggerCounterKey(
  trigger: TriggerDefinition,
  event: CombatEvent,
  sourceEffectId: string,
): string {
  const key = trigger.counterGroup ?? trigger.id;
  switch (trigger.triggerCountScope ?? "owner") {
    case "global":
      return `global:${sourceEffectId}:${key}`;
    case "owner":
      return `owner:${event.ownerId}:${sourceEffectId}:${key}`;
    case "actor":
      return `actor:${event.ownerId}:${event.actorId}:${sourceEffectId}:${key}`;
    case "target":
      return `target:${event.targetId}:${sourceEffectId}:${key}`;
    case "owner-target":
      return `owner-target:${event.ownerId}:${event.targetId}:${sourceEffectId}:${key}`;
    case "instance":
      return `instance:${event.ownerId}:${sourceEffectId}:${key}`;
  }
}
export function applyResource(
  view: ResourceView,
  operation:
    "gain" | "consume" | "set" | "set-max" | "consume-all" | "consume-up-to",
  amount?: number,
): ResourceView {
  if (
    !Number.isFinite(view.current) ||
    !Number.isFinite(view.max) ||
    view.max <= 0 ||
    view.current < 0 ||
    view.current > view.max
  )
    throw new Error("invalid-resource-state");
  const needsAmount = !["set-max", "consume-all"].includes(operation);
  if (needsAmount && amount === undefined)
    throw new Error("missing-resource-amount");
  if (amount !== undefined && (!Number.isFinite(amount) || amount < 0))
    throw new Error("invalid-resource-amount");
  let current = view.current;
  switch (operation) {
    case "gain":
      current += amount!;
      break;
    case "consume":
      current -= amount!;
      break;
    case "set":
      current = amount!;
      break;
    case "set-max":
      current = view.max;
      break;
    case "consume-all":
      current = 0;
      break;
    case "consume-up-to":
      current -= Math.min(current, amount!);
      break;
  }
  return { current: Math.min(view.max, Math.max(0, current)), max: view.max };
}

export function advanceState(input: CombatState, time: number): StateResult {
  if (!Number.isFinite(time) || time < input.time)
    throw new Error("invalid-state-time");
  const transitions: StateTransition[] = [];
  const effects: ActiveRuntimeEffect[] = [];
  for (const effect of input.activeEffects) {
    if (effect.stackExpirations) {
      const remaining = effect.stackExpirations.filter((x) => x > time);
      if (remaining.length !== effect.stackExpirations.length)
        transitions.push({
          timestamp: time,
          kind: "stacks-expired",
          detail: effect.definition.id,
          ownerId: effect.ownerId,
        });
      effects.push({
        ...effect,
        stackExpirations: remaining,
        stacks: remaining.length,
      });
      continue;
    }
    if (effect.expiresAt !== undefined && effect.expiresAt <= time) {
      transitions.push({
        timestamp: effect.expiresAt,
        kind: "effect-expired",
        detail: effect.definition.id,
        ownerId: effect.ownerId,
      });
      continue;
    }
    effects.push(effect);
  }
  const targets = Object.fromEntries(
    Object.entries(input.targets).map(([id, target]) => {
      const statuses = { ...target.statuses };
      for (const [statusId, status] of Object.entries(statuses)) {
        if (status.stackExpirations) {
          const remain = status.stackExpirations.filter((t) => t > time);
          if (remain.length !== status.stacks) {
            if (remain.length)
              statuses[statusId] = {
                ...status,
                stackExpirations: remain,
                stacks: remain.length,
              };
            else delete statuses[statusId];
            transitions.push({
              timestamp: status.stackExpirations[0],
              kind: remain.length ? "status-reduced" : "status-expired",
              detail: status.definition.id,
              targetId: id,
              ownerId: status.sourceOwnerId,
            });
          }
          continue;
        }
        if (status.expiresAt !== undefined && status.expiresAt <= time) {
          const life = status.definition.durationSeconds;
          if (status.definition.decay && life && life > 0) {
            const count = Math.floor((time - status.expiresAt) / life) + 1;
            if (count < status.stacks) {
              statuses[statusId] = {
                ...status,
                stacks: status.stacks - count,
                expiresAt: status.expiresAt + count * life,
              };
              transitions.push({
                timestamp: status.expiresAt,
                kind: "status-reduced",
                detail: status.definition.id,
                targetId: id,
                ownerId: status.sourceOwnerId,
              });
              continue;
            }
          }
          delete statuses[statusId];
          transitions.push({
            timestamp: status.expiresAt,
            kind: "status-expired",
            detail: status.definition.id,
            targetId: id,
          });
        }
      }
      return [id, { ...target, statuses }];
    }),
  );
  return {
    state: {
      ...input,
      time,
      activeEffects: effects,
      targets,
      cooldowns: Object.fromEntries(
        Object.entries(input.cooldowns).filter(([, v]) => v > time),
      ),
    },
    emittedEvents: [],
    transitions,
    diagnostics: [],
  };
}

function targetStatusStacks(
  target: TargetState | undefined,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const status of Object.values(target?.statuses ?? {}))
    result[status.definition.id] = Math.max(
      result[status.definition.id] ?? 0,
      status.stacks,
    );
  return result;
}

export function processEvent(
  input: CombatState,
  event: CombatEvent,
  definitions: readonly EffectDefinition[],
  baseContext: Omit<
    CombatContext,
    "timestamp" | "actorId" | "ownerId" | "targetId"
  >,
  options: StateEngineRuntimeOptions = {},
): StateResult {
  const advanced = advanceState(input, event.timestamp);
  const eventState = advanced.state;
  let state = eventState;
  const transitions = [...advanced.transitions],
    diagnostics: StateDiagnostic[] = [],
    emittedEvents: CombatEvent[] = [];
  const definitionsById = new Map<string, EffectDefinition>();
  const statusesById = new Map<string, StatusDefinition>();
  for (const d of definitions) {
    if (definitionsById.has(d.id))
      diagnostics.push({
        code: "duplicate-effect-definition",
        message: `Duplicate effect definition ${d.id}.`,
        eventId: event.id,
      });
    else definitionsById.set(d.id, d);
    for (const s of d.statuses ?? [])
      if (statusesById.has(s.id))
        diagnostics.push({
          code: "duplicate-status-definition",
          message: `Duplicate status definition ${s.id}.`,
          eventId: event.id,
        });
      else statusesById.set(s.id, s);
  }
  const snapshotActor = eventState.actors[event.actorId],
    snapshotOwner = eventState.actors[event.ownerId],
    snapshotTarget = eventState.targets[event.targetId];
  const contextForState = (current: CombatState): CombatContext => {
    const ownedEffects = current.activeEffects.filter(
      (e) => e.ownerId === event.ownerId,
    );
    return {
      ...baseContext,
      ownerResonanceMode:
        baseContext.ownerResonanceMode ??
        (event.actorId === event.ownerId
          ? baseContext.resonanceMode
          : undefined),
      timestamp: event.timestamp,
      actorId: event.actorId,
      ownerId: event.ownerId,
      targetId: event.targetId,
      sourceId: event.sourceId,
      sourceEntityId: event.sourceEntityId,
      triggeringActorId: event.triggeringActorId,
      damageOwnerId: event.payload?.damageOwnerId as string | undefined,
      scalingOwnerId: event.payload?.scalingOwnerId as string | undefined,
      actionId: event.actionId,
      eventKind: event.kind,
      eventSourceId: event.sourceId,
      eventTargetId: event.targetId,
      actorHpRatio:
        snapshotActor?.hp !== undefined && snapshotActor.maxHp
          ? snapshotActor.hp / snapshotActor.maxHp
          : undefined,
      targetHpRatio:
        snapshotTarget?.hp !== undefined && snapshotTarget.maxHp
          ? snapshotTarget.hp / snapshotTarget.maxHp
          : undefined,
      onField: snapshotActor?.onField,
      ownerOnField: snapshotOwner?.onField,
      shieldActive: (snapshotActor?.shield ?? 0) > 0,
      form: snapshotActor?.form,
      states: snapshotActor?.namedStates,
      resources: snapshotOwner?.resources,
      targetStatuses: targetStatusStacks(snapshotTarget),
      activeEffectIds: ownedEffects.map((e) => e.definition.id),
      activeEffectStacks: Object.fromEntries(
        ownedEffects.map((e) => [
          e.definition.id,
          e.definition.lifecycle?.stacks ? (e.stacks ?? 0) : 1,
        ]),
      ),
    };
  };
  for (const sourceDefinition of definitions)
    for (const trigger of sourceDefinition.triggers ?? []) {
      if (trigger.event !== event.kind) continue;
      if (
        trigger.requiresDamageEvent &&
        (event.payload?.noDamage || event.payload?.applicationOnly)
      )
        continue;
      if (trigger.otherActorOnly && event.actorId === event.ownerId) continue;
      if (
        trigger.requiresParty !== undefined &&
        trigger.requiresParty !== Object.keys(eventState.actors).length > 1
      )
        continue;
      if (trigger.hitIndex !== undefined && trigger.hitIndex !== event.hitIndex)
        continue;
      if (trigger.externalContextRequired && !event.external) {
        diagnostics.push({
          code: "external-trigger-context-required",
          message: `${trigger.id} requires an external event.`,
          eventId: event.id,
          triggerId: trigger.id,
        });
        continue;
      }
      const context = contextForState(state);
      const predicates = (trigger.predicates ?? []).map((p) =>
        evaluatePredicate(p, context),
      );
      if (predicates.some((p) => p.status === "unsupported")) {
        diagnostics.push({
          code: "unresolved-condition",
          message: `Predicate context missing for ${trigger.id}.`,
          eventId: event.id,
          triggerId: trigger.id,
        });
        continue;
      }
      if (predicates.some((p) => p.status === "ignored")) continue;
      const counterKey = triggerCounterKey(trigger, event, sourceDefinition.id),
        count = state.triggerCounters[counterKey] ?? 0;
      if (count >= (trigger.maxTriggers ?? Infinity)) continue;
      const key =
        trigger.cooldown &&
        cooldownKey(
          trigger.cooldown,
          event.element || !context.element
            ? event
            : { ...event, element: context.element },
          `${sourceDefinition.id}:${trigger.id}`,
        );
      if (
        trigger.cooldown &&
        (!Number.isFinite(trigger.cooldown.seconds) ||
          trigger.cooldown.seconds < 0)
      ) {
        diagnostics.push({
          code: "invalid-cooldown",
          message: `Invalid cooldown for ${trigger.id}.`,
          eventId: event.id,
          triggerId: trigger.id,
        });
        continue;
      }
      if (trigger.cooldown && !key) {
        diagnostics.push({
          code: "cooldown-context-required",
          message: `Cannot build cooldown key for ${trigger.id}.`,
          eventId: event.id,
          triggerId: trigger.id,
        });
        continue;
      }
      if (key && trigger.cooldown && state.cooldowns[key] !== undefined) {
        const { seconds, whileActive } = trigger.cooldown;
        const effective =
          whileActive && context.activeEffectIds?.includes(whileActive.effectId)
            ? whileActive.seconds
            : seconds;
        if (!Number.isFinite(effective) || effective < 0) {
          diagnostics.push({
            code: "invalid-cooldown",
            message: "Invalid active cooldown for " + trigger.id + ".",
            eventId: event.id,
            triggerId: trigger.id,
          });
          continue;
        }
        // The stored instant is always based on the ordinary interval. This
        // preserves a shared clock through both activation and expiration.
        if (
          state.cooldowns[key]! - seconds + effective >
          event.timestamp + 1e-10
        )
          continue;
      }
      const operationEvent =
        trigger.operationOwner === "definition-source"
          ? { ...event, ownerId: sourceDefinition.source.id }
          : event;
      for (const op of trigger.operations) {
        const result = applyOperation(
          state,
          operationEvent,
          definitionsById,
          statusesById,
          op,
          context,
          sourceDefinition,
          options,
          emittedEvents.length,
        );
        state = result.state;
        transitions.push(...result.transitions);
        emittedEvents.push(...result.events);
        // Notify listeners only after the operation has actually changed a target.
        // A pre-authored application (e.g. Hiyuki) already is this event.
        if (
          op.kind === "apply-status" &&
          event.kind !== "status-applied" &&
          result.transitions.some((t) => t.kind === "apply-status") &&
          (options.notifyStatusListeners ||
            definitions.some((d) =>
              d.triggers?.some((t) => t.event === "status-applied"),
            ))
        ) {
          const id =
            event.id + ":applied:" + op.statusId + ":" + emittedEvents.length;
          const converted = result.events.filter(
            (e) =>
              e.kind === "status-tick" && e.payload?.actualStacks !== undefined,
          ).length;
          emittedEvents.push({
            id,
            kind: "status-applied",
            timestamp: event.timestamp,
            ownerId: operationEvent.ownerId,
            actorId: operationEvent.ownerId,
            targetId: op.targetId ?? event.targetId,
            sourceId: op.statusId,
            actionId: event.actionId,
            incomingHit: event.incomingHit,
            originEventId: event.id,
            depth: (event.depth ?? 0) + 1,
            occurrence: id,
            payload: {
              noDamage: true,
              appliedCount:
                result.transitions.find((t) => t.kind === "apply-status")
                  ?.appliedCount ?? 1,
              ...(converted ? { converted } : {}),
            },
          });
        }
        diagnostics.push(...result.diagnostics);
      }
      state = {
        ...state,
        triggerCounters: { ...state.triggerCounters, [counterKey]: count + 1 },
        cooldowns: key
          ? {
              ...state.cooldowns,
              [key]: event.timestamp + trigger.cooldown!.seconds,
            }
          : state.cooldowns,
      };
    }
  return { state, emittedEvents, transitions, diagnostics };
}

function effectExpiration(
  lifecycle: EffectLifecycle | undefined,
  time: number,
): number | undefined {
  if (!lifecycle) return;
  return lifecycle.duration.kind === "fixed"
    ? time + lifecycle.duration.seconds
    : undefined;
}
function applyOperation(
  state: CombatState,
  event: CombatEvent,
  definitions: ReadonlyMap<string, EffectDefinition>,
  statuses: ReadonlyMap<string, StatusDefinition>,
  op: TriggerOperation,
  context: CombatContext,
  sourceDefinition: EffectDefinition,
  options: StateEngineRuntimeOptions,
  emissionIndex: number,
): {
  state: CombatState;
  events: CombatEvent[];
  transitions: StateTransition[];
  diagnostics: StateDiagnostic[];
} {
  const transitions: StateTransition[] = [],
    events: CombatEvent[] = [],
    diagnostics: StateDiagnostic[] = [];
  const owned = (e: ActiveRuntimeEffect) => e.ownerId === event.ownerId;
  if (op.kind === "activate-effect" || op.kind === "refresh-effect") {
    const definition = definitions.get(op.effectId);
    if (!definition) {
      diagnostics.push({
        code: "effect-definition-not-found",
        message: op.effectId,
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    const life = definition.lifecycle;
    if (
      life?.duration.kind === "fixed" &&
      (!Number.isFinite(life.duration.seconds) || life.duration.seconds < 0)
    ) {
      diagnostics.push({
        code: "invalid-duration",
        message: definition.id,
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    const parent =
      life?.withinEffect &&
      state.activeEffects.find(
        (e) => owned(e) && e.definition.id === life.withinEffect,
      );
    if (life?.withinEffect && !parent)
      return { state, events, transitions, diagnostics };
    const end = effectExpiration(life, event.timestamp);
    const expires =
      parent && parent.expiresAt !== undefined
        ? Math.min(parent.expiresAt, end ?? Infinity)
        : end;
    const matches = state.activeEffects.filter(
      (e) =>
        owned(e) &&
        (!life?.bindTriggeringActor ||
          e.affectedEntityIds?.includes(event.actorId)) &&
        (e.definition.id === definition.id ||
          (life?.uniqueness === "same-name" &&
            e.definition.label === definition.label)),
    );
    const existing = matches[0];
    if (existing) {
      if (
        life?.uniqueness === "reject-duplicate" ||
        life?.refresh === "no-refresh"
      )
        return { state, events, transitions, diagnostics };
      const below = (existing.stacks ?? 0) < (life?.stacks?.max ?? Infinity);
      if (
        (life?.refresh === "reset-only-below-max-stacks" && !below) ||
        (life?.refresh === "no-reset-at-max-stacks" && !below)
      )
        return { state, events, transitions, diagnostics };
      const expiresAt = expires;
      state = {
        ...state,
        activeEffects: state.activeEffects.map((e) =>
          e === existing ? { ...e, expiresAt } : e,
        ),
      };
      transitions.push({
        timestamp: event.timestamp,
        kind: "effect-refreshed",
        detail: definition.id,
        eventId: event.id,
        ownerId: event.ownerId,
      });
      return { state, events, transitions, diagnostics };
    }
    let active = state.activeEffects;
    if (life?.exclusiveGroup)
      active = active.filter(
        (e) =>
          !owned(e) ||
          e.definition.lifecycle?.exclusiveGroup !== life.exclusiveGroup,
      );
    if (life?.uniqueness === "replace-existing")
      active = active.filter(
        (e) => !owned(e) || e.definition.id !== definition.id,
      );
    const instance: ActiveRuntimeEffect = {
      id: `${definition.id}:${event.ownerId}:${event.id}`,
      ...(life?.bindTriggeringActor
        ? { affectedEntityIds: [event.actorId] }
        : {}),
      definition,
      ownerId: event.ownerId,
      sourceId: event.sourceId,
      stacks: life?.stacks?.initial ?? 0,
      activatedAt: event.timestamp,
      expiresAt:
        life?.stacks?.kind === "independent-expirations" ? undefined : expires,
      stackExpirations:
        life?.stacks?.kind === "independent-expirations" ? [] : undefined,
      extensionCount: 0,
    };
    state = { ...state, activeEffects: [...active, instance] };
    transitions.push({
      timestamp: event.timestamp,
      kind: "effect-activated",
      detail: definition.id,
      eventId: event.id,
      ownerId: event.ownerId,
    });
  } else if (op.kind === "expire-effect") {
    const before = state.activeEffects.length;
    state = {
      ...state,
      activeEffects: state.activeEffects.filter(
        (e) => !owned(e) || e.definition.id !== op.effectId,
      ),
    };
    if (state.activeEffects.length !== before)
      transitions.push({
        timestamp: event.timestamp,
        kind: "effect-expired",
        detail: op.effectId,
        ownerId: event.ownerId,
      });
  } else if (op.kind === "extend-effect") {
    state = {
      ...state,
      activeEffects: state.activeEffects.map((e) => {
        if (!owned(e) || e.definition.id !== op.effectId) return e;
        const ext = e.definition.lifecycle?.extension;
        if (!ext || e.expiresAt === undefined) {
          diagnostics.push({
            code: "unsupported-extension",
            message: op.effectId,
            eventId: event.id,
          });
          return e;
        }
        if (
          !Number.isFinite(ext.seconds) ||
          ext.seconds < 0 ||
          !Number.isFinite(ext.limitSeconds) ||
          ext.limitSeconds < 0 ||
          (ext.maxExtensions !== undefined &&
            (!Number.isInteger(ext.maxExtensions) || ext.maxExtensions < 0))
        ) {
          diagnostics.push({
            code: "invalid-extension",
            message: op.effectId,
            eventId: event.id,
          });
          return e;
        }
        if ((e.extensionCount ?? 0) >= (ext.maxExtensions ?? Infinity))
          return e;
        const absoluteLimit = e.activatedAt + ext.limitSeconds;
        return {
          ...e,
          expiresAt: Math.min(absoluteLimit, e.expiresAt + ext.seconds),
          extensionCount: (e.extensionCount ?? 0) + 1,
        };
      }),
    };
    transitions.push({
      timestamp: event.timestamp,
      kind: "effect-extended",
      detail: op.effectId,
      ownerId: event.ownerId,
    });
  } else if (
    op.kind === "gain-stacks" ||
    op.kind === "consume-stacks" ||
    op.kind === "clear-stacks"
  ) {
    const result =
      op.kind === "clear-stacks"
        ? undefined
        : op.amount === "all"
          ? undefined
          : evaluateValueExpression(op.amount, context);
    if (result?.status === "unsupported") {
      diagnostics.push({
        code: "invalid-stack-amount",
        message: "Stack amount unresolved.",
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    const requested =
      op.kind === "clear-stacks" || op.amount === "all"
        ? Infinity
        : result!.value!;
    if (
      requested !== Infinity &&
      (!Number.isInteger(requested) || requested < 0)
    ) {
      diagnostics.push({
        code: "invalid-stack-amount",
        message: "Stack amount must be a non-negative integer.",
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    state = {
      ...state,
      activeEffects: state.activeEffects.map((e) => {
        if (!owned(e) || e.definition.id !== op.effectId) return e;
        const life = e.definition.lifecycle,
          max = life?.stacks?.max;
        if (max === undefined) {
          diagnostics.push({
            code: "stacks-not-supported",
            message: op.effectId,
            eventId: event.id,
          });
          return e;
        }
        if (op.kind === "gain-stacks") {
          const gain = Math.min(requested, max - (e.stacks ?? 0));
          if (life!.stacks!.kind === "independent-expirations") {
            if (life!.duration.kind !== "fixed") {
              diagnostics.push({
                code: "independent-stack-duration-required",
                message: op.effectId,
                eventId: event.id,
              });
              return e;
            }
            const expirations = [
              ...(e.stackExpirations ?? []),
              ...Array(gain).fill(event.timestamp + life!.duration.seconds),
            ].sort((a, b) => a - b);
            return {
              ...e,
              stacks: expirations.length,
              stackExpirations: expirations,
            };
          }
          return { ...e, stacks: Math.min(max, (e.stacks ?? 0) + gain) };
        }
        const consume = Math.min(e.stacks ?? 0, requested);
        if (e.stackExpirations) {
          const expirations = e.stackExpirations.slice(consume);
          return {
            ...e,
            stacks: expirations.length,
            stackExpirations: expirations,
          };
        }
        return { ...e, stacks: Math.max(0, (e.stacks ?? 0) - consume) };
      }),
    };
    transitions.push({
      timestamp: event.timestamp,
      kind: op.kind,
      detail: op.effectId,
      ownerId: event.ownerId,
    });
  } else if (op.kind === "resource") {
    const owner = state.actors[event.ownerId],
      view = owner?.resources[op.resourceId];
    if (!owner || !view) {
      diagnostics.push({
        code: "missing-resource",
        message: op.resourceId,
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    const requires = !["set-max", "consume-all"].includes(op.operation);
    if (requires && !op.amount) {
      diagnostics.push({
        code: "missing-resource-amount",
        message: op.resourceId,
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    const r = op.amount && evaluateValueExpression(op.amount, context);
    if (r?.status === "unsupported") {
      diagnostics.push({
        code: "missing-resource-amount",
        message: op.resourceId,
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    try {
      const next = applyResource(view, op.operation, r?.value);
      state = {
        ...state,
        actors: {
          ...state.actors,
          [event.ownerId]: {
            ...owner,
            resources: { ...owner.resources, [op.resourceId]: next },
          },
        },
      };
      transitions.push({
        timestamp: event.timestamp,
        kind: `resource-${op.operation}`,
        resourceChange: {
          before: view.current,
          after: next.current,
          source: sourceDefinition.label,
          triggeringActorId: event.actorId,
          element: context.element,
          actionId: event.actionId,
        },
        ...(op.operation === "gain" &&
        op.resourceId === "resonance-energy" &&
        r?.status === "supported"
          ? {
              resourceGain: {
                before: view.current,
                after: next.current,
                requested: r.value ?? 0,
                source: sourceDefinition.label,
              },
            }
          : {}),
        detail: op.resourceId,
        ownerId: event.ownerId,
      });
    } catch (error) {
      diagnostics.push({
        code: (error as Error).message,
        message: op.resourceId,
        eventId: event.id,
      });
    }
  } else if (
    op.kind === "enter-state" ||
    op.kind === "exit-state" ||
    op.kind === "change-form"
  ) {
    const actor = state.actors[event.actorId];
    if (!actor) {
      diagnostics.push({
        code: "actor-state-not-found",
        message: event.actorId,
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    state = {
      ...state,
      actors: {
        ...state.actors,
        [event.actorId]:
          op.kind === "change-form"
            ? { ...actor, form: op.stateId }
            : {
                ...actor,
                namedStates:
                  op.kind === "enter-state"
                    ? [...new Set([...actor.namedStates, op.stateId])]
                    : actor.namedStates.filter((x) => x !== op.stateId),
              },
      },
    };
    transitions.push({
      timestamp: event.timestamp,
      kind: op.kind,
      detail: op.stateId,
      ownerId: event.actorId,
    });
  } else if (op.kind === "status-hit") {
    // An additional fixed-MV status hit is independent of the current
    // stack pool. It must not reapply the ailment or restart its timer.
    const count = event.payload?.converted;
    const repeat =
      typeof count === "number" &&
      Number.isInteger(count) &&
      count > 0 &&
      count <= 16
        ? count
        : 1;
    for (let i = 0; i < repeat; i++)
      events.push({
        kind: "status-tick",
        id: event.id + ":fixed:" + op.actionId + ":" + emissionIndex + ":" + i,
        timestamp: event.timestamp,
        ownerId: event.ownerId,
        actorId: event.ownerId,
        actionId: op.actionId,
        targetId: event.targetId,
        originEventId: event.id,
        sourceId: op.category,
        incomingHit: event.incomingHit,
        depth: (event.depth ?? 0) + 1,
        payload: {
          statusKey: op.category,
          negativeStatusKind: op.status,
          attribution: "status",
          stacks: 1,
          motionValueBasisPointsOverride: op.basisPoints,
          multiplierIncreasePercent: op.increase ?? 0,
        },
      });
  } else if (op.kind === "trigger-status") {
    const target = state.targets[event.targetId];
    const current = target?.statuses[op.statusId];
    if (!current?.stacks || !current.definition.shared)
      return { state, events, transitions, diagnostics };
    const consumed =
      op.consume === "all"
        ? current.stacks
        : Math.min(current.stacks, Math.max(0, Math.floor(op.consume ?? 0)));
    const spent =
      op.removeForBonus && target.statuses[op.removeForBonus.statusId];
    if (op.damage !== false && current.definition.damage) {
      const owner = op.creditApplier ? current.sourceOwnerId : event.ownerId;
      events.push({
        kind: "status-tick",
        id: event.id + ":instant:" + op.statusId + ":" + emissionIndex,
        actionId: op.actionId,
        timestamp: event.timestamp,
        ownerId: owner,
        actorId: owner,
        targetId: event.targetId,
        originEventId: event.id,
        sourceId: op.statusId,
        incomingHit: event.incomingHit,
        depth: (event.depth ?? 0) + 1,
        payload: {
          statusKey: op.statusId,
          negativeStatusKind: current.definition.damage.kind,
          attribution: "status",
          stacks: op.atMaximum
            ? stackLimit(state, current.definition)
            : current.stacks,
          ...(op.atMaximum ? { poolBefore: current.stacks } : {}),
          ...(op.removeForBonus || op.increase !== undefined
            ? {
                multiplierIncreasePercent:
                  (op.increase ?? 0) +
                  (spent?.stacks ?? 0) * (op.removeForBonus?.perStack ?? 0),
                ...(op.removeForBonus
                  ? { spentStacks: spent?.stacks ?? 0 }
                  : {}),
              }
            : {}),
        },
      });
    }
    if (consumed || spent) {
      const nextStatuses = { ...target.statuses };
      if (spent && op.removeForBonus)
        delete nextStatuses[op.removeForBonus.statusId];
      if (consumed >= current.stacks) delete nextStatuses[op.statusId];
      else
        nextStatuses[op.statusId] = {
          ...current,
          stacks: current.stacks - consumed,
          stackExpirations: current.stackExpirations?.slice(consumed),
        };
      state = {
        ...state,
        targets: {
          ...state.targets,
          [event.targetId]: { ...target, statuses: nextStatuses },
        },
      };
      transitions.push({
        timestamp: event.timestamp,
        kind: "status-consumed",
        detail: op.statusId,
        ownerId: event.ownerId,
        targetId: event.targetId,
        eventId: event.id,
      });
    }
  } else if (op.kind === "apply-status" || op.kind === "remove-status") {
    const targetId = op.targetId ?? event.targetId,
      target = state.targets[targetId] ?? { statuses: {}, marks: {} };
    const converter = state.activeEffects.find(
      (e) => e.definition.lifecycle?.statusConversion?.from === op.statusId,
    );
    const conversion = converter?.definition.lifecycle?.statusConversion;
    const resolved = conversion?.into ?? statuses.get(op.statusId);
    const statusKey = resolved?.shared
        ? resolved.id
        : (options.statusStorageKey?.(op.statusId, event.ownerId, targetId) ??
          op.statusId),
      current = target.statuses[statusKey];
    const nextStatuses = { ...target.statuses };
    let appliedCount: number | undefined;
    if (op.kind === "remove-status") delete nextStatuses[statusKey];
    else {
      const definition = resolved;
      if (!definition) {
        diagnostics.push({
          code: "status-definition-not-found",
          message: op.statusId,
          eventId: event.id,
        });
        return { state, events, transitions, diagnostics };
      }
      if (!op.stacks) {
        diagnostics.push({
          code: "missing-status-stack-amount",
          message: op.statusId,
          eventId: event.id,
        });
        return { state, events, transitions, diagnostics };
      }
      const r = evaluateValueExpression(op.stacks, context);
      if (
        r.status === "unsupported" ||
        !Number.isInteger(r.value) ||
        r.value! < 0
      ) {
        diagnostics.push({
          code: "invalid-status-stack-amount",
          message: op.statusId,
          eventId: event.id,
        });
        return { state, events, transitions, diagnostics };
      }
      if (r.value === 0) return { state, events, transitions, diagnostics };
      // Converted marks inherit the cap modifiers of the original ailment.
      const maxStacks = stackLimit(state, definition, op.statusId);
      const repeats = op.perAppliedStack
        ? Number(event.payload?.appliedCount ?? 1)
        : 1;
      if (!Number.isSafeInteger(repeats) || repeats < 1)
        return { state, events, transitions, diagnostics };
      appliedCount = Math.min(maxStacks, repeats * r.value!);
      const stacks = Math.min(maxStacks, (current?.stacks ?? 0) + appliedCount);
      const added = stacks - (current?.stacks ?? 0);
      if (conversion && added <= 0)
        return { state, events, transitions, diagnostics };
      const expiresAt =
        definition.durationSeconds === undefined
          ? undefined
          : event.timestamp + definition.durationSeconds;
      const clockId =
        current?.clockId ?? event.id + ":" + op.statusId + ":" + emissionIndex;
      nextStatuses[statusKey] = {
        stacks,
        expiresAt,
        definition,
        sourceOwnerId: converter?.ownerId ?? event.ownerId,
        ...(definition.damage ? { clockId } : {}),
        ...(definition.individualExpirations && expiresAt !== undefined
          ? {
              stackExpirations: [
                ...(current?.stackExpirations ?? []),
                ...Array(appliedCount).fill(expiresAt),
              ].slice(-maxStacks),
            }
          : {}),
      };
      const flow = definition.damage;
      if (flow && stacks > 0) {
        const periodic = flow.when === "interval";
        const immediate =
          flow.when === "application" ||
          (flow.when === "maximum" && stacks === maxStacks);
        // Silent Prayer extends the interval after a tick. The first
        // application always starts the status's own original clock.
        const delay = periodic ? (flow.intervalSeconds ?? 0) : 0;
        if (conversion && converter && immediate) {
          for (let i = 0; i < added; i++) {
            events.push({
              id:
                event.id +
                ":converted:" +
                op.statusId +
                ":" +
                emissionIndex +
                ":" +
                i,
              kind: "status-tick",
              ownerId: converter.ownerId,
              actorId: converter.ownerId,
              triggeringActorId: event.actorId,
              actionId: conversion.actionId,
              timestamp: event.timestamp,
              targetId,
              sourceId: op.statusId,
              originEventId: event.id,
              depth: (event.depth ?? 0) + 1,
              incomingHit: event.incomingHit,
              payload: {
                statusKey,
                negativeStatusKind: flow.kind,
                attribution: "status",
                stacks: maxStacks,
                actualStacks: (current?.stacks ?? 0) + i + 1,
              },
            });
          }
        } else if (
          immediate ||
          (periodic && !current?.clockId && delay > 0 && Number.isFinite(delay))
        ) {
          events.push({
            id: event.id + ":tick:" + op.statusId + ":" + emissionIndex,
            kind: "status-tick",
            ownerId: event.ownerId,
            actorId: event.ownerId,
            timestamp: event.timestamp + delay,
            targetId,
            sourceId: op.statusId,
            originEventId: event.id,
            depth: periodic ? 0 : (event.depth ?? 0) + 1,
            incomingHit: periodic || event.incomingHit,
            payload: {
              clockId,
              statusKey,
              negativeStatusKind: flow.kind,
              attribution: "status",
              ...(immediate ? { stacks } : {}),
            },
          });
        }
        if (
          !conversion &&
          (flow.when === "maximum" || flow.when === "application") &&
          stacks >= maxStacks
        )
          delete nextStatuses[statusKey];
      }
      if (definition.periodic) {
        const p = definition.periodic;
        if (
          !Number.isFinite(p.intervalSeconds) ||
          p.intervalSeconds <= 0 ||
          !Number.isInteger(p.maxTicks) ||
          p.maxTicks < 0
        ) {
          diagnostics.push({
            code: "invalid-status-periodic",
            message: op.statusId,
            eventId: event.id,
          });
          return { state, events, transitions, diagnostics };
        }
        for (let i = 1; i <= p.maxTicks; i++)
          events.push(
            derivedActionEvent(
              event,
              p.emittedAction,
              event.timestamp + p.intervalSeconds * i,
              `${event.id}:status:${op.statusId}:${i}`,
              {
                statusId: op.statusId,
                tick: i,
                consumeStacks: p.consumeStacks,
              },
            ),
          );
      }
      if (stacks === definition.maxStacks && definition.transformAtMaxTo) {
        const transformed = statuses.get(definition.transformAtMaxTo);
        if (!transformed) {
          diagnostics.push({
            code: "status-transform-definition-not-found",
            message: definition.transformAtMaxTo,
            eventId: event.id,
          });
          return { state, events, transitions, diagnostics };
        }
        const transformedKey =
          options.statusStorageKey?.(transformed.id, event.ownerId, targetId) ??
          transformed.id;
        delete nextStatuses[statusKey];
        nextStatuses[transformedKey] = {
          stacks: 1,
          expiresAt:
            transformed.durationSeconds === undefined
              ? undefined
              : event.timestamp + transformed.durationSeconds,
          definition: transformed,
          sourceOwnerId: event.ownerId,
        };
        events.push({
          ...event,
          id: `${event.id}:status-transform`,
          kind: "status-applied",
          sourceId: transformed.id,
          external: false,
          originEventId: event.id,
          depth: (event.depth ?? 0) + 1,
        });
      }
    }
    state = {
      ...state,
      targets: {
        ...state.targets,
        [targetId]: { ...target, statuses: nextStatuses },
      },
    };
    transitions.push({
      timestamp: event.timestamp,
      kind: op.kind,
      detail: op.statusId,
      ...(appliedCount ? { appliedCount } : {}),
      ownerId: event.ownerId,
      eventId: event.id,
      targetId,
    });
  } else if (op.kind === "start-cooldown") {
    const key = cooldownKey(op.cooldown, event, sourceDefinition.id);
    if (
      !key ||
      !Number.isFinite(op.cooldown.seconds) ||
      op.cooldown.seconds < 0
    )
      diagnostics.push({
        code: "invalid-cooldown",
        message: sourceDefinition.id,
        eventId: event.id,
      });
    else
      state = {
        ...state,
        cooldowns: {
          ...state.cooldowns,
          [key]: event.timestamp + op.cooldown.seconds,
        },
      };
  } else if (op.kind === "emit-event") {
    if (!Number.isFinite(op.delaySeconds) || op.delaySeconds < 0)
      diagnostics.push({
        code: "invalid-event-delay",
        message: sourceDefinition.id,
        eventId: event.id,
      });
    else
      events.push({
        ...event,
        id: `${event.id}:event:${sourceDefinition.id}:${emissionIndex}`,
        timestamp: event.timestamp + op.delaySeconds,
        kind: op.eventKind,
        ...(op.applicationOnly
          ? { payload: { noDamage: true, applicationOnly: true } }
          : {}),
        ...(op.signal
          ? {
              actorId: event.ownerId,
              sourceId: op.signal,
              actionId: undefined,
              payload: {
                noDamage: true,
                ...(event.payload?.converted
                  ? { converted: event.payload.converted }
                  : {}),
              },
            }
          : {}),
        originEventId: event.id,
        depth: (event.depth ?? 0) + 1,
        occurrence: `${sourceDefinition.id}:${emissionIndex}`,
        external: false,
      });
  } else if (op.kind === "emit-action") {
    if (
      op.action.snapshot.stats === "unknown" ||
      op.action.snapshot.stacks === "unknown"
    ) {
      diagnostics.push({
        code: "snapshot-policy-required",
        message: op.action.actionId,
        eventId: event.id,
      });
      return { state, events, transitions, diagnostics };
    }
    const field = op.action.field;
    const anchor = event.followUpAt?.[op.action.actionId];
    const at =
      (anchor === undefined
        ? event.timestamp + (field?.firstSeconds ?? op.action.delaySeconds ?? 0)
        : Math.max(event.timestamp, anchor)) + (field?.offsetSeconds ?? 0);
    events.push(
      derivedActionEvent(
        field
          ? {
              ...event,
              fieldInstance: {
                effectId: field.effectId,
                startedAt: event.timestamp,
              },
            }
          : event,
        op.action,
        at,
        `${event.id}:action:${sourceDefinition.id}:${emissionIndex}`,
        { sourceEffectId: sourceDefinition.id },
      ),
    );
  }
  return { state, events, transitions, diagnostics };
}

function derivedActionEvent(
  event: CombatEvent,
  action: {
    actionId: string;
    actorId?: string;
    damageOwnerId?: string;
    scalingOwnerId?: string;
    attribution?: string;
    snapshot: SnapshotPolicy;
  },
  timestamp: number,
  id: string,
  extra: Record<string, unknown>,
): CombatEvent {
  return {
    ...event,
    id,
    timestamp,
    kind: "action-hit",
    actorId: action.actorId ?? event.ownerId,
    triggeringActorId: event.actorId,
    actionId: action.actionId,
    originEventId: event.id,
    depth: (event.depth ?? 0) + 1,
    occurrence: id,
    external: false,
    payload: { ...action, ...extra, triggerTimestamp: event.timestamp },
  };
}

export function timelineEvents(
  entries: readonly {
    stepId: string;
    actionId?: string;
    startTimeSeconds: number;
    endTimeSeconds: number;
    hitTimingsSeconds: readonly number[] | null;
    hitOrder?: readonly number[];
    followUpOffsets?: Readonly<Record<string, number>>;
  }[],
  ownerId: string,
  targetId: string,
): { events: CombatEvent[]; missingHitTimings: readonly string[] } {
  const events: CombatEvent[] = [],
    missingHitTimings: string[] = [];
  for (const [i, e] of entries.entries()) {
    events.push(
      {
        id: `rotation:${i}`,
        timestamp: e.startTimeSeconds,
        kind: "rotation-step-start",
        ownerId,
        actorId: ownerId,
        targetId,
        actionId: e.actionId,
        occurrence: `rotation:${i}`,
      },
      {
        id: `start:${i}`,
        timestamp: e.startTimeSeconds,
        kind: "action-start",
        ownerId,
        actorId: ownerId,
        targetId,
        actionId: e.actionId,
        occurrence: `action:${i}`,
        ...(e.followUpOffsets
          ? {
              followUpAt: Object.fromEntries(
                Object.entries(e.followUpOffsets).map(([id, t]) => [
                  id,
                  e.startTimeSeconds + t,
                ]),
              ),
            }
          : {}),
        payload: { aggregateDamage: e.hitTimingsSeconds === null },
      },
      {
        id: `end:${i}`,
        timestamp: e.endTimeSeconds,
        kind: "action-end",
        ownerId,
        actorId: ownerId,
        targetId,
        actionId: e.actionId,
        occurrence: `action:${i}`,
      },
    );
    if (e.hitTimingsSeconds)
      for (const [h, t] of e.hitTimingsSeconds.entries())
        events.push({
          id: `hit:${i}:${h}`,
          timestamp: e.startTimeSeconds + t,
          kind: "action-hit",
          ownerId,
          actorId: ownerId,
          targetId,
          actionId: e.actionId,
          ...(t > 0 ? { incomingHit: true } : {}),
          hitIndex: e.hitOrder?.[h] ?? h,
          ...(e.followUpOffsets
            ? {
                followUpAt: Object.fromEntries(
                  Object.entries(e.followUpOffsets).map(([id, t]) => [
                    id,
                    e.startTimeSeconds + t,
                  ]),
                ),
              }
            : {}),
          occurrence: `action:${i}:hit:${h}`,
        });
    else if (e.actionId) missingHitTimings.push(e.stepId);
  }
  return { events, missingHitTimings };
}
