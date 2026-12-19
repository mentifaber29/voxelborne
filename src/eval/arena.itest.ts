// The fortress arena on a server (5u, src/eval/arena): the reset gives the same ground twice in a row
// and leaves nothing of a run before it; the waves and the steady stream spawn where and as many as
// set and stop at their caps; the drills put the mobs where they should be; the natural ground is
// the fortress the world made (its structure there), the copy has none. Needs a pool server (run
// under the server's lock); every command goes to that server only.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { RconClient } from "../server/rcon";
import { onFire } from "../body/threats";
import { FORTRESS_KEPT } from "../body/testing/fortressFixture";
import { loadEvalConfig } from "./config";
import { connectBot, disconnect } from "./runner";
import { prepareBot } from "./setup";
import { ARENA_START, DRILLS, NO_PRESSURE, SPAWNERS, type ArenaSpec, type DrillName, type Pressure } from "./arena/knobs";
import { countLeftBehind, placeOf, resetBox, toWorld, type GroundPlace } from "./arena/ground";
import { ArenaRun, parseCount } from "./arena/run";
import { fortressSpots } from "./arena/spots";
import { summonArmed } from "../body/testing/spawnHand";

let bot: Bot;
let rcon: RconClient;
const records: Array<{ type: string; data: Record<string, unknown> }> = [];
const trace = (type: string, data: Record<string, unknown> = {}): void => void records.push({ type, data });
const nether = (command: string): Promise<string> => rcon.send(`execute in minecraft:the_nether run ${command}`);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function eventually(check: () => boolean, what: string, ms = 10000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) assert.fail(`timed out waiting for ${what}`);
    await sleep(100);
  }
}

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "ArenaTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  // Leave the bot in the overworld, so the next test run does not join in the Nether.
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, () => undefined).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

/** The arena's start for a spec, as a run's setup does it. */
async function setUp(spec: ArenaSpec): Promise<void> {
  records.length = 0;
  await prepareBot(bot, rcon, { arena: spec, give: [{ item: "minecraft:iron_sword", count: 1 }], rekitOnRespawn: false }, undefined, trace);
}

/**
 * The arena's kept box as the bot's client has it (the start sees all of it): each cell's block
 * state, with what the game itself changes in the seconds after the clone read alike: flowing lava
 * as air, fire and the mushrooms as air, nether wart at any age as one. The lava's flows run off and
 * settle over seconds (on the copy, falls at the box's edges whose sources lie outside it drain
 * away; measured: 82 cells between two reads at the same age, all lava to air or air to lava or one
 * flow level to another, none a source); the plants and fire go by random ticks (measured: one red
 * mushroom there after one reset and popped off before the read after the other). Every other block
 * is compared by its state.
 */
async function readBox(place: GroundPlace): Promise<Int32Array> {
  const K = FORTRESS_KEPT;
  const out = new Int32Array((K.x1 - K.x0 + 1) * (K.y1 - K.y0 + 1) * (K.z1 - K.z0 + 1));
  const v = new Vec3(0, 0, 0);
  const lava = bot.registry.blocksByName.lava;
  const asAir = new Set(["red_mushroom", "brown_mushroom", "fire", "soul_fire"].map((n) => bot.registry.blocksByName[n].id));
  const wart = bot.registry.blocksByName.nether_wart.id;
  let i = 0;
  let missing = 0;
  for (let y = K.y0; y <= K.y1; y++) {
    for (let z = K.z0; z <= K.z1; z++) {
      for (let x = K.x0; x <= K.x1; x++) {
        v.set(x + place.dx, y, z + place.dz);
        const b = bot.blockAt(v);
        if (!b) missing++;
        const flowing = b !== null && b.type === lava.id && (b.getProperties() as { level?: number }).level !== 0;
        out[i++] = b === null ? -1 : flowing || asAir.has(b.type) ? 0 : b.type === wart ? -2 : b.stateId;
      }
    }
    // A long read gives the event loop back (keepalive).
    if (y % 8 === 0) await new Promise((r) => setImmediate(r));
  }
  assert.equal(missing, 0, "the whole box at the client");
  return out;
}

/** The cells where two reads differ, the first few named. */
function differ(a: Int32Array, b: Int32Array, place: GroundPlace): { n: number; first: string[] } {
  const K = FORTRESS_KEPT;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const states = (bot.registry as unknown as { blocksByStateId: Record<number, { name: string }> }).blocksByStateId;
  let n = 0;
  const first: string[] = [];
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    n++;
    if (first.length < 12) first.push(`${K.x0 + (i % W) + place.dx},${K.y0 + Math.floor(i / (W * D))},${K.z0 + (Math.floor(i / W) % D) + place.dz} ${states[a[i]]?.name ?? a[i]} to ${states[b[i]]?.name ?? b[i]}`);
  }
  return { n, first };
}

