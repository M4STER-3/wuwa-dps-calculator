import { baseReturn, energyBalance } from "./energy-model";
import type { CombatAction } from "./models";
import type { TeamActorInput } from "./team-engine";
import type { TeamSimulationResult } from "./team-engine";
import type { TeamCycleValidation } from "./team-dps-cycle";
import type { TemporalTimeline } from "./temporal-engine";
import { buildTheoreticalRotationTimeline } from "./theoretical-rotation";

type Key = number | string;
type Chain = {
  after: Key;
  actions: readonly Key[];
  /** Do not stop mid-combo if the next scripted cast needs the finisher. */
  full?: boolean;
  /** e.g. Verina starts at Basic 4 only once. */
  then?: readonly Key[];
};

const three = [1, 2, 3];
const four = [...three, 4];
const five = [...four, 5];
const shore = (no: number) => "precise-shorekeeper-attr-" + (1505000 + no);
const canta = (no: number) => "roster-cantarella-attr-" + (1607000 + no);
const carte = (no: number) => "roster-cartethyia-attr-" + (1409000 + no);
// Explicit insertion points prevent starting a chain in an incompatible form.
// Only known openers are eligible, never custom, manual or strict scripts.
const paths: Readonly<Record<string, Chain>> = {
  shorekeeper: {
    after: shore(27),
    actions: [1, 2, 3, 4, 27].map(shore),
    full: true,
  },
  verina: {
    after: "verina-basic-3",
    actions: ["verina-basic-4", "verina-basic-5"],
    then: five.map((n) => "verina-basic-" + n),
  },
  yinlin: { after: 4, actions: four },
  cantarella: { after: canta(3), actions: three.map(canta), full: true },
  chisa: {
    after: "chisa-intro",
    actions: ["chisa-basic-1", "chisa-basic-2", "chisa-rending-lunge"],
  },
  baizhi: { after: 13, actions: four },
  sanhua: { after: 26, actions: five },
  youhu: { after: 4, actions: four },
  cartethyia: { after: carte(4), actions: four.map(carte), full: true },
  mortefi: { after: 4, actions: four },
  jiyan: { after: 18, actions: five },
  aalto: { after: 5, actions: five },
  sigrika: { after: 19, actions: four },
  taoqi: { after: 11, actions: four },
  chixia: { after: 4, actions: four },
  yuanwu: { after: 5, actions: five },
  lumi: { after: 1, actions: [1] },
  rebecca: { after: 4, actions: four },
  "luuk-herssen": { after: 4, actions: four },
  "rover-spectro": { after: 4, actions: four },
  phoebe: { after: 24, actions: three },
  danjin: { after: 23, actions: three },
  "rover-havoc": { after: 5, actions: five },
  "yangyang-xuanling": { after: 4, actions: four, full: true },
};

export interface ConcertoPreparation {
  after: string;
  actions: readonly string[];
  before: number;
}
export function relayCounts(cycle: TeamSimulationResult) {
  const exits = cycle.eventLog.filter((e) => e.kind === "switch-out");
  const relays = cycle.eventLog.filter(
    (e) => e.kind === "outro" && e.payload?.incomingActorId,
  );
  const assumed = relays.filter(
    (e) => e.payload?.assumedConcerto === true,
  ).length;
  const earned = relays.filter(
    (e) => e.payload?.assumedConcerto === false,
  ).length;
  return { total: exits.length, earned, assumed };
}

/** Size a candidate using published base Concerto. Only the subsequent
 * replay decides whether the handoff was earned. No credit is injected. */
export function planConcerto(
  actor: TeamActorInput,
  trial: TeamCycleValidation,
  finishChain = false,
) {
  const {
    actorId,
    resonator: { id },
  } = actor;
  if (actor.rotationOptions?.customActions?.length || !Object.hasOwn(paths, id))
    return;
  const hand = energyBalance(trial.cycle1, actorId).handoffs[0];
  if (!hand?.assumed || hand.before === undefined || hand.before >= 100) return;
  const path = paths[id]!;
  const key = (a: Key) => (typeof a === "string" ? a : "kit-" + id + "-" + a);
  const actions: string[] = [];
  let forecast = hand.before;
  for (let loops = 0; loops < 6; loops++) {
    for (const step of loops ? (path.then ?? path.actions) : path.actions) {
      const code = key(step);
      const gain = baseReturn(code)?.concerto;
      if (!gain || gain <= 0 || actions.length >= 24) return;
      actions.push(code);
      forecast += gain;
      if (!finishChain && !path.full && forecast >= 100 - 1e-8) break;
    }
    if (forecast >= 100 - 1e-8)
      return { after: key(path.after), actions, before: hand.before };
  }
}

/** Recalibrating an extended rotation to the original duration would make
 * the extra casts free. Keep the original measured windows unchanged and
 * compile an independent segment, then shift the original event anchors. */
export function extendForConcerto(
  original: TemporalTimeline,
  plan: ConcertoPreparation | undefined,
  actions: readonly CombatAction[],
) {
  if (!plan) return;
  const position = original.entries
    .map((e) => e.actionId)
    .lastIndexOf(plan.after);
  if (
    position < 0 ||
    !plan.actions.length ||
    plan.actions.some((id) => !actions.some((a) => a.id === id))
  )
    return;
  const segment = buildTheoreticalRotationTimeline(
    {
      id: original.rotationId + "-concerto",
      name: "Préparation du relais",
      clock: original.clock ?? "combat",
      steps: plan.actions.map((actionId) => ({ actionId })),
    },
    actions,
  );
  const offset = original.entries[position]!.endTimeSeconds;
  const duration = segment.finalDurationSeconds;
  const shift = (entries: TemporalTimeline["entries"], seconds: number) =>
    entries.map((e) => ({
      ...e,
      startTimeSeconds: e.startTimeSeconds + seconds,
      endTimeSeconds: e.endTimeSeconds + seconds,
    }));
  const start = original.entries.slice(0, position + 1);
  const finish = shift(original.entries.slice(position + 1), duration);
  const added = shift(segment.entries, offset);
  const anchors = {
    ...original,
    entries: [...start, ...finish],
    finalDurationSeconds: original.finalDurationSeconds + duration,
    rawDurationSeconds:
      original.rawDurationSeconds + segment.rawDurationSeconds,
    estimatedDurationSeconds:
      original.estimatedDurationSeconds + segment.estimatedDurationSeconds,
    frozenSeconds: (original.frozenSeconds ?? 0) + (segment.frozenSeconds ?? 0),
  };
  return {
    anchors,
    timeline: {
      ...anchors,
      entries: [...start, ...added, ...finish].map((e, index) => ({
        ...e,
        index,
      })),
    },
    detail: {
      before: plan.before,
      duration,
      offset,
      after: original.entries[position]!.label,
      entries: added,
    },
  };
}
