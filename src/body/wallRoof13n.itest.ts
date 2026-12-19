// Server test of round 13n: z12h-s8's walls in a pit with the cell over the head open to the cave (2026-11-28, server 8,
// the line 09d23ace, 13.2 min, "EvalBot was shot by Skeleton" at (-8821, 9, -4225)). Bare (no armour, no shield, no
// food, the bar at 17) in a lush cave at night with three skeletons, the creeper's blast took it from 10.8 to 3.4 and an
// arrow to 0.4; the arrow's push put it into a pit one deep in the cave floor, (-8822, 9, -4226). The 8v break-off walled
// it in at once ("north 1 to place": the pit's rock stood on the other seven cells) and held it there (respawnNight.ts
// holdLow: no heal at 17, so till the day); its sword struck a skeleton at hand from inside the walls for 7 s and killed
// it; 30 s later another one's arrow came in and killed it. The cell over the head, (-8822, 11, -4226), was air under the
// cave's rock at y 12 and open to the cave on three sides at its height (the cave floor east of it at y 11): a window
// one block high round the top of the walls. The place is the fixture 13n-z12h-s8-pit, read from a copy of server 8's
// region files saved at the death (regionSite.ts), laid in place again (every pool server runs the seed mcagent-eval).
//  "pit": the place as at the death, the run's one wall block (north, at the head) taken out, the bot in the pit where the
//    arrow's push left it, the run's kit (cobblestone, no armour, no shield, no food), health 4, food 17, at night; three
//    skeletons with bows where the run's hurts put them. The reflexes on, no program, 60 s (the run died 38 s after the
//    walls began). Alternating the line's walls (roofKnobs.on false) and the fix's (the roof over the head). Recorded: the
//    walls' notes, every hurt in the standing walls (by what, the roof's cell then), the arrows that came into the walls'
//    cell or the one over it, alive at the end, the sword's blows from inside the walls.
// Asserted for the fix's reps (MEASURE=1: nothing): the roof's cell solid once the walls stand, no hurt in the standing
// walls, alive. WALLROOF13N_REPS the reps of each (default 3).
// Needs a running server (under lockrun); natural spawning off while it runs (spawn_mobs, set back after).
// Run with: npx tsx tools/coordinator/lockrun.ts 9 "13n pit" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/wallRoof13n.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { roofKnobs } from "./walls";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const REPS = Number(process.env.WALLROOF13N_REPS ?? 3);
const MEASURE = !!process.env.MEASURE;
const SITE = "13n-z12h-s8-pit";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const roofWas = roofKnobs.on;

before(async () => {
  arena = await openArena("WallRoof13n");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  roofKnobs.on = roofWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The walls' cell: the pit the arrow's push put the bot in (the run's walls at (-8822, 9, -4226)). */
const FEET = { x: -8822, y: 9, z: -4226 };
/** Where the run's bot stood in it (its state records: x -8821.5 to -8821, z -4225.5 to -4225). */
const STAND = { x: -8821.4, y: 9, z: -4225.4 };
/** The run's one wall block: north at the head, where the bot had stood before the push. */
const RUN_BLOCK = new Vec3(FEET.x, FEET.y + 1, FEET.z - 1);
/** The cell over the head: air under the cave's rock, open to the cave on three sides. */
const ROOF = new Vec3(FEET.x, FEET.y + 2, FEET.z);
const WALL_CELLS = [0, 1].flatMap((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => new Vec3(FEET.x + dx, FEET.y + dy, FEET.z + dz)));
/** The three skeletons where the run's hurts put them (2702 at -38.7 s, 2703 at -45.4 s, 2763 at -129.9 s before the death). */
const SKELETONS = [
  { x: -8822.1, y: 11, z: -4229.4 },
  { x: -8825.6, y: 10, z: -4229.3 },
  { x: -8822.6, y: 12, z: -4232.8 }
];
/** The run's inventory at the walls (-38 s), the hotbar's first in its order. */
const RUN_KIT: Array<[string, number]> = [
  ["stone_pickaxe", 1], ["spruce_door", 3], ["stone_sword", 1], ["cobblestone", 64], ["cobblestone", 22], ["sand", 33], ["stone_pickaxe", 1], ["sandstone", 8], ["raw_copper", 10],
  ["spruce_log", 16], ["spruce_planks", 13], ["mossy_cobblestone", 8], ["wooden_sword", 1], ["spruce_sapling", 1], ["stick", 1], ["dirt", 13], ["crafting_table", 1], ["wooden_pickaxe", 1],
  ["andesite", 10], ["raw_iron", 2], ["diorite", 1]
];

const MOBS = ["item", "arrow", "zombie", "skeleton", "creeper", "spider", "cave_spider", "bat", "enderman", "witch", "glow_squid", "axolotl", "slime"];
async function clearMobs(): Promise<void> {
  for (const type of MOBS) await ow(`kill @e[type=${type},x=${FEET.x},y=${FEET.y},z=${FEET.z},distance=..48]`).catch(() => undefined);
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of RUN_KIT) await cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "cobblestone") === 86 && inventoryCount(bot, "diorite") === 1 && inventoryCount(bot, "stone_sword") === 1, "the kit", 8000);
  for (const slot of ["armor.head", "armor.chest", "armor.legs", "armor.feet", "weapon.offhand"]) await cmd(`item replace entity {bot} ${slot} with minecraft:air`);
  const pick = bot.inventory.items().find((i) => i.name === "stone_pickaxe");
  if (pick) await bot.equip(pick, "hand").catch(() => undefined);
}