/** How many entities matching the selector's filter are in the reset box (the Nether). */
async function inBox(place: GroundPlace, filter: string): Promise<number> {
  const b = resetBox(place);
  return parseCount(await nether(`execute if entity @e[${filter},x=${b.x0},y=0,z=${b.z0},dx=${b.x1 - b.x0},dy=128,dz=${b.z1 - b.z0}]`));
}

describe("the arena's ground (5u)", () => {
  test("the reset gives the same ground twice in a row, and nothing is left of a run before it (blocks, mobs, drops, foreign blocks)", async () => {
    const place = placeOf("copy");
    await setUp({ level: "easy" });
    const reset1 = records.find((r) => r.type === "arena_reset")?.data;
    console.log(`ARENA reset 1: ${JSON.stringify(reset1)}`);
    assert.equal(normalizeDimension(bot.game.dimension), "the_nether");
    const start = toWorld(ARENA_START, place);
    assert.ok(bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 2, `at the start: ${bot.entity.position}`);
    assert.ok(bot.findBlock({ matching: bot.registry.blocksByName.respawn_anchor.id, maxDistance: 3 }), "the anchor beside the start");
    // Each read at the same age after its reset.
    await sleep(4000);
    const first = await readBox(place);

    // A run before: blocks dug and placed in the fortress and round it, a respawn anchor, mobs, drops, a spawner emptied.
    const c = toWorld({ x: 10730, y: 61, z: 14515 }, place);
    await nether(`fill ${c.x} ${c.y - 1} ${c.z - 1} ${c.x + 4} ${c.y - 1} ${c.z + 1} minecraft:air`);
    await nether(`fill ${c.x} ${c.y} ${c.z} ${c.x + 2} ${c.y + 2} ${c.z} minecraft:cobblestone`);
    const b = resetBox(place);
    await nether(`forceload add ${b.x0} ${b.z0} ${b.x0 + 8} ${b.z0 + 8}`);
    await sleep(2000);
    await nether(`setblock ${b.x0 + 2} 100 ${b.z0 + 2} minecraft:cobblestone`);
    await nether(`setblock ${b.x0 + 3} 100 ${b.z0 + 2} minecraft:oak_planks`);
    await nether(`setblock ${c.x + 6} ${c.y} ${c.z} minecraft:respawn_anchor`);
    for (let i = 0; i < 3; i++) await summonArmed(nether, `summon minecraft:wither_skeleton ${c.x + 8 + i} ${c.y} ${c.z}`);
    await nether(`summon minecraft:blaze ${c.x + 4} ${c.y} ${c.z + 1}`);
    await nether(`summon minecraft:item ${c.x + 1} ${c.y} ${c.z + 1} {Item:{id:"minecraft:blaze_rod",count:2}}`);
    await nether(`summon minecraft:item ${b.x0 + 2} 101 ${b.z0 + 2} {Item:{id:"minecraft:cobblestone",count:9}}`);
    const sp = toWorld(SPAWNERS[0], place);
    await nether(`setblock ${sp.x} ${sp.y} ${sp.z} minecraft:air`);
    await nether(`forceload remove ${b.x0} ${b.z0} ${b.x0 + 8} ${b.z0 + 8}`);
    await sleep(1000);
    const messed = differ(first, await readBox(place), place);
    assert.ok(messed.n >= 15, `the run before changed the ground: ${messed.n} cells (${messed.first.join("; ")})`);
    assert.ok((await countLeftBehind((cmd) => rcon.send(cmd), place)).box >= 4, "its cobblestone counted");

    // The reset (the next run's setup), twice.
    for (const pass of [2, 3]) {
      await setUp({ level: "easy" });
      await sleep(4000);
      const d = differ(first, await readBox(place), place);
      console.log(`ARENA reset ${pass}: ${JSON.stringify(records.find((r) => r.type === "arena_reset")?.data)}; cells that differ from reset 1 (flowing lava aside): ${d.n} ${d.first.join("; ")}`);
      assert.equal(d.n, 0, `reset ${pass}: every cell of the kept box as after reset 1: ${d.first.join("; ")}`);
      const left = await countLeftBehind((cmd) => rcon.send(cmd), place);
      assert.deepEqual(left, { box: 0, spawners: [0, 0] }, `reset ${pass}: no cobblestone in the reset box`);
      // No drop of the run before (its rods, its cobblestone); the game's own (a mushroom by lava that
      // pops off at a random tick, measured once) are named.
      assert.equal(await inBox(place, `type=minecraft:item,nbt={Item:{id:"minecraft:blaze_rod"}}`), 0, `reset ${pass}: the rods dropped before are gone`);
      assert.equal(await inBox(place, `type=minecraft:item,nbt={Item:{id:"minecraft:cobblestone"}}`), 0, `reset ${pass}: the cobblestone dropped before is gone`);
      const items = await inBox(place, "type=minecraft:item");
      if (items > 0) {
        const b2 = resetBox(place);
        console.log(`ARENA reset ${pass}: ${items} item(s) the game dropped since the sweep: ${await nether(`data get entity @e[type=minecraft:item,limit=1,x=${b2.x0},y=0,z=${b2.z0},dx=${b2.x1 - b2.x0},dy=128,dz=${b2.z1 - b2.z0}] Item`)}`);
      }
      assert.ok(items <= 2, `reset ${pass}: ${items} items`);
      assert.equal(await inBox(place, "type=minecraft:wither_skeleton"), 0, `reset ${pass}: no wither skeleton`);
      assert.equal(await inBox(place, "type=minecraft:blaze"), 0, `reset ${pass}: no blaze`);
      assert.equal(await inBox(place, "tag=arena_wave"), 0);
      // The spawners as the level wants them (blazes), the master copy's empty ones notwithstanding.
      for (const s of SPAWNERS) {
        const w = toWorld(s, place);
        assert.match(await nether(`data get block ${w.x} ${w.y} ${w.z} SpawnData`), /minecraft:blaze/, `the spawner at ${w.x},${w.y},${w.z}`);
      }
      assert.equal(await nether(`execute if block ${b.x0 + 2} 100 ${b.z0 + 2} minecraft:air`).then((o) => /passed/i.test(o) || /not loaded/i.test(o)), true);
    }
  });

  test("the natural ground is the fortress the world made (its structure there, the game's own fortress spawning); the copy has none; both basalt deltas", async () => {
    const structure = `if predicate {condition:"minecraft:location_check",predicate:{structures:"minecraft:fortress"}}`;
    await setUp({ level: "natural" });
    const natural = placeOf("natural");
    const corridor = toWorld({ x: 10730, y: 61, z: 14515 }, natural);
    assert.match(await nether(`execute positioned ${corridor.x} ${corridor.y} ${corridor.z} ${structure}`), /passed/i, "the natural ground: in a fortress piece");
    assert.match(await nether(`execute if biome ${corridor.x} ${corridor.y} ${corridor.z} minecraft:basalt_deltas`), /passed/i);
    const start = toWorld(ARENA_START, natural);
    assert.ok(bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 2, `at the natural start: ${bot.entity.position}`);
    await setUp({ level: "easy" });
    const copy = placeOf("copy");
    for (const p of [{ x: 10730, y: 61, z: 14515 }, { x: 10755, y: 60, z: 14539 }, { x: 10705, y: 58, z: 14482 }]) {
      const w = toWorld(p, copy);
      assert.match(await nether(`execute positioned ${w.x} ${w.y} ${w.z} ${structure}`), /failed/i, `the copy: no fortress piece at ${w.x},${w.y},${w.z}`);
      assert.match(await nether(`execute if biome ${w.x} ${w.y} ${w.z} minecraft:basalt_deltas`), /passed/i, `the copy's biome at ${w.x},${w.y},${w.z}`);
    }
  });
});

