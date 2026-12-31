import { describe, expect, it } from "vitest";
import * as catalog from "@/data/lab-catalog";
import { createBuildFromPreset } from "./character-box";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";
import { adaptPersonalRotationToTeamBlock } from "./team-personal-rotation-adapter";
import {
  buildSequentialTeamCycle,
  buildTeamActorInputs,
} from "./team-rotation-builder";
import { validateTeamCycle } from "./team-dps-cycle";
import type { Sequence } from "./models";

function run(party: readonly [string, Sequence][]) {
  const builds = party.map(([id, sequence]) => ({
    ...createBuildFromPreset(
      catalog.presets.find((x) => x.resonatorId === id)!,
      { id, now: "2026-08-21T00:00:00Z" },
    ),
    sequence,
  }));
  const { actors, diagnostics } = buildTeamActorInputs(builds, catalog);
  expect(diagnostics).toEqual([]);
  const cycle = buildSequentialTeamCycle(
    actors.map(
      (a) => adaptPersonalRotationToTeamBlock(a, a.resonanceMode).rotation,
    ),
  );
  return validateTeamCycle({
    actors,
    activeActorId: cycle.startingActorId!,
    steps: cycle.steps,
    target: DEFAULT_LAB_TARGET,
  });
}

describe("Team scenario isolation", () => {
  it("Iuno Absolute Fullness never adds 1600 points to Augusta, regardless of which actor has S6", () => {
    for (const [support, carry] of [
      [0, 6],
      [6, 0],
      [6, 6],
    ] as const) {
      const team = run([
        ["iuno", support],
        ["augusta", carry],
      ]);
      const control = run([["augusta", carry]]);
      const first = (t: typeof team) =>
        t.cycle1.damageEvents.find(
          (e) => e.damageOwnerId === "team-build-augusta",
        )!.damage;
      const hit = first(team),
        reference = first(control);
      if (
        hit.status !== "supported" ||
        reference.status !== "supported" ||
        hit.formula !== "standard-damage-v0.1" ||
        reference.formula !== "standard-damage-v0.1"
      )
        throw Error("Expected standard damage");
      expect(hit.totalMotionValue).toBeCloseTo(reference.totalMotionValue);
    }
  });
  it("a resource owned by a different member cannot suppress damage from the entire team", () => {
    for (const ids of [
      ["verina", "chisa", "jinhsi"],
      ["jinhsi", "chisa", "verina"],
      ["shorekeeper", "cantarella", "phrolova"],
    ]) {
      const result = run(ids.map((id) => [id, 0]));
      for (const id of ids)
        expect(
          result.dps.byActor["team-build-" + id]?.expectedDamage,
        ).toBeGreaterThan(0);
      expect(result.cycle1.diagnostics.map((d) => d.code)).not.toContain(
        "missing-variable",
      );
    }
  });
});

import {
  resolvePersonalLoadout,
  simulateRotationLab,
} from "./personal-dps-lab";

describe("One actor in a scripted team", () => {
  const profiles = catalog.presets.filter(
    (x) => !x.resonatorId.startsWith("fixture"),
  );
  it.each(profiles)(
    "agrees with the personal rotation of $resonatorId at equal target and level",
    (preset) => {
      const build = createBuildFromPreset(preset, {
        id: preset.id,
        now: "2026-08-21T00:00:00Z",
      });
      const p = simulateRotationLab(
        resolvePersonalLoadout(build),
        build.finalStats,
        DEFAULT_LAB_TARGET,
      )!;
      const { actors } = buildTeamActorInputs([build], catalog);
      const cycle = buildSequentialTeamCycle(
        actors.map(
          (a) => adaptPersonalRotationToTeamBlock(a, a.resonanceMode).rotation,
        ),
      );
      const t = validateTeamCycle({
        actors,
        activeActorId: cycle.startingActorId!,
        steps: cycle.steps,
        target: DEFAULT_LAB_TARGET,
        handoffPolicy: "scripted",
        timingPolicy: "theoretical",
      });
      expect(t.dps.durationSeconds).toBeCloseTo(p.rotationDurationSeconds, 6);
      expect(t.dps.totalExpectedDamage).toBeCloseTo(
        p.personalDamage.expected,
        4,
      );
      expect(t.dps.totalExpectedDamage).toBeGreaterThan(0);
      expect(t.secondDps.durationSeconds).toBeCloseTo(
        t.dps.durationSeconds!,
        6,
      );
      if (t.repeatability !== "repeatable")
        expect(t.twoCycleDps).toBeUndefined();
    },
  );
});
