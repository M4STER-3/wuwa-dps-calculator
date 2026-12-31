import {
  rotationReference,
  scenarioEligibility,
} from "@/data/rotation-references";
import { timingAvailability } from "./community-timing";
import { type UserBuild } from "./models";
import { resolvePersonalLoadout } from "./personal-dps-lab";
import {
  allRotationScenarios,
  selectPersonalRotationScenario,
} from "./personal-rotation-selection";
import { withPreciseMainEchoCast } from "./precise-main-echo-scenarios";
import { scenarioRotationTarget } from "./rotation-contract";
import { buildTheoreticalRotationTimeline } from "./theoretical-rotation";

/** Same kit, variant selection, exit replacement and equipped Echo as the
 * actual calculator. Count repeated casts, not only unique talent IDs. */
export function rotationAudit(builds: readonly UserBuild[]) {
  return allRotationScenarios.map((scenario) => {
    const build = builds.find((b) => b.resonatorId === scenario.resonatorId);
    if (!build) throw Error("Modèle manquant · " + scenario.resonatorId);
    const eligibility = scenarioEligibility[scenario.id];
    const sequence = (eligibility?.min ?? 0) as UserBuild["sequence"];
    const kit = resolvePersonalLoadout({ ...build, sequence });
    const recipe = selectPersonalRotationScenario(
      scenario.resonatorId,
      undefined,
      { scenarioId: scenario.id },
      sequence,
      kit.actions,
    )!;
    const sc = withPreciseMainEchoCast(
      recipe,
      scenario.resonatorId,
      kit.mainEcho,
      kit.actions,
    );
    const actions = [...kit.actions, ...(sc.extraActions ?? [])];
    const byId = new Map(actions.map((a) => [a.id, a]));
    const all = buildTheoreticalRotationTimeline(
      { ...sc.rotation, clock: "combat" },
      actions,
    );
    const character = all.entries.filter(
      (e) => e.actionId && byId.get(e.actionId)?.talent !== "echoSkill",
    );
    const echo = all.entries.filter(
      (e) => e.actionId && byId.get(e.actionId)?.talent === "echoSkill",
    );
    const echoTiming = timingAvailability(echo);
    const timing = timingAvailability(character);
    const defaultTarget = scenarioRotationTarget(sc, kit.resonator!, sequence);
    const summary = character.map((e) => ({
      label: e.label,
      seconds: e.baseDurationSeconds,
      source: e.source,
      hits: e.hitTimingsSeconds?.length ?? 0,
      documented: !!e.window,
      hitTimes: !!e.hitsDocumented,
    }));
    return {
      id: sc.id,
      resonatorId: sc.resonatorId,
      buildId: build.id,
      name: kit.resonator!.name,
      element: kit.resonator!.element,
      variant: sc.name,
      min: sequence,
      max: eligibility?.max ?? 6,
      note: eligibility?.note,
      reference: rotationReference(sc),
      defaultTarget,
      animation: all.rawDurationSeconds,
      combat: all.finalDurationSeconds,
      freeze: all.frozenSeconds ?? 0,
      steps: all.entries.length,
      casts: character.length,
      echoCasts: echo.length,
      echoWindows: echoTiming.durations,
      echoContacts: echo.reduce(
        (n, e) => n + (e.hitTimingsSeconds?.length ?? 0),
        0,
      ),
      echoImpacts: echoTiming.impacts,
      echoSource: echoTiming.calc,
      hits: summary.reduce((n, e) => n + e.hits, 0),
      ...timing,
      details: summary,
    };
  });
}
export type RotationReview = ReturnType<typeof rotationAudit>[number];
export function coverage(rows: readonly RotationReview[]) {
  const sum = (key: "steps" | "durations" | "impacts" | "hits" | "casts") =>
    rows.reduce((n, r) => n + r[key], 0);
  return {
    actors: new Set(rows.map((r) => r.resonatorId)).size,
    variants: rows.length,
    steps: sum("steps"),
    durations: sum("durations"),
    impacts: sum("impacts"),
    hits: sum("hits"),
    casts: sum("casts"),
    echoCasts: rows.reduce((n, r) => n + r.echoCasts, 0),
    echoWindows: rows.reduce((n, r) => n + r.echoWindows, 0),
    echoContacts: rows.reduce((n, r) => n + r.echoContacts, 0),
    echoImpacts: rows.reduce((n, r) => n + r.echoImpacts, 0),
    references: rows.filter((r) => r.reference).length,
    sourced: new Set(
      rows.filter((r) => r.durations > 0).map((r) => r.resonatorId),
    ).size,
    fromLab: new Set(rows.filter((r) => r.lab).map((r) => r.resonatorId)).size,
    fromIris: new Set(rows.filter((r) => r.iris).map((r) => r.resonatorId))
      .size,
    fromSim: new Set(rows.filter((r) => r.sim).map((r) => r.resonatorId)).size,
  };
}
