import rows from "@/data/echo-windows.json";
import type { CombatAction } from "./models";

/** Full transformation or summon, 60 frames/s. The latter runs concurrently
 * with the next attack. A start/end range alone is not a recorded hit list.
 * Energy is the unscaled per-contact yield, never a second cast gain. */
export interface EchoWindow {
  calc: string;
  frames: number;
  parallel?: boolean;
  hits?: number[];
  range?: number[];
  energy: number[];
}
export const echoWindows: Readonly<Record<string, EchoWindow>> = rows;
export const calcEchoSource = (file: string) =>
  "https://github.com/jjc-astra/wuwa-calc-data/blob/241dde8831126efaa4efbaf1d49afd394370dded/data/mechanics/echoes/" +
  encodeURIComponent(file) +
  ".json";
export const echoWindow = (id: string) =>
  Object.hasOwn(echoWindows, id) ? echoWindows[id] : undefined;

// Additional unambiguous rows from the level-5 Echo projection of
// WutheringWaves_Data, revision a96f6c6, BinData/damage/damage.json.
// These rows have energy data but no independently timed animation.
const raw: Record<string, number[]> = {
  "cast-echo:390080003": [2.07, 2.07, 2.07, 2.07, 2.07, 2.96, 0.49], // 28000101..03
  "cast-echo:390080007": [3.78, 4.41, 4.41], // 28000201..03
  "cast-echo:6000039": [1.6, 2.74], // 28000401..02
  "cast-echo:6000042": [2.09, 2.09, 1.57, 1.57, 1.04, 1.04, 1.04], // 28000501..03
  "cast-echo:6000043": [3.62, 4.42], // 28000601..02
  "cast-echo:6000044": [3.12, 3.12, 4.17], // 28000701..03
  "cast-echo:6000217": [3.8, ...Array<number>(19).fill(0)], // 28004201..02
};

export function echoEnergy(action: CombatAction) {
  if (action.talent !== "echoSkill") return;
  // Nightmare Adam Smasher has different hits for Lucy and Rebecca. The
  // default physical variant uses the raw row 28004103 instead.
  if (action.id === "cast-echo:6000201") {
    if (action.elementOverride === "spectro") return [3.8];
    return Array<number>(16).fill(
      action.elementOverride === "electro" ? 0.23 : 0.14,
    );
  }
  return (
    echoWindow(action.id)?.energy ??
    (Object.hasOwn(raw, action.id) ? raw[action.id] : undefined)
  );
}

export function echoEnergySource(action: CombatAction) {
  const physicalAdam =
    action.id === "cast-echo:6000201" &&
    action.elementOverride !== "spectro" &&
    action.elementOverride !== "electro";
  return !physicalAdam && echoWindow(action.id) ? "calc" : "raw";
}

/** Unscaled yield if every contact lands, excluding the separate +10
 * refund from the Heron's first contact. The simulator credits hits one
 * by one, so this total is for the audit only. */
export function fullEchoReturn(action: CombatAction) {
  const contacts = echoEnergy(action);
  if (!contacts) return;
  return {
    resonance: Number(contacts.reduce((sum, v) => sum + v, 0).toFixed(4)),
    concerto: 0,
    source: echoEnergySource(action),
  };
}
