// Server tests of round 8n: z4d-s4's walls under three skeletons and the hold after them (2026-11-23, server 4, the
// line 05dbfd9, 26.56 min, "EvalBot was shot by Skeleton" at (-17418, -44, 8174)). Digging down for diamonds the bot
// came into a cave pocket at y -46 with three skeletons; at health 10 the group's flight found no way out (a pocket of
// 265 cells) and walled in where it stood, 8 blocks in 10 s under their arrows, health 10 to 1.1; then 31 s in its walls
// without a hurt; the break-off's hold (walled in, a skeleton about) ended after 8 s with no heal (food 15, rotten flesh
// its only food), and 0.7 s later the low-health flight took the bot out of its walls, a block under the feet and over
// the west wall, into the skeletons' sight: shot in 1.6 s. The place is the fixture 8n-z4d-walls, read from copies of
// server 4's region files saved at the death (regionSite.ts), laid in place again (every pool server runs the seed
// mcagent-eval).
//  "walls": the place as at 25.85 min (the run's 8 wall blocks and the flight's block under the feet taken out), the bot
//    where it stood, the run's gear, health 10, food 15, three skeletons with bows where the run's hurts put them; the
//    reflexes on, no program, up to 120 s (the flight's hold in its walls is 60 s). Recorded: the reactions, the walls'
//    notes, every click (its cell, a mob's box in that cell at the click), the hurts (the shield, a click under way),
//    when the 8 cells stood, whether the bot left them while a skeleton lived.
//  "hold": the run's walls standing (the fixture), the bot in them at health 1 and food 15, the skeletons outside; the
//    reflexes on and the model's program of 26.52 min (the rotten flesh eaten, a minute's wait), 50 s.
//  "crowdOpen", "crowdPocket" (the owner, 2026-11-23: walling in while many mobs stand round): the walls alone (bunker()
//    with the flight's `wallsFirst`, the reflexes off), the run's gear, health 20: on the arena's open floor with three
//    zombies (two of them in wall cells) and two skeletons; and in z4d-s4's pocket with its three skeletons, a fourth in
//    the north wall cell and a zombie in the west one. Recorded: the seconds to the 8 blocks, the cells open at the end,
//    the health lost, alive, the hits, the clicks with no block.
// Asserted (MEASURE=1: nothing): a "walled in" note only with all 8 cells solid; no flight (`flee`) started in its
// standing walls while a skeleton lived within 16 (z4d-s4's way out of them). Recorded too: the bot's leaving them by any
// reaction. WALLHOLD8N a comma list of the cases (all by default), WALLHOLD8N_REPS the reps (default 2).
// Needs a running server (under lockrun); natural spawning off while it runs (spawn_mobs, set back after).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { bunker } from "./reflexes";
import { keepsBlocksOut } from "./walls";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const REPS = Number(process.env.WALLHOLD8N_REPS ?? 2);
const ONLY = (process.env.WALLHOLD8N ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const MEASURE = !!process.env.MEASURE;
const SITE = "8n-z4d-walls";

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("WallHold8n");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await cmd("time set day").catch(() => undefined);
  await unloadSite(ow, readSite(SITE)).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The walls' cell: where the bot stood from 25.76 min (the run's (-17416.4, -46, 8174.6)). */
const FEET = { x: -17417, y: -46, z: 8174 };
const STAND = { x: -17416.4, y: -46, z: 8174.6 };
/** The 8 wall cells round it (east, west, south, north; the feet's level and the head's). */
const WALL_CELLS = [0, 1].flatMap((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => new Vec3(FEET.x + dx, FEET.y + dy, FEET.z + dz)));
/** The three skeletons where the run's hurts put them (ids 5509 at 25.86 min, 5510 at 25.84, 5511 at 25.70). */
const SKELETONS = [
  { x: -17414.3, y: -46, z: 8172.3 },
  { x: -17420.7, y: -45, z: 8172.3 },
  { x: -17422.1, y: -41, z: 8172.7 }
];
/** The run's inventory at 25.85 min (the armour worn and the shield in the off hand, below), the hotbar's first. */
const RUN_KIT: Array<[string, number]> = [
  ["oak_door", 3], ["crafting_table", 1], ["stone_sword", 1], ["rotten_flesh", 3], ["stone_pickaxe", 1], ["cobblestone", 55], ["furnace", 1], ["iron_pickaxe", 1],
  ["cobbled_deepslate", 64], ["cobbled_deepslate", 62], ["andesite", 24], ["coal", 12], ["gravel", 11], ["diorite", 8], ["oak_log", 4], ["leaf_litter", 4], ["sand", 4], ["raw_gold", 3],
  ["flint", 2], ["oak_planks", 2], ["birch_log", 1], ["iron_ingot", 1], ["wooden_pickaxe", 1], ["wooden_sword", 1]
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
  await eventually(() => inventoryCount(bot, "iron_pickaxe") === 1 && inventoryCount(bot, "cobblestone") === 55 && inventoryCount(bot, "wooden_sword") === 1, "the kit", 8000);
  await cmd("item replace entity {bot} armor.head with minecraft:air");
  await cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await cmd("item replace entity {bot} armor.legs with minecraft:air");
  await cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 5000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
}

