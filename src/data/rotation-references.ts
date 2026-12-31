/** Public personal rotation lengths, not action timings. The recipes,
 * weapons and cancels can differ from our scripts. Never applied implicitly.
 * Only retain the time and the label, and link back to each original guide. */
const times: Readonly<Record<string, readonly [number, string?]>> = {
  "aemeath-tune-theoretical-v1": [10.96, "Tune Rupture"],
  "aemeath-fusion-theoretical-v1": [10.61, "Fusion Burst"],
  "augusta-s0-standard-data-v0.1": [12.51],
  "cantarella-s0-standard-data-v0.1": [7.06],
  "cartethyia-s0-basic-data-v0.1": [13.23],
  "chisa-theoretical-v1": [7.21],
  "galbrena-standard": [12.2],
  "hiyuki-opener": [10.5],
  "hiyuki-loop": [10.5],
  "iuno-main-dps": [13.36, "DPS"],
  "iuno-hybrid": [5.99, "Hybrid"],
  "lynae-tune-rupture": [6.84],
  "lynae-tune-strain": [6.84],
  "phrolova-opener-boss": [9.78],
  "phrolova-loop-boss": [9.78],
  "phrolova-opener-aoe": [9.78],
  "phrolova-loop-aoe": [9.78],
  "qiuyuan-standard": [6.35],
  "script-chixia": [8.83],
  "script-rover-electro": [7.69, "Hybrid"],
  "script-rover-electro-apex": [16.27, "DPS"],
  "script-aalto": [5.5],
  "script-rover-aero": [5.96],
  "script-sigrika": [11.36],
  "script-lumi": [12.41],
  "script-luuk-herssen": [12.4],
  "script-danjin": [7.61],
  "script-camellya": [15.5],
};

export function rotationReference(scenario: {
  id: string;
  resonatorId: string;
}) {
  const ref = Object.hasOwn(times, scenario.id)
    ? times[scenario.id]
    : undefined;
  if (!ref) return;
  return {
    seconds: ref[0],
    label: ref[1] ?? "Référence du personnage",
    url:
      "https://www.prydwen.gg/wuthering-waves/characters/" +
      encodeURIComponent(scenario.resonatorId),
    reviewed: "2026-12-31",
  };
}

// Keep sequence restrictions on the recipe, independently of the damage rules.
export const scenarioEligibility: Readonly<
  Record<string, { min?: number; max?: number; note?: string }>
> = {
  "qiuyuan-s3-dps": {
    min: 3,
    note: "S3 minimum pour le second cycle de Forte.",
  },
  "script-camellya-perennial": {
    min: 6,
    note: "S6 uniquement. Perennial exige une jauge de Concerto pleine dans les 15 s suivant Ephemeral.",
  },
  "qiuyuan-standard": {
    note: "Parcours hybride conçu pour S0 à S2. À partir de S3, le second cycle de Forte est disponible dans la variante DPS.",
  },
  "mornye-loop-forte-skip": {
    max: 0,
    note: "S0 uniquement. Suppose une arme Concerto R4+ ou équivalente, sans déclencheur Tune.",
  },
  "shorekeeper-loop": {
    note: "Suppose deux Intros alliées avant le retour de Shorekeeper.",
  },
  "jinhsi-loop": {
    note: "Suppose un premier passage pour préparer la résonance.",
  },
};
