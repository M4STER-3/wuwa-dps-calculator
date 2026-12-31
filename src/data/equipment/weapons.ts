/** Passive refinements from the August 2026 Encore release. Binding uses
 * source IDs and explicit cast categories. Never parse equipment prose.
 * Base-panel bonuses are owned by permanent-weapon-stats and lab-gear. */
import type {
  CombatAction,
  CombatEffect,
  Resonator,
  Weapon,
} from "@/domain/models";
import type {
  CombatEventKind,
  CombatPredicate,
  EffectSelector,
  TriggerDefinition,
  TriggerOperation,
} from "@/domain/effect-models";
import { weaponSourceId } from "../lab-projection";
import {
  activate,
  amp,
  atk,
  bonus,
  cd,
  cr,
  elem,
  emit,
  expire,
  fixed,
  gain,
  has,
  isDmg,
  mod,
  not,
  product,
  stacks,
  stat,
  threshold,
  type,
  when,
  type Val,
} from "../effects/kit";
import {
  cast,
  category,
  equipment,
  ranked,
  signal,
  source,
  type Mods,
} from "./rules";

const ba = "basicAttack",
  ha = "heavyAttack",
  skill = "resonanceSkill",
  liberation = "resonanceLiberation",
  intro = "introSkill",
  echo = "echoSkill";
const twelve = ranked(12, 15, 18, 21, 24),
  eight = ranked(8, 10, 12, 14, 16),
  ten = ranked(10, 12.5, 15, 17.5, 20);
const four = ranked(4, 5, 6, 7, 8),
  six = ranked(6, 7.5, 9, 10.5, 12),
  twenty = ranked(20, 25, 30, 35, 40),
  twentyFour = ranked(24, 30, 36, 42, 48);
const thirty = ranked(30, 37.5, 45, 52.5, 60),
  thirtySix = ranked(36, 45, 54, 63, 72),
  fortyEight = ranked(48, 60, 72, 84, 96);
const energy = ranked(6, 7, 8, 9, 10);
const hpAbove = (value: number): CombatPredicate =>
  not({ kind: "number", field: "actorHpRatio", comparison: "lte", value });
const hpBelow = (value: number): CombatPredicate =>
  not({ kind: "number", field: "actorHpRatio", comparison: "gte", value });
