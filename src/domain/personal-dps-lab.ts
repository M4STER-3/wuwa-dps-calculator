import { initialRuntimeStates } from "./runtime-initial-states";
import { weaponForWearer } from "@/data/equipment/weapons";
import { echoForWearer } from "@/data/equipment/echoes";
import { equippedEchoId } from "./equipped-echo";
import { equipmentBasis } from "@/data/lab-projection";
import { mainEchoes, resonators, sonatas, weapons } from "@/data/lab-catalog";
import {
  calculateActionDamage,
  calculateTuneRuptureDamage,
  type DamageTarget,
  type PersonalDamageResult,
  type StandardDamageResult,
  type TuneEnemyClass,
} from "./damage-engine";
import { type EffectAuditEntry } from "./effect-engine";
import type { ActiveEffectInstance, EffectDefinition } from "./effect-models";
import type {
  CombatAction,
  FinalStats,
  MainEcho,
  Resonator,
  Sonata,
  UserBuild,
  Weapon,
} from "./models";
import {
  loadPersonalEffects,
  type PersonalCombatResult,
  type PersonalDiagnostic,
} from "./personal-combat-simulation";
import { runTheoreticalPersonalRotation } from "./personal-rotation-runner";
import {
  selectPersonalRotationScenario,
  type RotationOptions,
} from "./personal-rotation-selection";
import { resolvePersonalSonataLoadout } from "./personal-sonata-loadout";
import { withPreciseMainEchoCast } from "./precise-main-echo-scenarios";
import type { RuntimeBaseStatBasis } from "./combat-context";
import { materializeWeaponForRank } from "./equipment-rank";
import { resolveUniversalActionPipeline } from "./universal-action-pipeline";
import {
  calculateActionOutcomes,
  type PersonalActionOutcome,
} from "./action-outcome-engine";
import { resolveActionTalentLevel } from "./talent-engine";

export interface LoadoutDiagnostic {
  code: string;
  message: string;
}
export interface ResolvedPersonalLoadout {
  build: UserBuild;
  resonator?: Resonator;
  weapon?: Weapon;
  sonata?: Sonata;
  sonatas: readonly Sonata[];
  sonataEffects: readonly EffectDefinition[];
  mainEcho?: MainEcho;
  actions: readonly CombatAction[];
  effects: readonly EffectDefinition[];
  baseStatBasis?: RuntimeBaseStatBasis;
  diagnostics: readonly LoadoutDiagnostic[];
  supported: boolean;
}

export function resolvePersonalLoadout(
  build: UserBuild,
): ResolvedPersonalLoadout {
  const diagnostics: LoadoutDiagnostic[] = [];
  const resonator = resonators.find((item) => item.id === build.resonatorId);
  const weapon = weaponForWearer(
    weapons.find((item) => item.id === build.weapon.weaponId),
    resonator,
    build.weapon.rank,
  );
  const hasEchoDerivedSonatas = Boolean(build.echoLoadout?.echoes.length);
  const sonata =
    !hasEchoDerivedSonatas && build.sonataId
      ? sonatas.find((item) => item.id === build.sonataId)
      : undefined;
  const resolvedSonatas = resolvePersonalSonataLoadout(build, sonatas);
  const mainEcho = equippedEchoId(build)
    ? echoForWearer(
        mainEchoes.find((item) => item.id === equippedEchoId(build)),
        build.resonatorId,
      )
    : undefined;
  if (!resonator)
    diagnostics.push({
      code: "unresolved-resonator-id",
      message: `Unknown Resonator id: ${build.resonatorId}.`,
    });
  if (!weapon)
    diagnostics.push({
      code: "unresolved-weapon-id",
      message: `Unknown weapon id: ${build.weapon.weaponId}.`,
    });
  if (!hasEchoDerivedSonatas && build.sonataId && !sonata)
    diagnostics.push({
      code: "unresolved-sonata-id",
      message: `Unknown Sonata id: ${build.sonataId}.`,
    });
  diagnostics.push(...resolvedSonatas.diagnostics);
  if (equippedEchoId(build) && !mainEcho)
    diagnostics.push({
      code: "unresolved-main-echo-id",
      message: `Unknown Main Echo id: ${equippedEchoId(build)}.`,
    });
  const baseStatBasis = equipmentBasis(build, resonator, weapon);
  if (!baseStatBasis)
    diagnostics.push({
      code: "missing-base-stat-basis",
      message:
        "Exact character and weapon base stats are unavailable at the selected levels; runtime percent stats cannot be applied.",
    });
  const actions = [
    ...(resonator?.combat?.actions ?? []),
    ...(mainEcho?.action ? [mainEcho.action] : []),
  ];
  const loaded = resonator
    ? loadPersonalEffects(resonator, build.sequence, {
        weapon: materializeWeaponForRank(weapon, build.weapon.rank),
        sonata,
        mainEcho,
        extraEffects: resolvedSonatas.effects,
      })
    : { definitions: [], diagnostics: [] };
  diagnostics.push(
    ...loaded.diagnostics.map(({ code, message }) => ({ code, message })),
  );
  return {
    build,
    resonator,
    weapon,
    sonata,
    sonatas: resolvedSonatas.sonatas,
    sonataEffects: resolvedSonatas.effects,
    mainEcho,
    actions,
    effects: loaded.definitions,
    baseStatBasis,
    diagnostics,
    supported: Boolean(resonator && weapon && actions.length),
  };
}

