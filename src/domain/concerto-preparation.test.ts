import { describe, expect, it } from "vitest";
import { teamExamples } from "@/data/team-examples";
import { samples } from "@/features/lab/samples";
import { prepareExample } from "./team-examples";
import { prepareTeam, assessTeam } from "./team-lab";
import { parseTeamRotationDraft } from "./team-rotation-builder";
import { DEFAULT_LAB_TARGET as target } from "./personal-dps-lab";
import { replayWithEchoes } from "./recharge-gear";
import { relayCounts } from "./concerto-preparation";
import { energyBalance } from "./energy-model";

function example(id: string) {
  const { builds, draft } = prepareExample(
    teamExamples.find((t) => t.id === id)!,
    samples,
  )!;
  const extended = { ...draft, prepareHandoffs: true };
  return {
    builds,
    draft,
    extended,
    original: prepareTeam(builds, draft, {}),
    team: prepareTeam(builds, extended, {}),
  };
}
describe("Préparation du Concerto", () => {
  it("termine les chaînes avant de rechercher la recharge pour Yuanwu et Jinhsi", () => {
    const { extended, builds } = example("yuanwu");
    const team = prepareTeam(builds, { ...extended, finishChains: true }, {});
    expect(team.blocks.map((b) => b.preparation?.entries.length ?? 0)).toEqual([
      2, 5, 0,
    ]);
    const report = assessTeam(team, target)!;
    const test = replayWithEchoes(team, report, target, true)!;
    expect(test.suggestions[2]!.budget?.target).toBeCloseTo(200.7);
    expect(test.replay.twoCycleDps).toBeGreaterThan(0);
    for (const cycle of [test.replay.cycle1, test.replay.cycle2])
      expect(relayCounts(cycle)).toEqual({ total: 3, earned: 3, assumed: 0 });
  });
  it("paie le temps de chaque nouvelle attaque et rejoue les gains et bonus", () => {
    const { team, original } = example("augusta");
    const before = assessTeam(original, target)!;
    const after = assessTeam(team, target)!;
    const added = team.blocks[0]!.preparation!;
    expect(added.entries).toHaveLength(5);
    expect(added.entries.every((e) => e.window)).toBe(true);
    expect(added.before).toBeCloseTo(84.4, 2);
    expect(added.duration).toBeCloseTo(202 / 60);
    expect(team.unpreparedDps).toBe(before.dps.teamDps);
    expect(after.dps.durationSeconds).toBeCloseTo(
      before.dps.durationSeconds! + added.duration,
    );
    expect(relayCounts(before.cycle1).assumed).toBe(1);
    expect(relayCounts(after.cycle1)).toEqual({
      assumed: 0,
      earned: 3,
      total: 3,
    });
    expect(after.dps.totalExpectedDamage).not.toBe(
      before.dps.totalExpectedDamage,
    );
    const replay = replayWithEchoes(team, after, target, true)!.replay;
    expect(replay.twoCycleDps).toBeGreaterThan(0);
    expect(relayCounts(replay.cycle2).earned).toBe(3);
  });
  it("respecte Unison et ne complète pas une jauge déjà remplie", () => {
    const { team, builds, extended } = example("jinhsi");
    expect(team.blocks.map((v) => v.preparation?.entries.length ?? 0)).toEqual([
      1, 2, 0,
    ]);
    const report = assessTeam(team, target)!;
    expect(
      energyBalance(report.cycle1, team.actors[2]!.actorId).handoffs[0],
    ).toMatchObject({ via: "Unison", assumed: false });
    const filled = prepareTeam(
      builds,
      {
        ...extended,
        initialResourcesByActorId: {
          [extended.actorIds[0]!]: { concerto: 50 },
        },
      },
      {},
    );
    expect(filled.blocks[0]?.preparation).toBeUndefined();
  });
  it("préserve les relevés et refuse toute modification des rotations libres, manuelles ou strictes", () => {
    const { extended, builds } = example("augusta");
    expect(
      parseTeamRotationDraft(JSON.stringify(extended))?.prepareHandoffs,
    ).toBe(true);
    expect(
      parseTeamRotationDraft(
        JSON.stringify({ ...extended, prepareHandoffs: "true" }),
      ),
    ).toBeUndefined();
    for (const option of [
      { mode: "manual" as const },
      { strict: true },
      { trackEnergy: false },
    ]) {
      const subject = prepareTeam(builds, { ...extended, ...option }, {});
      expect(subject.blocks.some((b) => b.preparation)).toBe(false);
    }
    const id = builds[0]!.id;
    const free = prepareTeam(
      builds,
      { ...extended, scenariosByActorId: undefined },
      { [id]: { customActions: ["precise-shorekeeper-attr-1505027"] } },
    );
    expect(free.blocks[0]?.preparation).toBeUndefined();
  });
});
