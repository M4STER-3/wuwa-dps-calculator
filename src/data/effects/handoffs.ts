import type { DamageType } from "@/domain/damage-engine";
import type { Element } from "@/domain/models";
import {
  Kit,
  amp,
  elem,
  type,
  emit,
  when,
  activate,
  fixed,
  has,
  product,
  statusSignal,
} from "./kit";

type Pass = {
  seconds?: number;
  element?: Element;
  elementAmp?: number;
  category?: DamageType;
  categoryAmp?: number;
  all?: number;
};
const incoming: Record<string, Pass> = {
  augusta: { all: 15 },
  brant: { element: "fusion", category: "resonanceSkill" },
  cantarella: { element: "havoc", category: "resonanceSkill" },
  changli: { element: "fusion", category: "resonanceLiberation", seconds: 10 },
  lynae: { all: 15, category: "resonanceLiberation" },
  qiuyuan: { category: "echoSkill", categoryAmp: 50 },
  phrolova: { element: "havoc", category: "heavyAttack" },
  sanhua: { category: "basicAttack", categoryAmp: 38 },
  zhezhi: { element: "glacio", category: "resonanceSkill" },
  mortefi: { category: "heavyAttack", categoryAmp: 38 },
  lupa: { element: "fusion", category: "basicAttack" },
  yinlin: { element: "electro", category: "resonanceLiberation" },
  rebecca: { all: 15 },
  aalto: { element: "aero", elementAmp: 23 },
  jianxin: { category: "resonanceLiberation", categoryAmp: 38 },
  lumi: { category: "resonanceSkill", categoryAmp: 38, seconds: 10 },
  lucy: { category: "basicAttack" },
  taoqi: { category: "resonanceSkill", categoryAmp: 38 },
  danjin: { element: "havoc", elementAmp: 23 },
  roccia: { element: "havoc", category: "basicAttack" },
};
const team: Record<string, number> = {
  mornye: 25,
  shorekeeper: 15,
  suisui: 25,
  buling: 15,
};
const strikes: Record<string, number> = {
  calcharo: 195.98,
  carlotta: 794.2,
  lynae: 100,
  lingyang: 587.94,
  chixia: 530,
  sigrika: 795,
  phoebe: 528.41,
  zani: 150,
  "luuk-herssen": 500,
  camellya: 329.24,
  "yangyang-xuanling": 300,
};