/** Food to 17 or less (no regeneration), health to `to` by magic. */
async function vitals(to: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await cmd("effect give {bot} minecraft:hunger 6 255 true");
  await eventually(() => bot.food <= 17, "food down to 17", 20000);
  await cmd("effect clear {bot} minecraft:hunger");
  await cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => bot.health <= to + 0.5, `health ${to}`, 5000);
}

/** The place laid as the run left it at its death, the run's one wall block out, the bot in the pit. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  // Each rep a new start: no hold of the last rep's counted, no flight's quiet left over.
  const state = arena.body.reflexes as unknown as { lastHold: unknown; fleeQuietUntil: number };
  state.lastHold = null;
  state.fleeQuietUntil = 0;
  await sleep(500);
  await cmd("effect give {bot} minecraft:resistance 90 4 true");
  const K = readSite(SITE).kept;
  await ow(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  let told = "";
  for (const until = Date.now() + 60000; !/Teleported/.test(told); await sleep(500)) {
    if (Date.now() > until) assert.fail(`the tp over the place: ${told}`);
    told = await ow(`execute positioned ${STAND.x} 0 ${STAND.z} positioned over motion_blocking_no_leaves run tp {bot} ~ ~ ~`);
  }
  await eventually(() => Math.hypot(bot.entity.position.x - STAND.x, bot.entity.position.z - STAND.z) < 1 && !!bot.blockAt(new Vec3(FEET.x, FEET.y, FEET.z)), "the bot over the place, its chunks in", 30000);
  await sleep(1000);
  await laySite(ow, readSite(SITE));
  await ow(`setblock ${RUN_BLOCK.x} ${RUN_BLOCK.y} ${RUN_BLOCK.z} minecraft:air`);
  await clearMobs();
  await cmd("time set 18000");
  await kit();
  await ow(`tp {bot} ${STAND.x} ${STAND.y} ${STAND.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(STAND.x, STAND.y, STAND.z)) < 0.4 && bot.entity.onGround, "the bot in the pit", 10000);
  await eventually(() => bot.blockAt(RUN_BLOCK)?.name === "air" && bot.blockAt(ROOF)?.boundingBox === "empty" && WALL_CELLS.filter((c) => bot.blockAt(c)?.boundingBox === "block").length === 7, "the place at the client", 10000);
  await clearMobs();
  await sleep(500);
}

async function summonSkeletons(): Promise<void> {
  await clearMobs();
  const skeletons = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "skeleton" && e.position).length;
  await eventually(() => skeletons() === 0, "no skeleton left at the client", 8000);
  for (const s of SKELETONS) {
    const out = await summonArmed(ow, `summon minecraft:skeleton ${s.x} ${s.y} ${s.z} {PersistenceRequired:1b,CanPickUpLoot:0b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
    assert.match(out, /Summoned/, out);
  }
  await eventually(() => skeletons() === 3, "the three skeletons at the client", 8000);
}

interface Watched {
  roof: boolean;
  alive: boolean;
  /** When the 8 wall cells stood (s from the start), and the roof's cell solid then or later. */
  closedAt: number | null;
  roofAt: number | null;
  /** Hurts with the bot in its cell and the 8 cells standing: by what, the roof's cell then. */
  inWalls: string[];
  /** Arrows seen in the walls' cell or the one over it (ids). */
  arrowsIn: number;
  /** The sword's (or the hand's) blows at a mob from inside the standing walls. */
  blowsFromWalls: number;
  badNotes: string[];
  lines: string[];
}

