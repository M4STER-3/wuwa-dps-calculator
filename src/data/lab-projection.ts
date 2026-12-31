import data from "@/generated/lab-projection.json";
import { getResonatorUiAssetId } from "@/game-data/resonator-ui-asset-ids";
import {
  getWeaponUiAssetId,
  promotedWeaponUiAssets,
} from "@/game-data/weapon-ui-asset-ids";
import type {
  CombatAction,
  Element,
  FinalStats,
  Resonator,
  SkillType,
  UserBuild,
  Weapon,
  WeaponType,
} from "@/domain/models";

type Basis = "attack" | "hp" | "defense";
export type Secondary = Basis | "critRate" | "critDamage" | "energyRegen";
type Media = {
  name: string;
  icon?: `/assets/wuwa/objects/${string}`;
  type: WeaponType;
};
type ProjectedCharacter = Media & {
  element: Element;
  rarity: 4 | 5;
  hp: number;
  attack: number;
  defense: number;
  art?: `/assets/wuwa/objects/${string}`;
};
type ProjectedWeapon = Media & {
  rarity: Weapon["rarity"];
  stat: Secondary;
  attack: number;
  secondary: number;
};
export interface ActionRow {
  code: number;
  name: string;
  talent: SkillType;
  scale: Basis;
  damageType?: CombatAction["damageType"];
  values?: number[][];
  healing?: [Basis, [number, number][]];
}
export type ExtraKit = {
  id: string;
  weapon: string;
  skillNames: Resonator["skillNames"];
  sequences: Resonator["resonanceChain"];
  actions: ActionRow[];
  rotation: number[];
};
interface Projection {
  tables: number[][];
  support: Record<string, [number, number][]>;
  supplement: Record<
    string,
    { ownerId: string; talent: SkillType; levels: number[][] }
  >;
  echoCooldowns: Record<string, number>;
  c: Record<string, ProjectedCharacter>;
  w: Record<string, ProjectedWeapon>;
  extra: Record<string, ExtraKit>;
}
// Compiled by scripts/generate-lab-catalog.mjs. No descriptions are evaluated.
export const projection = data as unknown as Projection;
const idsByWuwa = new Map<string, string>(
  Object.entries(promotedWeaponUiAssets).map(([id, v]) => [v.assetId, id]),
);
export const weaponKey = (sourceId: string) =>
  idsByWuwa.get(sourceId) ?? "weapon-" + sourceId;
export function weaponSourceId(key: string) {
  const source = getWeaponUiAssetId(key) ?? /^weapon-(\d+)$/.exec(key)?.[1];
  return source && Object.hasOwn(projection.w, source) ? source : undefined;
}
export function characterSourceId(key: string) {
  const source = getResonatorUiAssetId(key) ?? projection.extra[key]?.id;
  return source && Object.hasOwn(projection.c, source) ? source : undefined;
}
export function isExperimental(key: string) {
  return Object.hasOwn(projection.extra, key);
}
export function characterRecord(key: string) {
  const source = characterSourceId(key);
  return source ? projection.c[source] : undefined;
}
function read(table: number, level: number) {
  if (!Number.isInteger(level) || level < 1 || level > 90)
    throw Error("Niveau non documenté");
  return projection.tables[table]![level - 1]!;
}
export function characterPoint(id: string, level: number) {
  const c = characterRecord(id);
  if (!c || !Number.isInteger(level) || level < 1 || level > 90) return;
  return {
    level,
    attack: read(c.attack, level),
    hp: read(c.hp, level),
    defense: read(c.defense, level),
    critRate: 5,
    critDamage: 150,
    energyRegen: 100,
  };
}
export function weaponPoint(id: string, level: number) {
  const source = weaponSourceId(id);
  if (!source || !Number.isInteger(level) || level < 1 || level > 90) return;
  const w = projection.w[source]!;
  return {
    baseAttack: read(w.attack, level),
    stat: w.stat,
    amount: read(w.secondary, level),
  };
}
export function equipmentBasis(
  build: UserBuild,
  resonator: Resonator | undefined,
  weapon: Weapon | undefined,
) {
  if (!resonator || !weapon) return;
  const base =
    resonator.baseStats?.find((x) => x.level === build.characterLevel) ??
    characterPoint(resonator.id, build.characterLevel);
  const equipped =
    build.weapon.level === 90 && weapon.level90Stats
      ? weapon.level90Stats
      : weaponPoint(weapon.id, build.weapon.level);
  if (!base || !equipped) return;
  return {
    attack: base.attack + equipped.baseAttack,
    hp: base.hp,
    defense: base.defense,
  };
}
export function basePanel(
  id: string,
  level: number,
  weaponId: string,
  weaponLevel: number,
): FinalStats | undefined {
  const c = characterPoint(id, level),
    w = weaponPoint(weaponId, weaponLevel);
  if (!c || !w) return;
  const result: FinalStats = {
    hp: c.hp,
    defense: c.defense,
    attack: c.attack + w.baseAttack,
    critRate: c.critRate,
    critDamage: c.critDamage,
    energyRegen: c.energyRegen,
    healingBonus: 0,
    tuneBreakBoost: 0,
    elementalDamageBonus: {
      aero: 0,
      glacio: 0,
      electro: 0,
      fusion: 0,
      havoc: 0,
      spectro: 0,
    },
    damageTypeBonus: {
      basicAttack: 0,
      heavyAttack: 0,
      resonanceSkill: 0,
      resonanceLiberation: 0,
      introSkill: 0,
      echoSkill: 0,
    },
  };
  if (w.stat === "hp" || w.stat === "attack" || w.stat === "defense")
    result[w.stat] *= 1 + w.amount / 100;
  else result[w.stat] += w.amount;
  return result;
}
