import { describe, expect, it } from "vitest";
import * as db from "@/data/lab-catalog";
import { weaponKey, weaponSourceId } from "@/data/lab-projection";
import { createBuildFromPreset } from "./character-box";
import { starterEchoes, starterSets } from "./echo-starter";
import { equipEchoes } from "./equipped-echo";
import { gearPreview } from "./lab-gear";
import {
  calculateActionLab,
  DEFAULT_LAB_TARGET,
  resolvePersonalLoadout,
  simulateRotationLab,
} from "./personal-dps-lab";
import type { Sequence, UserBuild } from "./models";
import {
  buildSequentialTeamCycle,
  buildTeamActorInputs,
} from "./team-rotation-builder";
import { adaptPersonalRotationToTeamBlock } from "./team-personal-rotation-adapter";
import { validateTeamCycle } from "./team-dps-cycle";
const base = (id: string, sequence: Sequence = 0): UserBuild => ({
  ...createBuildFromPreset(
    db.presets.find((p) => p.resonatorId === id)!,
    { id, now: "2026-12-31T10:00:00Z" },
  ),
  sequence,
});
const weapon = (b: UserBuild, id: number, rank = 1) => ({
  ...b,
  weapon: { weaponId: weaponKey(String(id)), rank, level: 90 },
});
const solo = (b: UserBuild) =>
  simulateRotationLab(
    resolvePersonalLoadout(b),
    b.finalStats,
    DEFAULT_LAB_TARGET,
  )!;
