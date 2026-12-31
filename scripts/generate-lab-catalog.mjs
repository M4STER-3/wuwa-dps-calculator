/**
 * Compile the extended calculator from the already promoted Release catalog.
 * No network, evaluation, HTML or text-to-rule conversion. Only exact rows
 * selected in the local recipe registry are allowed to become damage actions.
 * Descriptions are stored separately and rendered only as text in the guide.
 */
import {
  lstat,
  readFile,
  mkdir,
  writeFile,
  rename,
  realpath,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = await realpath(fileURLToPath(new URL("../", import.meta.url)));
const assert = (ok, message) => {
  if (!ok) throw new Error("lab-catalog: " + message);
};
async function safe(name, allowMissing = false) {
  const pieces = name.split("/");
  let current = root;
  for (const [i, piece] of pieces.entries()) {
    assert(piece && piece !== ".." && !piece.includes("\\"), "invalid path");
    current = path.join(current, piece);
    const item = await lstat(current).catch((e) => {
      if (allowMissing && e.code === "ENOENT" && i === pieces.length - 1)
        return null;
      throw e;
    });
    if (item)
      assert(
        !item.isSymbolicLink() &&
          (i === pieces.length - 1 ? item.isFile() : item.isDirectory()),
        "unexpected entry " + name,
      );
  }
  return current;
}
async function load(file, limit) {
  const source = await safe(file);
  assert((await lstat(source)).size <= limit, "oversized " + file);
  return JSON.parse(await readFile(source, "utf8"));
}
async function emit(file, data, limit) {
  const out = await safe(file, true),
    tmp = await safe(file + ".tmp-" + process.pid, true);
  const value = JSON.stringify(data);
  assert(Buffer.byteLength(value) <= limit, "oversized output");
  await writeFile(tmp, value, { flag: "wx", mode: 0o600 });
  await rename(tmp, out);
}
const text = (v, max = 180) => {
  assert(
    typeof v === "string" &&
      v.length <= max &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v),
    "invalid text " + String(v).slice(0, 40),
  );
  return v;
};
const desc = (v) =>
  text(v ?? "", 40000)
    .replace(/\r/g, "")
    .trim();
const db = await load(
  "public/data/wuwa/game-database-v1.json",
  8 * 1024 * 1024,
);
const assets = await load(
  "public/data/wuwa/ui-asset-projection-v1.json",
  2 * 1024 * 1024,
);
const registry = await load("src/data/experimental-rotations.json", 150000);
// Bind each spend to a reviewed activation and check its cost at every level.
const energy = await load("src/data/energy-profiles.json", 96000);
for (const [slug, { attr, cost, action }] of Object.entries(energy.charges)) {
  const match = db.characters.find(
    (c) =>
      c.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") === slug,
  );
  const rows = match?.skills
    .flatMap((s) => s.sourceParameters.attributes ?? [])
    .filter((a) => a.sourceAttributeId === attr);
  assert(
    rows?.length === 1 &&
      /Resonance (Energy )?Cost/.test(rows[0].name) &&
      rows[0].values.length > 0 &&
      rows[0].values.every((v) => Number(v) === cost) &&
      cost > 0 &&
      cost <= 1000 &&
      typeof action === "string",
    "unverified Liberation cost " + slug,
  );
}
for (const [id, [value, concerto, source]] of Object.entries(energy.yields)) {
  assert(
    [value, concerto].every((v) => Number.isFinite(v) && v >= 0 && v <= 100) &&
      ["sim", "lab", "raw", "game", "mixed", "iris"].includes(source),
    "invalid gain " + id,
  );
}
// Cooldowns begin only on the initiating skill, not on all its damage rows.
const cooldowns = await load("src/data/skill-cooldowns.json", 64000);
for (const [slug, entries] of Object.entries(cooldowns)) {
  const match = db.characters.find(
    (c) =>
      c.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") === slug,
  );
  assert(match && Array.isArray(entries), "unknown cooldown owner " + slug);
  for (const [code, id, seconds] of entries) {
    const attrs = match.skills
      .flatMap((s) => s.sourceParameters.attributes ?? [])
      .filter((a) => a.sourceAttributeId === id);
    assert(
      attrs.length === 1 &&
        attrs[0].name.includes("Cooldown") &&
        attrs[0].values.length > 0 &&
        attrs[0].values.every((v) => Number(v) === seconds) &&
        seconds > 0 &&
        seconds < 300,
      "unverified cooldown " + slug + " " + code,
    );
  }
}
assert(
  db.manifest?.schemaVersion === 1 &&
    db.manifest.dataset === "Release" &&
    db.manifest.sourceProvider === "encore",
  "unexpected source",
);
const keys = new Set();
function sourceId(entity) {
  const id = entity.externalIds.wuwa;
  assert(
    /^\d{1,20}$/.test(id) && !keys.has(entity.kind + id),
    "invalid or duplicate source ID",
  );
  keys.add(entity.kind + id);
  return id;
}
const imgMap = new Map(
  assets.entries.map((e) => [e.category + "-" + e.id, e.assets]),
);
function image(category, id, roles) {
  const rows = imgMap.get(category + "-" + id);
  for (const role of roles) {
    const found = rows?.find((x) => x.role === role)?.path;
    if (!found) continue;
    assert(
      /^\/assets\/wuwa\/objects\/[a-f0-9]{64}\.(?:webp|png|jpg)$/.test(found),
      "invalid image",
    );
    return found;
  }
}
const skillType = {
  "Normal Attack": "basicAttack",
  "Resonance Skill": "resonanceSkill",
  "Resonance Liberation": "resonanceLiberation",
  "Intro Skill": "introSkill",
  "Forte Circuit": "forteCircuit",
};
const types = Object.values(skillType)
  .filter((t) => t !== "forteCircuit")
  .concat("heavyAttack", "echoSkill");
