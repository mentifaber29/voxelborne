// Round 14r on the server: the bot's nether portal inside 14l's fortress zone, the goTo home without a flag (z14e-s5, the line
// d64ef2a1, server 5, 152.5 min; docs/phases/14r.md). In the run the game made the arrival portal (its cell (1321, 66, 534), the
// opening x 1320..1321, y 66..68) in the fortress's east-west corridor; 47 min after the rods, with 8 rods and 15 pearls, the
// model's mc.goTo({ x: 1321, y: 66, z: 534 }, { range: 4, timeoutMs: 180000 }) home was refused ("into the nether fortress
// about (1324, 513) ..."), and the same with {fortress: true} walked. The owner (2026-11-30, translated): "and a portal that lies
// in a no-go zone should not be blocked".
//
// The place is 14o's fixture 14o-z14e-s5-corridor (server 5's world copy at the death: x 1296..1366, y 52..82, z 466..550, the
// portal and its corridor in it), laid in place before each rep by its differences (14o's laySite), its two blaze spawners set
// as nether bricks; natural spawning off, easy, vanilla perception, no mobs (a rule, not a fight). The run's kit (14o's: 8
// rods, 15 pearls, full iron). The fortress book seeded with what the run's eyes saw (testing/z14eSeen.ts: 1478 blocks in 119
// cells, its zone about (1323, 508), 111 round), the rods' cooloff over: 14l's zone acts as in the run. The portal of the visit
// noted as mc.enterPortal's arrival notes it (warpedForest.ts noteNetherArrival at the run's (1321.6, 66, 534.5)).
// The bot where the run's walks were cut, inside the zone (the fixture lies wholly in it): PORTAL14R_FROM "north" (default: the
// corridor's north end, the flight's start at turn 171, (1333.5, 66, 495.5)), "lower" (the lower corridor where turn 170's walk
// was cut, (1328.5, 60, 488.5)), or both ("north,lower"). From there the goTo is "deeper into" the zone on the line (the refusal
// from outside, "into", is the unit test's: portalZone14r.test.ts).
// The model's call: the run's first, without {fortress: true}; cut by a reflex, 3 s, the same call again; a rep ends at the walk's
// own end (ok or an error), or at PORTAL14R_MS (default 90 s). A bot that stands in the portal is put out of it at once (no trip:
// the overworld's other side is no part of this).
// Arms (PORTAL14R_ARMS, default "line,fix", alternating which comes first): "line" portalZoneKnobs.open off; "fix" on.
// Asserted: the line refused every rep ("deeper into the nether fortress", no step walked); the fix walked every rep without the
// flag and ended within 4.5 of the portal's cell, no fortress zone acting while the walk ran.
// Env: PORTAL14R_REPS (pairs, default 2), PORTAL14R_LOG (an event and tick log).
// Run: npx tsx tools/coordinator/lockrun.ts 9 "14r portal" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/portalZone14r.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { bastionKnobs, fortressZoneKnobs, fortressZones, forgetBastions, noteFortressCells } from "./bastion";
import * as bastionModule from "./bastion";
import { forgetCaution } from "./caution";
import { forgetFortressSightings } from "./fortressSight";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { Z14E_SEEN_CELLS } from "./testing/z14eSeen";
import { netherPortalOf, noteNetherArrival, resetWarpedForest } from "./warpedForest";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const ARMS = (process.env.PORTAL14R_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.PORTAL14R_REPS ?? 2));
const CASE_MS = Number(process.env.PORTAL14R_MS ?? 90_000);
const LOG = process.env.PORTAL14R_LOG ?? "";
const SITE = "14o-z14e-s5-corridor";
const TAG = "p14r";
const MODEL_TURN_MS = 3000;
const SPAWNERS: P[] = [
  { x: 1292, y: 63, z: 507 },
  { x: 1320, y: 69, z: 542 }
];
/** The portal's cell (the arrival's feet, at the bottom of the opening) and where mc.enterPortal's trip put the bot in it. */
const PORTAL: P = { x: 1321, y: 66, z: 534 };
const ARRIVAL: P = { x: 1321.6, y: 66, z: 534.5 };
/** The run's first call home, without the flag. */
const GO = "const r = await mc.goTo({ x: 1321, y: 66, z: 534 }, { range: 4, timeoutMs: 180000 });\nreturn { position: r.position, distance: r.distance };";
const FROM: Record<string, P> = {
  north: { x: 1333.5, y: 66, z: 495.5 },
  lower: { x: 1328.5, y: 60, z: 488.5 }
};
const PLACES = (process.env.PORTAL14R_FROM ?? "north").split(",").map((s) => s.trim()).filter((s) => s in FROM);

// The round's knob (the line has none: the file runs on both, the fix skipped there).
const roundKnobs = (bastionModule as unknown as { portalZoneKnobs?: { open: boolean } }).portalZoneKnobs ?? null;
const roundWere = roundKnobs ? { ...roundKnobs } : null;
const bastionWere = { ...bastionKnobs };
const zoneWere = { ...fortressZoneKnobs };

