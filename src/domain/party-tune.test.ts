import { describe, expect, it } from "vitest";
import { teamExamples } from "@/data/team-examples";
import { samples } from "@/features/lab/samples";
import { prepareExample } from "./team-examples";
import { assessTeam, prepareTeam } from "./team-lab";
import type { TeamDamageEvent, TeamSimulationResult } from "./team-engine";
import { DEFAULT_LAB_TARGET as target } from "./personal-dps-lab";
import type { Sequence } from "./models";

function play(
  id: "burst" | "rupture",
  options: { rank?: Sequence; strain?: boolean; burst?: boolean } = {},
) {
  const { builds, draft } = prepareExample(
    teamExamples.find((e) => e.id === id)!,
    samples,
  )!;
  const [support, second, owner] = draft.actorIds;
  const team = prepareTeam(
    builds,
    {
      ...draft,
      trackEnergy: false,
      sequencesByActorId: { [owner]: options.rank ?? 0 },
      scenariosByActorId: {
        ...draft.scenariosByActorId,
        ...(options.strain ? { [second]: "lynae-tune-strain" } : {}),
        ...(options.burst ? { [owner]: "aemeath-fusion-theoretical-v1" } : {}),
      },
    },
    {},
  );
  const { cycle1, cycle2 } = assessTeam(team, target)!;
  expect(cycle1.diagnostics).toEqual([]);
  return {
    cycle1,
    cycle2,
    owner,
    second,
    support,
    er: team.actors[0].build.finalStats.energyRegen,
  };
}
const finale = (c: TeamSimulationResult) =>
  c.damageEvents.find((e) => e.actionId === "finale")!;
const matched = (hit: TeamDamageEvent, key: string) =>
  hit.effectAudit
    .filter((v) => v.status === "matched" && v.ruleId.startsWith(key))
    .flatMap((v) =>
      v.contributions
        .filter((x) => !x.discarded && x.value)
        .map((x) => x.value),
    );
describe("Réponses à la rupture et contributions par membre", () => {
  it("uses a single Tune Break after Shifting and attributes both responses to their own caster", () => {
    const { cycle1, cycle2, support, second, er } = play("rupture");
    for (const c of [cycle1, cycle2]) {
      const start = c.eventLog.find((e) => e.kind === "tune-break")!.timestamp;
      const response = c.eventLog.filter(
        (e) =>
          e.kind === "status-applied" &&
          e.sourceId === "tune-rupture-interfered",
      );
      expect(response).toHaveLength(1);
      expect(response[0]!.timestamp).toBeCloseTo(start);
      for (const [actionId, owner] of [
        ["precise-mornye-attr-1209031", support],
        ["precise-lynae-attr-1509032", second],
      ]) {
        const hits = c.damageEvents.filter((e) => e.actionId === actionId);
        expect(hits).toHaveLength(1);
        expect(hits[0]).toMatchObject({
          damageOwnerId: owner,
          scalingOwnerId: owner,
          damage: { formula: "tune-rupture-v0.2" },
        });
        expect(hits[0].timestamp).toBeCloseTo(start);
      }
      expect(matched(finale(c), "mornye-interfered-er")[0]).toBeCloseTo(
        0.25 * (er - 100),
      );
      expect(matched(finale(c), "between-stars-")).toEqual([60, 25]);
      expect(
        c.finalState.activeEffects.find(
          (e) => e.definition.id === "aemeath-between-stars-personal-runtime",
        )?.stacks,
      ).toBe(3);
    }
  });
  it("never counts Lynae in Strain mode toward the three Rupture contributors", () => {
    const { cycle1, cycle2 } = play("rupture", { strain: true });
    for (const c of [cycle1, cycle2]) {
      expect(
        c.damageEvents.some((e) => e.actionId === "precise-lynae-attr-1509032"),
      ).toBe(false);
      expect(matched(finale(c), "between-stars-")).toEqual([40]);
    }
  });
  it("requires two different Fusion Burst actors until the S3 replacement", () => {
    for (const c of [play("burst").cycle1, play("burst", { rank: 3 }).cycle1])
      expect(matched(finale(c), "between-stars-")).toEqual([60, 25]);
    const one = play("rupture", { burst: true });
    expect(matched(finale(one.cycle1), "between-stars-")).toEqual([30]);
    expect(matched(finale(one.cycle2), "between-stars-")).toEqual([30]);
    expect(
      matched(
        finale(play("rupture", { burst: true, rank: 3 }).cycle1),
        "between-stars-",
      ),
    ).toEqual([60, 25]);
  });
  it.each(["burst", "rupture"] as const)(
    "limits Silent Protection to the eligible recipients and its original deadline in %s",
    (id) => {
      const { cycle1, cycle2, second, owner } = play(id);
      const out = cycle1.eventLog.find(
        (e) => e.kind === "outro" && e.actorId === owner,
      )!;
      const hits = cycle2.damageEvents.filter(
        (e) => matched(e, "lab-aemeath-silent-protection").length,
      );
      expect(hits.length).toBeGreaterThan(0);
      for (const e of hits) {
        expect(e.timestamp - out.timestamp).toBeLessThan(20);
        expect(e.damageOwnerId).toBe(second);
        expect(matched(e, "lab-aemeath-outro")).toEqual([10]);
        expect(matched(e, "lab-aemeath-silent-protection")).toEqual([10]);
      }
    },
  );
});
