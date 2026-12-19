// Round bows2 (docs/phases/bows2.md), the guard for the future: the owner's word of 2026-12-05 (his question 84) that every drill
// really spawns real mobs, a wither skeleton with its sword, a skeleton with its bow. No server: the sources are read. It fails for
// - a summon of a kind of SPAWN_WEAPONS (skeleton, stray, bogged, parched, wither skeleton, pillager, vindicator, piglin, piglin
//   brute, zombified piglin), or of a kind in a variable, that does not go through summonArmed (which gives the hand and reads it
//   back from the server), unless it is listed below as bare on purpose, with its reason;
// - a summon that names a weapon in its main hand (a drowned's trident, a zombie's sword) and does not go through summonArmed;
// - a weapon given by `item replace ... weapon.mainhand` to a mob that is not read back by proveHands within the next lines;
// - the old `HandItems` (read no more since 1.21.5: 13r's crossbow piglins held nothing);
// - a spawner's SpawnData of such a kind with more than its id (the spawner then skips the spawn's equipment too), and such a
//   kind as a passenger without its hand.
// Scanned: every .ts under src and every .ts/.mjs under tools (drills, series, the arena, the eval scenarios, test helpers
// anywhere), comment lines not.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";
import { SPAWN_WEAPONS } from "./spawnHand";

const ROOT = join(__dirname, "..", "..", "..");

/** Summons of a guarded kind (or a kind in a variable, "variable") that stay out of summonArmed on purpose: file, kind, how many, why. */
const BARE_ON_PURPOSE: Array<{ file: string; kind: string; count: number; why: string }> = [
  {
    file: "src/body/spawnHand.itest.ts",
    kind: "variable",
    count: 2,
    why: "the helper's own measure: bows1's bare arms (hands, shots, the wither approach: the NBT without a hand on purpose, read at the client) and bows2's proof that a bare summon fails the reading back"
  },
  {
    file: "src/body/huntedOut24d.itest.ts",
    kind: "variable",
    count: 1,
    why: "24d's prey: the cows, sheep, pigs, a chicken and rabbits z24a's world held at its end (PREY), summoned where they were; none of them a kind that holds a weapon"
  },
  {
    file: "src/body/onLand24d2.itest.ts",
    kind: "variable",
    count: 1,
    why: "24d2's prey: the cows, sheep, pigs, chickens and rabbits z24a's and z23d's worlds held at their end (PREY24A, PREY23D), summoned where they were; none of them a kind that holds a weapon"
  },
  {
    file: "src/body/crosshair.itest.ts",
    kind: "variable",
    count: 1,
    why: "xh1's target behind grass and flowers: a chicken, a pig or a cow standing still (NoAI), struck through the plants or not; none of them a kind that holds a weapon"
  },
  {
    file: "src/body/fightLook.itest.ts",
    kind: "variable",
    count: 1,
    why: "xh2's fights: a husk that walks at the bot and a pig that flees, struck with a wooden sword; neither a kind that holds a weapon"
  },
  {
    file: "src/body/snow1.itest.ts",
    kind: "variable",
    count: 1,
    why: "snow1's target in and beside powder snow: a pig standing still (NoAI), struck through the snow or not; not a kind that holds a weapon"
  }
];

/** The files the guard itself must not read as drills: the helper and its tests (their summon strings are fixtures). */
const SELF = new Set(["src/body/testing/spawnHand.ts", "src/body/testing/spawnHand.test.ts", "src/body/testing/spawnHandGuard.test.ts"]);

