import { describe, it, expect } from "vitest";
import { samples } from "@/features/lab/samples";
import { prepareTeam, assessTeam } from "./team-lab";
import {
  DEFAULT_LAB_TARGET as target,
  resolvePersonalLoadout,
  runRotationLab,
} from "./personal-dps-lab";
import { rotationScenariosFor } from "./personal-rotation-selection";
import { resolveActionResourceTransaction } from "./action-resource-transactions";
import { CombatEventQueue } from "./event-engine";

const original = samples.find((b) => b.resonatorId === "camellya")!;
const s6 = "script-camellya-perennial";
const build = { ...original, sequence: 6 as const };
function trial(scenarioId: string) {
  return assessTeam(
    prepareTeam(
      [build],
      {
        version: 1,
        mode: "automatic",
        selectedBuildIds: [build.id],
        actorIds: ["a"],
        startingActorId: "a",
        steps: [],
        trackEnergy: true,
        scenariosByActorId: { a: scenarioId },
        clock: "combat",
      },
      {},
    ),
    target,
  )!;
}

describe("Pistils, bourgeons et relais", () => {
  it("respecte la jauge pleine avant une dépense partielle", () => {
    const meter = { concerto: { current: 99.99, max: 100 } };
    const ops = [
      {
        operation: "consume",
        stage: "before-action",
        resourceId: "concerto",
        requireFull: true,
        amount: 70,
      },
    ] as const;
    expect(
      resolveActionResourceTransaction(meter, ops, "before-action", 0),
    ).toMatchObject({
      status: "rejected",
      diagnostic: "insufficient-action-resource",
      resources: meter,
    });
    expect(
      resolveActionResourceTransaction(
        { concerto: { current: 100, max: 100 } },
        ops,
        "before-action",
        0,
      ),
    ).toMatchObject({
      status: "applied",
      resources: { concerto: { current: 30 } },
    });
  });
  it("restitue du Concerto par tranche de 10 et transfère exactement dix bourgeons", () => {
    const { cycle1 } = trial("script-camellya");
    const gifts = cycle1.energyTransfers!.filter(
      (x) => x.actionId === "kit-camellya-11",
    );
    expect(gifts.map((x) => x.concerto)).toEqual([15, 15]);
    expect(gifts.map((x) => x.base)).toEqual([7.95, 0]);
    const hits = cycle1.damageEvents.filter(
      (e) => e.actionId === "kit-camellya-11",
    );
    const transfer = hits.map(
      (h) =>
        h.motionValueContributions?.find(
          (c) => c.effectId === "lab-camellya-consumed-buds",
        )?.value ?? 0,
    );
    expect(transfer).toEqual([0, 0, 50, 50]);
    expect(
      cycle1.damageEvents.filter(
        (e) => e.actionId === "lab-camellya-proc-buds",
      ),
    ).toHaveLength(1);
    expect(cycle1.actorsById.a?.resources["crimson-pistils"]?.current).toBe(0);
  });
  it("réserve la reprise à S6 et conserve la fenêtre de 15 secondes", () => {
    expect(rotationScenariosFor("camellya", 5).some((s) => s.id === s6)).toBe(
      false,
    );
    const solo = runRotationLab(
      resolvePersonalLoadout(build),
      build.finalStats,
      target,
      undefined,
      { scenarioId: s6, calibration: "combat" },
    )!;
    const group = trial(s6);
    expect(
      solo.simulation.diagnostics.filter((d) => d.code === "zero-time-cycle"),
    ).toEqual([]);
    expect(group.dps.totalExpectedDamage).toBeCloseTo(
      solo.simulation.personalDamage.expected,
      6,
    );
    const paid = group.cycle1.stateTransitions.filter(
      (e) => e.detail === "concerto" && e.kind === "action-resource-consume",
    );
    expect(paid.map((e) => e.resourceChange?.before)).toEqual([100, 100]);
    expect(paid.map((e) => e.resourceChange?.after)).toEqual([30, 50]);
    expect(paid[1]!.timestamp - paid[0]!.timestamp).toBeLessThan(15);
    expect(() =>
      runRotationLab(
        resolvePersonalLoadout(build),
        build.finalStats,
        target,
        undefined,
        { scenarioId: s6, calibration: "custom", durationSeconds: 120 },
      ),
    ).toThrow(/15 s/);
  });
  it("distingue les impacts indépendants d’une vraie boucle sans délai", () => {
    const q = new CombatEventQueue({ maxZeroTimeRecursion: 2 });
    const event = {
      kind: "damage-dealt" as const,
      ownerId: "a",
      actorId: "a",
      targetId: "t",
      timestamp: 1,
      actionId: "waltz",
      payload: { triggerTimestamp: 1 },
    };
    for (let i = 0; i < 64; i++)
      expect(
        q.enqueue({ ...event, id: "damage-" + i, originEventId: "hit-" + i }),
      ).toBe(true);
    expect(q.drain(() => []).processed).toHaveLength(64);
    const loop = new CombatEventQueue({ maxZeroTimeRecursion: 2 });
    loop.enqueue({ ...event, id: "start" });
    const out = loop.drain((e) => [
      { ...event, id: e.id + "!", originEventId: e.id },
    ]);
    expect(out.processed).toHaveLength(3);
    expect(out.diagnostics[0]?.code).toBe("zero-time-cycle");
  });
});
