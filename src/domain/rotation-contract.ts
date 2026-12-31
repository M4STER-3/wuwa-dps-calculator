import type { TemporalRotationDefinition } from "./temporal-engine";
import type { PersonalRotationScenario } from "@/data/personal-rotation-presets";
import type { Resonator, UserBuild } from "./models";
type ScenarioWithTargetDuration = PersonalRotationScenario & {
  targetDuration?: TemporalRotationDefinition["targetDuration"];
};

function reviewedRotationTarget(
  resonator: Resonator,
  sequence: UserBuild["sequence"],
): TemporalRotationDefinition["targetDuration"] | undefined {
  const eligible = (resonator.combat?.rotations ?? []).filter(
    (rotation) =>
      rotation.policy === "no-quickswap" &&
      rotation.sequence <= sequence &&
      typeof rotation.totalDurationSeconds.value === "number" &&
      Number.isFinite(rotation.totalDurationSeconds.value) &&
      rotation.totalDurationSeconds.value > 0,
  );
  if (!eligible.length) return undefined;
  const highestSequence = Math.max(
    ...eligible.map((rotation) => rotation.sequence),
  );
  const candidates = eligible.filter(
    (rotation) => rotation.sequence === highestSequence,
  );
  if (candidates.length !== 1) return undefined;
  const rotation = candidates[0]!;
  return {
    seconds: rotation.totalDurationSeconds.value!,
    confidence: rotation.totalDurationSeconds.confidence,
    source: [rotation.source.source, rotation.totalDurationSeconds.sourceNote]
      .filter(Boolean)
      .join(" · "),
  };
}

export function scenarioRotationTarget(
  scenario: PersonalRotationScenario,
  resonator: Resonator,
  sequence: UserBuild["sequence"],
): TemporalRotationDefinition["targetDuration"] | undefined {
  const scenarioTarget = (scenario as ScenarioWithTargetDuration)
    .targetDuration;
  if (scenarioTarget) {
    if (
      !Number.isFinite(scenarioTarget.seconds) ||
      scenarioTarget.seconds <= 0
    ) {
      throw new Error(
        `Rotation scenario ${scenario.id} has invalid target duration ${scenarioTarget.seconds}.`,
      );
    }
    return scenarioTarget;
  }
  return reviewedRotationTarget(resonator, sequence);
}

export function resourceCapForSequence(
  resource: NonNullable<Resonator["combat"]>["resources"][number],
  sequence: UserBuild["sequence"],
): number {
  const applicable = Object.entries(resource.capBySequence ?? {})
    .map(([required, cap]) => ({ required: Number(required), cap }))
    .filter(
      (entry) =>
        Number.isInteger(entry.required) &&
        entry.required <= sequence &&
        typeof entry.cap === "number",
    )
    .sort((a, b) => b.required - a.required);
  const cap = applicable[0]?.cap ?? resource.cap;
  if (!Number.isFinite(cap) || cap <= 0) {
    throw new Error(
      `Resource ${resource.id} has invalid cap ${String(cap)} at S${sequence}.`,
    );
  }
  return cap;
}