function setArm(arm: string): void {
  Object.assign(bastionKnobs, bastionWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  // The run's rods were 47 min old: the zone's cooloff long over.
  fortressZoneKnobs.cooloffMs = 0;
  if (roundKnobs) roundKnobs.open = arm === "fix";
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};

before(async () => {
  arena = await openArena("Portal14r");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(bastionKnobs, bastionWere);
  Object.assign(fortressZoneKnobs, zoneWere);
  if (roundKnobs && roundWere) Object.assign(roundKnobs, roundWere);
  if (arena) {
    setPerception(arena.bot, OPEN);
    resetWarpedForest(arena.bot);
  }
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearSite(readSite(SITE)).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it. */
async function clearSite(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const isSpawner = (x: number, y: number, z: number): boolean => SPAWNERS.some((s) => s.x === x && s.y === y && s.z === z);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14o's layDiff, the spawners as nether bricks. */
async function layDiff(site: SiteFixture): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    let run: { x0: number; x1: number; state: string } | null = null;
    const flush = (): void => {
      if (!run) return;
      const cmd = run.x0 === run.x1 ? `setblock ${run.x0} ${y} ${z} ${run.state}` : `fill ${run.x0} ${y} ${z} ${run.x1} ${y} ${z} ${run.state}`;
      (liquidOf(run.state) ? liquids : solids).push(cmd);
      run = null;
    };
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const want = isSpawner(x, y, z) ? "minecraft:nether_bricks" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client): 14o's. */
async function laySite(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  // The server's own Nether's lava round the box kept out: the ring and the layer over the box, where they hold lava, netherrack.
  for (const [a, b] of [
    [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
  ] as Array<[P, P]>) {
    const area = (b.x - a.x + 1) * (b.z - a.z + 1);
    const dy = Math.max(1, Math.floor(32768 / area));
    for (let y = a.y; y <= b.y; y += dy) await nether(`fill ${a.x} ${y} ${a.z} ${b.x} ${Math.min(b.y, y + dy - 1)} ${b.z} minecraft:netherrack replace minecraft:lava`).catch(() => "");
  }
  const t = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  if (passes[passes.length - 1] > 400) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite(site);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z14e-s5's kit on the way home (14o's runKit: the observation of turn 171), the iron pickaxe in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "iron_helmet", 138], ["chest", "iron_chestplate", 136], ["legs", "iron_leggings", 121], ["feet", "iron_boots", 91]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 63)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["crafting_table", 1, undefined], ["oak_boat", 1, undefined], ["iron_pickaxe", 1, 116], ["iron_sword", 1, 160], ["cooked_porkchop", 23, undefined], ["netherrack", 64, undefined], ["iron_sword", 1, 18], ["cooked_beef", 9, undefined], ["cobblestone", 18, undefined]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 250)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 26)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63)}`);
  for (const [item, n] of [["netherrack", 106], ["coal", 19], ["arrow", 16], ["gravel", 16], ["ender_pearl", 15], ["oak_log", 12], ["feather", 10], ["iron_ingot", 10], ["blaze_rod", 8], ["basalt", 4], ["bone", 3], ["gold_ingot", 3], ["oak_door", 3], ["oak_planks", 3], ["blackstone", 2], ["bow", 1], ["crimson_fungus", 1], ["furnace", 1], ["warped_roots", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the run's kit", 10000);
  bot.setQuickBarSlot(2);
  await readyShield(bot).catch(() => false);
}

function inPortal(): boolean {
  const bot = arena.bot;
  const feet = bot.entity.position.floored();
  return bot.blockAt(feet)?.name === "nether_portal" || bot.blockAt(feet.offset(0, 1, 0))?.name === "nether_portal";
}

interface Outcome {
  arm: string;
  from: string;
  refused: boolean;
  status: string;
  words: string;
  programs: number;
  reached: boolean;
  reachedAt: number;
  distance: number;
  walked: number;
  zonesWhileWalking: number;
  zonesAtStart: number;
  putOutOfPortal: number;
  where: string;
  seconds: number;
}

async function runRep(arm: string, from: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  const start = FROM[from];
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  const site = readSite(SITE);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await laySite(site);
  await runKit();
  await nether(`tp {bot} ${start.x} ${start.y} ${start.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x, start.y, start.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await clearSite(site);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  noteFortressCells(bot, Z14E_SEEN_CELLS);
  // The visit's portal, as mc.enterPortal's arrival notes it.
  resetWarpedForest(bot);
  noteNetherArrival(bot, ARRIVAL);
  assert.deepEqual(netherPortalOf(bot), PORTAL);
  setArm(arm);
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  arena.body.reflexes.start();
  await eventually(() => fortressZones(bot).length > 0, "the fortress's zone acting", 5000).catch(() => undefined);
  const zonesAtStart = fortressZones(bot).length;
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  log(`==== rep ${rep} arm ${arm} from ${from} ${fmt(bot.entity.position)} knob ${JSON.stringify(roundKnobs)} zones ${zonesAtStart} portal ${JSON.stringify(netherPortalOf(bot))}`);
  const onStart = (d: { name: string; why: string }): void => log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  let over = false;
  let status = "";
  let words = "";
  let refused = false;
  let programs = 0;
  let reachedAt = -1;
  let walking = false;
  let zonesWhileWalking = 0;
  let putOut = 0;
  let walked = 0;
  let last = bot.entity.position.clone();
  const model = (async (): Promise<void> => {
    while (!over) {
      walking = true;
      programs++;
      const r = await arena.body.runProgram(GO, { timeoutMs: 240_000 }).catch((error: unknown) => ({ status: "error", error: { code: "throw", message: String(error) } }));
      walking = false;
      const res = r as { status: string; error?: { code?: string; message?: string }; value?: unknown };
      status = res.status;
      words = res.error ? `${res.error.code ?? ""}: ${res.error.message ?? ""}` : JSON.stringify(res.value ?? "");
      log(`${sec().toFixed(2)} PROGRAM ${status} ${words.slice(0, 400)}`);
      if (status === "ok") {
        reachedAt = r1(sec());
        break;
      }
      if (res.error?.code === "unreachable" && /nether fortress/.test(res.error.message ?? "")) {
        refused = true;
        break;
      }
      if (status === "error") break;
      // Cut by a reflex: the model's turn, then the same call again.
      await sleep(MODEL_TURN_MS);
    }
  })();
  let tick = 0;
  try {
    while (sec() * 1000 < CASE_MS && reachedAt < 0 && !refused && !(status === "error" && !walking)) {
      const p = bot.entity.position;
      walked += p.distanceTo(last);
      last = p.clone();
      // The zones acting while the walk moves (the pathfinder's goal under way; not the program's start before the walk).
      if (walking && bot.pathfinder?.isMoving?.()) zonesWhileWalking = Math.max(zonesWhileWalking, fortressZones(bot).length);
      if (inPortal()) {
        // No trip: out of the portal at once, to the cell before it.
        putOut++;
        await nether(`tp {bot} 1321.5 66 532.5`);
        log(`${sec().toFixed(2)} PUT OUT of the portal`);
      }
      if (tick % 4 === 0) log(`${sec().toFixed(2)} T ${fmt(p)} h${r1(bot.health)} ${bot.entity.onGround ? "G" : "A"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} zones ${fortressZones(bot).length}`);
      tick++;
      await sleep(250);
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
  }
  const seconds = sec();
  const end = bot.entity.position;
  const distance = r1(end.distanceTo(new Vec3(PORTAL.x + 0.5, PORTAL.y, PORTAL.z + 0.5)));
  const where = fmt(end);
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(10000)]);
  const out: Outcome = {
    arm,
    from,
    refused,
    status,
    words: words.slice(0, 220),
    programs,
    reached: reachedAt >= 0 && distance <= 4.5,
    reachedAt,
    distance,
    walked: r1(walked),
    zonesWhileWalking,
    zonesAtStart,
    putOutOfPortal: putOut,
    where,
    seconds: r1(seconds)
  };
  const line = `MEASURE rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("14r: the goTo home to the bot's portal inside the fortress's zone (z14e-s5), the line against the fix", { timeout: 2 * 3600_000 }, async (t) => {
  const arms = roundKnobs ? ARMS : ARMS.filter((a) => a === "line");
  if (!roundKnobs) t.diagnostic("the tree has no 14r knob: the line only");
  const all: Outcome[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    for (const from of PLACES) {
      for (const arm of rep % 2 === 1 ? arms : [...arms].reverse()) all.push(await runRep(arm, from, rep));
    }
  }
  for (const arm of arms) {
    const of = all.filter((o) => o.arm === arm);
    const line = `SUMMARY ${arm}: ${of.length} reps, ${of.filter((o) => o.refused).length} refused, ${of.filter((o) => o.reached).length} at the portal, seconds ${of.map((o) => o.reachedAt).join("/")}, distance ${of.map((o) => o.distance).join("/")}, programs ${of.map((o) => o.programs).join("/")}, zones while walking ${of.map((o) => o.zonesWhileWalking).join("/")}`;
    console.log(line);
    log(line);
    t.diagnostic(line);
  }
  for (const o of all) {
    assert.equal(o.zonesAtStart, 1, `the zone acting at the start (${o.arm} ${o.from})`);
    if (o.arm === "line") {
      assert.equal(o.refused, true, `the line refused (${o.from}): ${o.words}`);
      assert.match(o.words, /deeper into the nether fortress/);
      assert.ok(o.walked < 1, `no step on the line (${o.walked})`);
    } else {
      assert.equal(o.refused, false, `the fix not refused (${o.from}): ${o.words}`);
      assert.equal(o.reached, true, `the fix at the portal (${o.from}): ${o.status} ${o.words} at ${o.where}, ${o.distance} off`);
      assert.equal(o.zonesWhileWalking, 0, `no fortress zone acting during the walk (${o.from})`);
    }
  }
});
