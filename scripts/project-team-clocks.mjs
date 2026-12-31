/** Offline numerical timing projection. Pass the root of wuwa-calc-data
 * at the revision linked in the app. No expressions are imported. */
import { readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { join } from "node:path";
const dir = process.argv[2];
assert(dir, "Supply a local wuwa-calc-data checkout");
const read = (file) =>
  JSON.parse(readFileSync(join(dir, "data", file), "utf8"));
const profiles = read("db_characters.json");
const rows = read("character_results/index.json");
const catalog = new Set(
  JSON.parse(readFileSync("src/data/combat-audit.json", "utf8")).rows.map(
    (r) => r.owner,
  ),
);
const id = (name) =>
  name === "Luuk"
    ? "luuk-herssen"
    : name.replace(/[()]/g, "").toLowerCase().replaceAll(" ", "-");
function seconds(v) {
  assert(Number.isFinite(v) && v >= 0 && v < 600);
  return Number(v.toFixed(5));
}
function clock(part, names) {
  const field = names.map((n) => seconds(part.fieldTime[n] ?? 0));
  const wait = seconds(part.waitTime),
    total = seconds(part.duration);
  assert(
    total > 0 &&
      Math.abs(total - field.reduce((p, x) => p + x, wait)) < 0.00005,
  );
  return { total, wait, field };
}
const clocks = [];
for (const row of rows) {
  const names = row.characters;
  if (names.length !== 3 || !names.every((n) => catalog.has(id(n)))) continue;
  const slug = row.id.match(/^Results_([a-zA-Z0-9+_().-]+)\.json$/)?.[1];
  assert(slug && row.rotationFile === "Rotation_" + slug + ".json");
  const result = read("character_results/results/" + row.id);
  assert(row.hash === result.hash && result.format === 2);
  if (result.results.issues.errors.length || row.tags.includes("legacy"))
    continue;
  const script = read("character_results/rotations/" + row.rotationFile);
  assert(
    row.hash === script.hash &&
      script.settings.startEnergy &&
      !script.settings.startConcerto,
  );
  assert(result.enemy.level === 100 && result.enemy.res === 20);
  assert(
    result.team.every(
      (m, i) =>
        m.character === names[i] &&
        m.sequence === row.sequences[i] &&
        m.rank === 1,
    ),
  );
  assert(["default", "optimized"].includes(row.rotationType));
  const lines = script.rotation.filter((x) => x.action && x.unit);
  assert(lines.every((x) => names.includes(x.unit)));
  const marker = lines.findIndex((x) => x.loopStartOverride);
  const order = (lines) =>
    lines
      .filter((x, i) => x.unit !== lines[i - 1]?.unit)
      .map((x) => names.indexOf(x.unit));
  const members = result.team.map((m) => {
    const char = id(m.character);
    const sequence = m.sequence;
    assert(Number.isInteger(sequence) && sequence >= 0 && sequence <= 6);
    const mode =
      m.mode === "None" ? undefined : profiles[m.character][m.mode + "Name"];
    assert(m.mode === "None" || mode);
    const confession =
      char === "phoebe" &&
      lines.some((x) => x.unit === "Phoebe" && x.action.includes("Confession"));
    return {
      id: char,
      sequence,
      mode: confession ? "Confession" : mode,
      weapon: m.weapon,
      echo: m.mainEcho,
    };
  });
  const c = result.results.contribution;
  clocks.push({
    slug,
    author: result.author,
    type: row.rotationType,
    warnings: result.results.issues.warnings.length,
    members,
    opening: clock(c.opener, names),
    first: clock(c.firstLoop, names),
    avg: clock(c.avgLoop, names),
    ...(marker > 0
      ? {
          startOrder: order(lines.slice(0, marker)),
          loopOrder: order(lines.slice(marker)),
        }
      : {}),
  });
}
assert.equal(clocks.length, 96);
writeFileSync(
  "src/data/team-clocks.json",
  "[\n" + clocks.map((v) => "  " + JSON.stringify(v)).join(",\n") + "\n]\n",
);
console.log({
  references: clocks.length,
  trios: new Set(
    clocks.map((c) =>
      c.members
        .map((m) => m.id)
        .sort()
        .join("/"),
    ),
  ).size,
  experimental: clocks.filter((c) => c.warnings > 0).length,
});
