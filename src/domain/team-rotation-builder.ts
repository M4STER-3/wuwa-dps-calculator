import { withEnergyMeters, bindEnergyActions } from "./energy-model";
import { weaponForWearer } from "@/data/equipment/weapons";
import { echoForWearer } from "@/data/equipment/echoes";
import { equippedEchoId } from "./equipped-echo";
import { equipmentBasis } from "@/data/lab-projection";
import { resourceCapForSequence } from "./rotation-contract";
import type {
  CombatAction,
  MainEcho,
  Resonator,
  Sequence,
  Sonata,
  UserBuild,
  Weapon,
} from "./models";
import type { TeamActorInput, TeamRotationStep } from "./team-engine";
import {
  selectPersonalRotationScenario,
  type RotationOptions,
} from "./personal-rotation-selection";
import { resolvePersonalSonataLoadout } from "./personal-sonata-loadout";
import { resolveActionTalentLevel } from "./talent-engine";

export const TEAM_ROTATION_STORAGE_VERSION = 1;
export const SEQUENTIAL_TEAM_POLICY = "no-quickswap" as const;

/** Recompute legal Echo changes from the selected sheet. Backups cannot
 * inject calculated stats or a second version of a character into the Box. */
export interface RechargeTrial {
  target: number;
  allowReplacement: boolean;
  updatedAt: string;
}

export interface TeamRotationDraft {
  mode?: "automatic" | "manual";
  clock?: "combat" | "animation";
  strict?: boolean;
  trackEnergy?: boolean;
  prepareHandoffs?: boolean;
  overlapOutros?: boolean;
  finishChains?: boolean;
  erByActorId?: Readonly<Record<string, number>>;
  trialByBuildId?: Readonly<Record<string, RechargeTrial>>;
  waitForCooldowns?: boolean;
  observedEnergyByActorId?: Readonly<Record<string, number>>;
  sequencesByActorId?: Readonly<Record<string, Sequence>>;
  scenariosByActorId?: Readonly<Record<string, string>>;
  version: 1;
  selectedBuildIds: readonly string[];
  actorIds: readonly string[];
  startingActorId: string;
  steps: readonly TeamRotationStep[];
  initialResourcesByActorId?: Readonly<
    Record<string, Readonly<Record<string, number>>>
  >;
}

export interface RotationActionOption {
  id: string;
  name: string;
  timing: "verified" | "missing";
  talentStatus: "exact" | "missing-exact-talent-data";
}

/**
 * A local block deliberately cannot contain a switch. The only switches in a
 * sequential Team cycle are the boundaries inserted by
 * `buildSequentialTeamCycle`, which makes the current no-quickswap policy
 * structural rather than a UI convention.
 */
export type SequentialTeamLocalStep =
  | {
      kind: "action";
      actionId: string;
      targetId?: string;
      durationOverrideSeconds?: number;
      hitOffsets?: readonly number[];
      hitOrder?: readonly number[];
      followUpOffsets?: Readonly<Record<string, number>>;
      repeat?: number;
    }
  | { kind: "wait"; seconds: number };

export interface SequentialTeamActorRotation {
  actorId: string;
  steps: readonly SequentialTeamLocalStep[];
}

export interface SequentialTeamCycleBuild {
  policy: typeof SEQUENTIAL_TEAM_POLICY;
  startingActorId?: string;
  actorOrder: readonly string[];
  steps: readonly TeamRotationStep[];
  diagnostics: readonly string[];
}

export function actorIdForBuild(buildId: string): string {
  return `team-build-${buildId}`;
}

export function deriveRotationActionOptions(
  resonator: Resonator,
  build: UserBuild,
): readonly RotationActionOption[] {
  return (resonator.combat?.actions ?? [])
    .filter((action) => action.talent !== "introSkill")
    .map((action) => {
      const level =
        build.skillLevels[action.talent as keyof UserBuild["skillLevels"]];
      return {
        id: action.id,
        name: action.name,
        timing:
          action.castDurationSeconds.value === null ? "missing" : "verified",
        talentStatus:
          resolveActionTalentLevel(action, level).status === "supported"
            ? "exact"
            : "missing-exact-talent-data",
      };
    });
}

/**
 * Compile one full on-field block per selected slot:
 * P1 rotation -> P2 rotation -> P3 rotation -> back to P1.
 *
 * Actor ids, not resonator ids or slot-specific character branches, own the
 * ordering. Reordering the input rotations is therefore sufficient to support
 * the same character build in any Team position.
 */
