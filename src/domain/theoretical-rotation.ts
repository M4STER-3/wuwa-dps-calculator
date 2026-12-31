import { applyCommunityTiming, type ActionClock } from "./community-timing";
import type { CombatAction } from "./models";
import {
  buildTemporalTimeline,
  type TemporalDiagnostic,
  type TemporalActionStep,
  temporalProfilesV01,
  type TemporalProfileId,
  type TemporalRotationDefinition,
  type TemporalTimeline,
} from "./temporal-engine";

export interface TheoreticalRotationStep {
  /** Omit for a non-damaging transition such as jump/outro/swap preparation. */
  actionId?: string;
  /** Required for a non-action step; optional display override otherwise. */
  label?: string;
  /** Optional profile override for non-standard transforms/cancels. */
  profileId?: TemporalProfileId;
  /** Repeat the same action/transition without duplicating data rows. */
  repeat?: number;
  notes?: readonly string[];
}

export interface StepMeasurement {
  durationSeconds: number;
  /** Explicit opt-in for projectiles and summons that land after recovery. */
  allowDelayed?: boolean;
  /** Relative to action start, in chronological order. */
  offsets?: readonly number[];
}

export function validMeasurement(
  m: StepMeasurement | undefined,
  hits?: number,
): m is StepMeasurement {
  return Boolean(
    m &&
    Number.isFinite(m.durationSeconds) &&
    m.durationSeconds >= 0.001 &&
    m.durationSeconds <= 120 &&
    (m.offsets === undefined ||
      (Array.isArray(m.offsets) &&
        m.offsets.length <= 200 &&
        (hits === undefined || m.offsets.length === hits) &&
        m.offsets.every(
          (t, i, offsets) =>
            Number.isFinite(t) &&
            t >= 0 &&
            t <= (m.allowDelayed===true?120:m.durationSeconds) &&
            (i === 0 || t >= offsets[i - 1]!),
        ))),
  );
}

export interface TheoreticalRotationPreset {
  clock?: ActionClock;
  measurements?: Readonly<Record<string, StepMeasurement>>;
  id: string;
  name: string;
  steps: readonly TheoreticalRotationStep[];
}

const hitCount = (action: CombatAction): number =>
  action.multipliers.reduce((total, group) => total + group.hits, 0);

/**
 * Shared timing policy for every Resonator.
 * These are deliberately theoretical timings: no character-specific frame data
 * and no special-case ids. An explicit external duration may calibrate only the
 * estimated windows through the generic Temporal Engine.
 */
export function inferTheoreticalProfile(
  action: CombatAction,
): TemporalProfileId {
  const hits = hitCount(action);
  if (action.talent === "introSkill") return "intro";
  if (action.talent === "outroSkill") return "outro";
  if (action.talent === "echoSkill") return "echo-skill";
  if (action.damageType === "heavyAttack") return "heavy";
  if (action.talent === "resonanceLiberation") {
    return hits <= 1 ? "liberation-short" : "liberation-long";
  }
  if (action.talent === "resonanceSkill") {
    return hits <= 3 ? "skill-short" : "skill-medium";
  }
  if (action.talent === "basicAttack") {
    if (hits <= 1) return "basic-short";
    if (hits <= 3) return "basic-medium";
    return "basic-long";
  }
  if (action.talent === "forteCircuit") {
    if (action.damageType === "resonanceLiberation") return "liberation-long";
    if (action.damageType === "basicAttack")
      return hits <= 3 ? "basic-medium" : "basic-long";
    return "skill-medium";
  }
  return hits === 0 ? "form-switch-short" : "skill-medium";
}

/**
 * Uniformly distributes theoretical hit events inside the shared action window.
 * This exists so hit-triggered passives/set bonuses are simulated consistently
 * for every character without pretending we know exact animation frames.
 * A zero-MV action returns an empty hit list: it is a real timeline action but
 * does not claim a missing damage-hit timestamp.
 */
export function theoreticalHitTimings(
  action: CombatAction,
  profileId: TemporalProfileId,
): readonly number[] | null {
  const hits = hitCount(action);
  if (hits <= 0) return [];
  const duration = temporalProfilesV01[profileId].durationSeconds;
  return Array.from(
    { length: hits },
    (_, index) => (duration * (index + 1)) / (hits + 1),
  );
}

