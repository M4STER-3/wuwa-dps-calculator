import { matchScope } from "./effect-engine";
import { echoEnergy, echoEnergySource } from "./echo-contacts";
import { energyEffects } from "@/data/effects/energy";
import { crimsonCost, pistils } from "@/data/effects/camellya";
import energy from "@/data/energy-profiles.json";
import type { CombatAction, CombatResource, Resonator } from "./models";
import type { TeamActorState, TeamState } from "./team-engine";

export const resourceSource =
  "https://github.com/Philipp-DI/WuWaSim/blob/cc34d74dd0099267d037d027acca9d37efb9ce01/src/core/team-energy.js";
export const energySource =
  "https://github.com/Philipp-DI/WuWaSim/blob/cc34d74dd0099267d037d027acca9d37efb9ce01/data/wuwa-data.json";

export const hitEnergySource =
  "https://github.com/Arikatsu/WutheringWaves_Data/blob/a96f6c6e87717d528a340de37374d9fc5a5ba563/BinData/damage/damage.json";
export interface EnergyReturn {
  resonance: number;
  concerto: number;
  source: string;
}

export function liberationCost(actor: string) {
  return Object.hasOwn(energy.charges, actor)
    ? energy.charges[actor as keyof typeof energy.charges]
    : undefined;
}
export function baseReturn(id: string): EnergyReturn | undefined {
  if (!Object.hasOwn(energy.yields, id)) return;
  const [resonance, concerto, source] =
    energy.yields[id as keyof typeof energy.yields];
  if (
    typeof resonance !== "number" ||
    typeof concerto !== "number" ||
    typeof source !== "string"
  )
    return;
  return { resonance, concerto, source };
}
function bindCharge(r: Resonator, a: CombatAction): CombatAction {
  const spend =
    r.id === "camellya" && a.id === "kit-camellya-22"
      ? 70
      : r.id === "camellya" && a.id === "kit-camellya-perennial"
        ? 50
        : r.id === "qiuyuan" &&
            a.id === "precise-qiuyuan-s3-straw-cape-in-drizzly-rain"
          ? 60
          : undefined;
  if (
    spend &&
    !a.resourceOperations?.some(
      (op) => op.resourceId === "concerto" && op.operation === "consume",
    )
  )
    return {
      ...a,
      resourceOperations: [
        ...(a.resourceOperations ?? []),
        {
          resourceId: "concerto",
          stage: "before-action",
          operation: "consume",
          amount: spend,
          requireFull: true,
        },
      ],
    };
  const charge = liberationCost(r.id);
  if (
    !charge ||
    a.id !== charge.action ||
    a.resourceOperations?.some(
      (op) =>
        op.resourceId === "resonance-energy" && op.operation === "consume",
    )
  )
    return a;
  return {
    ...a,
    resourceOperations: [
      ...(a.resourceOperations ?? []),
      {
        resourceId: "resonance-energy",
        stage: "before-action",
        operation: "consume",
        amount: charge.cost,
      },
    ],
  };
}

/** Used only by the explicit energy projection. No mutation of catalogue
 * singletons, no automatic charge on subsequent phases of a Liberation. */
export function withEnergyMeters(r: Resonator): Resonator {
  if (!r.combat || r.id.startsWith("fixture")) return r;
  const charge = liberationCost(r.id);
  const resources: CombatResource[] = [...r.combat.resources];
  if (charge && !resources.some((x) => x.semantic === "resonance-energy"))
    resources.push({
      id: "resonance-energy",
      semantic: "resonance-energy",
      cap: charge.cost,
      name: "Énergie de Libération",
      notes: ["Coût de la base Encore. Départ par défaut à jauge pleine."],
    });
  if (!resources.some((x) => x.semantic === "concerto-energy"))
    resources.push({
      id: "concerto",
      semantic: "concerto-energy",
      cap: 100,
      name: "Concerto",
      notes: ["Jauge personnelle pour les relais."],
    });
  return {
    ...r,
    combat: {
      ...r.combat,
      resources,
      effects: [...r.combat.effects, ...energyEffects(r)],
      actions: r.combat.actions.map((a) => bindCharge(r, a)),
    },
  };
}
export function bindEnergyActions(
  r: Resonator,
  actions: readonly CombatAction[],
) {
  return actions.map((a) => bindCharge(r, a));
}

