import type {
  CombatEventKind,
  CombatPredicate,
  EffectDefinition,
  EffectLifecycle,
  EffectRuleDefinition,
  EffectSelector,
  EffectTargetScope,
  TriggerDefinition,
  ValueExpression,
} from "@/domain/effect-models";
import type { CombatEffect, SourceMetadata } from "@/domain/models";
import { activate, gain } from "../effects/kit";
export const source: SourceMetadata = {
  kind: "verified-game-data",
  source: "Encore · Équipement · Release du 17/08/2026",
};
export const cast = (...anyOf: string[]): CombatPredicate => ({
  kind: "action-category",
  anyOf,
});
export const signal = (...anyOf: string[]): CombatPredicate => ({
  kind: "identity",
  field: "eventSourceId",
  anyOf,
});
export const category = (...anyOf: string[]): EffectSelector => ({
  kind: "action-category",
  anyOf,
});
export const ranked = (
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
): ValueExpression => ({
  kind: "rank",
  values: { 1: a, 2: b, 3: c, 4: d, 5: e },
});
export type Mods = EffectRuleDefinition["modifiers"];
export type GearRule = {
  mods: Mods;
  select?: EffectSelector[];
  test?: CombatPredicate[];
};
type Spec = {
  target?: EffectTargetScope;
  rules: GearRule[];
  lifecycle?: EffectLifecycle;
  triggers?: Omit<TriggerDefinition, "id">[];
};
type Window = {
  target?: EffectTargetScope;
  when?: CombatPredicate[];
  select?: EffectSelector[];
  test?: CombatPredicate[];
  cap?: number;
  icd?: number;
  refresh?: EffectLifecycle["refresh"];
  individual?: boolean;
  end?: EffectLifecycle["endOnSwitchOut"];
  team?: boolean;
};
export function equipment(
  id: string,
  name: string,
  type: "sonata" | "weapon" | "echo",
  keys: Readonly<Record<string, string>> = {},
) {
  const key = (tag: string) => keys[tag] ?? "equip-" + id + "-" + tag;
  function define(tag: string, label: string, s: Spec): CombatEffect {
    const target = s.target ?? "self";
    const uid = key(tag);
    const title = name + " · " + label;
    const definition: EffectDefinition = {
      id: uid,
      label: title,
      source: { type, id, label: name, metadata: source },
      target,
      activationPolicy: s.triggers ? "triggered" : "initially-active",
      lifecycle: s.lifecycle,
      rules: s.rules.map(({ mods, select, test }, i) => ({
        id: uid + "-" + i,
        label: title,
        accounting: "runtime",
        modifiers: mods,
        selectors: select,
        predicates: test,
      })),
      triggers: s.triggers?.map((t, i) => ({ ...t, id: uid + "-t" + i })),
    };
    return {
      id: uid,
      name: title,
      sourceId: id,
      source,
      effect: title,
      target:
        target === "incoming-resonator" || target === "active-resonator"
          ? "team"
          : target,
      trigger: s.triggers?.map((t) => t.event).join(" / ") ?? "passive",
      structuredEffect: definition,
    };
  }
  const always = (
    tag: string,
    label: string,
    mods: Mods,
    ...select: EffectSelector[]
  ) => define(tag, label, { rules: [{ mods, select }] });
  function buff(
    tag: string,
    label: string,
    event: CombatEventKind,
    seconds: number,
    mods: Mods,
    opts: Window = {},
  ): CombatEffect {
    const uid = key(tag),
      cap = opts.cap;
    return define(tag, label, {
      target: opts.target,
      lifecycle: {
        duration:
          seconds > 0 ? { kind: "fixed", seconds } : { kind: "indefinite" },
        uniqueness: "refresh-existing",
        refresh: opts.refresh ?? "reset-duration",
        endOnSwitchOut: opts.end,
        ...(cap
          ? {
              stacks: {
                kind: opts.individual ? "independent-expirations" : "shared",
                initial: 0,
                max: cap,
              },
            }
          : {}),
      },
      rules: [{ mods, select: opts.select, test: opts.test }],
      triggers: [
        {
          event,
          predicates: opts.when,
          listenToTeam: opts.team,
          ...(opts.icd
            ? { cooldown: { seconds: opts.icd, scope: "owner" as const } }
            : {}),
          operations: [activate(uid), ...(cap ? [gain(uid)] : [])],
        },
      ],
    });
  }
  return { id, key, always, buff, define };
}
