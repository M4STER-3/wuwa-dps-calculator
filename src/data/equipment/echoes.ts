import db from "../../../public/data/wuwa/echo-catalog-v1.json";
import type {
  CombatAction,
  CombatEffect,
  Element,
  MainEcho,
} from "@/domain/models";
import { equippedEchoId } from "@/domain/equipped-echo";
import { projection } from "../lab-projection";
import { echoPatterns } from "./echo-hits";
import { equipment, category, signal, source } from "./rules";
import {
  activate,
  atk,
  bonus,
  cr,
  elem,
  emit,
  fixed,
  has,
  not,
  perStack,
  stat,
  type,
  when,
} from "../effects/kit";
const unknown = { value: null, confidence: "unknown" as const };
const slot = (id: string) => equippedEchoId({ mainEchoId: id })!;
const echoes = new Map(db.echoes.map((e) => [slot(e.id), e]));
type Attack =
  | "basicAttack"
  | "heavyAttack"
  | "resonanceSkill"
  | "resonanceLiberation"
  | "echoSkill";
const conditional: Record<number, Attack> = {
  39: "heavyAttack",
  42: "resonanceSkill",
  43: "heavyAttack",
  44: "resonanceSkill",
  45: "resonanceLiberation",
  390080003: "resonanceLiberation",
  390080007: "basicAttack",
};
const constant: Record<number, Attack | true> = {
  76: true,
  80: true,
  86: "heavyAttack",
  87: "heavyAttack",
  89: "resonanceSkill",
  90: "basicAttack",
  92: true,
  104: "heavyAttack",
  105: true,
  112: "resonanceLiberation",
  114: "resonanceLiberation",
  179: "basicAttack",
  180: "basicAttack",
  192: "echoSkill",
  217: "heavyAttack",
  218: "heavyAttack",
};
const singleTick = [39, 54, 180];
function buildEcho(id: string, base?: MainEcho): MainEcho {
  const row = echoes.get(id)!;
  const raw = Number(row.id.slice(5)),
    k = raw > 6e6 && raw < 6001000 ? raw - 6e6 : raw;
  const pattern = echoPatterns.get(row.id);
  const cooldownSeconds = projection.echoCooldowns[row.id];
  if (!pattern || !cooldownSeconds) throw Error("Fiche d’Écho absente " + id);
  const [element, groups, scalingAttribute = "attack", flatDamagePerHit] =
    pattern;
  const multipliers = groups.map((g) =>
    typeof g === "number"
      ? { percent: g, hits: 1 }
      : { percent: g[0], hits: g[1] },
  );
  const name = row.name;
  const action: CombatAction = {
    ...(base?.action ?? {
      id: "cast-" + row.id,
      name,
      talent: "echoSkill",
      level: 10,
      damageType: "echoSkill",
      source,
      castDurationSeconds: unknown,
      recoverySeconds: unknown,
      hitTimingsSeconds: unknown,
    }),
    scalingAttribute,
    elementOverride: element,
    flatDamagePerHit,
    multipliers,
    cooldownSeconds,
    notes: [
      ...(base?.action?.notes ?? []),
      ...(k === 84
        ? [
            "La cible reste dans Grief Rift pendant 5 s. Jusqu’à 11 impacts sont possibles tant que le cycle continue.",
          ]
        : k === 85
          ? [
              "Trois vagues de trois serviteurs sont retenues, sans prolongation par un contre.",
            ]
          : []),
      ...(singleTick.includes(k)
        ? [
            "Nombre total de coups non documenté. Un seul impact du groupe répété est compté.",
          ]
        : []),
      ...(!multipliers.length
        ? [
            "Aucun dégât direct garanti. Les effets conditionnels ou utilitaires peuvent être partiels.",
          ]
        : []),
    ],
  };
  const effects: CombatEffect[] = [...(base?.effects ?? [])];
  const followUps: CombatAction[] = [];
  const { buff, define, key, always } = equipment(id, name, "echo");
  const self = when(action.id);
  const target = "incoming-resonator" as const;
  function extra(
    tag: string,
    label: string,
    elementOverride: Element,
    percent: number,
  ) {
    const value = key(tag);
    followUps.push({
      id: value,
      name: name + " · " + label,
      talent: "echoSkill",
      level: 10,
      damageType: "echoSkill",
      elementOverride,
      scalingAttribute: "attack",
      source,
      multipliers: [{ percent, hits: 1 }],
      castDurationSeconds: unknown,
      recoverySeconds: unknown,
      hitTimingsSeconds: unknown,
    });
    return value;
  }
  const cond = conditional[k];
  if (cond && element !== "physical") {
    const stacks = k === 44,
      amt = stacks ? perStack(4) : 12;
    effects.push(
      define("bonus", "Bonus après transformation", {
        lifecycle: fixed(
          15,
          stacks ? { stacks: { kind: "shared", max: 3, initial: 0 } } : {},
        ),
        rules: [
          { mods: [bonus(amt)], select: [elem(element)] },
          { mods: [bonus(amt)], select: [type(cond)] },
        ],
        triggers: [
          {
            event: stacks ? "damage-dealt" : "action-end",
            predicates: [self],
            operations: [
              activate(key("bonus")),
              ...(stacks
                ? [
                    {
                      kind: "gain-stacks" as const,
                      effectId: key("bonus"),
                      amount: { kind: "constant" as const, value: 1 },
                    },
                  ]
                : []),
            ],
          },
        ],
      }),
    );
  }
  const main = constant[k];
  if (main && element !== "physical") {
    effects.push(
      always("element", "Bonus élémentaire +12 %", [bonus(12)], elem(element)),
    );
    if (main !== true)
      effects.push(
        always(
          "bonus",
          "Bonus de dégâts",
          [bonus(main === "echoSkill" ? 20 : 12)],
          type(main),
        ),
      );
  }
  if (k === 48)
    effects.push(
      buff("mech", "ATQ +12 %", "action-end", 15, [atk(12)], { when: [self] }),
    );
  if (k === 85 || k === 105)
    effects.push(
      always(
        "coordinated",
        "Attaque coordonnée",
        [bonus(k === 85 ? 40 : 30)],
        category("coordinated"),
      ),
    );
  if (k === 53)
    effects.push(
      buff("dream", "Frappe de Rôdeur Havoc", "action-start", 5, [bonus(50)], {
        when: [when("kit-rover-havoc-14")],
        select: [{ kind: "action-id", anyOf: [action.id] }],
      }),
    );
  if (k === 74 || k === 92)
    effects.push(
      define("frazzle", "Dégâts sur Spectro Frazzle", {
        rules: [
          {
            mods: [bonus(100)],
            select: [{ kind: "action-id", anyOf: [action.id] }],
            test: [{ kind: "target-has-status", id: "spectro-frazzle" }],
          },
        ],
      }),
    );
  if (k === 390080005)
    effects.push(
      buff("bell", "Dégâts de l’équipe +10 %", "action-end", 15, [bonus(10)], {
        target: "team",
        when: [self],
      }),
    );
  if (k === 216)
    effects.push(always("heal", "Soins +10 %", [stat("healingBonus", 10)]));
  if ([52, 189, 195, 198, 200].includes(k)) {
    const select =
      k === 195 ? [elem("glacio")] : k === 200 ? [elem("fusion")] : [];
    effects.push(
      buff("ready", "Relais disponible", "action-end", 15, [], {
        when: [self],
      }),
      buff(
        "relay",
        "Bonus du personnage suivant",
        "outro",
        15,
        k === 198 ? [atk(12)] : [bonus(k === 189 ? 10 : 12)],
        { when: [has(key("ready"))], select, target },
      ),
    );
  }
  if (k === 121 || k === 113) {
    const isIntro = k === 121;
    const follow = extra(
      "call",
      isIntro ? "Intro" : "Outro",
      isIntro ? "electro" : "aero",
      405,
    );
    effects.push(
      define("trigger", "Invocation au relais", {
        rules: [],
        triggers: [
          {
            event: isIntro ? "intro" : "outro",
            operations: [emit(follow, 0, "summon")],
          },
        ],
      }),
    );
  }
  if (k === 218 || k === 119 || k === 390077023) {
    const blade = k === 218;
    const follow = extra(
      "hit",
      blade ? "Lame" : "Mélodie",
      "havoc",
      blade ? 41.04 : 14.4,
    );
    effects.push(
      define("hits", "Frappes additionnelles", {
        lifecycle: fixed(blade ? 15 : 10),
        rules: [],
        triggers: [
          {
            event: "action-end",
            predicates: [self],
            operations: [activate(key("hits"))],
          },
          {
            event: blade ? "status-applied" : "damage-dealt",
            listenToTeam: !blade,
            predicates: [
              has(key("hits")),
              blade ? signal("havoc-bane") : not(when(follow)),
            ],
            maxTriggers: blade ? 4 : 10,
            triggerCountScope: "instance",
            ...(blade
              ? { cooldown: { seconds: 1, scope: "owner" as const } }
              : {}),
            operations: [emit(follow, 0, "summon")],
          },
        ],
      }),
    );
  }
  if (k === 167) {
    extra("placeholder", "Core of Collapse", "havoc", 24.57);
    followUps[0] = { ...followUps[0], id: "threnodian-core" };
    for (const fx of effects) {
      const d = fx.structuredEffect;
      if (d?.id === "threnodian-core-of-collapse")
        effects[effects.indexOf(fx)] = {
          ...fx,
          structuredEffect: {
            ...d,
            triggers: d.triggers?.map((t) =>
              t.event === "damage-dealt"
                ? {
                    ...t,
                    listenToTeam: true,
                    predicates: [
                      ...(t.predicates ?? []),
                      { kind: "on-field" as const, value: true },
                    ],
                  }
                : t,
            ),
          },
        };
    }
  }
  if (k === 184 || k === 390077021)
    action.outcomes = {
      target: k === 184 ? "nearby-resonators" : "self",
      shieldByTalentLevel: {
        10: { scalingAttribute: "hp", percent: 10, flat: 0 },
      },
      shieldDurationSeconds: k === 184 ? 4 : 7,
    };
  if ([61, 68, 94, 175, 205, 390070074].includes(k)) {
    // Single pulse on the owner only. Different recipients can have different HP.
    const formula: Record<number, [number, number]> = {
      61: [2.7, 0],
      68: [2.7, 0],
      94: [2.52, 0],
      175: [3.6, 160],
      205: [0.55, 24],
      390070074: [1.8, 80],
    };
    const [percent, flat] = formula[k];
    action.outcomes = {
      target: "self",
      healingByTalentLevel: { 10: { scalingAttribute: "hp", percent, flat } },
    };
  }
  return {
    ...base,
    id,
    name,
    sonataIds: row.sonataSetIds,
    source: base?.source ?? source,
    action,
    effects,
    followUps,
  };
}
export function completeEchoes(legacy: readonly MainEcho[]): MainEcho[] {
  return [
    ...Array.from(echoes.keys(), (id) =>
      buildEcho(
        id,
        legacy.find((e) => e.id === id),
      ),
    ),
    ...legacy.filter((e) => !echoes.has(e.id)),
  ];
}
export function echoForWearer(entry: MainEcho | undefined, wearer: string) {
  if (!entry) return;
  if (entry.id === "sigillum" && wearer !== "aemeath")
    return { ...entry, effects: [] };
  if (entry.id === "echo:6000106" && wearer === "rover-aero")
    return {
      ...entry,
      effects: [
        ...(entry.effects ?? []),
        equipment(entry.id, entry.name, "echo").always(
          "rover",
          "Rôdeur Aéro",
          [bonus(10)],
          elem("aero"),
        ),
      ],
    };
  if (
    entry.id === "echo:6000201" &&
    entry.action &&
    (wearer === "lucy" || wearer === "rebecca")
  ) {
    const lucy = wearer === "lucy";
    const action: CombatAction = {
      ...entry.action,
      elementOverride: lucy ? "spectro" : "electro",
      multipliers: [{ percent: lucy ? 273.6 : 17.1, hits: lucy ? 1 : 16 }],
    };
    return {
      ...entry,
      action,
      effects: [
        equipment(entry.id, entry.name, "echo").always(
          "crit",
          "Taux CRIT +15 %",
          [cr(15)],
        ),
      ],
    };
  }
  return entry;
}
