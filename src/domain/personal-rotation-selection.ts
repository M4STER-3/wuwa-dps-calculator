import { experimentalScenarios } from "@/data/experimental-kits";
import { registryPersonalRotationScenarios } from "@/data/personal-dps-roster-registry";
import { preciseDpsFutureScenarios } from "@/data/precise-dps-future";
import {
  personalRotationScenarios,
  type PersonalRotationScenario,
} from "@/data/personal-rotation-presets";
import {
  rotationReference,
  scenarioEligibility,
} from "@/data/rotation-references";
import type { StepMeasurement } from "./theoretical-rotation";
import type { CombatAction } from "./models";

export interface RotationOptions {
  scenarioId?: string;
  calibration?: "reference" | "custom" | "profiles" | "combat" | "animation";
  durationSeconds?: number;
  measurements?: Readonly<Record<string, StepMeasurement>>;
  /** A custom script only addresses the current loadout. Recipe events are
   * deliberately not migrated to actions with different indices. */
  customActions?: readonly string[];
}

export const allRotationScenarios: readonly PersonalRotationScenario[] = [
  ...personalRotationScenarios,
  ...preciseDpsFutureScenarios,
  ...registryPersonalRotationScenarios,
  ...experimentalScenarios,
];

export function rotationScenariosFor(resonatorId: string, sequence?: number) {
  return allRotationScenarios.filter((s) => {
    if (s.resonatorId !== resonatorId) return false;
    const rule = scenarioEligibility[s.id];
    return (
      sequence === undefined ||
      !rule ||
      (sequence >= (rule.min ?? 0) && sequence <= (rule.max ?? 6))
    );
  });
}

/** One variant policy for the two calculators. A stale selection (including
 * after lowering the sequence) cannot attach its measurements to another kit. */
export function selectPersonalRotationScenario(
  resonatorId: string,
  resonanceMode?: string,
  options?: RotationOptions,
  sequence?: number,
  actions?: readonly CombatAction[],
): PersonalRotationScenario | undefined {
  const available = rotationScenariosFor(resonatorId, sequence);
  const picked = available.find((s) => s.id === options?.scenarioId);
  const recipe =
    picked ??
    available.find((s) => s.resonanceMode === resonanceMode) ??
    available.find((s) => !s.resonanceMode) ??
    available[0];
  const strike = actions?.find(
    (a) => a.id === "lab-" + resonatorId + "-proc-outro",
  );
  // Reuse a reserved exit slot when the kit includes an exact direct strike.
  const base =
    recipe && strike
      ? {
          ...recipe,
          rotation: {
            ...recipe.rotation,
            steps: recipe.rotation.steps.some((s) => s.profileId === "outro")
              ? recipe.rotation.steps.map((s) =>
                  s.profileId === "outro" ? { ...s, actionId: strike.id } : s,
                )
              : [
                  ...recipe.rotation.steps,
                  { actionId: strike.id, profileId: "outro" as const },
                ],
          },
        }
      : recipe;
  if (!base || !options || (options.scenarioId && !picked)) return base;
  const isCustom = options.customActions?.length;
  if (
    isCustom &&
    (!actions ||
      isCustom > 100 ||
      !options.customActions?.every((id) => actions.some((a) => a.id === id)))
  )
    return base;
  const ref = !isCustom && rotationReference(base);
  const seconds = options.durationSeconds;
  const customDuration =
    options.calibration === "custom" &&
    typeof seconds === "number" &&
    Number.isFinite(seconds) &&
    seconds >= 0.1 &&
    seconds <= 600;
  const requested = customDuration
    ? { seconds, confidence: "user-total", source: "Durée totale saisie" }
    : options.calibration === "reference" && ref
      ? {
          seconds: ref.seconds,
          confidence: "community-comparison",
          source: "Prydwen · " + ref.label,
        }
      : undefined;
  return {
    ...base,
    ...(isCustom
      ? {
          name: "Rotation libre",
          specialEvents: [],
          extraActions: [],
          custom: true,
        }
      : {}),
    rotation: {
      ...(isCustom
        ? {
            id: base.id + "-free",
            name: "Rotation libre",
            steps: options.customActions!.map((actionId) => ({ actionId })),
          }
        : base.rotation),
      ...(options.calibration === "combat" ||
      options.calibration === "animation"
        ? { clock: options.calibration }
        : {}),
      measurements: options.measurements,
    },
    targetDuration: requested ?? (isCustom ? undefined : base.targetDuration),
    disableCalibration:
      ["profiles", "combat", "animation"].includes(options.calibration ?? "") ||
      Boolean(isCustom && !requested),
  };
}