export interface LabTarget extends DamageTarget {
  id: string;
  tuneEnemyClass: TuneEnemyClass;
}
export const DEFAULT_LAB_TARGET: LabTarget = {
  id: "training-target",
  targetHpRatio: 1,
  actorHpRatio: 1,
  level: 90,
  physicalResistance: 0.1,
  elementalResistance: {
    aero: 0.1,
    glacio: 0.1,
    electro: 0.1,
    fusion: 0.1,
    havoc: 0.1,
    spectro: 0.1,
  },
  tuneEnemyClass: "4C",
};

export interface ActionLabResult {
  action: CombatAction;
  damage: PersonalDamageResult;
  outcomes: readonly PersonalActionOutcome[];
  effectAudit: readonly EffectAuditEntry[];
  activeEffectIds: readonly string[];
  diagnostics: readonly LoadoutDiagnostic[];
  partial: boolean;
}
export function manualStackCount(d: EffectDefinition, choice?: number) {
  const stacks = d.lifecycle?.stacks;
  if (!stacks) return undefined;
  const wanted =
    choice !== undefined && Number.isInteger(choice)
      ? choice
      : stacks.initial || 1;
  return Math.max(1, Math.min(stacks.max, wanted));
}
export function calculateActionLab(input: {
  loadout: ResolvedPersonalLoadout;
  actionId: string;
  stats: FinalStats;
  target: LabTarget;
  manualEffectIds?: readonly string[];
  manualStacks?: Readonly<Record<string, number>>;
  onField?: boolean;
  resonanceMode?: string;
}): ActionLabResult | undefined {
  const baseAction = input.loadout.actions.find(
    (item) => item.id === input.actionId,
  );
  const resonator = input.loadout.resonator;
  if (!baseAction || !resonator) return undefined;
  const requestedLevel =
    input.loadout.build.skillLevels[
      baseAction.talent as keyof typeof input.loadout.build.skillLevels
    ] ?? baseAction.level;
  const talent = resolveActionTalentLevel(baseAction, requestedLevel);
  const action = talent.status === "supported" ? talent.action : baseAction;
  const selected = new Set(input.manualEffectIds ?? []);
  const active: ActiveEffectInstance[] = input.loadout.effects
    .filter((definition) => selected.has(definition.id))
    .map((definition) => ({
      id: `manual:${definition.id}`,
      stacks: manualStackCount(definition, input.manualStacks?.[definition.id]),
      definition,
      ownerId: resonator.id,
    }));
  const effectiveType =
    action.damageType === "tuneRupture" ? undefined : action.damageType;
  const pipeline = resolveUniversalActionPipeline({
    action,
    actionsById: Object.fromEntries(
      input.loadout.actions.map((a) => [a.id, a]),
    ),
    effects: active,
    finalStats: input.stats,
    sequence: input.loadout.build.sequence,
    teamMemberIds: [resonator.id],
    baseStatBasis: input.loadout.baseStatBasis,
    context: {
      timestamp: 0,
      actorId: resonator.id,
      ownerId: resonator.id,
      targetId: input.target.id,
      panelStats: input.stats,
      skillLevels: input.loadout.build.skillLevels,
      actorHpRatio: input.target.actorHpRatio ?? 1,
      targetHpRatio: input.target.targetHpRatio ?? 1,
      onField: input.onField ?? true,
      targetStatuses: {},
      statuses: {},
      domains: [],
      states: [
        ...initialRuntimeStates(input.loadout.build.sequence),
        "boss-" + input.target.tuneEnemyClass,
        "team-" + resonator.element + "-1",
      ],
      actionCategories: [action.talent, ...(action.categories ?? [])],
      element: action.elementOverride ?? resonator.element,
      damageType: effectiveType,
      actionId: action.id,
      resonanceMode: input.resonanceMode,
      activeEffectIds: [...selected],
      activeEffectStacks: Object.fromEntries(
        active.map((e) => [e.definition.id, e.stacks ?? 1]),
      ),
    },
  });
  const result = pipeline.status === "supported" ? pipeline : undefined;
  const effectiveAction = result?.action ?? action;
  const common = {
    action: effectiveAction,
    finalStats: result?.finalStats ?? input.stats,
    attackerLevel: input.loadout.build.characterLevel,
    element: action.elementOverride ?? resonator.element,
    target: input.target,
  };
  const damage: PersonalDamageResult =
    talent.status === "unsupported"
      ? {
          status: "unsupported",
          actionId: action.id,
          actionName: action.name,
          reason: "missing-exact-talent-data",
          message: talent.message,
        }
      : pipeline.status === "unsupported"
        ? {
            status: "unsupported",
            actionId: action.id,
            actionName: action.name,
            reason: "modifier-context-required",
            message: pipeline.message,
          }
        : effectiveAction.damageType === "tuneRupture"
          ? calculateTuneRuptureDamage({
              ...common,
              enemyClass: input.target.tuneEnemyClass,
              modifiers: pipeline.effects.tuneDamageModifiers,
              critOverride: pipeline.effects.overrides.fixedCrit,
              context: input.resonanceMode
                ? { resonanceMode: input.resonanceMode }
                : undefined,
            })
          : calculateActionDamage({
              ...common,
              scalingAttribute: effectiveAction.scalingAttribute ?? "attack",
              modifiers: pipeline.effects.damageModifiers,
              effectiveDamageType: pipeline.damageType,
            });
  const outcomeResult =
    talent.status === "supported" && result
      ? calculateActionOutcomes(
          effectiveAction.outcomes,
          effectiveAction.level,
          result.finalStats,
          input.loadout.build.sequence,
        )
      : { outcomes: [], diagnostics: [] };
  const structuredKinds = new Set(
    action.resourceOperations?.map((operation) => operation.operation),
  );
  const legacyUnstructured =
    (action.costs?.length && !structuredKinds.has("consume")) ||
    (action.gains?.length && !structuredKinds.has("gain"));
  const diagnostics = [
    ...input.loadout.diagnostics,
    ...(pipeline.status === "unsupported"
      ? [{ code: pipeline.code, message: pipeline.message }]
      : []),
    ...(talent.status === "unsupported"
      ? [{ code: talent.reason, message: talent.message }]
      : []),
    ...outcomeResult.diagnostics.map((message) => ({
      code: message.split(":")[0],
      message,
    })),
    ...(legacyUnstructured
      ? [
          {
            code: "unstructured-action-resource-change",
            message: `${action.id} has a verified quantity without an exact executable stage.`,
          },
        ]
      : []),
  ];
  return {
    action: effectiveAction,
    damage,
    outcomes: outcomeResult.outcomes,
    effectAudit: result?.effects.audit ?? [],
    activeEffectIds: [...selected],
    diagnostics,
    partial: damage.status === "unsupported" || diagnostics.length > 0,
  };
}