const basis = ["attack", "hp", "defense"];
const categories = ["sword", "broadblade", "pistols", "gauntlets", "rectifier"];
const elements = ["aero", "fusion", "glacio", "spectro", "havoc", "electro"];
const tables = [],
  lookup = new Map();
function progression(p) {
  assert(
    p.interpolation === "none" && p.points.length <= 100,
    "invalid progression",
  );
  const arr = [];
  for (let level = 1; level <= 90; level++) {
    // At an ascension boundary the in-game level is ambiguous. Our build
    // control explicitly uses the post-ascension point by default.
    const rows = p.points.filter((r) => r.level === level);
    const point =
      rows.length === 1
        ? rows[0]
        : rows.length === 2
          ? rows.find((r) => r.ascended === true)
          : null;
    assert(
      point &&
        Number.isFinite(point.value) &&
        point.value >= 0 &&
        point.value <= 1e6,
      "missing exact level " + level,
    );
    arr.push(point.value);
  }
  const key = arr.join(",");
  if (!lookup.has(key)) {
    lookup.set(key, tables.length);
    tables.push(arr);
  }
  return lookup.get(key);
}
function values(a) {
  assert(
    Array.isArray(a?.values) && a.values.length >= 10,
    "missing levels " + a?.sourceAttributeId,
  );
  return a.values.slice(0, 10).map((v) => text(v, 280));
}
function damage(a) {
  const levels = values(a).map((v) =>
    v.split("+").map((part) => {
      const m = /^(\d+(?:\.\d+)?)%(?:\*(\d+))?$/.exec(part);
      assert(m, "unrecognized coefficient " + a.sourceAttributeId);
      const pct = Number(m[1]),
        hits = Number(m[2] ?? 1);
      assert(
        pct > 0 &&
          pct < 1e5 &&
          Number.isInteger(hits) &&
          hits > 0 &&
          hits <= 100,
        "invalid multiplier",
      );
      return [pct, hits];
    }),
  );
  const counts = levels[0].map((g) => g[1]);
  assert(
    levels.every(
      (groups) =>
        groups.length === counts.length &&
        groups.every((g, i) => g[1] === counts[i]),
    ),
    "hit pattern changed",
  );
  return [counts, ...levels.map((groups) => groups.map((g) => g[0]))];
}
const w = {},
  c = {},
  extra = {},
  guide = {
    release: db.manifest.sourceImportedAt,
    characters: [],
    weapons: [],
    echoes: [],
    sets: [],
  };
