import { resolveEchoLoadoutV1 } from "@/game-data/echo-loadout";
import db from "../../public/data/wuwa/echo-catalog-v1.json";
import { mainEchoes } from "@/data/lab-catalog";
import { echoLoadoutCatalog } from "./personal-sonata-loadout";
import { equippedEchoId } from "./equipped-echo";
import type {
  UserEchoLoadoutV1,
  UserEquippedEchoV1,
} from "./user-echo-loadout";
import type { Element } from "./models";
export const elementalSet: Record<Element, number> = {
  aero: 4,
  glacio: 1,
  electro: 3,
  fusion: 2,
  spectro: 5,
  havoc: 6,
};
const ranked = new Set(mainEchoes.filter((e) => !!e.action).map((x) => x.id));
export const starterSets = db.sonataSets.filter((s) =>
  [1, 3, 4].every(
    (cost) =>
      db.echoes.filter((e) => e.cost === cost && e.sonataSetIds.includes(s.id))
        .length >= (cost === 4 ? 1 : 2),
  ),
);
export function starterEchoes(
  set: string,
  element: Element,
  scale: "hp" | "attack" | "defense",
  main: "crit-rate" | "crit-damage" | "healing-bonus",
  energy = false,
): UserEchoLoadoutV1 {
  const selected: UserEquippedEchoV1[] = [];
  const rank = (id: string) =>
    Number(ranked.has(equippedEchoId({ mainEchoId: id }) ?? ""));
  for (const cost of [4, 3, 3, 1, 1]) {
    const echo = db.echoes
      .filter(
        (e) =>
          e.cost === cost &&
          e.sonataSetIds.includes(set) &&
          !selected.some((item) => item.echoId === e.id),
      )
      .sort((a, b) => rank(b.id) - rank(a.id))[0];
    if (!echo) throw Error("Ensemble incomplet");
    const stat =
      cost === 4
        ? main
        : cost === 3
          ? energy
            ? "energy-regen"
            : element + "-damage"
          : scale + "-percent";
    selected.push({
      echoId: echo.id,
      sonataSetId: set,
      level: 25,
      rarity: 5,
      primaryMainStatId: "echo-main-" + cost + "-" + stat,
      substats: [],
    });
  }
  const result = { echoes: selected, mainEchoId: selected[0].echoId };
  resolveEchoLoadoutV1(echoLoadoutCatalog, result);
  return result;
}
