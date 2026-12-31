import { crimsonBuds } from "./camellya";
import { bane, negativeSignals } from "./status-applications";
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
  has,
  onTarget,
  statusSignal,
  product,
  n,
  ignore,
  mod,
  mv,
  not,
  perStack,
  stat,
  threshold,
  type,
} from "./kit";
function taoqi(k: Kit) {
  const { passive, window, define, actionsOf } = k;
  const guard = window(
    "guard",
    0,
    "Rocksteady Shield",
    "action-end",
    [15],
    15,
    [stat("defense", 15, "percent")],
    { max: 2 },
  );
  const long = window(
    "guard-long",
    3,
    "S3 · Rocksteady Shield",
    "action-end",
    [15],
    30,
    [stat("defense", 15, "percent")],
  );
  passive("unmovable", 2, "S2 · Unmovable", [cr(20), cd(20)], actionsOf(25));
  window(
    "parry",
    4,
    "S4 · Strategic Parry",
    "action-end",
    [8],
    5,
    [stat("defense", 50, "percent")],
    { icd: 15 },
  );
  passive("shift", 5, "S5 · Power Shift", [bonus(50)], actionsOf(9, 10, 11));
  define("counter", "S6 · Rocksteady Shield", {
    min: 6,
    rules: [
      {
        mods: [bonus(40)],
        selectors: [type("basicAttack", "heavyAttack")],
        if: [{ kind: "or", predicates: [has(guard), has(long)] }],
      },
    ],
  });
}
function danjin(k: Kit) {
  const { window, passive, define, on, actionsOf } = k;
  const mark = window(
    "will",
    0,
    "Incinerating Will",
    "damage-dealt",
    [11],
    12,
    [bonus(20)],
  );
  window(
    "pulse",
    0,
    "Sanguine Pulse",
    "action-end",
    [12, 14, 15],
    5,
    [bonus(30)],
    { selectors: [type("heavyAttack")] },
  );
  window(
    "crimson",
    1,
    "S1 · Incinerating Will",
    "damage-dealt",
    [],
    6,
    [atk(perStack(5))],
    { cap: 6, predicates: [has(mark)] },
  );
  define("bloom", "S2 · Incinerating Will", {
    min: 2,
    rules: [{ mods: [bonus(20)], if: [has(mark)] }],
  });
  passive(
    "liberation",
    3,
    "S3 · Libération",
    [bonus(30)],
    type("resonanceLiberation"),
  );
  passive(
    "ruby",
    4,
    "S4 · Ruby Blossom au maximum",
    [cr(15)],
    actionsOf(24, 25),
  );
  define("havoc", "S5 · Havoc et PV sous 60 %", {
    min: 5,
    rules: [
      { mods: [bonus(15)], selectors: [elem("havoc")] },
      {
        mods: [bonus(15)],
        selectors: [elem("havoc")],
        if: [
          not({
            kind: "number",
            field: "actorHpRatio",
            comparison: "gte",
            value: 0.6,
          }),
        ],
      },
    ],
  });
  window(
    "ally",
    6,
    "S6 · Chaoscleave",
    "action-start",
    [22, 24],
    20,
    [atk(20)],
    { target: "team" },
  );
  const counter = k.key("dodge");
  define("dodge", "Ruby Shades", {
    lifecycle: { duration: { kind: "indefinite" } },
    rules: [{ mods: [bonus(20)], selectors: [actionsOf(10, 11)] }],
    triggers: [
      {
        event: "action-end",
        predicates: [on(6)],
        operations: [activate(counter)],
      },
      {
        event: "action-start",
        predicates: [not(on(10, 11))],
        operations: [expire(counter)],
      },
      {
        event: "action-end",
        predicates: [on(11)],
        operations: [expire(counter)],
      },
    ],
  });
}
function camellya(k: Kit) {
  const { window, passive, define, actionsOf, on } = k;
  passive("havoc", 0, "Havoc", [bonus(15)], elem("havoc"));
  passive("basic", 0, "Attaque normale", [bonus(15)], type("basicAttack"));
  const twining = crimsonBuds(k);
  const strike = k.key("proc-outro");
  define("twining", "Twining · Ephemeral", {
    triggers: [
      {
        event: "action-end",
        predicates: [on(strike), has(twining)],
        operations: [
          emit(k.strike("buds", "Twining · Ephemeral", 459.02)),
          expire(twining),
        ],
      },
    ],
  });
  window("ever", 1, "S1 · Everblooming", "action-start", [29], 18, [cd(28)], {
    icd: 25,
  });
  passive(
    "ephemeral",
    2,
    "S2 · Ephemeral",
    [mv(120)],
    actionsOf(22, "kit-camellya-perennial"),
  );
  passive("fervor", 3, "S3 · Fervor Efflorescent", [mv(50)], actionsOf(25));
  window(
    "ally",
    4,
    "S4 · Everblooming",
    "action-start",
    [29],
    30,
    [bonus(25)],
    { target: "team", selectors: [type("basicAttack")] },
  );
  passive("intro", 5, "S5 · Everblooming", [mv(303)], actionsOf(29));
  passive(
    "outro",
    5,
    "S5 · Twining",
    [mv(68)],
    actionsOf(strike, k.key("proc-buds")),
  );
}
function rover(k: Kit) {
  const { define, passive, window, on, actionsOf } = k;
  const id = k.key("surge");
  define("surge", "Dark Surge", {
    lifecycle: { duration: { kind: "indefinite" }, endOnSwitchOut: "owner" },
    rules: [
      { mods: [bonus(20)], selectors: [elem("havoc")] },
      { min: 5, mods: [mv(50)], selectors: [actionsOf(25)] },
      { min: 6, mods: [cr(25)] },
    ],
    triggers: [
      { event: "action-end", predicates: [on(20)], operations: [activate(id)] },
      {
        event: "action-start",
        predicates: [on(1, 2, 3, 4, 5, 11, 18)],
        operations: [expire(id)],
      },
    ],
  });
  passive(
    "skill",
    1,
    "S1 · Compétence de résonance",
    [bonus(30)],
    type("resonanceSkill"),
  );
  window(
    "res",
    4,
    "S4 · Devastation et Deadening Abyss",
    "damage-dealt",
    [20, 14],
    20,
    [mod("resistance-reduction", 0.1)],
    { target: "enemy", selectors: [elem("havoc")] },
  );
}
function roccia(k: Kit) {
  const { passive, window, define, actionsOf, on } = k;
  window(
    "imagination",
    0,
    "Acrobatic Trick et attaque lourde",
    "action-start",
    [5, 10],
    12,
    [atk(20)],
  );
  window(
    "ally",
    2,
    "S2 · Real Fantasy",
    "action-start",
    [19, 20, 21],
    30,
    [bonus(perStack(10)), bonus(threshold(3, 10))],
    { target: "team", cap: 3, selectors: [elem("havoc")] },
  );
  window("intro", 3, "S3 · Pero, Help", "action-start", [17], 15, [
    cr(10),
    cd(30),
  ]);
  window(
    "trick",
    4,
    "S4 · Acrobatic Trick",
    "action-start",
    [10],
    12,
    [mv(60)],
    { selectors: [actionsOf(19, 20, 21)] },
  );
  passive("commedia", 5, "S5 · Commedia Improvviso!", [mv(20)], actionsOf(13));
  passive("heavy", 5, "S5 · Attaque lourde", [mv(80)], actionsOf(5));
  const fantasy = window(
    "reality",
    6,
    "S6 · Beyond Imagination",
    "action-start",
    [13],
    12,
    [ignore(60)],
    { selectors: [actionsOf(19, 20, 21)] },
  );
  define("recreation", "S6 · Reality Recreation", {
    min: 6,
    triggers: [
      {
        event: "action-end",
        predicates: [on(21), has(fantasy)],
        operations: [emit(k.ids(21)[0])],
      },
    ],
  });
}
function xuanling(k: Kit) {
  const { window, passive, define, actionsOf, on } = k;
  const id = bane.id,
    mark = onTarget(id, 4),
    next = k.key("tonal"),
    strong = k.key("tonal-strong");
  define("bane", "Havoc Bane · amplification sur cible", {
    statuses: [bane],
    rules: [
      {
        mods: [amp(product(10, { kind: "target-stacks", id }))],
        if: [not(mark)],
      },
      { mods: [amp(36)], if: [mark] },
    ],
    triggers: [
      {
        event: "damage-dealt",
        hitIndex: 0,
        predicates: [on(21)],
        operations: [{ kind: "apply-status", statusId: id, stacks: n(1) }],
      },
      {
        event: "damage-dealt",
        hitIndex: 0,
        predicates: [on(20)],
        operations: [{ kind: "apply-status", statusId: id, stacks: n(12) }],
      },
      ...[1, 2].flatMap((amount) =>
        [false, true].map((extra) => ({
          event: "damage-dealt" as const,
          hitIndex: 0,
          predicates: [
            amount === 1 ? on(4, 11) : on(5, 12),
            extra ? atLeast(3) : not(atLeast(3)),
          ],
          operations: [
            {
              kind: "apply-status" as const,
              statusId: id,
              stacks: n(amount + Number(extra)),
            },
          ],
        })),
      ),
      {
        event: "damage-dealt",
        hitIndex: 0,
        predicates: [on(7, 19)],
        operations: [
          { kind: "trigger-status", statusId: id, consume: 1, damage: false },
        ],
      },
    ],
  });
  define("cap", "S3 · Plafond de Havoc Bane", {
    min: 3,
    lifecycle: fixed(20, { statusLimit: { ids: [id], extra: 3 } }),
    triggers: [
      {
        event: "action-start",
        predicates: [on(7, 19, 21)],
        operations: [activate(k.key("cap"))],
      },
    ],
  });
  define("tonal", "Outro · Tonal Switch", {
    target: "other-team-members",
    lifecycle: fixed(20),
    triggers: [
      { event: "outro", operations: [expire(strong), activate(next)] },
    ],
  });
  define("tonal-strong", "Tonal Switch · Havoc", {
    target: "other-team-members",
    lifecycle: fixed(20, { bindTriggeringActor: true, withinEffect: next }),
    rules: [{ mods: [amp(20)], selectors: [elem("havoc")] }],
    triggers: [
      {
        event: "status-applied",
        listenToTeam: true,
        otherActorOnly: true,
        predicates: [has(next), statusSignal(id)],
        operations: [activate(strong)],
      },
    ],
  });
  define("flow", "S1 · Shadow of Xuanling", {
    min: 1,
    triggers: [
      {
        event: "action-end",
        predicates: [on(7, 19)],
        operations: [
          emit(
            k.strike(
              "flow",
              "Shadow of Xuanling · Unfaltering",
              337.98,
              1,
              "heavyAttack",
            ),
          ),
        ],
      },
    ],
  });
  passive(
    "stance",
    2,
    "S2 · Sword Stance et Havoc in Bloom",
    [bonus(100)],
    actionsOf(5, 12, 14, 15, 16, 17, 35, 36, 37),
  );
  passive(
    "hush",
    3,
    "S3 · Hush of a Thousand Voices",
    [amp(175)],
    actionsOf(20),
  );
  window(
    "ally",
    4,
    "S4 · Feather et Azure",
    "action-start",
    [21, 6, 7, 18, 19],
    20,
    [atk(20)],
    { target: "team" },
  );
  window("voice", 6, "S6 · Voice Flux", "status-applied", [], 30, [bonus(40)], {
    selectors: [type("heavyAttack")],
    predicates: [statusSignal(id)],
  });
  const wood = k.key("wood"),
    shadow = k.strike(
      "shadow",
      "Shadow of Xuanling · Still as Withered Wood",
      337.98,
      1,
      "heavyAttack",
    );
  define("wood", "S6 · Still as Withered Wood", {
    min: 6,
    lifecycle: fixed(30, { stacks: { kind: "shared", max: 5, initial: 5 } }),
    rules: [{ mods: [cr(100)], selectors: [actionsOf(shadow)] }],
    triggers: [
      {
        event: "action-start",
        predicates: [on(7, 19)],
        cooldown: { seconds: 25, scope: "owner" },
        operations: [expire(wood), activate(wood)],
      },
      {
        event: "status-applied",
        listenToTeam: true,
        predicates: [
          has(wood, 1),
          statusSignal(...negativeSignals),
          { kind: "owner-on-field", value: true },
        ],
        cooldown: { seconds: 1, scope: "owner" },
        operations: [
          emit(shadow),
          { kind: "consume-stacks", effectId: wood, amount: n(1) },
        ],
      },
    ],
  });
}
export const havocKits: Record<string, (k: Kit) => void> = {
  taoqi,
  danjin,
  camellya,
  "rover-havoc": rover,
  roccia,
  "yangyang-xuanling": xuanling,
};
