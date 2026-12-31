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
  earned: number | null;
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
export interface GroupReplay {
  initial: number | null;
  initialEarned: number | null;
  sustained: number | null;
  first: number;
  duration: number;
  wait: number | null;
  relays: number;
  changes: number;
  members: {
    name: string;
    extra: string[];
    added: number;
    er: number | null;
    pieces: number[];
  }[];
}
export interface AuditGroup {
  id: string;
  order: string[];
  original: number | null;
  originalEarned: number | null;
  firstAssumed: number;
  blocked: string[];
  minimal: GroupReplay;
  finished: GroupReplay;
}
export const auditGroups: readonly AuditGroup[] = reference.groups;
export function groupLink(group: AuditGroup, finish: boolean) {
  return (
    "/team-dps?" +
    new URLSearchParams({
      trio: group.id,
      preparation: finish ? "series" : "relais",
    }) +
    "#trios"
  );
}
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
