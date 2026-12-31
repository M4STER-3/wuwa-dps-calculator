import type { PersonalRotationScenario, RotationSpecialEventPreset } from "./personal-rotation-presets";
import type { TemporalRotationDefinition } from "@/domain/temporal-engine";
import type { CombatAction, SourceMetadata } from "@/domain/models";
import { HIYUKI } from "./precise-dps-hiyuki";

export type TimedHiyukiScenario = PersonalRotationScenario & {
  targetDuration?: TemporalRotationDefinition["targetDuration"];
};

const source: SourceMetadata = {
  kind: "community-calculation",
  source: "Prydwen Hiyuki standard rotation / Arab Wuwa tested field-time / WutheringTools formula cross-check",
  gameVersion: "3.5",
  verifiedAt: "2026-08-20",
  notes:
    "11.67s is the reviewed total field-time target. Individual action windows stay theoretical and are calibrated to the total; no frame-exact attack timing is claimed.",
};

const unknownTiming = (note: string) => ({
  value: null,
  confidence: "unknown" as const,
  sourceNote: note,
});

const virtualStatusAction = (
  id: string,
  name: string,
): CombatAction => ({
  id,
  name,
  talent: "forteCircuit",
  level: 10,
  // The damage comes from the status or Tune formula, with no talent MV.
  multipliersByTalentLevel: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [i+1, []])),
  multipliers: [],
  castDurationSeconds: unknownTiming("Formula-only Negative Status event; not an animation."),
  recoverySeconds: unknownTiming("Formula-only Negative Status event; not an animation."),
  hitTimingsSeconds: unknownTiming("Triggered by the documented applying hit."),
  source,
});

const extraActions: readonly CombatAction[] = [
  virtualStatusAction(HIYUKI.glacioBiteStatusAction, "Glacio Bite · converted Glacio Chafe stack"),
  virtualStatusAction(HIYUKI.fineSnowBiteAction, "Fine Snow · additional 102% Glacio Bite"),
];

const steps: PersonalRotationScenario["rotation"]["steps"] = [
  { actionId: HIYUKI.intro },
  { actionId: HIYUKI.presentBasic3 },
  { actionId: HIYUKI.frostSplinter },
  { actionId: HIYUKI.inwardVision },
  { actionId: HIYUKI.foreclaimedBasic1 },
  { actionId: HIYUKI.foreclaimedBasic2 },
  { actionId: HIYUKI.foreclaimedBasic3 },
  { actionId: HIYUKI.jadeCleave },
  { actionId: HIYUKI.petalfall },
  { actionId: HIYUKI.foreclaimedBasic1 },
  { actionId: HIYUKI.foreclaimedBasic2 },
  { actionId: HIYUKI.foreclaimedBasic3 },
  { label: "Dodge · enter Iai Stance", profileId: "very-short" },
  { actionId: HIYUKI.iai },
  { actionId: HIYUKI.iai },
  { actionId: HIYUKI.iai },
  { actionId: HIYUKI.bitterfrost },
  { actionId: HIYUKI.bladeLiberation },
  { actionId: HIYUKI.presentSkill },
  { label: "Outro · Snowlight Blessing / handoff", profileId: "outro" },
];

const scenarioEvents: readonly RotationSpecialEventPreset[] = [
  {
    id: "hiyuki-reviewed-frostheart-full",
    kind: "custom",
    actionId: HIYUKI.frostheartCheckpoint,
    anchor: { stepIndex: 11, at: "end", offsetSeconds: 0.0009 },
    payload: {
      scenarioCheckpoint: "reviewed-full-frostheart-after-two-skills-and-foreclaimed-basics",
    },
  },
];

const sharedNotes = [
  "Reference sequence follows Prydwen Standard Rotation: Intro → Present B3 → Frost Splinter → Inward Vision → Foreclaimed B1/B2/B3 → Jade → Petalfall → B1/B2/B3 → Dodge → Iai×3 → Bitterfrost → Blade Liberation → optional Present Skill swap → Outro.",
  "11.67s is a reviewed whole-rotation field-time target. Individual action durations/hit timestamps remain theoretical and are calibrated to the total by design.",
  "The public kit does not expose trustworthy numeric Frostheart gains for each Foreclaimed Basic/Skill. The scenario therefore sets one exact reviewed full-Frostheart checkpoint after the stated preparation route instead of fabricating per-hit gains.",
  "Glacio Chafe applications are represented as target-status events. The engine only emits Glacio Bite damage when a new stack is actually added; the cap includes team bonuses. Frostbind consumes exactly ten stacks.",
  "Fine Snow counts separate applying actors and a precombat stack at S3. At two stacks the bonus uses 102% per converted stack while Hiyuki is active, including allied applications at S6.",
  "Hiyuki's Outro +20% Glacio amplification is for other Resonators only and is never added to Hiyuki's Personal DPS.",
] as const;

export const hiyukiOpenerScenario: TimedHiyukiScenario = {
  id: "hiyuki-opener",
  resonatorId: "hiyuki",
  name: "Hiyuki · Opener · 2 Snowforged Blade finisher",
  rotation: { id: "hiyuki-opener", name: "Hiyuki · Standard Opener", steps },
  targetDuration: {
    seconds: 11.67,
    confidence: "community-calculation",
    source: "Prydwen Standard Rotation + independently published 11.67s tested Hiyuki field time · reviewed 2026-08-20",
  },
  initialResources: {
    dedication: 0,
    frostheart: 0,
    "frostharden-iai": 0,
    "whiteout-bitterfrost": 0,
    "snowforged-blade": 1,
  },
  specialEvents: scenarioEvents,
  extraActions,
  assumeLegacyRequirementsSatisfied: true,
  notes: [
    ...sharedNotes,
    "Opener starts with 1 Snowforged Blade from Ephemeral Realm and gains 1 from Bitterfrost, so Blade Liberation consumes a 2-stack bank at S0-S1. S2 explicitly overrides the out-of-combat bootstrap to 3 stacks.",
  ],
};

export const hiyukiLoopScenario: TimedHiyukiScenario = {
  id: "hiyuki-loop",
  resonatorId: "hiyuki",
  name: "Hiyuki · Loop · banked 3 Snowforged Blade finisher",
  rotation: { id: "hiyuki-loop", name: "Hiyuki · Standard Loop · banked finisher", steps },
  targetDuration: {
    seconds: 11.67,
    confidence: "community-calculation",
    source: "Prydwen Standard Rotation + independently published 11.67s tested Hiyuki field time · reviewed 2026-08-20",
  },
  initialResources: {
    dedication: 0,
    frostheart: 0,
    "frostharden-iai": 0,
    "whiteout-bitterfrost": 0,
    "snowforged-blade": 2,
  },
  specialEvents: scenarioEvents,
  extraActions,
  assumeLegacyRequirementsSatisfied: true,
  notes: [
    ...sharedNotes,
    "Banked loop starts with 2 retained Snowforged Blade and gains 1 from Bitterfrost, so Blade Liberation consumes the capped 3-stack bank. This is an explicit banking scenario, not an average across waves.",
  ],
};

export const hiyukiPreciseScenarios: readonly TimedHiyukiScenario[] = [
  hiyukiOpenerScenario,
  hiyukiLoopScenario,
];
