import type { RuntimeBaseStatBasis } from "./combat-context";
import type { DamageAmounts, DamageTarget } from "./damage-engine";
import type { ActionDefinitionV02 } from "./effect-models";
import { materializeWeaponForRank } from "./equipment-rank";
import type {
  CombatAction,
  FinalStats,
  MainEcho,
  Resonator,
  Sonata,
  UserBuild,
  Weapon,
} from "./models";
import {
  simulatePersonalCombat,
  type PersonalCombatResult,
} from "./personal-combat-simulation";
import { compilePersonalScenarioEvents } from "./personal-scenario-events";
import { initialRuntimeStates } from "./runtime-initial-states";
import {
  emptyCombatState,
  type CombatEvent,
  type CombatState,
} from "./state-engine";
import { buildTheoreticalRotationTimeline } from "./theoretical-rotation";
import {
  scenarioRotationTarget,
  resourceCapForSequence,
} from "./rotation-contract";
import type { PersonalRotationScenario } from "@/data/personal-rotation-presets";

export interface TheoreticalPersonalRotationRequest {
  scenario: PersonalRotationScenario;
  resonator: Resonator;
  build: UserBuild;
  stats: FinalStats;
  target: DamageTarget & { id?: string; tuneEnemyClass?: "1C" | "3C" | "4C" };
  weapon?: Weapon;
  sonata?: Sonata;
  mainEcho?: MainEcho;
  actions: readonly CombatAction[];
  baseStatBasis?: RuntimeBaseStatBasis;
  resonanceMode?: string;
}

export interface TheoreticalPersonalRotationResult {
  scenario: PersonalRotationScenario;
  simulation: PersonalCombatResult;
  timeline: ReturnType<typeof buildTheoreticalRotationTimeline>;
}

function initialStateForScenario(
  scenario: PersonalRotationScenario,
  resonator: Resonator,
  stats: FinalStats,
  targetId: string,
  sequence: UserBuild["sequence"],
): CombatState {
  const resources = Object.fromEntries(
    (resonator.combat?.resources ?? []).map((resource) => {
      const cap = resourceCapForSequence(resource, sequence);
      const current = scenario.initialResources?.[resource.id] ?? 0;
      if (!Number.isFinite(current) || current < 0 || current > cap) {
        throw new Error(
          `Rotation scenario ${scenario.id} has invalid initial ${resource.id}: ${current}/${cap} at S${sequence}.`,
        );
      }
      return [resource.id, { current, max: cap }];
    }),
  );
  return emptyCombatState(
    {
      [resonator.id]: {
        hp: stats.hp,
        maxHp: stats.hp,
        onField: true,
        form: resonator.combat?.defaultForm,
        namedStates: initialRuntimeStates(sequence),
        resources,
      },
    },
    [targetId],
  );
}

function scenarioActions(
  scenario: PersonalRotationScenario,
  actions: readonly CombatAction[],
): readonly (ActionDefinitionV02 | CombatAction)[] {
  if (!scenario.assumeLegacyRequirementsSatisfied) return actions;
  return actions.map((action) => ({
    // The catalogue keeps the verified legacy costs/gains. A theoretical scenario
    // owns their unstaged ordering, so they must not become a false PARTIAL flag.
    action: { ...action, costs: undefined, gains: undefined },
    requirements: [],
    assumeLegacyResourceStagesSatisfied: true,
  }));
}

const addAmounts = (a: DamageAmounts, b: DamageAmounts): DamageAmounts => ({
  nonCrit: a.nonCrit + b.nonCrit,
  crit: a.crit + b.crit,
  expected: a.expected + b.expected,
});

