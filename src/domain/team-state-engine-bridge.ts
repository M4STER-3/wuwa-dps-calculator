import type { CombatContext } from "./combat-context";
import type {
  ActiveEffectInstance,
  EffectDefinition,
  EffectTargetScope,
  TriggerDefinition,
} from "./effect-models";
import type { FinalStats, UserBuild } from "./models";
import {
  advanceState,
  processEvent,
  type ActiveRuntimeEffect,
  type ActorState,
  type CombatEvent,
  type CombatState,
  type StateDiagnostic,
  type StateTransition,
} from "./state-engine";
import type { TeamState } from "./team-engine";

export interface TeamStructuredTriggerInput {
  state: TeamState;
  event: CombatEvent;
  ownerActorId: string;
  sourceDefinition: EffectDefinition;
  ownerDefinitions: readonly EffectDefinition[];
  trigger: TriggerDefinition;
  sequence: UserBuild["sequence"];
  panelStats: FinalStats;
  resonanceMode?: string;
  element?: CombatContext["element"];
  incomingActorId?: string;
}

export interface TeamStructuredTriggerResult {
  state: TeamState;
  emittedEvents: readonly CombatEvent[];
  transitions: readonly StateTransition[];
  diagnostics: readonly StateDiagnostic[];
}

export interface TeamRuntimeAdvanceResult {
  state: TeamState;
  transitions: readonly StateTransition[];
  diagnostics: readonly StateDiagnostic[];
}

type TeamStateWithCounters = TeamState & {
  triggerCounters?: Record<string, number>;
};

type TeamRuntimeEffect = ActiveEffectInstance &
  Partial<
    Pick<
      ActiveRuntimeEffect,
      "activatedAt" | "expiresAt" | "stackExpirations" | "extensionCount"
    >
  >;

