import { addPermanentWeaponStat } from "./permanent-weapon-stats";
import { castContacts } from "./cast-contacts";
import {
  basePanel,
  characterPoint,
  projection,
  weaponKey,
  weaponPoint,
  type ActionRow,
} from "./lab-projection";
import type {
  CombatAction,
  RecommendedBuildPreset,
  Resonator,
  SourceMetadata,
  Weapon,
} from "@/domain/models";
import type { PersonalRotationScenario } from "./personal-rotation-presets";

const source: SourceMetadata = {
  kind: "verified-game-data",
  source: "Encore · GameDatabase V1 · Release du 17/08/2026",
};
export const experimentNotice =
  "Profil expérimental · Multiplicateurs de talent issus de la base du jeu. Rotation de départ modifiable. Certaines jauges, formes, séquences et compétences conditionnelles restent à modéliser.";
const scriptSource: SourceMetadata = {
  kind: "community-calculation",
  source: "WUWA LAB · Enchaînement de départ",
  notes: experimentNotice,
};
const unresolved = { value: null, confidence: "unknown" as const };
export const experimentalActionId = (id: string, code: number) =>
  "kit-" + id + "-" + code;
function roverElement(code: number) {
  if ([23, 24, 25, 26, 39].includes(code)) return "aero" as const;
  if ([27, 28, 35].includes(code)) return "spectro" as const;
  if ([29, 30, 31, 32, 33, 34].includes(code)) return "havoc" as const;
}
function action(id: string, row: ActionRow): CombatAction {
  const [hits, ...levels] = row.values ?? [
    [],
    ...Array.from({ length: 10 }, () => []),
  ];
  // Taoqi's panel displays the combined multiplier. The two identical
  // contacts (1601003002 / 1601003003) use individual talent rounding.
  const values =
    id === "taoqi" && row.code === 3
      ? [28, 30.3, 32.6, 35.81, 38.11, 40.75, 44.42, 48.09, 51.77, 55.67].map(
          (percent) => [{ percent, hits: 2 }],
        )
      : levels.map((level) =>
          level.map((percent, i) => ({ percent, hits: hits[i] })),
        );
  const healing = row.healing;
  return {
    id: experimentalActionId(id, row.code),
    name: row.name,
    talent: row.talent,
    ...(id === "rover-electro"
      ? { elementOverride: roverElement(row.code) }
      : {}),
    level: 10,
    damageType: row.damageType,
    ...(id === "sanhua" && [19, 20, 21].includes(row.code)
      ? { creditOnEmission: true }
      : {}),
    ...(id === "jiyan" && row.code === 20
      ? {
          resourceOperations: [
            {
              resourceId: "resolve",
              operation: "consume" as const,
              amount: 30,
              stage: "before-action" as const,
            },
          ],
        }
      : {}),
    scaling: "damage",
    scalingAttribute: row.scale,
    multipliers: values[9]!,
    multipliersByTalentLevel: Object.fromEntries(
      values.map((v, i) => [i + 1, v]),
    ),
    castDurationSeconds: unresolved,
    recoverySeconds: unresolved,
    hitTimingsSeconds: unresolved,
    ...(healing
      ? {
          outcomes: {
            target: "nearby-resonators" as const,
            healingByTalentLevel: Object.fromEntries(
              healing[1].map(([flat, percent], i) => [
                i + 1,
                { scalingAttribute: healing[0], flat, percent },
              ]),
            ),
          },
        }
      : {}),
    source,
  };
}
function salvo(row: ActionRow): CombatAction {
  const one = action("chixia", row);
  const burst = (values: CombatAction["multipliers"]) =>
    values.map((v) => ({ ...v, hits: 30 * v.hits }));
  return {
    ...one,
    name: "DAKA DAKA! · 30 balles",
    id: "kit-chixia-salvo",
    multipliers: burst(one.multipliers),
    multipliersByTalentLevel: Object.fromEntries(
      Object.entries(one.multipliersByTalentLevel!).map(([i, v]) => [
        i,
        burst(v!),
      ]),
    ),
  };
}
export const extendedWeapons: Weapon[] = Object.entries(projection.w).flatMap(
  ([sourceId, w]) => {
    const id = weaponKey(sourceId);
    if (!id.startsWith("weapon-")) return [];
    const point = weaponPoint(id, 90)!;
    return [
      {
        id,
        type: w.type,
        rarity: w.rarity,
        name: w.name,
        level90Stats: {
          baseAttack: point.baseAttack,
          displayBaseAttack: Math.round(point.baseAttack),
          ...(["critRate", "energyRegen"].includes(point.stat)
            ? { [point.stat]: point.amount }
            : {}),
        },
        source,
      },
    ];
  },
);
export const experimentalResonators: Resonator[] = Object.entries(
  projection.extra,
).map(([id, kit]) => {
  const r = projection.c[kit.id];
  return {
    id,
    name: r.name,
    element: r.element,
    weaponType: r.type,
    rarity: r.rarity,
    baseStats: [characterPoint(id, 90)!],
    skillNames: kit.skillNames,
    resonanceChain: kit.sequences,
    portrait: r.icon ? { src: r.icon, alt: r.name } : undefined,
    combat: {
      level10Only: false,
      forms: [r.name],
      defaultForm: r.name,
      modes: [],
      resources: [],
      effects: [],
      actions: [
        ...castContacts(
          id,
          kit.actions.map((row) => action(id, row)),
        ),
        ...(id === "chixia"
          ? [salvo(kit.actions.find((row) => row.code === 19)!)]
          : []),
        ...(["zhezhi", "suisui", "encore"].includes(id)
          ? [
              action(id, {
                code: 0,
                talent: "resonanceLiberation",
                scale: "attack",
                damageType: "resonanceLiberation",
                name:
                  id === "zhezhi"
                    ? "Living Canvas"
                    : id === "suisui"
                      ? "Ceaseless Landscape"
                      : "Cosmos Rave",
              }),
            ]
          : []),
      ],
      rotations: [],
      unknowns: [experimentNotice],
      source,
    },
    source,
  };
});
export const experimentalPresets: RecommendedBuildPreset[] = Object.entries(
  projection.extra,
).map(([id, kit]) => {
  const weaponId = weaponKey(kit.weapon);
  const point = characterPoint(id, 90)!;
  const basis = {
    ...point,
    attack: point.attack + weaponPoint(weaponId, 90)!.baseAttack,
  };
  return {
    id: "starter-" + id,
    resonatorId: id,
    label: "Base sans Échos",
    characterLevel: 90,
    sequence: 0,
    skillLevels: {
      basicAttack: 10,
      resonanceSkill: 10,
      forteCircuit: 10,
      resonanceLiberation: 10,
      introSkill: 10,
    },
    weapon: { weaponId, level: 90, rank: 1 },
    finalStats: addPermanentWeaponStat(
      basePanel(id, 90, weaponId, 90)!,
      basis,
      kit.weapon,
      1,
    ),
    notes: [
      "Base du personnage et de l’arme avec sa statistique secondaire. Passifs permanents documentés inclus. Sans Échos ni nœuds. Renseigne ta fiche pour comparer en jeu.",
    ],
    source: scriptSource,
  };
});
export const experimentalScenarios: PersonalRotationScenario[] = Object.entries(
  projection.extra,
).map(([resonatorId, kit]) => {
  const id = "script-" + resonatorId;
  return {
    id,
    resonatorId,
    name:
      projection.c[kit.id].name +
      (resonatorId === "rover-electro"
        ? " · Hybride"
        : resonatorId === "lucilla"
          ? " · Glacio Chafe"
          : resonatorId === "phoebe"
            ? " · Absolution"
            : " · Rotation de départ"),
    resonanceMode:
      resonatorId === "rover-electro"
        ? "hybrid"
        : resonatorId === "lucilla"
          ? "glacio-chafe"
          : resonatorId === "sigrika"
            ? "prepared"
            : resonatorId === "luuk-herssen"
              ? "judge"
              : resonatorId === "phoebe"
                ? "absolution"
                : undefined,
    rotation: {
      id,
      name: "Rotation de départ",
      steps: kit.rotation
        .flatMap((code, i) => [
          ...((resonatorId === "encore" && i === 3) ||
          (resonatorId === "suisui" && i === 1)
            ? [0]
            : []),
          code,
          ...(resonatorId === "zhezhi" && i === kit.rotation.length - 1
            ? [0]
            : []),
        ])
        .map((code) => ({
          actionId:
            resonatorId === "chixia" && code === 19
              ? "kit-chixia-salvo"
              : experimentalActionId(resonatorId, code),
        })),
    },
    assumeLegacyRequirementsSatisfied: true,
    notes: [experimentNotice],
  };
});
experimentalScenarios.push({
  id: "script-rover-electro-apex",
  resonatorId: "rover-electro",
  name: "Rover · DPS · Apex Resonance",
  resonanceMode: "apex",
  rotation: {
    id: "script-rover-electro-apex",
    name: "Apex Resonance",
    steps: [20, 13, 14, 1, 2, 3, 4, 16, 22, 35, 27, 28, 29, 30, 31, 23, 39].map(
      (code) => ({ actionId: experimentalActionId("rover-electro", code) }),
    ),
  },
  assumeLegacyRequirementsSatisfied: true,
  notes: [
    experimentNotice,
    "Suppose la jauge pleine et 60 points de Concerto pour maintenir Overshock.",
  ],
});