export function simulateRotationLab(
  loadout: ResolvedPersonalLoadout,
  stats: FinalStats,
  target: LabTarget,
  resonanceMode?: string,
  options?: RotationOptions,
): PersonalCombatResult | undefined {
  return runRotationLab(loadout, stats, target, resonanceMode, options)
    ?.simulation;
}

export function runRotationLab(
  loadout: ResolvedPersonalLoadout,
  stats: FinalStats,
  target: LabTarget,
  resonanceMode?: string,
  options?: RotationOptions,
) {
  if (!loadout.resonator) return undefined;
  const baseScenario = selectPersonalRotationScenario(
    loadout.resonator.id,
    resonanceMode,
    options,
    loadout.build.sequence,
    loadout.actions,
  );
  if (!baseScenario) return undefined;
  const scenario = withPreciseMainEchoCast(
    baseScenario,
    loadout.resonator.id,
    loadout.mainEcho,
    loadout.actions,
  );
  const scenarioWithSonataEffects = loadout.sonataEffects.length
    ? {
        ...scenario,
        extraEffects: [
          ...(scenario.extraEffects ?? []),
          ...loadout.sonataEffects,
        ],
      }
    : scenario;
  return runTheoreticalPersonalRotation({
    scenario: scenarioWithSonataEffects,
    resonator: loadout.resonator,
    build: loadout.build,
    stats,
    target,
    weapon: loadout.weapon,
    sonata: loadout.sonata,
    mainEcho: loadout.mainEcho,
    actions: loadout.actions,
    baseStatBasis: loadout.baseStatBasis,
    resonanceMode,
  });
}

export interface ValidationDelta {
  calculated: number;
  observed: number;
  absoluteDelta: number;
  percentageDelta: number | null;
}
export function compareObservedDamage(
  calculated: number,
  observed: number,
): ValidationDelta {
  return {
    calculated,
    observed,
    absoluteDelta: calculated - observed,
    percentageDelta:
      observed === 0 ? null : ((calculated - observed) / observed) * 100,
  };
}

export function diagnosticsByFamily(
  diagnostics: readonly (LoadoutDiagnostic | PersonalDiagnostic)[],
) {
  const family = (code: string) =>
    code.includes("base-stat")
      ? "base stat missing"
      : code.includes("timing")
        ? "missing hit timing"
        : code.includes("formula")
          ? "unsupported formula"
          : code.includes("resource")
            ? "unresolved resource"
            : code.includes("state") || code.includes("condition")
              ? "unresolved state"
              : code.includes("talent") || code.includes("rank")
                ? "talent/rank missing"
                : code.includes("external")
                  ? "external context required"
                  : "missing data";
  return diagnostics.reduce<
    Record<string, (LoadoutDiagnostic | PersonalDiagnostic)[]>
  >((groups, item) => {
    (groups[family(item.code)] ??= []).push(item);
    return groups;
  }, {});
}

export function isStandardDamage(
  result: PersonalDamageResult,
): result is StandardDamageResult {
  return (
    result.status === "supported" && result.formula === "standard-damage-v0.1"
  );
}
