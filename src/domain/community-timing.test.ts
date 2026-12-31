import { describe, expect, it } from "vitest";
import records from "@/data/action-windows.json";
import { samples } from "@/features/lab/samples";
import { rotationAudit, coverage } from "./rotation-audit";
import {
  DEFAULT_LAB_TARGET,
  resolvePersonalLoadout,
  runRotationLab,
} from "./personal-dps-lab";
import { type ActionClock, type AnimationRow } from "./community-timing";
import { prepareTeam, assessTeam } from "./team-lab";
import { parseTeamRotationDraft } from "./team-rotation-builder";
import { buildTheoreticalRotationTimeline } from "./theoretical-rotation";
import { parseLabSettings } from "@/storage/lab-settings";

const example = (name: string) => samples.find((b) => b.resonatorId === name)!;
function replay(name: string, calibration: ActionClock) {
  const b = example(name);
  return runRotationLab(
    resolvePersonalLoadout(b),
    b.finalStats,
    DEFAULT_LAB_TARGET,
    undefined,
    { calibration },
  )!;
}

describe("Public animation references", () => {
  it("binds only coherent animation rows and chronological hit permutations", () => {
    const all: AnimationRow[] = [
      ...Object.values(records.actions),
      ...records.groups.flatMap((g) => g.parts),
    ];
    for (const g of records.groups)
      expect(g.actions.length).toBe(g.parts.length);
    for (const r of all) {
      const length = "lab" in r ? r.frames : r.seconds;
      if ("sim" in r) expect(["nextAtt", "skillEnd"]).toContain(r.marker);
      else expect(r.lab).toMatch(/^[a-z0-9-]+$/);
      expect(length).toBeGreaterThan(0);
      expect((r.from ?? 0) + (r.stop ?? 0)).toBeLessThanOrEqual(length);
      if (r.order)
        expect([...r.order].sort((a, b) => a - b)).toEqual(
          r.hits?.map((_, i) => i),
        );
      for (const [j, t] of (r.hits ?? []).entries())
        expect(t).toBeGreaterThanOrEqual(r.hits?.[j - 1] ?? 0);
    }
  });
  it("reports duration and hit coverage separately and excludes Echoes and transitions", () => {
    const rows = rotationAudit(samples);
    const report = coverage(rows);
    expect(report.sourced).toBe(report.actors);
    expect(report.actors).toBeGreaterThanOrEqual(56);
    expect(report.variants).toBeGreaterThanOrEqual(72);
    expect(report.casts).toBeLessThan(report.steps);
    expect(report.hits).toBeGreaterThan(report.impacts);
    expect(report.impacts).toBeGreaterThanOrEqual(2380);
    expect(report.durations).toBeGreaterThanOrEqual(767);
    for (const row of rows) {
      expect(row.combat).toBeGreaterThan(0);
      expect(row.animation - row.combat).toBeCloseTo(row.freeze, 4);
    }
  });
  it("preserves the original 60 fps panel and a separate challenge timer", () => {
    const p = replay("verina", "animation").timeline;
    const hit = p.entries.find(
      (e) => e.actionId === "verina-botany-experiment",
    )!;
    expect(hit.hitTimingsSeconds).toEqual([24 / 60, 27 / 60, 30 / 60, 45 / 60]);
    expect(hit.effectiveDurationSeconds).toBeCloseTo(65 / 60);
    expect(hit.hitsMeasured).toBeUndefined();
    expect(hit.hitsDocumented).toBe(true);
    const c = replay("verina", "combat").timeline;
    expect(c.frozenSeconds).toBeCloseTo(106 / 60);
    expect(c.finalDurationSeconds).toBeCloseTo(
      p.finalDurationSeconds - 106 / 60,
    );
    expect(p.measuredDurationSeconds).toBe(0);
    expect(c.calibrationFactor).toBeNull();
  });
  it("counts a nine-hit chained Liberation only once and keeps real talent order", () => {
    const aug = replay("augusta", "animation").timeline;
    const phases = aug.entries.filter(
      (e) => e.actionId?.endsWith("1306029") || e.actionId?.endsWith("1306030"),
    );
    expect(phases.length).toBe(10);
    expect(
      phases.reduce((v, e) => v + e.effectiveDurationSeconds, 0),
    ).toBeCloseTo(503 / 60);
    const mech = replay("aemeath", "animation");
    const action = mech.timeline.entries.find(
      (e) => e.actionId === "mech-basic-3",
    )!;
    expect(action.hitOrder).toEqual([7, 0, 1, 2, 3, 4, 5, 6]);
    const hit = mech.simulation.eventLog.find(
      (e) => e.actionId === "mech-basic-3" && e.kind === "action-hit",
    )!;
    expect(hit.hitIndex).toBe(7);
  });
  it("keeps a measured action fixed, avoids infinite DPS and rejects stale options", () => {
    const { scenario, timeline } = replay("verina", "combat");
    const e = timeline.entries.find(
      (e) => e.actionId === "verina-botany-experiment",
    )!;
    const kit = resolvePersonalLoadout(example("verina"));
    const ret = buildTheoreticalRotationTimeline(
      {
        ...scenario.rotation,
        clock: "combat",
        measurements: {
          [e.stepId]: { durationSeconds: 1.04, offsets: [0, 0.2, 0.3, 0.5] },
        },
      },
      kit.actions,
    );
    expect(ret.entries[e.index]!.window).toBeUndefined();
    expect(ret.entries[e.index]!.effectiveDurationSeconds).toBeCloseTo(1.04);
    expect(ret.entries[e.index]!.hitTimingsSeconds).toEqual([0, 0.2, 0.3, 0.5]);
    const chisa = resolvePersonalLoadout(example("chisa"));
    const only = buildTheoreticalRotationTimeline(
      {
        id: "only",
        name: "only",
        clock: "combat",
        steps: [{ actionId: "chisa-moment-of-nihility" }],
      },
      chisa.actions,
    );
    expect(only.clock).toBe("animation");
    expect(only.diagnostics[0]?.code).toBe("frozen-rotation");
    expect(
      parseLabSettings(
        JSON.stringify({
          version: 1,
          rotations: { test: { calibration: "combat" } },
        }),
      ).rotations.test?.calibration,
    ).toBe("combat");
  });
  it.each([
    "verina",
    "aemeath",
    "ciaccona",
    "sanhua",
    "sigrika",
    "rebecca",
    "rover-electro",
    "zani",
    "hiyuki",
    "rover-havoc",
    "mornye",
    "lynae",
    "jiyan",
    "calcharo",
  ])(
    "matches prior casts, same-frame impacts and delayed hits for %s",
    (name) => {
      for (const clock of ["combat", "animation"] as const) {
        const b = { ...example(name), sequence: 6 as const };
        const draft = {
          version: 1 as const,
          selectedBuildIds: [b.id],
          actorIds: ["a"],
          startingActorId: "a",
          steps: [],
          clock,
        };
        expect(parseTeamRotationDraft(JSON.stringify(draft))).toEqual(draft);
        const solo = runRotationLab(
          resolvePersonalLoadout(b),
          b.finalStats,
          DEFAULT_LAB_TARGET,
          undefined,
          { calibration: clock },
        )!;
        const team = assessTeam(
          prepareTeam([b], draft, {}),
          DEFAULT_LAB_TARGET,
        )!;
        expect(team.dps.durationSeconds).toBeCloseTo(
          solo.timeline.finalDurationSeconds,
          6,
        );
        expect(team.dps.totalExpectedDamage).toBeCloseTo(
          solo.simulation.personalDamage.expected,
          4,
        );
        expect(team.cycle1.diagnostics).toEqual([]);
      }
    },
  );
});