const lucillaBase = experimentalScenarios.find(
  (s) => s.resonatorId === "lucilla",
)!;

// S6 unlocks a separate route. Keep the unextended rotation available at
// S6 so changing only the sequence remains a meaningful comparison.
const bloom = experimentalScenarios.find((s) => s.resonatorId === "camellya")!;
const ephemeral = experimentalResonators
  .find((r) => r.id === "camellya")!
  .combat!.actions.find((a) => a.id === "kit-camellya-22")!;
const perennial = "kit-camellya-perennial";
experimentalScenarios.push({
  ...bloom,
  id: "script-camellya-perennial",
  name: "Camellya · Perennial S6",
  rotation: {
    id: "script-camellya-perennial",
    name: "Perennial S6",
    steps: [
      ...bloom.rotation.steps,
      { actionId: perennial },
      ...[11, 12, 13, 14, 31, 15, 16].map((code) => ({
        actionId: experimentalActionId("camellya", code),
      })),
    ],
  },
  castWindows: [
    {
      actionId: perennial,
      after: ephemeral.id,
      seconds: 15,
      label: "Perennial doit être lancé dans les 15 s suivant Ephemeral.",
    },
  ],
  extraActions: [
    {
      ...ephemeral,
      id: perennial,
      name: "Perennial · S6",
      cooldownSeconds: 25,
      notes: [
        "100 % des dégâts d’Ephemeral. Nécessite 100 de Concerto, en dépense 50 et restaure 50 pistils.",
      ],
    },
  ],
  notes: [
    experimentNotice,
    "Ephemeral puis Perennial, avec deux dépenses distinctes de Concerto.",
  ],
});
experimentalScenarios.push({
  ...lucillaBase,
  id: "script-lucilla-echo",
  name: "Lucilla · Écho",
  resonanceMode: "echo",
  rotation: {
    ...lucillaBase.rotation,
    id: "script-lucilla-echo",
    name: "Écho",
  },
});

experimentalScenarios.push({
  id: "script-phoebe-confession",
  resonatorId: "phoebe",
  name: "Phoebe · Confession",
  resonanceMode: "confession",
  rotation: {
    id: "script-phoebe-confession",
    name: "Confession",
    steps: [24, 31, 12, 1, 2, 3, 26, 20].map((code) => ({
      actionId: experimentalActionId("phoebe", code),
    })),
  },
  assumeLegacyRequirementsSatisfied: true,
  notes: [
    experimentNotice,
    "Applique la baisse de RÉS à la sortie. Les dégâts périodiques de Spectro Frazzle ne sont pas inclus.",
  ],
});