/** The reflexes on for `ms` or until a death: what happened. */
async function watch(t: TestContext, label: string, ms: number): Promise<Watched> {
  const bot = arena.bot;
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = [];
  const inWalls: string[] = [];
  const badNotes: string[] = [];
  const solid = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
  const inCell = (): boolean => {
    const p = bot.entity.position;
    return Math.floor(p.x) === FEET.x && Math.floor(p.z) === FEET.z && p.y < FEET.y + 0.6;
  };
  const standing = (): boolean => WALL_CELLS.every(solid);
  let died = false;
  let closedAt: number | null = null;
  let roofAt: number | null = null;
  let blowsFromWalls = 0;
  const arrows = new Set<number>();
  const onDeath = (): void => {
    died = true;
    lines.push(`${stamp()} DIED`);
  };
  const onStart = (d: { name: string; why: string }): void => {
    const p = bot.entity.position;
    lines.push(`${stamp()} start ${d.name}: ${d.why} [at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} h${bot.health.toFixed(1)} walls ${WALL_CELLS.filter(solid).length}/8 roof ${solid(ROOF) ? "in" : "open"}]`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => void lines.push(`${stamp()} end ${d.name}: ${d.outcome}`);
  const onWalls = (what: string): void => {
    lines.push(`${stamp()} walls ${what} [${WALL_CELLS.filter(solid).length}/8, roof ${solid(ROOF) ? "in" : "open"}]`);
    if (/walled in where it stood|walled in already/.test(what) && what.startsWith(`at (${FEET.x}, ${FEET.y}, ${FEET.z})`) && !standing()) badNotes.push(what);
  };
  const onDamage = (p: { entityId: number; sourceDirectId: number; sourceCauseId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const by = bot.entities[p.sourceCauseId - 1]?.name ?? bot.entities[p.sourceDirectId - 1]?.name ?? "?";
    const from = bot.health;
    const walled = inCell() && standing();
    const roof = solid(ROOF);
    setTimeout(() => {
      const line = `${stamp()} hurt by ${by}, ${from.toFixed(1)} to ${bot.health.toFixed(1)}, ${walled ? "IN ITS STANDING WALLS" : "not walled"}, roof ${roof ? "in" : "open"}`;
      lines.push(line);
      if (walled) inWalls.push(line);
    }, 120);
  };
  const raw = bot as unknown as { attack: (target: { name?: string; position: Vec3 }, swing?: boolean) => void };
  const attack = raw.attack;
  raw.attack = (target, swing) => {
    if (inCell() && standing()) blowsFromWalls += 1;
    lines.push(`${stamp()} blow at ${target.name} ${target.position.distanceTo(bot.entity.position).toFixed(1)} off (${(target.position.x - STAND.x).toFixed(1)},${(target.position.y - STAND.y).toFixed(1)},${(target.position.z - STAND.z).toFixed(1)}) with ${bot.heldItem?.name ?? "the hand"}`);
    return attack.call(bot, target, swing);
  };
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot._client.on("damage_event", onDamage);
  const track: string[] = [];
  try {
    arena.body.reflexes.start();
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      if (closedAt === null && standing()) {
        closedAt = (Date.now() - t0) / 1000;
        lines.push(`${stamp()} all 8 wall cells solid, health ${bot.health.toFixed(1)}, roof ${solid(ROOF) ? "in" : "open"}`);
      }
      if (roofAt === null && solid(ROOF)) roofAt = (Date.now() - t0) / 1000;
      for (const e of Object.values(bot.entities)) {
        if (e.name !== "arrow" || !e.position || arrows.has(e.id)) continue;
        const q = e.position;
        if (q.x >= FEET.x && q.x <= FEET.x + 1 && q.z >= FEET.z && q.z <= FEET.z + 1 && q.y >= FEET.y && q.y <= FEET.y + 3) {
          arrows.add(e.id);
          lines.push(`${stamp()} an arrow in the cell at (${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)}), walls ${WALL_CELLS.filter(solid).length}/8, roof ${solid(ROOF) ? "in" : "open"}`);
        }
      }
      if (Date.now() - lastTrack >= 3000) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        const skel = Object.values(bot.entities).filter((e) => e.name === "skeleton" && e.position).map((e) => `${(e.position.x - STAND.x).toFixed(1)},${(e.position.y - STAND.y).toFixed(1)},${(e.position.z - STAND.z).toFixed(1)}`);
        track.push(`${stamp()} (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}) h${bot.health.toFixed(1)} f${bot.food} ${arena.body.reflexes.reacting ?? "-"} walls ${WALL_CELLS.filter(solid).length}/8 roof ${solid(ROOF) ? "in" : "open"} sk[${skel.join(" ")}]`);
      }
      await sleep(50);
    }
  } finally {
    raw.attack = attack;
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  await sleep(200);
  const o: Watched = { roof: roofKnobs.on, alive: !died && bot.health > 0, closedAt, roofAt, inWalls, arrowsIn: arrows.size, blowsFromWalls, badNotes, lines };
  t.diagnostic(`${label}: ${o.alive ? `alive at ${bot.health.toFixed(1)}` : "DEAD"}, walls stood at ${closedAt ?? "-"} s, roof in at ${roofAt ?? "never"}, hurts in the standing walls ${inWalls.length}, arrows in the cell ${o.arrowsIn}, blows from inside ${blowsFromWalls}`);
  for (const l of lines) t.diagnostic(`${label} | ${l.slice(0, 600)}`);
  t.diagnostic(`${label} track: ${track.join("; ")}`);
  return o;
}

describe("z12h-s8's walls in a pit under the cave's rock, three skeletons about (13n)", () => {
  test("pit: health 4, food 17, no food, three skeletons; the line's walls and the fix's in turn: no arrow into the standing walls with the roof", { timeout: REPS * 2 * 240_000 }, async (t) => {
    const outs: Watched[] = [];
    for (let rep = 0; rep < 2 * REPS; rep++) {
      roofKnobs.on = rep % 2 === 1;
      const label = `${roofKnobs.on ? "fix" : "line"} rep ${Math.floor(rep / 2) + 1}`;
      await layPlace();
      await vitals(4);
      await cmd("effect clear {bot} minecraft:resistance");
      await summonSkeletons();
      outs.push(await watch(t, label, 60_000));
    }
    for (const kind of [false, true]) {
      const of = outs.filter((o) => o.roof === kind);
      t.diagnostic(`SUMMARY ${kind ? "fix" : "line"}: alive ${of.filter((o) => o.alive).length}/${of.length}; hurt in the standing walls in ${of.filter((o) => o.inWalls.length > 0).length} (${of.map((o) => o.inWalls.length).join(", ")}); arrows in the cell ${of.map((o) => o.arrowsIn).join(", ")}; walls stood at ${of.map((o) => o.closedAt ?? "-").join(", ")} s; roof in at ${of.map((o) => o.roofAt ?? "-").join(", ")} s; blows from inside ${of.map((o) => o.blowsFromWalls).join(", ")}; bad notes ${of.reduce((n, o) => n + o.badNotes.length, 0)}`);
    }
    if (MEASURE) return;
    for (const o of outs.filter((x) => x.roof)) {
      assert.ok(o.closedAt !== null && o.roofAt !== null, "the walls and the roof stood");
      assert.deepEqual(o.inWalls, [], "a hurt in the standing walls under the roof");
      assert.ok(o.alive, "alive");
    }
  });
});
