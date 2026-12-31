import { describe, expect, it } from "vitest";
import { teamExamples, exampleFor } from "@/data/team-examples";
import { equippedPresets, hasExampleGear } from "@/data/equipped-presets";
import { presets } from "@/data/lab-catalog";
import { samples } from "@/features/lab/samples";
import { prepareExample } from "./team-examples";
import { prepareTeam, assessTeam } from "./team-lab";
import { parseTeamRotationDraft } from "./team-rotation-builder";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";
import { resolveEchoLoadoutV1 } from "@/game-data/echo-loadout";
import { echoLoadoutCatalog } from "./personal-sonata-loadout";
import { gearPreview } from "./lab-gear";
import { sanitizeTeamRotationDraft } from "@/storage/team-rotation-storage";

describe("Compositions d’essai", () => {
  it("exposes one complete legal set for all 56 kits without mutating the source catalogue", () => {
    expect(new Set(samples.map((b) => b.resonatorId)).size).toBe(56);
    expect(new Set(teamExamples.map((t) => t.id)).size).toBe(
      teamExamples.length,
    );
    for (const sample of samples) {
      const name = sample.resonatorId;
      expect(exampleFor(name)?.members, name).toContain(name);
      expect(sample.echoLoadout?.echoes, name).toHaveLength(5);
      expect(
        () => resolveEchoLoadoutV1(echoLoadoutCatalog, sample.echoLoadout!),
        name,
      ).not.toThrow();
      if (hasExampleGear(name)) {
        expect(
          presets.find((p) => p.id === sample.sourcePresetId)?.echoLoadout,
        ).toBeUndefined();
        expect(gearPreview(sample, sample, "delta").finalStats).toEqual(
          sample.finalStats,
        );
      } else {
        const source = presets.find((p) => p.id === sample.sourcePresetId);
        expect(
          equippedPresets.find((p) => p.id === sample.sourcePresetId),
        ).toBe(source);
      }
    }
  });
  it.each(teamExamples)(
    "plays $id and keeps the selected variants attached to their actors",
    (plan) => {
      const { builds, draft } = prepareExample(plan, samples)!;
      const parsed = parseTeamRotationDraft(JSON.stringify(draft))!;
      const p = prepareTeam(builds, parsed, {});
      expect(parsed).toEqual(draft);
      expect(p.diagnostics).toEqual([]);
      expect(p.actors.map((a) => a.resonator.id)).toEqual(plan.members);
      p.blocks.forEach((b, i) =>
        expect(b.scenarioId).toBe(
          plan.variants[plan.members[i]] ??
            draft.scenariosByActorId![b.actorId],
        ),
      );
      const report = assessTeam(p, DEFAULT_LAB_TARGET)!;
      expect(report.cycle1.diagnostics).toEqual([]);
      expect(report.dps.teamDps).toBeGreaterThan(0);
      const reverse = prepareTeam([...builds].reverse(), parsed, {});
      expect(reverse.blocks.map((b) => b.scenarioId)).toEqual(
        p.blocks.map((b) => b.scenarioId).reverse(),
      );
    },
  );
  it("does not copy an unrelated timing override and recovers a matching measurement from history", () => {
    const ex = teamExamples.find((t) => t.id === "augusta")!;
    const { builds, draft } = prepareExample(ex, samples)!;
    const iuno = builds[1];
    const rotations = {
      [iuno.id]: {
        scenarioId: "iuno-main-dps",
        durationSeconds: 30,
        calibration: "custom" as const,
      },
    };
    const first = prepareTeam(builds, draft, rotations);
    expect(first.actors[1].rotationOptions).toEqual({
      scenarioId: "iuno-hybrid",
      calibration: "combat",
    });
    const history = {
      [JSON.stringify([iuno.id, "iuno-hybrid"])]: {
        scenarioId: "iuno-hybrid",
        durationSeconds: 7,
        calibration: "custom" as const,
      },
    };
    const second = prepareTeam(
      builds,
      { ...draft, clock: undefined },
      rotations,
      history,
    );
    expect(second.actors[1].rotationOptions?.durationSeconds).toBe(7);
    expect(rotations[iuno.id].durationSeconds).toBe(30);
    expect(prepareExample(ex, builds.slice(1))).toBeUndefined();
    const valid = sanitizeTeamRotationDraft(draft, [iuno.id]);
    expect(valid.scenariosByActorId).toEqual({
      [draft.actorIds[1]]: "iuno-hybrid",
    });
    for (const scenariosByActorId of [
      [],
      null,
      { foo: "x" },
      { [draft.actorIds[1]]: 2 },
      { [draft.actorIds[1]]: "constructor" },
    ])
      expect(
        parseTeamRotationDraft(
          JSON.stringify({ ...draft, scenariosByActorId }),
        ),
      ).toBeUndefined();
  });
});
