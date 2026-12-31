/**
 * Deterministic reference runs on the same models as the browser.
 * Invoke npm run lab:audit after generating the catalogue.
 * No browser storage, user builds or external API calls.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { samples, nameOf } from "@/features/lab/samples";
import { mainEchoes, resonators, weapons } from "@/data/lab-catalog";
import { equipEchoes } from "@/domain/equipped-echo";
import { fullEchoReturn } from "@/domain/echo-contacts";
import { starterEchoes, starterSets } from "@/domain/echo-starter";
import {
  DEFAULT_LAB_TARGET as target,
  resolvePersonalLoadout,
  runRotationLab,
} from "@/domain/personal-dps-lab";
import {
  coverage,
  rotationAudit,
  type RotationReview,
} from "@/domain/rotation-audit";
import { isExperimental } from "@/data/lab-projection";
import { rotationCaveats } from "@/data/rotation-caveats";
import {
  teamExamples,
  exampleFor,
  type TeamExample,
} from "@/data/team-examples";
import { prepareExample } from "@/domain/team-examples";
import { prepareTeam, assessTeam, type PreparedTeam } from "@/domain/team-lab";
import { replayWithEchoes } from "@/domain/recharge-gear";
import {
  energyBalance,
  rechargeWindow,
  baseReturn,
  resourceSource,
  energySource,
  hitEnergySource,
} from "@/domain/energy-model";
import { analyzeBuffCoverage } from "@/domain/impact-buffs";
import { compareTeamBuffs } from "@/domain/team-buff-comparison";
import { relayCounts } from "@/domain/concerto-preparation";
import {
  describeWindow,
  wuwaLabSource,
  irisSource,
  wuwaSimSource,
  type ActionClock,
} from "@/domain/community-timing";
import type { UserBuild, Sequence } from "@/domain/models";
import type { TeamCycleValidation } from "@/domain/team-dps-cycle";
import type { TeamRotationDraft } from "@/domain/team-rotation-builder";

const models = [
  ...new Map([...samples].reverse().map((b) => [b.resonatorId, b])).values(),
].sort((a, b) => nameOf(a).localeCompare(nameOf(b), "fr"));
const reports = rotationAudit(samples).sort((a, b) =>
  a.name.localeCompare(b.name, "fr"),
);
const roster = coverage(reports);
const seqs = [0, 1, 2, 3, 4, 5, 6] as const;
const expected = (a: number, b: number, label: string) => {
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > 0.0001)
    throw Error(label + " · " + a + " ≠ " + b);
};
const sequenceChecks = { combat: 0, animation: 0 };
const problems: string[] = [];
const unique = (xs: string[]) => [...new Set(xs)];
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

function firstPass(t: PreparedTeam) {
  const r = assessTeam(t, target);
  if (!r?.dps.available)
    throw Error(
      [
        ...t.diagnostics,
        ...(r?.diagnostics ?? []),
        ...(r?.cycle1.diagnostics.map((v) => v.code) ?? []),
      ].join(" / ") || "Incomplete cycle",
    );
  expected(
    sum(Object.values(r.dps.byActor).map((x) => x.expectedDamage)),
    r.dps.totalExpectedDamage,
    "Contribution",
  );
  return r;
}
function personal(
  build: UserBuild,
  scenarioId: string,
  clock: ActionClock,
  count = true,
) {
  const solo = runRotationLab(
    resolvePersonalLoadout(build),
    build.finalStats,
    target,
    undefined,
    { scenarioId, calibration: clock },
  )!;
  const p = solo.simulation;
  const single = firstPass(
    prepareTeam(
      [build],
      {
        version: 1,
        mode: "automatic",
        selectedBuildIds: [build.id],
        actorIds: ["member"],
        startingActorId: "member",
        scenariosByActorId: { member: scenarioId },
        steps: [],
        trackEnergy: true,
        clock,
      },
      {},
    ),
  );
  const label = [build.resonatorId, scenarioId, build.sequence, clock].join(
    " ",
  );
  expected(p.personalDamage.expected, single.dps.totalExpectedDamage, label);
  expected(
    p.rotationDurationSeconds,
    single.dps.durationSeconds!,
    label + " duration",
  );
  const outcomes = (k: string) =>
    sum(
      p.eventLog
        .filter((e) => e.kind === k && typeof e.payload?.amount === "number")
        .map((e) => Number(e.payload?.amount)),
    );
  expected(
    outcomes("heal-applied"),
    sum(single.cycle1.healingEvents.map((e) => e.result.amount)),
    label + " healing",
  );
  expected(
    outcomes("shield-gained"),
    sum(single.cycle1.shieldEvents.map((e) => e.result.amount)),
    label + " shield",
  );
  if (count) sequenceChecks[clock]++;
  return solo;
}
const names = (team: PreparedTeam) =>
  Object.fromEntries(team.actors.map((x) => [x.actorId, x.resonator.name]));
const transitions = (r: TeamCycleValidation) =>
  Object.keys(r.cycle1.actorsById).map((id) => energyBalance(r.cycle1, id));
// A replay can pay every Liberation and still assume an Outro. Only count
// handoffs when both passes were actually executed in full.
const earnedRelays = (r: TeamCycleValidation) =>
  r.twoCycleDps == null
    ? null
    : relayCounts(r.cycle1).earned + relayCounts(r.cycle2).earned;
const blocked = (r: TeamCycleValidation) =>
  unique(
    r.cycle2.diagnostics.map((d) =>
      d.shortage
        ? r.cycle1.actorsById[d.shortage.actorId]!.resonator.name
        : d.code,
    ),
  );
function exampleTeam(plan: TeamExample) {
  const prep = prepareExample(plan, samples);
  if (!prep) throw Error("Missing team " + plan.id);
  return prep;
}
function preparedReplay(plan: TeamExample, finishChains: boolean) {
  const { builds, draft } = exampleTeam(plan);
  const team = prepareTeam(
    builds,
    { ...draft, prepareHandoffs: true, finishChains },
    {},
  );
  const baseline = firstPass(team);
  const { replay, suggestions } = replayWithEchoes(
    team,
    baseline,
    target,
    true,
  )!;
  return {
    seconds: baseline.dps.durationSeconds,
    damage: baseline.dps.totalExpectedDamage,
    second: baseline.twoCycleDps,
    initialEarned: earnedRelays(baseline),
    afterSecond: replay.twoCycleDps,
    afterDamage: replay.dps.totalExpectedDamage,
    afterSeconds: replay.dps.durationSeconds,
    wait: replay.cooldownWaitSeconds,
    firstRelays: relayCounts(replay.cycle1),
    secondRelays: relayCounts(replay.cycle2),
    afterBlocked: blocked(replay),
    members: team.blocks.map((block, i) => {
      const { id, budget, proposal } = suggestions[i]!;
      const hand = (cycle: TeamCycleValidation["cycle1"]) =>
        energyBalance(cycle, id).handoffs[0];
      return {
        name: builds[i] && nameOf(builds[i]),
        actions: block.preparation?.entries.map((e) => e.label) ?? [],
        added: block.preparation?.duration ?? 0,
        anchor: block.preparation?.after,
        target: budget?.target,
        ceiling: proposal?.ceiling.maximum,
        projected: proposal?.build.finalStats.energyRegen,
        changes:
          proposal?.changes.map((c) => ({
            position: c.index + 1,
            main: c.primary,
            before: c.previous,
            after: c.next,
            removed: c.replaced,
          })) ?? [],
        energy: rechargeWindow(replay, id)?.available,
        first: hand(replay.cycle1),
        second: hand(replay.cycle2),
      };
    }),
  };
}
function composition(plan: TeamExample) {
  const { builds, draft } = exampleTeam(plan);
  const team = prepareTeam(builds, draft, {});
  const r = firstPass(team);
  const test = replayWithEchoes(team, r, target, true)!;
  const modified = test.replay;
  const label = names(team);
  const without = compareTeamBuffs(team, r, target);
  if (!without) throw Error("Different impacts in " + plan.id);
  const members = transitions(r).map((b, i) => {
    const q = test.suggestions[i];
    const gain = compareTeamBuffs(team, r, target, b.id);
    if (!gain) throw Error("Different impacts for " + b.name);
    return {
      name: b.name,
      id: builds[i].resonatorId,
      scenario: team.blocks[i].scenarioId,
      sequence: builds[i].sequence,
      damage: r.dps.byActor[b.id]?.expectedDamage,
      unbuffed: without.members[i].without,
      withoutDonor: gain.total.without,
      base: b.er,
      target: q.budget?.target,
      projected: q.proposal?.build.finalStats.energyRegen,
      ceiling: q.proposal?.ceiling.maximum,
      mainChanges: q.proposal?.changes.filter((x) => x.primary).length,
      pieces: q.proposal?.changes.length,
      concerto: b.handoffs[0]?.before,
      assumed: b.handoffs[0]?.assumed,
      method: b.handoffs[0]?.via,
      energy: q.budget?.available,
      cost: q.budget?.cost,
      passed: q.budget?.paid,
      paidAfter: rechargeWindow(modified, b.id)?.paid,
    };
  });
  const effects = analyzeBuffCoverage(r.cycle1.damageEvents).map((x) => ({
    ...x,
    provider: label[x.provider] ?? x.source,
    receiver: label[x.receiver],
  }));
  return {
    id: plan.id,
    minimal: preparedReplay(plan, false),
    finished: preparedReplay(plan, true),
    order: builds.map(nameOf),
    members,
    effects,
    goal: plan.focus,
    damage: r.dps.totalExpectedDamage,
    without: without.total.without,
    seconds: r.dps.durationSeconds,
    blocked: blocked(r),
    second: r.twoCycleDps,
    earned: earnedRelays(r),
    afterSecond: modified.twoCycleDps,
    afterEarned: earnedRelays(modified),
    afterBlocked: blocked(modified),
    encounters: modified.dps.totalExpectedDamage,
    afterSeconds: modified.dps.durationSeconds,
    wait: r.cooldownWaitSeconds,
    assumes: sum(members.map((m) => Number(m.assumed))),
    afterAssumes: transitions(modified).filter((b) =>
      b.handoffs.some((h) => h.assumed),
    ).length,
  };
}
function inspect(s: RotationReview, sequence: Sequence) {
  const slug = s.resonatorId;
  const plan =
    teamExamples.find(
      (e) => e.variants[slug] === s.id && e.members.includes(slug),
    ) ?? exampleFor(slug)!;
  const { builds, draft } = exampleTeam(plan);
  const i = plan.members.indexOf(slug);
  const id = draft.actorIds[i]!;
  const b = { ...builds[i], sequence };
  const team = prepareTeam(
    builds,
    {
      ...draft,
      scenariosByActorId: { ...draft.scenariosByActorId, [id]: s.id },
      sequencesByActorId: { [id]: sequence },
    },
    {},
  );
  if (team.blocks[i].scenarioId !== s.id)
    throw Error("Unexpected variant " + s.id);
  const r = firstPass(team);
  const self = r.dps.byActor[id]!;
  const solo = personal(b, s.id, "combat").simulation;
  const anim = personal(b, s.id, "animation").simulation;
  const power = compareTeamBuffs(team, r, target, id);
  const all = compareTeamBuffs(team, r, target);
  if (!power || !all) throw Error("Paired replay altered timeline " + s.id);
  const timeline = r.cycle1;
  const member = timeline.actorsById[id]!;
  const table: Record<string, number> = {};
  for (const e of timeline.damageEvents)
    if (e.damageOwnerId === id && e.damage.status === "supported")
      table[e.actionId] = (table[e.actionId] ?? 0) + e.damage.total.expected;
  const top = Object.entries(table).sort(([, a], [, b]) => b - a)[0];
  const energy = rechargeWindow(r, id);
  const balance = energyBalance(timeline, id);
  const hand = balance.handoffs[0];
  const labels = names(team);
  const buffs = analyzeBuffCoverage(timeline.damageEvents).filter(
    (v) => v.receiver === id && v.provider !== id,
  );
  return {
    id: slug,
    name: s.name,
    scenario: s.id,
    seq: sequence,
    combat: solo.rotationDurationSeconds,
    solo: solo.personalDamage.expected,
    wall: anim.rotationDurationSeconds,
    animation: anim.personalDamage.expected,
    group: plan.id,
    order: builds.map(nameOf),
    position: i + 1,
    seconds: r.dps.durationSeconds,
    team: r.dps.totalExpectedDamage,
    personal: self.expectedDamage,
    withoutSource: power.total.without,
    withoutAllies: all.members[i].without,
    top: member.actions[top?.[0]]?.name ?? top?.[0],
    topDamage: top?.[1],
    healing: sum(
      timeline.healingEvents
        .filter((e) => e.outcomeOwnerId === id)
        .map((e) => e.result.amount),
    ),
    shields: sum(
      timeline.shieldEvents
        .filter((e) => e.outcomeOwnerId === id)
        .map((e) => e.result.amount),
    ),
    er: balance.er,
    need: energy?.target,
    concerto: hand?.before,
    assumed: hand?.assumed,
    via: hand?.via,
    shortage:
      energy && !energy.paid ? energy.cost - energy.available : undefined,
    second: r.twoCycleDps,
    earned: earnedRelays(r),
    blocked: blocked(r),
    assumptions: transitions(r).filter((b) => b.handoffs.some((h) => h.assumed))
      .length,
    allyBuffs: unique(
      buffs.map(
        (x) => (labels[x.provider] ?? "") + " / " + (x.label || x.source),
      ),
    ),
    personalWarnings: unique(solo.diagnostics.map((d) => d.code)),
  };
}
function rotation(s: RotationReview) {
  const b = {
    ...samples.find((x) => x.id === s.buildId)!,
    sequence: s.min as Sequence,
  };
  const l = resolvePersonalLoadout(b);
  const get = (calibration: ActionClock) =>
    runRotationLab(l, b.finalStats, target, undefined, {
      scenarioId: s.id,
      calibration,
    })!.timeline;
  const wall = get("animation"),
    combat = get("combat");
  const entries = combat.entries.map((e, i) => {
    const a = wall.entries[i]!;
    if (a.actionId !== e.actionId) throw Error("Timeline mismatch " + s.id);
    const source = e.window ?? e.impactWindow;
    const window = source && describeWindow(source);
    const duration = e.endTimeSeconds - e.startTimeSeconds;
    return {
      actionId: e.actionId,
      name: e.label,
      seconds: duration,
      start: e.startTimeSeconds,
      wall: a.endTimeSeconds - a.startTimeSeconds,
      cancel: a.cancelTimingSeconds,
      hitCount: a.hitTimingsSeconds?.length ?? 0,
      hits: a.hitsDocumented ? a.hitTimingsSeconds : undefined,
      extra: a.followUpOffsets,
      source: window?.source,
      impactOnly: !!e.impactWindow,
      sourceNote: window?.note,
      sourceUrl: window?.url,
      gains:
        e.actionId && e.actionId === l.mainEcho?.action?.id
          ? fullEchoReturn(l.mainEcho.action)
          : e.actionId
            ? baseReturn(e.actionId)
            : undefined,
    };
  });
  return {
    ...s,
    entries,
    weapon: l.weapon?.name,
    rank: b.weapon.rank,
    echo: l.mainEcho?.name,
    stats: b.finalStats,
    level: b.characterLevel,
    talents: b.skillLevels,
    experimental: isExperimental(s.resonatorId),
    caveat: rotationCaveats[s.resonatorId],
    urlLab: s.lab ? wuwaLabSource(s.lab) : undefined,
    urlIris: s.iris ? irisSource(s.iris) : undefined,
  };
}

/** Hold the final stat sheet fixed so these runs isolate the engine's
 * treatment of active skills, conditional passives and triggered outcomes.
 * These are consistency checks, not a ranking of the equipment. */