for (const weapon of db.weapons) {
  const id = sourceId(weapon);
  const stat = weapon.baseStats.secondaryStat;
  const type = weapon.type.toLowerCase();
  assert(
    categories.includes(type) && [1, 2, 3, 4, 5].includes(weapon.rarity),
    "weapon category",
  );
  const statId = {
    ATK: "attack",
    HP: "hp",
    DEF: "defense",
    "Crit. Rate": "critRate",
    "Crit. DMG": "critDamage",
    "Energy Regen": "energyRegen",
  }[stat.stat];
  assert(
    stat.unit === "percentage-points" &&
      Object.hasOwn(
        {
          attack: 1,
          hp: 1,
          defense: 1,
          critRate: 1,
          critDamage: 1,
          energyRegen: 1,
        },
        statId,
      ),
    "invalid stat channel",
  );
  const icon = image("weapons", id, ["list-icon", "detail-icon"]);
  w[id] = {
    name: text(weapon.name),
    type,
    rarity: weapon.rarity,
    attack: progression(weapon.baseStats.attack),
    stat: statId,
    secondary: progression(stat.progression),
    icon,
  };
  guide.weapons.push({
    id,
    name: weapon.name,
    icon,
    type,
    rarity: weapon.rarity,
    stat: stat.stat,
    attack: tables[w[id].attack][89],
    amount: tables[w[id].secondary][89],
    passive: text(weapon.passive?.name ?? ""),
    description: desc(weapon.passive?.description),
  });
}
for (const character of db.characters) {
  const id = sourceId(character);
  const type = character.weaponType.toLowerCase(),
    element = character.element.toLowerCase();
  assert(
    categories.includes(type) &&
      elements.includes(element) &&
      [4, 5].includes(character.rarity),
    "character category",
  );
  const icon = image("characters", id, [
      "list-roleheadicon",
      "detail-roleheadicon",
    ]),
    // A generic Jiyan stand-in is shared by eleven source records.
    // 1309 uses that same asset even for its portrait role. Ignore the
    // placeholder and keep Cantarella's existing head-only preference.
    portrait = image("characters", id, ["detail-roleportrait"]),
    art =
      id === "1607" ||
      portrait?.includes(
        "/2f051217acea3c231a964e95210e9071f0626b5a8713749144fdda042875b910.",
      )
        ? undefined
        : portrait;
  assert(icon, "character icon " + id);
  const sequences = character.sequences.map((q) => ({
    sequence: q.sequence,
    name: text(q.name),
    description: desc(q.description),
  }));
  assert(
    sequences.length === 6 && sequences.every((s, i) => s.sequence === i + 1),
    "incorrect sequence data",
  );
  c[id] = {
    name: text(character.name),
    type,
    element,
    rarity: character.rarity,
    hp: progression(character.stats.hp),
    attack: progression(character.stats.attack),
    defense: progression(character.stats.defense),
    icon,
    art,
  };
  const skills = character.skills.map((s, index) => ({
    name: text(s.name),
    type: text(s.sourceParameters.type),
    icon: image("characters", id, ["detail-skills-" + index + "-icon"]),
    description: desc(s.description),
    values: (s.sourceParameters.attributes ?? [])
      .slice(0, 100)
      .map((a) => [
        text(a.name, 350),
        ...Array.from({ length: 10 }, (_, i) => text(a.values?.[i] ?? "", 400)),
      ]),
  }));
  guide.characters.push({
    id,
    name: character.name,
    icon,
    art,
    type,
    element,
    rarity: character.rarity,
    skills,
    sequences,
    base: basis.map((stat) => tables[c[id][stat]][89]),
  });
  const entry = registry.find((row) => row.sourceId === id);
  if (!entry) continue;
  assert(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(entry.id) &&
      !Object.hasOwn(extra, entry.id) &&
      w[entry.weapon]?.type === type,
    "kit identity " + id,
  );
  const attrs = new Map(),
    skillNames = {};
  for (const skill of character.skills) {
    const talent = skillType[skill.sourceParameters.type];
    if (!talent || typeof talent !== "string") continue;
    skillNames[talent] ??= text(skill.name);
    for (const a of skill.sourceParameters.attributes ?? []) {
      const source = text(a.sourceAttributeId);
      if (!/^\d+$/.test(source)) continue;
      const code = Number(source.slice(-3));
      assert(!attrs.has(code), "ambiguous attribute " + id + "/" + code);
      attrs.set(code, { a, talent, skillName: skill.name });
    }
  }
  const actions = [];
  const codes = new Set([
    ...Object.keys(entry.actions),
    ...Object.keys(entry.heals ?? {}),
  ]);
  for (const token of codes) {
    const code = Number(token);
    const info = attrs.get(code);
    assert(info, "missing selected row " + id + "/" + code);
    const { a, talent, skillName } = info;
    const [expected, damageType, scale = "attack"] = entry.actions[token] ?? [];
    assert(
      !damageType ||
        (a.sourceAttributeId === expected &&
          types.includes(damageType) &&
          basis.includes(scale)),
      "unreviewed damage row " + id + "/" + token,
    );
    const heal = entry.heals?.[token];
    let healing;
    if (heal) {
      assert(basis.includes(heal[1]), "unsupported heal stat");
      healing = [
        heal[1],
        values(attrs.get(heal[0])?.a).map((value) => {
          const m = /^(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)%$/.exec(value);
          assert(m, "invalid heal " + value);
          return [Number(m[1]), Number(m[2])];
        }),
      ];
    }
    actions.push({
      code,
      talent,
      name: text(skillName) + " · " + text(a.name, 240),
      damageType,
      scale,
      values: damageType ? damage(a) : undefined,
      healing,
    });
  }
  assert(
    entry.rotation.length > 0 &&
      entry.rotation.length <= 70 &&
      entry.rotation.every((n) => actions.some((a) => a.code === n)),
    "stale rotation " + id,
  );
  extra[entry.id] = {
    id,
    weapon: entry.weapon,
    skillNames,
    sequences,
    actions,
    rotation: entry.rotation,
  };
}
assert(Object.keys(extra).length === registry.length, "incomplete mapping");
const echoCooldowns = {};
const setIcons = new Map();
for (const e of db.echoes) {
  const cd = e.echoSkill?.sourceParameters?.cooldownSeconds;
  assert(
    /^echo:\d+$/.test(e.id) && Number.isFinite(cd) && cd > 0 && cd <= 120,
    "invalid Echo " + e.id,
  );
  echoCooldowns[e.id] = cd;
  const id = sourceId(e);
  // UI assets follow the base Echo identity. The skill source ends in
  // a rarity digit, so it must never be used as the UI icon identifier.
  const baseId = e.id.slice("echo:".length);
  const icon = image("echoes", baseId, ["list-icon", "detail-icon"]);
  assert(icon, "missing Echo icon " + baseId);
  e.sonataSetIds.forEach((setId, index) => {
    const path = image("echoes", baseId, [
      "list-fettergroups-" + index + "-icon",
    ]);
    if (!path) return;
    assert(
      !setIcons.has(setId) || setIcons.get(setId) === path,
      "inconsistent Sonata icons",
    );
    setIcons.set(setId, path);
  });
  guide.echoes.push({
    id,
    catalogId: text(e.id),
    name: text(e.name),
    icon,
    cooldown: cd,
    cost: e.cost,
    sets: e.sonataSetIds.map((s) => text(s)),
    description: desc(e.echoSkill?.description),
  });
}
for (const set of db.sonataSets) {
  guide.sets.push({
    id: text(set.id),
    name: text(set.name),
    icon: setIcons.get(set.id),
    bonuses: set.bonuses.map((b) => ({
      pieces: b.pieces,
      description: desc(b.description),
    })),
  });
}
// Exact per-level support rows. Brant scales in HP per point of Energy
// Regen, the other heroes use a flat amount plus a percentage of one stat.
const supplement = {};
const additional = await load("src/data/additional-talents.json", 25000);
for (const [ownerId, mapping] of Object.entries(additional)) {
  const owner = db.characters.find((c) => c.externalIds.wuwa === ownerId);
  assert(owner, "unresolved talent owner " + ownerId);
  const rows = owner.skills.flatMap((s) =>
    (s.sourceParameters.attributes ?? []).map((a) => [
      a,
      skillType[s.sourceParameters.type],
    ]),
  );
  for (const [key, id] of Object.entries(mapping)) {
    const found = rows.filter(([row]) => row.sourceAttributeId === id);
    assert(
      /^[a-z0-9-]+$/.test(key) &&
        !Object.hasOwn(supplement, key) &&
        found.length === 1 &&
        found[0][1],
      "unexpected supplement " + key,
    );
    supplement[key] = {
      ownerId,
      talent: found[0][1],
      levels: damage(found[0][0]),
    };
  }
}
// Per-level resource coefficients are separate from base action damage.
const effectScales = await load("src/data/effect-scales.json", 64000);
for (const [id, levels] of Object.entries(effectScales)) {
  const found = db.characters
    .flatMap((c) =>
      c.skills.flatMap((s) => s.sourceParameters.attributes ?? []),
    )
    .filter((a) => a.sourceAttributeId === id);
  assert(
    found.length === 1 &&
      Array.isArray(levels) &&
      levels.length === 10 &&
      values(found[0]).every(
        (v, i) =>
          /^\d+(?:\.\d+)?%$/.test(v) && Number(v.slice(0, -1)) === levels[i],
      ),
    "invalid resource scale " + id,
  );
}
const support = {};
for (const id of [
  "1700019",
  "1700021",
  "1700027",
  "1505011",
  "1505015",
  "1505022",
  "1505023",
  "1209014",
  "1209027",
  "1206030",
  "1206028",
  "1206027",
  "1607024",
  "1607025",
  "1410027",
  "1410028",
  "1410029",
  "1410030",
  "1410031",
  "1410033",
  "6500029",
  "6500030",
  "6500031",
  "1110204",
  "1110304",
  "1405033",
  "1405034",
  "1309038",
]) {
  const found = db.characters
    .flatMap((c) =>
      c.skills.flatMap((s) => s.sourceParameters.attributes ?? []),
    )
    .filter((a) => a.sourceAttributeId === id);
  assert(
    found.length === (id === "1309038" ? 2 : 1) &&
      found.every(
        (a) => JSON.stringify(values(a)) === JSON.stringify(values(found[0])),
      ) &&
      /Healing|Shield/.test(found[0].name),
    "unknown support attribute " + id,
  );
  support[id] = values(found[0]).map((value) => {
    const unit = id.startsWith("1206");
    const m = /^(?:(\d+(?:\.\d+)?)\+)?(\d+(?:\.\d+)?)(%?)$/.exec(value);
    assert(
      m && (m[3] === "%") !== unit,
      "invalid support value " + id + " " + value,
    );
    const flat = Number(m[1] ?? 0),
      percent = Number(m[2]) * (unit ? 100 : 1);
    assert(
      Number.isFinite(flat) &&
        flat >= 0 &&
        flat < 1e6 &&
        percent > 0 &&
        percent < 1e5,
      "invalid support scale " + id,
    );
    return [flat, percent];
  });
}
await mkdir(path.join(root, "src/generated"), { recursive: true });
await emit(
  "src/generated/lab-projection.json",
  { tables, c, w, extra, echoCooldowns, support, supplement },
  1_200_000,
);
await emit("public/data/wuwa/lab-guide-v1.json", guide, 2_000_000);
console.log(
  "Lab ·",
  Object.keys(c).length,
  "character records,",
  Object.keys(w).length,
  "weapons,",
  registry.length,
  "additional kits,",
  Object.values(extra).reduce((n, x) => n + x.actions.length, 0),
  "additional actions.",
);
