import { describe, expect, it } from "vitest";
import { samples } from "@/features/lab/samples";
import { emptyTeam } from "@/storage/team-rotation-storage";
import { prepareTeam, assessTeam } from "./team-lab";
import { parseTeamRotationDraft } from "./team-rotation-builder";
import {
  DEFAULT_LAB_TARGET as target,
  resolvePersonalLoadout,
  runRotationLab,
} from "./personal-dps-lab";
import { timingAvailability } from "./community-timing";

const sample = (id: string) => samples.find((b) => b.resonatorId === id)!;
function script(...names: string[]) {
  const builds = names.map(sample);
  const draft = {
    ...emptyTeam,
    mode: "automatic" as const,
    clock: "combat" as const,
    trackEnergy: false,
    overlapOutros: true,
    selectedBuildIds: builds.map((b) => b.id),
    actorIds: names,
    startingActorId: names[0]!,
  };
  return { builds, draft };
}
describe("Sorties et impacts hors terrain", () => {
  it.each([
    ["lynae", 22, 100, 52, 164],
    ["phoebe", 8, 528.41, 30, 135],
    ["galbrena", 4, 795, 0, 34],
    ["sigrika", 1, 795, 18, 18],
    ["iuno", 1, 100, 76, 76],
  ] as const)(
    "conserve le total et les coups de %s jusqu’à la fin de la fenêtre",
    (id, hits, total, first, last) => {
      const b = sample(id);
      const kit = resolvePersonalLoadout(b);
      for (const calibration of ["animation", "combat"] as const) {
        const { timeline, simulation } = runRotationLab(
          kit,
          b.finalStats,
          target,
          undefined,
          { calibration },
        )!;
        const exit = timeline.entries.at(-1)!;
        const move = kit.actions.find((a) => a.id === exit.actionId)!;
        expect(
          move.multipliers.reduce((n, g) => n + g.hits * g.percent, 0),
        ).toBeCloseTo(total);
        expect(exit.impactWindow?.outro).toBe(true);
        expect(exit.window).toBeUndefined();
        expect(timingAvailability([exit])).toMatchObject({
          durations: 0,
          impacts: hits,
        });
        const events = simulation.eventLog.filter(
          (e) => e.kind === "action-hit" && e.actionId === move.id,
        );
        expect(events).toHaveLength(hits);
        expect(events[0]!.timestamp - exit.startTimeSeconds).toBeCloseTo(
          first / 60,
        );
        expect(events.at(-1)!.timestamp - exit.startTimeSeconds).toBeCloseTo(
          last / 60,
        );
      }
    },
  );
  it("superpose la sortie sans avancer les coups et conserve les derniers pour le passage suivant", () => {
    const { builds, draft } = script("lynae", "phoebe");
    const strictOrder = prepareTeam(
      builds,
      { ...draft, overlapOutros: false },
      {},
    );
    const baseline = assessTeam(strictOrder, target)!;
    const team = prepareTeam(builds, draft, {});
    const r = assessTeam(team, target)!;
    expect(r.cycle1.partial).toBe(false);
    expect(r.cycle2.partial).toBe(false);
    expect(baseline.dps.durationSeconds! - r.dps.durationSeconds!).toBeCloseTo(
      (164 + 180) / 60,
    );
    const first = r.cycle1.damageEvents.filter(
      (e) => e.actionId === "lab-lynae-proc-outro",
    );
    expect(first).toHaveLength(22);
    expect(
      first.every(
        (e) => e.damageOwnerId === "lynae" && e.scalingOwnerId === "lynae",
      ),
    ).toBe(true);
    const swap = r.cycle1.eventLog.find(
      (e) => e.kind === "switch-out" && e.ownerId === "lynae",
    )!;
    expect(first[0]!.timestamp - swap.timestamp).toBeCloseTo(52 / 60);
    expect(first.at(-1)!.timestamp - swap.timestamp).toBeCloseTo(164 / 60);
    expect(
      r.cycle1.damageEvents.some((e) => e.actionId === "lab-phoebe-proc-outro"),
    ).toBe(false);
    const carried = r.cycle2.damageEvents.filter(
      (e) => e.actionId === "lab-phoebe-proc-outro",
    );
    expect(carried).toHaveLength(8);
    expect(
      carried[0]!.timestamp - r.cycle1.finalState.currentTimeSeconds,
    ).toBeCloseTo(30 / 60);
    expect(
      carried.at(-1)!.timestamp - r.cycle1.finalState.currentTimeSeconds,
    ).toBeCloseTo(135 / 60);
  });
  it("laisse à Camellya la frappe conditionnelle de Twining à l’image 37", () => {
    const { builds, draft } = script("camellya", "sigrika");
    const { cycle1 } = assessTeam(prepareTeam(builds, draft, {}), target)!;
    const hits = cycle1.damageEvents.filter(
      (e) => e.actionId === "lab-camellya-proc-buds",
    );
    const main = cycle1.damageEvents.find(
      (e) => e.actionId === "lab-camellya-proc-outro",
    )!;
    expect(hits).toHaveLength(1);
    expect(hits[0]!.damageOwnerId).toBe("camellya");
    expect(hits[0]!.timestamp - main.timestamp).toBeCloseTo(37 / 60);
  });
  it("préserve les relevés et désactive la superposition en solo et en vérification stricte", () => {
    const { builds, draft } = script("lynae", "phoebe");
    expect(parseTeamRotationDraft(JSON.stringify(draft))?.overlapOutros).toBe(
      true,
    );
    expect(
      parseTeamRotationDraft(JSON.stringify({ ...draft, overlapOutros: 1 })),
    ).toBeUndefined();
    const b = builds[0]!;
    const solo = script("lynae");
    expect(
      prepareTeam(solo.builds, solo.draft, {}).blocks[0]!.overlapSeconds,
    ).toBeUndefined();
    expect(
      prepareTeam(builds, { ...draft, strict: true }, {}).blocks.every(
        (e) => !e.overlapSeconds,
      ),
    ).toBe(true);
    const original = runRotationLab(
      resolvePersonalLoadout(b),
      b.finalStats,
      target,
      undefined,
      { calibration: "combat" },
    )!;
    const exit = original.timeline.entries.at(-1)!;
    const measured = prepareTeam(builds, draft, {
      [b.id]: { measurements: { [exit.stepId]: { durationSeconds: 1.75 } } },
    });
    expect(measured.blocks[0]!.overlapSeconds).toBeUndefined();
    expect(measured.blocks[0]!.transitions!.at(-1)!.duration).toBeCloseTo(1.75);
    expect(measured.blocks[1]!.overlapSeconds).toBeCloseTo(3);
  });
});
