import { createLocalStore } from "./browser-store";
import { emptyCharacterBox, readCharacterBox } from "@/domain/character-box";
import type { CharacterBox } from "@/domain/models";

export interface CharacterBoxStorage {
  load(): CharacterBox;
  save(box: CharacterBox): void;
}

export const CHARACTER_BOX_STORAGE_KEY = "wuwa-character-box:v1";
export const CHARACTER_BOX_CHANGED_EVENT = "wuwa-character-box:changed";

export const boxStore = createLocalStore(
  CHARACTER_BOX_STORAGE_KEY,
  emptyCharacterBox(),
  readCharacterBox,
  CHARACTER_BOX_CHANGED_EVENT,
);
export const getBrowserCharacterBoxSnapshot = boxStore.get;
export const subscribeToBrowserCharacterBox = boxStore.subscribe;
export function createBrowserCharacterBoxStorage(): CharacterBoxStorage {
  return { load: boxStore.get, save: boxStore.save };
}
