import {
  Kit,
  activate,
  amp,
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
  statusSignal,
  isDmg,
  mv,
  n,
  not,
  perStack,
  stat,
  type,
  when,
} from "./kit";
import type { CombatPredicate } from "@/domain/effect-models";

const field: CombatPredicate = { kind: "on-field", value: true };
function sanhua(k: Kit) {
  const { window, passive, actionsOf, define, on } = k;
  // The three creations are not three separate player inputs. The first
  // Detonate contact shatters only the ones placed by the preceding actions.
  for (const [creation, burst, lifetime, title] of [
    [14, 19, 5, "Glacier"],
    [11, 20, 5, "Ice Prism"],
    [26, 21, 8, "Ice Thorn"],
  ] as const) {
    const key = "creation-" + creation;
    const id = k.key(key);
    const fire = k.ids(burst)[0];
    define(key, title, {
      lifecycle: fixed(lifetime),
      triggers: [
        {
          event: "action-hit",
          hitIndex: 0,
          predicates: [on(creation)],
          operations: [
            activate(id),
            {
              kind: "emit-event",
              eventKind: "custom",
              delaySeconds: lifetime - 0.000001,
              signal: id,
            },
          ],
        },
        {
          event: "action-hit",
          hitIndex: 0,
          predicates: [on(18), has(id)],
          operations: [expire(id), emit(fire)],
        },
        {
          event: "custom",
          predicates: [atLeast(5), statusSignal(id), has(id)],
          operations: [expire(id), emit(fire)],
        },
        {
          event: "action-start",
          predicates: [on(burst)],
          operations: [expire(id)],
        },
      ],
    });
  }
  window("ice", 0, "Frozen Thorn", "action-end", [26], 8, [bonus(20)], {
    selectors: [actionsOf(11)],
  });
  window("burst", 0, "Ice Burst", "action-end", [5], 8, [bonus(20)], {
    selectors: [actionsOf(19, 20, 21)],
  });
  window("basic", 1, "S1 · Cinquième attaque", "action-end", [5], 10, [cr(15)]);
  define("target", "S3 · Cible sous 70 % de PV", {
    min: 3,
    rules: [
      {
        mods: [bonus(35)],
        if: [
          not({
            kind: "number",
            field: "targetHpRatio",
            comparison: "gte",
            value: 0.7,
          }),
        ],
      },
    ],
  });
  const next = k.key("detonate");
  define("detonate", "S4 · Detonate", {
    min: 4,
    lifecycle: fixed(5),
    rules: [{ mods: [bonus(120)], selectors: [actionsOf(18)] }],
    triggers: [
      {
        event: "action-start",
        predicates: [on(14)],
        operations: [activate(next)],
      },
      { event: "action-end", predicates: [on(18)], operations: [expire(next)] },
    ],
  });
  passive("ice-crit", 5, "S5 · Ice Burst", [cd(100)], actionsOf(19, 20, 21));
  window(
    "formation",
    6,
    "S6 · Ice Prism et Glacier",
    "damage-dealt",
    [19, 20],
    20,
    [atk(perStack(10))],
    { target: "team", cap: 2 },
  );
}
function baizhi(k: Kit) {
  const { window, define, on } = k;
  const bar = k.key("concentration"),
    cold = k.key("cold");
  define("concentration", "Concentration", {
    min: 2,
    initial: true,
    lifecycle: {
      duration: { kind: "indefinite" },
      stacks: { kind: "shared", max: 4, initial: 0 },
    },
    rules: [{ mods: [] }],
    triggers: [
      {
        event: "action-end",
        predicates: [on(1, 2, 3, 4)],
        operations: [gain(bar)],
      },
      {
        event: "action-start",
        predicates: [on(11), has(bar, 4)],
        operations: [activate(cold)],
      },
      {
        event: "action-end",
        predicates: [on(11, 7)],
        operations: [{ kind: "clear-stacks", effectId: bar }],
      },
    ],
  });
  define("cold", "S2 · Emergency Plan", {
    min: 2,
    lifecycle: fixed(12),
    rules: [
      { mods: [bonus(15)], selectors: [elem("glacio")] },
      { mods: [stat("healingBonus", 15)] },
    ],
    initial: false,
  });
  window("intro", 3, "S3 · Overflowing Frost", "action-start", [18], 10, [
    stat("hp", 12, "percent"),
  ]);
  const strike = k.ids(14)[0];
  define("union", "Momentary Union · Remnant Entities", {
    triggers: [
      {
        event: "action-end",
        predicates: [on(13)],
        operations: [1, 2, 3, 4].map((t) =>
          emit(strike, t * 2.5, "coordinated"),
        ),
      },
      {
        event: "action-end",
        predicates: [on(13), atLeast(4)],
        operations: [5, 6].map((t) => emit(strike, t * 2.5, "coordinated")),
      },
    ],
  });
  k.passive(
    "entity",
    4,
    "S4 · Remnant Entities",
    [
      {
        kind: "motion-value",
        mode: "additive-percent",
        stacking: "additive",
        value: n(1.2),
      },
    ],
    k.actionsOf(14),
  );
}
function lingyang(k: Kit) {
  const { passive, window, define, on, actionsOf } = k;
  passive("awakening", 0, "Lion Awakens", [bonus(50)], actionsOf(19));
  window("vigor", 0, "Lion’s Vigor", "action-end", [15], 14, [bonus(50)], {
    selectors: [elem("glacio")],
  });
  const id = k.key("mountain");
  define("mountain", "Mountain Roamer", {
    lifecycle: fixed(3),
    rules: [
      {
        mods: [
          {
            kind: "motion-value",
            mode: "multiplier",
            stacking: "additive",
            value: n(250),
          },
        ],
        selectors: [actionsOf(23)],
      },
    ],
    triggers: [
      {
        event: "action-end",
        predicates: [on(21, 22)],
        operations: [activate(id)],
      },
      { event: "action-end", predicates: [on(23)], operations: [expire(id)] },
    ],
  });
  window(
    "lion",
    3,
    "S3 · Lion’s Vigor · attaques normales",
    "action-end",
    [15],
    14,
    [bonus(20)],
    { selectors: [type("basicAttack")] },
  );
  window(
    "skill",
    3,
    "S3 · Lion’s Vigor · compétence",
    "action-end",
    [15],
    14,
    [bonus(10)],
    { selectors: [type("resonanceSkill")] },
  );
  window("outro", 4, "S4 · Frosty Marks", "outro", [], 30, [bonus(20)], {
    target: "team",
    selectors: [elem("glacio")],
  });
  define("extra", "S5 · Strive", {
    min: 5,
    triggers: [
      {
        event: "action-end",
        predicates: [on(15)],
        operations: [
          emit(
            k.strike(
              "strive",
              "Strive · Lion’s Vigor",
              200,
              1,
              "resonanceLiberation",
            ),
          ),
        ],
      },
    ],
  });
  const next = k.key("next");
  define("next", "S6 · Attaque après Mountain Roamer", {
    min: 6,
    lifecycle: fixed(3),
    rules: [{ mods: [bonus(100)], selectors: [type("basicAttack")] }],
    triggers: [
      {
        event: "action-end",
        predicates: [on(23)],
        operations: [activate(next)],
      },
      {
        event: "action-end",
        predicates: [isDmg("basicAttack")],
        operations: [expire(next)],
      },
    ],
  });
}
function zhezhi(k: Kit) {
  const { window, define, on } = k;
  window(
    "brush",
    0,
    "Stroke of Genius et Creation’s Zenith",
    "action-start",
    [22, 23],
    27,
    [atk(perStack(6))],
    { cap: 3 },
  );
  window("zenith", 1, "S1 · Creation’s Zenith", "action-start", [23], 27, [
    cr(10),
  ]);
  window(
    "ink",
    3,
    "S3 · Manifestation",
    "action-start",
    [9, 10, 26, 22, 23],
    27,
    [atk(perStack(15))],
    { cap: 3 },
  );
  window("ally", 4, "S4 · Living Canvas", "action-start", [0], 30, [atk(20)], {
    target: "team",
  });
  const spirit = k.ids(14)[0],
    extra = k.variant("spirit", 14, 1.4, "Inklit Spirit · S5");
  const herald = k.variant("herald", 22, 1.2, "Ivory Herald · S6");
  define("herald", "S6 · Ivory Herald", {
    min: 6,
    triggers: [
      {
        event: "action-end",
        predicates: [on(22, 23)],
        operations: [emit(herald)],
      },
    ],
  });
  for (const [min, max, quota] of [
    [0, 1, 21],
    [2, 6, 27],
  ]) {
    const key = "spirits-" + min,
      id = k.key(key),
      signal = id + "-pulse";
    define(key, "Living Canvas · Inklit Spirit", {
      min,
      max,
      lifecycle: fixed(30, {
        stacks: { kind: "shared", max: quota, initial: quota },
      }),
      triggers: [
        {
          event: "action-end",
          predicates: [on(0)],
          operations: [expire(id), activate(id)],
        },
        {
          event: "damage-dealt",
          listenToTeam: true,
          predicates: [has(id), field, not(when(spirit, extra))],
          cooldown: { seconds: 1, scope: "owner" },
          operations: [0, 1, 2].map((delaySeconds) => ({
            kind: "emit-event",
            signal,
            eventKind: "custom",
            delaySeconds,
          })),
        },
        {
          event: "custom",
          predicates: [
            has(id),
            { kind: "identity", field: "eventSourceId", anyOf: [signal] },
          ],
          cooldown: { seconds: 1, scope: "owner" },
          operations: [
            { kind: "consume-stacks", effectId: id, amount: n(1) },
            emit(spirit, 0, "coordinated"),
          ],
        },
      ],
    });
  }
  const tally = k.key("third");
  define("third", "S5 · Esprit supplémentaire", {
    min: 5,
    lifecycle: fixed(30, { stacks: { kind: "shared", max: 3 } }),
    triggers: [
      {
        event: "action-end",
        predicates: [on(0)],
        operations: [expire(tally), activate(tally)],
      },
      {
        event: "damage-dealt",
        predicates: [when(spirit)],
        operations: [gain(tally)],
      },
      {
        event: "damage-dealt",
        predicates: [when(spirit), has(tally, 3)],
        operations: [
          { kind: "clear-stacks", effectId: tally },
          emit(extra, 0, "coordinated"),
        ],
      },
    ],
  });
}
function youhu(k: Kit) {
  k.window(
    "scroll",
    0,
    "Scroll of Wonders",
    "action-start",
    [24],
    14,
    [bonus(15)],
    { selectors: [elem("glacio")] },
  );
  k.passive("atk", 3, "S3 · ATQ", [atk(20)]);
  k.window("intro", 5, "S5 · Scroll of Wonders", "action-start", [24], 14, [
    cr(15),
  ]);
  k.window(
    "blue",
    6,
    "S6 · Sky Blue",
    "action-start",
    [11, 12, 13, 14],
    7,
    [cd(perStack(15))],
    { cap: 4 },
  );
  k.window(
    "ally",
    0,
    "Outro · Attaques coordonnées",
    "outro",
    [],
    28,
    [amp(100)],
    {
      target: "incoming-resonator",
      selectors: [{ kind: "action-category", anyOf: ["coordinated"] }],
    },
  );
}
export const glacioKits: Record<string, (k: Kit) => void> = {
  sanhua,
  baizhi,
  lingyang,
  zhezhi,
  youhu,
  lucilla,
  suisui,
};
function lucilla(k: Kit) {
  const { on, passive, window, define, actionsOf } = k;
  const echo: CombatPredicate = {
    kind: "identity",
    field: "resonanceMode",
    anyOf: ["echo"],
  };
  const chafe: CombatPredicate = {
    kind: "identity",
    field: "resonanceMode",
    anyOf: ["glacio-chafe"],
  };
  passive(
    "type",
    0,
    "Clear As Day · Mode Écho",
    [
      {
        kind: "damage-type-replacement",
        condition: echo,
        damageType: "echoSkill",
      },
    ],
    actionsOf(13, 17, 27),
  );
  window(
    "lens",
    0,
    "Spotlight · Mode Écho",
    "action-start",
    [10],
    30,
    [bonus(25)],
    { target: "team", selectors: [type("echoSkill")], predicates: [echo] },
  );
  window(
    "freeze",
    0,
    "Spotlight · Glacio Chafe",
    "action-start",
    [10],
    30,
    [{ kind: "resistance-reduction", stacking: "additive", value: 0.08 }],
    { target: "enemy", selectors: [elem("glacio")], predicates: [chafe] },
  );
  window(
    "echo",
    0,
    "Clear As Day · Écho",
    "action-start",
    [13],
    10,
    [bonus(30)],
    { selectors: [type("echoSkill")], predicates: [echo] },
  );
  window(
    "chafe",
    0,
    "Clear As Day · Glacio Chafe",
    "action-start",
    [13],
    10,
    [bonus(30)],
    { selectors: [type("basicAttack")], predicates: [chafe] },
  );
  window("outro", 0, "Outro · Écho", "outro", [], 14, [amp(50)], {
    target: "incoming-resonator",
    selectors: [type("echoSkill")],
    predicates: [echo],
  });
  const chafeSelect = {
    kind: "action-category" as const,
    anyOf: ["glacio-chafe"],
  };
  window("outro-chafe", 0, "Outro · Glacio Chafe", "outro", [], 30, [amp(60)], {
    target: "team",
    selectors: [chafeSelect],
    predicates: [chafe],
  });
  window(
    "ally-chafe",
    2,
    "S2 · Reminiscence et Glacio Chafe",
    "action-start",
    [13, 17],
    30,
    [amp(80)],
    {
      target: "team",
      selectors: [chafeSelect],
      predicates: [chafe],
    },
  );
  define("photo", "Oblivion · Photo", {
    triggers: [
      {
        event: "action-end",
        predicates: [on(14, 15, 16)],
        operations: [emit(k.ids(27)[0])],
      },
    ],
  });
  window("focus", 1, "S1 · Spotlight", "action-start", [10], 10, [cr(20)]);
  window(
    "ally",
    2,
    "S2 · Reminiscence",
    "action-start",
    [13, 17],
    30,
    [bonus(40)],
    { target: "team", selectors: [type("echoSkill")], predicates: [echo] },
  );
  passive("go", 3, "S3 · Letting It Go", [mv(100)], actionsOf(17));
  window(
    "oblivion",
    4,
    "S4 · Oblivion",
    "damage-dealt",
    [27],
    6,
    [atk(perStack(10))],
    { cap: 3 },
  );
  passive("multiplier", 5, "S5 · Oblivion", [mv(50)], actionsOf(27));
  const id = k.key("memory");
  define("memory", "S6 · Remembrance", {
    min: 6,
    lifecycle: {
      duration: { kind: "indefinite" },
      stacks: { kind: "shared", max: 3 },
    },
    rules: [{ mods: [bonus(perStack(200))], selectors: [actionsOf(17)] }],
    triggers: [
      {
        event: "action-start",
        predicates: [on(13)],
        operations: [expire(id), activate(id)],
      },
      { event: "damage-dealt", predicates: [on(27)], operations: [gain(id)] },
      { event: "action-end", predicates: [on(17)], operations: [expire(id)] },
    ],
  });
}
function suisui(k: Kit) {
  const id = k.key("spring");
  k.define("spring", "Tinkling Jade et Awakening Spring", {
    lifecycle: { duration: { kind: "indefinite" } },
    rules: [{ mods: [cr(80), bonus(240)], selectors: [k.actionsOf(601, 202)] }],
    triggers: [
      {
        event: "action-start",
        predicates: [k.on(601, 202)],
        cooldown: { seconds: 25, scope: "owner" },
        operations: [activate(id)],
      },
      {
        event: "action-end",
        predicates: [k.on(601, 202)],
        operations: [expire(id)],
      },
    ],
  });
  k.window("landscape", 0, "Ceaseless Landscape", "action-start", [0], 30, []);
  const ids = [
    "spectro-frazzle",
    "fusion-burst",
    "glacio-chafe",
    "aero-erosion",
    "electro-flare",
  ];
  for (const name of ids) {
    const tag = "cap-" + name;
    k.define(tag, "Ceaseless Landscape · " + name, {
      lifecycle: fixed(15, { statusLimit: { ids: [name], extra: 3 } }),
      triggers: [
        {
          event: "status-applied",
          listenToTeam: true,
          predicates: [has(k.key("landscape")), statusSignal(name)],
          operations: [activate(k.key(tag))],
        },
      ],
    });
  }
  k.define("mist", "S2 · Ceaseless Landscape", {
    min: 2,
    target: "team",
    lifecycle: fixed(30, {
      bindTriggeringActor: true,
      withinEffect: k.key("landscape"),
    }),
    rules: [{ mods: [cd(50)] }],
    triggers: [
      {
        event: "status-applied",
        listenToTeam: true,
        predicates: [has(k.key("landscape")), statusSignal(...ids)],
        operations: [activate(k.key("mist"))],
      },
    ],
  });
  k.passive(
    "drizzle",
    5,
    "S5 · Drizzle Stance",
    [mv(100)],
    k.actionsOf(701, 702, 703, 704, 705),
  );
  k.passive(
    "jade",
    6,
    "S6 · Tinkling Jade et Awakening Spring",
    [cd(500)],
    k.actionsOf(601, 202),
  );
}
