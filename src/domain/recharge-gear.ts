import { reviewedEchoStatTableV1 as table } from "@/game-data/echo-stats-v1";
import { resolveEchoLoadoutV1 } from "@/game-data/echo-loadout";
import { echoLoadoutCatalog } from "./personal-sonata-loadout";
import { gearPreview } from "./lab-gear";
import { assessTeam, prepareTeam, type PreparedTeam } from "./team-lab";
import { rechargeWindow } from "./energy-model";
import type { LabTarget } from "./personal-dps-lab";
import type { TeamCycleValidation } from "./team-dps-cycle";
import type { UserBuild } from "./models";
import type { UserEquippedEchoV1 } from "./user-echo-loadout";

const er = "echo-sub-energy-regen";
const rolls = table.substatRolls.find((r) => r.statId === er)!.values;
const main = table.primaryMainStatsByCost[3].find(
  (m) => m.stat === "energyRegen",
)!;
const points = main.progression.points.find((p) => p.level === 25)!.value;
const maxRoll = Math.max(...rolls);

export interface PieceChange {
  index: number;
  before: UserEquippedEchoV1;
  after: UserEquippedEchoV1;
  primary: boolean;
  previous?: number;
  next?: number;
  replaced?: string;
}
type Path = { gain: number; penalty: number; changes: PieceChange[] };
const tenths = (x: number) => Math.round(x * 10);

function alternatives(
  before: UserEquippedEchoV1,
  index: number,
  canSwapMain: boolean,
  allowReplacement: boolean,
) {
  const current = before.substats.find((x) => x.statId === er);
  const full = before.substats.length === 5 && !current;
  // Keep the CRIT rolls. Prefer a flat roll if replacing a piece with five
  // substats. The resulting build still has to pass the normal loadout resolver.
  const replaced = full
    ? (before.substats.find((v) => v.statId.endsWith("-flat")) ??
      before.substats.find((v) => !v.statId.includes("crit-")))
    : undefined;
  const upgrades =
    full && (!allowReplacement || !replaced)
      ? []
      : rolls.filter((v) => v > (current?.value ?? 0));
  const out: Path[] = [];
  for (const primary of canSwapMain ? [false, true] : [false]) {
    for (const next of [undefined, ...upgrades]) {
      const after = {
        ...before,
        primaryMainStatId: primary ? main.id : before.primaryMainStatId,
        substats:
          next === undefined
            ? before.substats
            : [
                ...before.substats.filter(
                  (v) => v !== current && v !== replaced,
                ),
                { statId: er, value: next },
              ],
      };
      const gain = tenths(
        (primary ? points : 0) +
          (next === undefined ? 0 : next - (current?.value ?? 0)),
      );
      // Lexicographic preference: keep primary stats, keep existing non-ER
      // substats, change fewer pieces, then minimize ER above the target.
      const penalty =
        (primary ? 100 : 0) + (next && replaced ? 10 : 0) + Number(gain > 0);
      out.push({
        gain,
        penalty,
        changes: gain
          ? [
              {
                index,
                before,
                after,
                primary,
                next,
                previous: current?.value,
                replaced: next ? replaced?.statId : undefined,
              },
            ]
          : [],
      });
    }
  }
  return out;
}

export function estimateEchoCeiling(b: UserBuild) {
  const old = b.echoLoadout;
  if (!old?.echoes.length) return;
  const valid = resolveEchoLoadoutV1(echoLoadoutCatalog, old);
  const three = valid.echoes.filter((e) => e.cost === 3).length;
  const base =
    b.finalStats.energyRegen - valid.contributions.percentagePoints.energyRegen;
  if (base < -1e-6) return;
  return {
    current: b.finalStats.energyRegen,
    maximum: base + maxRoll * valid.echoes.length + points * three,
    withoutMain:
      b.finalStats.energyRegen +
      maxRoll * valid.echoes.length -
      old.echoes.reduce(
        (s, e) => s + (e.substats.find((v) => v.statId === er)?.value ?? 0),
        0,
      ),
  };
}

