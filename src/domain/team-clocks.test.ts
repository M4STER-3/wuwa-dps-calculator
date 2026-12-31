import { describe, expect, it } from "vitest";
import { samples } from "@/features/lab/samples";
import {
  teamClocks,
  signature,
  clockSignature,
  clockWarnings,
  referenceGroups,
  publicSource,
  prepareClockTeam,
} from "./team-clocks";
import { rotationScenariosFor } from "./personal-rotation-selection";
import { parseTeamRotationDraft } from "./team-rotation-builder";
import { prepareTeam, assessTeam } from "./team-lab";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";

describe("Durées publiques des trios", () => {
  it("ties every open, first and average cycle to three known models and a published source", () => {
    expect(referenceGroups).toBe(80);
    expect(clockWarnings).toBe(35);
    expect(teamClocks).toHaveLength(96);
    expect(new Set(teamClocks.map((c) => c.slug)).size).toBe(teamClocks.length);
    for (const c of teamClocks) {
      expect(c.slug).toMatch(/^[a-zA-Z0-9+_().-]+$/);
      expect(publicSource(c)).toContain("results/Results_");
      expect(publicSource(c, "rotations")).toContain("rotations/Rotation_");
      expect(c.members).toHaveLength(3);
      if (c.loopOrder)
        expect([...new Set(c.loopOrder)].sort()).toEqual([0, 1, 2]);
      for (const z of [c.opening, c.first, c.avg]) {
        expect(z.total).toBeGreaterThan(0);
        expect(z.field).toHaveLength(3);
        expect(z.field.reduce((s, n) => s + n, z.wait)).toBeCloseTo(z.total, 4);
      }
      const { builds, draft } = prepareClockTeam(c, samples)!;
      expect(signature(builds.map((b) => b.resonatorId))).toEqual(
        clockSignature(c),
      );
      expect(draft.clock).toBe("combat");
      expect(draft.steps).toEqual([]);
      expect(parseTeamRotationDraft(JSON.stringify(draft))).toEqual(draft);
      for (const [i, b] of builds.entries()) {
        const m = c.members.find((m) => m.id === b.resonatorId)!;
        const actor = draft.actorIds[i];
        expect(draft.sequencesByActorId?.[actor]).toBe(m.sequence);
        expect(
          rotationScenariosFor(m.id, m.sequence).map((s) => s.id),
        ).toContain(draft.scenariosByActorId?.[actor]);
      }
    }
  });
  it("keeps the original timings separate from the local rotation", () => {
    const aug = teamClocks.find(
      (c) => c.members[0].id === "augusta" && c.members[1].id === "iuno",
    )!;
    expect(aug.opening.total).toBeCloseTo(25.91667, 4);
    expect(aug.first.total).toBeCloseTo(24.36667, 4);
    expect(aug.avg.total).toBeCloseTo(24.78889, 4);
    const { builds, draft } = prepareClockTeam(aug, samples)!;
    const team = prepareTeam(builds, draft, {});
    expect(team.blocks.map((v) => v.resonatorId)).toEqual([
      "shorekeeper",
      "iuno",
      "augusta",
    ]);
    expect(team.blocks[1].scenarioId).toBe("iuno-hybrid");
    const report = assessTeam(team, DEFAULT_LAB_TARGET)!;
    expect(report.dps.available).toBe(true);
    expect(report.dps.durationSeconds).toBeCloseTo(
      team.blocks.reduce((t, b) => t + b.teamBlockDurationSeconds!, 0),
      5,
    );
    expect(team.blocks.every((v) => v.clock === "combat")).toBe(true);
  });
});