export interface LiberationAttempt {
  actorId: string;
  actionId: string;
  timestamp: number;
  available: number;
  cost: number;
  paid: boolean;
  /** Number of previous credits. Same-timestamp refunds belong to the
   * correct side of the debit, regardless of timestamp rounding. */
  position: number;
}

export interface EnergyTransfer {
  timestamp: number;
  actorId: string;
  actionId: string;
  recipient: string;
  source: string;
  label?: string;
  /** Unscaled gain available to the recipient after team sharing. */
  base: number;
  er: number;
  amount: number;
  credited: number;
  before: number;
  after: number;
  concerto: number;
}
/** The reviewed ER modifiers are fixed percentage points. The state already
 * resolves activation, duration, stacks, and per-sequence unlocks. */
function regeneration(state: TeamState, target: TeamActorState) {
  let er = target.finalStats.energyRegen;
  const recipient = {
    actorId: target.actorId,
    targetId: "target",
    teamMemberIds: Object.keys(state.actorsById),
  };
  for (const instance of state.activeEffects) {
    const definition = instance.definition;
    if (
      definition.target === "enemy" ||
      matchScope(definition.target, instance, recipient)
    )
      continue;
    for (const rule of definition.rules) {
      if (
        rule.accounting !== "runtime" ||
        rule.selectors?.length ||
        rule.predicates?.length
      )
        continue;
      for (const m of rule.modifiers)
        if (
          m.kind === "runtime-stat" &&
          m.stat === "energyRegen" &&
          m.mode === "flat" &&
          m.value.kind === "constant"
        )
          er += m.value.value;
    }
  }
  return Math.max(0, er);
}
const round = (v: number) => Math.round(v * 1e8) / 1e8;
export function crimsonAtCast(
  state: TeamState,
  actor: TeamActorState,
  action: CombatAction,
) {
  if (
    actor.resonatorId !== "camellya" ||
    !Object.hasOwn(crimsonCost, action.id)
  )
    return;
  const cost = crimsonCost[action.id]!;
  const before = actor.resources[pistils.id]?.current ?? 0;
  const boosted = state.activeEffects.some(
    (e) =>
      e.ownerId === actor.actorId && e.definition.id === "lab-camellya-budding",
  );
  return { cost, before, boosted };
}

/** These sources give per-cast totals. Post once at cast completion for an
 * actor actually on the field. Procs, delayed hits and Echoes cannot create a
 * second payout. A direct, flat weapon refund is handled by its own trigger. */
export function creditCast(
  state: TeamState,
  actor: TeamActorState,
  action: CombatAction,
  springReady = state.activeEffects.some(
    (e) =>
      e.ownerId === actor.actorId && e.definition.id === "lab-suisui-spring",
  ),
  crimson?: ReturnType<typeof crimsonAtCast>,
): EnergyTransfer[] {
  if (
    actor.actorId !== state.activeActorId ||
    action.talent === "echoSkill" ||
    action.talent === "outroSkill"
  )
    return [];
  const batch = baseReturn(action.id);
  if (!batch) return [];
  if (crimson) {
    const spent = (left: number) => Math.floor((100 - left) / 10 + 1e-8);
    const after = actor.resources[pistils.id]?.current ?? crimson.before;
    batch.concerto += 4 * Math.max(0, spent(after) - spent(crimson.before));
    const hits = action.multipliers.reduce((n, m) => n + m.hits, 0);
    const affected = Math.min(
      hits,
      Math.ceil(crimson.before / crimson.cost - 1e-8),
    );
    // Equal yield per contact for each of the listed actions. The hit
    // spending the final Pistil still gets the current regeneration rule.
    if (hits)
      batch.resonance = round(
        batch.resonance *
          (1 + ((crimson.boosted ? -1 : 1.5) * affected) / hits),
      );
    batch.source = "pistils";
  }
  if (
    springReady &&
    (action.id === "kit-suisui-601" || action.id === "kit-suisui-202")
  ) {
    batch.resonance += 13;
    batch.concerto += 18;
    batch.source = "lab";
  }
  const existing = (semantic: CombatResource["semantic"]) =>
    (action.resourceOperations ?? []).reduce(
      (sum, op) =>
        sum +
        (op.operation === "gain" &&
        actor.resources[op.resourceId]?.semantic === semantic
          ? op.amount
          : 0),
      0,
    );
  const concerto = Object.values(actor.resources).find(
    (r) => r.semantic === "concerto-energy",
  );
  const extra = Math.max(0, batch.concerto - existing("concerto-energy"));
  if (concerto)
    concerto.current = round(Math.min(concerto.max, concerto.current + extra));
  return distribute(state, actor, action, batch, existing("resonance-energy"));
}

