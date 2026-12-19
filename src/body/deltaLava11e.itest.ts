// Round 11e on the server (docs/phases/11e.md): z10t-s6 (the line 2aefbe7, server 6, 193.7 min, "slain by Magma Cube",
// dead in lava) in a basalt delta at its own place, server 6 (its world z10t-s6's death world). The box
// (fixtures/sites/11e-z10t-delta.json.gz, read on server 6 after the death) is put back cell by cell before each rep
// (siteFixture.patchSite). The delta there has two levels: a floor of blocks at y 51 (its top 52) set with lava cells and
// magma, and a higher one of blocks at y 52 (its top 53). findFortress's walk (goTo (-592, 53, -1936), no pickaxe carried)
// crossed a one-wide gap in the higher floor at z -1927 over the lava cell (-595, 51, -1927), came back, and was in that
// cell at (-594.4, 51.6, -1926.3); escape_lava's pearl found no landing ("within 32"), its walk to (-592, 52, -1924) went
// over the magma and the lava cells beside it: dead 5.8 s after the lava.
// Cases (DELTA11E_CASE, a comma list, all by default; DELTA11E_REPS the reps of each, default 2):
//   walk-a  the run's kit (no pickaxe), health 20, calm, reflexes on, on the basalt at (-599.5, 58, -1923.5) (the walk's
//           place at -16.6 s, the plan with the basalt dig); findFortress's walk (walkWatching's knobs: the dig cost 3, the
//           placement cost 6, the passage cost in the open search, no lava bridges) by the program's mc.goTo to
//           (-592, 53, -1936), range 2: in the lava or not, the escape, alive or not.
//   walk-b  the same from (-596.5, 57, -1925.5), the higher floor's last stand before the gap (-8.6 s).
//   walk-c  the same from the strip south of the gap, (-594.44, 53, -1925.9) (-7.4 s, before the jump north over it).
//   walk-d  the same from the floor north of the gap, (-594.39, 53, -1927.8) (-6.7 s, the jump's landing).
//   strip   from walk-d's place, the walk to the strip itself, (-595, 53, -1926) range 0: the line's plan jumps back south
//           over the gap onto it (the run's jump; there its plan was replaced in the flight); in the lava or not.
//   swap    the run's sequence by the plugin's goals (set directly; the body's movements and guards): from the strip over
//           the gap north to (-595, 53, -1928); landed, at once back south onto the strip; 3 ticks into that flight
//           (DELTA11E_SWAP_TICKS) the goal set to (-594, 53, -1928) north-east of the take-off (the danger plan's next
//           first node): the plan replaced in the flight; in the lava or not.
//   escape  the run's kit, health 18 (the run's after the first touch), reflexes on, the body put in the lava cell where
//           the run's was, (-594.4, 51.1, -1926.3): the pearl's throw and landing, the ways, the seconds in the lava.
// One MEASURE line a rep. Asserted (DELTA11E_ASSERT, default on): alive; the walks, strip and swap never in the lava;
// escape out of the lava in under 2 s. Needs a running server (MC_SERVER=6, under lockrun).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { goals } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { FORBIDDEN } from "./nav";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow } from "./lavaEscape";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { patchSite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.DELTA11E_CASE ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.DELTA11E_REPS ?? 2);
const CHECK = process.env.DELTA11E_ASSERT !== "0";
const TREE = process.env.DELTA11E_TREE ?? "fix";
const TAG = "delta11e";
/** DELTA11E_CUBE="x,y,z": a small magma cube (no AI, no gravity) set there for the walks (a hostile within 5 turns the walk to danger and plans it again). */
const CUBE = (process.env.DELTA11E_CUBE ?? "").split(",").filter(Boolean).map(Number);
/** DELTA11E_HEALTH=n: the walks' health (default 20; under 16 the walk is planned in danger, nav.ts judgeWalkMode). */
const WALK_HEALTH = Number(process.env.DELTA11E_HEALTH ?? 20);
/** DELTA11E_PEARLS=n: the pearls the escape case carries (default the run's 3; 0 for the ways after the pearl). */
const PEARLS = Number(process.env.DELTA11E_PEARLS ?? 3);

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const fixture = readSite("11e-z10t-delta");
const K = fixture.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
/** findFortress's walk: "goTo (-592, 53, -1936)" (the pickaxe_first line at -16.2 s), range 2. */
const GOAL = { x: -592, y: 53, z: -1936 };
const START_A: Vec3Like = { x: -599.5, y: 58, z: -1923.5 };
const START_B: Vec3Like = { x: -596.5, y: 57, z: -1925.5 };
/** The strip between the gap and the hole south of it, where the run's walk stood before its jump north (-7.4 s). */
const START_C: Vec3Like = { x: -594.44, y: 53, z: -1925.9 };
/** The higher floor north of the gap, where the run's walk landed (-6.7 s). */
const START_D: Vec3Like = { x: -594.39, y: 53, z: -1927.8 };
/** The run's lava cell (-595, 51, -1927), where escape_lava began: the body at (-594.4, 51.1, -1926.3). */
const IN_LAVA: Vec3Like = { x: -594.4, y: 51.1, z: -1926.3 };