const GUARDED = new Set(Object.keys(SPAWN_WEAPONS));
const KINDS = [...GUARDED].join("|");
const WEAPON = String.raw`(?:bow|crossbow|trident|[a-z]+_sword|[a-z]+_axe|[a-z]+_spear)`;
const SUMMON = /\bsummon\s+minecraft:([a-z_]+|\$\{[^}]*\})/g;
const NAMED_WEAPON = new RegExp(String.raw`mainhand\s*:\s*\{\s*id\s*:\s*\\?"minecraft:${WEAPON}\\?"`);
const REPLACED = /item replace entity\s+(@e\[[^\]]*\])\s+weapon\.mainhand with\s+(\$\{[^}]*\}|[^\s`"')]+)/;
const SPAWNER = new RegExp(String.raw`SpawnData\s*:\s*\{\s*entity\s*:\s*\{\s*id\s*:\s*\\?"minecraft:(${KINDS})\\?"([^}]*)\}`, "g");
const PASSENGER = new RegExp(String.raw`id\s*:\s*\\?"minecraft:(${KINDS})\\?"`);

function filesUnder(dir: string, ends: string[]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...filesUnder(path, ends));
    else if (ends.some((e) => entry.name.endsWith(e))) out.push(path);
  }
  return out;
}

const comment = (line: string): boolean => /^\s*(\/\/|\*|\/\*)/.test(line);

interface Scan {
  /** "file:line what" of each rule broken but the bare summons. */
  findings: string[];
  /** The summons out of summonArmed, by "file|kind" ("variable" for a kind in a variable): their lines. */
  bare: Map<string, number[]>;
  summons: number;
  guarded: number;
}

/** The rules of the header over one file's text. */
function scanText(file: string, text: string, into: Scan = { findings: [], bare: new Map(), summons: 0, guarded: 0 }): Scan {
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    if (comment(line)) return;
    const at = (what: string): void => void into.findings.push(`${file}:${i + 1} ${what}: ${line.trim().slice(0, 160)}`);
    const through = lines.slice(Math.max(0, i - 2), i + 1).join("\n").includes("summonArmed(");
    for (const m of line.matchAll(SUMMON)) {
      into.summons++;
      const variable = m[1].startsWith("${");
      const kind = variable ? "variable" : m[1];
      const weapon = NAMED_WEAPON.test(line);
      if (!variable && !GUARDED.has(kind) && !weapon) continue;
      into.guarded++;
      if (through) continue;
      if (!variable && !GUARDED.has(kind)) {
        at(`a ${kind} summoned with a weapon named, not through summonArmed (its hand not read back)`);
        continue;
      }
      const key = `${file}|${kind}`;
      into.bare.set(key, [...(into.bare.get(key) ?? []), i + 1]);
    }
    if (/\bHandItems\b/.test(line)) at("HandItems (read no more since 1.21.5: the mob holds nothing; use equipment:{mainhand:...})");
    const replaced = REPLACED.exec(line);
    if (replaced && replaced[2] !== "minecraft:air" && !lines.slice(i, i + 4).join("\n").includes("proveHands(")) {
      at("a weapon given by item replace and not read back (proveHands)");
    }
    for (const m of line.matchAll(SPAWNER)) if (m[2].trim() !== "") at(`a spawner of ${m[1]} with more than its id: its mobs get no spawn equipment`);
    if (/Passengers/.test(line) && PASSENGER.test(line) && !/mainhand/.test(line)) at("a passenger of a kind that must hold its weapon, without its hand");
  });
  return into;
}

/** Every file of src and tools through scanText. */
function scanAll(): Scan & { files: number } {
  const files = [...filesUnder(join(ROOT, "src"), [".ts"]), ...filesUnder(join(ROOT, "tools"), [".ts", ".mjs"])];
  const out: Scan = { findings: [], bare: new Map(), summons: 0, guarded: 0 };
  let read = 0;
  for (const path of files) {
    const file = relative(ROOT, path).replaceAll("\\", "/");
    if (SELF.has(file)) continue;
    const text = readFileSync(path, "utf8");
    if (!/summon|HandItems|weapon\.mainhand|SpawnData/.test(text)) continue;
    read++;
    scanText(file, text, out);
  }
  return { ...out, files: read };
}

/** The problems: the findings, and the bare summons against BARE_ON_PURPOSE. */
function problemsOf(s: Scan, list = BARE_ON_PURPOSE): string[] {
  const listed = new Map(list.map((b) => [`${b.file}|${b.kind}`, b]));
  const problems = [...s.findings];
  for (const [key, at] of s.bare) {
    const [file, kind] = key.split("|");
    const entry = listed.get(key);
    const what = kind === "variable" ? "a kind in a variable" : `a ${kind}`;
    if (!entry) problems.push(`${file}:${at.join(",")} a summon of ${what} not through summonArmed (its hand neither given nor read back); bare on purpose: list it in BARE_ON_PURPOSE with its reason`);
    else if (entry.count !== at.length) problems.push(`${file}:${at.join(",")} ${at.length} bare summons of ${what}, BARE_ON_PURPOSE lists ${entry.count}`);
  }
  for (const b of list) if (!s.bare.has(`${b.file}|${b.kind}`)) problems.push(`${b.file}: BARE_ON_PURPOSE lists ${b.count} bare summons of ${b.kind}, none found: take it off the list`);
  return problems;
}

test("bows2 guard: every summon of a mob that must hold its weapon goes through summonArmed, or is listed bare on purpose with its reason", (t) => {
  const s = scanAll();
  t.diagnostic(`${s.summons} summons in ${s.files} files read, ${s.guarded} of a guarded kind, a kind in a variable or a weapon named`);
  for (const b of BARE_ON_PURPOSE) assert.ok(b.why.length > 20, `${b.file}: a reason`);
  assert.deepEqual(problemsOf(s), []);
});

test("bows2 guard: the rules catch what they are for, and pass the drills' own ways", () => {
  const planted = [
    "await h.run(`summon minecraft:skeleton ${p.x} ${p.y} ${p.z} {NoAI:1b}`);",
    "await nether(`summon minecraft:wither_skeleton 1 2 3`);",
    "await ow(`summon minecraft:${kind} 1 2 3 {PersistenceRequired:1b}`);",
    'await ow(`summon minecraft:piglin 1 2 3 {HandItems:[{id:"minecraft:crossbow",count:1},{}]}`);',
    'await ow(`summon minecraft:drowned 1 2 3 {equipment:{mainhand:{id:"minecraft:trident",count:1}}}`);',
    "await ow(`item replace entity @e[tag=${tag},limit=1] weapon.mainhand with minecraft:bow`);",
    'await nether(`setblock 1 2 3 minecraft:spawner{SpawnData:{entity:{id:"minecraft:skeleton",NoAI:1b}}}`);',
    'await ow(`summon minecraft:spider 1 2 3 {Passengers:[{id:"minecraft:skeleton"}]}`);'
  ].join("\n");
  const bad = scanText("planted.itest.ts", planted);
  assert.deepEqual([...bad.bare.entries()], [["planted.itest.ts|skeleton", [1]], ["planted.itest.ts|wither_skeleton", [2]], ["planted.itest.ts|variable", [3]], ["planted.itest.ts|piglin", [4]]]);
  assert.equal(bad.findings.length, 5, bad.findings.join("\n"));
  assert.match(bad.findings.join("\n"), /:4 HandItems/);
  assert.match(bad.findings.join("\n"), /:5 a drowned summoned with a weapon named/);
  assert.match(bad.findings.join("\n"), /:6 a weapon given by item replace/);
  assert.match(bad.findings.join("\n"), /:7 a spawner of skeleton with more than its id/);
  assert.match(bad.findings.join("\n"), /:8 a passenger/);
  assert.equal(problemsOf(bad, []).length, 9);
  const good = [
    "await summonArmed(h.run, `summon minecraft:skeleton ${p.x} ${p.y} ${p.z} {NoAI:1b}`);",
    "const out = await summonArmed(",
    "  nether,",
    "  `summon minecraft:${kind} 1 2 3`",
    ");",
    "await ow(`summon minecraft:zombie 1 2 3 {NoAI:1b}`);",
    "await ow(`summon minecraft:drowned 1 2 3 {IsBaby:0b}`);",
    "await ow(`item replace entity @e[tag=${tag},limit=1] weapon.mainhand with ${trident ? \"minecraft:trident\" : \"minecraft:air\"}`);",
    "if (trident) await proveHands(ow, `@e[tag=${tag}]`, \"trident\");",
    "await ow(`item replace entity @e[tag=d] weapon.mainhand with minecraft:air`);",
    "await arena.cmd(\"item replace entity {bot} weapon.mainhand with minecraft:iron_sword\");",
    'await nether(`setblock 1 2 3 minecraft:spawner{SpawnData:{entity:{id:"minecraft:skeleton"}},Delay:0s}`);',
    "// await h.run(`summon minecraft:skeleton 1 2 3 {NoAI:1b}`); in a comment",
    "log(`summon ${kind} ${name}: ${out}`);"
  ].join("\n");
  const fine = scanText("good.itest.ts", good);
  assert.deepEqual(problemsOf(fine, []), []);
  assert.equal(fine.summons, 4);
});