/** Food to 15 or less (no regeneration), health to `to` by magic (through the armour). */
async function vitals(to: number): Promise<void> {
  const bot = arena.bot;
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  await cmd("effect give {bot} minecraft:hunger 6 255 true");
  await eventually(() => bot.food <= 15, "food down to 15", 20000);
  await cmd("effect clear {bot} minecraft:hunger");
  await cmd(`damage {bot} ${20 - to} minecraft:magic`);
  await eventually(() => bot.health <= to + 0.5, `health ${to}`, 5000);
}

/** The place laid as the run left it at its death, the bot on the surface over it meanwhile; `walls`: its 8 wall blocks kept. */
async function layPlace(walls: boolean): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  // Each rep a new start: no hold of the last rep's counted (5l's 30 s after one in vain), no flight's quiet left over.
  const state = arena.body.reflexes as unknown as { lastHold: unknown; fleeQuietUntil: number };
  state.lastHold = null;
  state.fleeQuietUntil = 0;
  await sleep(500);
  await cmd("effect give {bot} minecraft:resistance 60 4 true");
  // The place's chunks loaded first: the surface over it is read from them.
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
  // The flight's block under the feet (26.54 min) out; the walls out too for the case that builds them.
  await ow(`setblock ${FEET.x} ${FEET.y} ${FEET.z} minecraft:air`);
  if (!walls) for (const c of WALL_CELLS) await ow(`setblock ${c.x} ${c.y} ${c.z} minecraft:air`);
  await clearMobs();
  await cmd("time set day");
  await kit();
  await ow(`tp {bot} ${STAND.x} ${STAND.y} ${STAND.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(STAND.x, STAND.y, STAND.z)) < 0.4 && bot.entity.onGround, "the bot in the walls' cell", 10000);
  await eventually(() => bot.blockAt(new Vec3(FEET.x, FEET.y, FEET.z))?.name === "air" && WALL_CELLS.every((c) => (bot.blockAt(c)?.name === "cobblestone") === walls), "the place at the client", 10000);
  await clearMobs();
  await sleep(500);
}

async function summonSkeletons(): Promise<void> {
  await clearMobs();
  const skeletons = (): string =>
    Object.values(arena.bot.entities)
      .filter((e) => e.name === "skeleton" && e.position)
      .map((e) => `${e.id} ${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)}`)
      .join("; ");
  await eventually(() => skeletons() === "", `no skeleton left at the client (${skeletons()})`, 8000);
  for (const s of SKELETONS) {
    const out = await summonArmed(ow, `summon minecraft:skeleton ${s.x} ${s.y} ${s.z} {PersistenceRequired:1b,CanPickUpLoot:0b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
    assert.match(out, /Summoned/, out);
  }
  try {
    await eventually(() => skeletons().split("; ").filter(Boolean).length === 3, "the three skeletons at the client", 8000);
  } catch (error) {
    throw new Error(`${String(error)}: ${skeletons() || "none"}; the server: ${await ow(`execute if entity @e[type=skeleton,x=${FEET.x},y=${FEET.y},z=${FEET.z},distance=..24]`)}`);
  }
}

const skeletonsAlive = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "skeleton" && e.position && e.position.distanceTo(new Vec3(STAND.x, STAND.y, STAND.z)) <= 16).length;

