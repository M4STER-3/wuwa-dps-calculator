import { expect, it, describe } from "vitest";
import * as db from "@/data/lab-catalog";
import { createBuildFromPreset } from "./character-box";
import { prepareTeam, assessTeam } from "./team-lab";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";
import {
  parseTeamRotationDraft,
  type TeamRotationDraft,
} from "./team-rotation-builder";
import {
  emptyTeam,
  sanitizeTeamRotationDraft,
} from "@/storage/team-rotation-storage";
import {
  baseReturn,
  energyBalance,
  liberationCost,
  rechargeWindow,
} from "./energy-model";

const make = (id: string) =>
  createBuildFromPreset(
    db.presets.find((p) => p.resonatorId === id)!,
    { id, now: "2026-12-31T10:00:00Z" },
  );
const trio = ["shorekeeper", "iuno", "augusta"];
const prepare = (ids: string[], opts: Partial<TeamRotationDraft> = {}) =>
  prepareTeam(
    ids.map(make),
    {
      ...emptyTeam,
      selectedBuildIds: ids,
      actorIds: ids,
      startingActorId: ids[0],
      ...opts,
    },
    {},
  );
const run = (ids: string[], opts?: Partial<TeamRotationDraft>) =>
  assessTeam(prepare(ids, opts), DEFAULT_LAB_TARGET)!;
