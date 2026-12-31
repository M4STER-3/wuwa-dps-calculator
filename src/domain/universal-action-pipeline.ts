import {
  modifierSource,
  type Change,
  type AuditedMotion,
} from "./derived-stats";
import {
  dependencies,
  resolveDerivedStats,
  type DerivedStat,
} from "./derived-stats";
import {
  evaluatePredicate,
  evaluateValueExpression,
  type CombatContext,
  type RuntimeBaseStatBasis,
} from "./combat-context";
import {
  matchScope,
  matchSelectors,
  resolveActiveEffects,
  type EffectResolutionResult,
} from "./effect-engine";
import type { ActiveEffectInstance } from "./effect-models";
import { applyMotionValueModifiers } from "./motion-value-engine";
import type { CombatAction, FinalStats } from "./models";
import type { DamageType } from "./damage-engine";

export interface UniversalActionPipelineInput {
  action: CombatAction;
  actionsById: Readonly<Record<string, CombatAction>>;
  effects: readonly ActiveEffectInstance[];
  context: CombatContext;
  finalStats: FinalStats;
  baseStatBasis?: RuntimeBaseStatBasis;
  sequence: number;
  teamMemberIds: readonly string[];
  contextForOwner?: (ownerId: string) => CombatContext | undefined;
  ownerSequences?: Readonly<Record<string, number>>;
}
export type UniversalActionPipelineResult =
  | {
      status: "supported";
      action: CombatAction;
      finalStats: FinalStats;
      damageType?: DamageType;
      effects: EffectResolutionResult;
      runtimeStatContributions: readonly Change[];
      motionValueContributions: readonly AuditedMotion[];
    }
  | { status: "unsupported"; code: string; message: string };

// Stat, replacement and MV modifiers run before resolveActiveEffects. They must
// honor exactly the same scope and selectors as ordinary damage modifiers.
function eligible(
  instance: ActiveEffectInstance,
  rule: ActiveEffectInstance["definition"]["rules"][number],
  context: CombatContext,
  teamMemberIds: readonly string[],
  sequence: number,
) {
  if (rule.accounting !== "runtime" || (rule.requiredSequence ?? 0) > sequence)
    return "ignored";
  const resolution = { ...context, teamMemberIds };
  if (matchScope(instance.definition.target, instance, resolution))
    return "ignored";
  const selectors = matchSelectors(rule.selectors ?? [], instance, resolution);
  if (selectors.reason)
    return selectors.unsupported ? "unsupported" : "ignored";
  const results = (rule.predicates ?? []).map((p) =>
    evaluatePredicate(p, context),
  );
  if (results.some((r) => r.status === "ignored")) return "ignored";
  return results.some((r) => r.status === "unsupported")
    ? "unsupported"
    : "matched";
}
export function resolveUniversalActionReplacement(
  action: CombatAction,
  actionsById: Readonly<Record<string, CombatAction>>,
  effects: readonly ActiveEffectInstance[],
  context: CombatContext,
  sequence: number,
  ownerSequences: Readonly<Record<string, number>> = {},
  teamMemberIds: readonly string[] = [context.actorId],
):
  | { status: "supported"; action: CombatAction }
  | { status: "unsupported"; code: string; message: string } {
  let current = action;
  for (const instance of effects)
    for (const rule of instance.definition.rules) {
      for (const modifier of rule.modifiers)
        if (
          modifier.kind === "action-replacement" &&
          modifier.actionId === current.id
        ) {
          const pre = { ...context, actionId: current.id };
          const gate = eligible(
            instance,
            rule,
            pre,
            teamMemberIds,
            ownerSequences[instance.ownerId] ?? sequence,
          );
          if (gate === "ignored") continue;
          const predicate = evaluatePredicate(modifier.condition, pre);
          if (gate === "unsupported" || predicate.status === "unsupported")
            return {
              status: "unsupported",
              code: "requirement-context-required",
              message: `Action replacement context is missing for ${current.id}.`,
            };
          if (predicate.status === "matched") {
            const replacement = actionsById[modifier.replacementActionId];
            if (!replacement)
              return {
                status: "unsupported",
                code: "unknown-action",
                message: `Replacement ${modifier.replacementActionId} is missing.`,
              };
            current = replacement;
          }
        }
    }
  return { status: "supported", action: current };
}

