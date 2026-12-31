import type { DamageTarget } from "./damage-engine";
import { resolveActiveEffects } from "./effect-engine";
import type {
  ActiveEffectInstance,
  EffectModifier,
  EffectRuleDefinition,
} from "./effect-models";
import type { FinalStats } from "./models";
import {
  isNegativeKind,
  calculateNegativeStatusDamage,
  negativeStatusElement,
} from "./negative-status-damage";
import type { CombatEvent, TargetState } from "./state-engine";

type Member = { level: number; stats: FinalStats; sequence: number };
type TickContext = {
  event: CombatEvent;
  target: DamageTarget;
  state: TargetState;
  members: Readonly<Record<string, Member>>;
  active: readonly ActiveEffectInstance[];
  activeActorId?: string;
  muted?: readonly string[];
};

/** Level-scaled ailments do not inherit a basic/skill ATK multiplier, weapon
 * damage, ordinary crit or generic party amplification. Only their own
 * categories and target DEF/RES reductions are considered here. */
export function resolveStatusTick({
  event,
  target,
  state,
  members,
  active,
  activeActorId,
  muted,
}: TickContext) {
  const { payload, timestamp, targetId } = event;
  const key = payload?.statusKey;
  const kind = payload?.negativeStatusKind;
  if (
    event.kind !== "status-tick" ||
    typeof key !== "string" ||
    !isNegativeKind(kind)
  )
    return;
  const current = state.statuses[key];
  const snapshot = typeof payload?.stacks === "number";
  if (!snapshot && (!current || current.clockId !== payload?.clockId)) return;
  const actorId = snapshot ? event.ownerId : current.sourceOwnerId;
  const source = members[actorId];
  const category = event.sourceId!;
  const stacks = Number(snapshot ? payload!.stacks : current.stacks);
  if (!source || !(stacks > 0)) return;
  const actionId = event.actionId ?? "status-" + category;
  const rules: ActiveEffectInstance[] = [];
  for (const instance of active) {
    if (muted?.includes(instance.ownerId) && instance.ownerId !== actorId)
      continue;
    const definition = instance.definition;
    const selected: EffectRuleDefinition[] = [];
    for (const rule of definition.rules) {
      if (
        (rule.requiredSequence ?? 0) >
        (members[instance.ownerId]?.sequence ?? 0)
      )
        continue;
      const targeted = rule.selectors?.some(
        (s) =>
          (s.kind === "action-category" && s.anyOf.includes(category)) ||
          (s.kind === "action-id" && s.anyOf.includes(actionId)),
      );
      const modifiers = rule.modifiers.filter(
        (m) =>
          (definition.target === "enemy" &&
            (m.kind === "defense-reduction" ||
              m.kind === "resistance-reduction")) ||
          (targeted &&
            (m.kind === "damage-amplification" ||
              m.kind === "all-damage-bonus" ||
              m.kind === "fixed-crit-override")),
      );
      if (modifiers.length) selected.push({ ...rule, modifiers });
    }
    if (selected.length)
      rules.push({
        ...instance,
        definition: { ...definition, rules: selected },
      });
  }
  for (const status of Object.values(state.statuses)) {
    const modifiers = status.definition.modifiers?.filter(
      (m): m is EffectModifier =>
        m.kind === "defense-reduction" || m.kind === "resistance-reduction",
    );
    const id = status.definition.id,
      ownerId = status.sourceOwnerId;
    if (!modifiers?.length || (muted?.includes(ownerId) && ownerId !== actorId))
      continue;
    rules.push({
      id: "status:" + id + ":" + ownerId,
      ownerId,
      stacks: status.stacks,
      definition: {
        id: "status:" + id,
        label: status.definition.label,
        source: { type: "system", id: ownerId, label: status.definition.label },
        target: "enemy",
        rules: [
          {
            id: "status-rule:" + id,
            label: status.definition.label,
            accounting: "runtime",
            modifiers,
          },
        ],
      },
    });
  }
  const resolution = resolveActiveEffects(rules, {
    actorId,
    targetId,
    element: negativeStatusElement[kind],
    actionId,
    actionCategories: ["status", category],
    teamMemberIds: Object.keys(members),
    combatContext: {
      timestamp,
      actorId,
      ownerId: actorId,
      targetId,
      onField: !activeActorId || activeActorId === actorId,
      panelStats: source.stats,
      targetStatuses: Object.fromEntries(
        Object.values(state.statuses).map((s) => [s.definition.id, s.stacks]),
      ),
    },
  });
  const mod = resolution.damageModifiers;
  const damage = calculateNegativeStatusDamage({
    kind,
    attackerLevel: source.level,
    target,
    stacks,
    motionValueBasisPointsOverride:
      typeof payload?.motionValueBasisPointsOverride === "number"
        ? payload.motionValueBasisPointsOverride
        : undefined,
    multiplierIncreasePercent:
      typeof payload?.multiplierIncreasePercent === "number"
        ? payload.multiplierIncreasePercent
        : undefined,
    defenseReduction: mod.defenseReduction,
    resistanceReduction: mod.resistanceReduction,
    totalDamageBonusPercent: mod.allDamageBonusPercent,
    damageAmplificationPercent: mod.damageAmplificationPercent,
    critOverride: resolution.overrides.fixedCrit,
  });
  let next: CombatEvent | undefined;
  let updated = state;
  const cadence = current?.definition.damage;
  if (!snapshot && cadence?.intervalSeconds) {
    const statuses = { ...state.statuses };
    const keep = active.some(
      (e) => e.definition.lifecycle?.preserveTickStacks === category,
    );
    const remain = keep
      ? stacks
      : cadence.consume === "one"
        ? stacks - 1
        : cadence.consume === "half"
          ? Math.floor(stacks / 2)
          : stacks;
    if (remain < 1) delete statuses[key];
    else {
      statuses[key] = { ...current, stacks: remain };
      const factor =
        active.find((e) => e.definition.lifecycle?.tickScale?.id === category)
          ?.definition.lifecycle?.tickScale?.factor ?? 1;
      const at = timestamp + cadence.intervalSeconds * factor;
      next = {
        ...event,
        id: "tick:" + current.clockId + ":" + at,
        timestamp: at,
        ownerId: actorId,
        actorId,
        originEventId: event.id,
        depth: 0,
      };
    }
    updated = { ...state, statuses };
  }
  const actual = payload?.actualStacks ?? payload?.poolBefore;
  return {
    actorId,
    actionId,
    source,
    damage: {
      ...damage,
      ...(typeof actual === "number"
        ? { stacks: actual, scalingLimit: stacks }
        : {}),
      ...(typeof payload?.spentStacks === "number"
        ? { trailSpent: payload.spentStacks }
        : {}),
    },
    audit: resolution.audit,
    updated,
    next,
    remaining: updated.statuses[key]?.stacks ?? 0,
  };
}
