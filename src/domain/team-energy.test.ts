import { describe, it, expect } from "vitest";
import * as db from "@/data/lab-catalog";
import { createBuildFromPreset } from "./character-box";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";
import { prepareTeam, assessTeam } from "./team-lab";
import {
  parseTeamRotationDraft,
  type TeamRotationDraft,
} from "./team-rotation-builder";
import { sanitizeTeamRotationDraft } from "@/storage/team-rotation-storage";

const build = (id: string) =>
  createBuildFromPreset(
    db.presets.find((p) => p.resonatorId === id)!,
    { id, now: "2026-12-31T10:00:00Z" },
  );
const draft: TeamRotationDraft = {
  version: 1,
  selectedBuildIds: ["verina", "sanhua"],
  actorIds: ["a", "b"],
  startingActorId: "a",
  steps: [],
};
describe("Lab · resonance energy on the first boundary", () => {
  it.each([
    ["verina", 175],
    ["chisa", 125],
  ] as const)(
    "replays %s using the observed value once without changing the report of the opener",
    (id, cost) => {
      const entries = [build(id), build("sanhua")];
      const go = (amount?: number) =>
        assessTeam(
          prepareTeam(
            entries,
            {
              ...draft,
              selectedBuildIds: [id, "sanhua"],
              observedEnergyByActorId:
                amount === undefined ? undefined : { a: amount },
            },
            {},
          ),
          DEFAULT_LAB_TARGET,
        )!;
      const baseline = go();
      expect(baseline.twoCycleDps).toBeUndefined();
      expect(baseline.cycle2.diagnostics[0]?.shortage).toMatchObject({
        actorId: "a",
        current: 0,
        needed: cost,
        semantic: "resonance-energy",
      });
      const replay = go(cost);
      expect(replay.cycle1.finalState.actorsById.a.resources).toEqual(
        baseline.cycle1.finalState.actorsById.a.resources,
      );
      expect(replay.dps).toEqual(baseline.dps);
      expect(replay.observedEnergyByActorId).toEqual({ a: cost });
      expect(replay.twoCycleDps).toBeGreaterThan(0);
      expect(
        replay.cycle2.finalState.actorsById.a.resources["resonance-energy"]
          .current,
      ).toBe(0);
      expect(go(cost - 2).cycle2.diagnostics[0]?.shortage?.current).toBe(
        cost - 2,
      );
      expect(go(0).observedEnergyByActorId).toEqual({ a: 0 });
      for (const n of [cost + 1, -1, NaN])
        expect(go(n).observedEnergyByActorId).toEqual({});
    },
  );
  it("only keeps in-party, finite measurements", () => {
    const parsed = (values: unknown) =>
      parseTeamRotationDraft(
        JSON.stringify({ ...draft, observedEnergyByActorId: values }),
      );
    for (const x of [
      [],
      null,
      { a: -1 },
      { a: 1001 },
      { a: "40" },
      { other: 100 },
    ])
      expect(parsed(x)).toBeUndefined();
    const valid = parsed({ a: 160 })!;
    expect(
      sanitizeTeamRotationDraft(valid, ["verina", "sanhua"])
        .observedEnergyByActorId,
    ).toEqual({ a: 160 });
    expect(
      sanitizeTeamRotationDraft(valid, ["verina"]).observedEnergyByActorId,
    ).toBeUndefined();
  });
});
