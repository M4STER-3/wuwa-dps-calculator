import { describe, it, expect } from "vitest";
import * as db from "@/data/lab-catalog";
import { createBuildFromPreset } from "./character-box";
import {
  resolvePersonalLoadout,
  runRotationLab,
  DEFAULT_LAB_TARGET,
} from "./personal-dps-lab";
import {
  rotationScenariosFor,
  selectPersonalRotationScenario,
  type RotationOptions,
} from "./personal-rotation-selection";
import {
  buildSequentialTeamCycle,
  buildTeamActorInputs,
} from "./team-rotation-builder";
import { adaptPersonalRotationToTeamBlock } from "./team-personal-rotation-adapter";
import { validateTeamCycle } from "./team-dps-cycle";
import { validMeasurement } from "./theoretical-rotation";
import type { Sequence } from "./models";

function run(
  id: string,
  options: RotationOptions = {},
  sequence: Sequence = 0,
) {
  const preset = db.presets.find((x) => x.resonatorId === id)!;
  const b = {
    ...createBuildFromPreset(preset, { id, now: "2026-12-31" }),
    sequence,
  };
  const p = runRotationLab(
    resolvePersonalLoadout(b),
    b.finalStats,
    DEFAULT_LAB_TARGET,
    undefined,
    options,
  )!;
  const { actors } = buildTeamActorInputs(
    [b],
    db,
    {},
    {},
    {},
    { [id]: options },
  );
  const script = buildSequentialTeamCycle(
    actors.map(
      (a) => adaptPersonalRotationToTeamBlock(a, a.resonanceMode).rotation,
    ),
  );
  const t = validateTeamCycle({
    activeActorId: actors[0].actorId,
    actors,
    target: DEFAULT_LAB_TARGET,
    steps: script.steps,
    handoffPolicy: "scripted",
    timingPolicy: "theoretical",
  });
  expect(t.dps.totalExpectedDamage).toBeCloseTo(
    p.simulation.personalDamage.expected,
    4,
  );
  expect(t.dps.durationSeconds).toBeCloseTo(p.timeline.finalDurationSeconds, 6);
  return { p, t };
}

describe("Personal and team timing options", () => {
  it("exposes alternative scripts, enforces minimum sequences and discards cross-character choices", () => {
    expect(rotationScenariosFor("phrolova")).toHaveLength(4);
    expect(
      rotationScenariosFor("qiuyuan", 2).some((s) => s.id === "qiuyuan-s3-dps"),
    ).toBe(false);
    expect(
      rotationScenariosFor("qiuyuan", 3).some((s) => s.id === "qiuyuan-s3-dps"),
    ).toBe(true);
    expect(
      selectPersonalRotationScenario("iuno", undefined, {
        scenarioId: "jinhsi-loop",
        durationSeconds: 999,
      })?.id,
    ).toBe("iuno-main-dps");
  });
  it("keeps reference totals opt-in and separate for each variant", () => {
    for (const [scenarioId, seconds] of [
      ["iuno-hybrid", 5.99],
      ["iuno-main-dps", 13.36],
    ] as const) {
      const { p } = run("iuno", { scenarioId, calibration: "reference" });
      expect(p.scenario.id).toBe(scenarioId);
      expect(p.timeline.finalDurationSeconds).toBeCloseTo(seconds);
      expect(p.timeline.measuredDurationSeconds).toBe(0);
    }
    expect(run("iuno").p.timeline.finalDurationSeconds).toBeCloseTo(8.43);
  });
  it("recalibrates estimated windows only and respects real hit offsets in both engines", () => {
    const initial = run("jinhsi", { scenarioId: "jinhsi-loop" }).p;
    const entry = initial.timeline.entries.find(
      (x) => x.hitTimingsSeconds?.length,
    )!;
    const offsets = entry.hitTimingsSeconds!.map((_, i) => 0.12 + i * 0.02);
    const { p, t } = run("jinhsi", {
      scenarioId: "jinhsi-loop",
      calibration: "custom",
      durationSeconds: 13.33,
      measurements: { [entry.stepId]: { durationSeconds: 0.88, offsets } },
    });
    const actual = p.timeline.entries[entry.index];
    expect(actual.hitTimingsSeconds).toEqual(offsets);
    expect(actual.effectiveDurationSeconds).toBeCloseTo(0.88);
    expect(p.timeline.finalDurationSeconds).toBeCloseTo(13.33);
    const hit = t.cycle1.eventLog.find(
      (e) => e.actionId === entry.actionId && e.kind === "action-hit",
    );
    expect(hit?.timestamp).toBeCloseTo(actual.startTimeSeconds + offsets[0]);
    expect(hit?.payload?.estimatedHit).toBeUndefined();
  });
  it("keeps measured contact order and late hits in personal and team on a shared clock", () => {
    const e = run("calcharo", {
      calibration: "combat",
    }).p.timeline.entries.find((v) => v.actionId === "calcharo-hounds-2")!;
    const offsets = [0.25, 0.25, 0.6, 0.6];
    const m = { durationSeconds: 0.4, offsets, allowDelayed: true };
    const { p, t } = run("calcharo", {
      calibration: "combat",
      measurements: { [e.stepId]: m },
    });
    const b = p.timeline.entries[e.index];
    expect(b.hitOrder).toEqual([0, 2, 1, 3]);
    expect(b.hitTimingsSeconds).toEqual(offsets);
    const events = t.cycle1.eventLog
      .filter((v) => v.actionId === e.actionId && v.kind === "action-hit")
      .slice(0, 4);
    expect(events.map((v) => v.hitIndex)).toEqual([0, 2, 1, 3]);
    expect(events[3].timestamp - b.endTimeSeconds).toBeCloseTo(0.2);
  });
  it("rejects invalid measurements and stale custom scripts", () => {
    for (const offsets of [
      [0.5, 0.4],
      [-1, 0.3],
      [0.2, 1.1],
      [0.3],
      [NaN, 0.5],
    ])
      expect(validMeasurement({ durationSeconds: 1, offsets }, 2)).toBe(false);
    expect(
      run("iuno", { customActions: ["calcharo-intro"] }).p.scenario.custom,
    ).toBeUndefined();
  });
  it("preserves multiple intentional emissions from one event at S6", () => {
    const { p } = run("calcharo", {}, 6);
    const ghosts = p.simulation.audits.filter(
      (e) => e.actionId === "calcharo-s6-phantom",
    );
    expect(ghosts).toHaveLength(6);
    expect(new Set(ghosts.map((e) => e.eventId)).size).toBe(6);
    expect(
      run("calcharo").p.simulation.audits.some(
        (e) => e.actionId === "calcharo-s6-phantom",
      ),
    ).toBe(false);
  });
});