describe("the arena's pressure (5u)", () => {
  const place = placeOf("copy");
  /** In the long corridor, the bot in creative: the mobs leave it alone and it cannot die. */
  const HERE = { x: 10732, y: 61, z: 14515 };

  async function standInCorridor(): Promise<void> {
    await setUp({ level: "easy" });
    await rcon.send(`gamemode creative ${bot.username}`);
    const w = toWorld(HERE, place);
    await nether(`tp ${bot.username} ${w.x + 0.5} ${w.y} ${w.z + 0.5}`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(w.x + 0.5, w.y, w.z + 0.5)) < 1, "the bot in the corridor");
    await sleep(2000);
  }

  after(async () => {
    await rcon.send(`gamemode survival ${bot.username}`).catch(() => undefined);
  });

  test("a wave spawns as many as set, on fortress spots in the band round the bot, each kind armed as the game arms it, and stops at its cap", async () => {
    await standInCorridor();
    const pressure: Pressure = { ...NO_PRESSURE, caps: { wither_skeleton: 5, blaze: 2 }, capRadius: 48, band: [8, 24] };
    const run = new ArenaRun(bot, (c) => rcon.send(c), { level: "easy" }, trace, { pressure, meter: false, random: Math.random });
    await run.begin();
    try {
      const first = await run.spawnGroup("wither_skeleton", 3, "wave");
      assert.deepEqual([first.asked, first.spawned, first.near], [3, 3, 0]);
      assert.equal(await inBox(place, "type=minecraft:wither_skeleton,tag=arena_wave"), 3);
      // Where: each on a spot the knobs allow for its kind, in the band round the bot.
      const spawn = records.filter((r) => r.type === "arena_spawn").pop()!.data as { at: number[][]; spot: string };
      const spots = new Map(fortressSpots().map((s) => [`${s.x + place.dx},${s.y},${s.z + place.dz}`, s.kind]));
      const me = bot.entity.position;
      for (const [x, y, z] of spawn.at) {
        assert.ok(["corridor", "bridge", "spawner"].includes(spots.get(`${x},${y},${z}`) ?? ""), `${x},${y},${z} is a spot`);
        const d = Math.hypot(x + 0.5 - me.x, y - me.y, z + 0.5 - me.z);
        assert.ok(d >= 8 - 0.5 && d <= 24 + 0.5, `${x},${y},${z} at ${d.toFixed(1)} from the bot`);
        assert.ok(Math.hypot(x - spawn.at[0][0], z - spawn.at[0][2]) <= 3, "one place for the group");
      }
      // The client sees them there.
      await eventually(() => Object.values(bot.entities).filter((e) => e.name === "wither_skeleton").length >= 3, "the client sees 3 wither skeletons");
      for (const e of Object.values(bot.entities).filter((x) => x.name === "wither_skeleton")) assert.ok(spawn.at.some(([x, y, z]) => Math.hypot(e.position.x - (x + 0.5), e.position.z - (z + 0.5)) < 2.5 && Math.abs(e.position.y - y) < 2), `${e.position} by a spawn cell`);
      // Armed as the game arms its own: a stone sword.
      assert.match(await nether(`data get entity @e[type=minecraft:wither_skeleton,tag=arena_wave,limit=1]`), /stone_sword/);
      // The cap: 5, 3 near, so 2 more of 3; then none.
      const second = await run.spawnGroup("wither_skeleton", 3, "wave");
      assert.deepEqual([second.asked, second.spawned, second.near], [3, 2, 3]);
      const third = await run.spawnGroup("wither_skeleton", 4, "wave");
      assert.deepEqual([third.spawned, third.near], [0, 5]);
      assert.equal(await inBox(place, "type=minecraft:wither_skeleton"), 5);
      const blazes = await run.spawnGroup("blaze", 3, "wave");
      assert.deepEqual([blazes.spawned, blazes.cap], [2, 2]);
      assert.equal((await run.spawnGroup("blaze", 1, "wave")).spawned, 0);
      // A skeleton carries its bow.
      assert.equal((await run.spawnGroup("skeleton", 1, "wave")).spawned, 1);
      assert.match(await nether(`data get entity @e[type=minecraft:skeleton,tag=arena_wave,limit=1]`), /"minecraft:bow"|minecraft:bow/);
    } finally {
      await run.stop(false);
      await nether(`kill @e[type=!minecraft:player,tag=arena_wave]`);
    }
  });

  test("the steady stream and the waves on their clock: one every beat until the cap, then nothing more", async () => {
    await standInCorridor();
    const pressure: Pressure = {
      ...NO_PRESSURE,
      steadyEverySeconds: 1,
      // Wither skeletons and blazes: on the copy neither spawns of itself (no fortress there; the
      // spawners further than 16), while its basalt deltas' magma cubes would count in the cap.
      steadyWeights: { wither_skeleton: 1 },
      waveEverySeconds: 3,
      waveJitterSeconds: 0,
      wave: { blaze: [2, 2] },
      firstAfterSeconds: 1,
      caps: { wither_skeleton: 3, blaze: 4 },
      capRadius: 48,
      band: [8, 30]
    };
    const run = new ArenaRun(bot, (c) => rcon.send(c), { level: "easy" }, trace, { pressure, meter: false });
    records.length = 0;
    await run.begin();
    await sleep(12000);
    await run.stop(false);
    const spawns = records.filter((r) => r.type === "arena_spawn").map((r) => r.data as { source: string; kind: string; spawned: number; near: number });
    const steady = spawns.filter((s) => s.source === "steady");
    const waves = spawns.filter((s) => s.source === "wave");
    console.log(`ARENA steady ${steady.map((s) => `${s.spawned}/${s.near}`).join(" ")}; waves ${waves.map((s) => `${s.spawned}/${s.near}`).join(" ")}`);
    // About one a second for 11 s (the beat is 1 s, a beat that runs long is skipped).
    assert.ok(steady.length >= 8, `${steady.length} steady beats`);
    assert.equal(steady.reduce((n, s) => n + s.spawned, 0), 3, "wither skeletons up to their cap of 3");
    assert.ok(steady.slice(-3).every((s) => s.spawned === 0 && s.near >= 3), "then none");
    assert.ok(waves.length >= 3, `${waves.length} waves`);
    assert.equal(waves.reduce((n, s) => n + s.spawned, 0), 4, "blazes in waves of 2 up to their cap of 4");
    assert.equal(await inBox(place, "type=minecraft:wither_skeleton,tag=arena_steady"), 3);
    assert.equal(await inBox(place, "type=minecraft:blaze,tag=arena_wave"), 4);
    await nether(`kill @e[type=!minecraft:player,tag=arena_steady]`);
    await nether(`kill @e[type=!minecraft:player,tag=arena_wave]`);
  });
});

