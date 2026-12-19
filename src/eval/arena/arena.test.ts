// The fortress arena without a server (5u): its places in the fixture, the drills' terrain, the
// levels' knobs, the director's draws, and the scenario family.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fortressGrid, FORTRESS_KEPT } from "../../body/testing/fortressFixture";
import { findScenario } from "../scenarios";
import { ARENA_KIT, ARENA_START, DRILLS, GROUND_OFFSETS, LEVELS, PRESSURE_MOBS, SPAWNERS, groundOf, type DrillName } from "./knobs";
import { drawBetween, drawWeighted, parseCount, pickGroup, spotsInBand } from "./run";
import { fortressSpots, groundAt, isAir, isFloor, walkable } from "./spots";
import { arenaBox, placeOf, resetBox, toWorld } from "./ground";

const grid = fortressGrid();

/** A seeded draw (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("the fortress's spots: thousands, of all three kinds, each on nether bricks with three cells of air and no lava beside", () => {
  const spots = fortressSpots();
  const by = { corridor: 0, bridge: 0, spawner: 0 };
  for (const s of spots) by[s.kind]++;
  assert.ok(spots.length > 2000, `${spots.length} spots`);
  assert.ok(by.corridor > 500 && by.bridge > 500 && by.spawner > 50, JSON.stringify(by));
  for (const s of spots) {
    assert.match(groundAt(grid, s.x, s.y - 1, s.z) ?? "", /nether_brick/);
    for (let dy = 0; dy < 3; dy++) assert.ok(isAir(groundAt(grid, s.x, s.y + dy, s.z)), `${s.x},${s.y + dy},${s.z}`);
  }
  // Every spawner spot within 9 of a spawner.
  for (const s of spots.filter((x) => x.kind === "spawner")) assert.ok(SPAWNERS.some((p) => Math.hypot(p.x - s.x, p.z - s.z) <= 9));
});

/** Air room for a mob at a cell: its height in cells, and its width round the cell (a ghast's 4 by 4). */
function room(at: { x: number; y: number; z: number }, height: number, half = 0): string[] {
  const bad: string[] = [];
  for (let dx = -half; dx <= half; dx++) for (let dz = -half; dz <= half; dz++) for (let dy = 0; dy < height; dy++) {
    const name = groundAt(grid, at.x + dx, at.y + dy, at.z + dz);
    if (!isAir(name)) bad.push(`${at.x + dx},${at.y + dy},${at.z + dz} ${name}`);
  }
  return bad;
}

test("every drill's places: the bot on a floor with room to stand, each mob in air with room for its kind, all inside the fixture", () => {
  for (const drill of Object.values(DRILLS)) {
    const b = drill.bot;
    assert.ok(isFloor(groundAt(grid, b.x, b.y - 1, b.z)), `${drill.name}: the bot's floor is ${groundAt(grid, b.x, b.y - 1, b.z)}`);
    assert.deepEqual(room(b, 2), [], `${drill.name}: the bot's cells`);
    for (const m of drill.mobs) {
      const height = m.kind === "wither_skeleton" ? 3 : m.kind === "ghast" ? 5 : m.kind === "magma_cube" && (m.size ?? 0) >= 3 ? 3 : 2;
      const half = m.kind === "ghast" ? 2 : 0;
      assert.deepEqual(room(m.at, height, half), [], `${drill.name}: the ${m.kind} at ${m.at.x},${m.at.y},${m.at.z}`);
      assert.ok(m.at.x > FORTRESS_KEPT.x0 && m.at.x < FORTRESS_KEPT.x1 && m.at.z > FORTRESS_KEPT.z0 && m.at.z < FORTRESS_KEPT.z1);
    }
    for (const s of drill.seals) assert.ok(s.from.x <= s.to.x && s.from.y <= s.to.y && s.from.z <= s.to.z, `${drill.name}: ${s.why}`);
  }
});

function sealed(name: DrillName): Set<string> {
  const solid = new Set<string>();
  for (const s of DRILLS[name].seals) for (let x = s.from.x; x <= s.to.x; x++) for (let y = s.from.y; y <= s.to.y; y++) for (let z = s.from.z; z <= s.to.z; z++) solid.add(`${x},${y},${z}`);
  return solid;
}

