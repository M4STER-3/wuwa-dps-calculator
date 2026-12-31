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
import { negativeStatusLevelConstant } from "./negative-status-damage";
import { HIYUKI, HIYUKI_GLACIO_BITE_STATUS } from "@/data/precise-dps-hiyuki";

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

describe("Status applications and recipient ownership", () => {
  it("Lucy and Rebecca apply one Hack per eligible hit sequence, with a separate weapon and S2 bonus", () => {
    const r = party(
      [
        ["rebecca", 2],
        ["lucy", 0],
        ["jiyan", 0],
      ],
      [
        act("rebecca", 35),
        act("rebecca", 1),
        swap("lucy"),
        act("lucy", 1),
        act("lucy", 24),
        act("lucy", 17),
        swap("jiyan"),
        act("jiyan", 21),
      ],
    );
    const boost = "lab-rebecca-edgerunner-1";
    const won = r.damageEvents.filter((e) =>
      e.effectAudit.some((a) => a.ruleId === boost && a.status === "matched"),
    );
    expect(won.some((e) => e.actionId === "kit-rebecca-1")).toBe(true);
    expect(won.some((e) => e.actionId === "kit-lucy-1")).toBe(false);
    expect(won.some((e) => e.actionId === "kit-lucy-17")).toBe(true);
    expect(won.some((e) => e.actionId === "kit-jiyan-21")).toBe(false);
    const attack = r.damageEvents.find((e) => e.actionId === "kit-lucy-17")!;
    expect(
      attack.effectAudit.find((a) => a.ruleId === "lab-rebecca-overlimit-0")
        ?.contributions[0].value,
    ).toBe(35);
    expect(
      attack.effectAudit.some(
        (a) =>
          a.ruleId === "equip-weapon-21030056-hack-0" && a.status === "matched",
      ),
    ).toBe(true);
  });
  it("builds up Overlimit for another recipient and discards it on swap", () => {
    const r = party(
      [
        ["rebecca", 0],
        ["jiyan", 0],
      ],
      [
        swap("jiyan"),
        wait(2),
        act("jiyan", 21),
        swap("rebecca"),
        wait(2),
        swap("jiyan"),
        act("jiyan", 21),
      ],
    );
    const attacks = r.damageEvents.filter((e) => e.actionId === "kit-jiyan-21");
    const amount = (event: (typeof attacks)[number]) =>
      event.effectAudit.find(
        (a) => a.ruleId === "lab-rebecca-overlimit-0" && a.status === "matched",
      )?.contributions[0]?.value;
    expect(attacks.length).toBeGreaterThan(1);
    expect(amount(attacks[0])).toBe(5);
    expect(amount(attacks.at(-1)!)).toBe(0);
  });
  it("preserves Lucy's programme only until a boosted recipient leaves", () => {
    const r = party(
      [
        ["lucy", 4],
        ["rebecca", 0],
        ["jiyan", 0],
      ],
      [
        swap("rebecca"),
        act("rebecca", 35),
        act("rebecca", 1),
        swap("jiyan"),
        wait(2),
        swap("rebecca"),
        act("rebecca", 26),
        act("rebecca", 1),
      ],
    );
    const list = r.damageEvents.filter((e) => e.actionId === "kit-rebecca-1");
    const active = list.map((e) =>
      e.effectAudit.some(
        (a) =>
          a.effectId === "lab-lucy-countermeasure" && a.status === "matched",
      ),
    );
    expect(active[0]).toBe(true);
    expect(active.at(-1)).toBe(false);
  });
  it("refreshes Luuk's attack through his own active hits", () => {
    const r = party(
      [["luuk-herssen", 0]],
      [act("luuk-herssen", 14), act("luuk-herssen", 1)],
    );
    expect(
      r.stateTransitions.some(
        (t) => t.kind === "apply-status" && t.detail === "tune-strain-shifting",
      ),
    ).toBe(true);
    expect(
      r.stateTransitions.some(
        (t) =>
          t.detail === "lab-luuk-herssen-tune" && t.kind === "effect-activated",
      ),
    ).toBe(true);
  });
});
describe("Shared negative status timing", () => {
  it("maintains Frazzle through Shimmer and resumes decay without restarting the shared timer", () => {
    const r = party(
      [
        ["rover-spectro", 0],
        ["sanhua", 0],
      ],
      [act("rover-spectro", 20), swap("sanhua"), wait(16)],
    );
    const applied = r.stateTransitions.filter(
      (t) => t.kind === "apply-status" && t.detail === "spectro-frazzle",
    );
    expect(applied).toHaveLength(2);
    expect(applied[0]!.timestamp).toBeLessThan(applied[1]!.timestamp);
    const ticks = r.damageEvents.filter(
      (e) => e.actionId === "status-spectro-frazzle",
    );
    expect(
      ticks.map((e) => ("stacks" in e.damage ? e.damage.stacks : null)),
    ).toEqual([2, 2, 2, 1]);
    ticks.forEach((v, i) =>
      expect(v.timestamp - applied[0]!.timestamp).toBeCloseTo((i + 1) * 3),
    );
    expect(
      r.finalState.targetsById.target.statuses["spectro-frazzle"],
    ).toBeUndefined();
  });
  it("extends only the next interval once Silent Prayer has seen a Frazzle tick", () => {
    const r = party(
      [
        ["phoebe", 0],
        ["rover-spectro", 0],
      ],
      [
        act("phoebe", 31),
        swap("rover-spectro"),
        wait(5),
        act("rover-spectro", 15),
        wait(12),
      ],
    );
    const ticks = r.damageEvents.filter(
      (e) => e.actionId === "status-spectro-frazzle",
    );
    const latest = r.stateTransitions
      .filter(
        (t) => t.kind === "apply-status" && t.detail === "spectro-frazzle",
      )
      .at(-1)!;
    expect(ticks[1]!.timestamp - latest.timestamp).toBeCloseTo(3);
    expect(ticks[2]!.timestamp - ticks[1]!.timestamp).toBeCloseTo(4.5);
  });
  it("grants Buling four Intro stacks only once per ten seconds and six more at S5", () => {
    for (const sequence of [4, 5] as const) {
      const r = party(
        [["buling", sequence]],
        [act("buling", 28), act("buling", 28), act("buling", 23)],
      );
      expect(
        r.finalState.targetsById.target.statuses["electro-flare"]?.stacks,
      ).toBe(sequence === 5 ? 10 : 4);
    }
  });
  it("applies Decipher at the ninth contact of Overshock", () => {
    const r = party([["rover-electro", 0]], [act("rover-electro", 22, 2)]);
    const hits = r.damageEvents.filter(
      (e) => e.actionId === "kit-rover-electro-22",
    );
    expect(hits.length).toBe(9);
    expect(
      r.stateTransitions.find(
        (t) => t.detail === "electro-flare" && t.kind === "apply-status",
      )!.timestamp,
    ).toBeCloseTo(hits.at(-1)!.timestamp);
  });
  it("selects exact level constants even immediately before a promotion", () => {
    expect(negativeStatusLevelConstant(1)).toBe(11);
    expect(negativeStatusLevelConstant(79)).toBe(1905);
    expect(negativeStatusLevelConstant(89)).toBe(3507);
    expect(negativeStatusLevelConstant(90)).toBe(3674);
    expect(negativeStatusLevelConstant(0)).toBeUndefined();
    for (let i = 1; i <= 90; i++)
      expect(negativeStatusLevelConstant(i)).toBeGreaterThan(0);
  });
  it("continues a single timer at its original time and transfers the tick to the last applier", () => {
    const r = party(
      [
        ["rover-spectro", 0],
        ["phoebe", 0],
      ],
      [
        act("rover-spectro", 15),
        wait(1),
        swap("phoebe"),
        act("phoebe", 30),
        wait(6),
      ],
    );
    const ticks = r.damageEvents.filter(
      (e) => e.actionId === "status-spectro-frazzle",
    );
    const applied = r.stateTransitions.find(
      (t) => t.kind === "apply-status" && t.detail === "spectro-frazzle",
    )!;
    expect(ticks).toHaveLength(2);
    expect(ticks[0].timestamp).toBeCloseTo(applied.timestamp + 3);
    expect(ticks[1].timestamp).toBeCloseTo(applied.timestamp + 6);
    expect(ticks.map((t) => t.damageOwnerId)).toEqual([
      "team-build-phoebe",
      "team-build-phoebe",
    ]);
    expect(
      ticks.map((e) => ("stacks" in e.damage ? e.damage.stacks : null)),
    ).toEqual([7, 6]);
  });
  it("does not grant a periodic hit after the last stack has been consumed", () => {
    const r = party([["phoebe", 0]], [act("phoebe", 30), wait(13)]);
    const ticks = r.damageEvents.filter(
      (e) => e.actionId === "status-spectro-frazzle",
    );
    expect(ticks).toHaveLength(1);
    expect(ticks[0].damage).toMatchObject({
      stacks: 1,
      motionValueBasisPoints: 3000,
      effectiveCritRate: 0,
    });
  });
  it("triggers one Chafe per confirmed application, not per hit", () => {
    const r = party([["suisui", 0]], [act("suisui", 601), act("suisui", 704)]);
    const hits = r.damageEvents.filter(
      (e) => e.actionId === "status-glacio-chafe",
    );
    expect(
      hits.map((e) => ("stacks" in e.damage ? e.damage.stacks : null)),
    ).toEqual([1, 2]);
  });
  it("keeps Electro Flare damage and halves the remaining stacks on each pulse", () => {
    const r = party(
      [["rover-electro", 0]],
      [act("rover-electro", 22), wait(12)],
    );
    const hits = r.damageEvents.filter(
      (e) => e.actionId === "status-electro-flare",
    );
    expect(
      hits.map((e) => ("stacks" in e.damage ? e.damage.stacks : null)),
    ).toEqual([10, 5]);
  });
});
describe("Status-dependent rotations", () => {
  it("uses the current ceiling, records each converted stack and consumes ten for Frostbind", () => {
    const r = party(
      [
        ["suisui", 0],
        ["hiyuki", 0],
      ],
      [
        act("suisui", 0),
        act("suisui", 601),
        act("suisui", 704),
        swap("hiyuki"),
        act("hiyuki", HIYUKI.intro),
        act("hiyuki", HIYUKI.presentBasic3),
        act("hiyuki", HIYUKI.inwardVision),
      ],
    );
    const bites = r.damageEvents.filter(
      (e) => e.actionId === HIYUKI.glacioBiteStatusAction,
    );
    expect(bites).toHaveLength(8);
    expect(bites[0]!.triggeringActorId).toBe("team-build-suisui");
    expect(bites[0]!.damageOwnerId).toBe("team-build-hiyuki");
    expect(bites[0]!.damage).toMatchObject({
      stacks: 1,
      scalingLimit: 10,
      motionValueBasisPoints: 20377,
    });
    expect(bites[1]!.damage).toMatchObject({
      stacks: 2,
      scalingLimit: 13,
      motionValueBasisPoints: 40753,
    });
    expect(bites.at(-1)!.damage).toMatchObject({ stacks: 8, scalingLimit: 13 });
    expect(
      r.damageEvents.some((e) => e.actionId === "status-glacio-chafe"),
    ).toBe(false);
    const extra = r.damageEvents.filter(
      (e) => e.actionId === HIYUKI.fineSnowBiteAction,
    );
    expect(extra).toHaveLength(6);
    expect(extra[0]!.damage).toMatchObject({
      motionValueBasisPoints: 10200,
      multiplierIncreasePercent: 0,
    });
    expect(
      r.finalState.targetsById.target.statuses[HIYUKI_GLACIO_BITE_STATUS]
        ?.stacks,
    ).toBe(8);
  });
  it("preserves stacks above ten after Frostbind and does not grant an off-field Fine Snow", () => {
    const r = party(
      [
        ["suisui", 0],
        ["hiyuki", 0],
      ],
      [
        act("suisui", 0),
        act("suisui", 601),
        ...Array.from({ length: 6 }, () => act("suisui", 704)),
        swap("hiyuki"),
        act("hiyuki", HIYUKI.inwardVision),
      ],
    );
    expect(
      r.damageEvents.filter(
        (e) => e.actionId === HIYUKI.glacioBiteStatusAction,
      ),
    ).toHaveLength(11);
    expect(
      r.damageEvents.filter((e) => e.actionId === HIYUKI.fineSnowBiteAction),
    ).toHaveLength(4);
    expect(
      r.finalState.targetsById.target.statuses[HIYUKI_GLACIO_BITE_STATUS]
        ?.stacks,
    ).toBe(1);
  });
  it("requires two Snow Rust to add Fine Snow and upgrades it at S3 on each new stack", () => {
    for (const sequence of [0, 2, 3, 6] as const) {
      const simulation = solo("hiyuki", sequence, {
        scenarioId: "hiyuki-opener",
        calibration: "combat",
      });
      const base = simulation.audits.filter(
        (e) => e.actionId === HIYUKI.glacioBiteStatusAction,
      );
      const extra = simulation.audits.filter(
        (e) => e.actionId === HIYUKI.fineSnowBiteAction,
      );
      expect(base.length).toBe(17);
      expect(extra).toHaveLength(sequence >= 3 ? 17 : 0);
      for (const e of extra)
        expect(e.damage).toMatchObject({
          motionValueBasisPoints: 10200,
          multiplierIncreasePercent: 488,
        });
    }
  });
  it("applies the S6 bonus to converted hits with three independent stacks of Snow Rust", () => {
    const r = party(
      [
        ["suisui", 0],
        ["hiyuki", 6],
      ],
      [
        act("suisui", 601),
        swap("hiyuki"),
        act("hiyuki", HIYUKI.intro),
        act("hiyuki", HIYUKI.presentBasic3),
      ],
    );
    const last = r.damageEvents
      .filter((e) => e.actionId === HIYUKI.glacioBiteStatusAction)
      .at(-1)!;
    expect(last.damage).toMatchObject({ totalDamageBonusPercent: 25 });
  });
  it("immediately converts Frazzle to Heliacal Ember without leaving periodic damage in the queue", () => {
    const r = party(
      [
        ["rover-spectro", 0],
        ["zani", 0],
      ],
      [act("rover-spectro", 15), swap("zani"), act("zani", 13), wait(4)],
    );
    const ticks = r.damageEvents.filter(
      (e) => e.actionId === "status-spectro-frazzle",
    );
    expect(ticks).toHaveLength(1);
    expect(ticks[0]).toMatchObject({
      damageOwnerId: "team-build-rover-spectro",
      damage: { stacks: 6 },
    });
    const s = Object.values(r.finalState.targetsById)[0].statuses;
    expect(s["heliacal-ember"].stacks).toBe(7);
    expect(s["spectro-frazzle"]).toBeUndefined();
  });
  it("resolves Blazing Justice on Zani's dual-type strikes, but not on unrelated hits", () => {
    const r = solo("zani");
    const affected = r.audits.filter((e) =>
      e.effectAudit.some(
        (a) =>
          a.ruleId === "equip-weapon-21040036-frazzle-0" &&
          a.status === "matched",
      ),
    );
    expect(affected.some((e) => e.actionId === "kit-zani-13")).toBe(true);
    expect(
      affected.every((e) =>
        [
          "kit-zani-13",
          "kit-zani-14",
          "kit-zani-21",
          "kit-zani-22",
          "kit-zani-23",
          "kit-zani-25",
          "lab-zani-proc-outro",
        ].includes(e.actionId),
      ),
    ).toBe(true);
  });
  it("carries Aero Erosion between allies, lets Fleurdelys spend it, and clears the pool on the last hit", () => {
    const r = party(
      [
        ["ciaccona", 0],
        ["cartethyia", 0],
      ],
      [
        act("ciaccona", "roster-ciaccona-attr-1407024"),
        swap("cartethyia"),
        act("cartethyia", "roster-cartethyia-attr-1409006"),
        act("cartethyia", "roster-cartethyia-attr-1409016"),
        act("cartethyia", "roster-cartethyia-attr-1409027"),
        wait(5),
      ],
    );
    const ticks = r.damageEvents.filter(
      (e) => e.actionId === "status-aero-erosion",
    );
    expect(ticks).toHaveLength(1);
    expect(ticks[0].damage).toMatchObject({
      stacks: 3,
      damageAmplificationPercent: 100,
    });
    expect(
      Object.values(r.finalState.targetsById)[0].statuses["aero-erosion"],
    ).toBeUndefined();
  });
  it("grants one Snow Rust per distinct ally and converts the Glacio Chafe stacks", () => {
    const r = party(
      [
        ["suisui", 0],
        ["lucilla", 0],
        ["hiyuki", 0],
      ],
      [
        act("suisui", 601),
        act("suisui", 704),
        swap("lucilla"),
        act("lucilla", 24),
      ],
    );
    expect(
      r.finalState.activeEffects.find(
        (e) => e.definition.id === "precise-hiyuki-fine-snow",
      )?.stacks,
    ).toBe(2);
    expect(
      Object.values(Object.values(r.finalState.targetsById)[0].statuses).find(
        (s) => s.definition.id === "precise-hiyuki-glacio-bite-status",
      )?.stacks,
    ).toBe(3);
  });
  it("uses Xuanling's target pool for Havoc Bane, including the S3 increase in capacity", () => {
    const id = "yangyang-xuanling";
    const r = party([[id, 3]], [act(id, 21), act(id, 20), act(id, 5)]);
    const hit = r.damageEvents.find((e) => e.actionId === "kit-" + id + "-5")!;
    expect(hit.damage).toMatchObject({ defenseReduction: 0.12 });
  });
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
