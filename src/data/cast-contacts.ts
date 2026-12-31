import type { CombatAction, TalentLevel } from "@/domain/models";
import zani from "./zani-contacts.json";

type Parts = readonly [code: number, repeat: number][];
type Cast = { name: string; parts: Parts };

// Each palette entry below models a complete button press or hold. Combine
// only contacts with identical talent, attribute and damage category. The
// matching frame record supplies the chronological order of interleaved hits.
const casts: Readonly<Record<string, Cast>> = {
  "kit-aalto-11": { name: "Shift Trick · 6 Mist Bullets", parts: [[11, 6]] },
  "kit-rebecca-28": {
    name: "Mk. 31 HMG · double amélioration · 21 tirs",
    parts: [
      [28, 5],
      [29, 7],
      [30, 9],
    ],
  },
  "kit-jianxin-28": {
    name: "Primordial Chi Spiral · canalisation complète · 22 coups",
    parts: [
      [25, 19],
      [26, 1],
      [27, 1],
      [28, 1],
    ],
  },
  "kit-jianxin-16": {
    name: "Purification Force Field · 15 coups et explosion",
    parts: [
      [16, 15],
      [17, 1],
    ],
  },
};

function contactRows(
  action: CombatAction,
  at: (level: TalentLevel) => CombatAction["multipliers"],
  name = action.name,
): CombatAction {
  const rows = Array.from({ length: 10 }, (_, i) => at((i + 1) as TalentLevel));
  return {
    ...action,
    name,
    multipliers: rows[9]!,
    multipliersByTalentLevel: Object.fromEntries(
      rows.map((v, i) => [i + 1, v]),
    ),
  };
}

export function castContacts(id: string, actions: readonly CombatAction[]) {
  return actions.map((a) => {
    const code = a.id.slice(("kit-" + id + "-").length);
    if (id === "zani" && Object.hasOwn(zani, code)) {
      // I.R.I.S. damage IDs, with RateLv from the same 3.8 game data as
      // energy-model.hitEnergySource. Per-hit rounding differs slightly
      // from dividing the total advertised on the talent screen.
      const { ids, rates } = zani[code as keyof typeof zani];
      if (ids.length !== rates.length) throw Error(a.id + " · nombre de coups");
      return contactRows(a, (level) => {
        const values = rates.map((row) => ({
          percent: row[level - 1]! / 100,
          hits: 1,
        }));
        const sum = (items: CombatAction["multipliers"]) =>
          items.reduce((s, p) => s + p.percent * p.hits, 0);
        const total = sum(a.multipliersByTalentLevel![level]!);
        if (
          !Number.isFinite(sum(values)) ||
          Math.abs(sum(values) - total) > 0.13
        )
          throw Error(
            a.id + " · écart entre les données du talent et les impacts",
          );
        return values;
      });
    }
    if (!Object.hasOwn(casts, a.id)) return a;
    const cast = casts[a.id]!;
    return contactRows(
      a,
      (level) =>
        cast.parts.flatMap(([n, repeat]) => {
          const part = actions.find((x) => x.id === "kit-" + id + "-" + n);
          if (
            !part ||
            a.talent !== part.talent ||
            a.damageType !== part.damageType ||
            a.scalingAttribute !== part.scalingAttribute
          )
            throw Error(a.id + " · effet non compatible");
          return part.multipliersByTalentLevel![level]!.map((m) => ({
            ...m,
            hits: m.hits * repeat,
          }));
        }),
      cast.name,
    );
  });
}
