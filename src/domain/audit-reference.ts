import reference from "@/data/combat-audit.json";

export interface AuditCase {
  s: number;
  solo: number;
  time: number;
  team: number;
  duration: number;
  personal: number;
  support: number | null;
  received: number | null;
  best: string;
  bestDamage: number | null;
  healing: number;
  shield: number;
  er: number;
  need: number | null;
  concerto: number | null;
  handoff: string;
  assumed: number;
  second: number | null;
  blocked: string[];
  buffs: string[];
  warnings: string[];
}
export interface AuditEntry {
  id: string;
  owner: string;
  name: string;
  element: string;
  label: string;
  model: string;
  level: number;
  weapon: string;
  rank: number;
  echo: string;
  group: string;
  position: number;
  allies: { name: string; sequence: number | null }[];
  durations: number;
  casts: number;
  known: number;
  hits: number;
  actions: string[];
  cases: AuditCase[];
}

export const auditSummary = reference.summary;
export const auditEntries: readonly AuditEntry[] = reference.rows;

export function auditRates(c: AuditCase) {
  return {
    solo: c.solo / c.time,
    contribution: c.personal / c.duration,
    share: c.team > 0 ? (100 * c.personal) / c.team : 0,
    team: c.team / c.duration,
  };
}
export function difference(value: number, ref: number) {
  if (ref <= 0) return null;
  return 100 * (value / ref - 1);
}
export const auditParty = (entry: AuditEntry, c: AuditCase) =>
  entry.allies.map((m) => m.name + " S" + (m.sequence ?? c.s)).join(" → ");

export function caseLink(entry: AuditEntry, c: AuditCase) {
  const args = new URLSearchParams({
    trio: entry.group,
    personnage: entry.owner,
    rotation: entry.id,
    s: String(c.s),
  });
  return "/team-dps?" + args + "#trios";
}
