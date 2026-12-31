import {
  buildEffectiveCombatStats,
  evaluateValueExpression,
  type CombatContext,
  type RuntimeBaseStatBasis,
} from "./combat-context";
import type { RuntimeStatModifier, ValueExpression } from "./effect-models";

import type {
  ActiveEffectInstance,
  EffectRuleDefinition,
} from "./effect-models";

export interface ModifierSource {
  ownerId: string;
  effectId: string;
  sourceLabel: string;
  ruleId: string;
  ruleLabel: string;
}
export function modifierSource(
  instance: ActiveEffectInstance,
  rule: EffectRuleDefinition,
): ModifierSource {
  return {
    ownerId: instance.ownerId,
    effectId: instance.definition.id,
    sourceLabel: instance.definition.source.label,
    ruleId: rule.id,
    ruleLabel: rule.label,
  };
}
export interface AuditedMotion {
  mode: "additive-percent" | "relative-additive" | "multiplier";
  value: number;
  effectId: string;
  groupDistribution?: readonly { groupIndex: number; weight: number }[];
  source?: ModifierSource;
}
export interface DerivedStat {
  source?: ModifierSource;
  modifier: RuntimeStatModifier;
  stacks?: number;
  rank?: number;
}
export type Change = {
  source?: ModifierSource;
  stat: RuntimeStatModifier["stat"];
  mode: RuntimeStatModifier["mode"];
  value: number;
};

export function dependencies(value: ValueExpression): string[] {
  switch (value.kind) {
    case "stat":
      return value.view === "effective" ? [value.stat] : [];
    case "add":
    case "min":
    case "max":
    case "multiply":
      return value.values.flatMap(dependencies);
    case "subtract":
      return [...dependencies(value.left), ...dependencies(value.right)];
    case "floor":
    case "clamp":
    case "cap":
      return dependencies(value.value);
    case "stack-threshold":
      return [
        ...dependencies(value.then),
        ...(value.otherwise ? dependencies(value.otherwise) : []),
      ];
    default:
      return [];
  }
}

// Resolve dependency layers against a fresh view of the same permanent panel.
// A conversion must see all independent buffs, irrespective of catalog order.
export function resolveDerivedStats(
  context: CombatContext,
  basis: RuntimeBaseStatBasis,
  ordinary: readonly Change[],
  derived: readonly DerivedStat[],
) {
  const values = [...ordinary];
  let pending = [...derived];
  let current = buildEffectiveCombatStats(context.panelStats, basis, values);
  while (pending.length && current.status === "supported") {
    const unresolved = new Set(pending.map((e) => e.modifier.stat));
    const ready = pending.filter((e) =>
      dependencies(e.modifier.value).every((stat) => !unresolved.has(stat)),
    );
    if (!ready.length)
      return {
        ...current,
        contributions: values,
        status: "unsupported" as const,
        diagnostics: ["dependency-cycle:" + [...unresolved].join(",")],
      };
    const effectiveStats = current.stats as unknown as Record<string, number>;
    for (const { modifier, rank, stacks, source } of ready) {
      const expr = evaluateValueExpression(
        modifier.value,
        { ...context, effectiveStats },
        { rank, stacks },
      );
      if (expr.status === "unsupported")
        return {
          ...current,
          contributions: values,
          status: "unsupported" as const,
          diagnostics: expr.diagnostics.map((d) => d.code + ":" + d.message),
        };
      values.push({
        source,
        stat: modifier.stat,
        mode: modifier.mode,
        value: expr.value!,
      });
    }
    pending = pending.filter((e) => !ready.includes(e));
    current = buildEffectiveCombatStats(context.panelStats, basis, values);
  }
  return { ...current, contributions: values };
}
