import { describe, expect, it } from "vitest";
import { samples } from "@/features/lab/samples";
import {
  auditEntries,
  auditParty,
  auditRates,
  auditSummary,
  caseLink,
  difference,
} from "./audit-reference";
import { coverage, rotationAudit } from "./rotation-audit";
import { referenceFromLink, prepareExample } from "./team-examples";
import { assessTeam, prepareTeam } from "./team-lab";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";
import { teamExamples } from "@/data/team-examples";

describe("Tableau de référence", () => {
  it("uses every eligible rotation and rank, with the same timing coverage as the calculator", () => {
    const roster = rotationAudit(samples);
    expect(auditSummary.roster).toEqual(coverage(roster));
    expect(auditEntries.length).toBe(roster.length);
    expect(auditSummary.tests).toBe(
      auditEntries.reduce((n, r) => n + r.cases.length, 0),
    );
    expect(auditSummary.teams).toBe(teamExamples.length);
    for (const sc of roster) {
      const row = auditEntries.find((r) => r.id === sc.id)!;
      expect(row.owner).toBe(sc.resonatorId);
      expect(row.cases.map((c) => c.s)).toEqual(
        Array.from({ length: sc.max - sc.min + 1 }, (_, i) => i + sc.min),
      );
      expect([row.casts, row.durations, row.hits, row.known]).toEqual([
        sc.casts,
        sc.durations,
        sc.hits,
        sc.impacts,
      ]);
      expect(row.actions).toHaveLength(sc.steps);
      expect(
        row.allies.filter((a) => a.sequence === null).map((a) => a.name),
      ).toEqual([row.name]);
      for (const c of row.cases) {
        expect(c.time).toBeGreaterThan(0);
        expect(c.duration).toBeGreaterThan(0);
        const rates = auditRates(c);
        expect(rates.solo).toBeGreaterThan(0);
        expect(rates.team).toBeGreaterThanOrEqual(rates.contribution);
        expect(rates.share).toBeCloseTo(
          (100 * rates.contribution) / rates.team,
          8,
        );
        const ref = referenceFromLink(
          new URL(caseLink(row, c), "https://example.test/").searchParams,
        )!;
        expect([ref.plan.id, ref.owner, ref.sequence, ref.scenario]).toEqual([
          row.group,
          row.owner,
          c.s,
          row.id,
        ]);
        expect(auditParty(row, c)).toContain(row.name + " S" + c.s);
      }
    }
    expect(difference(4, 0)).toBeNull();
    expect(difference(15, 10)).toBe(50);
  });
  it("reproduces the same damage and duration in Teams without changing the model", () => {
    for (const r of auditEntries.filter((r) =>
      ["augusta", "calcharo", "iuno", "sanhua", "jinhsi", "qiuyuan"].includes(
        r.owner,
      ),
    )) {
      const c = r.cases.at(-1)!;
      const ref = referenceFromLink(
        new URL(caseLink(r, c), "https://example.test/").searchParams,
      )!;
      const { builds, draft } = prepareExample(ref.plan, samples, ref)!;
      const i = r.position - 1;
      const sequence = builds[i].sequence;
      const t = prepareTeam(builds, draft, {});
      expect(t.blocks[i].scenarioId).toBe(r.id);
      const result = assessTeam(t, DEFAULT_LAB_TARGET)!;
      expect(result.dps.available).toBe(true);
      expect(result.dps.totalExpectedDamage).toBeCloseTo(c.team, 1);
      expect(result.dps.byActor[draft.actorIds[i]].expectedDamage).toBeCloseTo(
        c.personal,
        1,
      );
      expect(result.dps.durationSeconds).toBeCloseTo(c.duration, 6);
      expect(builds[i].sequence).toBe(sequence);
    }
  });
  it("rejects links with mixed characters, ineligible ranks or invalid team IDs", () => {
    const r = auditEntries.find((r) => r.cases[0].s > 0)!;
    for (const [k, v] of [
      ["s", "0"],
      ["s", "7"],
      ["s", ""],
      ["s", "01"],
      ["rotation", "test"],
      ["trio", "fake"],
      ["personnage", "wrong"],
    ]) {
      const q = new URL(caseLink(r, r.cases[0]), "https://example.test/")
        .searchParams;
      q.set(k, v);
      expect(referenceFromLink(q)).toBeUndefined();
    }
  });
});
