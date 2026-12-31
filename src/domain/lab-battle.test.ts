import { describe, it, expect } from "vitest";
import * as db from "@/data/lab-catalog";
import { createBuildFromPreset } from "./character-box";
import { buildTeamActorInputs } from "./team-rotation-builder";
import { simulateTeam, type TeamRotationStep } from "./team-engine";
import {
  DEFAULT_LAB_TARGET,
  resolvePersonalLoadout,
  runRotationLab,
} from "./personal-dps-lab";
import type { Sequence } from "./models";
import type { RotationOptions } from "./personal-rotation-selection";

const build = (id: string, sequence: Sequence = 0) => ({
  ...createBuildFromPreset(
    db.presets.find((x) => x.resonatorId === id)!,
    { id, now: "2026-12-31T12:00:00Z" },
  ),
  sequence,
});
function solo(
  id: string,
  sequence: Sequence = 0,
  options?: RotationOptions,
  target = DEFAULT_LAB_TARGET,
) {
  const b = build(id, sequence);
  return runRotationLab(
    resolvePersonalLoadout(b),
    b.finalStats,
    target,
    undefined,
    options,
  )!.simulation;
}
function party(
  list: [string, Sequence][],
  steps: TeamRotationStep[],
  strict = false,
) {
  const { actors, diagnostics } = buildTeamActorInputs(
    list.map(([id, s]) => build(id, s)),
    db,
  );
  expect(diagnostics).toEqual([]);
  const r = simulateTeam({
    actors,
    activeActorId: actors[0].actorId,
    steps,
    target: DEFAULT_LAB_TARGET,
    handoffPolicy: strict ? "resources" : "scripted",
    timingPolicy: "theoretical",
  });
  expect(r.diagnostics).toEqual([]);
  return r;
}
const swap = (id: string): TeamRotationStep => ({
  kind: "switch",
  toActorId: "team-build-" + id,
});
const wait = (seconds: number): TeamRotationStep => ({ kind: "wait", seconds });
const act = (
  id: string,
  code: number | string,
  duration = 0.1,
): TeamRotationStep => ({
  kind: "action",
  actorId: "team-build-" + id,
  actionId: typeof code === "number" ? "kit-" + id + "-" + code : code,
  durationOverrideSeconds: duration,
});