function recipients(
  scope: EffectTargetScope,
  ownerId: string,
  state: TeamState,
  context: { incomingActorId?: string; targetId?: string },
): readonly string[] {
  const actorIds = Object.keys(state.actorsById);
  switch (scope) {
    case "self":
      return [ownerId];
    case "team":
      return actorIds;
    case "other-team-members":
      return actorIds.filter((actorId) => actorId !== ownerId);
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

function toCombatState(state: TeamState): CombatState {
  const actors = Object.fromEntries(
    Object.entries(state.actorsById).map(([actorId, actor]) => [
      actorId,
      {
        onField: state.activeActorId === actorId,
        hp: actor.finalStats.hp * (state.actorHpRatio ?? 1),
        maxHp: actor.finalStats.hp,
        form: actor.currentForm,
        namedStates: actor.states,
        resources: Object.fromEntries(
          Object.entries(actor.resources).map(([resourceId, resource]) => [
            resourceId,
            { current: resource.current, max: resource.max },
          ]),
        ),
      } satisfies ActorState,
    ]),
  );

  const activeEffects: ActiveRuntimeEffect[] = state.activeEffects.map(
    (effect) => {
      const runtime = effect as TeamRuntimeEffect;
      return {
        ...effect,
        activatedAt:
          runtime.activatedAt ??
          effect.startTimeSeconds ??
          state.currentTimeSeconds,
        expiresAt: runtime.expiresAt ?? effect.endTimeSeconds,
        stackExpirations: runtime.stackExpirations,
        extensionCount: runtime.extensionCount,
      };
    },
  );

  return {
    time: state.currentTimeSeconds,
    actors,
    targets: state.targetsById,
    activeEffects,
    cooldowns: state.cooldowns,
    triggerCounters: (state as TeamStateWithCounters).triggerCounters ?? {},
    registries: {},
  };
}

function projectCombatState(
  team: TeamState,
  combat: CombatState,
  context: { incomingActorId?: string; targetId?: string } = {},
): TeamState {
  const actorsById = Object.fromEntries(
    Object.entries(team.actorsById).map(([actorId, actor]) => {
      const combatActor = combat.actors[actorId];
      if (!combatActor) return [actorId, actor];
      const resources = Object.fromEntries(
        Object.entries(actor.resources).map(([resourceId, resource]) => {
          const next = combatActor.resources[resourceId];
          return [
            resourceId,
            next
              ? { ...resource, current: next.current, max: next.max }
              : resource,
          ];
        }),
      );
      return [
        actorId,
        {
          ...actor,
          resources,
          currentForm: combatActor.form,
          states: [...combatActor.namedStates],
        },
      ];
    }),
  );

  const projected = {
    ...team,
    currentTimeSeconds: combat.time,
    actorsById,
    targetsById: combat.targets,
    cooldowns: { ...combat.cooldowns },
    activeEffects: [] as ActiveEffectInstance[],
    triggerCounters: { ...combat.triggerCounters },
  } as TeamStateWithCounters;

  projected.activeEffects = combat.activeEffects.map((effect) => ({
    ...effect,
    startTimeSeconds: effect.activatedAt,
    endTimeSeconds: effect.expiresAt,
    affectedEntityIds: effect.affectedEntityIds?.length
      ? effect.affectedEntityIds
      : recipients(
          effect.definition.target,
          effect.ownerId,
          projected,
          context,
        ),
  }));

  return projected;
}

function materializeTrigger(
  trigger: TriggerDefinition,
  sequence: UserBuild["sequence"],
  ownerActorId: string,
): TriggerDefinition {
  const exactCooldown = trigger.cooldownSecondsBySequence?.[sequence];
  return {
    ...trigger,
    id: `team-owner:${ownerActorId}:${trigger.id}`,
    operationOwner: undefined,
    cooldown:
      exactCooldown === undefined
        ? trigger.cooldown?.scope === "custom"
          ? {
              ...trigger.cooldown,
              customKey: ownerActorId + ":" + trigger.cooldown.customKey,
            }
          : trigger.cooldown
        : trigger.cooldown
          ? { ...trigger.cooldown, seconds: exactCooldown }
          : { seconds: exactCooldown, scope: "target" },
  };
}

interface TeamEventInput extends Omit<
  TeamStructuredTriggerInput,
  "trigger" | "sourceDefinition"
> {
  accepts: (source: EffectDefinition, trigger: TriggerDefinition) => boolean;
}

/** Execute all matching triggers of one actor together. They read the same
 * pre-event resources, while operations and internal cooldowns commit in order.
 * Splitting this into one state-engine call per trigger can grant both branches
 * of a mutually exclusive test on the very hit that reaches the resource cap. */
export function applyTeamEvent(
  input: TeamEventInput,
): TeamStructuredTriggerResult | undefined {
  const definitions: EffectDefinition[] = [];
  let matches = false;
  for (const definition of input.ownerDefinitions) {
    const triggers = definition.triggers
      ?.filter(
        (t) => t.event === input.event.kind && input.accepts(definition, t),
      )
      .map((t) => materializeTrigger(t, input.sequence, input.ownerActorId));
    if (triggers?.length) matches = true;
    definitions.push(
      definition.triggers ? { ...definition, triggers } : definition,
    );
  }
  if (!matches) return;
  const event: CombatEvent = { ...input.event, ownerId: input.ownerActorId };
  return processTeamEvent(input, event, definitions);
}

export function applyTeamStructuredTrigger(
  input: TeamStructuredTriggerInput,
): TeamStructuredTriggerResult {
  const source = {
    ...input.sourceDefinition,
    triggers: [
      materializeTrigger(input.trigger, input.sequence, input.ownerActorId),
    ],
  };
  const definitions: EffectDefinition[] = input.ownerDefinitions.map((d) =>
    d.id === source.id ? source : { ...d, triggers: [] },
  );
  if (!definitions.includes(source)) definitions.push(source);
  return processTeamEvent(
    input,
    { ...input.event, ownerId: input.ownerActorId },
    definitions,
  );
}

function processTeamEvent(
  input: Omit<TeamStructuredTriggerInput, "trigger" | "sourceDefinition">,
  event: CombatEvent,
  definitions: readonly EffectDefinition[],
): TeamStructuredTriggerResult {
  const actionType = event.actionId
    ? input.state.actorsById[event.actorId]?.actions[event.actionId]?.damageType
    : undefined;
  const result = processEvent(
    toCombatState(input.state),
    event,
    definitions,
    {
      panelStats: input.panelStats,
      skillLevels: input.state.actorsById[event.ownerId]?.talentLevels,
      actionCategories: [
        actionType === "tuneRupture" ? "tuneRupture" : undefined,
        ...(event.actionId
          ? (input.state.actorsById[event.actorId]?.actions[event.actionId]
              ?.categories ?? [])
          : []),
        event.actionId
          ? input.state.actorsById[event.actorId]?.actions[event.actionId]
              ?.talent
          : undefined,
        event.payload?.attribution,
      ].filter((x): x is string => typeof x === "string"),
      damageType: actionType === "tuneRupture" ? undefined : actionType,
      resonanceMode: input.resonanceMode,
      ownerResonanceMode:
        input.state.actorsById[input.ownerActorId]?.resonanceMode,
      element: input.element,
    },
    {
      // An ally (e.g. Luuk or Lucy) may listen even when the actor who
      // applied the status has no weapon or passive listening for it.
      notifyStatusListeners:
        definitions.some((d) =>
          d.triggers?.some((t) =>
            t.operations.some((op) => op.kind === "apply-status"),
          ),
        ) &&
        (input.ownerDefinitions.some((d) =>
          d.triggers?.some((t) => t.event === "status-applied"),
        ) ||
          Object.values(input.state.actorsById).some((a) =>
            a.effects.some((d) =>
              d.triggers?.some((t) => t.event === "status-applied"),
            ),
          )),
      statusStorageKey: (statusId, ownerId) => `${statusId}::${ownerId}`,
    },
  );
  return {
    state: projectCombatState(input.state, result.state, {
      incomingActorId: input.incomingActorId,
      targetId: event.targetId,
    }),
    emittedEvents: result.emittedEvents,
    transitions: result.transitions,
    diagnostics: result.diagnostics,
  };
}

/** Uses the same expiry semantics as Personal DPS, including independent stacks. */
export function advanceTeamRuntime(
  state: TeamState,
  timestamp: number,
): TeamRuntimeAdvanceResult {
  const result = advanceState(toCombatState(state), timestamp);
  return {
    state: projectCombatState(state, result.state),
    transitions: result.transitions,
    diagnostics: result.diagnostics,
  };
}
