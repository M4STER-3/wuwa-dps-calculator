import type { EchoStatTarget } from "@/game-data/schema";

const ELEMENT_LABELS: Record<string, string> = {
  aero: "Aero",
  glacio: "Glacio",
  electro: "Electro",
  fusion: "Fusion",
  havoc: "Havoc",
  spectro: "Spectro",
};

export function statLabel(target: EchoStatTarget): string {
  if (target === "hp") return "PV";
  if (target === "attack") return "ATK";
  if (target === "defense") return "DEF";
  if (target === "critRate") return "Taux CRIT";
  if (target === "critDamage") return "DGT CRIT";
  if (target === "energyRegen") return "Régén. énergie";
  if (target === "healingBonus") return "Bonus soins";
  if (target.startsWith("elementalDamageBonus:")) {
    const element = target.slice("elementalDamageBonus:".length);
    return `DGT ${ELEMENT_LABELS[element] ?? element}`;
  }
  if (target === "damageTypeBonus:basicAttack") return "DGT Attaque normale";
  if (target === "damageTypeBonus:heavyAttack") return "DGT Attaque lourde";
  if (target === "damageTypeBonus:resonanceSkill")
    return "DGT Compétence Résonance";
  return "DGT Libération Résonance";
}