/** Exact bounded search over the allowed rolls. There are at most five
 * slots, up to three 3-cost primaries, and only 0.1-point increments.
 * Keep just the least disruptive path for each reachable gain. */
export function suggestRecharge(
  b: UserBuild,
  target: number,
  allowReplacement = true,
) {
  const old = b.echoLoadout;
  if (
    !old?.echoes.length ||
    !Number.isFinite(target) ||
    target < 0 ||
    target > 1000
  )
    return;
  const ceiling = estimateEchoCeiling(b);
  if (!ceiling) return;
  const needed = Math.ceil((target - b.finalStats.energyRegen) * 10 - 1e-6);
  if (needed <= 0)
    return {
      build: b,
      changes: [] as PieceChange[],
      target,
      ceiling,
      reached: true,
    };
  const valid = resolveEchoLoadoutV1(echoLoadoutCatalog, old);
  let paths = new Map<number, Path>([
    [0, { gain: 0, penalty: 0, changes: [] }],
  ]);
  for (const [index, before] of old.echoes.entries()) {
    const candidates = alternatives(
      before,
      index,
      valid.echoes[index].cost === 3 && before.primaryMainStatId !== main.id,
      allowReplacement,
    );
    const next = new Map<number, Path>();
    for (const start of paths.values()) {
      for (const delta of candidates) {
        const gain = start.gain + delta.gain;
        const penalty = start.penalty + delta.penalty;
        if (penalty >= (next.get(gain)?.penalty ?? Infinity)) continue;
        next.set(gain, {
          gain,
          penalty,
          changes: [...start.changes, ...delta.changes],
        });
      }
    }
    paths = next;
  }
  const list = [...paths.values()];
  const best =
    list
      .filter((x) => x.gain >= needed)
      .sort((a, b) => a.penalty - b.penalty || a.gain - b.gain)[0] ??
    list.sort((a, b) => b.gain - a.gain)[0]!;
  const echoes = old.echoes.map(
    (e, i) => best.changes.find((change) => change.index === i)?.after ?? e,
  );
  const preview = gearPreview(
    b,
    { ...b, echoLoadout: { ...old, echoes } },
    "delta",
  );
  return {
    build: preview,
    changes: best.changes,
    target,
    ceiling,
    reached: preview.finalStats.energyRegen + 1e-6 >= target,
  };
}
export function replayWithEchoes(
  team: PreparedTeam,
  result: TeamCycleValidation,
  target: LabTarget,
  allowReplacement: boolean,
) {
  const { builds, draft, rotations, history } = team.source;
  const baseline =
    Object.keys(draft.erByActorId ?? {}).length ||
    Object.keys(draft.observedEnergyByActorId ?? {}).length
      ? assessTeam(
          prepareTeam(
            builds,
            {
              ...draft,
              erByActorId: undefined,
              observedEnergyByActorId: undefined,
            },
            rotations,
            history,
            target,
          ),
          target,
        )
      : result;
  if (!baseline?.dps.available) return;
  const suggestions = builds.map((build, i) => {
    const actor = team.actors[i];
    const id = actor.actorId;
    const budget = rechargeWindow(baseline, id);
    const name = actor.resonator.name;
    const base = build.finalStats.energyRegen;
    try {
      const proposal =
        budget?.target !== undefined
          ? suggestRecharge(build, budget.target, allowReplacement)
          : undefined;
      return { id, name, base, budget, proposal };
    } catch {
      return { id, name, base, budget, proposal: undefined };
    }
  });
  const replay = assessTeam(
    prepareTeam(
      builds.map((b, i) => suggestions[i]?.proposal?.build ?? b),
      { ...draft, erByActorId: undefined, observedEnergyByActorId: undefined },
      rotations,
      history,
      target,
    ),
    target,
  );
  if (!replay) return;
  return { suggestions, replay, baseline };
}