const tagged = (id: string): CombatPredicate => ({
  kind: "target-has-status",
  id,
});
const field = (value: boolean): CombatPredicate => ({
  kind: "on-field",
  value,
});
const negatives = [
  "spectro-frazzle",
  "havoc-bane",
  "aero-erosion",
  "fusion-burst",
  "electro-flare",
  "precise-hiyuki-glacio-bite-status",
  "glacio-chafe",
];
const affected: CombatPredicate = {
  kind: "or",
  predicates: negatives.map(tagged),
};
const def = (value: Val) => mod("defense-ignore", product(0.01, value));
const resist = (value: Val) => mod("resistance-ignore", product(0.01, value));
const stack = (value: Val) => product(stacks, value);
const damage = (...args: Parameters<typeof type>) => [type(...args)];
const event = (signal: string, delaySeconds: number): TriggerOperation => ({
  kind: "emit-event",
  eventKind: "custom",
  signal,
  delaySeconds,
});
const cooldown = (seconds: number) => ({ seconds, scope: "owner" as const });
const unknown = { value: null, confidence: "unknown" as const };
type Trigger = Omit<TriggerDefinition, "id">;
const specific: Record<number, string> = {
  50066: "phrolova",
  50076: "denia",
  30046: "lynae",
  10066: "mornye",
  20066: "qiuyuan",
  10026: "jinhsi",
  30036: "galbrena",
  40046: "iuno",
  20086: "hiyuki",
};
export function weaponForWearer(
  w: Weapon | undefined,
  r: Resonator | undefined,
  rank: number,
): Weapon | undefined {
  if (
    !w ||
    !r ||
    w.type !== r.weaponType ||
    !Number.isInteger(rank) ||
    rank < 1 ||
    rank > 5
  )
    return w;
  const code = Number(weaponSourceId(w.id)) - 21000000;
  if (!Number.isFinite(code)) return w;
  const keep = specific[code] === r.id;
  const { key, define, buff, always } = equipment(
    w.id,
    w.name,
    "weapon",
    code === 20076
      ? {
          // Preserve the aliases in existing manually selected bonus panels.
          attr: "everbright-r1-base",
          stars: "everbright-r1-liberation",
        }
      : {},
  );
  const effects: CombatEffect[] = keep ? [...(w.effects ?? [])] : [],
    notes: string[] = [],
    followUps: CombatAction[] = [];
  const add = (...items: CombatEffect[]) => effects.push(...items);
  const note = (message: string) => notes.push(w.name + " · " + message);
  const restore = (
    kind: "concerto-energy" | "resonance-energy",
    amount: Val,
    trigger: CombatEventKind,
    predicates: CombatPredicate[],
    icd = 20,
  ) => {
    const resource = r.combat?.resources.find((x) => x.semantic === kind);
    if (!resource) {
      note(
        (kind === "concerto-energy"
          ? "L’énergie de Concerto"
          : "L’énergie de résonance") + " n’est pas suivie pour ce personnage.",
      );
      return;
    }
    add(
      define(
        kind,
        kind === "concerto-energy" ? "Concerto" : "Énergie de résonance",
        {
          rules: [],
          triggers: [
            {
              event: trigger,
              predicates,
              ...(icd ? { cooldown: cooldown(icd) } : {}),
              operations: [
                {
                  kind: "resource",
                  resourceId: resource.id,
                  operation: "gain",
                  amount,
                },
              ],
            },
          ],
        },
      ),
    );
  };
  function heal(
    amount: Val,
    trigger: CombatEventKind,
    when: CombatPredicate[],
    icd: number,
  ) {
    if (amount.kind !== "rank") throw Error("Rangs de soin manquants");
    const id = key("recovery");
    followUps.push({
      id,
      name: w!.name + " · Soin personnel",
      level: 10,
      talent: echo,
      multipliers: [],
      damageType: echo,
      source,
      castDurationSeconds: unknown,
      recoverySeconds: unknown,
      hitTimingsSeconds: unknown,
      outcomes: {
        target: "self",
        healingByTalentLevel: {
          10: {
            percent: amount.values[rank]!,
            flat: 0,
            scalingAttribute: "hp",
          },
        },
      },
    });
    add(
      define("heal", "Soin personnel", {
        rules: [],
        triggers: [
          {
            event: trigger,
            predicates: when,
            cooldown: cooldown(icd),
            operations: [emit(id)],
          },
        ],
      }),
    );
  }
  const battle = (
    name: string,
    label: string,
    trigger: CombatEventKind,
    seconds: number,
    mods: Mods,
    select: EffectSelector[],
    when: CombatPredicate[] = [],
    cap?: number,
    icd?: number,
  ) => buff(name, label, trigger, seconds, mods, { select, when, cap, icd });
  const casting = (
    name: string,
    label: string,
    seconds: number,
    mods: Mods,
    select: EffectSelector[],
    casts: string[],
    cap?: number,
    icd?: number,
  ) =>
    battle(
      name,
      label,
      "action-start",
      seconds,
      mods,
      select,
      [cast(...casts)],
      cap,
      icd,
    );
  const hits = (
    name: string,
    label: string,
    seconds: number,
    mods: Mods,
    select: EffectSelector[],
    when: CombatPredicate[],
    cap?: number,
    icd?: number,
  ) =>
    battle(name, label, "damage-dealt", seconds, mods, select, when, cap, icd);
  const all = (v: Val) =>
    add(
      always(
        "attr",
        "Bonus d’attribut",
        [bonus(v)],
        elem("aero", "glacio", "electro", "fusion", "havoc", "spectro"),
      ),
    );
  const finish = (): Weapon => ({ ...w, effects, notes, followUps });
  const low = hpBelow([0.4, 0.5, 0.6, 0.7, 0.8][rank - 1]!);
  const attackHits = [isDmg(ba, ha)];
  const healAmount = ranked(5, 6.25, 7.5, 8.75, 10);
  if ([10066, 10024, 20024, 30024, 40024, 50024].includes(code))
    restore("concerto-energy", eight, "action-start", [cast(skill)]);
  if ([50036, 50096].includes(code))
    restore("concerto-energy", eight, "action-start", [cast(liberation)]);
  if (keep) return finish();
  // Shared training, guardian, energy and Battle Pass families.
  switch (code % 10000) {
    case 11:
    case 12:
    case 24:
      return finish();
    case 13:
      add(buff("night", "ATQ après Intro", "intro", 10, [atk(eight)]));
      return finish();
    case 43:
      restore("resonance-energy", ranked(8, 9, 10, 11, 12), "action-start", [
        cast(skill),
      ]);
      return finish();
    case 53:
      add(
        always(
          "guardian",
          "Bonus de dégâts",
          [bonus(twelve)],
          code === 10053 || code === 50053
            ? type(ba, ha)
            : type(code === 40053 ? liberation : skill),
        ),
      );
      return finish();
    case 84:
      restore("resonance-energy", energy, "action-start", [cast(skill)]);
      add(
        casting(
          "star",
          "ATQ après compétence",
          16,
          [atk(ten)],
          [],
          [skill],
          undefined,
          20,
        ),
      );
      return finish();
    case 94:
      add(
        hits(
          "curse",
          "ATQ contre une cible sous effet négatif",
          10,
          [atk(stack(four))],
          [],
          [affected],
          4,
          1,
        ),
      );
      return finish();
    case 104:
      if (code !== 30104 && code !== 50104) {
        const select = damage(code === 10104 ? ha : liberation);
        add(
          casting(
            "power",
            "ATQ après libération",
            15,
            [atk(ranked(7.2, 11.1, 15.1, 19, 23))],
            [],
            [liberation],
          ),
          casting(
            "light",
            "Bonus de dégâts",
            15,
            [bonus(ranked(10.8, 16.7, 22.6, 28.6, 34.5))],
            select,
            [liberation],
          ),
        );
        return finish();
      }
  }
  switch (code) {
    case 10023:
      heal(ranked(3, 3.75, 4.5, 5.25, 6), "action-start", [cast(skill)], 12);
      break;
    case 20023:
      heal(healAmount, "action-start", [cast(liberation)], 20);
      break;
    case 30023:
      heal(
        ranked(1.6, 2, 2.4, 2.8, 3.2),
        "action-start",
        [cast("dodge-counter")],
        6,
      );
      note(
        "Le soin requiert une contre-attaque d’esquive explicitement indiquée.",
      );
      break;
    case 40023:
      heal(ranked(0.5, 0.65, 0.8, 0.95, 1.1), "damage-dealt", [isDmg(ba)], 3);
      break;
    case 50023:
      heal(healAmount, "intro", [], 20);
      break;
    case 10063:
      restore("concerto-energy", four, "intro", [], 0);
      restore("resonance-energy", four, "outro", [], 0);
      break;
    case 10034:
      add(
        define("strong", "ATQ au-dessus de 80 % de PV", {
          rules: [{ mods: [atk(twelve)], test: [hpAbove(0.8)] }],
        }),
      );
      heal(healAmount, "damage-dealt", [...attackHits, low], 8);
      break;
    case 10044:
      add(
        buff("night", "ATQ et DÉF après Intro", "intro", 15, [
          atk(eight),
          stat("defense", ranked(15, 18.75, 22.5, 26.25, 30), "percent"),
        ]),
      );
      break;
    case 10064: {
      const id = key("steps");
      add(
        define("steps", "ATQ par palier de 2 s", {
          lifecycle: fixed(6, { stacks: { kind: "shared", max: 4 } }),
          rules: [{ mods: [atk(stack(ranked(3, 3.75, 4.5, 5.25, 6)))] }],
          triggers: [
            {
              event: "action-start",
              predicates: [cast(skill)],
              cooldown: cooldown(12),
              operations: [2, 4, 6, 8].map((t) => event(id, t)),
            },
            {
              event: "custom",
              predicates: [signal(id)],
              operations: [activate(id), gain(id)],
            },
          ],
        }),
      );
      break;
    }
    case 10074:
      add(
        hits(
          "autumn",
          "ATQ par cumul",
          7,
          [atk(stack(ranked(4, 6.2, 8.4, 10.6, 12.8)))],
          [],
          attackHits,
          5,
          1,
        ),
      );
      break;
    case 20017:
      add(
        buff(
          "hiss",
          "ATQ par cumul et taux CRIT à 10 cumuls",
          "damage-dealt",
          3,
          [atk(stack(ranked(2, 2.5, 3, 3.5, 4))), cr(threshold(10, six))],
          { cap: 10, icd: 1, end: "owner", when: [field(true)] },
        ),
      );
      break;
    case 20034:
      add(
        define("heavy", "Attaque lourde à PV faibles", {
          rules: [
            {
              mods: [bonus(ranked(18, 22.5, 27, 31.5, 36))],
              select: damage(ha),
              test: [low],
            },
          ],
        }),
      );
      heal(healAmount, "damage-dealt", [isDmg(ha), low], 8);
      break;
    case 20044:
      add(
        buff("conviction", "ATQ après Intro", "intro", 15, [
          atk(ranked(15, 18.75, 22.5, 26.25, 30)),
        ]),
      );
      break;
    case 20064: {
      const id = key("oath"),
        mark = key("entered");
      // Include the initial on-field actor, who doesn't receive a switch event.
      add(
        define("entered", "Entrée sur le terrain", {
          rules: [],
          lifecycle: {
            duration: { kind: "indefinite" },
            endOnSwitchOut: "owner",
          },
          triggers: [
            {
              event: "action-start",
              predicates: [not(has(mark)), field(true)],
              operations: [activate(mark), event(key("entry"), 0)],
            },
          ],
        }),
        define("oath", "Serment · un cumul perdu toutes les 2 s", {
          lifecycle: fixed(12, {
            stacks: { kind: "shared", initial: 6, max: 6 },
          }),
          rules: [{ mods: [atk(stack(ranked(2, 2.5, 3, 3.5, 4)))] }],
          triggers: [
            {
              event: "custom",
              predicates: [signal(key("entry"))],
              cooldown: cooldown(12),
              operations: [
                activate(id),
                ...[2, 4, 6, 8, 10].map((t) => event(id, t)),
              ],
            },
            {
              event: "custom",
              predicates: [signal(id)],
              operations: [
                {
                  kind: "consume-stacks",
                  effectId: id,
                  amount: { kind: "constant", value: 1 },
                },
              ],
            },
          ],
        }),
      );
      note(
        "La récupération de cumuls après élimination ne s’applique pas à la cible d’entraînement.",
      );
      break;
    }
    case 20074:
      add(
        casting(
          "light",
          "Normales et lourdes après compétence",
          10,
          [bonus(ranked(20, 31, 42, 53, 64))],
          damage(ba, ha),
          [skill],
          undefined,
          1,
        ),
      );
      break;
    case 30034: {
      const id = key("peace");
      add(
        define("started", "Terrain sans dégâts reçus", {
          lifecycle: { duration: { kind: "indefinite" } },
          rules: [],
          triggers: [
            {
              event: "action-start",
              predicates: [not(has(key("started")))],
              operations: [
                activate(key("started")),
                event(id, 5),
                event(id, 10),
              ],
            },
          ],
        }),
        buff(
          "peace",
          "ATQ toutes les 5 s sans subir de dégâts",
          "custom",
          0,
          [atk(stack(six))],
          { cap: 2, when: [signal(id)] },
        ),
      );
      note(
        "La cible n’attaque pas. Le gain après 5 et 10 s est conservé tant que le personnage ne prend pas de dégâts.",
      );
      break;
    }
    case 30044:
      add(
        buff("flame", "Compétence après Intro", "intro", 15, [bonus(twenty)], {
          select: damage(skill),
        }),
      );
      break;
    case 30064:
      add(
        buff(
          "dodge",
          "ATQ après esquive",
          "successful-dodge",
          8,
          [atk(stack(four))],
          { cap: 3 },
        ),
      );
      note("La rotation de départ ne suppose aucune esquive.");
      break;
    case 30074:
      add(
        hits(
          "thunder",
          "Compétence par cumul",
          10,
          [bonus(stack(ranked(7, 11, 15, 19, 23)))],
          damage(skill),
          attackHits,
          3,
          1,
        ),
      );
      break;
    case 30104: {
      const amount = stack(ranked(2.2, 3.4, 4.7, 5.9, 7.2));
      add(
        hits("attack", "ATQ par cumul", 7, [atk(amount)], [], attackHits, 4, 1),
        hits(
          "solar",
          "Lourde par cumul",
          7,
          [bonus(amount)],
          damage(ha),
          attackHits,
          4,
          1,
        ),
      );
      break;
    }
    case 40034:
      add(
        buff("dodge", "ATQ après esquive", "successful-dodge", 8, [atk(eight)]),
        buff(
          "counter",
          "Contre-attaque",
          "successful-dodge",
          8,
          [bonus(ranked(50, 62.5, 75, 87.5, 100))],
          { select: [category("dodge-counter")] },
        ),
      );
      heal(healAmount, "action-start", [cast("dodge-counter")], 6);
      note("Les contre-attaques d’esquive nécessitent un événement explicite.");
      break;
    case 40044:
      add(
        buff("accord", "Libération après Intro", "intro", 15, [bonus(twenty)], {
          select: damage(liberation),
        }),
      );
      break;
    case 40064: {
      const x = product(3, ranked(3, 3.5, 4, 4.5, 5));
      add(
        casting(
          "armor",
          "Armure de fer · trois cumuls",
          0,
          [atk(x), stat("defense", x, "percent")],
          [],
          [liberation],
        ),
      );
      note("Les trois cumuls sont conservés sans dégâts reçus.");
      break;
    }
    case 40074:
      add(
        casting(
          "stone",
          "Libération après compétence",
          15,
          [bonus(ranked(18, 27, 36, 45, 54))],
          damage(liberation),
          [skill],
        ),
      );
      break;
    case 50017:
      add(
        casting(
          "abyss",
          "Soins après libération",
          15,
          [stat("healingBonus", ranked(16, 20, 24, 28, 32))],
          [],
          [liberation],
        ),
      );
      break;
    case 50027:
      add(
        hits(
          "sea",
          "Spectro sur Spectro Frazzle",
          6,
          [bonus(stack(energy))],
          [elem("spectro")],
          [tagged("spectro-frazzle")],
          4,
          1,
        ),
      );
      break;
    case 50034:
      add(
        buff(
          "life",
          "ATQ au-dessus de 60 % de PV",
          "action-start",
          10,
          [atk(twelve)],
          { when: [cast(skill), hpAbove(0.6)] },
        ),
      );
      heal(healAmount, "action-start", [cast(skill), hpBelow(0.6)], 8);
      break;
    case 50044:
      add(
        buff("keeper", "ATQ et PV après Intro", "intro", 15, [
          atk(eight),
          stat("hp", ten, "percent"),
        ]),
      );
      break;
    case 50064:
      add(
        hits(
          "comet",
          "Soins par cumul",
          8,
          [stat("healingBonus", stack(ranked(3, 3.75, 4.5, 5.25, 6)))],
          [],
          attackHits,
          3,
          0.6,
        ),
      );
      break;
    case 50074:
      add(
        casting(
          "augment",
          "ATQ après libération",
          15,
          [atk(ranked(15, 23.25, 31.5, 39.75, 48))],
          [],
          [liberation],
        ),
      );
      break;
    case 50104: {
      const x = ranked(9, 13.9, 18.9, 23.8, 28.8);
      add(
        casting("atk", "ATQ après compétence", 10, [atk(x)], [], [skill]),
        casting(
          "basic",
          "Normales après compétence",
          10,
          [bonus(x)],
          damage(ba),
          [skill],
        ),
      );
      break;
    }
    case 10015:
      add(
        casting(
          "razor",
          "Libération par cumul",
          12,
          [bonus(stack(ranked(7, 8.75, 10.5, 12.25, 14)))],
          damage(liberation),
          [skill],
          3,
        ),
      );
      break;
    case 10016:
      all(twelve);
      add(
        casting(
          "summit",
          "Attaques lourdes après Intro ou libération",
          14,
          [bonus(stack(twentyFour))],
          damage(ha),
          [intro, liberation],
          2,
        ),
      );
      break;
    case 10026:
      // The attribute bonus of this specific weapon is already in the panel.
      add(
        buff(
          "ageless",
          "Bonus de compétence après Intro",
          "intro",
          12,
          [bonus(twentyFour)],
          { select: damage(skill) },
        ),
        casting(
          "ethereal",
          "Bonus de compétence après utilisation",
          12,
          [bonus(twentyFour)],
          damage(skill),
          [skill],
        ),
      );
      break;
    case 10036: {
      const id = key("flame"),
        gate = key("first");
      add(
        define("flame", "Libération et prolongation sur attaque lourde", {
          lifecycle: fixed(6, {
            extension: { seconds: 4, limitSeconds: 10, maxExtensions: 1 },
          }),
          rules: [{ mods: [bonus(twentyFour)], select: damage(liberation) }],
          triggers: [
            {
              event: "action-start",
              predicates: [cast(intro, liberation)],
              operations: [expire(id), activate(id), expire(gate)],
            },
            {
              event: "damage-dealt",
              predicates: [isDmg(ha), has(id), not(has(gate))],
              operations: [
                { kind: "extend-effect", effectId: id },
                activate(gate),
                activate(key("fusion")),
              ],
            },
          ],
        }),
        define("first", "Prolongation consommée", {
          rules: [],
          triggers: [],
          lifecycle: fixed(10),
        }),
        define("fusion", "Fusion de l’équipe", {
          target: "team",
          rules: [{ mods: [bonus(twentyFour)], select: [elem("fusion")] }],
          triggers: [],
          lifecycle: fixed(30),
        }),
      );
      break;
    }
    case 10045:
    case 20045:
    case 40045: {
      const gloves = code === 40045;
      add(
        hits(
          "strain",
          "Dégâts sur Tune Strain – Interfered",
          3,
          [
            bonus(
              gloves
                ? stack(ranked(6, 6.7, 7.5, 8.2, 9))
                : ranked(24, 27, 30, 33, 36),
            ),
          ],
          damage(gloves ? ba : code === 10045 ? liberation : skill),
          [tagged("tune-strain-interfered")],
          gloves ? 4 : undefined,
          gloves ? 0.5 : undefined,
        ),
      );
      note(
        "Le bonus exige le statut Interfered sur la cible. Une simple application de Shifting ne suffit pas.",
      );
      break;
    }
    case 10046:
    case 40046: {
      const heavy = code === 10046,
        sel = damage(heavy ? ha : liberation),
        amount = ranked(7.2, 8.4, 9.6, 10.8, 12);
      add(
        casting(
          "moon",
          heavy
            ? "Attaques lourdes après Intro ou compétence"
            : "Libération après Intro ou libération",
          15,
          [bonus(twenty)],
          sel,
          [intro, heavy ? skill : liberation],
        ),
        buff(
          "shield",
          "DÉF ignorée après bouclier",
          "shield-gained",
          7,
          [def(stack(amount))],
          {
            cap: 5,
            icd: 0.5,
            select: sel,
            test: heavy ? [] : [not(has(key("full")))],
          },
        ),
      );
      if (!heavy)
        add(
          buff(
            "full",
            "DÉF ignorée · cinq cumuls à l’Intro",
            "intro",
            3,
            [def(product(5, amount))],
            { select: sel },
          ),
        );
      break;
    }
    case 10056: {
      const id = key("bane");
      add(
        define("bane", "Libération par cumul", {
          lifecycle: fixed(15, { stacks: { kind: "shared", max: 3 } }),
          rules: [{ mods: [bonus(stack(eight))], select: damage(liberation) }],
          triggers: [
            { event: "intro", operations: [activate(id), gain(id)] },
            {
              event: "status-applied",
              predicates: [signal(...negatives)],
              operations: [activate(id), gain(id)],
            },
          ],
        }),
        buff(
          "grant",
          "Dégâts d’attribut de l’équipe",
          "status-applied",
          15,
          [bonus(twentyFour)],
          {
            target: "team",
            team: true,
            when: [has(id, 3), signal(...negatives)],
          },
        ),
      );
      break;
    }
    case 10066:
      add(
        buff(
          "calibrator",
          "Dégâts CRIT de l’équipe",
          "heal-applied",
          4,
          [cd(twenty)],
          { target: "team" },
        ),
      );
      break;
    case 20015:
      add(
        casting(
          "genesis",
          "ATQ par cumul",
          10,
          [atk(stack(six))],
          [],
          [skill],
          2,
        ),
      );
      break;
    case 20016: {
      const id = key("feather"),
        full = key("full"),
        reset = key("clear");
      // Delay the reset only after reaching the cap. The first 13 stacks
      // have no fixed timeout in the source.
      const check: Trigger[] = (["action-start", "damage-dealt"] as const).map(
        (eventName) => ({
          event: eventName,
          predicates: [has(id, 14), not(has(full))],
          operations: [activate(full), event(reset, 12)],
        }),
      );
      add(
        define("feather", "Compétence par plume", {
          lifecycle: {
            duration: { kind: "indefinite" },
            stacks: { kind: "shared", max: 14 },
          },
          rules: [{ mods: [bonus(stack(four))], select: damage(skill) }],
          triggers: [
            {
              event: "damage-dealt",
              cooldown: cooldown(0.5),
              operations: [activate(id), gain(id)],
            },
            {
              event: "action-start",
              predicates: [cast(skill)],
              operations: [activate(id), gain(id, 5)],
            },
            ...check,
            {
              event: "custom",
              predicates: [signal(reset)],
              operations: [expire(id), expire(full)],
            },
          ],
        }),
        define("full", "Plumes au maximum", {
          lifecycle: { duration: { kind: "indefinite" } },
          triggers: [],
          rules: [],
        }),
      );
      break;
    }
    case 20026:
      add(
        hits(
          "spring",
          "Normales par cumul",
          14,
          [bonus(stack(ten))],
          damage(ba),
          [isDmg(ba)],
          3,
          1,
        ),
        buff(
          "concerto",
          "Normales après dépense de Concerto",
          "resource-consumed",
          10,
          [bonus(ranked(40, 50, 60, 70, 80))],
          {
            end: "owner",
            icd: 1,
            select: damage(ba),
            when: [signal("concerto")],
          },
        ),
      );
      note(
        "Le second bonus requiert une dépense de Concerto indiquée dans la rotation.",
      );
      break;
    case 20036:
      add(
        casting(
          "valor",
          "Normales après libération",
          10,
          [bonus(twentyFour)],
          damage(ba),
          [liberation],
        ),
        hits(
          "brave",
          "Normales après impact",
          4,
          [bonus(twentyFour)],
          damage(ba),
          [isDmg(ba)],
        ),
      );
      break;
    case 20046: {
      const amount = ranked(10, 14, 18, 22, 26);
      add(
        buff(
          "blood",
          "Compétence après soin",
          "heal-applied",
          6,
          [bonus(amount)],
          { select: damage(skill) },
        ),
      );
      if (r.id === "rover-aero") {
        add(
          buff(
            "flow",
            "Unbound Flow · amplification Aéro",
            "action-start",
            30,
            [amp(amount)],
            {
              when: [when("kit-rover-aero-unbound")],
              target: "active-resonator",
              select: [elem("aero")],
            },
          ),
        );
        note(
          "La version Unbound Flow du Rôdeur Aéro doit être lancée pour amplifier l’Aéro.",
        );
      }
      break;
    }
    case 20056:
      add(
        casting(
          "thorn",
          "DÉF ignorée après Intro ou normale",
          15,
          [def(eight)],
          [],
          [intro, ba],
        ),
        define("erosion", "Amplification sur Érosion Aéro", {
          rules: [{ mods: [amp(twenty)], test: [tagged("aero-erosion")] }],
        }),
      );
      break;
    case 20066:
    case 50056: {
      const sword = code === 20066;
      add(
        casting(
          "ready",
          "Ouverture après Intro ou normale",
          10,
          [],
          [],
          [intro, ba],
        ),
        buff(
          "echo",
          "Compétence d’Écho · une espèce",
          "echo-skill",
          sword ? 12 : 10,
          [bonus(sword ? thirty : ranked(40, 50, 60, 70, 80))],
          {
            end: "owner",
            icd: 10,
            when: [has(key("ready"))],
            select: damage(sword ? ha : ba),
          },
        ),
      );
      if (sword)
        add(
          buff(
            "team",
            "Dégâts d’Écho de l’équipe",
            "intro",
            30,
            [bonus(twenty)],
            { target: "team", select: damage(echo) },
          ),
        );
      note(
        "Un seul nom d’Écho distinct est garanti par l’équipement. Le deuxième cumul n’est pas supposé.",
      );
      break;
    }
    case 20076:
      all(twelve);
      add(
        define("stars", "Libération après rupture ou explosion Fusion", {
          lifecycle: fixed(8),
          rules: [
            {
              mods: [def(ranked(32, 40, 48, 56, 64))],
              select: damage(liberation),
            },
            {
              mods: [resist(ranked(10, 15, 20, 25, 30))],
              select: [type(liberation), elem("fusion")],
            },
          ],
          triggers: [
            { event: "tune-rupture", operations: [activate(key("stars"))] },
            { event: "fusion-burst", operations: [activate(key("stars"))] },
          ],
        }),
      );
      break;
    case 20086:
      add(
        define("frost", "Amplification Glacio et DÉF ignorée", {
          lifecycle: fixed(6),
          rules: [
            {
              mods: [amp(ranked(28, 35, 42, 49, 56))],
              select: [elem("glacio")],
            },
            { mods: [def(ten)], select: damage(liberation) },
          ],
          triggers: [
            {
              event: "status-applied",
              predicates: [signal("glacio-chafe")],
              cooldown: cooldown(0.1),
              operations: [activate(key("frost"))],
            },
          ],
        }),
      );
      break;
    case 20096:
      all(twelve);
      add(
        buff(
          "bane",
          "Attaque lourde après Havoc Bane",
          "status-applied",
          8,
          [amp(thirtySix), def(twelve)],
          { when: [signal("havoc-bane")], select: damage(ha) },
        ),
      );
      break;
    case 30015:
      add(
        buff("mist", "ATQ du personnage suivant", "outro", 14, [atk(ten)], {
          target: "incoming-resonator",
        }),
      );
      break;
    case 30016:
      add(
        casting(
          "dance",
          "Compétence après Intro ou libération",
          5,
          [bonus(fortyEight)],
          damage(skill),
          [intro, liberation],
        ),
      );
      break;
    case 30026:
      add(
        buff(
          "aria",
          "Bonus Aéro après érosion",
          "status-applied",
          10,
          [bonus(twentyFour)],
          { when: [signal("aero-erosion")], select: [elem("aero")] },
        ),
        buff(
          "res",
          "Réduction de RÉS Aéro",
          "damage-dealt",
          20,
          [
            mod(
              "resistance-reduction",
              product(0.01, ranked(10, 11.5, 13, 14.5, 16)),
            ),
          ],
          {
            when: [tagged("aero-erosion")],
            target: "enemy",
            select: [elem("aero")],
          },
        ),
      );
      break;
    case 30036:
      add(
        hits(
          "lux",
          "Attaques lourdes amplifiées",
          6,
          [amp(twentyFour)],
          damage(ha),
          [isDmg(echo)],
        ),
        hits(
          "umbra",
          "Dégâts d’Écho amplifiés",
          6,
          [amp(twentyFour)],
          damage(echo),
          [isDmg(ha)],
        ),
        define("both", "DÉF ignorée avec les deux effets", {
          rules: [
            { mods: [def(eight)], test: [has(key("lux")), has(key("umbra"))] },
          ],
        }),
      );
      break;
    case 30045:
      add(
        buff(
          "tune",
          "Bonus d’attribut après Tune Break",
          "tune-break",
          14,
          [bonus(ranked(20, 22.5, 25, 27.5, 30))],
          { team: true },
        ),
      );
      break;
    case 30046: {
      const id = key("light");
      add(
        define("light", "Bonus d’attaque normale", {
          lifecycle: fixed(4),
          rules: [{ mods: [bonus(thirtySix)], select: damage(ba) }],
          triggers: [
            { event: "intro", operations: [activate(id)] },
            {
              event: "damage-dealt",
              predicates: [isDmg(ba)],
              operations: [activate(id)],
            },
          ],
        }),
        buff(
          "shifting",
          "Dégâts de l’équipe par cumul",
          "status-applied",
          30,
          [bonus(stack(eight))],
          {
            target: "team",
            cap: 3,
            when: [
              signal("tune-strain-shifting", "tune-rupture-shifting"),
              isDmg(ba),
            ],
          },
        ),
      );
      break;
    }
    case 30056:
      add(
        casting(
          "light",
          "Spectro après compétence",
          14,
          [bonus(stack(twenty))],
          [elem("spectro")],
          [skill],
          2,
        ),
        buff(
          "hack",
          "Attaque lourde après Hack",
          "status-applied",
          14,
          [amp(thirty), def(ten)],
          { select: damage(ha), when: [signal("hack-shifting")] },
        ),
      );
      break;
    case 30066:
      add(
        buff(
          "skull",
          "Normales après Intro",
          "intro",
          14,
          [bonus(twentyFour)],
          { select: damage(ba) },
        ),
        buff(
          "hack",
          "Normales après Hack",
          "status-applied",
          14,
          [bonus(twelve)],
          { select: damage(ba), when: [signal("hack-shifting")] },
        ),
        buff(
          "attack",
          "ATQ de l’équipe après Hack",
          "status-applied",
          30,
          [atk(twentyFour)],
          { target: "team", when: [signal("hack-shifting")] },
        ),
      );
      break;
    case 40015:
      add(
        hits(
          "surge",
          "Normales après impact de compétence",
          8,
          [bonus(ten)],
          damage(ba),
          [cast(skill)],
        ),
        hits(
          "abyss",
          "Compétence après impact normal",
          8,
          [bonus(ten)],
          damage(skill),
          [cast(ba)],
        ),
      );
      break;
    case 40016: {
      all(twelve);
      const id = key("verity");
      add(
        define("verity", "Libération prolongée par compétence", {
          lifecycle: fixed(8, {
            extension: { seconds: 5, limitSeconds: 23, maxExtensions: 3 },
          }),
          rules: [{ mods: [bonus(fortyEight)], select: damage(liberation) }],
          triggers: [
            {
              event: "action-start",
              predicates: [cast(liberation)],
              operations: [expire(id), activate(id)],
            },
            {
              event: "action-start",
              predicates: [cast(skill), has(id)],
              operations: [{ kind: "extend-effect", effectId: id }],
            },
          ],
        }),
      );
      break;
    }
    case 40026:
      add(
        casting(
          "comedy",
          "Attaques lourdes après normale ou Intro",
          3,
          [bonus(fortyEight)],
          damage(ha),
          [intro, ba],
        ),
      );
      break;
    case 40036:
      add(
        casting(
          "justice",
          "DÉF ignorée après attaque normale",
          6,
          [def(eight)],
          [],
          [ba],
        ),
        casting(
          "frazzle",
          "Amplification de Spectro Frazzle",
          6,
          [amp(ranked(50, 62.5, 75, 87.5, 100))],
          [category("spectro-frazzle")],
          [ba],
        ),
      );
      break;
    case 40056:
      add(
        hits(
          "dawn",
          "Spectro après attaque normale",
          4,
          [bonus(twenty)],
          [elem("spectro")],
          [isDmg(ba)],
        ),
        buff(
          "strain",
          "Normales après Tune Strain",
          "status-applied",
          6,
          [amp(twenty), def(ten)],
          { when: [signal("tune-strain-shifting")], select: damage(ba) },
        ),
      );
      break;
    case 40066: {
      const id = key("sun");
      add(
        define("sun", "Dégâts d’Écho amplifiés", {
          lifecycle: fixed(15),
          rules: [
            { mods: [amp(ranked(32, 40, 48, 56, 64))], select: damage(echo) },
          ],
          triggers: [
            { event: "intro", operations: [activate(id)] },
            { event: "echo-skill", operations: [activate(id)] },
          ],
        }),
        hits(
          "wind",
          "DÉF ignorée en Aéro",
          6,
          [def(ten)],
          [elem("aero")],
          [isDmg(echo)],
        ),
      );
      break;
    }
    case 50015:
      add(
        hits(
          "ripples",
          "Attaque normale par cumul",
          8,
          [bonus(stack(ranked(3.2, 4, 4.8, 5.6, 6.4)))],
          damage(ba),
          [isDmg(ba)],
          5,
          0.5,
        ),
      );
      break;
    case 50016:
      all(twelve);
      add(
        hits(
          "strings",
          "ATQ par compétence",
          5,
          [atk(stack(twelve))],
          [],
          [isDmg(skill)],
          2,
        ),
        define("off", "ATQ hors terrain", {
          rules: [{ test: [field(false)], mods: [atk(twelve)] }],
        }),
      );
      break;
    case 50026: {
      const id = key("sprouts");
      add(
        buff(
          "sprouts",
          "Normales par compétence",
          "action-start",
          6,
          [bonus(stack(twelve))],
          { cap: 3, select: damage(ba), when: [cast(skill), field(true)] },
        ),
        define("rime", "Normales hors terrain après Outro", {
          lifecycle: fixed(27),
          rules: [
            {
              mods: [bonus(ranked(52, 65, 78, 91, 104))],
              test: [field(false)],
              select: damage(ba),
            },
          ],
          triggers: [
            {
              event: "outro",
              predicates: [has(id, 3)],
              operations: [expire(id), activate(key("rime"))],
            },
          ],
        }),
      );
      break;
    }
    case 50036:
      add(
        buff(
          "symphony",
          "ATQ de l’équipe après compétence de soin",
          "heal-applied",
          30,
          [atk(ranked(14, 17.5, 21, 24.5, 28))],
          { target: "team", when: [cast(skill)] },
        ),
      );
      break;
    case 50045: {
      const x = ranked(12, 13.5, 15, 16.5, 18);
      add(
        buff("atk", "ATQ après Tune Break", "tune-break", 14, [atk(x)], {
          team: true,
        }),
        buff(
          "basic",
          "Attaques normales après Tune Break",
          "tune-break",
          14,
          [bonus(x)],
          { team: true, select: damage(ba) },
        ),
      );
      break;
    }
    case 50046:
      add(
        hits(
          "hymn",
          "Normales et lourdes sur Spectro Frazzle",
          6,
          [bonus(stack(ranked(14, 17.5, 21, 24.5, 28)))],
          damage(ba, ha),
          [tagged("spectro-frazzle")],
          3,
        ),
        buff(
          "frazzle",
          "Amplification de Spectro Frazzle",
          "outro",
          30,
          [amp(thirty)],
          { target: "team", select: [category("spectro-frazzle")] },
        ),
      );
      break;
    case 50066: {
      const id = key("lethe"),
        x = ranked(32, 40, 48, 56, 64);
      add(
        define("lethe", "Compétence, Écho et DÉF ignorée", {
          lifecycle: fixed(12),
          rules: [
            { mods: [bonus(x)], select: damage(skill) },
            { mods: [amp(x)], select: damage(echo) },
            { mods: [def(eight)] },
          ],
          triggers: [
            {
              event: "damage-dealt",
              predicates: [isDmg(echo)],
              operations: [activate(id)],
            },
          ],
        }),
      );
      break;
    }
    case 50076: {
      const id = key("dwarf"),
        sources: Trigger[] = [
          { event: "fusion-burst", operations: [activate(id)] },
          {
            event: "status-applied",
            predicates: [signal("tune-strain-shifting", "fusion-burst")],
            operations: [activate(id)],
          },
        ];
      add(
        define("dwarf", "Libération après Fusion ou Tune Strain", {
          lifecycle: fixed(5),
          rules: [{ mods: [bonus(thirtySix)], select: damage(liberation) }],
          triggers: sources,
        }),
        define("team", "ATQ de l’équipe", {
          target: "team",
          lifecycle: fixed(15),
          rules: [{ mods: [atk(twentyFour)] }],
          triggers: sources.map((t) => ({
            ...t,
            listenToTeam: true,
            predicates: [...(t.predicates ?? []), has(id)],
            operations: [activate(key("team"))],
          })),
        }),
      );
      break;
    }
    case 50086:
      add(
        buff(
          "freeze",
          "Glacio après Glacio Chafe",
          "status-applied",
          12,
          [bonus(thirty)],
          { when: [signal("glacio-chafe")], select: [elem("glacio")] },
        ),
        buff(
          "team",
          "ATQ de l’équipe après Glacio Chafe",
          "status-applied",
          30,
          [atk(twentyFour)],
          { target: "team", when: [signal("glacio-chafe")] },
        ),
      );
      break;
    case 50096: {
      const snow = key("snow"),
        water = key("water");
      add(
        buff("snow", "Snow Taint", "status-applied", 6, [], {
          when: [signal("glacio-chafe"), field(true)],
        }),
        buff("water", "Ripples", "heal-applied", 6, [], {
          when: [field(true)],
        }),
        define("herald", "ATQ de l’équipe si les deux effets coexistent", {
          target: "team",
          rules: [{ mods: [atk(twenty)], test: [has(snow), has(water)] }],
        }),
        define("refresh", "Relais des deux effets", {
          rules: [],
          triggers: [
            {
              event: "outro",
              predicates: [has(snow), has(water)],
              operations: [activate(snow), activate(water)],
            },
          ],
        }),
      );
      break;
    }
    default:
      note("Aucun passif de combat chiffré n’a été associé à cette arme.");
  }
  return finish();
}
