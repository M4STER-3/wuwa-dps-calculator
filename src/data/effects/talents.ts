import { characterSourceId, projection } from "../lab-projection";
import type { CombatAction } from "@/domain/models";

// Only these named talents are level-independent. No global Lv10 fallback.
const fixed = new Set([
  "form-switch",
  "aemeath-fusion-burst",
  "precise-shorekeeper-end-loop",
  "verina-grace-of-life-shield",
  "calcharo-s6-phantom",
  "precise-qiuyuan-s3-straw-cape-in-drizzly-rain",
  "precise-qiuyuan-s6-inksplash-exit",
]);
export function bindTalents(
  resonatorId: string,
  actions: readonly CombatAction[],
) {
  const owner = characterSourceId(resonatorId);
  return actions.map((a) => {
    if (fixed.has(a.id))
      return {
        ...a,
        multipliersByTalentLevel: Object.fromEntries(
          Array.from({ length: 10 }, (_, i) => [i + 1, a.multipliers]),
        ),
      };
    const row = projection.supplement[a.id];
    if (!row) return a;
    const [hits, ...levels] = row.levels;
    if (
      row.ownerId !== owner ||
      row.talent !== a.talent ||
      levels.length !== 10 ||
      hits.length !== a.multipliers.length ||
      a.multipliers.some(
        (m, i) => m.hits !== hits[i] || m.percent !== levels[9][i],
      )
    )
      throw new Error("Talent mismatch " + a.id);
    return {
      ...a,
      multipliersByTalentLevel: Object.fromEntries(
        levels.map((values, l) => [
          l + 1,
          values.map((percent, index) => ({ percent, hits: hits[index] })),
        ]),
      ),
    };
  });
}
