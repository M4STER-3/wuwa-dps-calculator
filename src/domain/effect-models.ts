import type { DamageType } from "./damage-engine";
import type { Element, SourceMetadata, TalentLevel } from "./models";
import type { CombatAction } from "./models";

export const effectSourceTypes = [
  "resonator", "weapon", "sonata", "echo", "resonance-chain", "system",
] as const;
export type EffectSourceType = (typeof effectSourceTypes)[number];
export type EffectTargetScope = "self" | "enemy" | "team" | "other-team-members" | "incoming-resonator" | "active-resonator";
export type EffectAccounting = "runtime" | "already-in-final-stats" | "informational";
export type StackingPolicy = "additive" | "highest" | "override";

export type RuntimeStat = "attack" | "hp" | "defense" | "energyRegen" | "critRate" |
  "critDamage" | "healingBonus" | "tuneBreakBoost" | (string & {});
export type RuntimeStatModifierKind = "percent" | "flat";

/** Closed, serialisable expression language. Evaluation never executes data as code. */
export type ValueExpression =
  | { kind: "constant"; value: number }
  | { kind: "stacks" }
  | { kind: "effect-stacks"; id: string }
  | { kind: "target-stacks"; id: string }
  | { kind: "elapsed-stacks"; interval: number; cap: number; fullOn?: string }
  | { kind: "floor"; value: ValueExpression }
  | { kind: "talent"; talent: import("./models").SkillType; levels: readonly number[] }
  | { kind: "rank"; values: Readonly<Record<number, number>> }
  | { kind: "stat"; stat: RuntimeStat; view?: "panel" | "effective" }
  | { kind: "resource"; resourceId: string; ownerId?: string }
  | { kind: "add" | "multiply" | "min" | "max"; values: readonly ValueExpression[] }
  | { kind: "subtract"; left: ValueExpression; right: ValueExpression }
  | { kind: "clamp"; value: ValueExpression; min: number; max: number }
  | { kind: "cap"; value: ValueExpression; max: number }
  | { kind: "stack-threshold"; threshold: number; then: ValueExpression; otherwise?: ValueExpression };

export type Comparison = "eq" | "gte" | "lte";
export type CombatPredicate =
  | { kind: "owner-on-field"; value: boolean }
  | { kind: "and" | "or"; predicates: readonly CombatPredicate[] }
  | { kind: "not"; predicate: CombatPredicate }
  | { kind: "identity"; field: "actorId" | "ownerId" | "sourceId" | "damageOwnerId" | "targetId" | "actionId" | "damageType" | "element" | "resonanceMode" | "ownerResonanceMode" | "form" | "eventKind" | "eventSourceId" | "eventTargetId"; anyOf: readonly string[] }
  | { kind: "action-category"; anyOf: readonly string[] }
  | { kind: "number"; field: "actorHpRatio" | "targetHpRatio"; comparison: Comparison; value: number }
  | { kind: "stat"; stat: RuntimeStat; comparison: Comparison; value: ValueExpression }
  | { kind: "resource"; resourceId: string; comparison: Comparison | "max" | "available"; value?: ValueExpression }
  | { kind: "has-effect" | "has-status" | "target-has-status" | "state-active"; id: string; minStacks?: number }
  | { kind: "shield-active" }
  | { kind: "on-field"; value: boolean }
  | { kind: "inside-domain"; domainId: string };

export interface EffectLifecycle {
  /** Specific status adjustments; two copies of the same source do not add. */
  statusLimit?: { ids: readonly string[]; extra: number };
  tickScale?: {id:string; factor:number};
  /** Preserve periodic stacks while ticking. Direct consumption is unaffected. */
  preserveTickStacks?: string;
  /** Shared transformation. Use the converted limit for damage and retain
   * stacks until a separate, explicit consumption. */
  statusConversion?: {
    from: string;
    into: StatusDefinition;
    actionId: string;
  };
  /** One independent instance per actor who fulfilled the condition. */
  bindTriggeringActor?: boolean;
  /** A conditional enhancement cannot renew the time left on the parent. */
  withinEffect?: string;
  duration: { kind: "indefinite" } | { kind: "fixed"; seconds: number };
  refresh?: "no-refresh" | "reset-duration" | "reset-only-below-max-stacks" | "no-reset-at-max-stacks";
  extension?: { seconds: number; limitSeconds: number; maxExtensions?: number };
  uniqueness?: "replace-existing" | "refresh-existing" | "reject-duplicate" | "same-name";
  exclusiveGroup?: string;
  stacks?: { kind: "shared" | "independent-expirations"; max: number; initial?: number };
  /** A structured, event-driven early end; never inferred from descriptive text. */
  endOnSwitchOut?: "affected-recipient" | "owner";
}
export type CooldownScope = "global" | "owner" | "source" | "action" | "target" | "action-target" | "source-target" | "element" | "custom";
export interface CooldownDefinition {
  /** Change the cadence while this effect is active without resetting the previous contact. */
  whileActive?: {effectId:string; seconds:number};
  seconds: number; scope: CooldownScope; customKey?: string; maxTriggers?: number; }
