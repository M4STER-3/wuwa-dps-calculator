import type { PersonalDamageAudit } from "./personal-combat-simulation";
import type { TeamDamageEvent } from "./team-engine";
import type { ModifierSource } from "./derived-stats";

export type Impact = PersonalDamageAudit | TeamDamageEvent;
interface ImpactBonus extends ModifierSource {
  kind: string;
  value?: number;
  unit?: "flat" | "percent" | "points" | "multiplier";
  fixed?: { critRatePercent: number; critDamagePercent: number };
}

/** Counterfactual damage is not implied by eligibility. This lists each
 * actual contribution and identifies the provider independently of the
 * damage owner, including stats materialized before the ordinary audit. */
export function appliedBonuses(e: Impact) {
  const rows: ImpactBonus[] = [];
  for (const a of e.effectAudit) {
    if (a.status !== "matched") continue;
    for (const v of a.contributions) {
      if (v.value === 0 || v.discarded) continue;
      const normalized = /^(defense|resistance)-(ignore|reduction)$/.test(
        v.kind,
      )
        ? 100
        : 1;
      rows.push({
        ownerId: a.ownerId ?? e.damageOwnerId,
        effectId: a.effectId,
        sourceLabel: a.sourceLabel,
        ruleId: a.ruleId,
        ruleLabel: a.ruleLabel,
        kind: v.kind,
        unit: "percent",
        value: v.value === undefined ? undefined : v.value * normalized,
        fixed: v.critOverride,
      });
    }
  }
  for (const v of e.runtimeStatContributions ?? []) {
    if (!v.source || v.value === 0) continue;
    if (
      (v.stat === "critRate" || v.stat === "critDamage") &&
      rows.some((r) => r.fixed)
    )
      continue;
    rows.push({
      ...v.source,
      kind: v.stat,
      value: v.value,
      unit:
        v.mode === "percent"
          ? "percent"
          : ["hp", "defense", "attack"].includes(v.stat)
            ? "flat"
            : "points",
    });
  }
  for (const v of e.motionValueContributions ?? []) {
    if (v.value === (v.mode === "multiplier" ? 100 : 0)) continue;
    const source = v.source ?? {
      ownerId: e.damageOwnerId,
      effectId: v.effectId,
      sourceLabel: v.effectId,
      ruleId: v.effectId,
      ruleLabel: "",
    };
    rows.push({
      ...source,
      kind: "motion-value",
      value: v.mode === "multiplier" ? v.value / 100 : v.value,
      unit:
        v.mode === "multiplier"
          ? "multiplier"
          : v.mode === "relative-additive"
            ? "percent"
            : "points",
    });
  }
  return rows;
}

export type AppliedBonus = ReturnType<typeof appliedBonuses>[number];

export function analyzeBuffCoverage(events: readonly Impact[]) {
  const owners = new Map<string, { count: number; amount: number }>();
  const summary = new Map<
    string,
    {
      provider: string;
      receiver: string;
      source: string;
      rule: string;
      label: string;
      first: number;
      last: number;
      amount: number;
      count: number;
      prior: number;
    }
  >();
  for (const [i, e] of events.entries()) {
    if (e.damage.status !== "supported" || e.damage.total.expected <= 0)
      continue;
    const receiver = e.damageOwnerId,
      value = e.damage.total.expected;
    const owner = owners.get(receiver) ?? { count: 0, amount: 0 };
    owner.count++;
    owner.amount += value;
    owners.set(receiver, owner);
    for (const b of appliedBonuses(e)) {
      const key = JSON.stringify([b.ownerId, receiver, b.effectId, b.ruleId]);
      const row = summary.get(key) ?? {
        provider: b.ownerId,
        receiver,
        source: b.sourceLabel,
        rule: b.ruleId,
        label: b.ruleLabel,
        first: e.timestamp,
        last: e.timestamp,
        amount: 0,
        count: 0,
        prior: -1,
      };
      // A rule with multiple channels still covers the same impact once.
      if (row.prior === i) continue;
      row.first = Math.min(e.timestamp, row.first);
      row.last = Math.max(e.timestamp, row.last);
      row.amount += value;
      row.count++;
      row.prior = i;
      summary.set(key, row);
    }
  }
  return [...summary.values()]
    .map(
      ({
        provider,
        receiver,
        source,
        rule,
        label,
        first,
        last,
        amount,
        count,
      }) => {
        const total = owners.get(receiver)!;
        return {
          provider,
          receiver,
          source,
          rule,
          label,
          first,
          last,
          amount,
          count,
          of: total.count,
          percent: (100 * amount) / total.amount,
        };
      },
    )
    .sort((a, b) => b.amount - a.amount || a.first - b.first);
}