describe("the drills (5u)", () => {
  const place = placeOf("copy");
  for (const name of Object.keys(DRILLS) as DrillName[]) {
    test(`${name}: the bot at its place, the seals laid, each mob where the drill puts it${DRILLS[name].fire ? ", the bot burning at its health" : ""}`, async () => {
      const drill = DRILLS[name];
      await setUp({ drill: name });
      const at = toWorld(drill.bot, place);
      assert.ok(bot.entity.position.distanceTo(new Vec3(at.x + 0.5, at.y, at.z + 0.5)) < 1, `at the drill's place: ${bot.entity.position}`);
      // A death in the drill wakes the bot at the arena's start: the anchor stands there.
      const anchor = records.find((r) => r.type === "arena_start")?.data.anchor as number[] | null;
      const start = toWorld(ARENA_START, place);
      assert.ok(anchor && Math.hypot(anchor[0] - start.x, anchor[2] - start.z) <= 2, `the anchor by the start: ${JSON.stringify(anchor)}`);
      for (const s of drill.seals) {
        const a = toWorld(s.from, place);
        const b = toWorld(s.to, place);
        for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) for (let z = a.z; z <= b.z; z++) assert.equal(bot.blockAt(new Vec3(x, y, z))?.name, "nether_bricks", `${s.why}: ${x},${y},${z}`);
      }
      for (const s of SPAWNERS) {
        const w = toWorld(s, place);
        const data = await nether(`data get block ${w.x} ${w.y} ${w.z} SpawnData`);
        if (drill.spawners === "off") assert.doesNotMatch(data, /minecraft:blaze/, "the spawner empty");
      }
      const run = new ArenaRun(bot, (c) => rcon.send(c), { drill: name }, trace, { meter: false });
      records.length = 0;
      await run.begin();
      try {
        const scene = records.find((r) => r.type === "arena_drill")?.data as { mobs: Array<{ came: boolean }> };
        assert.ok(scene.mobs.every((m) => m.came), "every mob summoned");
        for (const m of drill.mobs) {
          const w = toWorld(m.at, place);
          const n = parseCount(await nether(`execute positioned ${w.x + 0.5} ${w.y} ${w.z + 0.5} if entity @e[type=minecraft:${m.kind},tag=arena_drill,distance=..2]`));
          assert.ok(n >= 1, `a ${m.kind} at ${w.x},${w.y},${w.z}`);
        }
        const kinds = new Map<string, number>();
        for (const m of drill.mobs) kinds.set(m.kind, (kinds.get(m.kind) ?? 0) + 1);
        for (const [kind, n] of kinds) assert.equal(await inBox(place, `type=minecraft:${kind},tag=arena_drill`), n, `${n} ${kind}`);
        for (const m of drill.mobs.filter((x) => x.size !== undefined)) {
          const w = toWorld(m.at, place);
          assert.match(await nether(`data get entity @e[type=minecraft:magma_cube,tag=arena_drill,limit=1,sort=nearest,x=${w.x + 0.5},y=${w.y},z=${w.z + 0.5}] Size`), new RegExp(`: ${m.size}$`));
        }
        if (drill.health !== undefined) assert.ok(bot.health <= drill.health + 0.5, `health ${bot.health}`);
        if (drill.fire) await eventually(() => onFire(bot.entity), "the bot burning", 4000);
      } finally {
        await run.stop(false);
        await nether(`kill @e[type=!minecraft:player,tag=arena_drill]`);
        await rcon.send(`effect give ${bot.username} minecraft:instant_health 1 10 true`);
      }
    });
  }
});
