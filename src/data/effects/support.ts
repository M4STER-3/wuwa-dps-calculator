import { projection } from "../lab-projection";
import { Kit, activate, atLeast, emit, expire, fixed, has, stat } from "./kit";
import type {
  ActionOutcomeDefinition,
  CombatAction,
  ScaledOutcomeFormula,
} from "@/domain/models";
import type { TriggerOperation } from "@/domain/effect-models";
import { signal } from "../equipment/rules";
type Stat = ScaledOutcomeFormula["scalingAttribute"];
function scales(id: number, scalingAttribute: Stat, factor = 1) {
  const rows = projection.support[id];
  if (rows?.length !== 10) throw Error("No support values for " + id);
  return Object.fromEntries(
    rows.map(([flat, percent], i) => [
      i + 1,
      { flat: flat * factor, percent: percent * factor, scalingAttribute },
    ]),
  );
}
const fixedAmount = (scalingAttribute: Stat, percent: number, flat = 0) =>
  Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [
      i + 1,
      { scalingAttribute, percent, flat },
    ]),
  );
const all = "nearby-resonators";
const unknown = { value: null, confidence: "unknown" as const };
const everyLevel = Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => [i + 1, []]),
);
const pulse = (signal: string, delaySeconds: number): TriggerOperation => ({
  kind: "emit-event",
  eventKind: "custom",
  signal,
  delaySeconds,
});
export function bindSupport(k: Kit) {
  const copy = new Map(k.r.combat!.actions.map((a) => [a.id, a]));
  function attach(code: number | string, outcomes: ActionOutcomeDefinition) {
    const [id] = k.ids(code),
      a = copy.get(id)!;
    if (!a) throw Error("Missing support action " + id);
    copy.set(id, { ...a, outcomes });
  }
  function extra(
    code: string,
    name: string,
    outcomes: ActionOutcomeDefinition,
    talent: CombatAction["talent"] = "outroSkill",
  ) {
    const id = k.key("proc-" + code);
    k.actions.push({
      id,
      name,
      level: 10,
      talent,
      source: k.r.source,
      multipliers: [],
      multipliersByTalentLevel: everyLevel,
      outcomes,
      castDurationSeconds: unknown,
      recoverySeconds: unknown,
      hitTimingsSeconds: unknown,
    });
    return id;
  }
  switch (k.r.id) {
    case "verina":
      for (const [code, row] of [
        ["verina-arboreal-flourish", 1700019],
        ["verina-coordinated-attack", 1700021],
        ["verina-starflower-heavy", 1700027],
        ["verina-starflower-midair", 1700027],
      ] as const)
        attach(code, {
          target: all,
          healingByTalentLevel: scales(row, "attack"),
        });
      attach("verina-grace-of-life-shield", {
        target: all,
        shieldByTalentLevel: fixedAmount("attack", 120),
        shieldDurationSeconds: 10,
      });
      break;
    case "shorekeeper":
      // A single cast summons five butterflies. The heal is attached to the
      // cast, never to its individual hits. No assumed interval for End Loop.
      for (const [code, row] of [
        [10, 1505011],
        [20, 1505022],
        [21, 1505023],
        ["precise-shorekeeper-end-loop", 1505015],
      ] as const)
        attach(code, { target: all, healingByTalentLevel: scales(row, "hp") });
      break;
    case "iuno": {
      for (const [code, row] of [
        [22, 1410027],
        [23, 1410028],
        [24, 1410029],
        [25, 1410030],
        [26, 1410031],
        [32, 1410033],
      ])
        attach(code, {
          target: all,
          healingByTalentLevel: scales(row, "attack"),
        });
      const base = extra("waxing", "Waxing Ascent", {
        target: "self",
        shieldByTalentLevel: fixedAmount("attack", 32),
        shieldDurationSeconds: 15,
      });
      // Preserve the reviewed trigger's list of valid casts, replacing only
      // the amount-less signal, so one cast can never proc a weapon twice.
      const source = k.r.combat!.effects.find(
        (e) => e.structuredEffect?.id === "precise-iuno-waxing-ascent",
      )?.structuredEffect;
      if (!source?.triggers?.length) throw Error("Missing Iuno shield trigger");
      k.define("ascent", "Waxing Ascent", {
        triggers: source.triggers.map((t) => ({
          event: t.event,
          predicates: t.predicates,
          operations: [emit(base)],
        })),
      });
      const full = extra("moon", "Absolute Fullness · S4", {
        target: all,
        shieldByTalentLevel: fixedAmount("attack", 160),
        shieldDurationSeconds: 30,
      });
      k.define("moon", "S4 · Absolute Fullness", {
        min: 4,
        triggers: [
          {
            event: "action-start",
            predicates: [k.on(32)],
            operations: [emit(full)],
          },
        ],
      });
      break;
    }
    case "augusta": {
      const shield = extra("glory", "Glory’s Favor", {
        target: "self",
        shieldByTalentLevel: fixedAmount("hp", 2.5, 350),
        shieldDurationSeconds: 5,
        shieldEnhancement: { sequence: 5, percent: 50 },
      });
      k.define("glory", "Glory’s Favor · bouclier", {
        triggers: [
          {
            event: "damage-dealt",
            cooldown: { seconds: 0.5, scope: "owner" },
            operations: [emit(shield)],
          },
        ],
      });
      break;
    }
    case "brant":
      attach(29, {
        target: all,
        healingByTalentLevel: scales(1206030, "energyRegen"),
      });
      attach(26, {
        target: all,
        shieldByTalentLevel: scales(1206028, "energyRegen"),
        shieldDurationSeconds: 30,
        shieldEnhancement: { sequence: 4, percent: 20 },
        healingByTalentLevel: fixedAmount("energyRegen", 660),
        healingFromSequence: 4,
      });
      break;
    case "cantarella":
      for (const code of [18, 19, 20, 22])
        attach(code, {
          target: all,
          healingByTalentLevel: scales(
            code === 22 ? 1607025 : 1607024,
            "attack",
          ),
        });
      k.passive("cure", 0, "Cure · soins", [stat("healingBonus", 20)]);
      k.passive(
        "dream-heal",
        4,
        "S4 · soins en Mirage",
        [stat("healingBonus", 25)],
        k.actionsOf(18, 19, 20, 22),
      );
      break;
    case "rover-electro":
      for (const code of [24, 25])
        attach(code, {
          target: all,
          healingByTalentLevel: scales(1309038, "attack"),
        });
      break;
    case "taoqi": {
      const skill = copy.get(k.ids(15)[0])!;
      if (skill.outcomes) attach(15, { ...skill.outcomes, target: "self" });
      for (const code of [9, 10, 11])
        attach(code, {
          target: "self",
          shieldByTalentLevel: scales(6500020 + code, "defense"),
          shieldEnhancement: { sequence: 1, percent: 40 },
          shieldDurationSeconds: 18,
        });
      break;
    }
    case "jianxin":
      // The final shield is chosen by the level reached. Only the complete
      // outer stage is unambiguous in the action palette.
      attach(28, {
        target: "self",
        shieldByTalentLevel: scales(1405033, "attack", 1.2),
        shieldDurationSeconds: 30,
      });
      break;
    case "mornye": {
      attach(17, {
        target: all,
        healingByTalentLevel: scales(1209014, "defense"),
      });
      const base = extra(
        "syntony",
        "Syntony Field",
        { target: all, healingByTalentLevel: scales(1209027, "defense") },
        "forteCircuit",
      );
      const high = extra(
        "high",
        "High Syntony Field",
        { target: all, healingByTalentLevel: scales(1209027, "defense", 1.4) },
        "forteCircuit",
      );
      const basicField = k.key("syntony"),
        advanced = k.key("high");
      k.define("syntony", "Syntony Field · soin toutes les 3 s", {
        lifecycle: fixed(25),
        triggers: [
          {
            event: "action-end",
            predicates: [k.on(29)],
            operations: [
              expire(advanced),
              activate(basicField),
              pulse(basicField, 3),
            ],
          },
          {
            event: "custom",
            predicates: [signal(basicField), has(basicField)],
            operations: [emit(base), pulse(basicField, 3)],
          },
        ],
      });
      k.define("high", "High Syntony Field · DÉF de l’équipe et soins", {
        lifecycle: fixed(25),
        target: "team",
        rules: [{ mods: [stat("defense", 20, "percent")] }],
        triggers: [
          {
            event: "action-end",
            predicates: [k.on(21), has(basicField)],
            operations: [
              expire(basicField),
              activate(advanced),
              pulse(advanced, 3),
            ],
          },
          {
            event: "custom",
            predicates: [signal(advanced), has(advanced)],
            operations: [emit(high), pulse(advanced, 3)],
          },
        ],
      });
      k.define("field-s4", "S4 · High Syntony Field", {
        rules: [
          {
            mods: [stat("healingBonus", 30)],
            if: [atLeast(4)],
            selectors: [k.actionsOf(high)],
          },
        ],
      });
      break;
    }
  }
  return [...copy.values()];
}