/** Per-impact sources use the actual landing time. No award at cast end,
 * no charge for a projectile still pending beyond the current cycle. */
export function creditEchoHit(
  state: TeamState,
  actor: TeamActorState,
  action: CombatAction,
  index: number,
): EnergyTransfer[] {
  const base = echoEnergy(action)?.[index];
  if (!base) return [];
  const result = distribute(
    state,
    actor,
    action,
    {
      resonance: base,
      concerto: 0,
      source: echoEnergySource(action),
    },
    0,
  );
  if (action.id === "cast-echo:6000052" && index === 0) {
    const meter = actor.resources["resonance-energy"];
    if (meter) {
      const before = meter.current;
      meter.current = Math.min(meter.max, round(before + 10));
      result.push({
        timestamp: state.currentTimeSeconds,
        actorId: actor.actorId,
        actionId: action.id,
        recipient: actor.actorId,
        source: "flat",
        label: "Impermanence Heron · premier impact",
        base: 0,
        er: 0,
        amount: 10,
        before,
        after: meter.current,
        credited: round(meter.current - before),
        concerto: 0,
      });
    }
  }
  return result;
}

function distribute(
  state: TeamState,
  actor: TeamActorState,
  action: CombatAction,
  batch: EnergyReturn,
  alreadyGained: number,
) {
  const result: EnergyTransfer[] = [];
  for (const target of Object.values(state.actorsById)) {
    const meter = Object.values(target.resources).find(
      (r) => r.semantic === "resonance-energy",
    );
    const personal = actor.actorId === target.actorId;
    const base = batch.resonance * (personal ? 1 : 0.5);
    const er = regeneration(state, target);
    const amount = meter
      ? Math.max(0, round((base * er) / 100) - (personal ? alreadyGained : 0))
      : 0;
    const before = meter?.current ?? 0;
    if (meter) meter.current = round(Math.min(meter.max, before + amount));
    if (!meter && !personal) continue;
    result.push({
      timestamp: state.currentTimeSeconds,
      actorId: actor.actorId,
      actionId: action.id,
      recipient: target.actorId,
      source: batch.source,
      base,
      er,
      amount,
      before,
      after: meter?.current ?? 0,
      credited: round((meter?.current ?? 0) - before),
      concerto: personal ? batch.concerto : 0,
    });
  }
  return result;
}

/** One balance per actor. The gross break-even point is computed only for a
 * successful spend. It cannot prove the action was already affordable when
 * pressed or that temporary ER buffs or flat refunds would be active. */