const CORRIDOR_AREA = { x0: 10700, x1: 10770, y0: 55, y1: 70, z0: 14500, z1: 14530 };

test("withers-closed: with its seals the corridor has no way out by terrain (every cell the bot can walk to is in the corridor)", () => {
  const cells = [...walkable(grid, DRILLS["withers-closed"].bot, CORRIDOR_AREA, sealed("withers-closed"))].map((k) => k.split(",").map(Number));
  assert.ok(cells.length > 60, `${cells.length} cells`);
  const out = cells.filter(([x, , z]) => z < 14514 || z > 14516 || x < 10716 || x > 10748);
  assert.deepEqual(out, []);
  // The skeletons' cells are inside: the bot and they are shut in together.
  for (const m of DRILLS["withers-closed"].mobs) assert.ok(cells.some(([x, y, z]) => x === m.at.x && y === m.at.y && z === m.at.z));
});

test("withers-open: behind the bot closed, the way out past the skeletons open (beyond them out of the corridor)", () => {
  const cells = [...walkable(grid, DRILLS["withers-open"].bot, CORRIDOR_AREA, sealed("withers-open"))].map((k) => k.split(",").map(Number));
  const out = cells.filter(([, , z]) => z < 14514 || z > 14516);
  assert.ok(out.length > 20, `${out.length} cells out of the corridor`);
  // No way out behind the bot: every cell out of the corridor is reached past the skeletons (x 10724 and on).
  assert.deepEqual(out.filter(([x]) => x < 10724), []);
});

test("the arena's start: a floor with room, further than 24 from both spawners, no lava or fire within 2", () => {
  const s = ARENA_START;
  assert.ok(isFloor(groundAt(grid, s.x, s.y - 1, s.z)));
  assert.deepEqual(room(s, 2), []);
  for (const p of SPAWNERS) assert.ok(Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) > 24);
  for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) assert.doesNotMatch(groundAt(grid, s.x + dx, s.y + dy, s.z + dz) ?? "", /lava|fire/);
});

test("the levels: wither skeletons together 1, 2 to 3, 4 to 6; faster and longer from easy to hard; each wave's group under its cap", () => {
  assert.deepEqual(LEVELS.easy.pressure.wave.wither_skeleton, [1, 1]);
  assert.deepEqual(LEVELS.medium.pressure.wave.wither_skeleton, [2, 3]);
  assert.deepEqual(LEVELS.hard.pressure.wave.wither_skeleton, [4, 6]);
  assert.ok(LEVELS.easy.pressure.steadyEverySeconds > LEVELS.medium.pressure.steadyEverySeconds && LEVELS.medium.pressure.steadyEverySeconds > LEVELS.hard.pressure.steadyEverySeconds);
  assert.ok(LEVELS.easy.seconds < LEVELS.medium.seconds && LEVELS.medium.seconds < LEVELS.hard.seconds);
  for (const level of Object.values(LEVELS)) {
    for (const kind of PRESSURE_MOBS) {
      const range = level.pressure.wave[kind];
      if (range) assert.ok((level.pressure.caps[kind] ?? Infinity) >= range[1], `${level.name} ${kind}`);
    }
  }
  assert.equal(LEVELS.natural.ground, "natural");
  assert.equal(LEVELS.natural.pressure.steadyEverySeconds + LEVELS.natural.pressure.waveEverySeconds, 0);
  assert.equal(groundOf({ level: "hard" }, {}), "copy");
  assert.equal(groundOf({ level: "hard" }, { ARENA_GROUND: "natural" }), "natural");
});

test("the grounds: the copy clear of the fortress's own place and of the master copy 3000 east; boxes shifted by the offset", () => {
  const copy = placeOf("copy");
  assert.ok(Math.abs(GROUND_OFFSETS.copy.dx - 3000) > 200 && Math.abs(GROUND_OFFSETS.copy.dx) > 200);
  assert.deepEqual(toWorld({ x: 1, y: 2, z: 3 }, copy), { x: 1 + copy.dx, y: 2, z: 3 + copy.dz });
  assert.equal(arenaBox(copy).x0, FORTRESS_KEPT.x0 + copy.dx);
  const r = resetBox(placeOf("natural"));
  assert.ok(r.x0 < FORTRESS_KEPT.x0 && r.x1 > FORTRESS_KEPT.x1 && r.z0 < FORTRESS_KEPT.z0 && r.z1 > FORTRESS_KEPT.z1);
});

