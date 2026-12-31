import type { CombatAction } from "@/domain/models";
import type { Kit } from "./kit";

// Explicit IDs avoid inferring tags at runtime from a translated action name.
const counters: Record<string, (string | number)[]> = {
  aemeath: ["aemeath-dodge-counter", "mech-dodge-counter"],
  calcharo: ["calcharo-dodge", "calcharo-deathblade-dodge"],
  augusta: [7, 8, 15, 16, 26],
  brant: [16],
  cantarella: [7],
  carlotta: [10],
  cartethyia: [5, 17],
  changli: [11],
  ciaccona: [10],
  chisa: [
    "chisa-dodge-counter",
    "chisa-eye-retraction",
    "chisa-chainsaw-dodge",
    "chisa-chainsaw-dodge-hold",
  ],
  verina: ["verina-dodge"],
  phrolova: [8],
  denia: [7, 14],
  lynae: [4],
  mornye: [10, 11],
  qiuyuan: [8],
  jinhsi: [9, 37],
  galbrena: [5, 25],
  iuno: [21, 25],
  shorekeeper: [7],
  hiyuki: [7, 18],
  sanhua: [8],
  baizhi: [9],
  lingyang: [11],
  zhezhi: [6],
  youhu: [7],
  lucilla: [6, 19],
  suisui: [106],
  chixia: [8],
  encore: [10, 24],
  mortefi: [10],
  lupa: [14],
  yinlin: [10],
  yuanwu: [10, 30],
  "xiangli-yao": [8],
  buling: [6],
  rebecca: [6, 14],
  "rover-electro": [6],
  yangyang: [10],
  aalto: [10],
  jiyan: [14],
  jianxin: [9],
  "rover-aero": [9],
  sigrika: [8, 28, 30],
  "rover-spectro": [5],
  lumi: [30],
  phoebe: [7, 8],
  zani: [8],
  "luuk-herssen": [12, 13],
  lucy: [8, 10],
  taoqi: [14],
  danjin: [6],
  camellya: [8],
  "rover-havoc": [8, 29],
  roccia: [7],
  "yangyang-xuanling": [33, 34, 35, 36, 37],
};
export function bindCategories(k: Kit, actions: readonly CombatAction[]) {
  const dodge = k.ids(...(counters[k.r.id] ?? []));
  const frazzle =
    k.r.id === "zani" ? k.ids(13, 14, 21, 22, 23, 25, k.key("proc-outro")) : [];
  const erosion = k.r.id === "cartethyia" ? k.ids(9, 10, 11, 32) : [];
  if (dodge.length)
    k.define("dodge-counter", "Contre-attaque après esquive réussie", {
      triggers: [
        {
          event: "action-start",
          predicates: [k.on(...dodge)],
          operations: [
            {
              kind: "emit-event",
              eventKind: "successful-dodge",
              delaySeconds: 0,
            },
          ],
        },
      ],
    });
  return actions.map((a) => {
    const categories = [...(a.categories ?? [])];
    if (dodge.includes(a.id)) categories.push("dodge-counter");
    if (frazzle.includes(a.id)) categories.push("spectro-frazzle");
    if (erosion.includes(a.id)) categories.push("aero-erosion");
    return categories.length ? { ...a, categories } : a;
  });
}