function equipment() {
  const score = () => ({ total: 0, passed: 0, ids: new Set<string>() });
  const scores = { weapons: score(), echoes: score(), sets: score() };
  for (const b of models) {
    const r = resonators.find((x) => x.id === b.resonatorId)!;
    const variant = reports.find((v) => v.resonatorId === r.id && v.min === 0)!;
    function test(category: keyof typeof scores, id: string, build: UserBuild) {
      const record = scores[category];
      record.total++;
      record.ids.add(id);
      try {
        personal(build, variant.id, "combat", false);
        record.passed++;
      } catch (e) {
        problems.push([category, id, r.id, String(e)].join(" "));
      }
    }
    for (const weapon of weapons) {
      if (weapon.type !== r.weaponType || weapon.id.startsWith("fixture"))
        continue;
      for (const rank of [1, 5])
        test("weapons", weapon.id, {
          ...b,
          weapon: { weaponId: weapon.id, level: 90, rank },
        });
    }
    for (const echo of mainEchoes) {
      if (!echo.id.startsWith("fixture"))
        test("echoes", echo.id, {
          ...equipEchoes(b, undefined),
          mainEchoId: echo.id,
        });
    }
    for (const set of starterSets) {
      const pack = starterEchoes(set.id, r.element, "attack", "crit-rate");
      test("sets", set.id, equipEchoes(b, pack));
    }
  }
  return Object.fromEntries(
    Object.entries(scores).map(([k, s]) => [
      k,
      {
        unique: s.ids.size,
        total: s.total,
        passed: s.passed,
      },
    ]),
  );
}
function pairs() {
  const result = [];
  for (const a of models)
    for (const b of models)
      if (a.resonatorId !== b.resonatorId)
        for (const sequence of [0, 6] as const) {
          const draft: TeamRotationDraft = {
            version: 1,
            mode: "automatic",
            selectedBuildIds: [a.id, b.id],
            clock: "combat",
            actorIds: ["first", "second"],
            startingActorId: "first",
            steps: [],
            trackEnergy: true,
          };
          try {
            const t = prepareTeam([a, { ...b, sequence }], draft, {});
            const r = firstPass(t);
            if (!(
              r.dps.totalExpectedDamage > 0 &&
              r.dps.byActor.second.expectedDamage > 0 &&
              r.dps.byActor.first.expectedDamage > 0
            ))
              throw Error("No damage");
            result.push({
              a: nameOf(a),
              b: nameOf(b),
              seq: sequence,
              firstRank: a.sequence,
              contribution: r.dps.byActor.second.expectedDamage,
              ally: r.dps.byActor.first.expectedDamage,
              relays: relayCounts(r.cycle1).assumed,
              earned: earnedRelays(r),
              blocked: blocked(r),
              seconds: r.dps.durationSeconds,
              damage: r.dps.totalExpectedDamage,
              second: r.twoCycleDps,
              issues: unique(r.cycle2.diagnostics.map((v) => v.code)),
            });
          } catch (error) {
            problems.push(
              [a.resonatorId, b.resonatorId, sequence, String(error)].join(" "),
            );
          }
        }
  return result;
}
const rotations = reports.map(rotation);
const trios = teamExamples.map(composition);
for (const mode of ["minimal", "finished"] as const) {
  const rows = trios.map((t) => t[mode]);
  console.log(mode, {
    firstRelays: sum(rows.map((r) => r.firstRelays.earned)),
    secondRelays: sum(rows.map((r) => r.secondRelays.earned)),
    withModels: rows.filter((r) => r.second).length,
    withEchoes: rows.filter((r) => r.afterSecond).length,
    paid: rows.filter(
      (r) =>
        r.afterSecond &&
        r.firstRelays.earned === 3 &&
        r.secondRelays.earned === 3,
    ).length,
  });
}
const checks = [];
console.log(
  roster,
  "Trios",
  trios.length,
  "second",
  trios.filter((x) => x.second).length,
  "with Echoes",
  trios.filter((x) => x.afterSecond).length,
);
for (const s of reports) {
  for (const sequence of seqs) {
    if (sequence < s.min || sequence > s.max) continue;
    try {
      checks.push(inspect(s, sequence));
    } catch (e) {
      problems.push(s.id + " S" + sequence + " " + String(e));
    }
  }
}
console.log(
  "Cases",
  checks.length,
  "Individual and team-of-one parity",
  sequenceChecks,
  problems.slice(0, 5),
);
const duos = process.argv.includes("--pairs") ? pairs() : undefined;
if (duos)
  console.log(
    "Duos",
    duos.length,
    "second",
    duos.filter((x) => x.second).length,
  );
const gear = process.argv.includes("--gear") ? equipment() : undefined;
if (gear) console.log(gear);
const data = {
  target,
  sources: { wuwaSimSource, resourceSource, energySource, hitEnergySource },
  roster,
  sequenceChecks,
  checks,
  rotations,
  trios,
  duos,
  gear,
  problems,
};
mkdirSync(".tmp", { recursive: true });
writeFileSync(".tmp/audit-lab.json", JSON.stringify(data));
if (problems.length) {
  console.error(
    problems.length,
    "case(s) to investigate",
    problems.slice(0, 8),
  );
  process.exitCode = 1;
}
