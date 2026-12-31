import type {
  CombatEventKind,
  CombatPredicate,
  EffectDefinition,
  EffectLifecycle,
  EffectModifier,
  EffectRuleDefinition,
  EffectSelector,
  EffectTargetScope,
  RuntimeStat,
  TriggerDefinition,
  TriggerOperation,
  ValueExpression,
} from "@/domain/effect-models";
import type { DamageType } from "@/domain/damage-engine";
import type {
  CombatAction,
  CombatEffect,
  Element,
  Resonator,
  SourceMetadata,
} from "@/domain/models";

/* Definitions are authored here in the closed combat language. Only IDs are
 * resolved against the catalog. No formula is parsed from a description. */
type Modifier = EffectRuleDefinition["modifiers"][number];
type Trigger = Omit<TriggerDefinition, "id">;
interface Spec {
  statuses?: EffectDefinition["statuses"];
  target?: EffectTargetScope;
  min?: number;
  max?: number;
  rules?: readonly Rule[];
  triggers?: readonly Trigger[];
  lifecycle?: EffectLifecycle;
  initial?: boolean;
}
interface Rule {
  mods: readonly Modifier[];
  selectors?: readonly EffectSelector[];
  if?: readonly CombatPredicate[];
  min?: number;
  name?: string;
}
export type Val = ValueExpression;
export const n = (value: number): Val => ({ kind: "constant", value });
export const num = (v: Val | number) => (typeof v === "number" ? n(v) : v);
export const product = (...args: (number | Val)[]): Val => ({
  kind: "multiply",
  values: args.map(num),
});
export const sum = (...args: (number | Val)[]): Val => ({
  kind: "add",
  values: args.map(num),
});
export const clamp = (value: Val, min: number, max: number): Val => ({
  kind: "clamp",
  min,
  max,
  value,
});
export const read = (
  stat: RuntimeStat,
  view: "panel" | "effective" = "effective",
): Val => ({ kind: "stat", stat, view });
export const stacks: Val = { kind: "stacks" };
export const perStack = (v: number) => product(v, stacks);
export const threshold = (threshold: number, then: number | Val): Val => ({
  kind: "stack-threshold",
  threshold,
  then: num(then),
  otherwise: n(0),
});
export const stat = (
  stat: RuntimeStat,
  value: Val | number,
  mode: "flat" | "percent" = "flat",
): Modifier => ({
  kind: "runtime-stat",
  stat,
  value: num(value),
  mode,
  stacking: "additive",
});
export const atk = (v: Val | number) => stat("attack", v, "percent");
export const cr = (v: Val | number) => stat("critRate", v);
export const cd = (v: Val | number) => stat("critDamage", v);
export const mv = (v: Val | number): Modifier => ({
  kind: "motion-value",
  mode: "relative-additive",
  value: num(v),
  stacking: "additive",
});
export const mod = (
  kind: EffectModifier["kind"],
  value: number | Val,
): EffectModifier => ({
  kind,
  stacking: "additive",
  ...(typeof value === "number" ? { value } : { valueExpression: value }),
});
export const bonus = (value: number | Val) => mod("all-damage-bonus", value);
export const amp = (value: number | Val) => mod("damage-amplification", value);
export const ignore = (percent: number) => mod("defense-ignore", percent / 100);
export const type = (...anyOf: DamageType[]): EffectSelector => ({
  kind: "damage-type",
  anyOf,
});
export const elem = (...anyOf: Element[]): EffectSelector => ({
  kind: "element",
  anyOf,
});
export const has = (id: string, minStacks?: number): CombatPredicate => ({
  kind: "has-effect",
  id,
  minStacks,
});
export const statusSignal = (...anyOf: string[]): CombatPredicate => ({
  kind: "identity",
  field: "eventSourceId",
  anyOf,
});
export const onTarget = (id: string, minStacks?: number): CombatPredicate => ({
  kind: "target-has-status",
  id,
  minStacks,
});
export const not = (predicate: CombatPredicate): CombatPredicate => ({
  kind: "not",
  predicate,
});
export const atLeast = (v: number): CombatPredicate => ({
  kind: "state-active",
  id: "sequence-at-least-" + v,
});
export const when = (...anyOf: string[]): CombatPredicate => ({
  kind: "identity",
  field: "actionId",
  anyOf,
});
export const isDmg = (...anyOf: DamageType[]): CombatPredicate => ({
  kind: "identity",
  field: "damageType",
  anyOf,
});
export const activate = (effectId: string): TriggerOperation => ({
  kind: "activate-effect",
  effectId,
});
export const expire = (effectId: string): TriggerOperation => ({
  kind: "expire-effect",
  effectId,
});
export const gain = (effectId: string, amount = 1): TriggerOperation => ({
  kind: "gain-stacks",
  effectId,
  amount: n(amount),
});
export const emit = (
  actionId: string,
  delaySeconds = 0,
  attribution: "coordinated" | "follow-up" | "direct" | "summon" = "follow-up",
): TriggerOperation => ({
  kind: "emit-action",
  action: {
    actionId,
    delaySeconds,
    attribution,
    snapshot: { stats: "hit", stacks: "tick" },
  },
});
export const fixed = (
  seconds: number,
  extra: Partial<EffectLifecycle> = {},
): EffectLifecycle => ({
  duration: { kind: "fixed", seconds },
  uniqueness: "refresh-existing",
  ...extra,
});
const source: SourceMetadata = {
  kind: "verified-game-data",
  source: "GameDatabase V1 · talents et chaînes · 17/08/2026",
};
type Code = string | number;
export class Kit {
  effects: CombatEffect[] = [];
  actions: CombatAction[] = [];
  constructor(public readonly r: Resonator) {}
  key(label: string) {
    return "lab-" + this.r.id + "-" + label;
  }
  ids = (...codes: Code[]) =>
    codes.map((code) => {
      if (typeof code === "string") return code;
      const suffix = String(code).padStart(3, "0");
      const matches = this.r.combat?.actions.filter(
        (a) =>
          a.id === "kit-" + this.r.id + "-" + code ||
          (a.id.includes("-attr-") && a.id.endsWith(suffix)),
      );
      if (matches?.length !== 1)
        throw Error("Ambiguous or missing skill " + this.r.id + " " + code);
      return matches[0].id;
    });
  actionsOf = (...codes: Code[]): EffectSelector => ({
    kind: "action-id",
    anyOf: this.ids(...codes),
  });
  on = (...codes: Code[]) => when(...this.ids(...codes));
  define = (key: string, label: string, spec: Spec) => {
    const id = this.key(key),
      target = spec.target ?? "self";
    const definition: EffectDefinition = {
      id,
      label,
      source: {
        type: spec.min ? "resonance-chain" : "resonator",
        label: this.r.name + " · " + label,
        id: this.r.id,
        metadata: source,
      },
      target,
      minSequence: spec.min,
      maxSequence: spec.max,
      activationPolicy:
        (spec.initial ?? !spec.triggers?.length)
          ? "initially-active"
          : "triggered",
      rules: (spec.rules ?? []).map((rule, i) => ({
        id: id + "-" + i,
        label: rule.name ?? label,
        accounting: "runtime",
        requiredSequence: rule.min ?? spec.min,
        modifiers: rule.mods,
        selectors: rule.selectors,
        predicates: rule.if,
      })),
      lifecycle: spec.lifecycle,
      statuses: spec.statuses,
      triggers: spec.triggers?.map((t, i) => ({ ...t, id: id + "-t" + i })),
    };
    this.effects.push({
      id,
      name: label,
      sourceId: this.r.id,
      source,
      trigger:
        definition.triggers?.map((t) => t.event).join(" / ") ?? "passive",
      effect: label,
      target:
        target === "incoming-resonator" || target === "active-resonator"
          ? "team"
          : target,
      structuredEffect: definition,
    });
    return id;
  };
  passive = (
    key: string,
    min: number,
    label: string,
    mods: readonly Modifier[],
    ...selectors: EffectSelector[]
  ) => this.define(key, label, { min, rules: [{ mods, selectors }] });
  window = (
    key: string,
    min: number,
    label: string,
    event: CombatEventKind,
    codes: readonly Code[],
    seconds: number,
    mods: readonly Modifier[],
    opts: {
      target?: EffectTargetScope;
      selectors?: EffectSelector[];
      cap?: number;
      icd?: number;
      predicates?: CombatPredicate[];
      endOnSwitchOut?: EffectLifecycle["endOnSwitchOut"];
      max?: number;
      listenToTeam?: boolean;
    } = {},
  ) => {
    const id = this.key(key);
    return this.define(key, label, {
      min,
      max: opts.max,
      target: opts.target,
      lifecycle: fixed(seconds, {
        endOnSwitchOut:
          opts.endOnSwitchOut ??
          (opts.target === "incoming-resonator"
            ? "affected-recipient"
            : undefined),
        ...(opts.cap
          ? { stacks: { kind: "shared", max: opts.cap, initial: 0 } }
          : {}),
      }),
      rules: [{ mods, selectors: opts.selectors }],
      triggers: [
        {
          event,
          listenToTeam: opts.listenToTeam,
          predicates: [
            ...(codes.length ? [this.on(...codes)] : []),
            ...(opts.predicates ?? []),
          ],
          ...(opts.icd
            ? { cooldown: { seconds: opts.icd, scope: "owner" } }
            : {}),
          operations: [activate(id), ...(opts.cap ? [gain(id)] : [])],
        },
      ],
    });
  };
  variant = (
    key: string,
    code: number,
    factor: number,
    name: string,
    damageType?: DamageType,
  ) => {
    const id = this.key("proc-" + key),
      base = this.r.combat!.actions.find((a) => a.id === this.ids(code)[0])!;
    const times = (groups: CombatAction["multipliers"]) =>
      groups.map((g) => ({ ...g, percent: g.percent * factor }));
    this.actions.push({
      ...base,
      id,
      name,
      damageType: damageType ?? base.damageType,
      multipliers: times(base.multipliers),
      multipliersByTalentLevel: Object.fromEntries(
        Object.entries(base.multipliersByTalentLevel ?? {}).map(
          ([level, groups]) => [level, times(groups!)],
        ),
      ),
    });
    return id;
  };
  strike = (
    key: string,
    name: string,
    percent: number,
    hits = 1,
    damageType: DamageType = "outroSkill",
    scale: "attack" | "hp" | "defense" = "attack",
  ) => {
    const id = this.key("proc-" + key),
      timing = { value: null, confidence: "unknown" as const };
    this.actions.push({
      id,
      name,
      talent: "outroSkill",
      damageType,
      level: 10,
      multipliers: [{ percent, hits }],
      scaling: "damage",
      scalingAttribute: scale,
      source,
      castDurationSeconds: timing,
      recoverySeconds: timing,
      hitTimingsSeconds: timing,
    });
    return id;
  };
}
