import { describe, it, expect } from "vitest";
import { mainEchoes } from "@/data/lab-catalog";
import { samples } from "@/features/lab/samples";
import {
  calcEchoSource,
  echoWindows,
  echoEnergy,
  fullEchoReturn,
} from "./echo-contacts";
import { prepareTeam, assessTeam } from "./team-lab";
import {
  DEFAULT_LAB_TARGET,
  resolvePersonalLoadout,
  runRotationLab,
} from "./personal-dps-lab";
import { emptyTeam } from "@/storage/team-rotation-storage";
import { buildTheoreticalRotationTimeline } from "./theoretical-rotation";
import { parseLabSettings } from "@/storage/lab-settings";
const sample = (id: string) => samples.find((b) => b.resonatorId === id)!;
describe("Impacts et énergie des Échos", () => {
  it("binds the published frame and energy arrays to the exact number of hits", () => {
    expect(Object.keys(echoWindows)).toHaveLength(41);
    for (const [id, v] of Object.entries(echoWindows)) {
      expect(calcEchoSource(v.calc)).toMatch(/\/echoes\/[a-zA-Z0-9_-]+\.json$/);
      const a = mainEchoes.find((e) => e.action?.id === id)!.action!;
      const count = a.multipliers.reduce((n, g) => n + g.hits, 0);
      expect(echoEnergy(a), id).toHaveLength(count);
      if (v.range) {
        expect(v.hits).toBeUndefined();
        expect(v.range[0]).toBeLessThan(v.range[1]);
      } else {
        expect(v.hits, id).toHaveLength(count);
        expect(v.hits).toEqual([...v.hits!].sort((a, b) => a - b));
      }
    }
    const lucy = resolvePersonalLoadout(sample("lucy")).mainEcho!.action!;
    const rebecca = resolvePersonalLoadout(sample("rebecca")).mainEcho!.action!;
    expect(echoEnergy(lucy)).toEqual([3.8]);
    expect(echoEnergy(rebecca)).toEqual(Array(16).fill(0.23));
    expect(fullEchoReturn(rebecca)).toEqual({
      resonance: 3.68,
      concerto: 0,
      source: "calc",
    });
    expect(fullEchoReturn({ ...rebecca, elementOverride: "physical" })).toEqual(
      { resonance: 2.24, concerto: 0, source: "raw" },
    );
  });
  it("keeps all 11 Grief Rift contacts alive for five seconds after the first one", () => {
    const a = mainEchoes.find((e) => e.name === "Dragon of Dirge")!.action!;
    const p = buildTheoreticalRotationTimeline(
      {
        id: "test",
        name: "test",
        clock: "animation",
        steps: [{ actionId: a.id }],
      },
      [a],
    );
    const offsets = p.entries[0].hitTimingsSeconds!;
    expect(p.finalDurationSeconds).toBeCloseTo(1.8);
    expect(offsets.length).toBe(11);
    expect(offsets[10] - offsets[0]).toBeCloseTo(5);
    expect(echoEnergy(a)).toEqual(Array(11).fill(0.51));
    expect(fullEchoReturn(a)?.resonance).toBe(5.61);
  });
  it("does not charge a second of presence to a summon that runs alongside another action", () => {
    const b = sample("verina");
    const l = resolvePersonalLoadout(b);
    const p = runRotationLab(l, b.finalStats, DEFAULT_LAB_TARGET, undefined, {
      calibration: "animation",
    })!;
    const e = p.timeline.entries.find((v) => v.actionId === "fallacy-blast")!;
    expect(e.effectiveDurationSeconds).toBeLessThan(0.00001);
    expect(e.hitTimingsSeconds).toEqual([0.5]);
    expect(
      p.simulation.eventLog.find(
        (v) => v.kind === "action-hit" && v.actionId === e.actionId,
      )?.timestamp,
    ).toBeCloseTo(e.startTimeSeconds + 0.5);
  });
  it("credits Heron once on impact, then applies its separate flat energy without sharing it", () => {
    const builds = [sample("aalto"), sample("iuno")];
    const t = prepareTeam(
      builds,
      {
        ...emptyTeam,
        mode: "automatic",
        selectedBuildIds: builds.map((b) => b.id),
        actorIds: ["a", "b"],
        startingActorId: "a",
        clock: "combat",
        trackEnergy: true,
        erByActorId: { a: 150, b: 200 },
      },
      {},
    );
    const r = assessTeam(t, DEFAULT_LAB_TARGET)!;
    const transfers = r.cycle1.energyTransfers!.filter(
      (x) => x.actionId === "cast-echo:6000052",
    );
    // The test model's two-piece set adds 10 points of ER.
    expect(transfers[0].er).toBe(160);
    expect(transfers.map((x) => [x.recipient, x.base, x.amount])).toEqual([
      ["a", 4.85, 7.76],
      ["b", 2.425, 4.85],
      ["a", 0, 10],
    ]);
    const hit = r.cycle1.damageEvents.find(
      (x) => x.actionId === "cast-echo:6000052",
    )!;
    expect(transfers.every((v) => v.timestamp === hit.timestamp)).toBe(true);
  });
  it("persists an explicit opt-in for late hits while rejecting unbounded offsets", () => {
    const sample = {
      durationSeconds: 0.5,
      offsets: [0.4, 1.3],
      allowDelayed: true,
    };
    const settings = parseLabSettings(
      JSON.stringify({
        version: 1,
        rotations: {
          r: {
            measurements: {
              current: sample,
              legacy: { ...sample, allowDelayed: undefined },
              invalid: { ...sample, offsets: [121] },
            },
          },
        },
      }),
    );
    expect(settings.rotations.r.measurements).toEqual({ current: sample });
  });
});
