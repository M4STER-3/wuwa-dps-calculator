import type { CombatPredicate, TriggerOperation } from "@/domain/effect-models";
import {
  Kit,
  activate,
  amp,
  atLeast,
  elem,
  emit,
  expire,
  fixed,
  gain,
  has,
  mod,
  n,
  not,
  onTarget,
  perStack,
  stat,
  statusSignal,
} from "./kit";

const ownerMode = (mode: string): CombatPredicate => ({
  kind: "identity",
  field: "ownerResonanceMode",
  anyOf: [mode],
});
const burst = "fusion-burst";
const chain = "fusion-trail";
const inFusion = ownerMode(burst);
const tagged = { kind: "action-category" as const, anyOf: [burst] };
const maxBurst = {
  kind: "trigger-status" as const,
  statusId: burst,
  atMaximum: true,
};

/** Counts applications from all party members. An automatic Burst consumes
 * the shared pool, while Seraphic Duet spends only the separate trail. */
export function aemeathFusion(k: Kit) {
  const actionId = "aemeath-fusion-burst";
  const duet = k.on("seraphic-encore", "seraphic-overture");
  const seed = { kind: "apply-status" as const, statusId: burst, stacks: n(1) };
  const signal: TriggerOperation = {
    kind: "emit-event",
    eventKind: burst,
    delaySeconds: 0,
    applicationOnly: true,
  };
  k.define(chain, "Fusion Trail", {
    statuses: [
      {
        id: chain,
        label: "Fusion Trail",
        shared: true,
        maxStacks: 30,
        durationSeconds: 30,
      },
    ],
    triggers: [
      // Initial upkeep and recovery after a detonation, including off field.
      ...(["rotation-step-start", "status-tick"] as const).map((event) => ({
        event,
        listenToTeam: true,
        predicates: [
          inFusion,
          not(onTarget(burst)),
          ...(event === "status-tick" ? [statusSignal(burst)] : []),
        ],
        operations: [seed],
      })),
      {
        event: "status-applied",
        predicates: [inFusion, statusSignal(burst)],
        operations: [signal],
      },
      ...[1, 2].map((factor) => ({
        event: "status-applied" as const,
        listenToTeam: true,
        predicates: [
          inFusion,
          statusSignal(burst),
          factor === 2 ? atLeast(6) : not(atLeast(6)),
        ],
        operations: [
          {
            kind: "apply-status" as const,
            statusId: chain,
            stacks: n(factor),
            perAppliedStack: true,
          },
        ],
      })),
      {
        event: "status-applied",
        listenToTeam: true,
        predicates: [inFusion, statusSignal(burst), onTarget(burst, 6)],
        operations: [{ ...maxBurst, actionId, consume: "all" }],
      },
      {
        event: "action-start",
        predicates: [inFusion, atLeast(6), duet],
        operations: [{ kind: "apply-status", statusId: chain, stacks: n(10) }],
      },
      ...[false, true].map((s2) => ({
        event: "action-end" as const,
        predicates: [
          inFusion,
          duet,
          onTarget(chain),
          s2 ? atLeast(2) : not(atLeast(2)),
        ],
        operations: [
          {
            ...maxBurst,
            actionId,
            increase: s2 ? 400 : 200,
            removeForBonus: { statusId: chain, perStack: s2 ? 15 : 10 },
          },
        ],
      })),
    ],
  });
  k.define("trail-cap", "S6 · Fusion Trail", {
    min: 6,
    lifecycle: {
      duration: { kind: "indefinite" },
      statusLimit: { ids: [chain], extra: 30 },
    },
  });
  k.define("burst-crit", "S6 · Fusion Burst des alliés", {
    min: 6,
    target: "other-team-members",
    lifecycle: { duration: { kind: "indefinite" } },
    rules: [
      {
        selectors: [tagged],
        mods: [
          {
            kind: "fixed-crit-override",
            stacking: "override",
            critRatePercent: 80,
            critDamagePercent: 275,
          },
        ],
      },
    ],
    triggers: [
      {
        event: "rotation-step-start",
        listenToTeam: true,
        maxTriggers: 1,
        predicates: [inFusion],
        operations: [activate(k.key("burst-crit"))],
      },
    ],
  });
}

