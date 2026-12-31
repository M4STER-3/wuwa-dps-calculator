import { describe, expect, it } from "vitest";
import { samples } from "@/features/lab/samples";
import { teamExamples } from "@/data/team-examples";
import { resolveEchoLoadoutV1 } from "@/game-data/echo-loadout";
import { echoLoadoutCatalog } from "./personal-sonata-loadout";
import { prepareExample } from "./team-examples";
import { assessTeam, prepareTeam } from "./team-lab";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";
import {
  estimateEchoCeiling,
  replayWithEchoes,
  suggestRecharge,
} from "./recharge-gear";
import { rechargeWindow } from "./energy-model";
import { parseTeamRotationDraft } from "./team-rotation-builder";
import { sanitizeTeamRotationDraft } from "@/storage/team-rotation-storage";
const iuno = samples.find((b) => b.resonatorId === "iuno")!;
const trio = (id: string) =>
  prepareExample(
    teamExamples.find((p) => p.id === id)!,
    samples,
  )!;
describe("Projections de recharge par Écho", () => {
  it("finds the least disruptive legal improvement and applies each stat exactly once", () => {
    const frozen = JSON.stringify(iuno);
    const p = suggestRecharge(iuno, 114.7)!;
    expect(p.reached).toBe(true);
    expect(p.build.finalStats.energyRegen).toBe(115.2);
    expect(p.build.finalStats.attack).toBeCloseTo(iuno.finalStats.attack - 100);
    expect(p.changes).toHaveLength(2);
    expect(
      p.changes.every(
        (c) => !c.primary && c.replaced === "echo-sub-attack-flat",
      ),
    ).toBe(true);
    expect(JSON.stringify(iuno)).toBe(frozen);
    expect(suggestRecharge(p.build, 115.2)?.changes).toHaveLength(0);
    const preserve = suggestRecharge(iuno, 114.7, false)!;
    expect(preserve.changes).toHaveLength(1);
    expect(preserve.changes[0]).toMatchObject({
      primary: true,
      replaced: undefined,
      next: undefined,
    });
    expect(preserve.build.finalStats.energyRegen).toBe(132);
  });
  it("shows a physical ceiling, limits mains to eligible 3-cost slots and never duplicates substats", () => {
    expect(estimateEchoCeiling(iuno)).toMatchObject({
      maximum: 226,
      withoutMain: 162,
    });
    const p = suggestRecharge(iuno, 260)!;
    expect(p.reached).toBe(false);
    expect(p.build.finalStats.energyRegen).toBe(226);
    expect(p.changes.filter((x) => x.primary)).toHaveLength(2);
    expect(p.build.echoLoadout?.mainEchoId).toBe(iuno.echoLoadout?.mainEchoId);
    expect(() =>
      resolveEchoLoadoutV1(echoLoadoutCatalog, p.build.echoLoadout!),
    ).not.toThrow();
    for (const c of p.changes) {
      expect(c.before.echoId).toBe(c.after.echoId);
      expect(c.before.sonataSetId).toBe(c.after.sonataSetId);
      expect(
        c.after.substats.filter((v) => v.statId === "echo-sub-energy-regen"),
      ).toEqual([{ statId: "echo-sub-energy-regen", value: 12.4 }]);
      const crit = (v: { statId: string }) => v.statId.includes("-crit-");
      expect(c.after.substats.filter(crit)).toEqual(
        c.before.substats.filter(crit),
      );
    }
    expect(
      suggestRecharge({ ...iuno, echoLoadout: undefined }, 200),
    ).toBeUndefined();
    for (const n of [-1, 1001, NaN, Infinity])
      expect(suggestRecharge(iuno, n)).toBeUndefined();
  });
  it("recalculates the original team, excluding overrides and observations even if they paid for the second pass", () => {
    const { builds, draft } = trio("augusta");
    const [, id] = draft.actorIds;
    const team = prepareTeam(
      builds,
      {
        ...draft,
        erByActorId: { [id]: 300 },
        observedEnergyByActorId: { [id]: 125 },
      },
      {},
    );
    const r = assessTeam(team, DEFAULT_LAB_TARGET)!;
    expect(rechargeWindow(r, id)).toBeUndefined();
    const test = replayWithEchoes(team, r, DEFAULT_LAB_TARGET, true)!;
    expect(test.suggestions[1].base).toBe(100);
    expect(test.suggestions[1].budget?.target).toBe(139.1);
    expect(test.baseline.twoCycleDps).toBeUndefined();
    expect(test.replay.twoCycleDps).toBeGreaterThan(0);
    expect(test.replay.observedEnergyByActorId).toEqual({});
    expect(test.replay.dps.teamDps).toBeLessThan(test.baseline.dps.teamDps!);
    expect(team.source.draft.erByActorId?.[id]).toBe(300);
  });
  it("does not turn a maximum roll into a claim that the next Liberation was payable", () => {
    // Without relay preparation, Shorekeeper cannot fund a second cast
    // here even with her Echo's hit returns and maximum legal ER rolls.
    const { builds, draft } = trio("phoebe");
    const t = prepareTeam(builds, draft, {});
    const r = assessTeam(t, DEFAULT_LAB_TARGET)!;
    const test = replayWithEchoes(t, r, DEFAULT_LAB_TARGET, true)!;
    expect(test.suggestions[0].proposal?.reached).toBe(false);
    expect(test.replay.twoCycleDps).toBeUndefined();
    expect(
      test.replay.cycle2.diagnostics.some(
        (x) => x.shortage?.actorId === draft.actorIds[0],
      ),
    ).toBe(true);
  });
  it("replays the exact trial after reload and reorder without compounding stats or editing the Box", () => {
    const { builds, draft } = trio("augusta");
    const frozen = JSON.stringify(builds);
    const team = prepareTeam(builds, draft, {});
    const result = assessTeam(team, DEFAULT_LAB_TARGET)!;
    const preview = replayWithEchoes(team, result, DEFAULT_LAB_TARGET, true)!;
    const saved = parseTeamRotationDraft(JSON.stringify(preview.trialDraft))!;
    const loaded = prepareTeam(builds, saved, {});
    const applied = assessTeam(loaded, DEFAULT_LAB_TARGET)!;
    expect(loaded.trials.length).toBeGreaterThan(0);
    expect(applied.twoCycleDps).toBeGreaterThan(0);
    expect(applied.twoCycleDps).toBe(preview.replay.twoCycleDps);
    const retry = replayWithEchoes(loaded, applied, DEFAULT_LAB_TARGET, true)!;
    expect(retry.baseline.dps.teamDps).toBe(result.dps.teamDps);
    expect(retry.replay.twoCycleDps).toBe(applied.twoCycleDps);
    const reordered = prepareTeam(
      [...builds].reverse(),
      {
        ...saved,
        selectedBuildIds: [...saved.selectedBuildIds].reverse(),
        actorIds: [...saved.actorIds].reverse(),
      },
      {},
    );
    for (const actor of loaded.actors)
      expect(
        reordered.actors.find((a) => a.actorId === actor.actorId)?.build
          .finalStats,
      ).toEqual(actor.build.finalStats);
    expect(JSON.stringify(builds)).toBe(frozen);
    const changed = builds.map((b) => ({
      ...b,
      updatedAt: "2026-12-31T23:59:59Z",
    }));
    const stale = prepareTeam(changed, saved, {});
    expect(stale.trials.every((t) => t.proposal === undefined)).toBe(true);
    expect(assessTeam(stale, DEFAULT_LAB_TARGET)!.dps.teamDps).toBe(
      result.dps.teamDps,
    );
    expect(sanitizeTeamRotationDraft(saved, []).trialByBuildId).toEqual({});
  });
  it("accepts only validated goals for selected sheets and ignores injected stats", () => {
    const { builds, draft } = trio("augusta");
    const { id, updatedAt } = builds[1];
    const valid = { target: 140, allowReplacement: true, updatedAt };
    const read = (trial: unknown, k = id) =>
      parseTeamRotationDraft(
        JSON.stringify({ ...draft, trialByBuildId: { [k]: trial } }),
      );
    expect(
      read({ ...valid, finalStats: { attack: 100000 } })?.trialByBuildId,
    ).toEqual({ [id]: valid });
    expect(read(valid, "bad")).toBeUndefined();
    for (const trial of [
      null,
      1,
      {},
      { ...valid, target: "99" },
      { ...valid, target: -1 },
      { ...valid, target: 1001 },
      { ...valid, updatedAt: "unknown" },
      { ...valid, allowReplacement: 1 },
    ])
      expect(read(trial)).toBeUndefined();
  });
});