function team(...builds: UserBuild[]) {
  const { actors, diagnostics } = buildTeamActorInputs(builds, db);
  expect(diagnostics).toEqual([]);
  const cycle = buildSequentialTeamCycle(
    actors.map(
      (a) => adaptPersonalRotationToTeamBlock(a, a.resonanceMode).rotation,
    ),
  );
  const r = validateTeamCycle({
    actors,
    activeActorId: cycle.startingActorId!,
    steps: cycle.steps,
    target: DEFAULT_LAB_TARGET,
    timingPolicy: "theoretical",
    handoffPolicy: "scripted",
    waitForCooldowns: true,
  });
  expect(r.cycle1.diagnostics).toEqual([]);
  return r.cycle1;
}
describe("Lab · equipment contracts", () => {
  it("binds the five levels of all 120 weapons without unresolved rank expressions", () => {
    const ids = new Set<string>();
    for (const w of db.weapons) {
      const id = weaponSourceId(w.id);
      if (!id) continue;
      expect(ids.has(id)).toBe(false);
      ids.add(id);
      const r = db.resonators.find(
        (v) =>
          v.weaponType === w.type &&
          db.presets.some((p) => p.resonatorId === v.id) &&
          !v.id.startsWith("fixture"),
      )!;
      for (const rank of [1, 2, 3, 4, 5]) {
        const l = resolvePersonalLoadout(weapon(base(r.id), Number(id), rank));
        expect(
          l.weapon?.notes?.some((n) => n.includes("Aucun passif")),
          w.name,
        ).toBeFalsy();
        expect(
          JSON.stringify(l.effects.filter((e) => e.source.type === "weapon")),
        ).not.toContain('"kind":"rank"');
      }
    }
    expect(ids.size).toBe(120);
  });
  it("keeps all rough starter sets legal and all echo casts identifiable", () => {
    const casts = db.mainEchoes.filter((e) => !e.id.startsWith("fixture"));
    expect(new Set(casts.map((e) => e.action?.id)).size).toBe(178);
    for (const entry of casts) {
      const b = { ...base("sanhua"), mainEchoId: entry.id };
      expect(entry.action!.cooldownSeconds).toBeGreaterThan(0);
      expect(resolvePersonalLoadout(b).mainEcho?.action?.id).toBe(
        entry.action!.id,
      );
    }
    expect(starterSets).toHaveLength(33);
    for (const s of starterSets) {
      const b = equipEchoes(
        base("sanhua"),
        starterEchoes(s.id, "glacio", "attack", "crit-rate"),
      );
      expect(b.echoLoadout?.echoes).toHaveLength(5);
      expect(resolvePersonalLoadout(b).mainEcho?.action).toBeDefined();
      expect(equipEchoes(b, undefined).mainEchoId).toBeUndefined();
    }
  });
  it("uses physical resistance and the flat component once per hit", () => {
    const b = { ...base("sanhua"), mainEchoId: "echo:6000041" };
    const l = resolvePersonalLoadout(b);
    const v = calculateActionLab({
      loadout: l,
      actionId: l.mainEcho!.action!.id,
      stats: b.finalStats,
      target: { ...DEFAULT_LAB_TARGET, physicalResistance: 0.31 },
    })!.damage;
    if (v.status !== "supported" || v.formula !== "standard-damage-v0.1")
      throw Error("Expected an Echo hit");
    expect(v.element).toBe("physical");
    expect(v.baseElementalResistance).toBe(0.31);
    expect(v.elementalDamageBonusPercent).toBe(0);
    expect(v.baseAbilityDamage).toBeCloseTo(0.48 * b.finalStats.attack + 96);
  });
  it("gates the main passive of Sigillum on its wearer", () => {
    const mainEchoId = "echo:6000191";
    expect(
      resolvePersonalLoadout({ ...base("aemeath"), mainEchoId }).mainEcho
        ?.effects?.length,
    ).toBeGreaterThan(0);
    expect(
      resolvePersonalLoadout({ ...base("verina"), mainEchoId }).mainEcho
        ?.effects,
    ).toEqual([]);
  });
  it("accounts for the permanent Ages of Harvest line once, including swaps back", () => {
    const old = base("jinhsi"),
      updated = gearPreview(old, weapon(old, 21010026, 5), "delta");
    expect(
      updated.finalStats.elementalDamageBonus.spectro -
        old.finalStats.elementalDamageBonus.spectro,
    ).toBeCloseTo(12);
    expect(
      gearPreview(updated, old, "delta").finalStats.elementalDamageBonus
        .spectro,
    ).toBeCloseTo(old.finalStats.elementalDamageBonus.spectro);
    expect(
      gearPreview(old, weapon(old, 21010026, 5), "manual").finalStats,
    ).toEqual(old.finalStats);
  });
  it("applies refinement and stack count separately, and clamps to the cap", () => {
    const b = weapon(base("calcharo"), 21010015, 5);
    const l = resolvePersonalLoadout(b),
      e = l.effects.find(
        (x) => x.source.type === "weapon" && x.lifecycle?.stacks,
      )!;
    function bonus(n: number) {
      const d = calculateActionLab({
        loadout: l,
        actionId: "calcharo-liberation",
        stats: b.finalStats,
        target: DEFAULT_LAB_TARGET,
        manualEffectIds: [e.id],
        manualStacks: { [e.id]: n },
      })!.damage;
      if (d.status !== "supported" || d.formula !== "standard-damage-v0.1")
        throw Error("Expected Liberation");
      return d.allDamageBonusPercent;
    }
    expect(bonus(1)).toBe(14);
    expect(bonus(2)).toBe(28);
    expect(bonus(9)).toBe(42);
  });
  it("uses the current wearer for a shared weapon and only buffs the intended category", () => {
    const b = base("jiyan"),
      r1 = solo(weapon(b, 21010016, 1)),
      r5 = solo(weapon(b, 21010016, 5));
    expect(r5.personalDamage.expected).toBeGreaterThan(
      r1.personalDamage.expected,
    );
    const active = r5.audits.find(
      (a) => a.effectiveDamageType === "heavyAttack",
    );
    expect(active?.damage.status).toBe("supported");
    expect(
      solo(weapon(base("augusta"), 21010016, 1)).audits.some((a) =>
        a.activeEffectIds.some((id) => id.endsWith("-summit")),
      ),
    ).toBe(true);
  });
});
describe("Lab · support timing", () => {
  it.each([
    weapon(base("iuno"), 21040013, 5),
    weapon(base("baizhi"), 21050044, 1),
    weapon(base("buling"), 21050013, 5),
    equipEchoes(
      base("iuno"),
      starterEchoes("sonata-set:7", "aero", "attack", "crit-rate"),
    ),
    weapon(base("sanhua"), 21020023, 1),
    base("brant", 4),
  ])(
    "resolves the same support events at the first cast of $resonatorId",
    (b) => {
      const p = solo(b),
        t = team(b);
      expect(p.personalDamage.expected).toBeCloseTo(
        t.totalResolvedDamage.expected,
        4,
      );
      for (const [kind, expected] of [
        ["heal-applied", t.healingEvents],
        ["shield-gained", t.shieldEvents],
      ] as const) {
        const rows = p.eventLog.filter(
          (e) => e.kind === kind && typeof e.payload?.amount === "number",
        );
        expect(rows).toHaveLength(expected.length);
        rows.forEach((v, i) =>
          expect(Number(v.payload?.amount)).toBeCloseTo(
            expected[i].result.amount,
            5,
          ),
        );
      }
      expect(t.healingEvents.length + t.shieldEvents.length).toBeGreaterThan(0);
    },
  );
  it("triggers Glory’s Favor at most twice a second and never deals phantom damage", () => {
    const t = team(base("augusta", 5));
    const shields = t.shieldEvents;
    expect(shields.length).toBeGreaterThan(2);
    for (let i = 1; i < shields.length; i++)
      expect(
        shields[i].timestamp - shields[i - 1].timestamp,
      ).toBeGreaterThanOrEqual(0.5 - 1e-8);
    expect(shields[0].result.audit.bonusPercent).toBe(50);
    expect(t.damageEvents.some((e) => e.actionId.endsWith("proc-glory"))).toBe(
      false,
    );
    expect(
      t.damageEvents.some(
        (e) =>
          e.damage.status === "supported" &&
          e.damage.formula === "standard-damage-v0.1" &&
          e.damage.defenseIgnore > 0,
      ),
    ).toBe(true);
  });
  it("restores HP once per Chaos Theory cast and grants the correct party buff", () => {
    const ally = base("jiyan"),
      sk = base("shorekeeper"),
      t = team(sk, ally);
    const event = t.healingEvents.filter((e) =>
      e.sourceEntityId.endsWith("1505010"),
    );
    expect(event).toHaveLength(1);
    expect(event[0].result.audit.scalingAttribute).toBe("hp");
    const atk = (rank: number) =>
      team(weapon(sk, 21050036, rank), ally).damageEvents.find(
        (e) => e.damageOwnerId === "team-build-jiyan",
      )!.scalingStats.attack;
    expect(atk(5) - atk(1)).toBeCloseTo(
      resolvePersonalLoadout(ally).baseStatBasis!.attack! * 0.14,
    );
  });
});
describe("Single Outro per switch", () => {
  it.each([0, 6] as const)(
    "keeps Lynae S%i in the correct form and never replays the solo cleanup twice",
    (sequence) => {
      const a = base("lynae", sequence);
      const { actors } = buildTeamActorInputs([a, base("sanhua")], db);
      const cycle = buildSequentialTeamCycle(
        actors.map(
          (x) => adaptPersonalRotationToTeamBlock(x, x.resonanceMode).rotation,
        ),
      );
      const input = {
        actors,
        activeActorId: cycle.startingActorId!,
        steps: cycle.steps,
        target: DEFAULT_LAB_TARGET,
        timingPolicy: "theoretical" as const,
        waitForCooldowns: true,
      };
      const t = validateTeamCycle({ ...input, handoffPolicy: "scripted" });
      expect(t.repeatability).toBe("repeatable");
      for (const pass of [t.cycle1, t.cycle2]) {
        expect(
          pass.eventLog.filter(
            (e) => e.kind === "outro" && e.actorId === "team-build-lynae",
          ),
        ).toHaveLength(1);
        const state = pass.finalState.actorsById["team-build-lynae"]!;
        expect(state.currentForm).toBe(
          sequence === 6 ? "Kaleidoscopic Parade" : "Optical Sampling Stage",
        );
        expect(state.resources.lumiflow.max).toBe(sequence === 6 ? 360 : 120);
      }
      expect(
        t.cycle2.finalState.actorsById["team-build-lynae"]!.resources.lumiflow
          .current,
      ).toBe(sequence === 6 ? 120 : 0);
      const strict = validateTeamCycle({
        ...input,
        handoffPolicy: "resources",
      });
      expect(
        strict.cycle1.eventLog.filter((e) => e.kind === "outro"),
      ).toHaveLength(0);
    },
  );
});