export function buildSequentialTeamCycle(
  rotations: readonly SequentialTeamActorRotation[],
  options: { closeCycle?: boolean } = {},
): SequentialTeamCycleBuild {
  const diagnostics: string[] = [];
  const actorOrder = rotations.map((rotation) => rotation.actorId);
  const startingActorId = actorOrder[0];
  const closeCycle = options.closeCycle ?? true;

  if (rotations.length < 1 || rotations.length > 3) {
    diagnostics.push(`invalid-team-size:${rotations.length}`);
  }

  const seen = new Set<string>();
  for (const rotation of rotations) {
    if (!rotation.actorId) diagnostics.push("missing-actor-id");
    if (seen.has(rotation.actorId)) {
      diagnostics.push(`duplicate-actor-id:${rotation.actorId}`);
    }
    seen.add(rotation.actorId);
    if (!rotation.steps.length) {
      diagnostics.push(`empty-rotation:${rotation.actorId}`);
    }

    for (const step of rotation.steps) {
      if (step.kind === "wait") {
        if (!Number.isFinite(step.seconds) || step.seconds < 0) {
          diagnostics.push(`invalid-wait:${rotation.actorId}`);
        }
        continue;
      }
      if (!step.actionId)
        diagnostics.push(`missing-action-id:${rotation.actorId}`);
      if (
        step.durationOverrideSeconds !== undefined &&
        (!Number.isFinite(step.durationOverrideSeconds) ||
          step.durationOverrideSeconds < 0)
      ) {
        diagnostics.push(
          `invalid-action-duration:${rotation.actorId}:${step.actionId}`,
        );
      }
      if (
        step.repeat !== undefined &&
        (!Number.isInteger(step.repeat) || step.repeat < 1 || step.repeat > 30)
      ) {
        diagnostics.push(`invalid-repeat:${rotation.actorId}:${step.actionId}`);
      }
    }
  }

  if (diagnostics.length) {
    return {
      policy: SEQUENTIAL_TEAM_POLICY,
      startingActorId,
      actorOrder,
      steps: [],
      diagnostics,
    };
  }

  const steps: TeamRotationStep[] = [];
  for (const [rotationIndex, rotation] of rotations.entries()) {
    for (const step of rotation.steps) {
      if (step.kind === "wait") {
        steps.push({ kind: "wait", seconds: step.seconds });
        continue;
      }
      const repeat = step.repeat ?? 1;
      for (let count = 0; count < repeat; count += 1) {
        steps.push({
          kind: "action",
          actorId: rotation.actorId,
          actionId: step.actionId,
          ...(step.hitOffsets ? { hitOffsets: step.hitOffsets } : {}),
          ...(step.hitOrder ? { hitOrder: step.hitOrder } : {}),
          ...(step.followUpOffsets
            ? { followUpOffsets: step.followUpOffsets }
            : {}),
          ...(step.targetId ? { targetId: step.targetId } : {}),
          ...(step.durationOverrideSeconds !== undefined
            ? { durationOverrideSeconds: step.durationOverrideSeconds }
            : {}),
        });
      }
    }

    const nextActorId =
      rotationIndex < rotations.length - 1
        ? rotations[rotationIndex + 1]?.actorId
        : closeCycle && rotations.length > 1
          ? startingActorId
          : undefined;
    if (nextActorId) steps.push({ kind: "switch", toActorId: nextActorId });
  }

  return {
    policy: SEQUENTIAL_TEAM_POLICY,
    startingActorId,
    actorOrder,
    steps,
    diagnostics,
  };
}

export function walkRotationActiveActors(
  startingActorId: string,
  steps: readonly TeamRotationStep[],
): readonly string[] {
  let active = startingActorId;
  return steps.map((step) => {
    const expected = active;
    if (step.kind === "switch") active = step.toActorId;
    return expected;
  });
}

function personalScenarioRuntimeActions(
  baseActions: readonly CombatAction[],
  extraActions: readonly CombatAction[],
  assumeLegacyRequirementsSatisfied: boolean,
): readonly CombatAction[] {
  if (!assumeLegacyRequirementsSatisfied) return extraActions;
  return [...baseActions, ...extraActions].map((action) => ({
    ...action,
    requiredForm: undefined,
    requiredState: undefined,
    costs: undefined,
    gains: undefined,
  }));
}