export function deniaField(k: Kit) {
  // WuWa Calc 241dde8, Denia.json, Erosion Field. The initial 158f
  // crosses 131 frames of time stop. Subsequent intervals use the kit's
  // 4s / 3s cadence. Refreshing the field replaces outstanding pulses.
  const [field] = k.ids(401);
  const id = k.key("erosion-field");
  k.define("erosion-field", "Erosion Field", {
    lifecycle: fixed(30 + 158 / 60, { uniqueness: "replace-existing" }),
    triggers: [false, true].map((s4) => ({
      event: "action-start",
      predicates: [k.on(202), s4 ? atLeast(4) : not(atLeast(4))],
      operations: [
        activate(id),
        ...Array.from({ length: s4 ? 10 : 8 }, (_, i): TriggerOperation => {
          const hit = emit(field);
          if (hit.kind !== "emit-action") throw Error("Missing field action");
          return {
            ...hit,
            action: {
              ...hit.action,
              field: {
                effectId: id,
                firstSeconds: 158 / 60,
                offsetSeconds: i * (s4 ? 3 : 4),
              },
            },
          };
        }),
      ],
    })),
  });
  k.window(
    "outro-burst",
    0,
    "Outro · Fusion Burst",
    "outro",
    [],
    30,
    [amp(60)],
    {
      target: "team",
      selectors: [tagged],
      predicates: [inFusion],
    },
  );
  for (const fusion of [true, false]) {
    const key = fusion ? "ally-fusion" : "ally-tune";
    k.define(
      key,
      fusion
        ? "S2 · Bonus Fusion de l’allié"
        : "S2 · Tune Break Boost de l’allié",
      {
        min: 2,
        target: "other-team-members",
        lifecycle: fixed(15, { bindTriggeringActor: true }),
        rules: [
          fusion
            ? {
                selectors: [elem("fusion")],
                mods: [mod("elemental-damage-bonus", 50)],
              }
            : { mods: [stat("tuneBreakBoost", 20)] },
        ],
        triggers: [
          {
            event: "status-applied",
            listenToTeam: true,
            otherActorOnly: true,
            predicates: [
              fusion ? inFusion : ownerMode("tune-strain"),
              statusSignal(fusion ? burst : "tune-strain-shifting"),
            ],
            operations: [activate(k.key(key))],
          },
        ],
      },
    );
  }
  const voidmatter = k.key("voidmatter");
  k.define("voidmatter", "S2 · Degenerate Voidmatter", {
    min: 2,
    lifecycle: fixed(15, { stacks: { kind: "shared", max: 10, initial: 0 } }),
    rules: [
      {
        selectors: [elem("fusion")],
        mods: [mod("resistance-ignore", perStack(0.01))],
      },
    ],
    triggers: [
      {
        event: "status-tick",
        listenToTeam: true,
        predicates: [inFusion, statusSignal(burst)],
        operations: [activate(voidmatter), gain(voidmatter)],
      },
    ],
  });
  const ready = k.key("field-burst");
  k.define("field-burst", "S6 · Fusion Burst du champ", {
    min: 6,
    lifecycle: fixed(32),
    triggers: [
      {
        event: "damage-dealt",
        predicates: [inFusion, k.on(202)],
        cooldown: { seconds: 2, scope: "owner" },
        operations: [activate(ready)],
      },
      // The application itself has already granted the two ordinary stacks.
      {
        event: "status-applied",
        predicates: [inFusion, k.on(field), statusSignal(burst), has(ready)],
        operations: [
          expire(ready),
          { ...maxBurst, actionId: "denia-field-burst", increase: 200 },
        ],
      },
    ],
  });
}
