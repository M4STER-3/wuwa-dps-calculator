import type { Element, WeaponType } from "@/domain/models";
import { characterSourceId } from "@/data/lab-projection";
import { samples } from "@/features/lab/samples";

export const sections = {
  characters: "Personnages",
  weapons: "Armes",
  echoes: "Échos",
  sets: "Ensembles",
};
export type Section = keyof typeof sections;
export const weaponName: Record<WeaponType, string> = {
  sword: "Épée",
  broadblade: "Lame large",
  gauntlets: "Gantelets",
  pistols: "Pistolets",
  rectifier: "Amplificateur",
};
export const skillLabels: Record<string, string> = {
  "Normal Attack": "Attaque normale",
  "Resonance Skill": "Compétence de Résonance",
  "Resonance Liberation": "Libération résonatrice",
  "Inherent Skill": "Talent inhérent",
  "Intro Skill": "Intro",
  "Forte Circuit": "Circuit Forte",
  "Outro Skill": "Outro",
  "Tune Break": "Tune Break",
};
export interface Entry {
  id: string;
  icon: string;
  name: string;
}
export interface Character extends Entry {
  type: WeaponType;
  element: Element;
  rarity: number;
  skills: {
    name: string;
    type: string;
    description: string;
    icon?: string;
    values: string[][];
  }[];
  sequences: { name: string; sequence: number; description: string }[];
}
export interface WeaponInfo extends Entry {
  type: WeaponType;
  rarity: number;
  passive: string;
  description: string;
  stat: string;
}
export interface EchoInfo extends Entry {
  catalogId: string;
  cost: number;
  sets: string[];
  description: string;
  cooldown: number;
}
export interface SetInfo extends Entry {
  bonuses: { pieces: number; description: string }[];
}
export type Guide = {
  release: string;
  characters: Character[];
  weapons: WeaponInfo[];
  echoes: EchoInfo[];
  sets: SetInfo[];
};
export type GuideItem = Character | WeaponInfo | EchoInfo | SetInfo;
export const sectionOf = (item: GuideItem): Section =>
  "element" in item
    ? "characters"
    : "passive" in item
      ? "weapons"
      : "sets" in item
        ? "echoes"
        : "sets";
export const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export const templates = new Map(
  samples.map((b) => [characterSourceId(b.resonatorId), b]),
);
export function iconPath(path?: string) {
  return path &&
    /^\/assets\/wuwa\/objects\/[a-f0-9]{64}\.(?:webp|png|jpg)$/.test(path)
    ? path
    : undefined;
}
/** Only affects plain text displayed in the encyclopedia. Never a source of rules. */
export function labelText(description: string, rank?: number) {
  const clean = description
    .replace(/\{Cus:Ipt,Touch=[^{}]+? PC=([^{}]+?) Gamepad=[^{}]+?\}/g, "$1")
    .replace(/\{Cus:Sap,S=([^{}]+?) P=([^{}]+?) SapTag=[^{}]+?\}/g, "$1(s)");
  if (rank === undefined || !Number.isInteger(rank) || rank < 1 || rank > 5)
    return clean;
  return clean.replace(
    /(?<![\d/.])(?:\d+(?:\.\d+)?%?\/){4}\d+(?:\.\d+)?%?(?![\d/])/g,
    (values) => {
      const pick = values.split("/")[rank - 1]!;
      return pick + (values.endsWith("%") && !pick.endsWith("%") ? "%" : "");
    },
  );
}
export function readGuide(raw: unknown): Guide {
  const data = raw as Guide;
  if (
    !data ||
    typeof data.release !== "string" ||
    !Number.isFinite(Date.parse(data.release))
  )
    throw Error("Données illisibles");
  for (const key of Object.keys(sections) as Section[]) {
    const entries = data[key];
    if (
      !Array.isArray(entries) ||
      !entries.length ||
      entries.length > 500 ||
      !entries.every(
        (x) =>
          typeof x.id === "string" &&
          typeof x.name === "string" &&
          iconPath(x.icon),
      )
    )
      throw Error("Fiches incomplètes");
  }
  // The two appearance records for each Rover share a kit. Keep its playable identity.
  const characters = data.characters.filter((c) => templates.has(c.id));
  if (!characters.length) throw Error("Identités manquantes");
  return { ...data, characters };
}
export function urlFor(item: GuideItem, back?: URLSearchParams) {
  const params = new URLSearchParams(back);
  params.set("fiche", item.id);
  return "/data?" + params.toString();
}
export function searchIndex(data: Guide) {
  const entries: GuideItem[] = [
    ...data.characters,
    ...data.weapons,
    ...data.echoes,
    ...data.sets,
  ];
  return entries
    .map((item) => {
      const tokens =
        "element" in item
          ? [
              item.element,
              item.type,
              weaponName[item.type],
              ...item.skills.map((s) => s.name),
              ...item.sequences.map((c) => c.name),
            ]
          : "passive" in item
            ? [item.passive, item.stat, item.type, weaponName[item.type]]
            : "sets" in item
              ? [
                  "C" + item.cost,
                  item.catalogId,
                  ...item.sets.map(
                    (id) => data.sets.find((s) => s.id === id)?.name ?? "",
                  ),
                ]
              : [item.bonuses.map((b) => b.pieces + "p").join(" ")];
      return {
        item,
        category: sectionOf(item),
        name: fold(item.name),
        text: fold([item.id, item.name, ...tokens].join(" ")),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
export function searchRows(
  rows: ReturnType<typeof searchIndex>,
  query: string,
) {
  const key = fold(query);
  if (!key) return rows;
  const terms = key.split(" ");
  const score = (n: string) =>
    n === key ? 0 : n.startsWith(key) ? 1 : n.includes(key) ? 2 : 3;
  return rows
    .filter((r) => terms.every((t) => r.text.includes(t)))
    .sort((a, b) => score(a.name) - score(b.name));
}
