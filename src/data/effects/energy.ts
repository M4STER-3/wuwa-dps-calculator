import type {
  CombatEventKind,
  CombatPredicate,
  TriggerOperation,
} from "@/domain/effect-models";
import type { Resonator } from "@/domain/models";
import { Kit, n, has, activate, expire, gain, atLeast } from "./kit";

const add = (resourceId: string, value: number): TriggerOperation => ({
  kind: "resource",
  resourceId,
  operation: "gain",
  amount: n(value),
});
const res = (amount: number) => add("resonance-energy", amount);
const con = (amount: number) => add("concerto", amount);

/** Gains listed separately in the skill, passive or sequence text. Do not
 * rescale or share them a second time. Where the source already includes a
 * gain (e.g. Qiuyuan's fifth slash), it is left in the action profile. */
export function energyEffects(r: Resonator) {
  const k = new Kit(r);
  const restore = (
    key: string,
    min: number,
    label: string,
    event: CombatEventKind,
    codes: (number | string)[],
    operations: TriggerOperation[],
    icd = 0,
    conditions: CombatPredicate[] = [],
  ) => {
    k.define("energy-" + key, label, {
      min,
      triggers: [
        {
          event,
          predicates: [
            ...(codes.length ? [k.on(...codes)] : []),
            ...conditions,
          ],
          operations,
          ...(icd
            ? { cooldown: { seconds: icd, scope: "owner" as const } }
            : {}),
        },
      ],
    });
  };
  switch (r.id) {
    case "calcharo":
      restore(
        "mercy",
        0,
        "Mercy",
        "action-start",
        ["calcharo-mercy"],
        [res(6)],
      );
      restore(
        "messenger",
        0,
        "Death Messenger",
        "action-start",
        ["calcharo-death-messenger"],
        [res(5)],
      );
      break;
    case "lumi":
      restore(
        "pounce",
        0,
        "Energized Pounce / Rebound",
        "action-start",
        [27, 28],
        [res(5)],
      );
      break;
    case "shorekeeper":
      restore(
        "realm",
        3,
        "S3 · End Loop",
        "action-start",
        ["precise-shorekeeper-end-loop"],
        [con(20)],
        25,
      );
      break;
    case "sanhua":
      restore("gaze", 4, "S4 · Glacial Gaze", "action-start", [14], [res(10)]);
      break;
    case "lingyang":
      restore(
        "intro",
        2,
        "S2 · Lion Awakens",
        "action-start",
        [19],
        [res(10)],
        20,
      );
      break;
    case "zhezhi":
      restore(
        "zenith",
        1,
        "S1 · Creation’s Zenith",
        "action-start",
        [23],
        [res(15)],
      );
      break;
    case "mortefi":
      restore("echo", 2, "S2 · Écho", "echo-skill", [], [res(10)], 20);
      break;
    case "encore":
      restore(
        "welcome",
        2,
        "S2 · Wooly Strike et Energetic Welcome",
        "action-start",
        [5, 12],
        [res(10)],
        10,
      );
      break;
    case "lupa":
      restore(
        "glory",
        1,
        "S1 · Fire-Kissed Glory",
        "action-start",
        [27],
        [con(10)],
      );
      break;
    case "denia":
      restore(
        "act",
        3,
        "S3 · Final Act – Breakdown",
        "action-start",
        [202],
        [con(30)],
      );
      break;
    case "roccia":
      restore(
        "trick",
        1,
        "S1 · Acrobatic Trick",
        "action-start",
        [10],
        [con(10)],
      );
      break;
    case "taoqi":
      restore(
        "counter",
        5,
        "S5 · Power Shift",
        "damage-dealt",
        [9, 10, 11],
        [res(20)],
      );
      break;
    case "yinlin":
      restore(
        "blast",
        2,
        "S2 · Electromagnetic Blast",
        "damage-dealt",
        [13],
        [res(5)],
      );
      break;
    case "yuanwu":
      restore(
        "intro",
        2,
        "S2 · Thunder Bombardment",
        "action-start",
        [21],
        [res(15)],
      );
      break;
    case "yangyang":
      restore(
        "heavy",
        2,
        "S2 · Attaque lourde",
        "damage-dealt",
        [5],
        [res(10)],
        20,
      );
      break;
    case "mornye":
      restore("intro", 0, "Convergence", "action-start", [25], [con(20)], 20);
      restore(
        "observation",
        0,
        "Wide Field Observation 3",
        "action-start",
        [7],
        [con(20)],
        20,
      );
      restore(
        "array",
        3,
        "S3 · Distributed Array",
        "action-start",
        [17],
        [con(25)],
        25,
      );
      break;
    case "suisui": {
      // The enhanced version's extra 13 is a base hit gain in the 3.8
      // table. creditCast chooses that profile while the passive is ready.
      const id = k.key("kingfisher");
      k.define("kingfisher", "S3 · Kingfisher", {
        min: 3,
        lifecycle: {
          duration: { kind: "indefinite" },
          endOnSwitchOut: "owner",
        },
        triggers: [
          {
            event: "action-start",
            predicates: [k.on(203)],
            operations: [activate(id)],
          },
          {
            event: "action-start",
            predicates: [k.on(704), has(id)],
            operations: [con(20), expire(id)],
            cooldown: { seconds: 25, scope: "owner" },
          },
        ],
      });
      break;
    }
    case "baizhi": {
      const id = k.key("energy-concentration");
      k.define("energy-concentration", "Concentration · gains par charge", {
        initial: true,
        rules: [{ mods: [] }],
        lifecycle: {
          duration: { kind: "indefinite" },
          stacks: { kind: "shared", max: 4, initial: 0 },
        },
        triggers: [
          {
            event: "action-end",
            predicates: [k.on(1, 2, 3, 4)],
            operations: [gain(id)],
          },
          ...[1, 2, 3, 4].flatMap((level) => [
            {
              event: "action-start" as const,
              predicates: [k.on(7), has(id, level)],
              operations: [con(4), res(2.5)],
            },
            {
              event: "action-start" as const,
              predicates: [k.on(11), has(id, level)],
              operations: [con(8)],
            },
            {
              event: "action-start" as const,
              predicates: [k.on(11), has(id, level), atLeast(1)],
              operations: [res(2.5)],
            },
          ]),
          {
            event: "action-end",
            predicates: [k.on(11, 7)],
            operations: [{ kind: "clear-stacks", effectId: id }],
          },
        ],
      });
      break;
    }
    case "rover-havoc":
      restore(
        "surge",
        0,
        "Bleak Crescendo",
        "damage-dealt",
        [21, 22, 23, 24, 25],
        [res(1)],
        1,
        [has(k.key("surge"))],
      );
      break;
    case "qiuyuan":
      restore(
        "second",
        3,
        "S3 · Second cycle",
        "action-start",
        [25, 26, 27],
        [con(30)],
        0,
        [has("precise-qiuyuan-s3-second-forte-cycle")],
      );
      break;
    case "iuno": {
      // The model assumes the character remains inside the field while active.
      const signal = k.key("moon-energy");
      k.define("moon-energy", "S1 · Full Moon Domain", {
        min: 1,
        triggers: [
          {
            event: "action-end",
            predicates: [k.on(32)],
            cooldown: { seconds: 25, scope: "owner" },
            operations: Array.from({ length: 30 }, (_, i) => ({
              kind: "emit-event" as const,
              eventKind: "custom" as const,
              signal,
              delaySeconds: i + 1,
            })),
          },
          {
            event: "custom",
            predicates: [
              { kind: "identity", field: "eventSourceId", anyOf: [signal] },
              { kind: "on-field", value: true },
            ],
            cooldown: { seconds: 1, scope: "owner" },
            operations: [res(1)],
          },
        ],
      });
      break;
    }
  }
  return k.effects;
}
export function handoffGains(id: string) {
  if (id === "yangyang")
    return [1, 2, 3, 4, 5].map((delay) => ({
      delay,
      amount: 4,
      label: "Yangyang · Outro",
    }));
  if (id === "zhezhi")
    return [{ delay: 0, amount: 15, label: "Zhezhi · Outro" }];
  return [];
}