export function buildTeamActorInputs(
  builds: readonly UserBuild[],
  catalog: {
    resonators: readonly Resonator[];
    weapons: readonly Weapon[];
    sonatas: readonly Sonata[];
    mainEchoes: readonly MainEcho[];
  },
  initialResourcesByActorId: Readonly<
    Record<string, Readonly<Record<string, number>>>
  > = {},
  actorIdsByBuildId: Readonly<Record<string, string>> = {},
  resonanceModesByBuildId: Readonly<Record<string, string>> = {},
  optionsByBuildId: Readonly<Record<string, RotationOptions>> = {},
  enforceRequirements = false,
  trackEnergy = false,
): { actors: TeamActorInput[]; diagnostics: string[] } {
  const diagnostics: string[] = [];
  const actors: TeamActorInput[] = [];

  for (const build of builds) {
    const template = catalog.resonators.find(
      (item) => item.id === build.resonatorId,
    );
    const resonator =
      trackEnergy && template ? withEnergyMeters(template) : template;
    if (!resonator) {
      diagnostics.push(`stale-resonator:${build.resonatorId}`);
      continue;
    }

    const weapon = weaponForWearer(
      catalog.weapons.find((item) => item.id === build.weapon.weaponId),
      resonator,
      build.weapon.rank,
    );
    const hasEchoDerivedSonatas = Boolean(build.echoLoadout?.echoes.length);
    const sonata =
      !hasEchoDerivedSonatas && build.sonataId
        ? catalog.sonatas.find((item) => item.id === build.sonataId)
        : undefined;
    const mainEcho = echoForWearer(
      catalog.mainEchoes.find((item) => item.id === equippedEchoId(build)),
      resonator.id,
    );
    const modes = resonator.combat?.modes ?? [];
    const requestedMode = resonanceModesByBuildId[build.id];
    const explicitMode =
      requestedMode && modes.includes(requestedMode)
        ? requestedMode
        : undefined;
    const rotationOptions = optionsByBuildId[build.id];
    const scenario = selectPersonalRotationScenario(
      resonator.id,
      explicitMode,
      rotationOptions,
      build.sequence,
      [
        ...(resonator.combat?.actions ?? []),
        ...(mainEcho?.action ? [mainEcho.action] : []),
      ],
    );
    const resonanceMode = scenario?.resonanceMode ?? explicitMode ?? modes[0];

    if (!weapon) diagnostics.push(`stale-weapon:${build.weapon.weaponId}`);
    if (!hasEchoDerivedSonatas && build.sonataId && !sonata) {
      diagnostics.push(`stale-sonata:${build.sonataId}`);
    }
    if (!hasEchoDerivedSonatas && equippedEchoId(build) && !mainEcho) {
      diagnostics.push(`stale-echo:${equippedEchoId(build)}`);
    }

    const resolvedSonatas = hasEchoDerivedSonatas
      ? resolvePersonalSonataLoadout(build, catalog.sonatas)
      : undefined;
    for (const item of resolvedSonatas?.diagnostics ?? []) {
      diagnostics.push(`${item.code}:${item.message}`);
    }

    const actorId = actorIdsByBuildId[build.id] ?? actorIdForBuild(build.id);
    const explicitInitialResources = initialResourcesByActorId[actorId];
    const initialResources = Object.fromEntries(
      (resonator.combat?.resources ?? []).map((resource) => [
        resource.id,
        Math.min(
          resourceCapForSequence(resource, build.sequence),
          Math.max(
            0,
            explicitInitialResources?.[resource.id] ??
              scenario?.initialResources?.[resource.id] ??
              (trackEnergy && resource.semantic === "resonance-energy"
                ? resource.cap
                : 0),
          ),
        ),
      ]),
    );

    const basis = equipmentBasis(build, resonator, weapon);
    const baseStatBasis = basis
      ? {
          ...basis,
          provenance: `${resonator.id}@${build.characterLevel}+${weapon?.id}@${build.weapon.level}`,
        }
      : undefined;
    const scenarioBaseActions = [
      ...(resonator.combat?.actions ?? []),
      ...(mainEcho?.action ? [mainEcho.action] : []),
    ];
    const baseRuntime = personalScenarioRuntimeActions(
      scenarioBaseActions,
      scenario?.extraActions ?? [],
      !enforceRequirements &&
        Boolean(scenario?.assumeLegacyRequirementsSatisfied),
    );
    const scenarioActions = trackEnergy
      ? bindEnergyActions(resonator, baseRuntime)
      : baseRuntime;
    const scenarioEffects = [
      ...(resolvedSonatas?.effects ?? []),
      ...(scenario?.extraEffects ?? []),
    ];
    const uniqueEffects = [
      ...new Map(scenarioEffects.map((effect) => [effect.id, effect])).values(),
    ];

    actors.push({
      actorId,
      resonator,
      build,
      weapon,
      sonata,
      mainEcho,
      initialResources,
      ...(rotationOptions ? { rotationOptions } : {}),
      ...(resonanceMode ? { resonanceMode } : {}),
      ...(scenarioActions.length ? { actions: scenarioActions } : {}),
      ...(uniqueEffects.length ? { effects: uniqueEffects } : {}),
      ...(baseStatBasis ? { baseStatBasis } : {}),
    });
  }

  return { actors, diagnostics };
}