export function handoffs(k: Kit) {
  const who = k.r.id;
  const pass = incoming[who];
  if (pass) {
    const seconds = pass.seconds ?? 14;
    k.define("outro", "Outro · " + k.r.name + " · " + seconds + " s", {
      target: "incoming-resonator",
      lifecycle: fixed(seconds, { endOnSwitchOut: "affected-recipient" }),
      triggers: [{ event: "outro", operations: [activate(k.key("outro"))] }],
      rules: [
        ...(pass.all
          ? [
              {
                mods: [amp(pass.all)],
                name: "Outro · tous les dégâts +" + pass.all + " %",
              },
            ]
          : []),
        ...(pass.element
          ? [
              {
                mods: [amp(pass.elementAmp ?? 20)],
                selectors: [elem(pass.element)],
                name:
                  "Outro · " +
                  pass.element +
                  " +" +
                  (pass.elementAmp ?? 20) +
                  " %",
              },
            ]
          : []),
        ...(pass.category
          ? [
              {
                mods: [amp(pass.categoryAmp ?? 25)],
                selectors: [type(pass.category)],
                name:
                  "Outro · " +
                  pass.category +
                  " +" +
                  (pass.categoryAmp ?? 25) +
                  " %",
              },
            ]
          : []),
      ],
    });
  }
  if (who === "rebecca") {
    k.window(
      "overlimit",
      0,
      "Edgerunner Bonds · Overlimit",
      "outro",
      [],
      14,
      [
        amp(
          product(0.5, {
            kind: "elapsed-stacks",
            interval: 0.2,
            cap: 70,
            fullOn: "lucy",
          }),
        ),
      ],
      { target: "incoming-resonator", selectors: [type("heavyAttack")] },
    );
  }
  if (team[who])
    k.window(
      "outro",
      0,
      "Outro · amplification d’équipe +" + team[who] + " %",
      "outro",
      [],
      30,
      [amp(team[who])],
      { target: "team" },
    );
  if (who === "aemeath") {
    const parent = k.key("outro");
    const improved = k.key("silent-protection");
    k.define("outro", "Silent Protection · alliés +10 %", {
      target: "other-team-members",
      lifecycle: fixed(20),
      rules: [{ mods: [amp(10)] }],
      triggers: [
        {
          event: "outro",
          operations: [
            { kind: "expire-effect", effectId: improved },
            activate(parent),
          ],
        },
      ],
    });
    k.define("silent-protection", "Silent Protection · bonus porté à 20 %", {
      target: "other-team-members",
      lifecycle: fixed(20, { withinEffect: parent, bindTriggeringActor: true }),
      rules: [{ mods: [amp(10)] }],
      triggers: (["tune-rupture", "fusion-burst"] as const).map((mode) => ({
        event: "status-applied",
        listenToTeam: true,
        otherActorOnly: true,
        predicates: [
          has(parent),
          { kind: "identity", field: "ownerResonanceMode", anyOf: [mode] },
          statusSignal(
            mode === "fusion-burst" ? "fusion-burst" : "tune-rupture-shifting",
          ),
        ],
        operations: [activate(improved)],
      })),
    });
  }
  if (who === "denia")
    k.window("outro", 0, "Outro · Tune Strain", "outro", [], 16, [amp(15)], {
      target: "incoming-resonator",
      predicates: [
        { kind: "identity", field: "resonanceMode", anyOf: ["tune-strain"] },
      ],
    });
  if (who === "denia") {
    const parent = k.key("outro");
    k.define("outro-strain", "Outro · Tune Strain après application", {
      target: "team",
      lifecycle: fixed(16, {
        bindTriggeringActor: true,
        withinEffect: parent,
        endOnSwitchOut: "affected-recipient",
      }),
      rules: [{ mods: [amp(25)] }],
      triggers: [
        {
          event: "status-applied",
          listenToTeam: true,
          otherActorOnly: true,
          requireRecipient: parent,
          predicates: [has(parent), statusSignal("tune-strain-shifting")],
          operations: [activate(k.key("outro-strain"))],
        },
      ],
    });
  }
  if (strikes[who]) {
    // Both published hit lists split the tooltip's total into equal parts.
    // Keep that total intact instead of multiplying the rounded per-hit MV.
    const hits = who === "lynae" ? 22 : who === "phoebe" ? 8 : 1;
    const id = k.strike(
      "outro",
      "Outro · " + k.r.name,
      strikes[who] / hits,
      hits,
    );
    if (who === "calcharo")
      k.actions[0] = {
        ...k.actions[0],
        multipliers: [
          { percent: 195.98, hits: 1 },
          { percent: 391.96, hits: 1 },
        ],
      };
    if (who === "carlotta")
      k.define("closing-remark", "S3 · Kaleidoscope Sparks", {
        min: 3,
        triggers: [
          {
            event: "action-end",
            predicates: [when(id)],
            operations: [
              emit(k.strike("outro-s3", "Kaleidoscope Sparks", 1032.18)),
            ],
          },
        ],
      });
  }
  if (who === "rover-havoc" || who === "encore") {
    const encore = who === "encore",
      ticks = encore ? 4 : 3;
    const strike = k.strike(
      "tick",
      encore ? "Thermal Field" : "Havoc Field",
      encore ? 176.76 : 143.3,
    );
    k.define("field", "Outro · dégâts de zone sur 6 s", {
      triggers: [
        {
          event: "outro",
          operations: Array.from({ length: ticks }, (_, i) =>
            emit(strike, ((i + 1) * 6) / ticks),
          ),
        },
      ],
    });
  }
  if (who === "jiyan" || who === "xiangli-yao" || who === "brant") {
    const brant = who === "brant",
      jiyan = who === "jiyan";
    const id = k.key("follow"),
      hits = jiyan || brant ? 2 : 3;
    const skill = k.strike(
      "follow",
      jiyan ? "Lance" : brant ? "The Course is Set!" : "Laser",
      jiyan ? 313.4 : brant ? 440 : 237.63,
      1,
      brant ? "basicAttack" : "outroSkill",
    );
    // The quota is attached to each cast. Recasting resets it even when the previous window is still running.
    k.define("follow", "Outro · attaques de suivi", {
      min: brant ? 2 : 0,
      target: "incoming-resonator",
      lifecycle: fixed(brant ? 20 : 8, {
        stacks: { kind: "shared", max: hits, initial: hits },
      }),
      triggers: [
        {
          event: "outro",
          operations: [{ kind: "expire-effect", effectId: id }, activate(id)],
        },
        {
          event: "damage-dealt",
          listenToTeam: true,
          requireRecipient: id,
          predicates: [
            has(id),
            {
              kind: "identity",
              field: "damageType",
              anyOf: [
                jiyan
                  ? "heavyAttack"
                  : brant
                    ? "resonanceSkill"
                    : "basicAttack",
              ],
            },
          ],
          cooldown: { seconds: jiyan || brant ? 1 : 2, scope: "owner" },
          operations: [
            {
              kind: "consume-stacks",
              effectId: id,
              amount: { kind: "constant", value: 1 },
            },
            emit(skill, 0, jiyan ? "coordinated" : "follow-up"),
          ],
        },
      ],
    });
  }
}