interface Watched {
  alive: boolean;
  lowest: number;
  closedAt: number | null;
  healthClosed: number | null;
  left: string | null;
  /** Flights (`flee`) started with the bot in its standing walls and a skeleton within 16. */
  fledFromWalls: string[];
  badNotes: string[];
  /** The walls' build: from its plan (blocks to place) to all 8 cells solid, the health then, what stayed open at its note. */
  build: { seconds: number | null; healthFrom: number; healthTo: number; gaps: number | null; swings: number; refused: number; blocks: string } | null;
  lines: string[];
  track: string[];
}

/** The reflexes on (and `program`) for `ms` or until a death: what happened. */
async function watch(t: TestContext, label: string, ms: number, program?: string): Promise<Watched> {
  const bot = arena.bot;
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = [];
  const badNotes: string[] = [];
  const fledFromWalls: string[] = [];
  const solid = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
  let died = false;
  let placing = 0;
  let wallsStart: { at: number; health: number } | null = null;
  let gaps: number | null = null;
  let swings = 0;
  let refused = 0;
  let closedMs: number | null = null;
  const cellIn = new Map<string, number>();
  const onDeath = (): void => {
    died = true;
  };
  const onStart = (d: { name: string; why: string }): void => {
    const p = bot.entity.position;
    lines.push(`${stamp()} start ${d.name}: ${d.why} [at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} h${bot.health.toFixed(1)} walls ${WALL_CELLS.filter(solid).length}/8]`);
    const inWalls = Math.floor(p.x) === FEET.x && Math.floor(p.z) === FEET.z && p.y < FEET.y + 0.6 && WALL_CELLS.every(solid);
    if (d.name === "flee" && inWalls && skeletonsAlive() > 0) fledFromWalls.push(`${stamp()} s: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => void lines.push(`${stamp()} end ${d.name}: ${d.outcome}`);
  const onWalls = (what: string): void => {
    const standing = WALL_CELLS.filter(solid).length;
    lines.push(`${stamp()} walls ${what} [${standing}/8 solid]`);
    const ours = what.startsWith(`at (${FEET.x}, ${FEET.y}, ${FEET.z})`);
    if (ours && !wallsStart && /plan: [1-9]/.test(what)) wallsStart = { at: Date.now(), health: bot.health };
    if (ours && wallsStart && gaps === null && /where it stood/.test(what)) gaps = 8 - standing;
    // The run's cell only (walls elsewhere, after a flight, are another cell's).
    if (ours && /walled in where it stood|walled in already/.test(what) && standing < 8) badNotes.push(`${what} with ${standing}/8 solid: open ${WALL_CELLS.filter((c) => !solid(c)).join(" ")}`);
  };
  const onDamage = (p: { entityId: number; sourceDirectId: number; sourceCauseId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const by = bot.entities[p.sourceCauseId - 1]?.name ?? bot.entities[p.sourceDirectId - 1]?.name ?? "?";
    const shield = bot.usingHeldItem && bot.heldItem?.name !== "rotten_flesh" ? "up" : "down";
    const from = bot.health;
    setTimeout(() => lines.push(`${stamp()} hurt by ${by}, ${from.toFixed(1)} to ${bot.health.toFixed(1)}, shield ${shield}${Date.now() - placing < 400 ? ", a click under way" : ""}, walls ${WALL_CELLS.filter(solid).length}/8`), 120);
  };
  // Every click: its cell, and what the server sees in it (a box in that cell refuses the block).
  const raw = bot as unknown as { placeBlock: (ref: { position: Vec3 }, face: Vec3) => Promise<unknown> };
  const inner = raw.placeBlock;
  raw.placeBlock = async (ref, face) => {
    placing = Date.now();
    const cell = ref.position.plus(face);
    const inIt = Object.values(bot.entities).filter((e) => e.position && keepsBlocksOut(e) && e.position.x + (e.width ?? 0.6) / 2 > cell.x && e.position.x - (e.width ?? 0.6) / 2 < cell.x + 1 && e.position.z + (e.width ?? 0.6) / 2 > cell.z && e.position.z - (e.width ?? 0.6) / 2 < cell.z + 1 && e.position.y < cell.y + 1 && e.position.y + (e.height ?? 1.8) > cell.y);
    const near = Object.values(bot.entities).filter((e) => e !== bot.entity && e.name === "skeleton" && e.position && e.position.distanceTo(cell.offset(0.5, 0, 0.5)) < 2.5);
    const say = (when: string): string => `${when} click at ${cell} on ${bot.blockAt(ref.position)?.name}, in it: ${inIt.map((e) => `${e === bot.entity ? "the bot" : e.name} (${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)})`).join(", ") || "none"}; skeletons within 2.5: ${near.map((e) => `${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}`).join(" ") || "none"}`;
    lines.push(`${stamp()} ${say("")}`);
    try {
      return await inner.call(bot, ref, face);
    } finally {
      setTimeout(() => {
        if (solid(cell)) return;
        lines.push(`${stamp()} the click at ${cell} has no block 1 s on`);
        if (wallsStart && closedMs === null && WALL_CELLS.some((c) => c.equals(cell))) refused += 1;
      }, 1000);
    }
  };
  // Every hit: at what, how far (the sword between the blocks).
  const rawAttack = bot as unknown as { attack: (target: { name?: string; position: Vec3 }, swing?: boolean) => void };
  const attack = rawAttack.attack;
  rawAttack.attack = (target, swing) => {
    if (wallsStart && closedMs === null) swings += 1;
    lines.push(`${stamp()} hit at ${target.name} ${target.position.distanceTo(bot.entity.position).toFixed(1)} off`);
    return attack.call(bot, target, swing);
  };
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot._client.on("damage_event", onDamage);
  let lowest = bot.health;
  let closedAt: number | null = null;
  let healthClosed: number | null = null;
  let left: string | null = null;
  const track: string[] = [];
  let programDone = false;
  try {
    arena.body.reflexes.start();
    if (program) {
      void arena.body.runProgram(program, { timeoutMs: ms }).then(
        (r) => {
          programDone = true;
          lines.push(`${stamp()} program ${r.status}: ${JSON.stringify(r.value ?? r.error ?? null).slice(0, 200)}`);
        },
        (e: unknown) => {
          programDone = true;
          lines.push(`${stamp()} program threw ${String(e)}`);
        }
      );
    }
    let lastTrack = 0;
    while (Date.now() - t0 < ms && !died) {
      lowest = Math.min(lowest, bot.health);
      const p = bot.entity.position;
      for (const c of WALL_CELLS) if (solid(c) && !cellIn.has(c.toString())) cellIn.set(c.toString(), Date.now());
      if (closedAt === null && WALL_CELLS.every(solid)) {
        closedAt = (Date.now() - t0) / 1000;
        closedMs = Date.now();
        healthClosed = bot.health;
        lines.push(`${stamp()} all 8 wall cells solid, health ${bot.health.toFixed(1)}`);
      }
      // Out of the cell, or up on a block in it (a jump in place is no way out).
      const out = Math.floor(p.x) !== FEET.x || Math.floor(p.z) !== FEET.z || (bot.entity.onGround && p.y > FEET.y + 0.6);
      if (closedAt !== null && left === null && out && skeletonsAlive() > 0) {
        left = `${stamp()} s: at ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}, health ${bot.health.toFixed(1)}, ${arena.body.reflexes.reacting ?? "no reaction"}, ${skeletonsAlive()} skeletons within 16`;
        lines.push(`${stamp()} LEFT its walls: ${left}`);
      }
      if (Date.now() - lastTrack >= 2000) {
        lastTrack = Date.now();
        const skel = Object.values(bot.entities).filter((e) => e.name === "skeleton" && e.position).map((e) => `${(e.position.x - STAND.x).toFixed(1)},${(e.position.y - STAND.y).toFixed(1)},${(e.position.z - STAND.z).toFixed(1)}`);
        track.push(`${stamp()} (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}) h${bot.health.toFixed(1)} f${bot.food} ${arena.body.reflexes.reacting ?? "-"} walls ${WALL_CELLS.filter(solid).length}/8 sk[${skel.join(" ")}]`);
      }
      await sleep(100);
    }
  } finally {
    raw.placeBlock = inner;
    rawAttack.attack = attack;
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    if (program && !programDone) arena.body.interrupt?.("the watch is over");
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const start = wallsStart as { at: number; health: number } | null;
  const build = start
    ? {
        seconds: closedMs === null ? null : (closedMs - start.at) / 1000,
        healthFrom: start.health,
        healthTo: healthClosed ?? bot.health,
        gaps,
        swings,
        refused,
        blocks: [...cellIn.values()].filter((v) => v >= start.at).sort((a, b) => a - b).map((v) => ((v - start.at) / 1000).toFixed(1)).join(" ")
      }
    : null;
  const o: Watched = { alive: !died && bot.health > 0, lowest, closedAt, healthClosed, left, fledFromWalls, badNotes, build, lines, track };
  t.diagnostic(`${label}: ${o.alive ? `alive at ${bot.health.toFixed(1)}` : "DEAD"}, lowest ${lowest.toFixed(1)}, walls stood at ${closedAt ?? "-"} s (health ${healthClosed?.toFixed(1) ?? "-"}), flights from inside them ${fledFromWalls.length ? fledFromWalls.join(" | ") : "none"}, left them ${left ?? "never"}`);
  if (build) t.diagnostic(`${label} BUILD: 8 blocks in ${build.seconds?.toFixed(1) ?? "never"} s, health ${build.healthFrom.toFixed(1)} to ${build.healthTo.toFixed(1)}, open at its note ${build.gaps ?? "no note"}, hits ${build.swings}, wall clicks with no block ${build.refused}, blocks in at ${build.blocks} s`);
  for (const l of lines) t.diagnostic(`${label} | ${l.slice(0, 600)}`);
  t.diagnostic(`${label} track: ${track.join("; ")}`);
  return o;
}

interface Built {
  seconds: number | null;
  open: number;
  healthFrom: number;
  healthTo: number;
  /** 30 s from the start (the bot left standing in what the walls gave it, the reflexes off): the health, alive. */
  health30: number;
  alive: boolean;
  hits: number;
  noBlock: number;
  text: string;
}

/**
 * bunker() (the flight's walls, `wallsFirst`) round the bot where it stands, the reflexes off, at most 45 s, then the bot
 * left standing in what the walls gave it to 30 s from the start: what came of the walls.
 */
async function wallsAlone(t: TestContext, label: string, feet: Vec3): Promise<Built> {
  const bot = arena.bot;
  const cells = [0, 1].flatMap((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => feet.offset(dx, dy, dz)));
  const solid = (c: Vec3): boolean => bot.blockAt(c)?.boundingBox === "block";
  const lines: string[] = [];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  let died = false;
  let hits = 0;
  let noBlock = 0;
  const onDeath = (): void => {
    died = true;
  };
  const onDamage = (p: { entityId: number; sourceCauseId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const by = bot.entities[p.sourceCauseId - 1]?.name ?? "?";
    const from = bot.health;
    setTimeout(() => lines.push(`${stamp()} hurt by ${by}, ${from.toFixed(1)} to ${bot.health.toFixed(1)}, walls ${cells.filter(solid).length}/8`), 120);
  };
  const raw = bot as unknown as { placeBlock: (ref: { position: Vec3 }, face: Vec3) => Promise<unknown>; attack: (target: { name?: string; position: Vec3 }, swing?: boolean) => void };
  const place = raw.placeBlock;
  const attack = raw.attack;
  raw.placeBlock = async (ref, face) => {
    const cell = ref.position.plus(face);
    const inIt = Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && keepsBlocksOut(e) && e.position.x + (e.width ?? 0.6) / 2 > cell.x && e.position.x - (e.width ?? 0.6) / 2 < cell.x + 1 && e.position.z + (e.width ?? 0.6) / 2 > cell.z && e.position.z - (e.width ?? 0.6) / 2 < cell.z + 1 && e.position.y < cell.y + 1 && e.position.y + (e.height ?? 1.8) > cell.y);
    lines.push(`${stamp()} click at ${cell}, in it: ${inIt.map((e) => e.name).join(", ") || "none"}`);
    try {
      return await place.call(bot, ref, face);
    } finally {
      setTimeout(() => {
        if (solid(cell)) return;
        noBlock += 1;
        lines.push(`${stamp()} the click at ${cell} has no block 1 s on`);
      }, 1000);
    }
  };
  raw.attack = (target, swing) => {
    hits += 1;
    lines.push(`${stamp()} hit at ${target.name} ${target.position.distanceTo(bot.entity.position).toFixed(1)} off, ${bot.heldItem?.name ?? "the hand"} in hand`);
    return attack.call(bot, target, swing);
  };
  bot.once("death", onDeath);
  bot._client.on("damage_event", onDamage);
  const healthFrom = bot.health;
  let closed: number | null = null;
  const watch = setInterval(() => {
    if (closed === null && cells.every(solid)) {
      closed = (Date.now() - t0) / 1000;
      lines.push(`${stamp()} all 8 wall cells solid, health ${bot.health.toFixed(1)}`);
    }
  }, 50);
  let text = "";
  try {
    text = await bunker(arena.body.context(AbortSignal.timeout(45000)), { wallsFirst: true }).catch((e: unknown) => `ended: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    clearInterval(watch);
    raw.placeBlock = place;
    raw.attack = attack;
    bot.removeListener("death", onDeath);
    bot._client.removeListener("damage_event", onDamage);
    bot.clearControlStates();
  }
  await sleep(1100);
  const open = cells.filter((c) => !solid(c)).length;
  const healthTo = died ? 0 : bot.health;
  bot.once("death", onDeath);
  while (Date.now() - t0 < 30000 && !died) await sleep(100);
  bot.removeListener("death", onDeath);
  const b: Built = { seconds: closed, open, healthFrom, healthTo, health30: died ? 0 : bot.health, alive: !died && bot.health > 0, hits, noBlock, text };
  t.diagnostic(`${label}: 8 blocks in ${b.seconds?.toFixed(1) ?? "never"} s, open at the end ${b.open}, health ${b.healthFrom.toFixed(1)} to ${b.healthTo.toFixed(1)} (at 30 s ${b.health30.toFixed(1)}), ${b.alive ? "alive" : "DEAD"}, hits ${b.hits}, clicks with no block ${b.noBlock}; ${text.slice(0, 300)}`);
  for (const l of lines) t.diagnostic(`${label} | ${l}`);
  return b;
}

