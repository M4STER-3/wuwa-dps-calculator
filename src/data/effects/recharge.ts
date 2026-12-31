import bindings from "../skill-cooldowns.json";
import type { Kit } from "./kit";
import type { CombatAction } from "@/domain/models";

/**
 * One binding per initiating cast. Multi-stage attacks and follow-ups must
 * remain available during that cast. Charge pools are intentionally excluded.
 * Each tuple is [cast, sourceAttributeId, seconds] checked during generation.
 */
export function bindCooldowns(k: Kit, actions: readonly CombatAction[]) {
  const rows = bindings[k.r.id as keyof typeof bindings] ?? [];
  const durations = new Map<string, number>();
  for (const [code, , seconds] of rows) {
    const [id] = k.ids(code);
    if (
      !actions.some((a) => a.id === id) ||
      typeof seconds !== "number" ||
      durations.has(id)
    )
      throw Error("Invalid cooldown for " + id);
    durations.set(id, seconds);
  }
  return actions.map((a) =>
    durations.has(a.id) ? { ...a, cooldownSeconds: durations.get(a.id) } : a,
  );
}
