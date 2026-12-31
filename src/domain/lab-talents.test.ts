import { describe, expect, it } from "vitest";
import { skillTypes, type UserBuild } from "./models";
import { resolveActionTalentLevel } from "./talent-engine";
import { samples } from "@/features/lab/samples";
import { rotationScenariosFor } from "./personal-rotation-selection";
import { assessTeam, prepareTeam } from "./team-lab";
import {
  DEFAULT_LAB_TARGET,
  resolvePersonalLoadout,
  runRotationLab,
} from "./personal-dps-lab";

describe("exact level coverage", () => {
  it("resolves every marketed talent action on the ten exact levels, including virtual damage", () => {
    for (const b of samples) {
      const kit = resolvePersonalLoadout(b);
      const spells = [
        ...kit.resonator!.combat!.actions,
        ...rotationScenariosFor(b.resonatorId).flatMap(
          (sc) => sc.extraActions ?? [],
        ),
      ];
      for (const a of spells) {
        if (!skillTypes.some((t) => t === a.talent)) continue;
        for (let l = 1; l <= 10; l++) {
          const result = resolveActionTalentLevel(a, l);
          if (result.status !== "supported") throw Error(result.message);
          expect(result.action.level).toBe(l);
        }
      }
    }
  });
  it.each([
    "calcharo",
    "verina",
    "qiuyuan",
    "aemeath",
    "hiyuki",
    "shorekeeper",
  ])(
    "compares mixed levels and heals against a one-actor replay for %s",
    (id) => {
      const b: UserBuild = {
        ...samples.find((x) => x.resonatorId === id)!,
        skillLevels: {
          basicAttack: 3,
          resonanceSkill: 8,
          forteCircuit: 1,
          resonanceLiberation: 2,
          introSkill: 5,
        },
      };
      const loadout = resolvePersonalLoadout(b);
      const draft = {
        version: 1 as const,
        selectedBuildIds: [b.id],
        actorIds: ["test"],
        startingActorId: "test",
        steps: [],
      };
      for (const sc of rotationScenariosFor(b.resonatorId, b.sequence)) {
        const opt = { scenarioId: sc.id };
        const solo = runRotationLab(
          loadout,
          b.finalStats,
          DEFAULT_LAB_TARGET,
          undefined,
          opt,
        )!.simulation;
        const t = assessTeam(
          prepareTeam([b], draft, { [b.id]: opt }),
          DEFAULT_LAB_TARGET,
        )!;
        expect(t.dps.available).toBe(true);
        expect(t.cycle1.diagnostics).toEqual([]);
        expect(t.dps.totalExpectedDamage).toBeCloseTo(
          solo.personalDamage.expected,
          4,
        );
        const healing = solo.eventLog
          .filter((e) => e.kind === "heal-applied")
          .reduce((n, e) => n + Number(e.payload?.amount ?? 0), 0);
        expect(
          t.cycle1.healingEvents.reduce((n, e) => n + e.result.amount, 0),
        ).toBeCloseTo(healing, 4);
        if (id === "verina") expect(healing).toBeGreaterThan(0);
      }
    },
  );
});