/** Shared closed-data action/modifier pipeline; formulas remain in Damage Engine. */
export function resolveUniversalActionPipeline(
  input: UniversalActionPipelineInput,
): UniversalActionPipelineResult {
  // Tune and status formulas have no standard damage type. A selector for
  // Heavy/Skill/etc. is inapplicable here, not missing gameplay data.
  if (!input.action.damageType || input.action.damageType === "tuneRupture") {
    input = {
      ...input,
      effects: input.effects.map((e) => ({
        ...e,
        definition: {
          ...e.definition,
          rules: e.definition.rules.filter(
            (r) => !r.selectors?.some((s) => s.kind === "damage-type"),
          ),
        },
      })),
    };
  }
  const replacement = resolveUniversalActionReplacement(
    input.action,
    input.actionsById,
    input.effects,
    input.context,
    input.sequence,
    input.ownerSequences,
    input.teamMemberIds,
  );
  if (replacement.status === "unsupported") return replacement;
  let action = replacement.action;
  let damageType =
    action.damageType && action.damageType !== "tuneRupture"
      ? action.damageType
      : undefined;
  const deferred: DerivedStat[] = [];
  const runtime: Change[] = [];
  const motion: AuditedMotion[] = [];
  const context = { ...input.context, actionId: action.id, damageType };
  for (const instance of input.effects)
    for (const rule of instance.definition.rules) {
      const sourceContext =
        input.contextForOwner?.(instance.ownerId) ?? context;
      if (
        !rule.modifiers.some(
          (m) =>
            m.kind === "runtime-stat" ||
            m.kind === "motion-value" ||
            m.kind === "damage-type-replacement",
        )
      )
        continue;
      const gate = eligible(
        instance,
        rule,
        sourceContext,
        input.teamMemberIds,
        input.ownerSequences?.[instance.ownerId] ?? input.sequence,
      );
      if (gate === "ignored") continue;
      if (gate === "unsupported")
        return {
          status: "unsupported",
          code: "modifier-context-required",
          message: `Modifier context is missing for ${rule.id}.`,
        };
      for (const modifier of rule.modifiers) {
        if (modifier.kind === "damage-type-replacement") {
          const result = evaluatePredicate(modifier.condition, sourceContext);
          if (result.status === "unsupported")
            return {
              status: "unsupported",
              code: "modifier-context-required",
              message: `Damage type replacement context is missing for ${rule.id}.`,
            };
          if (result.status === "matched") damageType = modifier.damageType;
        } else if (
          modifier.kind === "runtime-stat" ||
          modifier.kind === "motion-value"
        ) {
          if (
            modifier.kind === "runtime-stat" &&
            dependencies(modifier.value).length
          ) {
            deferred.push({
              source: modifierSource(instance, rule),
              modifier,
              stacks: instance.stacks,
              rank: instance.rank,
            });
            continue;
          }
          const value = evaluateValueExpression(modifier.value, sourceContext, {
            stacks: instance.stacks,
            rank: instance.rank,
          });
          if (value.status === "unsupported")
            return {
              status: "unsupported",
              code: value.diagnostics[0]?.code ?? "modifier-context-required",
              message:
                value.diagnostics[0]?.message ??
                `Modifier ${rule.id} is unsupported.`,
            };
          if (modifier.kind === "runtime-stat")
            runtime.push({
              source: modifierSource(instance, rule),
              stat: modifier.stat,
              mode: modifier.mode,
              value: value.value!,
            });
          else
            motion.push({
              source: modifierSource(instance, rule),
              mode: modifier.mode,
              value: value.value!,
              effectId: instance.definition.id,
              groupDistribution: modifier.groupDistribution,
            });
        }
      }
    }
  const stats = resolveDerivedStats(
    context,
    input.baseStatBasis ?? {},
    runtime,
    deferred,
  );
  if (stats.status === "unsupported")
    return {
      status: "unsupported",
      code: stats.diagnostics[0]?.split(":")[0] ?? "runtime-stat-unsupported",
      message: stats.diagnostics.join(", "),
    };
  const motionResult = applyMotionValueModifiers(action.multipliers, motion);
  if (motionResult.status === "unsupported")
    return {
      status: "unsupported",
      code: motionResult.reason,
      message: `Motion Value modifiers are unsupported for ${action.id}.`,
    };
  action = { ...action, multipliers: motionResult.groups };
  const damageEffects = input.effects.map((instance) => ({
    ...instance,
    definition: {
      ...instance.definition,
      rules: instance.definition.rules
        .filter(
          (rule) =>
            (rule.requiredSequence ?? 0) <=
            (input.ownerSequences?.[instance.ownerId] ?? input.sequence),
        )
        .map((rule) => ({
          ...rule,
          modifiers: rule.modifiers.filter(
            (modifier) =>
              ![
                "runtime-stat",
                "motion-value",
                "action-replacement",
                "damage-type-replacement",
              ].includes(modifier.kind),
          ),
        })),
    },
  }));
  const effects = resolveActiveEffects(damageEffects, {
    contextForOwner: input.contextForOwner,
    actorId: input.context.actorId,
    targetId: input.context.targetId,
    teamMemberIds: input.teamMemberIds,
    actionCategories: input.context.actionCategories,
    element: input.context.element,
    damageType,
    resonanceMode: input.context.resonanceMode,
    actionId: action.id,
    combatContext: {
      ...context,
      effectiveStats: stats.stats as unknown as Readonly<
        Record<string, number>
      >,
    },
  });
  if (effects.diagnostics.length)
    return {
      status: "unsupported",
      code: effects.diagnostics[0].code,
      message: effects.diagnostics[0].message,
    };
  if (effects.overrides.fixedCrit) {
    stats.stats.critRate = effects.overrides.fixedCrit.critRatePercent;
    stats.stats.critDamage = effects.overrides.fixedCrit.critDamagePercent;
  }
  return {
    status: "supported",
    action,
    finalStats: stats.stats,
    runtimeStatContributions: stats.contributions,
    motionValueContributions: motion,
    damageType,
    effects,
  };
}
