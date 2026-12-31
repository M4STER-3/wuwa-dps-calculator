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
  mod,
  mv,
  n,
  perStack,
  stat,
  onTarget,
  statusSignal,
  type,
} from "./kit";
import type { CombatPredicate } from "@/domain/effect-models";
function rover(k: Kit) {
  const { passive, window, actionsOf } = k;
  passive(
    "echoes",
    0,
    "Resonating Echoes",
    [bonus(60)],
    actionsOf(22, 23, 34, 35),
  );
  window("resonance", 0, "Resonance", "action-start", [7], 5, [atk(15)]);
  window(
    "spin",
    1,
    "S1 · Resonating Slashes et Spin",
    "action-start",
    [12, 20, 32],
    7,
    [cr(15)],
  );
  passive("spectro", 2, "S2 · Spectro", [bonus(20)], elem("spectro"));
  passive("regen", 3, "S3 · Recharge", [stat("energyRegen", 20)]);
  passive(
    "liberation",
    5,
    "S5 · Libération",
    [bonus(40)],
    type("resonanceLiberation"),
  );
  window(
    "res",
    6,
    "S6 · Résistance Spectro",
    "damage-dealt",
    [12, 20, 32],
    20,
    [mod("resistance-reduction", 0.1)],
    { target: "enemy", selectors: [elem("spectro")] },
  );
}
function lumi(k: Kit) {
  const { passive, window, actionsOf } = k;
  passive(
    "red",
    0,
    "Red Light",
    [bonus(10)],
    actionsOf(4, 5, 6, 7, 8, 13, 23, 24, 25, 26, 28, 30),
  );
  window(
    "light",
    0,
    "Energized Pounce et Rebound",
    "action-start",
    [27, 28],
    5,
    [atk(10)],
  );
  passive(
    "spark",
    2,
    "S2 · Pounce et Rebound",
    [mod("defense-ignore", 0.2)],
    actionsOf(27, 28),
  );
  passive("express", 3, "S3 · Squeakie Express", [bonus(30)], actionsOf(16));
  passive(
    "basic",
    4,
    "S4 · Attaques normales",
    [bonus(30)],
    type("basicAttack"),
  );
  window(
    "formation",
    6,
    "S6 · Squeakie Express",
    "action-start",
    [16],
    20,
    [atk(20)],
    { target: "team" },
  );
}
function phoebe(k: Kit) {
  const { define, on, window, actionsOf } = k;
  const absolution = k.key("absolution"),
    confession = k.key("confession"),
    frazzle = onTarget("spectro-frazzle");
  const seal = k.key("proc-outro");
  // A status starts on the actual cast. A mode selector alone must never
  // grant a free enhanced Starflash to the first move of a custom script.
  define("absolution", "Absolution", {
    lifecycle: {
      duration: { kind: "indefinite" },
      exclusiveGroup: k.key("mode"),
    },
    rules: [
      { mods: [bonus(12)], selectors: [elem("spectro")] },
      { mods: [mv(255)], selectors: [actionsOf(20, seal)] },
      { mods: [mv(225)], min: 1, selectors: [actionsOf(20)] },
      { mods: [amp(256)], if: [frazzle], selectors: [actionsOf(26)] },
      {
        mods: [amp(120)],
        min: 2,
        if: [frazzle],
        selectors: [actionsOf(seal)],
      },
      { mods: [mv(91)], min: 3, selectors: [actionsOf(26)] },
    ],
    triggers: [
      {
        event: "action-end",
        predicates: [on(30)],
        operations: [
          activate(absolution),
          expire(k.key("prayer")),
          expire(k.key("silent-prayer")),
        ],
      },
    ],
  });
  define("confession", "Confession", {
    lifecycle: {
      duration: { kind: "indefinite" },
      exclusiveGroup: k.key("mode"),
    },
    rules: [
      { mods: [bonus(12)], selectors: [elem("spectro")] },
      { mods: [mv(90)], min: 1, selectors: [actionsOf(20)] },
      { mods: [mv(249)], min: 3, selectors: [actionsOf(26)] },
    ],
    triggers: [
      {
        event: "action-end",
        predicates: [on(31)],
        operations: [activate(confession)],
      },
    ],
  });
  define("silent-prayer", "Silent Prayer · Spectro Frazzle", {
    target: "team",
    lifecycle: fixed(30, { tickScale: { id: "spectro-frazzle", factor: 1.5 } }),
    rules: [
      {
        mods: [amp(100)],
        selectors: [{ kind: "action-category", anyOf: ["spectro-frazzle"] }],
      },
    ],
    triggers: [
      {
        event: "outro",
        predicates: [has(confession)],
        operations: [activate(k.key("silent-prayer"))],
      },
    ],
  });
  window(
    "prayer",
    0,
    "Silent Prayer",
    "outro",
    [],
    30,
    [mod("resistance-reduction", 0.1)],
    {
      predicates: [has(confession)],
      target: "enemy",
      selectors: [elem("spectro")],
    },
  );
  window(
    "mirror",
    4,
    "S4 · Réduction de résistance",
    "damage-dealt",
    [1, 2, 3, 7, 8, 16, 17, 18],
    30,
    [mod("resistance-reduction", 0.1)],
    { target: "enemy", selectors: [elem("spectro")] },
  );
  window(
    "intro",
    5,
    "S5 · Golden Grace",
    "action-start",
    [24],
    15,
    [bonus(12)],
    { selectors: [elem("spectro")] },
  );
  const mode: CombatPredicate = {
    kind: "or",
    predicates: [has(absolution), has(confession)],
  };
  window(
    "ring",
    6,
    "S6 · Ring of Mirrors",
    "action-start",
    [12],
    20,
    [atk(10)],
    { predicates: [mode] },
  );
  define("extra", "S6 · Starflash", {
    min: 6,
    triggers: [
      {
        event: "action-end",
        predicates: [on(12), mode],
        operations: [emit(k.ids(26)[0])],
      },
    ],
  });
}
function zani(k: Kit) {
  const { passive, window, actionsOf, define, on } = k;
  const frazzle = "spectro-frazzle",
    ember = "heliacal-ember";
  define("embers", "Heliacal Ember · conversion", {
    statuses: [
      {
        id: ember,
        label: "Heliacal Ember",
        maxStacks: 60,
        durationSeconds: 6,
        shared: true,
        individualExpirations: true,
      },
    ],
    triggers: [
      {
        event: "status-applied",
        listenToTeam: true,
        predicates: [statusSignal(frazzle), onTarget(frazzle)],
        operations: [
          {
            kind: "apply-status",
            statusId: ember,
            stacks: { kind: "target-stacks", id: frazzle },
          },
          {
            kind: "trigger-status",
            statusId: frazzle,
            consume: "all",
            creditApplier: true,
          },
        ],
      },
      {
        event: "damage-dealt",
        hitIndex: 0,
        predicates: [on(13, 14)],
        operations: [{ kind: "apply-status", statusId: ember, stacks: n(1) }],
      },
    ],
  });
  define("outro-mark", "Outro · Spectro sur cible marquée", {
    target: "other-team-members",
    lifecycle: fixed(20),
    triggers: [{ event: "outro", operations: [activate(k.key("outro-mark"))] }],
    rules: [
      { mods: [amp(20)], if: [onTarget(ember)], selectors: [elem("spectro")] },
    ],
  });
  define("sunburst", "Sunburst · Spectro Frazzle", {
    lifecycle: { duration: { kind: "indefinite" } },
    rules: [
      {
        mods: [amp(20)],
        selectors: [{ kind: "action-category", anyOf: ["spectro-frazzle"] }],
      },
    ],
    triggers: [
      {
        event: "action-start",
        predicates: [on(13, 14)],
        operations: [activate(k.key("sunburst"))],
      },
      {
        event: "action-end",
        predicates: [on(29)],
        operations: [expire(k.key("sunburst"))],
      },
    ],
  });
  window(
    "sun",
    0,
    "Immediate Execution",
    "action-start",
    [36],
    14,
    [bonus(12)],
    { selectors: [elem("spectro")] },
  );
  window(
    "riposte",
    1,
    "S1 · Targeted Action et Forcible Riposte",
    "action-start",
    [13, 14],
    14,
    [bonus(50)],
    { selectors: [elem("spectro")] },
  );
  passive("crit", 2, "S2 · Taux CRIT", [cr(20)]);
  passive(
    "target",
    2,
    "S2 · Targeted Action et Forcible Riposte",
    [mv(80)],
    actionsOf(13, 14),
  );
  const reserve = k.key("reserve"),
    spent = k.key("spent");
  define("reserve", "Rekindle · 50 Blazes", {
    min: 3,
    lifecycle: { duration: { kind: "indefinite" } },
    triggers: [
      {
        event: "action-end",
        predicates: [on(28)],
        operations: [expire(spent), activate(reserve)],
      },
      {
        event: "action-end",
        predicates: [on(23), has(reserve)],
        operations: [expire(reserve), activate(spent)],
      },
      {
        event: "action-end",
        predicates: [on(29)],
        operations: [expire(spent), expire(reserve)],
      },
    ],
  });
  define("spent", "S3 · The Last Stand · 40 Blazes consommés", {
    initial: false,
    lifecycle: { duration: { kind: "indefinite" } },
    rules: [
      {
        min: 3,
        mods: [
          {
            kind: "motion-value",
            mode: "additive-percent",
            stacking: "additive",
            value: n(320),
            groupDistribution: [{ groupIndex: 1, weight: 1 }],
          },
        ],
        selectors: [actionsOf(29)],
      },
    ],
  });
  window(
    "ally",
    4,
    "S4 · Immediate Execution",
    "action-start",
    [36],
    30,
    [atk(20)],
    { target: "team" },
  );
  passive("rekindle", 5, "S5 · Rekindle", [mv(120)], actionsOf(28));
  passive("night", 6, "S6 · Heavy Slash", [mv(40)], actionsOf(21, 22, 23, 25));
}
function luuk(k: Kit) {
  const { passive, window, actionsOf, on, define } = k;
  const aureole = actionsOf(15, 16, 17);
  const id = k.key("notes");
  define("notes", "Endnotes on the Endgame", {
    lifecycle: {
      duration: { kind: "indefinite" },
      endOnSwitchOut: "owner",
      stacks: { kind: "shared", max: 3 },
    },
    rules: [
      { mods: [mv(perStack(25))], selectors: [actionsOf(25)] },
      { min: 6, mods: [bonus(perStack(40))], selectors: [actionsOf(25)] },
    ],
    triggers: [
      {
        event: "action-end",
        predicates: [on(15, 16, 17)],
        operations: [activate(id), gain(id)],
      },
      { event: "action-end", predicates: [on(25)], operations: [expire(id)] },
    ],
  });
  define("tune", "Uncaused Diagnosis", {
    lifecycle: fixed(20),
    rules: [{ mods: [atk(25)] }],
    triggers: [
      {
        event: "tune-break",
        listenToTeam: true,
        operations: [activate(k.key("tune"))],
      },
      {
        event: "status-applied",
        listenToTeam: true,
        predicates: [statusSignal("tune-strain-shifting")],
        operations: [activate(k.key("tune"))],
      },
    ],
  });
  const judge: CombatPredicate = {
    kind: "identity",
    field: "resonanceMode",
    anyOf: ["judge"],
  };
  define("judge", "Aureate Judge", {
    rules: [
      { mods: [mv(110)], selectors: [aureole], if: [judge] },
      { mods: [mv(136)], min: 3, selectors: [aureole], if: [judge] },
    ],
  });
  const glare = k.key("glare");
  define("glare", "Aureole of Execution · Glare", {
    lifecycle: { duration: { kind: "indefinite" }, endOnSwitchOut: "owner" },
    rules: [
      { mods: [mv(110)], selectors: [actionsOf(19, 20)] },
      { min: 3, mods: [mv(136)], selectors: [actionsOf(19, 20)] },
    ],
    triggers: [
      {
        event: "action-end",
        predicates: [on(17), judge],
        operations: [activate(glare)],
      },
      {
        event: "action-end",
        predicates: [on(19, 20)],
        operations: [expire(glare)],
      },
    ],
  });
  passive(
    "air",
    1,
    "S1 · Attaques aériennes",
    [bonus(150)],
    actionsOf(6, 7, 8, 9, 10, 11, 19),
  );
  passive(
    "winter",
    2,
    "S2 · Rewritten in Winter’s Margins",
    [mv(60)],
    actionsOf(25),
  );
  window("formation", 4, "S4 · Rupture", "tune-break", [], 20, [bonus(20)], {
    target: "team",
    listenToTeam: true,
  });
  passive(
    "dawn",
    5,
    "S5 · Intro et Outro",
    [bonus(80)],
    actionsOf(29, k.key("proc-outro")),
  );
  passive("gold", 5, "S5 · Golden Reflux", [mv(50)], actionsOf(14));
  window("execution", 6, "S6 · Rupture", "tune-break", [], 25, [bonus(30)], {
    listenToTeam: true,
    selectors: [actionsOf(15, 16, 17, 19, 20)],
  });
}
function lucy(k: Kit) {
  const { window, passive, actionsOf, define, on } = k;
  define("payload", "Digital Handshake", {
    triggers: [
      {
        event: "action-end",
        predicates: [on(24)],
        operations: [emit(k.ids(124)[0])],
      },
    ],
  });
  window("alg", 0, "Algorithm Compaction", "action-end", [26], 8, [bonus(65)], {
    selectors: [elem("spectro")],
  });
  const sql = k.key("sql");
  define("sql", "SQL", {
    lifecycle: { duration: { kind: "indefinite" }, endOnSwitchOut: "owner" },
    rules: [{ mods: [mv(270)], selectors: [actionsOf(17)] }],
    triggers: [
      {
        event: "action-end",
        predicates: [on(26)],
        operations: [activate(sql)],
      },
      { event: "action-end", predicates: [on(17)], operations: [expire(sql)] },
    ],
  });
  window("intro", 1, "S1 · Outdated Hallucination", "action-start", [36], 14, [
    atk(20),
  ]);
  define("pulse", "S2 · Pulse Interference", {
    min: 2,
    triggers: [
      {
        event: "action-end",
        predicates: [on(25)],
        operations: [
          emit(k.strike("pulse", "Pulse Interference", 450, 1, "heavyAttack")),
        ],
      },
    ],
  });
  passive("override", 3, "S3 · Override", [mv(50), cd(100)], actionsOf(28, 32));
  passive("cripple", 3, "S3 · Cripple Movement", [mv(65)], actionsOf(31));
  window(
    "ally",
    4,
    "S4 · Hack - Shifting",
    "status-applied",
    [],
    20,
    [bonus(20)],
    {
      target: "team",
      listenToTeam: true,
      predicates: [statusSignal("hack-shifting")],
    },
  );
  define("hack", "S6 · Attaques lourdes contre une cible piratée", {
    min: 6,
    rules: [
      {
        mods: [amp(40)],
        selectors: [type("heavyAttack")],
        if: [onTarget("hack-shifting")],
      },
    ],
  });
  const program = k.key("program"),
    active = k.key("countermeasure");
  define("program", "Countermeasure Program", {
    target: "other-team-members",
    lifecycle: fixed(25),
    triggers: [
      { event: "outro", operations: [activate(program)] },
      {
        event: "switch-out",
        listenToTeam: true,
        requireRecipient: active,
        predicates: [has(active)],
        operations: [expire(program), expire(active)],
      },
    ],
  });
  define("countermeasure", "Countermeasure Program · Hack", {
    target: "other-team-members",
    lifecycle: fixed(25, {
      bindTriggeringActor: true,
      withinEffect: program,
      endOnSwitchOut: "affected-recipient",
    }),
    rules: [{ mods: [amp(20)] }],
    triggers: [
      {
        event: "status-applied",
        listenToTeam: true,
        otherActorOnly: true,
        predicates: [
          has(program),
          { kind: "on-field", value: true },
          statusSignal("hack-shifting"),
        ],
        operations: [activate(active)],
      },
    ],
  });
}
export const spectroKits: Record<string, (k: Kit) => void> = {
  "rover-spectro": rover,
  lumi,
  phoebe,
  zani,
  "luuk-herssen": luuk,
  lucy,
};
