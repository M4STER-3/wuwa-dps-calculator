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
  options: {
    rank?: Sequence;
    secondRank?: Sequence;
    strain?: boolean;
    burst?: boolean;
    animation?: boolean;
  } = {},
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
      clock: options.animation ? "animation" : "combat",
      trackEnergy: false,
      sequencesByActorId: {
        [owner]: options.rank ?? 0,
        [second]: options.secondRank ?? 0,
      },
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
  it("uses shared applications for Trail without damaging the target once per application", () => {
    const { cycle1: c, owner, second } = play("burst");
    const hits = c.damageEvents.flatMap((e) =>
      e.damage.status === "supported" &&
      e.damage.formula === "negative-status-v0.2"
        ? [{ ...e.damage, actor: e.damageOwnerId }]
        : [],
    );
    expect(hits.length).toBeGreaterThan(2);
    expect(hits.every((h) => h.actor === owner && h.scalingLimit === 10)).toBe(
      true,
    );
    expect(hits.some((h) => h.actor === second)).toBe(false);
    expect(hits[0]).toMatchObject({ stacks: 6, damageAmplificationPercent: 0 });
    expect(
      hits.slice(1).every((h) => h.damageAmplificationPercent === 60),
    ).toBe(true);
    expect(hits.every((h) => h.totalDamageBonusPercent === 0)).toBe(true);
    const skills = hits.filter((h) => h.trailSpent !== undefined);
    expect(skills).toHaveLength(2);
    expect(skills[0].trailSpent).toBeGreaterThan(5);
    for (const hit of skills)
      expect(hit.multiplierIncreasePercent).toBe(200 + 10 * hit.trailSpent!);
    expect(
      c.eventLog.some(
        (e) =>
          e.payload?.scenarioId === "aemeath-fusion-theoretical-v1" &&
          e.kind === "fusion-burst",
      ),
    ).toBe(false);
  });
  it.each([false, true])(
    "times Erosion Field with the selected clock, including after a swap (animation=%s)",
    (animation) => {
      const { cycle1, cycle2, second } = play("burst", { animation });
      const start = cycle1.eventLog.find(
        (e) => e.kind === "action-start" && e.actionId?.endsWith("1211202"),
      )!.timestamp;
      const pulses = [...cycle1.damageEvents, ...cycle2.damageEvents]
        .filter((e) => e.actionId.endsWith("1211401"))
        .slice(0, 8);
      expect(pulses).toHaveLength(8);
      for (const [i, pulse] of pulses.entries()) {
        expect(pulse.damageOwnerId).toBe(second);
        expect(pulse.timestamp - start).toBeCloseTo(
          (animation ? 158 : 27) / 60 + 4 * i,
          4,
        );
      }
    },
  );
  it("grants S2 only to the applier, credits one S6 field Burst per Liberation and uses Aemeath's S6 fixed Crit", () => {
    const { cycle1, cycle2, owner, second } = play("burst", {
      rank: 6,
      secondRank: 6,
    });
    for (const c of [cycle1, cycle2]) {
      expect(matched(finale(c), "lab-denia-ally-fusion")).toEqual([50]);
      expect(
        c.damageEvents
          .filter((e) => matched(e, "lab-denia-ally-fusion").length)
          .every((e) => e.damageOwnerId === owner),
      ).toBe(true);
      const special = c.damageEvents.filter(
        (e) => e.actionId === "denia-field-burst",
      );
      expect(special).toHaveLength(1);
      expect(special[0].damageOwnerId).toBe(second);
      expect(special[0].damage).toMatchObject({
        multiplierIncreasePercent: 200,
        effectiveCritRate: 0.8,
        critDamageMultiplier: 2.75,
      });
      for (const e of c.damageEvents)
        if (
          e.damage.status === "supported" &&
          e.damage.formula === "negative-status-v0.2" &&
          e.damage.trailSpent !== undefined
        )
          expect(e.damage.multiplierIncreasePercent).toBe(
            400 + 15 * e.damage.trailSpent,
          );
      const first = c.damageEvents.filter((e) =>
        e.actionId.endsWith("1211401"),
      );
      expect(first[1].timestamp - first[0].timestamp).toBeCloseTo(3, 5);
    }
    const n = cycle1.damageEvents.filter(
      (e) =>
        e.damage.status === "supported" &&
        e.damage.formula === "negative-status-v0.2",
    ).length;
    expect(
      cycle1.finalState.activeEffects.find(
        (e) => e.definition.id === "lab-denia-voidmatter",
      )?.stacks,
    ).toBe(n);
  });
  it("uses the team cap with Chisa and waits for a real detonation without Aemeath", () => {
    const { builds, draft } = prepareExample(
      teamExamples.find((e) => e.id === "denia")!,
      samples,
    )!;
    const { cycle1, cycle2 } = assessTeam(
      prepareTeam(builds, { ...draft, trackEnergy: false }, {}),
      target,
    )!;
    expect(
      cycle1.damageEvents.some(
        (e) =>
          e.damage.status === "supported" &&
          e.damage.formula === "negative-status-v0.2",
      ),
    ).toBe(false);
    const threshold = cycle2.damageEvents.find(
      (e) => e.actionId === "status-fusion-burst",
    );
    expect(threshold?.damage).toMatchObject({
      stacks: 13,
      damageAmplificationPercent: 60,
    });
  });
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
