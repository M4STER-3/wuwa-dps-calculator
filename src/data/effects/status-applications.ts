import type {
  CombatPredicate,
  StatusDefinition,
  TriggerDefinition,
} from "@/domain/effect-models";
import {
  Kit,
  n,
  atLeast,
  has,
  not,
  sum,
  activate,
  fixed,
  statusSignal,
  onTarget,
  ignore,
} from "./kit";

// Game database, skill and chain descriptions. Coverage is limited to impacts
// in the selected script. A mode alone must not trigger the weapon.
type Code = string | number;
type Application = {
  actions: Code[];
  hitIndex?: number;
  emitted?: boolean;
  cast?: boolean;
  stacks?: number;
  mode?: string;
  if?: CombatPredicate[];
  icd?: number;
};
const shifts = {
  hack: "hack-shifting",
  tune: "tune-strain-shifting",
  rupture: "tune-rupture-shifting",
} as const;
function apply(k: Kit, status: StatusDefinition, entries: Application[]) {
  const triggers: Omit<TriggerDefinition, "id">[] = entries.map((e) => ({
    event: e.cast ? "action-start" : "damage-dealt",
    ...(e.cast || e.emitted ? {} : { hitIndex: e.hitIndex ?? 0 }),
    predicates: [
      k.on(...e.actions),
      ...(e.mode
        ? [
            {
              kind: "identity" as const,
              field: "resonanceMode" as const,
              anyOf: [e.mode],
            },
          ]
        : []),
      ...(e.if ?? []),
    ],
    ...(e.icd
      ? { cooldown: { seconds: e.icd, scope: "action-target" as const } }
      : {}),
    operations: [
      { kind: "apply-status", statusId: status.id, stacks: n(e.stacks ?? 1) },
    ],
  }));
  k.define("apply-" + status.id, status.label, {
    statuses: [status],
    triggers,
  });
}
const shifted = (id: string, label: string): StatusDefinition => ({
  id,
  label,
  maxStacks: 1,
  shared: true,
  durationSeconds: 25,
});
const chafe: StatusDefinition = {
  id: "glacio-chafe",
  label: "Glacio Chafe",
  maxStacks: 10,
  shared: true,
  durationSeconds: 15,
  decay: true,
  damage: { kind: "glacioChafe", when: "application" },
};
const flare: StatusDefinition = {
  id: "electro-flare",
  label: "Electro Flare",
  maxStacks: 10,
  shared: true,
  durationSeconds: 15,
  decay: true,
  damage: {
    kind: "electroFlare",
    when: "interval",
    intervalSeconds: 5,
    consume: "half",
  },
};
const burst: StatusDefinition = {
  id: "fusion-burst",
  label: "Fusion Burst",
  maxStacks: 10,
  shared: true,
  durationSeconds: 15,
  decay: true,
  damage: { kind: "fusionBurst", when: "maximum" },
};
const erosion: StatusDefinition = {
  id: "aero-erosion",
  label: "Aero Erosion",
  maxStacks: 3,
  shared: true,
  durationSeconds: 14.8,
  decay: true,
  damage: { kind: "aeroErosion", when: "interval", intervalSeconds: 3 },
};
const frazzle: StatusDefinition = {
  id: "spectro-frazzle",
  label: "Spectro Frazzle",
  maxStacks: 10,
  shared: true,
  damage: {
    kind: "spectroFrazzle",
    when: "interval",
    intervalSeconds: 3,
    consume: "one",
  },
};
export const bane: StatusDefinition = {
  id: "havoc-bane",
  label: "Havoc Bane",
  shared: true,
  maxStacks: 3,
  durationSeconds: 25,
  decay: true,
  modifiers: [
    {
      kind: "defense-reduction",
      stacking: "additive",
      valuePerStack: 0.02,
      maxStacks: 12,
    },
  ],
};
export const negativeSignals = [
  erosion.id,
  flare.id,
  burst.id,
  chafe.id,
  frazzle.id,
  bane.id,
];

