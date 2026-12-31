/** Test fixtures for comparing a particular mechanic with the same allies.
 * Curated examples, not a ranking. The order is also the opening rotation. */
export interface TeamExample {
  id: string;
  members: readonly [string, string, string];
  focus: string;
  variants: Readonly<Record<string, string>>;
}
function example(
  id: string,
  members: TeamExample["members"],
  focus: string,
  variants: TeamExample["variants"] = {},
): TeamExample {
  return { id, members, focus, variants };
}
export const teamExamples: readonly TeamExample[] = [
  example(
    "augusta",
    ["shorekeeper", "iuno", "augusta"],
    "Passer le bonus d’attaque lourde d’Iuno à Augusta, puis vérifier sa durée sur les frappes finales.",
    { iuno: "iuno-hybrid" },
  ),
  example(
    "jinhsi",
    ["verina", "yinlin", "jinhsi"],
    "Mesurer les charges d’Incandescence générées par Verina et Yinlin et vérifier la conservation du Concerto par Unison.",
    { jinhsi: "jinhsi-loop" },
  ),
  example(
    "rupture",
    ["mornye", "lynae", "aemeath"],
    "Suivre les déclenchements de Tune Rupture et l’amplification de Libération transmise à Aemeath.",
    { lynae: "lynae-tune-rupture", aemeath: "aemeath-tune-theoretical-v1" },
  ),
  example(
    "burst",
    ["mornye", "denia", "aemeath"],
    "Comparer le mode Fusion Burst avec Tune Rupture sur la même cible. La réalisation des réactions dépend du scénario.",
    { denia: "denia-fusion-burst", aemeath: "aemeath-fusion-theoretical-v1" },
  ),
  example(
    "phrolova",
    ["verina", "cantarella", "phrolova"],
    "Mesurer l’effet de l’Outro de Cantarella sur les dégâts Havoc et de compétence de Phrolova.",
  ),
  example(
    "denia",
    ["verina", "chisa", "denia"],
    "Voir comment les états et les actions de Chisa précèdent la fenêtre Fusion Burst de Denia.",
    { denia: "denia-fusion-burst" },
  ),
  example(
    "glacio",
    ["suisui", "lucilla", "hiyuki"],
    "Suivre les frappes de Glacio Chafe d’Hiyuki et la fenêtre de soutien de Lucilla.",
    { lucilla: "script-lucilla", hiyuki: "hiyuki-opener" },
  ),
  example(
    "carlotta",
    ["shorekeeper", "zhezhi", "carlotta"],
    "Mesurer les frappes coordonnées de Zhezhi et son double bonus Glacio et compétence sur Carlotta.",
  ),
  example(
    "lingyang",
    ["baizhi", "sanhua", "lingyang"],
    "Comparer l’effet de l’Outro de Sanhua sur les attaques de base de Lingyang et la durée de sa forme aérienne.",
  ),
  example(
    "youhu",
    ["youhu", "zhezhi", "jinhsi"],
    "Isoler le bonus de Youhu aux attaques coordonnées de Zhezhi, puis mesurer leurs déclenchements avec Jinhsi.",
    { jinhsi: "jinhsi-loop" },
  ),
  example(
    "erosion",
    ["rover-aero", "ciaccona", "cartethyia"],
    "Examiner les charges d’Érosion Aéro et le nombre d’impacts de la forme Fleurdelys.",
  ),
  example(
    "jiyan",
    ["verina", "mortefi", "jiyan"],
    "Compter les Marcato de Mortefi pendant les attaques lourdes de Jiyan et les intervalles entre deux déclenchements.",
  ),
  example(
    "iuno",
    ["shorekeeper", "aalto", "iuno"],
    "Placer l’Outro Aéro d’Aalto devant la rotation longue d’Iuno.",
    { iuno: "iuno-main-dps" },
  ),
  example(
    "sigrika",
    ["shorekeeper", "qiuyuan", "sigrika"],
    "Isoler les dégâts d’Écho de Sigrika sous l’Outro de Qiuyuan.",
    { qiuyuan: "qiuyuan-standard" },
  ),
  example(
    "galbrena",
    ["verina", "lucilla", "galbrena"],
    "Comparer les actions de Galbrena qui bénéficient de l’amplification d’Écho de Lucilla.",
    { lucilla: "script-lucilla-echo" },
  ),
  example(
    "triple-fusion",
    ["lupa", "brant", "changli"],
    "Enchaîner les bonus Fusion de Lupa puis Brant et comparer leur durée aux compétences de Changli.",
  ),
  example(
    "chixia",
    ["verina", "taoqi", "chixia"],
    "Couvrir la rafale de Chixia avec l’Outro de Taoqi et vérifier le temps avant Boom Boom.",
  ),
  example(
    "encore",
    ["brant", "lupa", "encore"],
    "Tester trois membres Fusion avec les attaques de base d’Encore après l’Outro de Lupa.",
  ),
  example(
    "xiangli",
    ["buling", "yinlin", "xiangli-yao"],
    "Observer les bonus Électro et Libération transmis par Yinlin à Xiangli Yao.",
  ),
  example(
    "calcharo",
    ["shorekeeper", "jianxin", "calcharo"],
    "Mesurer la part des Death Messenger de Calcharo couverte par l’amplification de Libération de Jianxin.",
  ),
  example(
    "yuanwu",
    ["verina", "yuanwu", "jinhsi"],
    "Mesurer la contribution des attaques coordonnées de Yuanwu sur une cible qui reste dans sa zone.",
    { jinhsi: "jinhsi-loop" },
  ),
  example(
    "lumi",
    ["baizhi", "lumi", "carlotta"],
    "Vérifier quelles compétences de Carlotta touchent dans les dix secondes qui suivent l’Outro de Lumi.",
  ),
  example(
    "rebecca",
    ["suisui", "rover-electro", "rebecca"],
    "Comparer le passage de relais après l’application d’un état négatif et surveiller les attaques de la tourelle.",
    { "rover-electro": "script-rover-electro" },
  ),
  example(
    "lucy",
    ["verina", "lucy", "rebecca"],
    "Suivre les attaques de base de Rebecca et les effets de piratage de Lucy sur une seule cible.",
  ),
  example(
    "luuk",
    ["mornye", "lynae", "luuk-herssen"],
    "Suivre les effets de Rupture et la chaîne d’exécutions de Luuk Herssen.",
    { lynae: "lynae-tune-rupture" },
  ),
  example(
    "phoebe",
    ["shorekeeper", "rover-spectro", "phoebe"],
    "Tester les charges de Spectro Frazzle apportées par Rover et la variante Absolution de Phoebe.",
    { phoebe: "script-phoebe" },
  ),
  example(
    "zani",
    ["verina", "phoebe", "zani"],
    "Tester la variante Confession de Phoebe avant les attaques lourdes de Zani.",
    { phoebe: "script-phoebe-confession" },
  ),
  example(
    "camellya",
    ["shorekeeper", "roccia", "camellya"],
    "Mesurer les attaques de base et les dégâts Havoc de Camellya après Roccia.",
  ),
  example(
    "havoc",
    ["verina", "danjin", "rover-havoc"],
    "Tester le bonus Havoc reçu par Rover. Ajuster les PV pour vérifier les conditions de Danjin.",
  ),
  example(
    "xuanling",
    ["suisui", "danjin", "yangyang-xuanling"],
    "Comparer les postures Azure et Feather sous l’amplification Havoc de Danjin.",
  ),
  example(
    "battery",
    ["yangyang", "sanhua", "encore"],
    "Localiser les cinq restitutions d’énergie de Yangyang et mesurer le bonus de Sanhua sur Encore.",
  ),
  example(
    "qiuyuan",
    ["shorekeeper", "cantarella", "qiuyuan"],
    "Suivre la durée de présence de Qiuyuan au dernier emplacement. Avec S3, essayer sa seconde chaîne de Forte.",
  ),
];
export function exampleFor(resonatorId: string) {
  return (
    teamExamples.find((x) => x.members[2] === resonatorId) ??
    teamExamples.find((x) => x.members[1] === resonatorId) ??
    teamExamples.find((x) => x.members[0] === resonatorId)
  );
}
