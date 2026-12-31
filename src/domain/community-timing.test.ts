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
import { starterEchoes } from "./echo-starter";
import { equipEchoes } from "./equipped-echo";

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
  it("uses the five points granted at Liberation before the two Hounds Roar chains", () => {
    const r = replay("calcharo", "combat");
    const entries = r.timeline.entries;
    const phase = entries.find((e) => e.actionId === "calcharo-liberation")!;
    const strikes = entries.filter(
      (e) => e.actionId === "calcharo-death-messenger",
    );
    expect(strikes).toHaveLength(3);
    expect(strikes[0]!.startTimeSeconds).toBeCloseTo(phase.endTimeSeconds);
    expect(strikes[2]!.startTimeSeconds - phase.endTimeSeconds).toBeCloseTo(
      644 / 60,
      6,
    );
    const second = entries.find((e) => e.actionId === "calcharo-hounds-2")!;
    expect(second.hitTimingsSeconds!.map((t) => Math.round(t * 60))).toEqual([
      11, 11, 23, 23,
    ]);
    expect(second.hitOrder).toEqual([0, 2, 1, 3]);
    expect(
      r.simulation.audits.filter(
        (e) => e.actionId === "calcharo-death-messenger",
      ),
    ).toHaveLength(27);
    const b = example("calcharo");
    const short = runRotationLab(
      resolvePersonalLoadout(b),
      b.finalStats,
      DEFAULT_LAB_TARGET,
      undefined,
      { scenarioId: "calcharo-two-messengers", calibration: "combat" },
    )!;
    expect(
      short.simulation.audits.filter(
        (e) => e.actionId === "calcharo-death-messenger",
      ),
    ).toHaveLength(18);
  });
  it("keeps the second Windqueller after its seven-second cooldown and inside Qingloong", () => {
    const r = replay("jiyan", "combat");
    const end = r.timeline.entries.find(
      (e) => e.actionId === "kit-jiyan-20",
    )!.endTimeSeconds;
    const actions = r.timeline.entries.filter(
      (e) => e.actionId === "kit-jiyan-15",
    );
    expect(actions).toHaveLength(2);
    expect(actions[1]!.startTimeSeconds - end).toBeCloseTo(9.95, 6);
    expect(
      actions[1]!.startTimeSeconds - actions[0]!.startTimeSeconds,
    ).toBeGreaterThan(7);
    expect(
      r.simulation.audits.filter(
        (e) =>
          e.actionId === "kit-jiyan-15" &&
          e.effectAudit.some(
            (a) =>
              a.ruleId?.startsWith("lab-jiyan-windqueller-") &&
              a.status === "matched",
          ),
      ),
    ).toHaveLength(8);
  });
  it.each([
    ["aalto", "kit-aalto-11", 6, 30, 63],
    ["rebecca", "kit-rebecca-28", 21, 224, 223],
    ["chixia", "kit-chixia-salvo", 30, 173, 172],
    ["jianxin", "kit-jianxin-28", 22, 302, 301],
    ["jianxin", "kit-jianxin-16", 16, 188, 311],
    ["zani", "kit-zani-21", 3, 31, 30],
    ["zani", "kit-zani-22", 5, 78, 69],
    ["zani", "kit-zani-23", 9, 148, 129],
  ] as const)(
    "reads the published frame boundaries of %s %s",
    (slug, id, count, total, last) => {
      const r = replay(slug, "animation");
      const step = r.timeline.entries.find((e) => e.actionId === id)!;
      expect(step.source).toBe("I.R.I.S.");
      expect(step.hitsDocumented).toBe(true);
      expect(step.effectiveDurationSeconds).toBeCloseTo(total / 60, 6);
      expect(step.hitTimingsSeconds).toHaveLength(count);
      expect(step.hitTimingsSeconds![count - 1]).toBeCloseTo(last / 60, 6);
      expect(r.simulation.audits.filter((e) => e.actionId === id)).toHaveLength(
        count,
      );
    },
  );
  it("resolves Sanhua's three creations inside one Detonate without granting extra field time", () => {
    const r = replay("sanhua", "combat");
    const detonate = r.timeline.entries.find(
      (e) => e.actionId === "kit-sanhua-18",
    )!;
    for (const [code, t] of [
      [19, 75],
      [20, 62],
      [21, 75],
    ]) {
      const id = "kit-sanhua-" + code;
      expect(r.timeline.entries.some((e) => e.actionId === id)).toBe(false);
      const hits = r.simulation.audits.filter((e) => e.actionId === id);
      expect(hits).toHaveLength(1);
      expect(hits[0].timestamp - detonate.startTimeSeconds).toBeCloseTo(
        t / 60,
        6,
      );
    }
  });
  it("uses the eight initial contacts and ten extra contacts in the held Blitz", () => {
    const steps = replay("chisa", "animation").timeline.entries.filter((e) =>
      e.actionId?.startsWith("chisa-sawring-blitz-2"),
    );
    expect(steps.map((e) => e.hitTimingsSeconds?.length)).toEqual([8, 10]);
    expect(steps[1]!.endTimeSeconds - steps[0]!.startTimeSeconds).toBeCloseTo(
      84 / 60,
    );
    expect(steps.every((e) => e.hitsDocumented)).toBe(true);
    expect(
      steps[1]!.startTimeSeconds +
        steps[1]!.hitTimingsSeconds![0]! -
        steps[0]!.startTimeSeconds,
    ).toBeCloseTo(45 / 60);
  });
  it("keeps the complete Spotlight and its delayed last hit in the same cast", () => {
    const { entries } = replay("lucilla", "animation").timeline;
    const i = entries.findIndex((e) => e.actionId === "kit-lucilla-8");
    const intro = entries[i]!,
      focus = entries[i + 1]!;
    expect(focus.actionId).toBe("kit-lucilla-10");
    expect(focus.endTimeSeconds - intro.startTimeSeconds).toBeCloseTo(107 / 60);
    expect(
      focus.startTimeSeconds +
        focus.hitTimingsSeconds![3]! -
        intro.startTimeSeconds,
    ).toBeCloseTo(143 / 60);
  });
  it.each(["mornye", "qiuyuan"])(
    "keeps effects triggered by simultaneous damage off the other hits for %s",
    (name) => {
      const b = example(name);
      for (const rank of name === "mornye" ? [1] : [1, 5]) {
        const build =
          name === "mornye"
            ? equipEchoes(
                b,
                starterEchoes("sonata-set:2", "fusion", "attack", "crit-rate"),
              )
            : {
                ...b,
                weapon: { weaponId: "weapon-21020017", level: 90, rank },
              };
        const result = assessTeam(
          prepareTeam(
            [build],
            {
              version: 1,
              mode: "automatic",
              selectedBuildIds: [build.id],
              actorIds: ["a"],
              startingActorId: "a",
              steps: [],
              clock: "combat",
              trackEnergy: true,
            },
            {},
          ),
          DEFAULT_LAB_TARGET,
        )!;
        const solo = runRotationLab(
          resolvePersonalLoadout(build),
          build.finalStats,
          DEFAULT_LAB_TARGET,
          undefined,
          { calibration: "combat" },
        )!;
        expect(result.dps.totalExpectedDamage).toBeCloseTo(
          solo.simulation.personalDamage.expected,
          6,
        );
        const actionId =
          name === "mornye"
            ? "precise-mornye-attr-1209017"
            : "precise-qiuyuan-attr-1308026";
        const events = result.cycle1.eventLog.filter(
          (e) =>
            e.actionId === actionId &&
            ["action-hit", "damage-dealt"].includes(e.kind),
        );
        const frame = events.find(
          (e) =>
            events.filter(
              (v) => v.kind === "action-hit" && v.timestamp === e.timestamp,
            ).length === 2,
        )!;
        expect(
          events
            .filter((e) => e.timestamp === frame.timestamp)
            .map((e) => e.kind),
        ).toEqual(["action-hit", "action-hit", "damage-dealt", "damage-dealt"]);
      }
    },
  );
  it("binds only coherent animation rows and chronological hit permutations", () => {
    const all: AnimationRow[] = [
      ...Object.values(records.actions),
      ...records.groups.flatMap<AnimationRow>((g) => g.parts),
    ];
    for (const g of records.groups)
      expect(g.actions.length).toBe(g.parts.length);
    for (const r of all) {
      const length = "frames" in r ? r.frames : r.seconds;
      if ("sim" in r) expect(["nextAtt", "skillEnd"]).toContain(r.marker);
      else if ("iris" in r) expect(r.iris).toMatch(/^\d{4}$/);
      else if ("calc" in r) expect(r.calc).toMatch(/^[a-zA-Z0-9_-]+$/);
      else expect(r.lab).toMatch(/^[a-z0-9-]+$/);
      if (r.outro) {
        expect(length).toBeGreaterThanOrEqual(0);
        expect(r.hits?.length).toBeGreaterThan(0);
        expect(
          Math.max(...(r.hits ?? []), ...Object.values(r.children ?? {})),
        ).toBeGreaterThan(0);
      } else expect(length).toBeGreaterThan(0);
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
