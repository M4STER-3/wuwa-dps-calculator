import { readCharacterBox } from "@/domain/character-box";
import type { CharacterBox } from "@/domain/models";
import {
  parseTeamRotationDraft,
  type TeamRotationDraft,
} from "@/domain/team-rotation-builder";
import { boxStore } from "./character-box-storage";
import {
  initialSettings,
  settingsStore,
  parseLabSettings,
  type LabSettings,
} from "./lab-settings";
import { libraryStore, readLibrary, type TeamLibrary } from "./saved-teams";
import { teamStore } from "./team-rotation-storage";
import { writeLocalRecords } from "./browser-store";

export type WorkspaceData = {
  box: CharacterBox;
  team: TeamRotationDraft;
  settings: LabSettings;
  library: TeamLibrary;
};
export type ImportedData = { box: CharacterBox } | WorkspaceData;
export const MAX_FILE_BYTES = 8_000_000;
export function readWorkspace(): WorkspaceData {
  return {
    box: boxStore.get(),
    settings: settingsStore.get(),
    team: teamStore.get(),
    library: libraryStore.get(),
  };
}
export function serializeBackup(data: WorkspaceData, date = new Date()) {
  return JSON.stringify({
    format: "wuwa-lab",
    version: 1,
    createdAt: date.toISOString(),
    ...data,
  });
}
function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export function parseBackup(file: string): ImportedData {
  if (file.length > MAX_FILE_BYTES) throw Error("Fichier trop volumineux.");
  let raw: unknown;
  try {
    raw = JSON.parse(file);
  } catch {
    throw Error("Fichier JSON illisible.");
  }
  if (!isObject(raw)) throw Error("Format inconnu.");
  const old = raw.schemaVersion === 1 && !("format" in raw);
  if (!old && (raw.format !== "wuwa-lab" || raw.version !== 1))
    throw Error("Version de sauvegarde inconnue.");
  const box = readCharacterBox(old ? file : JSON.stringify(raw.box));
  if (!box || box.builds.some((b) => b.id.startsWith("preview-")))
    throw Error("Box invalide ou personnages en double.");
  if (old) return { box };
  const team = parseTeamRotationDraft(JSON.stringify(raw.team));
  if (!team) throw Error("Rotation d’équipe illisible.");
  if (
    !isObject(raw.settings) ||
    !isObject(raw.settings.target) ||
    !isObject(raw.settings.rotations) ||
    !isObject(raw.settings.history)
  )
    throw Error("Paramètres manquants.");
  const settings = parseLabSettings(JSON.stringify(raw.settings));
  if (settings === initialSettings) throw Error("Paramètres invalides.");
  const library = isObject(raw.library)
    ? readLibrary(JSON.stringify(raw.library))
    : undefined;
  if (!library) throw Error("Liste d’équipes illisible.");
  return { box, team, settings, library };
}
export function addMissingBuilds(
  local: CharacterBox,
  imported: CharacterBox,
): CharacterBox {
  const fresh = imported.builds.filter(
    (b) =>
      !local.builds.some(
        (c) => c.resonatorId === b.resonatorId || c.id === b.id,
      ),
  );
  return { ...local, builds: [...local.builds, ...fresh] };
}
export function restoreWorkspace(next: ImportedData) {
  const changes = [boxStore.change(next.box)];
  if ("team" in next)
    changes.push(
      teamStore.change(next.team),
      settingsStore.change(next.settings),
      libraryStore.change(next.library),
    );
  return writeLocalRecords(changes, true);
}