export function buildTheoreticalRotationTimeline(
  preset: TheoreticalRotationPreset,
  actions: readonly CombatAction[],
  targetDuration?: TemporalRotationDefinition["targetDuration"],
): TemporalTimeline {
  const actionsById = new Map(actions.map((action) => [action.id, action]));
  const warnings: TemporalDiagnostic[] = [];
  const steps = preset.steps.flatMap((step, stepIndex) => {
    const action = step.actionId ? actionsById.get(step.actionId) : undefined;
    if (step.actionId && !action) {
      throw new Error(
        `Theoretical rotation ${preset.id} references unknown action ${step.actionId}.`,
      );
    }
    if (!action && !step.label) {
      throw new Error(
        `Theoretical rotation ${preset.id} step ${stepIndex} needs an actionId or label.`,
      );
    }
    const repeat = step.repeat ?? 1;
    if (!Number.isInteger(repeat) || repeat <= 0) {
      throw new Error(
        `Theoretical rotation ${preset.id} has invalid repeat at step ${stepIndex}.`,
      );
    }
    const profileId =
      step.profileId ??
      (action ? inferTheoreticalProfile(action) : "very-short");
    if (!Object.prototype.hasOwnProperty.call(temporalProfilesV01, profileId)) {
      throw new Error(
        `Theoretical rotation ${preset.id} step ${stepIndex} references unsupported temporal profile ${String(profileId)}.`,
      );
    }
    return Array.from(
      { length: repeat },
      (_, repeatIndex): TemporalActionStep => {
        const id = `${preset.id}:${stepIndex}:${repeatIndex}:${action?.id ?? "transition"}`;
        const m = preset.measurements?.[id];
        const hits = action ? hitCount(action) : 0;
        const measured = validMeasurement(m, hits) ? m : undefined;
        if (m && !measured)
          warnings.push({
            code: "invalid-measurement",
            severity: "warning",
            message:
              "Relevé ignoré pour " +
              (step.label ?? action?.name ?? id) +
              ". Vérifie les impacts et la durée.",
          });
        const verified = action?.castDurationSeconds;
        const exact =
          verified?.value &&
          verified.value > 0 &&
          ["verified-game-data", "multi-source-verified"].includes(
            verified.confidence,
          )
            ? verified.value
            : undefined;
        const seconds = measured?.durationSeconds ?? exact;
        const rawOffsets = action?.hitTimingsSeconds.value;
        const offsets =
          measured?.offsets ??
          (!measured &&
          exact &&
          rawOffsets &&
          validMeasurement(
            { durationSeconds: exact, offsets: rawOffsets },
            hits,
          )
            ? rawOffsets
            : undefined);
        return {
          id,
          label: step.label ?? action!.name,
          ...(action ? { actionId: action.id } : {}),
          rotationStepIndex: stepIndex,
          duration: seconds
            ? {
                confidence: "measured",
                durationSeconds: seconds,
                source: measured
                  ? "Relevé personnel"
                  : (verified?.sourceNote ?? "Données vérifiées"),
              }
            : {
                confidence: "estimated-default",
                profileId,
                sourceNote: "Durée théorique par famille d’action.",
              },
          recoverySeconds: null,
          cancelTimingSeconds: null,
          ...(offsets?.length ? { hitsMeasured: true } : {}),
          hitTimingsSeconds:
            offsets ??
            (!action
              ? null
              : seconds
                ? Array.from(
                    { length: hits },
                    (_, index) => (seconds * (index + 1)) / (hits + 1),
                  )
                : theoreticalHitTimings(action, profileId)),
          notes: step.notes ?? [],
        };
      },
    );
  });
  const fixed = steps.filter((s) => s.duration.confidence === "measured");
  const totalFixed = fixed.reduce(
    (t, s) =>
      t +
      (s.duration.confidence === "measured" ? s.duration.durationSeconds : 0),
    0,
  );
  if (preset.clock) targetDuration = undefined;
  let desired = targetDuration;
  if (
    fixed.length &&
    targetDuration &&
    (fixed.length === steps.length || targetDuration.seconds <= totalFixed)
  ) {
    desired = undefined;
    if (
      fixed.length < steps.length ||
      Math.abs(targetDuration.seconds - totalFixed) > 1e-6
    )
      warnings.push({
        code: "measurement-override",
        severity: "warning",
        message:
          "Durée cible incompatible avec les relevés. Les durées individuelles ont priorité.",
      });
  }
  const timeline = buildTemporalTimeline({
    id: preset.id,
    name: preset.name,
    policy: "no-quickswap",
    steps,
    targetDuration: desired,
  });
  const result: TemporalTimeline = {
    ...timeline,
    diagnostics: [...timeline.diagnostics, ...warnings],
    entries: timeline.entries.map((entry) =>
      entry.confidence !== "estimated-calibrated"
        ? entry
        : {
            ...entry,
            hitTimingsSeconds:
              entry.hitTimingsSeconds?.map(
                (t) => t * (timeline.calibrationFactor ?? 1),
              ) ?? null,
          },
    ),
  };
  return preset.clock ? applyCommunityTiming(result, preset.clock) : result;
}
