import { bindTalents } from "./talents";
import { bindSupport } from "./support";
import { bindCooldowns } from "./recharge";
import { havocKits } from "./havoc";
import { spectroKits } from "./spectro";
import { aeroKits } from "./aero";
import { electroKits } from "./electro";
import { fusionKits } from "./fusion";
import { glacioKits } from "./glacio";
import { legacyKits } from "./roster";
import type { Resonator } from "@/domain/models";
import { Kit } from "./kit";
import { handoffs } from "./handoffs";
import { pistils } from "./camellya";
import { bindApplications, bane } from "./status-applications";
import { bindCategories } from "./categories";
import { bindHuntingMission, deathblade } from "./hunting-mission";

export function withCombatEffects(r: Resonator): Resonator {
  if (!r.combat || r.id.startsWith("fixture")) return r;
  const k = new Kit(r);
  handoffs(k);
  legacyKits(k);
  glacioKits[r.id]?.(k);
  fusionKits[r.id]?.(k);
  electroKits[r.id]?.(k);
  aeroKits[r.id]?.(k);
  spectroKits[r.id]?.(k);
  havocKits[r.id]?.(k);
  bindApplications(k);
  if (r.id === "calcharo") deathblade(k);
  const boundActions = bindTalents(r.id, bindSupport(k));
  const actions = bindCategories(k, [...boundActions, ...k.actions]);
  const effects = r.combat.effects
    .filter((e) => e.structuredEffect?.id !== "precise-iuno-waxing-ascent")
    .filter((e) => e.id !== "denia-off-field-pending")
    .map((e) => {
      const d = e.structuredEffect;
      if (d?.id === "precise-denia-mode-application-events")
        return {
          ...e,
          structuredEffect: {
            ...d,
            triggers: d.triggers?.map((t) => ({
              ...t,
              event: "status-applied" as const,
              predicates: [
                ...(t.predicates ?? []),
                {
                  kind: "identity" as const,
                  field: "eventSourceId" as const,
                  anyOf: [
                    t.id.includes("fusion")
                      ? "fusion-burst"
                      : "tune-strain-shifting",
                  ],
                },
              ],
            })),
          },
        };
      if (d?.id === "chisa-negative-statuses")
        return {
          ...e,
          structuredEffect: {
            ...d,
            statuses: d.statuses?.map((s) => (s.id === bane.id ? bane : s)),
          },
        };
      if (
        !d ||
        ![
          "precise-iuno-outro-incoming-heavy",
          "precise-hiyuki-outro-other-glacio",
        ].includes(d.id)
      )
        return e;
      return {
        ...e,
        structuredEffect: {
          ...d,
          triggers: [
            {
              event: "outro" as const,
              id: d.id + "-pass",
              operations: [
                { kind: "activate-effect" as const, effectId: d.id },
              ],
            },
          ],
        },
      };
    });
  return {
    ...r,
    combat: {
      ...r.combat,
      resources:
        r.id === "jiyan"
          ? [
              ...r.combat.resources,
              {
                id: "resolve",
                name: "Résolution",
                semantic: "character-resource",
                cap: 60,
                notes: ["L’Introduction accorde 30 points."],
              },
            ]
          : r.id === "camellya"
            ? [...r.combat.resources, pistils]
            : r.id === "lynae"
              ? r.combat.resources.map((item) =>
                  item.id === "lumiflow"
                    ? {
                        ...item,
                        capBySequence: { ...item.capBySequence, 6: 360 },
                      }
                    : item,
                )
              : r.combat.resources,
      effects: [...effects, ...k.effects],
      actions: bindCooldowns(
        k,
        r.id === "calcharo" ? bindHuntingMission(actions) : actions,
      ),
    },
  };
}
