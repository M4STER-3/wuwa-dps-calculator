import {
  basePanel,
  equipmentBasis,
  weaponSourceId,
} from "@/data/lab-projection";
import { addPermanentWeaponStat } from "@/data/permanent-weapon-stats";
import { resonators, weapons } from "@/data/lab-catalog";
import {
  applyEchoLoadoutStatsV1,
  replaceEchoLoadoutStatsV1,
} from "@/game-data/echo-loadout-stats";
import { assertValidBuild } from "./character-box";
import { elements, damageBonusTypes, type UserBuild } from "./models";
export const scalarStats = [
  "hp",
  "attack",
  "defense",
  "critRate",
  "critDamage",
  "energyRegen",
  "healingBonus",
  "tuneBreakBoost",
] as const;
export type EquipmentPolicy = "delta" | "calculated" | "manual";
function panelOf(build: UserBuild) {
  const r = resonators.find((v) => v.id === build.resonatorId);
  const w = weapons.find((v) => v.id === build.weapon.weaponId);
  const basis = equipmentBasis(build, r, w);
  const panel = basePanel(
    build.resonatorId,
    build.characterLevel,
    build.weapon.weaponId,
    build.weapon.level,
  );
  if (!panel || !basis || !w || r?.weaponType !== w.type)
    throw Error("La base de cette arme ou du personnage est indisponible.");
  // Ages of Harvest is already in the historical Jinhsi panel. Other
  // attribute weapons have always been applied in the battle calculation.
  if (weaponSourceId(w.id) === "21010026") {
    panel.elementalDamageBonus = {
      ...panel.elementalDamageBonus,
      [r.element]: [12, 15, 18, 21, 24][build.weapon.rank - 1]!,
    };
  }
  return {
    basis,
    panel: addPermanentWeaponStat(
      panel,
      basis,
      weaponSourceId(w.id),
      build.weapon.rank,
    ),
  };
}
function nonNegative(value: number) {
  if (!Number.isFinite(value) || value < -1e-7)
    throw Error(
      "Les valeurs saisies ne permettent pas de retirer l’ancien équipement. Choisis une autre méthode de calcul.",
    );
  return Math.max(0, Number(value.toFixed(9)));
}
/** Preserves unexplained sheet contributions as fixed amounts and recomputes
 * all known level-based percentages on the new base. No permanent stats are
 * automatically added to a user-provided panel in the runtime. */
export function gearPreview(
  saved: UserBuild,
  draft: UserBuild,
  mode: EquipmentPolicy,
): UserBuild {
  if (saved.id !== draft.id || saved.resonatorId !== draft.resonatorId)
    throw Error("Personnage différent");
  assertValidBuild(draft);
  if (mode === "manual") return { ...draft, finalStats: saved.finalStats };
  const next = panelOf(draft);
  let stats = next.panel;
  if (mode === "delta") {
    if (
      draft.characterLevel === saved.characterLevel &&
      JSON.stringify(saved.weapon) === JSON.stringify(draft.weapon) &&
      JSON.stringify(saved.echoLoadout) === JSON.stringify(draft.echoLoadout)
    )
      return { ...draft, finalStats: saved.finalStats };
    const prev = panelOf(saved);
    const bare = replaceEchoLoadoutStatsV1(
      saved.finalStats,
      prev.basis,
      saved.echoLoadout,
      undefined,
    ).finalStats;
    stats = { ...bare, elementalDamageBonus: { ...bare.elementalDamageBonus } };
    for (const element of elements) {
      const delta =
        next.panel.elementalDamageBonus[element] -
        prev.panel.elementalDamageBonus[element];
      stats.elementalDamageBonus[element] = nonNegative(
        bare.elementalDamageBonus[element] + delta,
      );
    }
    for (const key of scalarStats)
      stats[key] = nonNegative(next.panel[key] + bare[key] - prev.panel[key]);
  }
  const result = draft.echoLoadout
    ? applyEchoLoadoutStatsV1(stats, next.basis, draft.echoLoadout).finalStats
    : stats;
  for (const key of scalarStats) result[key] = nonNegative(result[key]);
  for (const key of elements)
    result.elementalDamageBonus[key] = nonNegative(
      result.elementalDamageBonus[key],
    );
  for (const key of damageBonusTypes)
    result.damageTypeBonus[key] = nonNegative(result.damageTypeBonus[key]);
  const preview = { ...draft, finalStats: result };
  assertValidBuild(preview);
  return preview;
}
