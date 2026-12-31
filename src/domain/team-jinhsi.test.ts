import { describe, expect, it } from "vitest";
import { samples } from "@/features/lab/samples";
import { teamExamples } from "@/data/team-examples";
import { prepareExample } from "./team-examples";
import { assessTeam, prepareTeam } from "./team-lab";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";
import { energyBalance } from "./energy-model";
import { simulateTeam, type TeamSimulationResult } from "./team-engine";

const example = prepareExample(
  teamExamples.find((p) => p.id === "jinhsi")!,
  samples,
)!;
const actor = example.draft.actorIds[2];
const ids = example.draft.actorIds;
const solar = "precise-jinhsi-attr-1304030";
const stella = "precise-jinhsi-attr-1304039";
function run(clock: "combat" | "animation" = "combat", level = 10) {
  const builds = example.builds.map((b, i) =>
    i !== 2
      ? b
      : { ...b, skillLevels: { ...b.skillLevels, forteCircuit: level } },
  );
  const team = prepareTeam(
    builds,
    {
      ...example.draft,
      clock,
      erByActorId: Object.fromEntries(ids.map((id) => [id, 380])),
    },
    {},
  );
  return assessTeam(team, DEFAULT_LAB_TARGET)!;
}
function burn(c: TeamSimulationResult) {
  return c.stateTransitions.find(
    (t) => t.detail === "incandescence" && t.kind === "resource-consume-up-to",
  )!.resourceChange!;
}
describe("Jinhsi · Eras in Unity", () => {
  it("applies independent clocks per attribute and coordinated attack, replacing the solo full-bar assumption", () => {
    const r = run();
    const c = r.cycle1;
    expect(c.diagnostics).toEqual([]);
    expect(
      c.stateTransitions.some(
        (t) => t.kind === "resource-set-max" && t.detail === "incandescence",
      ),
    ).toBe(false);
    const grants = c.stateTransitions.filter(
      (t) => t.detail === "incandescence" && t.kind === "resource-gain",
    );
    expect(grants.length).toBeGreaterThan(5);
    const last = new Map<string, number>();
    for (const g of grants) {
      const x = g.resourceChange!;
      const key = x.element + "-" + (x.after - x.before);
      expect(g.timestamp - (last.get(key) ?? -Infinity)).toBeGreaterThanOrEqual(
        3 - 1e-8,
      );
      last.set(key, g.timestamp);
    }
    expect([...last.keys()]).toEqual(
      expect.arrayContaining([
        "spectro-1",
        "electro-1",
        "spectro-2",
        "electro-2",
      ]),
    );
    expect(burn(c).before).toBeGreaterThan(0);
    expect(burn(c).before).toBeLessThan(50);
    expect(burn(c).after).toBe(0);
    expect(burn(r.cycle2).before).toBeGreaterThan(burn(c).before);
    expect(burn(r.cycle2).before).toBeLessThanOrEqual(50);
  });
  it("resolves Stella after the sixth solar contact on both passes, including exactly one 20-point Concerto grant per cast", () => {
    for (const clock of ["combat", "animation"] as const) {
      const r = run(clock);
      for (const c of [r.cycle1, r.cycle2]) {
        const origin = c.eventLog.find(
          (e) => e.kind === "action-start" && e.actionId === solar,
        )!.timestamp;
        const hits = c.damageEvents.filter((e) => e.actionId === solar);
        const child = c.damageEvents.filter((e) => e.actionId === stella);
        expect(hits).toHaveLength(6);
        expect(child).toHaveLength(1);
        expect(child[0].timestamp).toBeGreaterThan(hits[5].timestamp);
        if (clock === "animation")
          expect(child[0].timestamp - origin).toBeCloseTo(128 / 60, 8);
        else expect(child[0].timestamp - origin).toBeLessThan(1.1e-6);
        expect(
          c.energyTransfers!.filter(
            (x) =>
              x.recipient === actor &&
              (x.actionId === solar || x.actionId === stella),
          ),
        ).toMatchObject([{ base: 7.65, concerto: 20 }]);
      }
    }
  });
  it("uses the live Forte level on both the base multiplier and the charge coefficient", () => {
    for (const [level, base, coefficient] of [
      [1, 175, 22.4],
      [10, 347.92, 44.54],
    ]) {
      const c = run("combat", level).cycle1;
      const damage = c.damageEvents.find((e) => e.actionId === stella)!.damage;
      if (damage.status !== "supported") throw Error("Stella Glamor");
      expect(damage.totalMotionValue).toBeCloseTo(
        (base + burn(c).before * coefficient) / 100,
        6,
      );
    }
  });
  it("spends Unison before either partial or full Concerto and keeps the 25-second lock between passes", () => {
    const r = run();
    for (const c of [r.cycle1, r.cycle2]) {
      const b = energyBalance(c, actor);
      expect(b.handoffs[0]).toMatchObject({
        via: "Unison",
        assumed: false,
        granted: true,
      });
      expect(b.concerto!.current).toBe(b.handoffs[0].before);
      expect(
        c.finalState.activeEffects.some((e) => e.definition.useForHandoff),
      ).toBe(false);
    }
    expect(energyBalance(r.cycle2, actor).concerto!.current).toBe(100);
    const party = prepareTeam(example.builds, example.draft, {}).actors;
    const fire = (n: number) =>
      simulateTeam({
        actors: party,
        activeActorId: actor,
        trackEnergy: true,
        handoffPolicy: "scripted",
        timingPolicy: "theoretical",
        target: DEFAULT_LAB_TARGET,
        steps: [
          {
            kind: "action",
            actorId: actor,
            actionId: solar,
            durationOverrideSeconds: 1,
          },
          { kind: "switch", toActorId: ids[1] },
          { kind: "wait", seconds: n },
          { kind: "switch", toActorId: actor },
          {
            kind: "action",
            actorId: actor,
            actionId: solar,
            durationOverrideSeconds: 1,
          },
          { kind: "switch", toActorId: ids[1] },
        ],
      });
    expect(energyBalance(fire(8), actor).handoffs.map((v) => v.via)).toEqual([
      "Unison",
      undefined,
    ]);
    expect(energyBalance(fire(25), actor).handoffs.map((v) => v.via)).toEqual([
      "Unison",
      "Unison",
    ]);
  });
});