export type TriggerCountScope = "global" | "owner" | "target" | "owner-target" | "instance" | "actor";

export type CombatEventKind = "rotation-step-start" | "action-start" | "action-end" | "action-hit" |
  "damage-dealt" | "critical-hit" | "successful-dodge" | "intro" | "outro" | "switch-in" |
  "switch-out" | "echo-skill" | "resource-gained" | "resource-consumed" | "state-enter" |
  "state-exit" | "effect-activated" | "effect-expired" | "stacks-gained" | "stacks-consumed" |
  "heal-applied" | "shield-gained" | "shield-lost" | "status-applied" | "status-stack-changed" |
  "target-defeated" | "tune-break" | "tune-rupture" | "fusion-burst" | "status-tick" | "custom";
export type SnapshotPolicy = { stats: "trigger" | "hit" | "unknown"; stacks: "trigger" | "tick" | "unknown" };
export interface EmittedActionDefinition {
  actionId: string;
  delaySeconds?: number;
  /** Field pulses are relative to the first contact in the chosen clock.
   * Recasting the field invalidates all later pulses of the old instance. */
  field?: { effectId:string; firstSeconds:number; offsetSeconds:number };
  actorId?: string;
  damageOwnerId?: string;
  scalingOwnerId?: string;
  attribution?: "direct" | "echo" | "follow-up" | "coordinated" | "summon" | "status" | "tune";
  snapshot: SnapshotPolicy;
}
export type TriggerOperation =
  | { kind: "status-hit"; actionId: string; category: string; status: import("./negative-status-damage").NegativeStatusDamageKind; basisPoints: number; increase?: number }
  | { kind: "trigger-status"; statusId:string; consume?:number|"all"; damage?:boolean; creditApplier?:boolean; atMaximum?:boolean; actionId?:string; increase?:number; removeForBonus?:{ statusId:string; perStack:number } }
  | { kind: "activate-effect" | "refresh-effect" | "expire-effect"; effectId: string }
  | { kind: "extend-effect"; effectId: string }
  | { kind: "gain-stacks" | "consume-stacks"; effectId: string; amount: ValueExpression | "all" }
  | { kind: "clear-stacks"; effectId: string }
  | { kind: "resource"; operation: "gain" | "consume" | "set" | "set-max" | "consume-all" | "consume-up-to"; resourceId: string; amount?: ValueExpression }
  | { kind: "apply-status" | "remove-status"; statusId: string; targetId?: string; stacks?: ValueExpression; perAppliedStack?:boolean }
  | { kind: "enter-state" | "exit-state" | "change-form"; stateId: string }
  | { kind: "start-cooldown"; cooldown: CooldownDefinition }
  | { kind: "emit-event"; eventKind: CombatEventKind; delaySeconds: number; signal?: string; applicationOnly?:boolean }
  | { kind: "emit-action"; action: EmittedActionDefinition };
export interface TriggerDefinition {
  /** Count a shared set of distinct actors across alternative triggers. */
  counterGroup?: string;
  requiresDamageEvent?: boolean;
  /** Ignore a reaction by the provider of the effect. */
  otherActorOnly?: boolean;
  /** If specified, separates a solo precondition from an actual multi-actor reaction. */
  requiresParty?: boolean;
  /** Single numbered hit in every cast, zero-based in the original talent. */
  hitIndex?: number;
 /** Restrict a team listener to the recipient of a specific owner's effect. */ requireRecipient?: string; listenToTeam?: boolean; id: string; event: CombatEventKind; predicates?: readonly CombatPredicate[]; operations: readonly TriggerOperation[]; cooldown?: CooldownDefinition; /** Exact Sequence-owned cooldown override; missing entries use cooldown. */ cooldownSecondsBySequence?: Readonly<Partial<Record<number, number>>>; maxTriggers?: number; triggerCountScope?: TriggerCountScope; externalContextRequired?: boolean; /** Attributes operations to the data-owned source rather than a foreign triggering actor. */ operationOwner?: "definition-source"; }
