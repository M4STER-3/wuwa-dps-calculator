import { resourceCapForSequence } from "./rotation-contract";
import type { CoordinatedResponseDefinition } from "./coordinated-response-engine";
import type { EffectDefinition } from "./effect-models";
import { materializeWeaponForRank } from "./equipment-rank";
import type {
  CombatAction,
  CombatResource,
  MainEcho,
  Resonator,
  Sonata,
  UserBuild,
  Weapon,
} from "./models";
import { resolveActionTalentLevel } from "./talent-engine";

export interface TeamRuntimeBindingInput {
  actorId: string;
  resonator: Resonator;
  build: UserBuild;
  weapon?: Weapon;
  sonata?: Sonata;
  mainEcho?: MainEcho;
  actions?: readonly CombatAction[];
  effects?: readonly EffectDefinition[];
  coordinatedResponses?: readonly CoordinatedResponseDefinition[];
}

export interface BoundTeamEffect {
  definition: EffectDefinition;
  ownerActorId: string;
  sourceEntityId: string;
}

export interface BoundCoordinatedResponse {
  definition: CoordinatedResponseDefinition;
  ownerActorId: string;
  sourceEntityId: string;
}

export interface BoundTeamActorRuntime {
  actorId: string;
  resonatorId: string;
  actionsById: Readonly<Record<string, CombatAction>>;
  introActionIds: readonly string[];
  effects: readonly BoundTeamEffect[];
  outroEffects: readonly BoundTeamEffect[];
  coordinatedResponses: readonly BoundCoordinatedResponse[];
  resources: readonly CombatResource[];
}

/** Creates actor-owned wrappers without mutating catalog singleton objects. */
export function bindTeamActorRuntime(
  input: TeamRuntimeBindingInput,
): BoundTeamActorRuntime {
  const weapon = materializeWeaponForRank(
    input.weapon,
    input.build.weapon.rank,
  );
  // A legacy coordinated definition can carry an older copy of the action.
  // Prefer the character’s current talent and support tables for the same ID.
  const actions = [
    ...(input.coordinatedResponses
      ? []
      : (input.resonator.combat?.coordinatedResponses ?? []).map(
          (r) => r.action,
        )),
    ...(input.resonator.combat?.actions ?? []),
    ...(input.mainEcho?.action ? [input.mainEcho.action] : []),
    ...(input.actions ?? []),
    ...(input.mainEcho?.followUps ?? []),
    ...(input.weapon?.followUps ?? []),
    ...(input.coordinatedResponses ?? []).map((response) => response.action),
  ];
  const actionsById = Object.fromEntries(actions.map((a) => [a.id, a]));
  const definitions = [
    ...(input.resonator.combat?.effects ?? []).flatMap((effect) =>
      effect.structuredEffect ? [effect.structuredEffect] : [],
    ),
    ...(weapon?.effects ?? []).flatMap((effect) =>
      effect.structuredEffect ? [effect.structuredEffect] : [],
    ),
    ...(input.sonata?.effects ?? []).flatMap((effect) =>
      effect.structuredEffect ? [effect.structuredEffect] : [],
    ),
    ...(input.mainEcho?.effects ?? []).flatMap((effect) =>
      effect.structuredEffect ? [effect.structuredEffect] : [],
    ),
    ...(input.effects ?? []),
  ];
  const effects = [
    ...new Map(
      definitions.map((definition) => [definition.id, definition]),
    ).values(),
  ]
    .filter(
      (d) =>
        (d.minSequence ?? 0) <= input.build.sequence &&
        (d.maxSequence ?? 6) >= input.build.sequence,
    )
    .map((definition) => {
      // Filter gates before creating initial instances: a locked passive must
      // not satisfy a "has-effect" trigger, even if its own bonuses are zero.
      const rules = definition.rules
        .filter((r) => (r.requiredSequence ?? 0) <= input.build.sequence)
        .map((rule) => ({
          ...rule,
          selectors: rule.selectors?.map((selector) =>
            selector.kind === "owner-id"
              ? {
                  ...selector,
                  anyOf: selector.anyOf.map((id) =>
                    id === input.resonator.id ? input.actorId : id,
                  ),
                }
              : selector,
          ),
        }));
      const legacy =
        !definition.activationPolicy &&
        !definition.triggers?.length &&
        rules.some((r) => r.accounting === "runtime");
      const scoped = {
        ...definition,
        rules,
        activationPolicy: legacy
          ? ("initially-active" as const)
          : definition.activationPolicy,
      };
      return {
        definition: scoped,
        ownerActorId: input.actorId,
        sourceEntityId: definition.source.id,
      };
    });
  return {
    actorId: input.actorId,
    resonatorId: input.resonator.id,
    actionsById,
    introActionIds: Object.values(actionsById)
      .filter((action) => action.talent === "introSkill")
      .map((action) => action.id),
    effects,
    outroEffects: effects.filter(({ definition }) =>
      definition.triggers?.some((trigger) => trigger.event === "outro"),
    ),
    coordinatedResponses: (
      input.coordinatedResponses ??
      input.resonator.combat?.coordinatedResponses ??
      []
    ).map((definition) => ({
      definition: {
        ...definition,
        action: actionsById[definition.action.id] ?? definition.action,
      },
      ownerActorId: input.actorId,
      sourceEntityId: definition.ownerId,
    })),
    resources: (input.resonator.combat?.resources ?? []).map((r) => ({
      ...r,
      cap: resourceCapForSequence(r, input.build.sequence),
    })),
  };
}

export type TeamActionResolution =
  | {
      status: "supported";
      actorId: string;
      resonatorId: string;
      sourceEntityId: string;
      action: CombatAction;
    }
  | {
      status: "unsupported";
      code: "unknown-action" | "missing-exact-talent-data";
      message: string;
    };

export function resolveTeamActorAction(
  runtime: BoundTeamActorRuntime,
  build: UserBuild,
  actionId: string,
): TeamActionResolution {
  const action = runtime.actionsById[actionId];
  if (!action)
    return {
      status: "unsupported",
      code: "unknown-action",
      message: `Unknown action ${actionId} for actor ${runtime.actorId}.`,
    };
  const talentLevel =
    build.skillLevels[action.talent as keyof UserBuild["skillLevels"]];
  const resolution =
    talentLevel === undefined
      ? { status: "supported" as const, action }
      : resolveActionTalentLevel(action, talentLevel);
  if (resolution.status === "unsupported")
    return {
      status: "unsupported",
      code: resolution.reason,
      message: resolution.message,
    };
  return {
    status: "supported",
    actorId: runtime.actorId,
    resonatorId: runtime.resonatorId,
    sourceEntityId: action.id,
    action: resolution.action,
  };
}

export function discoverTeamIntroActions(
  runtime: BoundTeamActorRuntime,
): readonly CombatAction[] {
  return runtime.introActionIds.map((id) => runtime.actionsById[id]);
}
