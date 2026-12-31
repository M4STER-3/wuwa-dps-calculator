import { completeEchoes } from "./equipment/echoes";
import { completeSonatas } from "./equipment/sonatas";
import { withCombatEffects } from "./effects";
/** The lab layers experimental scripts on top of the original reviewed catalog.
 * This keeps its certification boundaries and existing saved IDs unchanged. */
import * as reviewed from "./catalog";
import {
  experimentalPresets,
  experimentalResonators,
  extendedWeapons,
} from "./experimental-kits";
export const resonators = [
  ...reviewed.resonators,
  ...experimentalResonators,
].map(withCombatEffects);
export const weapons = [...reviewed.weapons, ...extendedWeapons];
export const presets = [...reviewed.presets, ...experimentalPresets];
export const mainEchoes = completeEchoes(reviewed.mainEchoes);
export const sonatas = completeSonatas(reviewed.sonatas);
