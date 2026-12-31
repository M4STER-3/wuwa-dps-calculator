import records from "@/data/action-windows.json";
import { calcEchoSource, echoWindow, type EchoWindow } from "./echo-contacts";
import type { TemporalTimeline, TimelineEntry } from "./temporal-engine";

export type ActionClock = "animation" | "combat";

type Shared = {
  /** Outgoing effects can run off-field. Animation frames and hits do
   * not establish the length of the handoff itself. */
  outro?: boolean;
  /** All offsets use the row's unit. "order" maps chronological hits to the
   * original flattened talent index, even for interleaved damage groups. */
  hits?: number[];
  children?: Readonly<Record<string, number>>;
  order?: number[];
  stop?: number;
  from?: number;
};
export type AnimationRow = Shared &
  (
    | EchoWindow
    | {
        /** Public character page at 60 fps. Hit frame 1 is the cast origin. */
        iris: string;
        id: number;
        frames: number;
        cancel?: number;
        subset?: boolean;
        variant?: string;
      }
    | {
        lab: string;
        id: number;
        frames: number;
        cancel?: number;
        subset?: boolean;
      }
    | {
        sim: string;
        key: string;
        seconds: number;
        marker: string;
        ambiguous?: boolean;
      }
  );
const windows: {
  actions: Readonly<Record<string, AnimationRow>>;
  groups: readonly {
    actions: readonly string[];
    parts: readonly AnimationRow[];
  }[];
} = records;

export const wuwaSimSource =
  "https://github.com/Philipp-DI/WuWaSim/blob/cc34d74dd0099267d037d027acca9d37efb9ce01/data/actionable-times.json";
export const wuwaLabSource = (slug: string) =>
  "https://wuwalab.com/characters/" + encodeURIComponent(slug) + "/";
export const irisSource = (id: string) =>
  "https://iriscalcs.moe/characters/" + encodeURIComponent(id);

export function describeWindow(row: AnimationRow) {
  if (row.outro && ("iris" in row || "lab" in row))
    return {
      source: "iris" in row ? "I.R.I.S." : "WuwaLAB",
      note:
        "Sortie · action " +
        row.id +
        (row.frames
          ? " · animation de " + row.frames + " images à 60 i/s"
          : " · impacts à 60 i/s") +
        ". Le temps de présence pendant le changement reste estimé." +
        (row.id === 1410701
          ? " I.R.I.S. situe l’impact à l’image 77. WuwaLAB le place au départ, sans durée."
          : row.id === 999917
            ? " La frappe à l’image 37 nécessite Ephemeral."
            : ""),
      url: "iris" in row ? irisSource(row.iris) : wuwaLabSource(row.lab),
    };
  if ("calc" in row)
    return {
      source: "WuWa Calc",
      note:
        (row.parallel ? "Invocation simultanée" : "Transformation") +
        " · " +
        row.frames +
        " images à 60 i/s" +
        (row.range
          ? " · impacts estimés entre les images " + row.range.join(" et ")
          : ""),
      url: calcEchoSource(row.calc),
    };
  if ("frames" in row)
    return {
      source: "iris" in row ? "I.R.I.S." : "WuwaLAB",
      note:
        (row.subset ? "Segment d’animation" : "Animation") +
        " · " +
        row.frames +
        " images à 60 i/s · action " +
        row.id +
        ("iris" in row && row.variant ? " · " + row.variant : ""),
      url: "iris" in row ? irisSource(row.iris) : wuwaLabSource(row.lab),
    };
  return {
    source: "WuWaSim",
    note:
      (row.marker === "nextAtt"
        ? "Ouverture de la prochaine commande"
        : "Fin de compétence") +
      (row.ambiguous ? " · plusieurs animations possibles" : "") +
      " · " +
      row.key,
    url: wuwaSimSource,
  };
}

