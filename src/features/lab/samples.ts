import { isExperimental } from "@/data/lab-projection";
import { equippedPresets as presets } from "@/data/equipped-presets";
import { resonators } from "@/data/lab-catalog";
import { createBuildFromPreset } from "@/domain/character-box";
import type { UserBuild } from "@/domain/models";
export const samples = presets
  .filter((p) => !p.resonatorId.startsWith("fixture"))
  .map((p) =>
    createBuildFromPreset(p, {
      id: "preview-" + p.id,
      now: "2026-12-31T00:00:00Z",
    }),
  );
export const nameOf = (b: UserBuild) =>
  resonators.find((r) => r.id === b.resonatorId)?.name ?? b.resonatorId;
export const display = (b: UserBuild) =>
  nameOf(b) +
  (isExperimental(b.resonatorId) ? " · Expérimental" : "") +
  " · S" +
  b.sequence +
  " · Niv. " +
  b.characterLevel;
export const sampleLabel = (b: UserBuild) =>
  nameOf(b) +
  (isExperimental(b.resonatorId) ? " · Expérimental" : "") +
  (samples.filter((a) => a.resonatorId === b.resonatorId).length > 1
    ? " · " + (presets.find((p) => p.id === b.sourcePresetId)?.label ?? "")
    : "");
export const previewOptions = samples
  .slice()
  .sort((a, b) => sampleLabel(a).localeCompare(sampleLabel(b), "fr"));