describe("Live catalog handoffs", () => {
  it("binds Iuno's heavy amplification to the next active slot only", () => {
    const roster: [string, Sequence][] = [
      ["iuno", 0],
      ["jiyan", 0],
      ["mortefi", 6],
    ];
    const steps = [
      swap("jiyan"),
      act("jiyan", 1),
      act("jiyan", 21),
      swap("mortefi"),
      act("mortefi", 5),
      wait(1),
      swap("jiyan"),
      act("jiyan", 21),
    ];
    const rows = party(roster, steps).damageEvents;
    const boosted = rows.filter((e) =>
      e.effectAudit.some(
        (r) =>
          r.ruleId === "iuno-outro-heavy-amplification" &&
          r.status === "matched",
      ),
    );
    expect(boosted.length).toBeGreaterThan(0);
    expect(
      boosted.every((e) => e.actionId === "kit-jiyan-21" && e.timestamp < 0.21),
    ).toBe(true);
    expect(
      party(roster, steps, true).damageEvents.some((e) =>
        e.effectAudit.some(
          (r) =>
            r.ruleId === "iuno-outro-heavy-amplification" &&
            r.status === "matched",
        ),
      ),
    ).toBe(false);
  });
  it("fires two, never four, coordinated shots per heavy trigger with one shared ICD and finite lifetime", () => {
    const run = (s: Sequence) =>
      party(
        [
          ["mortefi", s],
          ["jiyan", 0],
        ],
        [
          act("mortefi", 13),
          swap("jiyan"),
          act("jiyan", 21),
          act("jiyan", 22),
          wait(0.4),
          act("jiyan", 21),
          wait(10),
          act("jiyan", 21),
          wait(7),
          act("jiyan", 21),
        ],
      ).damageEvents.filter((e) => e.actionId === "kit-mortefi-14");
    const short = run(0),
      long = run(4);
    expect(short).toHaveLength(4);
    expect(long).toHaveLength(6);
    expect(short[0].timestamp).toBe(short[1].timestamp);
    expect(short[2].timestamp - short[0].timestamp).toBeGreaterThanOrEqual(
      0.35,
    );
    expect(
      long.every(
        (x) =>
          x.triggeringActorId === "team-build-jiyan" &&
          x.damageOwnerId === "team-build-mortefi" &&
          x.scalingOwnerId === "team-build-mortefi",
      ),
    ).toBe(true);
  });
  it("upgrades the Shorekeeper field once per Intro using her own ER", () => {
    const r = party(
      [
        ["shorekeeper", 0],
        ["sanhua", 0],
        ["jiyan", 0],
      ],
      [
        act("shorekeeper", "precise-shorekeeper-end-loop"),
        swap("sanhua"),
        act("sanhua", 26),
        swap("jiyan"),
        act("jiyan", 18),
        wait(30),
        act("jiyan", 1),
      ],
    );
    const first = r.damageEvents.find((e) => e.actionId === "kit-sanhua-26")!,
      next = r.damageEvents.find((e) => e.actionId === "kit-jiyan-18")!,
      late = r.damageEvents.at(-1)!;
    expect(first.scalingStats.critRate).toBeCloseTo(
      build("sanhua").finalStats.critRate + 12.5,
    );
    expect(first.scalingStats.critDamage).toBeCloseTo(
      build("sanhua").finalStats.critDamage,
    );
    expect(next.scalingStats.critDamage).toBeCloseTo(
      build("jiyan").finalStats.critDamage + 25,
    );
    expect(late.scalingStats.critRate).toBeCloseTo(
      build("jiyan").finalStats.critRate,
    );
  });
  it("lets a periodic attack cross handoffs without charging the entire tail to personal field time", () => {
    const soloBaizhi = solo("baizhi");
    expect(soloBaizhi.perAction["kit-baizhi-14"]).toBeUndefined();
    const r = party(
      [
        ["baizhi", 4],
        ["jiyan", 0],
      ],
      [act("baizhi", 13), swap("jiyan"), wait(16)],
    );
    expect(
      r.damageEvents
        .filter((e) => e.actionId === "kit-baizhi-14")
        .map((e) => Number(e.timestamp.toFixed(2))),
    ).toEqual([2.6, 5.1, 7.6, 10.1, 12.6, 15.1]);
  });
  it("gives no free spirits to Zhezhi without a qualifying allied hit", () => {
    const action = act("zhezhi", 0);
    const hits = (extra: TeamRotationStep[]) =>
      party(
        [
          ["zhezhi", 5],
          ["sanhua", 0],
        ],
        [action, swap("sanhua"), ...extra, wait(5)],
      ).damageEvents.filter((e) => e.actionId === "kit-zhezhi-14");
    expect(hits([])).toHaveLength(0);
    expect(hits([act("sanhua", 1)])).toHaveLength(3);
  });
  it("uses a strict under-70% boundary and an explicit fixed target HP", () => {
    const test = (hp: number) =>
      solo("sanhua", 3, undefined, { ...DEFAULT_LAB_TARGET, targetHpRatio: hp })
        .personalDamage.expected;
    expect(test(0.7)).toBe(test(1));
    expect(test(0.699)).toBeGreaterThan(test(0.7));
  });
  it("keeps Electro Rover's alternate damage elements distinct", () => {
    const r = solo("rover-electro", 0, {
      scenarioId: "script-rover-electro-apex",
    });
    for (const [suffix, element] of [
      [35, "spectro"],
      [29, "havoc"],
      [39, "aero"],
      [22, "electro"],
    ] as const) {
      const item = r.audits.find(
        (e) => e.actionId === "kit-rover-electro-" + suffix,
      )!;
      expect(item.damage).toMatchObject({ element });
    }
  });
});