describe("Bilan de recharge", () => {
  it("binds the cost exactly once to the opening phase of 54 Liberations", () => {
    const all = new Set(
      db.presets
        .filter((p) => !p.resonatorId.startsWith("fixture"))
        .map((p) => p.resonatorId),
    );
    expect(all.size).toBe(56);
    const special: string[] = [];
    for (const id of all) {
      const actor = prepare([id]).actors[0]!;
      const cost = liberationCost(id);
      if (!cost) {
        special.push(id);
        continue;
      }
      expect(actor.initialResources?.["resonance-energy"], id).toBe(cost.cost);
      const a = [
        ...(actor.resonator.combat?.actions ?? []),
        ...(actor.actions ?? []),
      ].filter((a) => a.id === cost.action);
      expect(a.length, id).toBeGreaterThan(0);
      for (const action of a)
        expect(
          action.resourceOperations?.filter(
            (op) =>
              op.resourceId === "resonance-energy" &&
              op.operation === "consume",
          ),
          id,
        ).toMatchObject([{ amount: cost.cost, stage: "before-action" }]);
    }
    expect(special.sort()).toEqual(["lucilla", "phrolova"]);
    expect(liberationCost("constructor")).toBeUndefined();
    expect(baseReturn("__proto__")).toBeUndefined();
  });
  it("applies half the base to allies, uses each recipient's ER and caps credit while the caster is full", () => {
    const ids = ["verina", "iuno", "augusta"];
    const r = run(ids, {
      erByActorId: { verina: 200, iuno: 140, augusta: 100 },
      initialResourcesByActorId: {
        iuno: { "resonance-energy": 0 },
        augusta: { "resonance-energy": 0 },
      },
    });
    const skill = r.cycle1.energyTransfers!.filter(
      (x) => x.actionId === "verina-botany-experiment",
    );
    expect(
      r.cycle1.energyTransfers?.find(
        (t) => t.recipient === "verina" && t.actionId === "verina-intro",
      )?.er,
    ).toBe(200);
    expect(skill).toMatchObject([
      {
        recipient: "verina",
        base: 15,
        // Fallacy activates after Verina’s Intro.
        er: 210,
        amount: 31.5,
        credited: 0,
        after: 175,
        concerto: 30,
      },
      {
        recipient: "iuno",
        base: 7.5,
        er: 140,
        amount: 10.5,
        credited: 10.5,
        concerto: 0,
      },
      {
        recipient: "augusta",
        base: 7.5,
        er: 100,
        amount: 7.5,
        credited: 7.5,
        concerto: 0,
      },
    ]);
  });
  it("keeps a legacy Concerto gain only once and spends a scripted handoff", () => {
    const ids = ["verina", "iuno"];
    const a = run(ids),
      b = run(ids, { sequencesByActorId: { verina: 2 } });
    expect(energyBalance(a.cycle1, "verina").handoffs).toMatchObject([
      { before: 95.91, assumed: true },
    ]);
    expect(energyBalance(b.cycle1, "verina").handoffs).toMatchObject([
      { before: 100, assumed: false },
    ]);
    expect(energyBalance(a.cycle1, "verina").concerto?.current).toBe(0);
    const strict = run(ids, { strict: true, trackEnergy: false });
    expect(energyBalance(strict.cycle1, "verina").handoffs[0]).toMatchObject({
      granted: false,
      assumed: false,
    });
  });
  it("distinguishes identical damage values with different resource returns", () => {
    expect(baseReturn("verina-intro")).toMatchObject({
      resonance: 10,
      concerto: 10,
    });
    expect(baseReturn("verina-heavy")).toMatchObject({
      resonance: 2.5,
      concerto: 8,
    });
    expect(baseReturn("calcharo-hounds-2")).toMatchObject({
      resonance: 1.24,
      concerto: 5,
    });
    expect(baseReturn("kit-lumi-1")).toMatchObject({
      resonance: 1.5,
      concerto: 3,
    });
  });
  it("records flat sequence, passive and incoming refunds separately, with the right recipient", () => {
    const ids = ["zhezhi", "sanhua", "lingyang"];
    const { cycle1 } = run(ids, {
      erByActorId: { sanhua: 250 },
      sequencesByActorId: { zhezhi: 1, sanhua: 4, lingyang: 2 },
    });
    expect(energyBalance(cycle1, "zhezhi").fixed).toBe(15);
    const recipient = energyBalance(cycle1, "sanhua");
    expect(recipient.fixed).toBe(25);
    expect(energyBalance(cycle1, "lingyang").fixed).toBe(10);
    expect(
      cycle1.energyTransfers?.filter(
        (t) => t.source === "flat" && t.recipient === "sanhua",
      ),
    ).toMatchObject([
      { actorId: "zhezhi", amount: 15, credited: 0 },
      { actorId: "sanhua", amount: 10, credited: 10 },
    ]);
    const locked = run(ids).cycle1;
    expect(energyBalance(locked, "sanhua").fixed).toBe(15);
    expect(energyBalance(locked, "lingyang").fixed).toBe(0);
  });
  it("keeps all five ticks for the incoming actor across the cycle boundary and sets Baizhi's correct tier", () => {
    const ids = ["baizhi", "yangyang"];
    const a = run(ids, { sequencesByActorId: { baizhi: 1 } });
    const b = run(ids);
    expect(energyBalance(a.cycle1, "baizhi").fixed).toBe(10);
    expect(energyBalance(b.cycle1, "baizhi").fixed).toBe(0);
    expect(energyBalance(b.cycle1, "baizhi").handoffs[0].before).toBe(98.5);
    const ticks = a.cycle2.energyTransfers!.filter(
      (t) => t.source === "flat" && t.actorId === "yangyang",
    );
    expect(ticks).toHaveLength(5);
    expect(ticks.map((t) => t.amount)).toEqual([4, 4, 4, 4, 4]);
    expect(ticks.every((t) => t.recipient === "baizhi")).toBe(true);
    ticks.forEach((t, i) =>
      expect(t.timestamp).toBeCloseTo(a.cycle1.currentTimeSeconds + 1 + i),
    );
  });
  it("credits only the enhanced version of Spring when the inherent buff is ready", () => {
    const r = run(["suisui", "sanhua"]);
    expect(
      r.cycle1.energyTransfers?.find(
        (t) => t.actionId === "kit-suisui-601" && t.recipient === "suisui",
      ),
    ).toMatchObject({ base: 23, concerto: 37.6 });
    expect(
      r.cycle1.energyTransfers?.find(
        (t) => t.actionId === "kit-suisui-601" && t.recipient === "sanhua",
      )?.base,
    ).toBe(11.5);
    expect(baseReturn("kit-suisui-601")?.resonance).toBe(10);
  });
  it("uses the second pass prefix, can test the threshold and does not change saved stats", () => {
    const a = run(trio);
    expect(a.cycle2.diagnostics.map((d) => d.shortage)).toMatchObject([
      { actorId: "iuno", current: 116.25, needed: 125 },
    ]);
    expect(rechargeWindow(a, "iuno")).toMatchObject({
      available: 116.25,
      cost: 125,
      target: 107.6,
      paid: false,
    });
    expect(
      rechargeWindow(
        run(trio, { observedEnergyByActorId: { iuno: 125 } }),
        "iuno",
      ),
    ).toBeUndefined();
    const u = energyBalance(a.cycle1, "iuno");
    // Lady of the Sea (4.18), Fallacy (1.52) and Sovereign (1.52).
    expect(
      a.cycle1
        .energyTransfers!.filter(
          (x) => x.recipient === "iuno" && x.source === "calc",
        )
        .reduce((n, x) => n + x.amount, 0),
    ).toBeCloseTo(7.22);
    expect(u.threshold).toBe(107.6);
    expect(u.own + u.shared).toBeCloseTo(u.earned + u.overflow, 5);
    expect(a.twoCycleDps).toBeUndefined();
    const b = run(trio, { erByActorId: { iuno: u.threshold! } });
    expect(b.twoCycleDps).toBeGreaterThan(0);
    expect(make("iuno").finalStats.energyRegen).toBe(100);
    expect(
      run(trio, { observedEnergyByActorId: { iuno: 125 } }).twoCycleDps,
    ).toBeGreaterThan(0);
    expect(
      run(trio, { trackEnergy: false, erByActorId: { iuno: 180 } }).cycle1
        .actorsById.iuno.finalStats.energyRegen,
    ).toBe(100);
  });
  it("validates and prunes the optional experiment without altering other actors", () => {
    const parse = (erByActorId: unknown) =>
      parseTeamRotationDraft(
        JSON.stringify({
          ...emptyTeam,
          selectedBuildIds: trio,
          actorIds: trio,
          startingActorId: trio[0],
          erByActorId,
        }),
      );
    for (const v of [
      [],
      null,
      { iuno: -1 },
      { iuno: 1001 },
      { iuno: "22" },
      { verina: 110 },
    ])
      expect(parse(v)).toBeUndefined();
    const d = parse({ iuno: 114.7, augusta: 130 })!;
    expect(d.erByActorId).toEqual({ iuno: 114.7, augusta: 130 });
    expect(sanitizeTeamRotationDraft(d, ["augusta"]).erByActorId).toEqual({
      augusta: 130,
    });
  });
});
