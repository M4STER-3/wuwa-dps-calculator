import type { CombatPredicate } from "@/domain/effect-models";
import { aemeathFusion, deniaField } from "./fusion-burst";
import {
  Kit,
  activate,
  atk,
  atLeast,
  bonus,
  cd,
  cr,
  elem,
  emit,
  expire,
  fixed,
  gain,
  has,
  ignore,
  isDmg,
  mod,
  mv,
  not,
  perStack,
  type,
} from "./kit";

function chixia(k: Kit) {
  const salvo = "kit-chixia-salvo";
  const stacks = k.window(
    "bullets",
    0,
    "Numbingly Spicy!",
    "damage-dealt",
    [19, salvo],
    10,
    [atk(perStack(1))],
    { cap: 30 },
  );
  k.passive("boom", 0, "Scorching Magazine", [bonus(50)], k.actionsOf(20));
  k.passive("crit", 1, "S1 · Boom Boom", [cr(100)], k.actionsOf(20));
  k.define("finisher", "S3 · Cible sous 50 % de PV", {
    min: 3,
    rules: [
      {
        mods: [bonus(40)],
        selectors: [k.actionsOf(14)],
        if: [
          not({
            kind: "number",
            field: "targetHpRatio",
            comparison: "gte",
            value: 0.5,
          }),
        ],
      },
    ],
  });
  k.define("full", "S5 · 30 balles", {
    min: 5,
    rules: [{ mods: [atk(30)], if: [has(stacks, 30)] }],
  });
  k.window("ally", 6, "S6 · Boom Boom", "action-end", [20], 15, [bonus(25)], {
    target: "team",
    selectors: [type("basicAttack")],
  });
}
function encore(k: Kit) {
  const { passive, window, define, actionsOf } = k;
  const rave = window("rave", 0, "Cosmos Rave", "action-end", [0], 10, []);
  define("vigor", "Cosmos Rave · PV au-dessus de 70 %", {
    rules: [
      {
        mods: [bonus(10)],
        if: [
          has(rave),
          not({
            kind: "number",
            field: "actorHpRatio",
            comparison: "lte",
            value: 0.7,
          }),
        ],
      },
    ],
  });
  window(
    "fire",
    0,
    "Flaming Woolies et Cosmos Rampage",
    "action-start",
    [11, 22],
    10,
    [bonus(10)],
    { selectors: [elem("fusion")] },
  );
  window(
    "lamb",
    1,
    "S1 · Attaque normale",
    "damage-dealt",
    [],
    6,
    [bonus(perStack(3))],
    { predicates: [isDmg("basicAttack")], cap: 4, selectors: [elem("fusion")] },
  );
  passive(
    "rupture",
    3,
    "S3 · Cloudy Frenzy et Cosmos Rupture",
    [mv(40)],
    actionsOf(31, 32),
  );
  window(
    "formation",
    4,
    "S4 · Cosmos Rupture",
    "action-end",
    [32],
    30,
    [bonus(20)],
    { target: "team", selectors: [elem("fusion")] },
  );
  passive(
    "skill",
    5,
    "S5 · Compétence de résonance",
    [bonus(35)],
    type("resonanceSkill"),
  );
  window(
    "lost",
    6,
    "S6 · Lost Lamb",
    "damage-dealt",
    [],
    10,
    [atk(perStack(5))],
    { predicates: [has(rave)], cap: 5 },
  );
}
function mortefi(k: Kit) {
  const { define, passive, window, actionsOf, on } = k;
  window("fury", 0, "Fury Fugue", "action-end", [11], 8, [bonus(25)], {
    selectors: [actionsOf(19)],
  });
  const shot = k.ids(14)[0],
    index = k.key("icd");
  const field: CombatPredicate = { kind: "on-field", value: true };
  const cooldown = {
    seconds: 0.35,
    scope: "custom" as const,
    customKey: index,
  };
  const fire = emit(shot, 0, "coordinated");
  for (const [min, max, seconds] of [
    [0, 3, 10],
    [4, 6, 17],
  ]) {
    const key = "rhapsody-" + min,
      id = k.key(key);
    define(key, "Burning Rhapsody · " + seconds + " s", {
      min,
      max,
      lifecycle: fixed(seconds, {
        stacks: { kind: "shared", max: 50, initial: 0 },
      }),
      rules: [
        { mods: [bonus(perStack(1.5))], selectors: [actionsOf(14)] },
        { mods: [cd(30)], selectors: [actionsOf(14)], min: 3 },
      ],
      triggers: [
        {
          event: "action-end",
          predicates: [on(13)],
          operations: [expire(id), activate(id)],
        },
        {
          event: "damage-dealt",
          listenToTeam: true,
          predicates: [
            has(k.key("active-" + min)),
            field,
            isDmg("basicAttack"),
          ],
          cooldown,
          operations: [fire],
        },
        {
          event: "damage-dealt",
          listenToTeam: true,
          predicates: [
            has(k.key("active-" + min)),
            field,
            isDmg("heavyAttack"),
          ],
          cooldown,
          operations: [fire, fire],
        },
        {
          event: "damage-dealt",
          predicates: [on(14), has(k.key("active-" + min))],
          cooldown: { seconds: 0.35, scope: "owner" },
          operations: [gain(id)],
        },
      ],
    });
    const active = k.key("active-" + min);
    define("active-" + min, "Burning Rhapsody", {
      min,
      max,
      lifecycle: fixed(seconds),
      triggers: [
        {
          event: "action-end",
          predicates: [on(13)],
          operations: [activate(active)],
        },
      ],
    });
    define("skill-" + min, "S1 · Marcato après compétence", {
      min: Math.max(1, min),
      max,
      triggers: [
        {
          event: "action-start",
          listenToTeam: true,
          predicates: [
            has(active),
            field,
            { kind: "action-category", anyOf: ["resonanceSkill"] },
          ],
          cooldown,
          operations: [fire, fire],
        },
      ],
    });
  }
  const half = k.variant("burst", 14, 0.5, "Marcato · S5");
  define("burst", "S5 · Passionate Variation et Fury Fugue", {
    min: 5,
    triggers: [
      {
        event: "damage-dealt",
        predicates: [on(11, 19)],
        operations: Array.from({ length: 4 }, () =>
          emit(half, 0, "coordinated"),
        ),
      },
    ],
  });
  passive(
    "burst-critical",
    5,
    "S3 · Marcato renforcé",
    [cd(30)],
    actionsOf(half),
  );
  window(
    "formation",
    6,
    "S6 · Violent Finale",
    "action-start",
    [13],
    20,
    [atk(20)],
    { target: "team" },
  );
}
function lupa(k: Kit) {
  const { passive, window, define, on, actionsOf } = k;
  const id = k.key("hunt");
  const state = (id: string): CombatPredicate => ({ kind: "state-active", id });
  const boss: CombatPredicate = {
    kind: "or",
    predicates: [state("boss-4C"), state("boss-3C")],
  };
  const fusion = elem("fusion");
  define("hunt", "Pack Hunt et Glory", {
    target: "team",
    lifecycle: fixed(35, { stacks: { kind: "shared", max: 3, initial: 1 } }),
    rules: [
      { mods: [atk(perStack(6))], if: [boss] },
      { mods: [bonus(10)], selectors: [fusion], if: [boss] },
      {
        mods: [bonus(10)],
        selectors: [fusion],
        if: [
          boss,
          { kind: "or", predicates: [atLeast(3), state("team-fusion-3")] },
        ],
      },
      ...[1, 2, 3].map((count, i) => ({
        mods: [mod("resistance-ignore", [0.03, 0.06, 0.15][i])],
        selectors: [fusion],
        if: [not(atLeast(3)), state("team-fusion-" + count)],
      })),
      { mods: [mod("resistance-ignore", 0.15)], min: 3, selectors: [fusion] },
    ],
    triggers: [
      {
        event: "action-start",
        predicates: [on(27)],
        operations: [expire(id), activate(id)],
      },
      {
        event: "intro",
        listenToTeam: true,
        predicates: [has(id)],
        operations: [gain(id)],
      },
      {
        event: "action-end",
        predicates: [on(34), not(atLeast(6))],
        operations: [expire(id)],
      },
    ],
  });
  window("glory", 1, "S1 · Fire-Kissed Glory", "action-start", [27], 10, [
    cr(20),
  ]);
  window(
    "fire",
    2,
    "S2 · Chasse en meute",
    "action-start",
    [27, 6, 7, 11],
    30,
    [bonus(perStack(20))],
    { target: "team", selectors: [fusion], cap: 2 },
  );
  passive("nowhere", 3, "S3 · Nowhere to Run!", [mv(100)], actionsOf(34));
  passive(
    "climax",
    4,
    "S4 · Dance With the Wolf: Climax",
    [mv(125)],
    actionsOf(25),
  );
  window("lib", 5, "S5 · Intro", "action-start", [33, 34], 10, [bonus(15)], {
    selectors: [type("resonanceLiberation")],
  });
  passive(
    "ignore",
    6,
    "S6 · Climax, Glory et Nowhere to Run!",
    [ignore(30)],
    actionsOf(25, 27, 34),
  );
}
export const fusionKits: Record<string, (k: Kit) => void> = {
  denia: deniaField,
  aemeath: aemeathFusion,
  chixia,
  encore,
  mortefi,
  lupa,
};