function withFixedScenarioDamage(
  simulation: PersonalCombatResult,
  events: readonly CombatEvent[],
  resonatorId: string,
): PersonalCombatResult {
  const fixed = events.flatMap((event) => {
    const amount = Number(event.payload?.fixedDamageAmount);
    return Number.isFinite(amount) && amount >= 0 ? [{ event, amount }] : [];
  });
  if (!fixed.length) return simulation;
  let fixedTotal = 0;
  const perAction = { ...simulation.perAction };
  for (const entry of fixed) {
    fixedTotal += entry.amount;
    const actionId = entry.event.actionId ?? "scenario-fixed-damage";
    const amounts = {
      nonCrit: entry.amount,
      crit: entry.amount,
      expected: entry.amount,
    };
    perAction[actionId] = addAmounts(
      perAction[actionId] ?? { nonCrit: 0, crit: 0, expected: 0 },
      amounts,
    );
  }
  const fixedAmounts = {
    nonCrit: fixedTotal,
    crit: fixedTotal,
    expected: fixedTotal,
  };
  const personalDamage = addAmounts(simulation.personalDamage, fixedAmounts);
  const duration = simulation.rotationDurationSeconds;
  const personalDps =
    duration > 0
      ? {
          nonCrit: personalDamage.nonCrit / duration,
          crit: personalDamage.crit / duration,
          expected: personalDamage.expected / duration,
        }
      : simulation.personalDps;
  return {
    ...simulation,
    personalDamage,
    personalDps,
    breakdown: {
      ...simulation.breakdown,
      direct: addAmounts(simulation.breakdown.direct, fixedAmounts),
    },
    perAction,
    perSource: {
      ...simulation.perSource,
      [resonatorId]: addAmounts(
        simulation.perSource[resonatorId] ?? {
          nonCrit: 0,
          crit: 0,
          expected: 0,
        },
        fixedAmounts,
      ),
    },
    coverage: {
      ...simulation.coverage,
      relevantSupported: simulation.coverage.relevantSupported + fixed.length,
      directDamageActions:
        simulation.coverage.directDamageActions + fixed.length,
    },
  };
}

function withScenarioContextSemantics(
  simulation: PersonalCombatResult,
): PersonalCombatResult {
  const pendingTeamContext = simulation.diagnostics.filter(
    (diagnostic) => diagnostic.code === "team-context-required",
  );
  if (!pendingTeamContext.length) return simulation;

  const diagnostics = simulation.diagnostics.map((diagnostic) =>
    diagnostic.code === "team-context-required"
      ? {
          ...diagnostic,
          relevance: "not-emitted-due-to-missing-context" as const,
        }
      : diagnostic,
  );
  const unsupportedMechanics = diagnostics.filter(
    (diagnostic) =>
      diagnostic.relevance === "relevant-unsupported" ||
      diagnostic.relevance === "not-emitted-due-to-missing-context",
  );

  return {
    ...simulation,
    diagnostics,
    unsupportedMechanics,
    coverage: {
      ...simulation.coverage,
      modeledUnused: Math.max(
        0,
        simulation.coverage.modeledUnused - pendingTeamContext.length,
      ),
      notEmittedDueToMissingContext:
        simulation.coverage.notEmittedDueToMissingContext +
        pendingTeamContext.length,
    },
    partial: true,
  };
}

export function runTheoreticalPersonalRotation(
  request: TheoreticalPersonalRotationRequest,
): TheoreticalPersonalRotationResult {
  if (request.scenario.resonatorId !== request.resonator.id) {
    throw new Error(
      `Rotation scenario ${request.scenario.id} belongs to ${request.scenario.resonatorId}, not ${request.resonator.id}.`,
    );
  }
  const targetId = request.target.id ?? "training-target";
  const actions = [
    ...new Map(
      [
        ...request.actions,
        ...(request.scenario.extraActions ?? []),
        ...(request.mainEcho?.followUps ?? []),
        ...(request.weapon?.followUps ?? []),
      ].map((a) => [a.id, a]),
    ).values(),
  ];
  const timeline = buildTheoreticalRotationTimeline(
    request.scenario.rotation,
    actions,
    scenarioRotationTarget(
      request.scenario,
      request.resonator,
      request.build.sequence,
    ),
  );
  const externalEvents = compilePersonalScenarioEvents({
    effectIds: request.resonator.combat?.effects.map((e) => e.structuredEffect?.id ?? e.id),
    scenario: request.scenario,
    timeline,
    sequence: request.build.sequence,
    actorId: request.resonator.id,
    targetId,
  });
  const build = { ...request.build, finalStats: request.stats };
  const rawSimulation = simulatePersonalCombat({
    endAtTimeline: true,
    resonator: request.resonator,
    build,
    timeline,
    target: { ...request.target, id: targetId },
    resonanceMode: request.scenario.resonanceMode ?? request.resonanceMode,
    baseStatBasis: request.baseStatBasis,
    actions: scenarioActions(request.scenario, actions),
    loadout: {
      weapon: materializeWeaponForRank(
        request.weapon,
        request.build.weapon.rank,
      ),
      sonata: request.sonata,
      mainEcho: request.mainEcho,
      extraEffects: request.scenario.extraEffects,
    },
    initialState: initialStateForScenario(
      request.scenario,
      request.resonator,
      request.stats,
      targetId,
      request.build.sequence,
    ),
    externalEvents,
  });
  const simulation = withScenarioContextSemantics(
    withFixedScenarioDamage(
      rawSimulation,
      externalEvents,
      request.resonator.id,
    ),
  );
  return {
    scenario: request.scenario,
    simulation,
    timeline,
  };
}
