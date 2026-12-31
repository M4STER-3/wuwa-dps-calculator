import { describe, expect, it } from "vitest";
import * as db from "@/data/lab-catalog";
import { characterPoint, weaponPoint } from "@/data/lab-projection";
import { createBuildFromPreset } from "./character-box";
import { starterEchoes, starterSets } from "./echo-starter";
import { gearPreview } from "./lab-gear";
import { equipEchoes, equippedEchoId } from "./equipped-echo";
import {
  resolvePersonalLoadout,
  runRotationLab,
  DEFAULT_LAB_TARGET,
} from "./personal-dps-lab";
import { buildTeamActorInputs } from "./team-rotation-builder";
import { adaptPersonalRotationToTeamBlock } from "./team-personal-rotation-adapter";
import { resolveEchoLoadoutV1 } from "@/game-data/echo-loadout";
import { echoLoadoutCatalog } from "./personal-sonata-loadout";
const build = (id: string) =>
  createBuildFromPreset(
    db.presets.find((x) => x.resonatorId === id)!,
    { id, now: "2026-11-06" },
  );
const set = starterEchoes("sonata-set:27", "fusion", "attack", "crit-rate");
describe("Equipment projection and shared workshop", () => {
  it("validates every quick 4-3-3-1-1 option against the exact roll and slot catalogue", () => {
    expect(starterSets.length).toBe(33);
    for (const s of starterSets) {
      const b = starterEchoes(s.id, "electro", "hp", "healing-bonus", true);
      expect(resolveEchoLoadoutV1(echoLoadoutCatalog, b).totalCost).toBe(12);
      expect(b.echoes.map((e) => e.substats)).toEqual([[], [], [], [], []]);
    }
  });
  it("never adds an equipped main stat twice, including when swapping and returning", () => {
    const plain = build("jiyan");
    const current = gearPreview(plain, equipEchoes(plain, set), "delta");
    expect(current.finalStats.critRate).toBeCloseTo(
      plain.finalStats.critRate + 22,
    );
    expect(current.finalStats.elementalDamageBonus.fusion).toBe(60);
    expect(
      gearPreview(current, equipEchoes(current, set), "delta").finalStats,
    ).toEqual(current.finalStats);
    const back = gearPreview(current, equipEchoes(current, undefined), "delta");
    expect(back.finalStats.attack).toBeCloseTo(plain.finalStats.attack, 6);
    expect(back.finalStats.critRate).toBeCloseTo(plain.finalStats.critRate);
    expect(back.mainEchoId).toBeUndefined();
  });
  it("rebases percentage rolls on the new levels and preserves manual fixed additions", () => {
    const saved = build("jiyan");
    const current = gearPreview(saved, equipEchoes(saved, set), "calculated");
    current.finalStats.attack += 85;
    const draft = {
      ...current,
      characterLevel: 50,
      weapon: { ...current.weapon, level: 45 },
    };
    const next = gearPreview(current, draft, "delta");
    const base =
      characterPoint("jiyan", 50)!.attack +
      weaponPoint(saved.weapon.weaponId, 45)!.baseAttack;
    expect(next.finalStats.attack).toBeCloseTo(
      base * 1.36 + 150 + 100 + 100 + 85,
      6,
    );
    expect(gearPreview(current, draft, "manual").finalStats).toEqual(
      current.finalStats,
    );
    expect(
      gearPreview(current, draft, "calculated").finalStats.attack + 85,
    ).toBeCloseTo(next.finalStats.attack);
  });
  it("applies the rank-dependent permanent passive once", () => {
    const a = build("sanhua");
    const b = gearPreview(
      a,
      { ...a, weapon: { ...a.weapon, rank: 5 } },
      "delta",
    );
    expect(b.finalStats.energyRegen - a.finalStats.energyRegen).toBeCloseTo(
      12.8,
    );
  });
  it("uses the current slot even when an older save still names a different main Echo", () => {
    const a = build("verina");
    const draft = { ...a, echoLoadout: set };
    expect(equippedEchoId(draft)).toBe("sigillum");
    const own = resolvePersonalLoadout(draft);
    expect(own.mainEcho?.id).toBe("sigillum");
    const sim = runRotationLab(
      own,
      draft.finalStats,
      DEFAULT_LAB_TARGET,
    )!.simulation;
    expect(sim.perAction["sigillum-skill"]).toBeDefined();
    expect(sim.perAction["fallacy-blast"]).toBeUndefined();
    const t = buildTeamActorInputs([draft], db);
    expect(t.actors[0].mainEcho?.id).toBe("sigillum");
    expect(adaptPersonalRotationToTeamBlock(t.actors[0]).diagnostics).toEqual(
      [],
    );
    const unequipped = equipEchoes(draft, undefined);
    expect(
      runRotationLab(
        resolvePersonalLoadout(unequipped),
        draft.finalStats,
        DEFAULT_LAB_TARGET,
      )!.simulation.perAction["fallacy-blast"],
    ).toBeUndefined();
  });
  it("does not grant a main skill to a configuration that leaves the active slot empty", () => {
    const actual = equipEchoes(build("chisa"), { echoes: set.echoes.slice(1) });
    expect(equippedEchoId(actual)).toBeUndefined();
    expect(actual.sonataId).toBeUndefined();
  });
});