function selectWindows(
  entries: TemporalTimeline["entries"],
  includeMeasured = false,
) {
  const result = entries.map((e): AnimationRow | undefined =>
    (includeMeasured || e.confidence !== "measured") &&
    e.actionId &&
    (Object.hasOwn(windows.actions, e.actionId) || echoWindow(e.actionId))
      ? (windows.actions[e.actionId] ?? echoWindow(e.actionId))
      : undefined,
  );
  // Align a composite animation only if the entire ordered recipe is present.
  // Never apply a later phase as if it were the same move in isolation.
  for (const g of windows.groups) {
    for (let i = 0; i <= entries.length - g.actions.length; i++) {
      if (
        g.actions.every(
          (id, j) =>
            entries[i + j]!.actionId === id &&
            (includeMeasured || entries[i + j]!.confidence !== "measured"),
        )
      ) {
        g.parts.forEach((part, j) => {
          result[i + j] = part;
        });
        i += g.parts.length - 1;
      }
    }
  }
  return result.map((row, i) => {
    const n = entries[i]!.hitTimingsSeconds?.length ?? 0;
    return row && (!row.hits || row.hits.length === n) ? row : undefined;
  });
}

/** Independent of whether the user elected to use the published animation. */
export function timingAvailability(entries: TemporalTimeline["entries"]) {
  const rows = selectWindows(entries);
  return {
    durations: rows.filter((row) => row && !row.outro).length,
    impacts: rows.reduce((t, r) => t + (r?.hits?.length ?? 0), 0),
    lab: rows.flatMap((r) => (r && "lab" in r ? [r.lab] : []))[0],
    iris: rows.flatMap((r) => (r && "iris" in r ? [r.iris] : []))[0],
    sim: rows.some((r) => r && "sim" in r),
    calc: rows.flatMap((r) => (r && "calc" in r ? [r.calc] : []))[0],
  };
}

type WallWindow = { start: number; end: number };
export const timingUnit = (row: AnimationRow) => ("frames" in row ? 60 : 1);
// Keep an infinitesimal order within a frozen cutscene. The cap applies to
// each freeze, not each impact. Never divide by an all-frozen rotation.
const tieBreak = 0.000001;
function combatSeconds(at: number, stops: WallWindow[]) {
  let accounted = 0;
  for (const stop of stops) {
    if (at <= stop.start) break;
    const span = stop.end - stop.start;
    accounted +=
      Math.min(at - stop.start, span) * (1 - Math.min(1, tieBreak / span));
  }
  return at - accounted;
}

/** Start with the uncalibrated family profiles. A measured step owns its
 * entire window. A sourced animation never inherits a reference-total scale.
 * Projectiles keep their own landing time, including through later freezes. */