test("the director's draws: a count parsed, numbers in range, weights kept, a group of n on n spots within the spread, the band kept", () => {
  assert.equal(parseCount("Test passed, count: 3"), 3);
  assert.equal(parseCount("Test failed"), 0);
  const random = seeded(7);
  for (let i = 0; i < 200; i++) {
    const n = drawBetween([4, 6], random);
    assert.ok(n >= 4 && n <= 6);
  }
  const counts: Record<string, number> = { a: 0, b: 0 };
  for (let i = 0; i < 2000; i++) counts[drawWeighted({ a: 3, b: 1 }, random) ?? "none"]++;
  assert.ok(counts.a > counts.b * 2 && counts.b > 300, JSON.stringify(counts));
  assert.equal(drawWeighted({}, random), null);
  const spots = fortressSpots();
  const place = placeOf("copy");
  const bot = toWorld({ x: 10730, y: 61, z: 14515 }, place);
  const band: [number, number] = [12, 32];
  const candidates = spotsInBand(spots, place, bot, "wither_skeleton", band);
  assert.ok(candidates.length > 50);
  for (const c of candidates) {
    const d = Math.hypot(c.spot.x + place.dx + 0.5 - bot.x, c.spot.y - bot.y, c.spot.z + place.dz + 0.5 - bot.z);
    assert.ok(d >= band[0] && d <= band[1]);
    assert.notEqual(c.spot.kind, undefined);
  }
  for (let i = 0; i < 20; i++) {
    const group = pickGroup(candidates, spots, "wither_skeleton", 5, random);
    assert.ok(group.length >= 1 && group.length <= 5);
    assert.equal(new Set(group.map((s) => `${s.x},${s.y},${s.z}`)).size, group.length, "distinct cells");
    for (const s of group) assert.ok(Math.hypot(s.x - group[0].x, s.z - group[0].z) <= 3);
  }
  // None within the quiet radius of the start, where the bot stands up after a death.
  const atStart = toWorld(ARENA_START, place);
  const nearStart = spotsInBand(spots, place, atStart, "blaze", [0, 40], 20);
  assert.ok(nearStart.length > 0 && nearStart.every((c) => Math.hypot(c.spot.x - ARENA_START.x, c.spot.y - ARENA_START.y, c.spot.z - ARENA_START.z) >= 20));
  for (const level of [LEVELS.easy, LEVELS.medium, LEVELS.hard]) assert.ok(level.pressure.quietRadius >= 16, level.name);
  // Magma cubes never by a spawner's spots; blazes there first.
  assert.ok(spotsInBand(spots, place, bot, "magma_cube", [0, 200]).every((c) => c.spot.kind !== "spawner"));
});

test("the scenario family: f1-arena-<level> and f1-drill-<drill>, each on the arena with the full kit (3 shields, 2 boats) again at each respawn", () => {
  const ids = [...["easy", "medium", "hard", "natural"].map((l) => `f1-arena-${l}`), ...Object.keys(DRILLS).map((d) => `f1-drill-${d}`)];
  for (const id of ids) {
    const s = findScenario(id);
    assert.ok(s, id);
    assert.ok(s.setup?.arena, id);
    assert.equal(s.setup?.rekitOnRespawn, true);
    assert.equal(s.setup?.give, ARENA_KIT);
    assert.equal(ARENA_KIT.find((k) => k.item === "minecraft:shield")?.count, 3);
    assert.equal(ARENA_KIT.find((k) => k.item === "minecraft:oak_boat")?.count, 2);
    assert.ok(ARENA_KIT.some((k) => /pickaxe/.test(k.item)) && ARENA_KIT.some((k) => /sword/.test(k.item)) && ARENA_KIT.some((k) => /beef/.test(k.item)));
    assert.ok(s.setup?.commands?.some((c) => /golden_helmet/.test(c)));
    // The goal tells nothing of the arena.
    const goal = typeof s.goal === "string" ? s.goal : "";
    assert.doesNotMatch(goal, /arena|drill|wave|summon|spawner/i);
  }
  assert.equal(findScenario("f1-drill-withers-open")?.survive, true);
  assert.deepEqual(findScenario("f1-arena-hard")?.success, { type: "inventory", item: "blaze_rod", min: 7 });
});