async function summonAt(type: string, x: number, y: number, z: number): Promise<void> {
  const bow = type === "skeleton" ? ',equipment:{mainhand:{id:"minecraft:bow",count:1}}' : "";
  const out = await summonArmed(ow, `summon minecraft:${type} ${x} ${y} ${z} {PersistenceRequired:1b,CanPickUpLoot:0b${bow}}`);
  assert.match(out, /Summoned/, out);
}

function builtSummary(t: TestContext, name: string, outs: Built[]): void {
  t.diagnostic(`SUMMARY ${name}: ${outs.map((b) => `${b.seconds?.toFixed(1) ?? "never"} s, open ${b.open}, health ${b.healthFrom.toFixed(0)} to ${b.healthTo.toFixed(1)}, at 30 s ${b.health30.toFixed(1)}, ${b.alive ? "alive" : "dead"}, hits ${b.hits}, no block ${b.noBlock}`).join(" | ")}`);
}

describe("z4d-s4's walls under three skeletons and the hold after them (8n)", () => {
  test("walls: the place as at 25.85 min, health 10, three skeletons: the walls, what is refused and why, and no flight from inside them while the skeletons stand round", { skip: !want("walls"), timeout: REPS * 300_000 }, async (t) => {
    const outs: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await layPlace(false);
      await vitals(10);
      await cmd("effect clear {bot} minecraft:resistance");
      await summonSkeletons();
      outs.push(await watch(t, `walls rep ${rep + 1}`, 120_000));
    }
    t.diagnostic(`SUMMARY build: ${outs.map((o) => (o.build ? `${o.build.seconds?.toFixed(1) ?? "never"} s, health ${o.build.healthFrom.toFixed(1)} to ${o.build.healthTo.toFixed(1)}, open ${o.build.gaps ?? "-"}, hits ${o.build.swings}, no block ${o.build.refused}` : "no walls")).join(" | ")}`);
    t.diagnostic(`SUMMARY walls: alive ${outs.filter((o) => o.alive).length}/${outs.length}; walls stood ${outs.map((o) => o.closedAt ?? "-").join(", ")} s; health then ${outs.map((o) => o.healthClosed?.toFixed(1) ?? "-").join(", ")}; flights from inside them ${outs.filter((o) => o.fledFromWalls.length).length}; left them ${outs.filter((o) => o.left).length}; bad notes ${outs.reduce((n, o) => n + o.badNotes.length, 0)}`);
    if (MEASURE) return;
    for (const o of outs) {
      assert.deepEqual(o.badNotes, [], "a 'walled in' note with a wall cell open");
      assert.deepEqual(o.fledFromWalls, [], "a flight from inside its walls while a skeleton lived");
    }
  });

  test("crowdOpen: the walls alone on the open floor, three zombies (two in wall cells) and two skeletons round: the 8 blocks, no cell left open", { skip: !want("crowdOpen"), timeout: REPS * 120_000 }, async (t) => {
    const outs: Built[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
      await arena.reset();
      await kit();
      await cmd("effect give {bot} minecraft:instant_health 1 10 true");
      const o = arena.origin;
      await eventually(() => arena.bot.health >= 20, "full health", 8000);
      // Zombies in the east and the south wall cells and one at the north-east corner; skeletons 4 north and 4 south-east.
      for (const [type, dx, dz] of [["zombie", 1.5, 0.5], ["zombie", 0.5, 1.5], ["zombie", 1.6, -0.6], ["skeleton", 0.5, -3.5], ["skeleton", 3.5, 3.5]] as Array<[string, number, number]>) await summonAt(type, o.x + dx, o.y, o.z + dz);
      await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "zombie" || e.name === "skeleton").length === 5, "the five at the client", 8000);
      outs.push(await wallsAlone(t, `crowdOpen rep ${rep + 1}`, new Vec3(o.x, o.y, o.z)));
    }
    builtSummary(t, "crowdOpen", outs);
    if (MEASURE) return;
    for (const b of outs) assert.ok(!b.alive || b.open === 0 || /walls on \d of 4 sides/.test(b.text), `a cell open while it said walled in: ${b.text}`);
  });

  test("crowdPocket: the walls alone in z4d-s4's pocket, its three skeletons, a fourth in the north wall cell, a zombie in the west one: the 8 blocks, no cell left open", { skip: !want("crowdPocket"), timeout: REPS * 180_000 }, async (t) => {
    const outs: Built[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await layPlace(false);
      await cmd("effect clear {bot}");
      await cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await eventually(() => arena.bot.health >= 20, "full health", 8000);
      await summonSkeletons();
      await summonAt("skeleton", FEET.x + 0.5, FEET.y, FEET.z - 0.5);
      await summonAt("zombie", FEET.x - 0.5, FEET.y, FEET.z + 0.5);
      outs.push(await wallsAlone(t, `crowdPocket rep ${rep + 1}`, new Vec3(FEET.x, FEET.y, FEET.z)));
    }
    builtSummary(t, "crowdPocket", outs);
    if (MEASURE) return;
    for (const b of outs) assert.ok(!b.alive || b.open === 0 || /walls on \d of 4 sides/.test(b.text), `a cell open while it said walled in: ${b.text}`);
  });

  test("hold: walled in at health 1, food 15, rotten flesh only, the skeletons outside, the model's meal and wait: the hold, then the program has the bot; no flight from inside its walls", { skip: !want("hold"), timeout: REPS * 180_000 }, async (t) => {
    const outs: Watched[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await layPlace(true);
      await vitals(1);
      await cmd("effect clear {bot} minecraft:resistance");
      await summonSkeletons();
      const flesh = inventoryCount(arena.bot, "rotten_flesh");
      const o = await watch(t, `hold rep ${rep + 1}`, 50_000, 'await mc.eat("rotten_flesh");\nlog("after food", mc.observe().health, mc.observe().food);\nawait mc.wait(60000);\nreturn {health: mc.observe().health, food: mc.observe().food};');
      t.diagnostic(`hold rep ${rep + 1}: rotten flesh ${flesh} to ${inventoryCount(arena.bot, "rotten_flesh")}`);
      outs.push(o);
    }
    t.diagnostic(`SUMMARY hold: alive ${outs.filter((o) => o.alive).length}/${outs.length}; flights from inside them ${outs.filter((o) => o.fledFromWalls.length).length}; left them ${outs.filter((o) => o.left).length}: ${outs.map((o) => o.left ?? "never").join(" | ")}`);
    if (MEASURE) return;
    for (const o of outs) assert.deepEqual(o.fledFromWalls, [], "a flight from inside its walls while a skeleton lived");
  });
});
