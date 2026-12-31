import { presets, resonators } from "./lab-catalog";
import { equipmentBasis } from "./lab-projection";
import { createBuildFromPreset } from "@/domain/character-box";
import { starterEchoes, elementalSet } from "@/domain/echo-starter";
import { equippedEchoId } from "@/domain/equipped-echo";
import { applyEchoLoadoutStatsV1 } from "@/game-data/echo-loadout-stats";
import type { RecommendedBuildPreset } from "@/domain/models";
import type { UserEchoLoadoutV1 } from "@/domain/user-echo-loadout";
import db from "../../public/data/wuwa/echo-catalog-v1.json";
import { weapons } from "./lab-catalog";

type Plan = {
  set: number;
  main?: number;
  regen?: 1 | 2;
  scale?: "hp" | "defense";
  heal?: true;
  mixed?: true;
};
/** Examples only. No optimal-build claim. Every main stat and substat is
 * validated through the same loadout resolver as the editor. */
const combinations: Readonly<Record<string, Plan>> = {
  verina: { set: 7, main: 60, regen: 2, heal: true },
  sanhua: { set: 8, main: 52 },
  baizhi: { set: 7, main: 60, regen: 2, scale: "hp", heal: true },
  lingyang: { set: 1 },
  zhezhi: { set: 13, main: 105, regen: 1 },
  youhu: { set: 7, main: 60, regen: 2, heal: true },
  lucilla: { set: 30, main: 199, regen: 1 },
  suisui: { set: 33, main: 218, regen: 2, scale: "hp", heal: true },
  chixia: { set: 2, main: 91 },
  encore: { set: 2, main: 91 },
  mortefi: { set: 8, main: 52, regen: 1 },
  lupa: { set: 18, main: 114, regen: 1 },
  yinlin: { set: 13, main: 89, regen: 1 },
  yuanwu: { set: 13, main: 89, scale: "defense", regen: 1 },
  "xiangli-yao": { set: 3, main: 88 },
  buling: { set: 7, main: 60, regen: 2, heal: true },
  rebecca: { set: 3, main: 201, mixed: true },
  "rover-electro": { set: 3, main: 89, regen: 1 },
  yangyang: { set: 8, main: 52, regen: 1 },
  aalto: { set: 8, main: 52 },
  jiyan: { set: 4, main: 86 },
  jianxin: { set: 8, main: 52, regen: 1 },
  "rover-aero": { set: 16, main: 113, regen: 1 },
  sigrika: { set: 29, main: 192 },
  "rover-spectro": { set: 11, main: 92 },
  lumi: { set: 8, main: 52, regen: 1 },
  phoebe: { set: 11, main: 92 },
  zani: { set: 11, main: 92 },
  "luuk-herssen": { set: 26, main: 189 },
  lucy: { set: 5, main: 201, mixed: true, regen: 1 },
  taoqi: { set: 8, main: 52, regen: 1, scale: "defense" },
  danjin: { set: 6, main: 90 },
  camellya: { set: 6, main: 90 },
  "rover-havoc": { set: 6, main: 53 },
  roccia: { set: 12, main: 82 },
  "yangyang-xuanling": { set: 33, main: 218 },
};
export const hasExampleGear = (id: string) => Object.hasOwn(combinations, id);
function complete(p: RecommendedBuildPreset): RecommendedBuildPreset {
  const plan = combinations[p.resonatorId];
  if (!plan || p.echoLoadout) return p;
  const build = createBuildFromPreset(p, {
    id: p.id,
    now: "2026-12-31T00:00:00Z",
  });
  const r = resonators.find((v) => v.id === p.resonatorId)!;
  const basis = equipmentBasis(
    build,
    r,
    weapons.find((w) => w.id === p.weapon.weaponId),
  );
  if (!basis) throw Error("Base absente pour " + r.name);
  const stat = plan.scale ?? "attack";
  const set = "sonata-set:" + (plan.set ?? elementalSet[r.element]);
  const main = plan.heal
    ? "healing-bonus"
    : p.finalStats.critRate >= 21
      ? "crit-damage"
      : "crit-rate";
  const starter = starterEchoes(set, r.element, stat, main);
  const mainEchoId = plan.main
    ? "echo:" + String(6000000 + plan.main)
    : starter.mainEchoId;
  const extra = plan.mixed
    ? starterEchoes("sonata-set:9", r.element, stat, main)
    : undefined;
  const loadout: UserEchoLoadoutV1 = {
    mainEchoId,
    echoes: starter.echoes.map((item, i) => {
      const echo = extra && i >= 3 ? extra.echoes[i] : item;
      const values: [string, number][] = [
        ["crit-rate", 7.5],
        ["crit-damage", 15],
        [stat + "-percent", stat === "defense" ? 10 : 7.9],
        ...(i < 3 || plan.regen
          ? [["energy-regen", 8.4] as [string, number]]
          : []),
        [stat + "-flat", stat === "hp" ? 390 : 40],
      ];
      return {
        ...echo,
        ...(i === 0
          ? {
              echoId: mainEchoId!,
              sonataSetId: plan.mixed ? "sonata-set:32" : set,
            }
          : {}),
        ...(i > 0 && i <= (plan.regen ?? 0)
          ? { primaryMainStatId: "echo-main-3-energy-regen" }
          : {}),
        substats: values.map(([k, value]) => ({
          statId: "echo-sub-" + k,
          value,
        })),
      };
    }),
  };
  const stats = applyEchoLoadoutStatsV1(p.finalStats, basis, loadout);
  const applied = plan.mixed
    ? "Mixte · 1 + 2 + 2"
    : db.sonataSets.find((s) => s.id === set)?.name;
  return {
    ...p,
    label: "4-3-3-1-1 · " + applied,
    finalStats: stats.finalStats,
    echoLoadout: loadout,
    mainEchoId: equippedEchoId({ echoLoadout: loadout }),
    sonataId: undefined,
    notes: [
      "Modèle d’essai, cinq Échos +25. Les statistiques secondaires sont des exemples de jets valides. Ajuste la fiche selon tes pièces et les nœuds de talent débloqués.",
    ],
  };
}
/** The reviewed presets and existing Character Box entries are immutable.
 * Only catalogue templates that have no detailed loadout receive an example. */
export const equippedPresets = presets.map(complete);
