/**
 * Reduce the verified runs to the fields used on /audit. This runs offline
 * after lab:audit. No saved builds, measurements or account data are read.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";

const { roster, checks, rotations, trios, sequenceChecks, problems, target } =
  JSON.parse(readFileSync(".tmp/audit-lab.json", "utf8"));
assert.deepEqual(problems, []);
assert.equal(sequenceChecks.animation, checks.length);
assert.equal(sequenceChecks.combat, checks.length);
assert.equal(rotations.length, roster.variants);
assert.equal(new Set(rotations.map((r) => r.resonatorId)).size, roster.actors);
assert.equal(target.level, 90);
assert(
  Object.values(target.elementalResistance).every((value) => value === 0.1),
);
const field = (v, places = 3) => (v == null ? null : Number(v.toFixed(places)));
const gain = (withBuff, without) =>
  without > 0 ? field(100 * (withBuff / without - 1), 3) : null;
const earned = (second, count) => {
  if (second == null) {
    assert.equal(count, null);
    return null;
  }
  assert(Number.isInteger(count) && count >= 0 && count <= 6);
  return count;
};
const compact = rotations.map((r) => {
  const rows = checks
    .filter((c) => c.scenario === r.id)
    .sort((a, b) => a.seq - b.seq);
  assert.equal(rows.length, r.max - r.min + 1, r.id);
  const first = rows[0];
  const group = trios.find((t) => t.id === first.group);
  assert(group);
  const allies = group.members.map((m, i) => ({
    name: m.name,
    sequence: i === first.position - 1 ? null : m.sequence,
  }));
  const cases = rows.map((c, i) => {
    assert(
      c.seq === r.min + i && c.id === r.resonatorId && c.group === group.id,
      r.id,
    );
    assert(
      c.combat > 0 && c.seconds > 0 && c.team >= c.personal && c.solo > 0,
      r.id,
    );
    return {
      s: c.seq,
      solo: field(c.solo, 1),
      time: field(c.combat, 6),
      team: field(c.team, 1),
      duration: field(c.seconds, 6),
      personal: field(c.personal, 1),
      support: gain(c.team, c.withoutSource),
      received: gain(c.personal, c.withoutAllies),
      best: c.top ?? "",
      bestDamage: field(c.topDamage, 1),
      healing: field(c.healing, 1),
      shield: field(c.shields, 1),
      er: field(c.er, 1),
      need: field(c.need, 1),
      assumed: c.assumptions,
      second: field(c.second, 1),
      earned: earned(c.second, c.earned),
      blocked: c.blocked,
      concerto: field(c.concerto, 2),
      handoff: c.assumed ? "Supposé" : (c.via ?? "Concerto"),
      buffs: c.allyBuffs,
      warnings: c.personalWarnings,
    };
  });
  return {
    id: r.id,
    owner: r.resonatorId,
    name: r.name,
    element: r.element,
    label: r.variant,
    model: r.buildId,
    level: r.level,
    weapon: r.weapon,
    rank: r.rank,
    echo: r.echo ?? "",
    group: group.id,
    allies,
    position: first.position,
    durations: r.durations,
    casts: r.casts,
    known: r.impacts,
    hits: r.hits,
    actions: r.entries.map((x) => x.name),
    cases,
  };
});
assert.equal(
  compact.reduce((s, r) => s + r.cases.length, 0),
  checks.length,
);
const prepped = (t) => t.finished;
const prepared = trios.filter((t) => prepped(t).initialEarned === 6);
const adjusted = trios.filter(
  (t) =>
    prepped(t).afterSecond &&
    prepped(t).firstRelays.earned === 3 &&
    prepped(t).secondRelays.earned === 3,
);
const summary = {
  roster,
  tests: checks.length,
  teams: trios.length,
  paid: trios.filter((t) => t.second).length,
  earned: trios.filter((t) => t.earned === 6).length,
  prepared: prepared.length,
  adjusted: adjusted.length,
};
const replay = (run) => ({
  initial: field(run.second),
  initialEarned: earned(run.second, run.initialEarned),
  sustained: field(run.afterSecond),
  first: field(run.afterDamage / run.afterSeconds),
  duration: field(run.afterSeconds),
  wait: field(run.wait),
  relays: run.firstRelays.earned + run.secondRelays.earned,
  changes: run.members.reduce((n, m) => n + m.changes.length, 0),
  members: run.members.map((m) => ({
    name: m.name,
    extra: m.actions,
    added: field(m.added),
    er: field(m.projected, 2),
    pieces: m.changes.map((c) => c.position),
  })),
});
const groups = trios.map((t) => ({
  id: t.id,
  order: t.order,
  original: field(t.second),
  originalEarned: earned(t.second, t.earned),
  firstAssumed: t.assumes,
  blocked: t.blocked,
  minimal: replay(t.minimal),
  finished: replay(t.finished),
}));
assert(
  groups.every(
    (t) =>
      t.order.length === 3 &&
      t.minimal.members.length === 3 &&
      t.finished.members.length === 3,
  ),
);
const json = JSON.stringify;
const output =
  '{\n  "summary": ' +
  json(summary) +
  ',\n  "groups": [\n' +
  groups.map((r) => "    " + json(r)).join(",\n") +
  "\n  ]" +
  ',\n  "rows": [\n' +
  compact.map((r) => "    " + json(r)).join(",\n") +
  "\n  ]\n}\n";
assert(output.length < 800_000);
writeFileSync("src/data/combat-audit.json", output);
console.log("Audit publié localement", summary);