export interface StatusDefinition {
  id: string;
  label: string;
  maxStacks: number;
  durationSeconds?: number;
  /** One pool per target. Debuffs such as personal marks stay owner-specific. */
  shared?: boolean;
  /** Lose one stack per elapsed lifetime, independently of DMG ticks. */
  decay?: boolean;
  individualExpirations?: boolean;
  damage?: {
    kind: import("./negative-status-damage").NegativeStatusDamageKind;
    when: "interval" | "application" | "maximum";
    intervalSeconds?: number;
    consume?: "one" | "half";
  };
  modifiers?: readonly EffectModifier[];
  periodic?: { intervalSeconds: number; maxTicks: number; emittedAction: EmittedActionDefinition; consumeStacks?: number | "all" };
  transformAtMaxTo?: string;
}

export type EffectSelector =
  | { kind: "element"; anyOf: readonly Element[] }
  | { kind: "damage-type"; anyOf: readonly DamageType[] }
  | { kind: "resonance-mode"; anyOf: readonly string[] }
  | { kind: "action-id"; anyOf: readonly string[] }
  | { kind: "action-category"; anyOf: readonly string[] }
  | { kind: "owner-id"; anyOf: readonly string[] }
  | { kind: "source-id"; anyOf: readonly string[] }
  | { kind: "target-id"; anyOf: readonly string[] };

export type ModifierKind =
  | "all-damage-bonus"
  | "elemental-damage-bonus"
  | "damage-type-bonus"
  | "damage-amplification"
  | "defense-reduction"
  | "defense-ignore"
  | "resistance-reduction"
  | "resistance-ignore"
  | "crit-rate-bonus"
  | "crit-damage-bonus"
  | "temporary-tune-break-boost";

export interface LinearModifierValue {
  value?: number;
  valuePerStack?: number;
  maxStacks?: number;
}

export interface EffectModifier extends LinearModifierValue {
  kind: ModifierKind;
  stacking: StackingPolicy;
  valueExpression?: ValueExpression;
}

export interface RuntimeStatModifier { kind: "runtime-stat"; stat: RuntimeStat; mode: RuntimeStatModifierKind; stacking: StackingPolicy; value: ValueExpression; }
export interface MotionValueModifier { kind: "motion-value"; mode: "additive-percent" | "relative-additive" | "multiplier"; stacking: StackingPolicy; value: ValueExpression; /** Optional reusable distribution of an additive total across hit groups. Weights must sum to 1. */ groupDistribution?: readonly { groupIndex: number; weight: number }[]; }
export interface ActionReplacementModifier { kind: "action-replacement"; actionId: string; replacementActionId: string; condition: CombatPredicate; }
export interface DamageTypeReplacementModifier { kind: "damage-type-replacement"; damageType: DamageType; condition: CombatPredicate; }

export interface FixedCritOverrideModifier {
  kind: "fixed-crit-override";
  stacking: "override";
  critRatePercent: number;
  critDamagePercent: number;
}

export interface EffectRuleDefinition {
  id: string;
  label: string;
  accounting: EffectAccounting;
  selectors?: readonly EffectSelector[];
  modifiers: readonly (EffectModifier | FixedCritOverrideModifier | RuntimeStatModifier | MotionValueModifier | ActionReplacementModifier | DamageTypeReplacementModifier)[];
  predicates?: readonly CombatPredicate[];
  requiredSequence?: number;
}

export interface EffectDefinition {
  /** One switch may consume this instance in preference to a full Concerto bar. */
  useForHandoff?: boolean;
  /** Applied to the source before binding any rules, triggers or cooldowns. */
  minSequence?: number;
  maxSequence?: number;
  id: string;
  label: string;
  source: {
    id: string;
    type: EffectSourceType;
    label: string;
    metadata?: SourceMetadata;
  };
  target: EffectTargetScope;
  /** Stored Game Data whose execution requires a Team Engine. */
  teamContextRequired?: boolean;
  /** Runtime activation is explicit; missing policy is never interpreted as active. */
  activationPolicy?: "initially-active" | "triggered" | "manual-only";
  rules: readonly EffectRuleDefinition[];
  /** Legacy documentation-only activation metadata; structured lifecycle/triggers are executed instead. */
  activation?: { description: string; durationSeconds?: number };
  lifecycle?: EffectLifecycle;
  triggers?: readonly TriggerDefinition[];
  statuses?: readonly StatusDefinition[];
}

export interface ActionDefinitionV02 {
  action: CombatAction;
  multipliersByTalentLevel?: Readonly<Partial<Record<TalentLevel, CombatAction["multipliers"]>>>;
  requirements?: readonly CombatPredicate[];
  /** The scenario owns the ordering when legacy resource quantities have no exact event stage. */
  assumeLegacyResourceStagesSatisfied?: boolean;
}

export interface ActiveEffectInstance {
  id: string;
  definition: EffectDefinition;
  ownerId: string;
  sourceId?: string;
  affectedEntityIds?: readonly string[];
  stacks?: number;
  rank?: number;
  startTimeSeconds?: number;
  endTimeSeconds?: number;
}