export function energyBalance(
  cycle: import("./team-engine").TeamSimulationResult,
  id: string,
) {
  const actor = cycle.actorsById[id]!;
  const meter = Object.values(actor.resources).find(
    (r) => r.semantic === "resonance-energy",
  );
  const concerto = Object.values(actor.resources).find(
    (r) => r.semantic === "concerto-energy",
  );
  const rows = (cycle.energyTransfers ?? []).filter((t) => t.recipient === id);
  const own = rows.reduce((s, t) => s + (t.actorId === id ? t.amount : 0), 0);
  const shared = rows.reduce(
    (s, t) => s + (t.actorId !== id ? t.amount : 0),
    0,
  );
  const fixed = rows.reduce(
    (s, t) => s + (t.source === "flat" ? t.amount : 0),
    0,
  );
  const earned = rows.reduce((s, t) => s + t.credited, 0);
  const base = rows.reduce((s, t) => s + t.base, 0);
  const charge = liberationCost(actor.resonatorId);
  const casts = cycle.eventLog.filter(
    (e) => e.kind === "action-start" && e.actorId === id,
  );
  const uses = charge
    ? casts.filter((e) => e.actionId === charge.action).length
    : 0;
  const threshold =
    charge && uses && base > 0
      ? Math.ceil((charge.cost * uses * 1000) / base) / 10
      : undefined;
  const handoffs = cycle.eventLog
    .filter((e) => e.kind === "switch-out" && e.actorId === id)
    .map((e) => {
      const outro = cycle.eventLog.find(
        (o) =>
          o.kind === "outro" && o.actorId === id && o.timestamp === e.timestamp,
      );
      return {
        timestamp: e.timestamp,
        before:
          typeof e.payload?.concertoBefore === "number"
            ? e.payload.concertoBefore
            : undefined,
        assumed: outro?.payload?.assumedConcerto === true,
        via:
          typeof outro?.payload?.handoffEffect === "string"
            ? outro.payload.handoffEffect
            : undefined,
        granted: !!outro,
      };
    });
  const unknown = casts.flatMap((e) => {
    const a = e.actionId && actor.actions[e.actionId];
    return a &&
      a.talent !== "outroSkill" &&
      a.id !== charge?.action &&
      (a.talent === "echoSkill"
        ? !echoEnergy(a) &&
          a.multipliers.some((m) => m.percent > 0 || a.flatDamagePerHit)
        : !baseReturn(a.id))
      ? [a.name]
      : [];
  });
  return {
    id,
    name: actor.resonator.name,
    fixed: round(fixed),
    own: round(own),
    shared: round(shared),
    earned: round(earned),
    overflow: round(Math.max(0, own + shared - earned)),
    threshold,
    meter,
    uses,
    er: actor.finalStats.energyRegen,
    handoffs,
    concerto,
    unknown: [...new Set(unknown)],
  };
}

/** Budget between two consecutive full-bar spends. Restrict the estimate to a
 * single standard Liberation per cycle and the actions that actually ran.
 * A manually observed boundary cannot be used to infer natural regeneration. */
export function rechargeWindow(
  report: import("./team-dps-cycle").TeamCycleValidation,
  id: string,
) {
  const attempts = (cycle: typeof report.cycle1) =>
    cycle.liberations?.filter((t) => t.actorId === id) ?? [];
  const a = attempts(report.cycle1),
    b = attempts(report.cycle2);
  const start = a[0],
    end = b[0];
  if (
    a.length !== 1 ||
    b.length !== 1 ||
    !start.paid ||
    start.cost !== end.cost ||
    report.observedEnergyByActorId[id] !== undefined
  )
    return;
  const rows = [
    ...(report.cycle1.energyTransfers ?? []).slice(start.position),
    ...(report.cycle2.energyTransfers ?? []).slice(0, end.position),
  ].filter((t) => t.recipient === id);
  const er = report.cycle1.actorsById[id].finalStats.energyRegen;
  const base = rows.reduce((s, t) => s + t.base, 0);
  const fixed = rows.reduce(
    (s, t) => s + (t.source === "flat" ? t.amount : 0),
    0,
  );
  const extra = rows.reduce(
    (s, t) => s + (t.source === "flat" ? 0 : (t.base * (t.er - er)) / 100),
    0,
  );
  const amount = rows.reduce((s, t) => s + t.amount, 0);
  const required = Math.max(0, end.cost - fixed - extra);
  const target =
    base > 0
      ? Math.ceil((required * 1000) / base - 1e-8) / 10
      : required === 0
        ? 0
        : undefined;
  return {
    start: start.timestamp,
    end: end.timestamp,
    paid: end.paid,
    cost: end.cost,
    available: end.available,
    base: round(base),
    fixed: round(fixed),
    extra: round(extra),
    amount: round(amount),
    target,
  };
}