test("the per-life summary (lives.ts): lives from arena_life, hits by kind and shield, reactions, the death's message, a drill's flight", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { summarizeRun, renderRun } = await import("./lives");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lives-"));
  const file = path.join(dir, "run-01.jsonl");
  const rows: Array<Record<string, unknown>> = [
    { t: 100, type: "run_start", scenario: "f1-drill-withers-open" },
    { t: 1000, type: "arena_begin", ground: "copy" },
    { t: 1200, type: "arena_drill", name: "withers-open", expected: "flee", bot: [16717, 61, 14515], mobs: [{ kind: "wither_skeleton", at: [16725, 61, 14515] }] },
    { t: 3000, type: "reaction_start", name: "flee", why: "five" },
    { t: 4000, type: "hurt", damage: "mob_attack", cause: { name: "wither_skeleton" }, direct: { name: "wither_skeleton" }, health: [20, 15], shield: "down", burning: false, reaction: "flee" },
    { t: 5000, type: "hurt", damage: "wither", cause: null, direct: null, health: [15, 14], shield: "up", burning: false, reaction: null },
    { t: 9000, type: "reaction_start", name: "break_off", why: "lost" },
    { t: 20000, type: "death", x: 1, y: 2, z: 3 },
    { t: 20100, type: "chat", message: "EvalBot was slain by Wither Skeleton" },
    {
      t: 20050,
      type: "arena_life",
      life: 1,
      from: 0,
      to: 19,
      end: "death",
      at: [1, 2, 3],
      rodsMost: 0,
      rodsAtEnd: 0,
      minHealth: 0,
      belowSixSeconds: 3,
      minFood: 18,
      meals: 1,
      healed: 2,
      dug: { nether_bricks: 2 },
      fortressDug: 2,
      placed: { cobblestone: 4 },
      path: [
        [0, 16717.5, 61, 14515.5, 20, 8, "wither_skeleton"],
        [0.5, 16718.5, 61, 14515.5, 20, 7, "wither_skeleton"],
        [1, 16722.5, 61, 14515.5, 15, 2, "wither_skeleton"],
        [1.5, 16722.5, 61, 14515.5, 15, 1, "wither_skeleton"],
        [2, 16722.5, 61, 14515.5, 14, 1, "wither_skeleton"],
        [2.5, 16730.5, 61, 14515.5, 14, 5, "wither_skeleton"]
      ]
    },
    { t: 30000, type: "arena_life", life: 2, from: 21, to: 29, end: "run end", at: null, rodsMost: 1, rodsAtEnd: 1, minHealth: 20, belowSixSeconds: 0, minFood: 20, meals: 0, healed: 0, dug: {}, fortressDug: 0, placed: {}, path: [] },
    { t: 30100, type: "arena_left", cobblestone: 4, nearSpawners: [0, 0] },
    { t: 30200, type: "run_end", scenario: "f1-drill-withers-open", outcome: "timeout", seconds: 29, deaths: 1, usage: { llmCalls: 3 } }
  ];
  fs.writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  const run = summarizeRun(file);
  assert.equal(run.lives.length, 2);
  const [one, two] = run.lives;
  assert.equal(one.ended, "was slain by Wither Skeleton");
  assert.deepEqual(one.hits.byKind, { wither_skeleton: { n: 1, damage: 5 }, wither: { n: 1, damage: 1 } });
  // The shield for a mob's blows only: the wither effect's tick has no mob.
  assert.deepEqual(one.hits.byShield, { down: 1 });
  assert.equal(one.flights, 1);
  assert.equal(one.breakOffs, 1);
  assert.equal(one.netherBricksDug, 2);
  assert.equal(one.drill?.fled, true);
  assert.equal(one.drill?.way, "through or past the mobs");
  assert.equal(one.drill?.heldSeconds, 1, "stood 1 s with a skeleton within 4");
  assert.deepEqual(one.drill?.heldBy, ["flee"], "the reaction that started in the second before or during the stand");
  assert.equal(two.rodsMost, 1);
  assert.equal(two.ended, "the run's end");
  assert.equal(two.hits.count, 0);
  assert.match(renderRun(run), /life 1: 0 to 0.3 min, rods most 0 \(at its end 0\); was slain by Wither Skeleton/);
});
