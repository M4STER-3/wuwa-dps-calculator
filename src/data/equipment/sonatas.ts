import db from "../../../public/data/wuwa/echo-catalog-v1.json";
import type { CombatEffect, Sonata, SonataPieceBonus } from "@/domain/models";
import { equipment, category, cast, signal, source } from "./rules";
import {
  activate,
  atk,
  bonus,
  cd,
  clamp,
  cr,
  elem,
  expire,
  fixed,
  has,
  isDmg,
  perStack,
  product,
  read,
  stat,
  threshold,
  type,
} from "../effects/kit";

type Piece = SonataPieceBonus["pieces"];
// The 1-piece threshold is unique to Shadow of Shattered Dreams. A set
// receives only its documented tiers, never the full effect of a mixed set.
function additions(no: number, name: string): SonataPieceBonus[] {
  const { key, always, buff, define } = equipment(
    "sonata-set:" + no,
    name,
    "sonata",
  );
  const list: SonataPieceBonus[] = [];
  const tier = (pieces: Piece, ...effects: CombatEffect[]) =>
    list.push({ pieces, effects });
  const attack = [isDmg("basicAttack", "heavyAttack")];
  const er = () =>
    tier(2, always("regen", "Recharge +10 %", [stat("energyRegen", 10)]));
  switch (no) {
    case 1:
      tier(2, always("ice", "Glacio +10 %", [bonus(10)], elem("glacio")));
      tier(
        5,
        buff(
          "frost",
          "Glacio +10 % par cumul",
          "action-end",
          15,
          [bonus(perStack(10))],
          { cap: 3, individual: true, when: attack, select: [elem("glacio")] },
        ),
      );
      break;
    case 4:
      tier(2, always("wind", "Aéro +10 %", [bonus(10)], elem("aero")));
      tier(
        5,
        buff("gale", "Aéro après Intro", "intro", 15, [bonus(30)], {
          select: [elem("aero")],
        }),
      );
      break;
    case 6:
      tier(
        5,
        buff(
          "eclipse",
          "Havoc +7,5 % par cumul",
          "action-end",
          15,
          [bonus(perStack(7.5))],
          { cap: 4, individual: true, when: attack, select: [elem("havoc")] },
        ),
      );
      break;
    case 8:
      er();
      tier(
        5,
        buff("outro", "ATQ du personnage suivant", "outro", 15, [atk(22.5)], {
          target: "incoming-resonator",
        }),
      );
      break;
    case 9:
      tier(2, always("attack", "ATQ +10 %", [atk(10)]));
      tier(
        5,
        always("outro", "Outro +60 %", [bonus(60)], category("outroSkill")),
      );
      break;
    case 11:
      tier(2, always("light", "Spectro +10 %", [bonus(10)], elem("spectro")));
      tier(
        5,
        buff(
          "radiance",
          "Taux CRIT après Spectro Frazzle",
          "status-applied",
          15,
          [cr(20)],
          { when: [signal("spectro-frazzle")] },
        ),
        buff(
          "frazzle",
          "Spectro sur dix cumuls",
          "damage-dealt",
          15,
          [bonus(15)],
          {
            when: [
              {
                kind: "or",
                predicates: [
                  {
                    kind: "target-has-status",
                    id: "spectro-frazzle",
                    minStacks: 10,
                  },
                  {
                    kind: "target-has-status",
                    id: "heliacal-ember",
                    minStacks: 10,
                  },
                ],
              },
            ],
            select: [elem("spectro")],
          },
        ),
      );
      break;
    case 12:
      tier(
        5,
        buff("veil", "Havoc du personnage suivant", "outro", 15, [bonus(15)], {
          target: "incoming-resonator",
          select: [elem("havoc")],
        }),
      );
      break;
    case 13:
      er();
      tier(
        5,
        always(
          "coordinated",
          "Attaque coordonnée +80 %",
          [bonus(80)],
          category("coordinated"),
        ),
        buff(
          "critical",
          "ATQ sur critique coordonné",
          "critical-hit",
          4,
          [atk(20)],
          { target: "active-resonator", when: [cast("coordinated")] },
        ),
      );
      break;
    case 18:
      tier(2, always("fire", "Fusion +10 %", [bonus(10)], elem("fusion")));
      tier(
        5,
        buff("team", "Fusion de l’équipe", "action-start", 35, [bonus(15)], {
          target: "team",
          when: [cast("resonanceLiberation")],
          select: [elem("fusion")],
        }),
        buff("self", "Libération +20 %", "action-start", 35, [bonus(20)], {
          when: [cast("resonanceLiberation")],
          select: [type("resonanceLiberation")],
        }),
      );
      break;
    case 21:
      tier(
        3,
        buff(
          "echo",
          "Compétence d’Écho de l’équipe · une espèce",
          "echo-skill",
          30,
          [bonus(4)],
          {
            target: "team",
            select: [type("echoSkill")],
            refresh: "no-refresh",
          },
        ),
      );
      break;
    case 24:
      tier(
        5,
        buff("outro", "ATQ à l’entrée · part fixe", "outro", 15, [atk(15)], {
          target: "incoming-resonator",
          end: "affected-recipient",
        }),
      );
      break;
    case 26:
      tier(2, always("light", "Spectro +10 %", [bonus(10)], elem("spectro")));
      tier(
        5,
        buff(
          "gilded",
          "Spectro +10 % par cumul",
          "damage-dealt",
          5,
          [bonus(perStack(10))],
          { cap: 3, when: [isDmg("basicAttack")], select: [elem("spectro")] },
        ),
        buff(
          "basic",
          "Attaques normales après libération",
          "action-start",
          0,
          [bonus(40)],
          {
            when: [cast("resonanceLiberation"), has(key("gilded"), 3)],
            select: [type("basicAttack")],
            test: [has(key("gilded"), 3)],
          },
        ),
      );
      break;
    case 28:
      tier(
        5,
        buff("mark", "Mousse chromatique", "fusion-burst", 15, []),
        buff(
          "outro",
          "Fusion du personnage suivant",
          "outro",
          15,
          [bonus(25)],
          {
            target: "incoming-resonator",
            when: [has(key("mark"))],
            select: [elem("fusion")],
          },
        ),
      );
      break;
    case 29:
      tier(
        5,
        define("echo", "Taux CRIT des Échos et bonus Aéro", {
          lifecycle: fixed(5),
          triggers: [
            {
              event: "damage-dealt",
              predicates: [isDmg("echoSkill")],
              operations: [activate(key("echo"))],
            },
          ],
          rules: [
            { mods: [cr(20)], select: [type("echoSkill")] },
            { mods: [bonus(15)], select: [elem("aero")] },
          ],
        }),
      );
      break;
    case 30: {
      const snow = key("snow"),
        crit = key("crit");
      tier(
        5,
        buff(
          "chafe",
          "Glacio après Glacio Chafe",
          "status-applied",
          15,
          [bonus(10)],
          { when: [signal("glacio-chafe")], select: [elem("glacio")] },
        ),
        define("snow", "Snowfall", {
          rules: [],
          lifecycle: fixed(15),
          triggers: [
            {
              event: "status-applied",
              predicates: [signal("glacio-chafe")],
              cooldown: { seconds: 25, scope: "owner" },
              operations: [activate(snow)],
            },
            {
              event: "damage-dealt",
              predicates: [isDmg("resonanceLiberation"), has(snow)],
              operations: [expire(snow), activate(crit)],
            },
            {
              event: "outro",
              predicates: [has(snow)],
              operations: [expire(snow), activate(key("relay"))],
            },
          ],
        }),
        define("crit", "Snowfall · taux CRIT", {
          rules: [{ mods: [cr(25)] }],
          lifecycle: fixed(6, {
            extension: { seconds: 4, limitSeconds: 30, maxExtensions: 6 },
          }),
          triggers: [
            {
              event: "damage-dealt",
              predicates: [isDmg("resonanceLiberation"), has(crit)],
              cooldown: { scope: "owner", seconds: 0.5 },
              operations: [{ kind: "extend-effect", effectId: crit }],
            },
          ],
        }),
        define("relay", "Snowfall · Glacio du personnage suivant", {
          target: "incoming-resonator",
          rules: [{ mods: [bonus(25)], select: [elem("glacio")] }],
          lifecycle: fixed(15),
          triggers: [],
        }),
      );
      break;
    }
    case 31:
      tier(
        5,
        buff(
          "boost",
          "Rupture de l’équipe",
          "status-applied",
          30,
          [stat("tuneBreakBoost", 20)],
          {
            target: "team",
            when: [signal("tune-rupture-shifting", "tune-strain-shifting")],
          },
        ),
      );
      break;
    case 32:
      tier(
        1,
        buff(
          "hack",
          "Normales et lourdes après Hack",
          "status-applied",
          15,
          [bonus(35)],
          {
            when: [signal("hack-shifting")],
            select: [type("basicAttack", "heavyAttack")],
          },
        ),
      );
      break;
    case 33:
      er();
      tier(
        5,
        define("feather", "Plume de Xuanling", {
          lifecycle: fixed(15),
          rules: [
            { mods: [cr(20)] },
            { mods: [bonus(35)], select: [type("heavyAttack")] },
          ],
          triggers: [
            {
              event: "status-applied",
              predicates: [signal("havoc-bane")],
              operations: [activate(key("feather"))],
            },
          ],
        }),
        buff(
          "chongming",
          "ATQ de l’équipe",
          "status-applied",
          10,
          [atk(clamp(product(0.1, read("energyRegen", "panel")), 0, 25))],
          { target: "team", when: [signal("glacio-chafe")] },
        ),
      );
      break;
    case 34:
      tier(2, always("aero", "Aéro +10 %", [bonus(10)], elem("aero")));
      tier(
        5,
        define("strain", "Tune Strain", {
          lifecycle: fixed(15),
          rules: [
            { mods: [cd(20)] },
            { mods: [bonus(30)], select: [elem("aero")] },
          ],
          triggers: [
            {
              event: "status-applied",
              predicates: [signal("tune-strain-shifting")],
              operations: [activate(key("strain"))],
            },
          ],
        }),
      );
      break;
    case 35:
      tier(2, always("hp", "PV +10 %", [stat("hp", 10, "percent")]));
      tier(
        5,
        define("shield", "Boucliers", {
          rules: [
            { mods: [cr(perStack(5))] },
            { mods: [bonus(threshold(4, 15))], select: [elem("fusion")] },
          ],
          lifecycle: fixed(5, {
            stacks: { kind: "shared", max: 4, initial: 0 },
          }),
          triggers: [
            {
              event: "shield-gained",
              cooldown: { scope: "owner", seconds: 0.5 },
              operations: [
                activate(key("shield")),
                {
                  kind: "gain-stacks",
                  effectId: key("shield"),
                  amount: { kind: "constant", value: 1 },
                },
              ],
            },
          ],
        }),
      );
      break;
  }
  return list;
}
export function completeSonatas(old: readonly Sonata[]): Sonata[] {
  const all = [...old];
  for (const row of db.sonataSets) {
    const n = Number(row.id.split(":")[1]);
    const pieces = additions(n, row.name);
    const i = all.findIndex((s) => s.id === row.id);
    if (i < 0) {
      if (!pieces.length) throw Error("Missing Sonata " + row.id);
      all.push({ ...row, pieceBonuses: pieces, source });
      continue;
    }
    if (!pieces.length) continue;
    const before = all[i],
      bonuses = [...(before.pieceBonuses ?? [])];
    for (const p of pieces) {
      const j = bonuses.findIndex((s) => s.pieces === p.pieces);
      if (j < 0) bonuses.push(p);
      else
        bonuses[j] = {
          ...bonuses[j],
          effects: [...(bonuses[j].effects ?? []), ...(p.effects ?? [])],
        };
    }
    all[i] = { ...before, pieceBonuses: bonuses };
  }
  return all;
}