export function applyCommunityTiming(
  base: TemporalTimeline,
  clock: ActionClock,
): TemporalTimeline {
  const rows = selectWindows(base.entries);
  const measuredOrder = base.entries.some((e) => e.hitsMeasured)
    ? selectWindows(base.entries, true)
    : undefined;
  const stops: WallWindow[] = [];
  let cursor = 0;
  const wall = base.entries.map((entry, i) => {
    const row = rows[i];
    const start = cursor;
    // A summon doesn't interrupt the next attack. If it is the last action,
    // keep the published observation window instead of dividing by zero.
    const parallel =
      row &&
      "calc" in row &&
      row.parallel &&
      base.entries
        .slice(i + 1)
        .some(
          (e) =>
            e.actionId &&
            e.profileId !== "outro" &&
            e.profileId !== "echo-skill",
        );
    // In isolation observe a final Outro to its last documented contact,
    // even if the visible animation ends earlier. These are not measurements
    // of on-field time. A team can overlap the tail with the next actor.
    const length =
      row?.outro && "frames" in row
        ? Math.max(
            entry.baseDurationSeconds,
            Math.max(
              row.frames,
              ...(row.hits ?? []),
              ...Object.values(row.children ?? {}),
            ) / 60,
          )
        : parallel
          ? tieBreak
          : row
            ? "frames" in row
              ? row.frames / 60
              : row.seconds
            : entry.baseDurationSeconds;
    cursor += length;
    if (row?.stop) {
      const offset = (row.from ?? 0) / timingUnit(row);
      const end = Math.min(cursor, start + offset + row.stop / timingUnit(row));
      if (end > start + offset) stops.push({ start: start + offset, end });
    }
    return { start, end: cursor, length };
  });
  const frozen = stops.reduce((t, s) => t + s.end - s.start, 0);
  const fallback = clock === "combat" && cursor - frozen < 0.001;
  const timer = clock === "combat" && !fallback;
  const map = (t: number) => (timer ? combatSeconds(t, stops) : t);
  const entries: TimelineEntry[] = base.entries.map((entry, i) => {
    const row = rows[i],
      { start, end, length } = wall[i]!;
    const startTimeSeconds = map(start),
      endTimeSeconds = map(end);
    const effectiveDurationSeconds = endTimeSeconds - startTimeSeconds;
    if (!row)
      return {
        ...entry,
        ...(entry.hitsMeasured && measuredOrder?.[i]?.order
          ? { hitOrder: measuredOrder[i]!.order }
          : {}),
        startTimeSeconds,
        endTimeSeconds,
        effectiveDurationSeconds,
      };
    const n = entry.hitTimingsSeconds?.length ?? 0;
    const range = "calc" in row ? row.range : undefined;
    const hitFrames =
      row.hits ??
      (range
        ? Array.from(
            { length: n },
            (_, i) =>
              range[0] + (range[1] - range[0]) * (n > 1 ? i / (n - 1) : 0.5),
          )
        : undefined);
    const hitTimingsSeconds =
      hitFrames?.map((t) => {
        const offset = t / timingUnit(row);
        if (!timer) return offset;
        if (offset === length) return effectiveDurationSeconds;
        return Math.max(0, map(start + offset) - startTimeSeconds);
      }) ??
      Array.from(
        { length: n },
        (_, i) => (effectiveDurationSeconds * (i + 1)) / (n + 1),
      );
    return {
      ...entry,
      startTimeSeconds,
      endTimeSeconds,
      baseDurationSeconds: length,
      effectiveDurationSeconds,
      confidence: row.outro ? entry.confidence : "community",
      source: row.outro ? entry.source : describeWindow(row).source,
      ...(row.outro ? { impactWindow: row } : { window: row }),
      ...(row.children
        ? {
            followUpOffsets: Object.fromEntries(
              Object.entries(row.children).map(([id, t]) => [
                id,
                Math.max(
                  0,
                  map(start + t / timingUnit(row)) - startTimeSeconds,
                ),
              ]),
            ),
          }
        : {}),
      cancelTimingSeconds:
        "cancel" in row && row.cancel ? row.cancel / 60 : null,
      hitTimingsSeconds,
      ...(row.hits?.length
        ? { hitsDocumented: true, hitOrder: row.order }
        : range
          ? { hitsEstimatedFromRange: true }
          : {}),
    };
  });
  return {
    ...base,
    entries,
    clock: timer ? "combat" : "animation",
    confidence: rows.some(Boolean) ? "community" : base.confidence,
    frozenSeconds: frozen,
    rawDurationSeconds: cursor,
    finalDurationSeconds: map(cursor),
    estimatedDurationSeconds: entries.reduce(
      (t, e) =>
        t +
        (e.confidence === "estimated-default" ? e.effectiveDurationSeconds : 0),
      0,
    ),
    diagnostics: fallback
      ? [
          ...base.diagnostics,
          {
            code: "frozen-rotation",
            severity: "warning",
            message:
              "Cette rotation se déroule entièrement pendant un arrêt du chrono. Le DPS utilise le temps de l’animation.",
          },
        ]
      : base.diagnostics,
  };
}
