import {
  Kit,
  activate,
  amp,
  atk,
  atLeast,
  bonus,
  cd,
  clamp,
  cr,
  elem,
  emit,
  expire,
  fixed,
  gain,
  has,
  onTarget,
  statusSignal,
  ignore,
  mv,
  n,
  not,
  perStack,
  product,
  read,
  stat,
  sum,
  type,
  when,
} from "./kit";

// Direct damage and conditional effects missing from the first rotation registry.
// Keep activation and duration in the event stream so a custom rotation can
// change uptime. An assumed opening resource is never reset on the second lap.
function augusta(k: Kit) {
  const { passive, window, define, actionsOf, on } = k;
  const thunder = k.strike("thunder", "Thunder Rage", 100, 2, "heavyAttack");
  for (const [min, max, cap] of [
    [0, 0, 1],
    [1, 5, 2],
    [6, 6, 4],
  ]) {
    const key = "crown-" + min,
      id = k.key(key);
    define(key, "Crown of Wills · départ hors combat", {
      min,
      max,
      initial: true,
      lifecycle: {
        duration: { kind: "indefinite" },
        stacks: { kind: "shared", max: cap, initial: cap },
      },
      rules: [
        { mods: [bonus(perStack(15))], selectors: [elem("electro")] },
        { mods: [cd(perStack(15))], min: 1 },
        { mods: [cr(perStack(20))], min: 2 },
      ],
      triggers: [
        {
          event: "action-start",
          predicates: [on(36), atLeast(1)],
          operations: [gain(id)],
        },
        {
          event: "action-start",
          predicates: [on(13), atLeast(6)],
          cooldown: { seconds: 1, scope: "owner" },
          operations: [gain(id, 2)],
        },
        {
          event: "action-end",
          predicates: [on(30)],
          operations: [{ kind: "clear-stacks", effectId: id }],
        },
      ],
    });
  }
  passive("overflow", 2, "S2 · Taux CRIT excédentaire", [
    cd(clamp(product(2, sum(read("critRate"), -100)), 0, 100)),
  ]);
  passive("overflow-6", 6, "S6 · Taux CRIT au-delà de 150 %", [
    cd(clamp(product(2, sum(read("critRate"), -150)), 0, 50)),
  ]);
  passive(
    "sun",
    3,
    "S3 · Thunderoar, Plunge et Sublime is the Sun",
    [mv(25)],
    actionsOf(12, 13, 25, 29, 30),
  );
  window(
    "formation",
    4,
    "S4 · Stride of Goldenflare",
    "action-start",
    [36],
    30,
    [atk(20)],
    { target: "team" },
  );
  define("thunder", "S6 · Thunder Rage", {
    min: 6,
    triggers: [
      {
        event: "action-start",
        predicates: [on(13)],
        operations: [emit(thunder)],
      },
    ],
  });
}
function brant(k: Kit) {
  const { passive, window, actionsOf } = k;
  const er = clamp(sum(read("energyRegen"), -150), 0, 130);
  const air = actionsOf(10, 11, 12, 13, 14);
  passive("theatrical", 0, "Theatrical Moment", [
    stat("attack", product(12, er)),
  ]);
  // 20 per point during Aflame REPLACES 12. Only the difference is additional.
  window("aflame", 0, "My Moment · Aflame", "action-end", [29], 12, [
    stat("attack", product(8, er)),
  ]);
  passive("trial", 0, "Trial by Fire and Tide", [bonus(15)], air);
  window(
    "applause",
    1,
    "S1 · Intro et pirouettes",
    "action-end",
    [35, 12, 14],
    5,
    [bonus(perStack(20))],
    { cap: 3 },
  );
  passive(
    "crit",
    2,
    "S2 · Attaques aériennes et Returned from Ashes",
    [cr(30)],
    actionsOf(10, 11, 12, 13, 14, 26),
  );
  passive("ash", 3, "S3 · Returned from Ashes", [mv(42)], actionsOf(26));
  window(
    "broadside",
    5,
    "S5 · Dégâts d’attaque normale",
    "damage-dealt",
    [10, 11, 12, 13, 14, 26],
    10,
    [bonus(15)],
    { selectors: [type("basicAttack")] },
  );
  passive("air", 6, "S6 · Attaques aériennes", [mv(30)], air);
  // Same scaling, defense, type and buffs. Represent the dependent blast once,
  // at the parent hit, without creating an extra trigger for every hit group.
  passive(
    "secondary",
    6,
    "S6 · Explosion secondaire incluse (+30 %)",
    [
      {
        kind: "motion-value",
        mode: "multiplier",
        value: n(130),
        stacking: "additive",
      },
    ],
    actionsOf(26),
  );
}
function cantarella(k: Kit) {
  const { passive, window, actionsOf } = k;
  window(
    "poison",
    0,
    "Poison · Emprunts d’Écho",
    "action-end",
    [12, 22],
    10,
    [bonus(perStack(6))],
    { cap: 2, selectors: [elem("havoc")] },
  );
  passive(
    "trance",
    1,
    "S1 · Graceful Step, Flickering Reverie et Perception Drain",
    [mv(50)],
    actionsOf(11, 12, 22),
  );
  passive("flow", 3, "S3 · Flowing Suffocation", [mv(370)], actionsOf(30));
  passive("sting", 6, "S6 · Phantom Sting", [mv(80)], actionsOf(18, 19, 20));
  window("suffocation", 6, "S6 · Défense ignorée", "action-start", [30], 10, [
    ignore(30),
  ]);
}
function carlotta(k: Kit) {
  const { passive, window, actionsOf, define, on } = k;
  window(
    "deconstruction",
    0,
    "Deconstruction",
    "damage-dealt",
    [29, 14, 19, 31, 18],
    4,
    [ignore(18)],
  );
  window(
    "dispersion",
    1,
    "S1 · Deconstruction",
    "damage-dealt",
    [29, 14, 19, 31, 18],
    4,
    [cr(12.5)],
  );
  const id = k.key("bow");
  // Casting Imminent Oblivion requires a full bar. Do not grant the effect
  // to an arbitrary Liberation on a manually edited rotation.
  define("bow", "Final Bow", {
    lifecycle: { duration: { kind: "indefinite" }, endOnSwitchOut: "owner" },
    rules: [{ mods: [mv(80)], selectors: [actionsOf(18, 19, 21)] }],
    triggers: [
      {
        event: "action-start",
        predicates: [on(31)],
        operations: [activate(id)],
      },
      { event: "action-end", predicates: [on(21)], operations: [expire(id)] },
    ],
  });
  passive("finale", 2, "S2 · Fatal Finale", [mv(126)], actionsOf(21));
  passive(
    "splendor",
    3,
    "S3 · Art of Violence et Chromatic Splendor",
    [mv(93)],
    actionsOf(13, 14),
  );
  window(
    "skill",
    4,
    "S4 · Compétence de résonance",
    "action-start",
    [31],
    30,
    [bonus(25)],
    { target: "team", selectors: [type("resonanceSkill")] },
  );
  passive("oblivion", 5, "S5 · Imminent Oblivion", [mv(47)], actionsOf(31));
  passive("knell", 6, "S6 · Death Knell", [mv(186.6)], actionsOf(19));
}
function changli(k: Kit) {
  const { passive, window, actionsOf, define, on } = k;
  const fire = k.key("enflamement");
  define("enflamement", "Secret Strategist", {
    initial: true,
    lifecycle: {
      duration: { kind: "indefinite" },
      stacks: { kind: "shared", max: 4, initial: 0 },
    },
    rules: [{ mods: [bonus(perStack(5))], selectors: [actionsOf(16, 17)] }],
    triggers: [
      {
        event: "action-end",
        predicates: [on(16, 17)],
        operations: [gain(fire)],
      },
      {
        event: "action-start",
        predicates: [on(21)],
        operations: [gain(fire, 4)],
      },
      {
        event: "action-end",
        predicates: [on(27)],
        operations: [{ kind: "clear-stacks", effectId: fire }],
      },
    ],
  });
  passive(
    "sweep",
    0,
    "Sweeping Force",
    [bonus(20), ignore(15)],
    actionsOf(27, 21),
  );
  passive(
    "tripartite",
    1,
    "S1 · Tripartite Flames et Flaming Sacrifice",
    [bonus(10)],
    actionsOf(15, 16, 17, 27),
  );
  window("crit", 2, "S2 · Enflamement", "action-end", [16, 17, 21], 8, [
    cr(25),
  ]);
  passive("radiance", 3, "S3 · Radiance of Fealty", [bonus(80)], actionsOf(21));
  window(
    "ally",
    4,
    "S4 · Obedience of Rules",
    "action-end",
    [25],
    30,
    [atk(20)],
    { target: "team" },
  );
  passive(
    "sacrifice",
    5,
    "S5 · Flaming Sacrifice",
    [mv(50), bonus(50)],
    actionsOf(27),
  );
  passive(
    "ignore",
    6,
    "S6 · Défense ignorée",
    [ignore(40)],
    actionsOf(15, 16, 17, 27, 21),
  );
}
function cartethyia(k: Kit) {
  const { passive, window, actionsOf, define, on } = k;
  const fleur = actionsOf(14, 15, 16, 24, 25, 26, 27);
  const key = "aero-erosion",
    count = { kind: "target-stacks" as const, id: key };
  define("erosion", "Wind’s Indelible Imprint · Érosion sur la cible", {
    rules: [
      {
        mods: [amp(sum(30, product(10, clamp(sum(count, -3), 0, 3))))],
        if: [onTarget(key)],
      },
      {
        mods: [amp(clamp(product(20, count), 0, 100))],
        selectors: [actionsOf(27)],
        name: "Blade of Howling Squall · Érosion consommée",
      },
    ],
  });
  const entry = k.key("shadow"),
    manifest = k.key("manifest");
  define("shadow", "Sword of Divinity · trois ombres rappelées", {
    lifecycle: { duration: { kind: "indefinite" } },
    triggers: [
      {
        event: "action-end",
        predicates: [on(11)],
        operations: [activate(entry)],
      },
      {
        event: "action-start",
        predicates: [on(27)],
        operations: [expire(entry), expire(manifest)],
      },
    ],
  });
  define("manifest", "Mandate of Divinity · Fleurdelys", {
    target: "team",
    lifecycle: {
      duration: { kind: "indefinite" },
      tickScale: { id: key, factor: 0.5 },
    },
    rules: [
      {
        mods: [amp(50)],
        selectors: [{ kind: "action-category", anyOf: [key] }],
      },
    ],
    triggers: [
      {
        event: "action-start",
        predicates: [on(25, 12, 13, 14, 15, 16, 23, 24, 26), has(entry)],
        operations: [activate(manifest)],
      },
    ],
  });
  // The transformation itself is a non-damaging step. The first identifiable
  // Fleurdelys hit after the three-shadow plunge is our capture point.
  const ready = k.key("knight-ready"),
    limit = k.key("knight-limit");
  define("knight-ready", "S2 · A Knight’s Heartfelt Prayers", {
    min: 2,
    lifecycle: { duration: { kind: "indefinite" } },
    triggers: [
      {
        event: "action-end",
        predicates: [on(11)],
        operations: [activate(ready)],
      },
      {
        event: "action-start",
        predicates: [on(25, 12, 13, 14, 15, 16, 23, 24, 26), has(ready)],
        operations: [activate(limit)],
      },
      {
        event: "damage-dealt",
        hitIndex: 0,
        predicates: [on(25, 12, 13, 14, 15, 16, 23, 24, 26), has(ready)],
        operations: [
          { kind: "apply-status", statusId: key, stacks: n(3) },
          { kind: "trigger-status", statusId: key },
          expire(ready),
        ],
      },
    ],
  });
  define("knight-limit", "S2 · Plafond d’Érosion", {
    min: 2,
    lifecycle: {
      duration: { kind: "indefinite" },
      statusLimit: { ids: [key], extra: 3 },
    },
    initial: false,
  });
  define("detonate", "Fleurdelys · Érosion immédiate", {
    triggers: [
      {
        event: "damage-dealt",
        hitIndex: 0,
        predicates: [on(16, 23, 26)],
        operations: [{ kind: "trigger-status", statusId: key, consume: 1 }],
      },
      {
        event: "action-end",
        predicates: [on(27), not(atLeast(6))],
        operations: [{ kind: "remove-status", statusId: key }, expire(limit)],
      },
      {
        event: "action-end",
        predicates: [on(27), atLeast(6)],
        operations: [{ kind: "apply-status", statusId: key, stacks: n(16) }],
      },
    ],
  });
  const ailments = [
    "aero-erosion",
    "fusion-burst",
    "glacio-chafe",
    "spectro-frazzle",
    "havoc-bane",
    "electro-flare",
    "precise-hiyuki-glacio-bite-status",
  ];
  define("aero-outro", "Outro · Aero sur cible affectée", {
    target: "other-team-members",
    lifecycle: fixed(20),
    triggers: [{ event: "outro", operations: [activate(k.key("aero-outro"))] }],
    rules: [
      {
        mods: [amp(17.5)],
        selectors: [elem("aero")],
        if: [{ kind: "or", predicates: ailments.map((id) => onTarget(id)) }],
      },
    ],
  });
  // A legal final attack implies 120 Conviction. Intermediate thresholds are
  // deliberately not inferred from arbitrary elapsed time.
  passive(
    "conviction",
    1,
    "S1 · 120 de Conviction au coup final",
    [cd(100)],
    actionsOf(27),
  );
  passive(
    "knight",
    2,
    "S2 · Attaques et Intro de Cartethyia",
    [mv(50)],
    actionsOf(2, 3, 4, 8),
  );
  passive(
    "shadows",
    2,
    "S2 · Attaque aérienne de Cartethyia",
    [mv(200)],
    actionsOf(11),
  );
  passive("blade", 3, "S3 · Blade of Howling Squall", [mv(100)], actionsOf(27));
  window(
    "formation",
    4,
    "S4 · Application d’un effet négatif",
    "status-applied",
    [],
    20,
    [bonus(20)],
    {
      target: "team",
      listenToTeam: true,
      predicates: [
        statusSignal(
          "aero-erosion",
          "fusion-burst",
          "glacio-chafe",
          "spectro-frazzle",
          "havoc-bane",
          "electro-flare",
        ),
      ],
    },
  );
  passive("fleur", 6, "S6 · Fleurdelys", [amp(40)], fleur);
}
function ciaccona(k: Kit) {
  const { passive, window, actionsOf, define, on } = k;
  window("tonic", 0, "Outro · Aero Erosion", "outro", [], 30, [amp(100)], {
    target: "team",
    selectors: [{ kind: "action-category", anyOf: ["aero-erosion"] }],
  });
  passive("winds", 0, "Winds of Rinascita", [bonus(30)], actionsOf(22));
  window("stage", 1, "S1 · Attaque normale", "action-start", [3, 4], 10, [
    atk(35),
  ]);
  const concert = k.key("concert"),
    recital = k.key("recital");
  // The script maintains the concert through the sylph until Ciaccona is
  // switched back in. No fictitious tick interval for the repeated notes.
  define("concert", "Solo Concert · Ensemble Sylph", {
    target: "team",
    lifecycle: { duration: { kind: "indefinite" } },
    triggers: [
      {
        event: "action-end",
        predicates: [on(4)],
        operations: [activate(concert)],
      },
      { event: "switch-in", operations: [expire(concert)] },
    ],
    rules: [{ mods: [bonus(24)], selectors: [elem("aero")] }],
  });
  define("recital", "S2 · Singer’s Triple Cadenza", {
    min: 2,
    target: "team",
    lifecycle: { duration: { kind: "indefinite" } },
    triggers: [
      {
        event: "action-start",
        predicates: [on(17)],
        operations: [activate(recital)],
      },
      { event: "switch-in", operations: [expire(recital)] },
    ],
    rules: [{ mods: [bonus(40)], selectors: [elem("aero")] }],
  });
  passive(
    "downbeat",
    4,
    "S4 · Quadruple Downbeat et Libération",
    [ignore(45)],
    actionsOf(22, 17),
  );
  passive(
    "poem",
    5,
    "S5 · Libération",
    [bonus(40)],
    type("resonanceLiberation"),
  );
  define("solo", "S6 · Solo Concert", {
    min: 6,
    triggers: [
      {
        event: "action-end",
        predicates: [on(4)],
        operations: [
          emit(k.strike("solo", "Solo Concert", 220, 1, "resonanceLiberation")),
        ],
      },
    ],
  });
}
function shorekeeper(k: Kit) {
  const id = k.key("realm"),
    end = "precise-shorekeeper-end-loop";
  // The panel read belongs to the field's creator. The two possible +10
  // Energy Regen effects are not read from the incoming damage dealer.
  const fallacy = has("fallacy-energy-regen-self");
  const bonuses = [false, true].flatMap((echo) => {
    const er = clamp(sum(read("energyRegen", "panel"), echo ? 20 : 10), 0, 250);
    const pred = echo ? fallacy : not(fallacy);
    return [
      {
        mods: [cr(product(er, 0.05))],
        if: [has(id, 2), pred],
        name: "Inner Stellarealm · Taux CRIT",
      },
      {
        mods: [cd(product(er, 0.1))],
        if: [has(id, 3), pred],
        name: "Supernal Stellarealm · Dégâts CRIT",
      },
    ];
  });
  k.define("realm", "End Loop · Stellarealm", {
    target: "team",
    lifecycle: fixed(30, {
      stacks: { kind: "shared", max: 3, initial: 1 },
      extension: { seconds: 10, limitSeconds: 40, maxExtensions: 1 },
    }),
    rules: [
      ...bonuses,
      { min: 2, mods: [atk(40)], name: "S2 · Outer Stellarealm · ATQ" },
    ],
    triggers: [
      {
        event: "action-end",
        predicates: [when(end)],
        operations: [expire(id), activate(id)],
      },
      {
        event: "action-end",
        predicates: [when(end), atLeast(1)],
        operations: [{ kind: "extend-effect", effectId: id }],
      },
      {
        event: "intro",
        listenToTeam: true,
        predicates: [has(id)],
        operations: [gain(id)],
      },
      {
        event: "action-end",
        predicates: [k.on(21), not(atLeast(1))],
        operations: [expire(id)],
      },
    ],
  });
}
export function legacyKits(k: Kit) {
  const kits: Record<string, (k: Kit) => void> = {
    augusta,
    brant,
    cantarella,
    carlotta,
    cartethyia,
    changli,
    ciaccona,
    shorekeeper,
  };
  kits[k.r.id]?.(k);
}