export function bindApplications(k: Kit) {
  const hack = shifted(shifts.hack, "Hack – Shifting");
  const strain = shifted(shifts.tune, "Tune Strain – Shifting");
  const rupture = shifted(shifts.rupture, "Tune Rupture – Shifting");
  // The target owns a single Shifting marker. The first matching listener
  // consumes it on a real Tune Break. Another applier cannot consume it twice.
  // WuWa Calc 241dde8, data/mechanics/system/system.json.
  const responses: [StatusDefinition, string, string, number][] = [
    [rupture, "tune-rupture-interfered", "Tune Rupture", 8],
    [strain, "tune-strain-interfered", "Tune Strain", 30],
    [hack, "hack-interfered", "Hack", 8],
  ];
  const eligible =
    k.r.id === "lynae"
      ? [rupture, strain]
      : k.r.id === "aemeath"
        ? [rupture]
        : k.r.id === "denia" || k.r.id === "luuk-herssen"
          ? [strain]
          : k.r.id === "rebecca" || k.r.id === "lucy"
            ? [hack]
            : [];
  for (const [mark, id, label, durationSeconds] of responses) {
    if (!eligible.includes(mark)) continue;
    k.define("break-" + id, label + " · Interfered", {
      statuses: [
        {
          id,
          label: label + " – Interfered",
          shared: true,
          maxStacks: 1,
          durationSeconds,
        },
      ],
      triggers: [
        {
          event: "tune-break",
          listenToTeam: true,
          requiresDamageEvent: true,
          predicates: [onTarget(mark.id)],
          operations: [
            {
              kind: "trigger-status",
              statusId: mark.id,
              consume: "all",
              damage: false,
            },
            { kind: "apply-status", statusId: id, stacks: n(1) },
          ],
        },
      ],
    });
  }
  switch (k.r.id) {
    case "chisa": {
      const realm = k.key("realm"),
        cap = k.key("limit"),
        thread = k.key("bane");
      k.window(
        "realm",
        0,
        "Outro · Resonant Thread of Closure",
        "outro",
        [],
        20,
        [],
        { target: "team" },
      );
      k.define("limit", "Thread of Closure · plafond des altérations", {
        lifecycle: fixed(15, {
          statusLimit: { ids: negativeSignals, extra: 3 },
        }),
        triggers: [
          {
            event: "action-hit",
            listenToTeam: true,
            predicates: [has(realm)],
            operations: [activate(cap)],
          },
        ],
      });
      k.define("bane", "Thread of Bane · DÉF ignorée sur cible piégée", {
        target: "team",
        lifecycle: fixed(15, { bindTriggeringActor: true }),
        rules: [{ mods: [ignore(18)], if: [onTarget("unseen-snare")] }],
        triggers: [
          {
            event: "status-applied",
            listenToTeam: true,
            predicates: [has(realm), statusSignal(...negativeSignals)],
            operations: [activate(thread)],
          },
        ],
      });
      break;
    }
    case "lucy":
      apply(k, hack, [{ actions: [17, 24, 26] }]);
      break;
    case "rebecca":
      apply(k, hack, [{ actions: [26, 27, 31, 35, 36], icd: 3 }]);
      break;
    case "luuk-herssen":
      apply(k, strain, [{ actions: [6, 7, 8, 9, 10, 11, 14, 15, 16, 17, 29] }]);
      break;
    case "denia": {
      const major = [201, 202, 301, 302];
      const normal = [3, 4, 10, 11, 910, 911];
      apply(k, strain, [
        { actions: [...major, ...normal], mode: "tune-strain", icd: 2 },
        { actions: [401], mode: "tune-strain", icd: 2, emitted: true },
      ]);
      apply(k, burst, [
        { actions: major, mode: "fusion-burst", stacks: 2, icd: 2 },
        {
          actions: [401],
          mode: "fusion-burst",
          stacks: 2,
          icd: 2,
          emitted: true,
        },
        { actions: normal, mode: "fusion-burst", icd: 2 },
      ]);
      break;
    }
    case "aemeath": {
      const actions = [
        "aemeath-basic-3",
        "aemeath-basic-4",
        "mech-basic-3",
        "mech-basic-4",
        "armament-merge",
        "call-of-dawn",
        "intro-normal",
        "intro-mech",
      ];
      apply(k, rupture, [{ actions, mode: "tune-rupture", icd: 3 }]);
      apply(k, burst, [
        { actions, mode: "fusion-burst", icd: 3 },
        {
          actions: ["mech-heavy-2", "aemeath-heavy-2"],
          mode: "fusion-burst",
          if: [atLeast(3), has("scenario-aemeath-instant-response-heavy")],
        },
      ]);
      break;
    }
    case "lucilla":
      apply(k, chafe, [
        { actions: [24, 25] },
        { actions: [10, 27], mode: "glacio-chafe" },
      ]);
      break;
    case "suisui":
      apply(k, chafe, [{ actions: [202, 601, 704] }]);
      break;
    case "rover-electro":
      apply(k, flare, [
        { actions: [22], hitIndex: 8, stacks: 10 },
        { actions: [16], stacks: 5, if: [atLeast(2)] },
      ]);
      break;
    case "buling":
      apply(k, flare, [
        { actions: [28], stacks: 4, icd: 10 },
        { actions: [23], cast: true, stacks: 6, if: [atLeast(5)] },
        { actions: [31], stacks: 2 },
      ]);
      break;
    case "cartethyia":
      apply(k, erosion, [
        { actions: [4] },
        { actions: [6, 8], stacks: 2 },
        { actions: [16, 20, 23, 26], if: [atLeast(3)], stacks: 2 },
      ]);
      break;
    case "ciaccona":
      apply(k, erosion, [{ actions: [4, 14, 24, 22, 26] }]);
      break;
    case "rover-aero": {
      const ids = [
        "spectro-frazzle",
        "havoc-bane",
        "fusion-burst",
        "glacio-chafe",
        "electro-flare",
      ];
      k.define("conversion", "Skyfall Severance · Conversion en Érosion", {
        statuses: [erosion],
        triggers: [
          {
            event: "damage-dealt",
            hitIndex: 0,
            predicates: [k.on(14)],
            operations: [
              {
                kind: "apply-status",
                statusId: erosion.id,
                stacks: sum(
                  ...ids.map((id) => ({ kind: "target-stacks" as const, id })),
                ),
              },
              ...ids.map((statusId) => ({
                kind: "trigger-status" as const,
                statusId,
                consume: "all" as const,
                damage: false,
              })),
            ],
          },
        ],
      });
      break;
    }
    case "rover-spectro":
      apply(k, frazzle, [
        { actions: [20, 32] },
        { actions: [20, 32], hitIndex: 1 },
        { actions: [15, 28], hitIndex: 1, stacks: 6 },
      ]);
      // WuWa Calc 241dde8, Rover_(Spectro).json. Trigger on the first
      // contact only. The second stack must not extend Shimmer again.
      k.define("shimmer", "Shimmer · maintien des cumuls de Spectro Frazzle", {
        target: "enemy",
        lifecycle: fixed(9, { preserveTickStacks: frazzle.id }),
        triggers: [
          {
            event: "damage-dealt",
            hitIndex: 0,
            predicates: [k.on(20, 32)],
            operations: [activate(k.key("shimmer"))],
          },
        ],
      });
      break;
    case "phoebe": {
      const mode = has(k.key("confession"));
      apply(k, frazzle, [
        { actions: [30, 31] },
        { actions: [26], stacks: 5, if: [mode] },
        { actions: [20], stacks: 8, if: [mode, not(atLeast(1))] },
        { actions: [20], stacks: 10, if: [mode, atLeast(1)] },
      ]);
      break;
    }
  }
}
