import type { CombatResource } from "@/domain/models";
import type {
  CombatPredicate,
  TriggerDefinition,
} from "@/domain/effect-models";
import {
  Kit,
  activate,
  expire,
  has,
  not,
  mv,
  atk,
  perStack,
  n,
  clamp,
  sum,
  product,
  type Val,
} from "./kit";

// WuwaLAB · /characters/camellya/ · forte_1, in hundredths per contact.
// The same amount is spent on each hit of a given action.
const perHit: Readonly<Record<number, number>> = {
  1: 6.15,
  2: 4.57,
  3: 4.98,
  4: 1.8,
  5: 4.74,
  6: 7.36,
  7: 5.48,
  8: 8.3,
  11: 10.55,
  12: 9.47,
  13: 4.49,
  14: 1.6,
  15: 6.64,
  16: 4.89,
  17: 5.21,
  18: 9.47,
  31: 1.6,
};
export const crimsonCost = Object.fromEntries(
  Object.entries(perHit).map(([code, amount]) => [
    "kit-camellya-" + code,
    amount,
  ]),
);
export const pistils: CombatResource = {
  id: "crimson-pistils",
  name: "Pistils écarlates",
  semantic: "character-resource",
  cap: 100,
  notes: [
    "100 à l’Intro et à Ephemeral. Chaque tranche consommée de 10 rend 4 de Concerto.",
  ],
};

const remaining: Val = { kind: "resource", resourceId: pistils.id };
const thresholds = (cost: number): Val => ({
  kind: "floor",
  value: sum(
    1e-8,
    product(0.1, clamp(sum(100, cost, product(-1, remaining)), 0, 100)),
  ),
});

export function crimsonBuds(k: Kit) {
  const { define, actionsOf, on } = k;
  const active = k.key("budding"),
    boost = k.key("consumed-buds"),
    buds = k.key("buds"),
    twining = k.key("twining-ready");
  const moves = actionsOf(...Object.keys(perHit).map(Number));
  const lifetime = {
    duration: { kind: "indefinite" as const },
    endOnSwitchOut: "owner" as const,
  };
  const hits: Omit<TriggerDefinition, "id">[] = [];
  for (const [code, cost] of Object.entries(perHit)) {
    const action = on(Number(code));
    const last: CombatPredicate = {
      kind: "resource",
      comparison: "lte",
      resourceId: pistils.id,
      value: n(cost + 1e-8),
    };
    hits.push(
      {
        event: "damage-dealt",
        predicates: [action, not(has(active))],
        operations: [
          activate(buds),
          {
            kind: "gain-stacks",
            effectId: buds,
            amount: {
              kind: "subtract",
              left: thresholds(cost),
              right: thresholds(0),
            },
          },
        ],
      },
      {
        event: "damage-dealt",
        predicates: [action, has(active), last],
        operations: [expire(active), expire(boost)],
      },
      {
        event: "damage-dealt",
        predicates: [action],
        operations: [
          {
            kind: "resource",
            resourceId: pistils.id,
            operation: "consume-up-to",
            amount: n(cost),
          },
        ],
      },
    );
  }
  define("buds", "Bourgeons écarlates", {
    lifecycle: {
      duration: { kind: "fixed", seconds: 15 },
      stacks: { kind: "independent-expirations", max: 10, initial: 0 },
    },
    triggers: [
      {
        event: "action-start",
        predicates: [on(29)],
        operations: [
          { kind: "resource", resourceId: pistils.id, operation: "set-max" },
        ],
      },
      ...hits,
    ],
  });
  define("budding", "Budding Mode · Sweet Dream", {
    lifecycle: lifetime,
    rules: [
      { mods: [mv(50)], selectors: [moves] },
      { min: 3, mods: [atk(58)] },
      { min: 6, mods: [mv(150)], selectors: [moves] },
    ],
    triggers: [
      {
        event: "action-end",
        predicates: [on(22)],
        operations: [
          { kind: "resource", resourceId: pistils.id, operation: "set-max" },
          activate(active),
          activate(boost),
          {
            kind: "gain-stacks",
            effectId: boost,
            amount: { kind: "effect-stacks", id: buds },
          },
          { kind: "clear-stacks", effectId: buds },
          activate(twining),
        ],
      },
      {
        event:"action-end",
        predicates:[on("kit-camellya-perennial")],
        operations:[
          {kind:"resource",resourceId:pistils.id,operation:"gain",amount:n(50)},
          {kind:"clear-stacks",effectId:buds},
          expire(boost),activate(active),activate(boost),
          {kind:"gain-stacks",effectId:boost,amount:n(10)}
        ],
      },
    ],
  });
  define("consumed-buds", "Sweet Dream · 5 % par bourgeon consommé", {
    initial: false,
    lifecycle: { ...lifetime, stacks: { kind: "shared", max: 10, initial: 0 } },
    rules: [{ mods: [mv(perStack(5))], selectors: [moves] }],
  });
  // The next Twining remains enhanced even when the last Pistil was spent
  // before the switch. It is not tied to the lifetime of Budding Mode.
  define("twining-ready", "Twining · Ephemeral préparé", {
    initial: false,
    lifecycle: lifetime,
  });
  return twining;
}
