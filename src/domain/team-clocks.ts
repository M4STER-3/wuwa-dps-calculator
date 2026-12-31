import values from "@/data/team-clocks.json";
import type { TeamExample } from "@/data/team-examples";
import type { Sequence, UserBuild } from "./models";
import { prepareExample } from "./team-examples";
import { rotationScenariosFor } from "./personal-rotation-selection";

interface Phase {
  total: number;
  wait: number;
  field: number[];
}
export interface TeamClock {
  slug: string;
  author: string;
  warnings: number;
  type: string;
  opening: Phase;
  first: Phase;
  avg: Phase;
  members: {
    id: string;
    sequence: number;
    mode?: string;
    weapon: string;
    echo: string;
  }[];
  startOrder?: number[];
  loopOrder?: number[];
}
export const teamClocks: readonly TeamClock[] = values;
export const signature = (ids: readonly string[]) => [...ids].sort().join("/");
export const clockSignature = (c: TeamClock) =>
  signature(c.members.map((m) => m.id));
export const referenceGroups = new Set(teamClocks.map(clockSignature)).size;
export const clockWarnings = teamClocks.filter((c) => c.warnings).length;
export function publicSource(
  c: TeamClock,
  kind: "results" | "rotations" = "results",
) {
  return (
    "https://github.com/jjc-astra/wuwa-calc-data/blob/241dde8831126efaa4efbaf1d49afd394370dded/data/character_results/" +
    kind +
    "/" +
    (kind === "results" ? "Results_" : "Rotation_") +
    encodeURIComponent(c.slug) +
    ".json"
  );
}
/** Only the lineup, ranks and supported modes carry over. The field times
 * describe another simulator's rotations and never override user timings. */
export function prepareClockTeam(c: TeamClock, pool: readonly UserBuild[]) {
  const members = c.members;
  const loop = [...new Set(c.loopOrder ?? [2, 1, 0])];
  if (loop.length !== 3 || members.length !== 3) return;
  const order = loop.map((i) => members[i].id) as [string, string, string];
  const variants = Object.fromEntries(
    members.map((m, i) => {
      const available = rotationScenariosFor(m.id, m.sequence);
      const prefer: Record<string, string> = {
        aemeath:
          m.mode === "Fusion Burst"
            ? "aemeath-fusion-theoretical-v1"
            : "aemeath-tune-theoretical-v1",
        denia:
          m.mode === "Fusion Burst"
            ? "denia-fusion-burst"
            : "denia-tune-strain",
        lucilla: m.mode === "Echo" ? "script-lucilla-echo" : "script-lucilla",
        lynae:
          m.mode === "Tune Strain" ? "lynae-tune-strain" : "lynae-tune-rupture",
        phoebe:
          m.mode === "Confession"
            ? "script-phoebe-confession"
            : "script-phoebe",
        iuno: i === 0 ? "iuno-main-dps" : "iuno-hybrid",
        hiyuki: "hiyuki-loop",
        jinhsi: "jinhsi-loop",
        phrolova: "phrolova-loop-boss",
        shorekeeper: "shorekeeper-loop",
        mornye: "mornye-loop",
      };
      return [
        m.id,
        available.find((s) => s.id === prefer[m.id])?.id ?? available[0]?.id,
      ];
    }),
  );
  const plan: TeamExample = { id: c.slug, focus: "", members: order, variants };
  const prepared = prepareExample(plan, pool);
  if (!prepared) return;
  const draft = prepared.draft;
  const ids = draft.actorIds;
  draft.sequencesByActorId = Object.fromEntries(
    order.map((id, i) => [
      ids[i],
      members.find((m) => m.id === id)!.sequence as Sequence,
    ]),
  );
  draft.scenariosByActorId = Object.fromEntries(
    order.map((id, i) => [ids[i], variants[id]]),
  );
  return prepared;
}