export function parseTeamRotationDraft(
  value: string | null,
): TeamRotationDraft | undefined {
  if (!value || value.length > 350000) return;
  try {
    const parsed = JSON.parse(value) as Partial<TeamRotationDraft>;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.selectedBuildIds) ||
      !Array.isArray(parsed.actorIds) ||
      typeof parsed.startingActorId !== "string" ||
      !Array.isArray(parsed.steps)
    ) {
      return;
    }
    const id = (v: unknown) =>
      typeof v === "string" &&
      v.length > 0 &&
      v.length <= 250 &&
      v !== "prototype" &&
      !Object.hasOwn(Object.prototype, v);
    const duration = (v: unknown): v is number =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 600;
    if (
      parsed.selectedBuildIds.length > 3 ||
      parsed.selectedBuildIds.length !== parsed.actorIds.length ||
      !parsed.selectedBuildIds.every(id) ||
      !parsed.actorIds.every(id) ||
      new Set(parsed.actorIds).size !== parsed.actorIds.length ||
      parsed.steps.length > 300 ||
      (parsed.mode !== undefined &&
        !["automatic", "manual"].includes(parsed.mode)) ||
      (parsed.clock !== undefined &&
        parsed.clock !== "combat" &&
        parsed.clock !== "animation") ||
      (parsed.trackEnergy !== undefined &&
        typeof parsed.trackEnergy !== "boolean") ||
      (parsed.finishChains !== undefined &&
        typeof parsed.finishChains !== "boolean") ||
      (parsed.prepareHandoffs !== undefined &&
        typeof parsed.prepareHandoffs !== "boolean") ||
      (parsed.overlapOutros !== undefined &&
        typeof parsed.overlapOutros !== "boolean") ||
      (parsed.strict !== undefined && typeof parsed.strict !== "boolean") ||
      (parsed.waitForCooldowns !== undefined &&
        typeof parsed.waitForCooldowns !== "boolean")
    )
      return;
    if (
      !parsed.steps.every(
        (step) =>
          step &&
          (step.kind === "wait"
            ? duration(step.seconds)
            : step.kind === "switch"
              ? id(step.toActorId)
              : step.kind === "action" &&
                id(step.actionId) &&
                id(step.actorId) &&
                (!step.targetId || id(step.targetId)) &&
                (step.durationOverrideSeconds === undefined ||
                  duration(step.durationOverrideSeconds)) &&
                (step.hitOffsets === undefined ||
                  (Array.isArray(step.hitOffsets) &&
                    step.hitOffsets.length <= 200 &&
                    step.hitOffsets.every(
                      (v: number, i: number, a: number[]) =>
                        duration(v) &&
                        v <= (step.durationOverrideSeconds ?? 600) &&
                        (!i || v >= a[i - 1]!),
                    )))),
      )
    )
      return;
    if (parsed.scenariosByActorId !== undefined) {
      const picks = parsed.scenariosByActorId;
      if (
        !picks ||
        typeof picks !== "object" ||
        Array.isArray(picks) ||
        Object.keys(picks).length > 3 ||
        !Object.entries(picks).every(
          ([key, v]) => parsed.actorIds!.includes(key) && id(v),
        )
      )
        return;
    }
    let trialByBuildId: Record<string, RechargeTrial> | undefined;
    if (parsed.trialByBuildId !== undefined) {
      const trials = parsed.trialByBuildId;
      if (
        !trials ||
        typeof trials !== "object" ||
        Array.isArray(trials) ||
        Object.keys(trials).length > 3
      )
        return;
      const entries: [string, RechargeTrial][] = [];
      for (const [buildId, trial] of Object.entries(trials)) {
        if (
          !parsed.selectedBuildIds.includes(buildId) ||
          !trial ||
          typeof trial !== "object" ||
          Array.isArray(trial) ||
          !Number.isFinite(trial.target) ||
          trial.target < 0 ||
          trial.target > 1000 ||
          typeof trial.allowReplacement !== "boolean" ||
          typeof trial.updatedAt !== "string" ||
          trial.updatedAt.length > 100 ||
          !Number.isFinite(Date.parse(trial.updatedAt))
        )
          return;
        const { target, allowReplacement, updatedAt } = trial;
        entries.push([buildId, { target, allowReplacement, updatedAt }]);
      }
      if (entries.length) trialByBuildId = Object.fromEntries(entries);
    }
    if (parsed.sequencesByActorId !== undefined) {
      const values = parsed.sequencesByActorId;
      if (
        !values ||
        typeof values !== "object" ||
        Array.isArray(values) ||
        Object.keys(values).length > 3 ||
        !Object.entries(values).every(
          ([key, n]) =>
            parsed.actorIds!.includes(key) &&
            Number.isInteger(n) &&
            n >= 0 &&
            n <= 6,
        )
      )
        return;
    }
    for (const values of [parsed.observedEnergyByActorId, parsed.erByActorId]) {
      if (values === undefined) continue;
      if (
        !values ||
        typeof values !== "object" ||
        Array.isArray(values) ||
        Object.keys(values).length > 3 ||
        !Object.entries(values).every(
          ([key, n]) =>
            parsed.actorIds!.includes(key) &&
            Number.isFinite(n) &&
            n >= 0 &&
            n <= 1000,
        )
      )
        return;
    }
    if (parsed.initialResourcesByActorId !== undefined) {
      const groups = parsed.initialResourcesByActorId;
      if (
        !groups ||
        typeof groups !== "object" ||
        Array.isArray(groups) ||
        !Object.entries(groups).every(
          ([key, g]) =>
            id(key) &&
            g &&
            typeof g === "object" &&
            !Array.isArray(g) &&
            Object.entries(g).every(
              ([name, n]) => id(name) && Number.isFinite(n) && n >= 0,
            ),
        )
      )
        return;
    }
    if (parsed.startingActorId !== "" && !id(parsed.startingActorId)) return;
    const {
      version,
      mode,
      strict,
      waitForCooldowns,
      selectedBuildIds,
      actorIds,
      startingActorId,
      observedEnergyByActorId,
      erByActorId,
      scenariosByActorId,
      sequencesByActorId,
      initialResourcesByActorId,
    } = parsed;
    return {
      version,
      selectedBuildIds,
      actorIds,
      startingActorId,
      ...(mode === undefined ? {} : { mode }),
      ...(parsed.trackEnergy === undefined
        ? {}
        : { trackEnergy: parsed.trackEnergy }),
      ...(parsed.finishChains === undefined
        ? {}
        : { finishChains: parsed.finishChains }),
      ...(parsed.prepareHandoffs === undefined
        ? {}
        : { prepareHandoffs: parsed.prepareHandoffs }),
      ...(parsed.overlapOutros === undefined
        ? {}
        : { overlapOutros: parsed.overlapOutros }),
      ...(parsed.clock ? { clock: parsed.clock } : {}),
      ...(strict === undefined ? {} : { strict }),
      ...(waitForCooldowns === undefined ? {} : { waitForCooldowns }),
      ...(erByActorId ? { erByActorId } : {}),
      ...(trialByBuildId ? { trialByBuildId } : {}),
      ...(observedEnergyByActorId ? { observedEnergyByActorId } : {}),
      ...(scenariosByActorId ? { scenariosByActorId } : {}),
      ...(sequencesByActorId ? { sequencesByActorId } : {}),
      ...(initialResourcesByActorId ? { initialResourcesByActorId } : {}),
      steps: parsed.steps.map((step) => {
        if (step.kind === "switch")
          return { kind: step.kind, toActorId: step.toActorId };
        if (step.kind === "wait")
          return { kind: step.kind, seconds: step.seconds };
        return {
          kind: step.kind,
          actorId: step.actorId,
          actionId: step.actionId,
          ...(step.targetId ? { targetId: step.targetId } : {}),
          ...(step.durationOverrideSeconds === undefined
            ? {}
            : { durationOverrideSeconds: step.durationOverrideSeconds }),
          ...(step.hitOffsets ? { hitOffsets: step.hitOffsets } : {}),
        };
      }),
    };
  } catch {
    return;
  }
}
