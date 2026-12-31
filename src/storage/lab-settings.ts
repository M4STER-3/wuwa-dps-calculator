import { elements } from "@/domain/models";
import { DEFAULT_LAB_TARGET, type LabTarget } from "@/domain/personal-dps-lab";
import type { RotationOptions } from "@/domain/personal-rotation-selection";
import {
  validMeasurement,
  type StepMeasurement,
} from "@/domain/theoretical-rotation";

export const LAB_SETTINGS_KEY = "wuwa-lab:settings:v1";
const changed = "wuwa-lab:settings-changed";
export interface LabSettings {
  version: 1;
  target: LabTarget;
  selectedBuildId?: string;
  rotations: Readonly<Record<string, RotationOptions>>;
  /** Retain independent timing notes when switching between variants. */
  history: Readonly<Record<string, RotationOptions>>;
}
export const initialSettings: LabSettings = {
  version: 1,
  target: DEFAULT_LAB_TARGET,
  rotations: {},
  history: {},
};
const object = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const text = (v: unknown, max = 200): v is string =>
  typeof v === "string" &&
  v.length > 0 &&
  v.length <= max &&
  !["__proto__", "constructor", "prototype"].includes(v);
const inRange = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;

function readTarget(raw: unknown): LabTarget {
  if (!object(raw)) return DEFAULT_LAB_TARGET;
  const elemental = raw.elementalResistance;
  return {
    ...DEFAULT_LAB_TARGET,
    level:
      inRange(raw.level, 1, 200) && Number.isInteger(raw.level)
        ? raw.level
        : 90,
    tuneEnemyClass:
      raw.tuneEnemyClass === "1C" || raw.tuneEnemyClass === "3C"
        ? raw.tuneEnemyClass
        : "4C",
    targetHpRatio: inRange(raw.targetHpRatio, 0, 1) ? raw.targetHpRatio : 1,
    actorHpRatio: inRange(raw.actorHpRatio, 0, 1) ? raw.actorHpRatio : 1,
    physicalResistance: inRange(raw.physicalResistance, -1, 3)
      ? raw.physicalResistance
      : 0.1,
    elementalResistance: Object.fromEntries(
      elements.map((element) => [
        element,
        object(elemental) && inRange(elemental[element], -1, 3)
          ? elemental[element]
          : 0.1,
      ]),
    ),
  };
}

function readOptions(raw: unknown): RotationOptions {
  if (!object(raw)) return {};
  const fields: RotationOptions = {};
  if (text(raw.scenarioId)) fields.scenarioId = raw.scenarioId;
  if (
    raw.calibration === "custom" ||
    raw.calibration === "reference" ||
    raw.calibration === "profiles"
  )
    fields.calibration = raw.calibration;
  if (inRange(raw.durationSeconds, 0.1, 600))
    fields.durationSeconds = raw.durationSeconds;
  if (
    Array.isArray(raw.customActions) &&
    raw.customActions.length > 0 &&
    raw.customActions.length <= 100 &&
    raw.customActions.every((v) => text(v))
  )
    fields.customActions = raw.customActions;
  if (object(raw.measurements)) {
    const pairs = Object.entries(raw.measurements)
      .slice(0, 200)
      .flatMap(([id, entry]) => {
        if (!text(id, 520) || !object(entry)) return [];
        const m = entry as unknown as StepMeasurement;
        if (!validMeasurement(m)) return [];
        return [
          [
            id,
            {
              durationSeconds: m.durationSeconds,
              ...(m.offsets ? { offsets: m.offsets } : {}),
            },
          ],
        ];
      });
    fields.measurements = Object.fromEntries(pairs);
  }
  return fields;
}
function profiles(data: unknown): Record<string, RotationOptions> {
  return object(data)
    ? Object.fromEntries(
        Object.entries(data)
          .filter(([id]) => text(id, 460))
          .slice(-500)
          .map(([id, value]) => [id, readOptions(value)]),
      )
    : {};
}
export function parseLabSettings(input: string | null): LabSettings {
  if (!input || input.length > 1_500_000) return initialSettings;
  try {
    const raw: unknown = JSON.parse(input);
    if (!object(raw) || raw.version !== 1) return initialSettings;
    return {
      version: 1,
      target: readTarget(raw.target),
      rotations: profiles(raw.rotations),
      history: profiles(raw.history),
      ...(text(raw.selectedBuildId)
        ? { selectedBuildId: raw.selectedBuildId }
        : {}),
    };
  } catch {
    return initialSettings;
  }
}
let snapshot: LabSettings = initialSettings;
let key: string | null | undefined;
let transient = false;
export function getLabSettings() {
  if (typeof window === "undefined") return initialSettings;
  try {
    const value = window.localStorage.getItem(LAB_SETTINGS_KEY);
    if (!transient && key !== value) {
      snapshot = parseLabSettings(value);
      key = value;
    }
  } catch {
    transient = true;
  }
  return snapshot;
}
export function subscribeLabSettings(refresh: () => void) {
  const external = (e: StorageEvent) => {
    if (e.key === null || e.key === LAB_SETTINGS_KEY) {
      key = undefined;
      transient = false;
      refresh();
    }
  };
  window.addEventListener("storage", external);
  window.addEventListener(changed, refresh);
  return () => {
    window.removeEventListener("storage", external);
    window.removeEventListener(changed, refresh);
  };
}
export function settingsAreTemporary() {
  return transient;
}
export function saveLabSettings(change: Partial<LabSettings>) {
  const next = { ...getLabSettings(), ...change };
  const serialized = JSON.stringify(next);
  try {
    if (serialized.length > 1_500_000) throw Error("settings-too-large");
    window.localStorage.setItem(LAB_SETTINGS_KEY, serialized);
    key = serialized;
    transient = false;
  } catch {
    transient = true;
  }
  snapshot = next;
  window.dispatchEvent(new Event(changed));
}
export function saveRotation(id: string, options: RotationOptions) {
  const { rotations, history } = getLabSettings();
  const last = rotations[id];
  const nextHistory =
    last?.scenarioId && last.scenarioId !== options.scenarioId
      ? { ...history, [JSON.stringify([id, last.scenarioId])]: last }
      : history;
  saveLabSettings({
    rotations: { ...rotations, [id]: options },
    history: nextHistory,
  });
}
export function pickRotation(id: string, scenarioId: string) {
  const { history, rotations } = getLabSettings();
  if (rotations[id]?.scenarioId === scenarioId) return;
  saveRotation(id, {
    ...history[JSON.stringify([id, scenarioId])],
    scenarioId,
  });
}
