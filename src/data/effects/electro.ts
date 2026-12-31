import {
  Kit,
  activate,
  amp,
  atk,
  bonus,
  cd,
  cr,
  elem,
  emit,
  expire,
  fixed,
  gain,
  has,
  mv,
  n,
  not,
  perStack,
  stat,
  statusSignal,
  threshold,
  type,
} from "./kit";
import type { CombatPredicate } from "@/domain/effect-models";
const field: CombatPredicate = { kind: "on-field", value: true };
const direct = not({
  kind: "action-category",
  anyOf: ["coordinated", "status"],
});
function yinlin(k: Kit) {
  const { passive, window, define, actionsOf, on } = k;
  window("crit", 0, "Magnetic Roar", "action-end", [11], 5, [cr(15)]);
  const execution = k.key("execution");
  define("execution", "Execution Mode", {
    lifecycle: {
      duration: { kind: "indefinite" },
      stacks: { kind: "shared", max: 4, initial: 4 },
      endOnSwitchOut: "owner",
    },
    triggers: [
      {
        event: "action-end",
        predicates: [on(11)],
        operations: [expire(execution), activate(execution)],
      },
      {
        event: "action-end",
        predicates: [on(1, 2, 3, 4, 10), has(execution)],
        operations: [
          { kind: "consume-stacks", effectId: execution, amount: n(1) },
          emit(k.ids(13)[0]),
        ],
      },
      {
        event: "action-end",
        predicates: [on(12)],
        operations: [expire(execution)],
      },
    ],
  });
  const sin = k.key("sin"),
    punish = k.key("mark");
  define("sin", "Sinner’s Mark", {
    lifecycle: { duration: { kind: "indefinite" }, endOnSwitchOut: "owner" },
    rules: [{ mods: [bonus(10)], selectors: [actionsOf(12)] }],
    triggers: [
      {
        event: "damage-dealt",
        predicates: [on(1, 2, 3, 4, 15, 19)],
        operations: [activate(sin)],
      },
      {
        event: "action-end",
        predicates: [on(7), has(sin)],
        operations: [expire(punish), activate(punish), expire(sin)],
      },
    ],
  });
  window(
    "execute",
    0,
    "Lightning Execution",
    "damage-dealt",
    [12],
    4,
    [atk(10)],
    { predicates: [has(sin)] },
  );
  define("mark", "Punishment Mark", {
    lifecycle: fixed(18),
    triggers: [
      {
        event: "damage-dealt",
        listenToTeam: true,
        predicates: [has(punish), not(on(20))],
        cooldown: { seconds: 1, scope: "target" },
        operations: [emit(k.ids(20)[0], 0, "coordinated")],
      },
    ],
  });
  passive(
    "bolt",
    1,
    "S1 · Magnetic Roar et Lightning Execution",
    [bonus(70)],
    actionsOf(11, 12),
  );
  passive("judgment", 3, "S3 · Judgment Strike", [mv(55)], actionsOf(20));
  window(
    "formation",
    4,
    "S4 · Judgment Strike",
    "damage-dealt",
    [20],
    12,
    [atk(20)],
    { target: "team" },
  );
  define("wrath", "S5 · Thundering Wrath", {
    min: 5,
    rules: [
      {
        mods: [bonus(100)],
        selectors: [actionsOf(15)],
        if: [{ kind: "or", predicates: [has(sin), has(punish)] }],
      },
    ],
  });
  const thunder = k.key("thunder");
  define("thunder", "S6 · Furious Thunder", {
    min: 6,
    lifecycle: fixed(30, { stacks: { kind: "shared", max: 4, initial: 4 } }),
    triggers: [
      {
        event: "action-end",
        predicates: [on(15)],
        operations: [expire(thunder), activate(thunder)],
      },
      {
        event: "damage-dealt",
        predicates: [on(1, 2, 3, 4), has(thunder)],
        operations: [
          { kind: "consume-stacks", effectId: thunder, amount: n(1) },
          emit(
            k.strike("bolt", "Furious Thunder", 419.59, 1, "resonanceSkill"),
          ),
        ],
      },
    ],
  });
}
function yuanwu(k: Kit) {
  const { passive, define, on, actionsOf } = k;
  const id = k.key("wedge");
  define("wedge", "Thunder Wedge", {
    lifecycle: fixed(12),
    target: "team",
    rules: [{ min: 6, mods: [stat("defense", 32, "percent")] }],
    triggers: [
      { event: "action-end", predicates: [on(11)], operations: [activate(id)] },
      {
        event: "damage-dealt",
        listenToTeam: true,
        predicates: [has(id), direct, field, not(on(12, 13))],
        cooldown: { seconds: 1.2, scope: "owner" },
        operations: [emit(k.ids(12)[0], 0, "coordinated")],
      },
      {
        event: "action-end",
        predicates: [has(id), on(14, 18)],
        operations: [expire(id), emit(k.ids(13)[0])],
      },
    ],
  });
  passive("uprising", 0, "Thunder Uprising", [mv(40)], actionsOf(15));
  passive(
    "coordinated",
    3,
    "S3 · Thunder Wedge",
    [
      {
        kind: "motion-value",
        mode: "additive-percent",
        stacking: "additive",
        value: n(20),
      },
    ],
    actionsOf(12),
  );
  define("might", "S5 · Blazing Might", {
    min: 5,
    rules: [
      {
        mods: [bonus(50)],
        selectors: [type("resonanceLiberation")],
        if: [has(id)],
      },
    ],
  });
}
function xiangliYao(k: Kit) {
  const { passive, window, define, on, actionsOf } = k;
  const skills = [11, 18, 27, 28];
  window(
    "charge",
    0,
    "Resonance Skill · Électro",
    "action-start",
    skills,
    8,
    [bonus(perStack(5))],
    { selectors: [elem("electro")], cap: 4 },
  );
  passive(
    "matrix",
    1,
    "S1 · Six matrices de convolution incluses",
    [mv(48)],
    actionsOf(28),
  );
  window(
    "crit",
    2,
    "S2 · Cogitation Model",
    "action-start",
    [14, ...skills],
    8,
    [cd(30)],
  );
  const id = k.key("law");
  define("law", "S3 · Cogitation Model", {
    min: 3,
    lifecycle: fixed(24, { stacks: { kind: "shared", max: 5, initial: 5 } }),
    rules: [
      { mods: [bonus(63)], selectors: [actionsOf(...skills)], if: [has(id)] },
    ],
    triggers: [
      {
        event: "action-start",
        predicates: [on(14)],
        operations: [expire(id), activate(id)],
      },
      {
        event: "action-end",
        predicates: [on(...skills), has(id)],
        operations: [{ kind: "consume-stacks", effectId: id, amount: n(1) }],
      },
    ],
  });
  window(
    "ally",
    4,
    "S4 · Libération d’équipe",
    "action-start",
    [14],
    30,
    [bonus(25)],
    { target: "team", selectors: [type("resonanceLiberation")] },
  );
  passive(
    "chain",
    5,
    "S5 · Chain Rule",
    [mv(222)],
    actionsOf(k.key("proc-follow")),
  );
  passive("cogitation", 5, "S5 · Cogitation Model", [mv(100)], actionsOf(14));
  passive("hypercube", 6, "S6 · Law of Reigns", [mv(76)], actionsOf(28));
}
function buling(k: Kit) {
  k.passive(
    "harmony",
    1,
    "S1 · Flashing Thunder Spell: Harmony",
    [cr(20)],
    k.actionsOf(23),
  );
  k.passive("heal", 4, "S4 · Soins", [stat("healingBonus", 20)]);
  const id = k.key("field");
  k.define("field", "Five Thunders Spell Array", {
    lifecycle: fixed(24, { stacks: { kind: "shared", max: 3, initial: 1 } }),
    target: "team",
    rules: [
      {
        mods: [bonus(threshold(2, 10)), bonus(threshold(3, 15))],
        selectors: [type("resonanceSkill")],
        if: [field],
      },
      {
        min: 6,
        mods: [bonus(threshold(3, 25))],
        selectors: [type("resonanceSkill")],
        if: [field],
      },
    ],
    triggers: [
      {
        event: "action-end",
        predicates: [k.on(23)],
        operations: [
          expire(id),
          activate(id),
          ...Array.from({ length: 12 }, (_, i) =>
            emit(k.ids(31)[0], (i + 1) * 2, "summon"),
          ),
        ],
      },
      {
        event: "intro",
        listenToTeam: true,
        predicates: [has(id)],
        operations: [gain(id)],
      },
    ],
  });
}
function rebecca(k: Kit) {
  const { passive, window, define, on, actionsOf } = k;
  const hack = statusSignal("hack-shifting");
  define("edgerunner", "Tag, You're It! · Hack", {
    target: "team",
    lifecycle: fixed(30, { bindTriggeringActor: true }),
    rules: [
      { mods: [stat("tuneBreakBoost", 30)] },
      {
        min: 2,
        mods: [amp(15)],
        name: "S2 · Amplification pour le personnage qui applique Hack",
      },
    ],
    triggers: [
      {
        event: "status-applied",
        listenToTeam: true,
        predicates: [hack],
        operations: [activate(k.key("edgerunner"))],
      },
    ],
  });
  window(
    "shift",
    5,
    "S5 · Hack et attaques normales",
    "status-applied",
    [],
    8,
    [bonus(20)],
    { selectors: [type("basicAttack")], predicates: [hack] },
  );
  window(
    "bonus",
    0,
    "A Girl Gets What She Wants!",
    "action-start",
    [26, 27],
    12,
    [atk(perStack(10))],
    { cap: 2 },
  );
  window(
    "party",
    0,
    "Party ’til Dawn!",
    "action-start",
    [28, 29, 30],
    30,
    [atk(20)],
    { target: "team" },
  );
  passive(
    "huntress",
    1,
    "S1 · Huntress et Guts",
    [mv(50)],
    actionsOf(1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 14, 15, 16),
  );
  window(
    "ally",
    2,
    "S2 · Introduction et Libération",
    "action-start",
    [35, 36, 28, 29, 30],
    30,
    [bonus(20)],
    { target: "team" },
  );
  passive(
    "fireworks",
    3,
    "S3 · Party ’til Dawn! et Fireworks!",
    [mv(60)],
    actionsOf(28, 29, 30, 31),
  );
  define("guts", "S6 · Rat-tat-tat! et Bang-bang-bang!", {
    min: 6,
    triggers: [
      {
        event: "action-end",
        predicates: [on(26, 27)],
        operations: [
          emit(k.strike("extra", "Huntress · Guts", 900, 1, "basicAttack")),
        ],
      },
    ],
  });
}
function rover(k: Kit) {
  const { window, passive, define, actionsOf, on } = k;
  const thrum = [23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 39];
  const apex: CombatPredicate = {
    kind: "identity",
    field: "resonanceMode",
    anyOf: ["apex"],
  };
  window(
    "ally",
    0,
    "Overshock · Appui court",
    "action-end",
    [22],
    20,
    [atk(10)],
    { target: "team", predicates: [not(apex)] },
  );
  window(
    "charge",
    0,
    "Overshock · Appui long",
    "action-start",
    [22],
    20,
    [bonus(20)],
    {
      endOnSwitchOut: "owner",
      selectors: [type("resonanceSkill")],
      predicates: [apex],
    },
  );
  define("bane", "Thunder Bane", {
    triggers: [
      {
        event: "damage-dealt",
        predicates: [on(...thrum)],
        operations: [emit(k.ids(36)[0])],
      },
    ],
  });
  passive("overshock", 3, "S3 · Overshock", [mv(20)], actionsOf(22));
  passive("tactics", 4, "S4 · Ultimate Tactics", [mv(20)], actionsOf(16));
  define("apex", "S5 · Apex Resonance", {
    min: 5,
    rules: [
      { mods: [cd(20)], selectors: [actionsOf(...thrum, 36)], if: [apex] },
    ],
  });
  passive(
    "thrum",
    6,
    "S6 · Thrum of All Sounds et Thunder Bane",
    [mv(20)],
    actionsOf(...thrum, 36),
  );
}
export const electroKits: Record<string, (k: Kit) => void> = {
  yinlin,
  yuanwu,
  "xiangli-yao": xiangliYao,
  buling,
  rebecca,
  "rover-electro": rover,
};