before(async () => {
  arena = await openArena("DeltaLavaBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  forgetLavaEscapes(arena.bot);
});

/** z10t-s6's inventory at 193.5 min (the state line at -9 s): worn a golden helmet, iron, a shield in the off hand. */
const RUN_KIT: Array<[string, number]> = [
  ["water_bucket", 1], ["bone", 1], ["brown_wool", 5], ["acacia_door", 3], ["arrow", 3], ["crimson_planks", 2], ["acacia_planks", 2],
  ["stone_sword", 1], ["cooked_porkchop", 9], ["flint_and_steel", 1], ["coal", 19], ["warped_nylium", 1], ["iron_helmet", 1], ["acacia_boat", 2], ["gravel", 6],
  ["feather", 11], ["furnace", 1], ["magma_cream", 2], ["glowstone_dust", 16], ["iron_ingot", 2], ["cooked_chicken", 1], ["crafting_table", 1], ["diamond_sword", 1],
  ["cooked_mutton", 21]
];

async function kit(pearls = 3): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of RUN_KIT) await h.give(item, n);
  if (pearls > 0) await h.give("ender_pearl", pearls);
  await h.give("shield", 3);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

/** The place as the walk met it (the cells set by round), the bot at `at` with its client seeing the box. */
async function placeBack(at: Vec3Like): Promise<number[]> {
  const bot = arena.bot;
  await nether(`tp {bot} ${at.x} ${at.y + 6} ${at.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("nether") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 30000);
  await sleep(1500);
  return patchSite(nether, fixture, (p) => bot.blockAt(p));
}

async function heal(health = 20): Promise<void> {
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
  if (health < 20) {
    await arena.cmd(`damage {bot} ${(arena.bot.health - health).toFixed(1)} minecraft:starve`);
    await eventually(() => Math.abs(arena.bot.health - health) < 0.6, `health ${health}`, 3000).catch(() => undefined);
  }
}

interface Watch {
  lavaTicks: number;
  lavaTouches: number;
  firstLava: string | null;
  lavaAt: number | null;
  lastLavaAt: number;
  outAt: number | null;
  minHealth: number;
  track: string[];
  plan: string[];
  held: string[];
  escapes: string[];
  reactions: string[];
  uses: string[];
  stop(): void;
}

/** What a rep saw from now on: the lava by the server's rule (inLavaNow), the track about the gap, the plans, the guards' lines. */
function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const ms = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}`;
  const w: Watch = { lavaTicks: 0, lavaTouches: 0, firstLava: null, lavaAt: null, lastLavaAt: 0, outAt: null, minHealth: bot.health, track: [], plan: [], held: [], escapes: [], reactions: [], uses: [], stop: () => undefined };
  let was = false;
  let ticks = 0;
  const near = (p: Vec3Like): boolean => p.x >= -598 && p.x <= -589 && p.z >= -1931 && p.z <= -1922;
  const onTick = (): void => {
    if (!bot.entity?.position || bot.health <= 0) return;
    const p = bot.entity.position;
    w.minHealth = Math.min(w.minHealth, bot.health);
    const lava = inLavaNow(bot);
    if (lava) {
      w.lavaTicks += 1;
      w.lastLavaAt = Date.now();
      w.outAt = null;
      if (!was) {
        w.lavaTouches += 1;
        w.lavaAt ??= Date.now();
        w.firstLava ??= `${ms()}s (${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
      }
    } else if (w.lavaAt !== null && bot.entity.onGround) w.outAt ??= Date.now();
    was = lava;
    const c = bot.controlState;
    if (near(p) && ticks++ % 2 === 0 && w.track.length < 160) {
      w.track.push(`${ms()}:${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}${lava ? "L" : ""}${bot.entity.onGround ? "g" : ""}${c.forward ? "f" : ""}${c.sprint ? "s" : ""}${c.jump ? "j" : ""}${c.sneak ? "n" : ""}`);
    }
  };
  const onPlan = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[] }> }): void => {
    const nodes = (r?.path ?? []).filter((n) => near(n)).slice(0, 14).map((n) => `${n.x},${n.y},${n.z}${n.toBreak?.length ? `b${n.toBreak.length}` : ""}${n.toPlace?.length ? `p${n.toPlace.length}` : ""}`);
    if (w.plan.length < 30) w.plan.push(`${ms()} ${r?.status ?? "?"} ${nodes.join(" ")}`);
  };
  const lines: Array<[string, (...a: unknown[]) => void]> = [
    ["step_held", (s) => w.held.push(`${ms()} ${String(s).slice(0, 110)}`)],
    ["jump_held", (s) => w.held.push(`${ms()} jump ${String(s).slice(0, 110)}`)],
    ["edge_hold", (s) => w.held.push(`${ms()} edge ${String(s).slice(0, 110)}`)],
    ["recentre_kept", (s) => w.held.push(`${ms()} recentre ${String(s).slice(0, 110)}`)],
    ["corner_centred", (s) => w.held.push(`${ms()} corner ${String(s).slice(0, 110)}`)],
    ["pickaxe_first", (s) => w.held.push(`${ms()} pickaxe ${String(s).slice(0, 80)}`)],
    ["lava_escape", (s) => w.escapes.push(`${ms()} ${String(s).slice(0, 260)}`)],
    ["reaction_start", (d) => w.reactions.push(`${ms()} ${(d as { name: string }).name}: ${String((d as { why: string }).why).slice(0, 60)}`)],
    ["reaction_end", (d) => w.reactions.push(`${ms()} end ${(d as { name: string }).name}: ${String((d as { outcome?: string }).outcome ?? "").slice(0, 120)}`)]
  ];
  for (const [name, f] of lines) bot.on(name as never, f as never);
  bot.on("physicsTick", onTick);
  bot.on("path_update" as never, onPlan as never);
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const write = client.write;
  client.write = (name: string, params: Record<string, unknown>): void => {
    if (name === "use_item" && bot.heldItem?.name === "ender_pearl") {
      const q = bot.entity.position;
      w.uses.push(`${ms()} at ${q.x.toFixed(2)},${q.y.toFixed(2)},${q.z.toFixed(2)}`);
    }
    write.call(client, name, params);
  };
  w.stop = () => {
    for (const [name, f] of lines) bot.removeListener(name as never, f as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("path_update" as never, onPlan as never);
    client.write = write;
  };
  return w;
}

/** fortressSearch.ts walkWatching's knobs for the walk: the dig and the placement dearer, the passage cost of the open search. */
function searchKnobs(): () => void {
  const bot = arena.bot;
  const movements = bot.pathfinder.movements as unknown as { digCost: number; placeCost: number; exclusionAreasStep: Array<(block: { position?: Vec3 }) => number> };
  const digCost = movements.digCost;
  const placeCost = movements.placeCost;
  movements.digCost = Math.max(digCost, 3);
  movements.placeCost = Math.max(placeCost, 6);
  const full = (x: number, y: number, z: number): boolean => bot.blockAt(new Vec3(x, y, z))?.boundingBox === "block";
  const passage = (block: { position?: Vec3 }): number => {
    const p = block.position;
    if (!p) return 0;
    return (full(p.x + 1, p.y, p.z) && full(p.x - 1, p.y, p.z)) || (full(p.x, p.y, p.z + 1) && full(p.x, p.y, p.z - 1)) ? 1 : 0;
  };
  const noDeeper = (block: { position?: Vec3 }): number => (block.position && block.position.y < 34 ? FORBIDDEN : 0);
  movements.exclusionAreasStep.push(noDeeper, passage);
  return () => {
    movements.digCost = digCost;
    movements.placeCost = placeCost;
    for (const f of [noDeeper, passage]) {
      const k = movements.exclusionAreasStep.indexOf(f);
      if (k >= 0) movements.exclusionAreasStep.splice(k, 1);
    }
  };
}

function record(name: string, rep: number, w: Watch, extra: Record<string, unknown>): Record<string, unknown> {
  const thrown = w.escapes.filter((l) => / pearl to /.test(l)).length;
  const landed = w.escapes.filter((l) => / threw an ender pearl out/.test(l)).length;
  const data = {
    lavaTouches: w.lavaTouches,
    lavaSeconds: r1(w.lavaTicks / 20),
    firstLava: w.firstLava,
    outAfter: w.lavaAt !== null && w.outAt !== null ? r1((w.outAt - w.lavaAt) / 1000) : null,
    thrown,
    landed,
    uses: w.uses,
    minHealth: r1(w.minHealth),
    ...extra,
    escapes: w.escapes.slice(0, 10),
    reactions: w.reactions.slice(0, 10),
    held: w.held.slice(0, 24),
    plan: w.plan.slice(0, 12),
    track: w.track
  };
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
  return data;
}

/** The strip south of the gap: the case strip's goal. */
const STRIP = { x: -595, y: 53, z: -1926 };

for (const [name, start] of [["walk-a", START_A], ["walk-b", START_B], ["walk-c", START_C], ["walk-d", START_D], ["strip", START_D]] as const) {
  if (!want(name)) continue;
  const goal = name === "strip" ? STRIP : GOAL;
  const range = name === "strip" ? 0 : 2;
  for (let rep = 1; rep <= REPS; rep++) {
    test(`delta lava ${name} ${rep}: ${name === "strip" ? "the walk onto the strip south of the gap" : "findFortress's walk to (-592, 53, -1936) with no pickaxe"}: never in the lava, alive`, { timeout: 300_000 }, async () => {
      const bot = arena.bot;
      const patched = await placeBack(start);
      await nether(`kill @e[type=!minecraft:player,${AREA}]`);
      if (CUBE.length === 3) await nether(`summon minecraft:magma_cube ${CUBE[0]} ${CUBE[1]} ${CUBE[2]} {NoAI:1b,NoGravity:1b,Size:0,PersistenceRequired:1b}`);
      await nether(`tp {bot} ${start.x} ${start.y} ${start.z} 180 0`);
      await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - start.x) < 0.3 && Math.abs(bot.entity.position.z - start.z) < 0.3, "at the start", 10000);
      await kit();
      await heal(WALK_HEALTH);
      const deaths0 = deaths;
      const w = watch();
      const undo = searchKnobs();
      const t0 = Date.now();
      let program: string | null = null;
      try {
        arena.body.reflexes.start();
        const r = await arena.body.runProgram(`return await mc.goTo(${JSON.stringify(goal)}, { range: ${range}, bridges: false, boatLowestY: 35, timeoutMs: 30000 });`, { timeoutMs: 40_000 });
        program = `${r.status}${r.error ? `: ${r.error.message.slice(0, 140)}` : ""}`;
        // The escape (if any) to its end, then the burning out.
        const until = Date.now() + 30_000;
        while (Date.now() < until && deaths === deaths0) {
          const quiet = !inLavaNow(bot) && arena.body.reflexes.reacting === null;
          if (quiet && (w.lavaAt === null || Date.now() - w.lastLavaAt > 8_000)) break;
          await sleep(250);
        }
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        undo();
        w.stop();
      }
      const died = deaths > deaths0;
      const p = bot.entity?.position;
      record(name, rep, w, { died, program, at: p && !died ? `${r1(p.x)},${r1(p.y)},${r1(p.z)}` : null, toGoal: p && !died ? r1(Math.hypot(p.x - goal.x, p.z - goal.z)) : null, pearlsLeft: died ? null : inventoryCount(bot, "ender_pearl"), patched, seconds: Math.round((Date.now() - t0) / 1000) });
      if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!died, "alive");
        assert.ok(w.lavaAt === null, `never in the lava (in it at ${w.firstLava})`);
      }
    });
  }
}

/** The case swap: the plan replaced this many ticks into the jump back south, to a goal at the cell north-east of its take-off. */
const SWAP_TICKS = Number(process.env.DELTA11E_SWAP_TICKS ?? 3);
const SWAP_TO = { x: -594, y: 53, z: -1928 };
/** North of the gap, where the run's walk landed: the case swap's first goal. */
const NORTH = { x: -595, y: 53, z: -1928 };

if (want("swap")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`delta lava swap ${rep}: over the gap north and at once back south onto the strip, the plan replaced ${SWAP_TICKS} ticks into that flight: never in the lava, alive`, { timeout: 300_000 }, async () => {
      const bot = arena.bot;
      const patched = await placeBack(START_C);
      await nether(`kill @e[type=!minecraft:player,${AREA}]`);
      await nether(`tp {bot} ${START_C.x} ${START_C.y} ${START_C.z} 180 0`);
      await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.z - START_C.z) < 0.3, "at the start", 10000);
      await kit();
      await heal();
      const deaths0 = deaths;
      const w = watch();
      const kept: string[] = [];
      const onKept = (s: string): void => void kept.push(s.slice(0, 200));
      bot.on("jump_kept" as never, onKept as never);
      // The run's sequence: the jump north over the gap (-7.4 s), landed (-6.7 s), at once the plan back south over it (the
      // danger plan's first), and that plan replaced in the flight (its next one's first node north-east).
      let phase = "north" as "north" | "back" | "flight" | "swapped";
      let landedNorth: string | null = null;
      let takeOff: string | null = null;
      let swapped: string | null = null;
      let airTicks = 0;
      const at = (): string => `${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)}`;
      const onTick = (): void => {
        const e = bot.entity;
        if (!e) return;
        if (phase === "north" && e.onGround && e.position.z < -1927.2) {
          phase = "back";
          landedNorth = at();
          bot.pathfinder.setGoal(new goals.GoalBlock(STRIP.x, STRIP.y, STRIP.z));
        } else if (phase === "back" && !e.onGround && e.velocity.y > 0 && e.position.z < -1926.8) {
          phase = "flight";
          takeOff = at();
          airTicks = 0;
        } else if (phase === "flight" && ++airTicks >= SWAP_TICKS) {
          phase = "swapped";
          swapped = at();
          bot.pathfinder.setGoal(new goals.GoalBlock(SWAP_TO.x, SWAP_TO.y, SWAP_TO.z));
        }
      };
      bot.on("physicsTick", onTick);
      const t0 = Date.now();
      try {
        arena.body.reflexes.start();
        bot.pathfinder.setGoal(new goals.GoalBlock(NORTH.x, NORTH.y, NORTH.z));
        const until = Date.now() + 10_000;
        while (Date.now() < until && deaths === deaths0) {
          if (phase === "swapped" && !inLavaNow(bot) && bot.entity.onGround && arena.body.reflexes.reacting === null && Date.now() - t0 > 2000) break;
          await sleep(100);
        }
        await sleep(1500);
        bot.pathfinder.setGoal(null);
        const quiet = Date.now() + 25_000;
        while (Date.now() < quiet && deaths === deaths0 && (inLavaNow(bot) || arena.body.reflexes.reacting !== null || (w.lavaAt !== null && Date.now() - w.lastLavaAt < 8000))) await sleep(250);
      } finally {
        bot.pathfinder.setGoal(null);
        bot.removeListener("physicsTick", onTick);
        bot.removeListener("jump_kept" as never, onKept as never);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        w.stop();
      }
      const died = deaths > deaths0;
      const p = bot.entity?.position;
      record("swap", rep, w, { died, phase, landedNorth, takeOff, swapped, kept, at: p && !died ? `${r1(p.x)},${r1(p.y)},${r1(p.z)}` : null, healthEnd: died ? 0 : r1(bot.health), patched, seconds: Math.round((Date.now() - t0) / 1000) });
      if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!died, "alive");
        assert.equal(phase, "swapped", "the plan replaced in the flight back");
        assert.ok(w.lavaAt === null, `never in the lava (in it at ${w.firstLava})`);
      }
    });
  }
}

if (want("escape")) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`delta lava escape ${rep}: in the run's lava cell with 3 pearls: out in under 2 s, alive`, { timeout: 300_000 }, async () => {
      const bot = arena.bot;
      const patched = await placeBack(START_B);
      await nether(`kill @e[type=!minecraft:player,${AREA}]`);
      await nether(`tp {bot} ${START_B.x} ${START_B.y} ${START_B.z} 180 0`);
      await eventually(() => bot.entity.onGround, "at the start", 10000);
      await kit(PEARLS);
      await heal(18);
      const deaths0 = deaths;
      const w = watch();
      const t0 = Date.now();
      try {
        arena.body.reflexes.start();
        await nether(`tp {bot} ${IN_LAVA.x} ${IN_LAVA.y} ${IN_LAVA.z} 180 0`);
        // The escape, then the burning out (15 s of fire after the lava).
        const until = Date.now() + 40_000;
        while (Date.now() < until && deaths === deaths0) {
          const quiet = !inLavaNow(bot) && arena.body.reflexes.reacting === null;
          if (w.lavaAt !== null && quiet && Date.now() - w.lastLavaAt > 17_000) break;
          await sleep(250);
        }
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        w.stop();
      }
      const died = deaths > deaths0;
      const p = bot.entity?.position;
      const data = record(PEARLS === 3 ? "escape" : `escape-p${PEARLS}`, rep, w, { died, at: p && !died ? `${r1(p.x)},${r1(p.y)},${r1(p.z)}` : null, healthEnd: died ? 0 : r1(bot.health), pearlsLeft: died ? null : inventoryCount(bot, "ender_pearl"), patched, seconds: Math.round((Date.now() - t0) / 1000) });
      if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!died, "alive");
        assert.ok(w.lavaAt !== null, "in the lava, as the run");
        assert.ok(data.outAfter !== null && (data.outAfter as number) < 2, `out of the lava in under 2 s (${String(data.outAfter)})`);
      }
    });
  }
}
