import { describe, expect, it } from "vitest";
import { samples } from "@/features/lab/samples";
import { teamExamples } from "@/data/team-examples";
import { prepareExample } from "./team-examples";
import { prepareTeam, assessTeam } from "./team-lab";
import { compareTeamBuffs } from "./team-buff-comparison";
import { resolveActiveEffects } from "./effect-engine";
import { appliedBonuses, analyzeBuffCoverage } from "./impact-buffs";
import { DEFAULT_LAB_TARGET as target } from "./personal-dps-lab";

const example = prepareExample(
  teamExamples.find((p) => p.id === "augusta")!,
  samples,
)!;
const [support, hybrid, carry] = example.draft.actorIds;
const run = (sequence: 0 | 2 = 0) => {
  const team = prepareTeam(
    example.builds,
    {
      ...example.draft,
      sequencesByActorId: { [support]: sequence },
      erByActorId: { [hybrid]: 195, [carry]: 195 },
    },
    {},
  );
  const result = assessTeam(team, target)!;
  return { team, result };
};
describe("Apport des bonus d’équipe", () => {
  it("isolates ally modifiers without removing the caster’s own damage on either pass", () => {
    const { team, result } = run();
    for (const second of [false, true]) {
      const contribution = compareTeamBuffs(
        team,
        result,
        target,
        hybrid,
        second,
      )!;
      const [a, b, c] = contribution.members;
      expect(a.damage).toBe(0);
      expect(b.damage).toBe(0);
      expect(c.damage).toBeGreaterThan(0);
      expect(c.damage).toBeCloseTo(contribution.total.damage, 6);
      expect(c.dps * contribution.duration).toBeCloseTo(c.damage, 6);
      expect(c.percent).toBeCloseTo((100 * c.damage) / c.without, 6);
      expect(c.percent).toBeGreaterThan(contribution.total.percent!);
    }
    expect(compareTeamBuffs(team, result, target, "unknown")).toBeUndefined();
    const tampered = {
      ...result,
      cycle1: {
        ...result.cycle1,
        damageEvents: result.cycle1.damageEvents.slice(1),
      },
    };
    expect(compareTeamBuffs(team, tampered, target, support)).toBeUndefined();
  });
  it("tracks the recipient and source of each stat and motion change through the pipeline", () => {
    const base = run().result.cycle1;
    const boosted = run(2).result.cycle1;
    const s2 = "lab-shorekeeper-realm-4";
    const bonuses = boosted.damageEvents
      .filter((e) => e.damageOwnerId === carry)
      .flatMap(appliedBonuses);
    expect(
      bonuses.some(
        (b) =>
          b.ownerId === support &&
          b.ruleId === s2 &&
          b.kind === "attack" &&
          b.value === 40,
      ),
    ).toBe(true);
    expect(
      base.damageEvents.flatMap(appliedBonuses).some((b) => b.ruleId === s2),
    ).toBe(false);
    const report = analyzeBuffCoverage(base.damageEvents);
    const mark = report.find(
      (b) =>
        b.provider === hybrid &&
        b.receiver === carry &&
        b.rule === "iuno-outro-heavy-amplification",
    )!;
    expect(mark.count).toBeGreaterThan(0);
    expect(mark.count).toBeLessThan(mark.of);
    expect(mark.percent).toBeGreaterThan(0);
    expect(mark.percent).toBeLessThan(100);
    for (const e of report) expect(e.count).toBeLessThanOrEqual(e.of);
    const j = prepareExample(
      teamExamples.find((p) => p.id === "jinhsi")!,
      samples,
    )!;
    const supportTeam = assessTeam(prepareTeam(j.builds, j.draft, {}), target)!;
    const changed = supportTeam.cycle1.damageEvents
      .filter((e) => e.actionId.endsWith("1304039"))
      .find((e) => e.motionValueContributions?.some((m) => m.value !== 0));
    expect(changed).toBeDefined();
    expect(
      appliedBonuses(changed!).some((v) => v.kind === "motion-value"),
    ).toBe(true);
  });
  it("counts a multichannel rule once and excludes lower or tied highest-only bonuses", () => {
    const r = resolveActiveEffects(
      [20, 30, 30].map((n, i) => ({
        id: "effect-" + i,
        ownerId: support,
        definition: {
          id: "buff-" + i,
          label: "Tier",
          source: { id: "buff", label: "Tier", type: "resonator" as const },
          target: "team" as const,
          rules: [
            {
              id: "rule-" + i,
              label: "Tier",
              accounting: "runtime" as const,
              modifiers: [
                {
                  kind: "crit-damage-bonus" as const,
                  stacking: "highest" as const,
                  value: n,
                },
                {
                  kind: "crit-rate-bonus" as const,
                  stacking: "highest" as const,
                  value: n / 2,
                },
              ],
            },
          ],
        },
      })),
      { actorId: carry, targetId: "target", teamMemberIds: [support, carry] },
    );
    expect(r.damageModifiers.critDamageBonusPercent).toBe(30);
    expect(r.damageModifiers.critRateBonusPercent).toBe(15);
    const exampleHit = run().result.cycle1.damageEvents.find(
      (e) => e.damageOwnerId === carry,
    )!;
    const e = {
      ...exampleHit,
      effectAudit: r.audit,
      motionValueContributions: [],
      runtimeStatContributions: [],
    };
    expect(appliedBonuses(e).map((x) => x.ruleId)).toEqual([
      "rule-1",
      "rule-1",
    ]);
    expect(analyzeBuffCoverage([e])).toMatchObject([
      { provider: support, receiver: carry, count: 1, of: 1, percent: 100 },
    ]);
  });
});
