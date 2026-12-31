import { it, expect } from "vitest";
import { samples } from "@/features/lab/samples";
import { compareTeamSequences } from "./team-sequences";
import { prepareTeam } from "./team-lab";
import { DEFAULT_LAB_TARGET } from "./personal-dps-lab";
import type { TeamRotationDraft } from "./team-rotation-builder";
function scenario(ids: string[]) {
  const builds = ids.map((id) => ({
    ...samples.find((s) => s.resonatorId === id)!,
    sequence: 0 as const,
  }));
  const draft: TeamRotationDraft = {
    version: 1,
    actorIds: ids,
    selectedBuildIds: builds.map((b) => b.id),
    steps: [],
    startingActorId: ids[0],
  };
  return { builds, draft };
}
it("separates support and personal DPS without rewriting builds or borrowing a measured end state", () => {
  const { builds, draft } = scenario(["shorekeeper", "iuno", "augusta"]);
  const comparisons = compareTeamSequences(
    builds,
    { ...draft, observedEnergyByActorId: { shorekeeper: 0 } },
    {},
    DEFAULT_LAB_TARGET,
    "shorekeeper",
  );
  expect(comparisons).toHaveLength(7);
  expect(comparisons[2].allies).toBeGreaterThan(comparisons[1].allies!);
  for (const row of comparisons)
    expect(row.self! + row.allies!).toBeCloseTo(row.group!, 6);
  const reversed = prepareTeam(
    [...builds].reverse(),
    { ...draft, sequencesByActorId: { shorekeeper: 2, augusta: 6 } },
    {},
  );
  expect(reversed.actors.map((x) => x.build.sequence)).toEqual([6, 0, 2]);
  expect(builds.map((x) => x.sequence)).toEqual([0, 0, 0]);
});
it("does not substitute a different script across a sequence gate", () => {
  const { builds, draft } = scenario(["qiuyuan", "galbrena"]);
  draft.sequencesByActorId = { qiuyuan: 4 };
  const rows = compareTeamSequences(
    builds,
    draft,
    { [builds[0].id]: { scenarioId: "qiuyuan-s3-dps" } },
    DEFAULT_LAB_TARGET,
    "qiuyuan",
  );
  expect(
    rows.slice(0, 3).every((x) => x.error === "Variante indisponible"),
  ).toBe(true);
  expect(rows[3].self).toBeGreaterThan(0);
});
