import {
  Kit,
  activate,
  amp,
  atk,
  bonus,
  cd,
  clamp,
  cr,
  elem,
  expire,
  fixed,
  gain,
  has,
  mod,
  mv,
  n,
  not,
  atLeast,
  perStack,
  product,
  read,
  sum,
  type,
} from "./kit";
import type { CombatPredicate } from "@/domain/effect-models";
function yangyang(k: Kit) {
  const { passive, window, actionsOf } = k;
  window("song", 0, "Cerulean Song", "action-end", [19], 8, [bonus(8)], {
    selectors: [elem("aero")],
  });
  window("intro", 1, "S1 · Cerulean Song", "action-end", [19], 8, [bonus(15)], {
    selectors: [elem("aero")],
  });
  passive("wind", 3, "S3 · Vent", [bonus(40)], type("resonanceSkill"));
  passive("feather", 4, "S4 · Feather Release", [bonus(95)], actionsOf(22));
  passive("spiral", 5, "S5 · Wind Spirals", [bonus(85)], actionsOf(14));
  window(
    "formation",
    6,
    "S6 · Feather Release",
    "action-end",
    [22],
    20,
    [atk(20)],
    { target: "team" },
  );
}
function aalto(k: Kit) {
  const { passive, define, window, on, actionsOf } = k;
  const shot = actionsOf(1, 2, 3, 4, 5, 6, 8, 9, 11, 21);
  const gate = window(
    "gate",
    0,
    "Gate of Quandary · tirs traversants",
    "action-end",
    [22],
    10,
    [atk(10)],
    { selectors: [shot] },
  );
  const heavy = k.key("precision");
  define("precision", "Premier tir chargé", {
    lifecycle: { duration: { kind: "indefinite" } },
    rules: [{ mods: [cr(100)], selectors: [actionsOf(8, 9)] }],
    triggers: [
      {
        event: "action-start",
        predicates: [on(8, 9)],
        cooldown: { seconds: 30, scope: "owner" },
        operations: [activate(heavy)],
      },
      {
        event: "action-end",
        predicates: [on(8, 9)],
        operations: [expire(heavy)],
      },
    ],
  });
  const mist = window("mist", 0, "Mist Avatar", "action-start", [11], 8, []);
  define("taunt", "S2 · Cible provoquée par Mist Avatar", {
    min: 2,
    rules: [{ mods: [atk(15)], if: [has(mist)] }],
  });
  define("bullet", "S3 · Deux balles à 50 % incluses", {
    min: 3,
    rules: [
      {
        mods: [mv(100)],
        selectors: [actionsOf(1, 2, 3, 4, 5, 6)],
        if: [has(mist)],
      },
    ],
  });
  passive("skill", 4, "S4 · Mist Bullets", [bonus(30)], actionsOf(11, 21));
  window(
    "dash",
    5,
    "S5 · Mistcloak Dash",
    "action-start",
    [21],
    6,
    [bonus(25)],
    { selectors: [elem("aero")] },
  );
  define("gate6", "S6 · Gate of Quandary", {
    min: 6,
    rules: [
      { mods: [cr(8)], if: [has(gate)] },
      { mods: [bonus(50)], selectors: [actionsOf(8, 9)], if: [has(gate)] },
    ],
  });
}
function jiyan(k: Kit) {
  const { passive, define, window, on, actionsOf } = k;
  const qingloong = window(
    "qingloong",
    0,
    "Qingloong · 10 s",
    "action-end",
    [20],
    10,
    [],
  );
  const enhanced = k.key("windqueller");
  const funded: CombatPredicate = {
    kind: "resource",
    resourceId: "resolve",
    comparison: "gte",
    value: n(30),
  };
  const credit = (points: number) => ({
    kind: "resource" as const,
    operation: "gain" as const,
    resourceId: "resolve",
    amount: n(points),
  });
  define("resolve", "Résolution", {
    triggers: [
      ...[1, 1, 5, 4, 20].map((points, index) => ({
        event: "action-end" as const,
        predicates: [on(index + 1)],
        operations: [credit(points)],
      })),
      { event: "action-end", predicates: [on(18)], operations: [credit(30)] },
      {
        event: "action-end",
        predicates: [on(18), atLeast(2)],
        cooldown: { seconds: 15, scope: "owner" },
        operations: [credit(30)],
      },
    ],
  });
  define("windqueller", "Windqueller renforcé", {
    lifecycle: fixed(3),
    rules: [{ mods: [bonus(20)], selectors: [actionsOf(15)] }],
    triggers: [
      {
        event: "action-start",
        predicates: [on(15), has(qingloong)],
        operations: [activate(enhanced)],
      },
      ...[0, 1].map((seq) => ({
        event: "action-start" as const,
        predicates: [
          on(15),
          not(has(qingloong)),
          funded,
          seq ? atLeast(1) : not(atLeast(1)),
        ],
        operations: [
          activate(enhanced),
          {
            kind: "resource" as const,
            operation: "consume" as const,
            resourceId: "resolve",
            amount: n(seq ? 15 : 30),
          },
        ],
      })),
      {
        event: "action-end",
        predicates: [on(15)],
        operations: [expire(enhanced)],
      },
    ],
  });
  window("tactical", 0, "Tactical Strike", "action-end", [18], 15, [atk(10)]);
  window("crit", 0, "Heavenly Balance", "damage-dealt", [], 8, [cd(12)]);
  window(
    "reserve",
    2,
    "S2 · Tactical Strike",
    "action-end",
    [18],
    15,
    [atk(28)],
    { icd: 15 },
  );
  window("storm", 3, "S3 · Emerald Storm", "action-start", [18, 15, 20], 8, [
    cr(16),
    cd(32),
  ]);
  window("heavy", 4, "S4 · Qingloong", "action-start", [20], 30, [bonus(25)], {
    target: "team",
    selectors: [type("heavyAttack")],
  });
  passive(
    "discipline",
    5,
    "S5 · Discipline",
    [mv(120)],
    actionsOf(k.key("proc-follow")),
  );
  const power = k.key("power");
  define("power", "S5 · ATQ par impact", {
    min: 5,
    lifecycle: fixed(8, { stacks: { kind: "shared", max: 15, initial: 0 } }),
    rules: [{ mods: [atk(perStack(3))] }],
    triggers: [
      { event: "damage-dealt", operations: [activate(power), gain(power)] },
      {
        event: "action-end",
        predicates: [on(18)],
        operations: [activate(power), gain(power, 15)],
      },
    ],
  });
  const momentum = k.key("momentum");
  define("momentum", "S6 · Momentum", {
    min: 6,
    initial: true,
    lifecycle: {
      duration: { kind: "indefinite" },
      stacks: { kind: "shared", max: 2, initial: 0 },
    },
    rules: [{ mods: [mv(perStack(120))], selectors: [actionsOf(20)] }],
    triggers: [
      {
        event: "action-end",
        predicates: [on(6, 18, 15, 21, 22, 23)],
        operations: [gain(momentum)],
      },
      {
        event: "action-end",
        predicates: [on(20)],
        operations: [{ kind: "clear-stacks", effectId: momentum }],
      },
    ],
  });
}
function jianxin(k: Kit) {
  k.passive(
    "purify",
    0,
    "Purification Force Field",
    [bonus(20)],
    type("resonanceLiberation"),
  );
  k.window(
    "spiral",
    4,
    "S4 · Primordial Chi Spiral",
    "action-start",
    [24, 25, 26, 27, 28, 29],
    14,
    [bonus(80)],
    { selectors: [type("resonanceLiberation")] },
  );
  const counter = k.strike(
    "counter",
    "Special Chi Counter",
    556.67,
    1,
    "heavyAttack",
  );
  const enable = k.window(
    "punch",
    6,
    "S6 · Pushing Punch",
    "action-end",
    [24],
    5,
    [],
  );
  k.define("special", "S6 · Special Chi Counter", {
    min: 6,
    rules: [
      {
        mods: [
          {
            kind: "action-replacement",
            actionId: k.ids(10)[0],
            replacementActionId: counter,
            condition: has(enable),
          },
        ],
      },
    ],
    initial: true,
    triggers: [
      {
        event: "action-end",
        predicates: [k.on(counter, 10)],
        operations: [expire(enable)],
      },
    ],
  });
}
function rover(k: Kit) {
  const realm = k.key("realm"),
    cap = k.key("aeolian");
  k.window("realm", 0, "Outro · Aeolian Realm", "outro", [], 30, [], {
    target: "team",
  });
  k.define("aeolian", "Aeolian Realm · Plafond d’Érosion", {
    lifecycle: fixed(10, { statusLimit: { ids: ["aero-erosion"], extra: 3 } }),
    triggers: [
      {
        event: "action-hit",
        listenToTeam: true,
        predicates: [has(realm)],
        operations: [activate(cap)],
      },
    ],
  });
  k.window("squall", 0, "Relentless Squall", "action-start", [22], 10, [
    atk(20),
  ]);
  k.passive("breeze", 3, "S3 · Aero", [bonus(15)], elem("aero"));
  k.window(
    "dance",
    4,
    "S4 · Cloudburst Dance",
    "action-start",
    [24, 25],
    5,
    [bonus(15)],
    { selectors: [type("resonanceSkill")] },
  );
  k.passive("storm", 5, "S5 · Omega Storm", [mv(20)], k.actionsOf(17));
  k.passive("flow", 6, "S6 · Unbound Flow", [mv(30)], k.actionsOf(27, 28));
}
function sigrika(k: Kit) {
  const { passive, define, window, on, actionsOf } = k;
  passive(
    "energy",
    0,
    "True Names Aligned · Recharge",
    [bonus(clamp(product(2, sum(read("energyRegen", "panel"), -125)), 0, 50))],
    type("echoSkill"),
  );
  passive("boom", 1, "S1 · Élucidation", [mv(70)], actionsOf(5, 30, 12, 13));
  passive("name", 2, "S2 · Learn My True Name", [mv(120)], actionsOf(25));
  const prep: CombatPredicate = {
    kind: "identity",
    field: "resonanceMode",
    anyOf: ["prepared"],
  };
  const runic = actionsOf(22, 23, 24);
  define("vitality", "Soliskin Vitality · 30 points consommés", {
    rules: [{ mods: [mv(50)], selectors: [runic], if: [prep] }],
  });
  for (const [min, max, cap] of [
    [0, 2, 2],
    [3, 6, 4],
  ]) {
    const key = "gift-" + min,
      id = k.key(key),
      all = actionsOf(22, 23, 24, 25);
    define(key, "Innate Gift?", {
      min,
      max,
      lifecycle: {
        duration: { kind: "indefinite" },
        stacks: { kind: "shared", max: cap },
        endOnSwitchOut: min ? undefined : "owner",
      },
      rules: [
        { mods: [amp(perStack(30))], selectors: [all] },
        {
          min: 6,
          mods: [amp(perStack(15)), mod("defense-ignore", perStack(0.075))],
          selectors: [all],
        },
      ],
      triggers: [
        {
          event: "action-start",
          predicates: [on(22, 23, 24), prep],
          operations: [activate(id), gain(id)],
        },
        ...(min
          ? []
          : [
              {
                event: "action-end" as const,
                predicates: [on(25)],
                operations: [expire(id)],
              },
            ]),
      ],
    });
  }
  window(
    "ally",
    4,
    "S4 · Compétence d’Écho",
    "action-start",
    [],
    20,
    [atk(20)],
    {
      target: "team",
      listenToTeam: true,
      predicates: [{ kind: "action-category", anyOf: ["echoSkill"] }],
    },
  );
  passive("trust", 5, "S5 · Where Trust Leads Me!", [mv(30)], actionsOf(15));
  passive("amp", 6, "S6 · Amplification", [amp(30)]);
}
export const aeroKits: Record<string, (k: Kit) => void> = {
  yangyang,
  aalto,
  jiyan,
  jianxin,
  "rover-aero": rover,
  sigrika,
};
