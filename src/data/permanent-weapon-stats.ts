/**
 * Unconditional increases to the character sheet only. Conditional passives
 * and elemental/All-Attribute bonuses are kept in combat effects. Never call
 * this from a combat calculation which already received a final stat panel.
 * Source: Encore Release 2026-08-17, weapon passive and refinement values.
 */
import type { FinalStats } from "@/domain/models";
type Key = "attack" | "hp" | "defense" | "critRate" | "energyRegen";
type Bonus = {
  stat: Key;
  ranks: readonly [number, number, number, number, number];
};
const table = new Map<string, Bonus>();
function register(stat: Key, ranks: Bonus["ranks"], ids: readonly number[]) {
  for (const id of ids) table.set(String(id), { stat, ranks });
}
register(
  "attack",
  [4, 5, 6, 7, 8],
  [21010011, 21020011, 21030011, 21040011, 21050011],
);
register(
  "attack",
  [5, 6.25, 7.5, 8.75, 10],
  [21010012, 21020012, 21030012, 21040012, 21050012],
);
const grant12 = [12, 15, 18, 21, 24] as const;
register(
  "attack",
  grant12,
  [
    21010036, 21010045, 21010046, 21010056, 21020016, 21020026, 21020045,
    21020066, 21020086, 21030016, 21030026, 21030036, 21030045, 21030046,
    21030056, 21030066, 21040026, 21040036, 21040045, 21040046, 21040056,
    21040066, 21050026, 21050045, 21050046, 21050056, 21050066, 21050076,
    21050086,
  ],
);
register("hp", grant12, [21020056, 21050036, 21050096]);
register("defense", [16, 20, 24, 28, 32], [21010066]);
register(
  "energyRegen",
  [12.8, 16, 19.2, 22.4, 25.6],
  [21010015, 21020015, 21030015, 21040015, 21050015],
);
register("critRate", [8, 10, 12, 14, 16], [21020036]);
export function permanentWeaponStat(id: string | undefined, rank: number) {
  const item = id ? table.get(id) : undefined;
  if (item && Number.isInteger(rank) && rank >= 1 && rank <= 5)
    return { stat: item.stat, amount: item.ranks[rank - 1]! };
}
export function addPermanentWeaponStat(
  panel: FinalStats,
  basis: Pick<FinalStats, "hp" | "defense" | "attack">,
  id: string | undefined,
  rank: number,
): FinalStats {
  const bonus = permanentWeaponStat(id, rank);
  if (!bonus) return panel;
  const { stat, amount } = bonus;
  const change =
    stat === "attack" || stat === "defense" || stat === "hp"
      ? (basis[stat] * amount) / 100
      : amount;
  return { ...panel, [stat]: panel[stat] + change };
}
