import {
  parseTeamRotationDraft,
  type TeamRotationDraft,
} from "@/domain/team-rotation-builder";
import { createLocalStore } from "./browser-store";

export type SavedTeam = {
  id: string;
  name: string;
  date: string;
  draft: TeamRotationDraft;
};
export type TeamLibrary = { version: 1; teams: readonly SavedTeam[] };
export const initialLibrary: TeamLibrary = { version: 1, teams: [] };
export const MAX_SAVED_TEAMS = 40;
export function readLibrary(serialized: string): TeamLibrary | undefined {
  if (serialized.length > 1_000_000) return;
  try {
    const data = JSON.parse(serialized) as TeamLibrary;
    if (
      data?.version !== 1 ||
      !Array.isArray(data.teams) ||
      data.teams.length > MAX_SAVED_TEAMS
    )
      return;
    const teams: SavedTeam[] = [];
    for (const raw of data.teams) {
      const draft = parseTeamRotationDraft(JSON.stringify(raw.draft));
      const { id, name, date } = raw as SavedTeam;
      if (
        !draft?.selectedBuildIds.length ||
        typeof id !== "string" ||
        !id.length ||
        id.length > 120 ||
        teams.some((t) => t.id === id) ||
        typeof name !== "string" ||
        !name.trim().length ||
        name.length > 80 ||
        typeof date !== "string" ||
        date.length > 80 ||
        !Number.isFinite(Date.parse(date))
      )
        return;
      teams.push({ id, name: name.trim(), date, draft });
    }
    return { version: 1, teams };
  } catch {
    return;
  }
}
export const libraryStore = createLocalStore(
  "wuwa-lab:teams:v1",
  initialLibrary,
  readLibrary,
);
