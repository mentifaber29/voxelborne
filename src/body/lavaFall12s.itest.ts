// Round 12s (docs/phases/12s.md): z11m-s8's death on arrival in the Nether, no pearl carried, and built rooms like it.
// Cases (FALL12S_CASE, a comma list, default portal, fall and pool):
//  - portal: the death's place in place (fixture 12s-z11m-s8-portal as before the fall, testing/fall12s.ts beforeTheFall: no
//    flowing lava, no wall, the spring's source left out), put back cell by cell before each rep (patchSite) with the bot on
//    the Nether's roof over it, the portal lit by a fire; the bot where it stood from the arrival, (586.5, 96, 1084.7) facing
//    north, the run's kit, reflexes on, idle (the arrival's look round); then the spring's source set: its fall comes down
//    the cave, onto the portal's frame and beside the bot's cell, as in the run (8.3 s from the arrival to the first hurt).
//  - fall: a built room in the Nether (fallRoom): a source two up two aside of the bot's cell, its flow down the cell beside
//    it onto the floor and in; north as at the death a ledge one up two off and a cell two up three off.
//  - fall-high: the same without the ledge (the cell two up the only dry one near: the wall first on both trees). A
//    measurement, not asserted (dead on both trees: no dry cell in reach, section 9 of the record); not in the default set.
//  - pool: a pool one deep of still lava, the bot in it, the rim one up two east (no lava at the head: no wall).
// One FALL12S line a rep: alive, the time in lava (the server's rule, lavaFlow.boxInLava), the health when first out (out of
// the lava and standing 0.4 s), the lowest, at the end (18 s after the last lava, the burning done), the escape's lines.
// FALL12S_REPS=n (default 1), FALL12S_TREE names the tree in the log, FALL12S_ASSERT=0 logs only.
// flow1 (docs/phases/flow1.md, lavaComing.ts): the step back from lava that runs toward the body keeps the bot out of these falls
// where a stand is (the portal case: never in the lava). The cases measure the escape once in it, so they run with the step off
// (lavaComingKnobs.step) unless FALL12S_COMING=on, which measures the step instead: alive, and never in the lava or out of it. Mobs off (spawn_mobs
// false, set back after). Needs a running server (MC_SERVER, under lockrun).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { boxInLava } from "./lavaFlow";
import { lavaComingKnobs } from "./lavaComing";
import { forgetLavaEscapes } from "./lavaEscape";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { ARRIVAL, beforeTheFall, fallRoom, poolRoom, PORTAL_INSIDE, SPRING, type Room } from "./testing/fall12s";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, siteCells } from "./testing/siteFixture";

const REPS = Number(process.env.FALL12S_REPS ?? 1);
const CHECK = process.env.FALL12S_ASSERT !== "0";
const TREE = process.env.FALL12S_TREE ?? "fix";
const CASES = (process.env.FALL12S_CASE ?? "portal,fall,pool").split(",").map((s) => s.trim()).filter(Boolean);
/** flow1: the step back from lava running in, off unless FALL12S_COMING=on (the cases measure the escape once in the lava). */
const COMING = process.env.FALL12S_COMING === "on";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const at1 = (n: number): number => Math.round(n * 10) / 10;
const site = readSite("12s-z11m-s8-portal");
const before12s = beforeTheFall(site);
const K = site.kept;
const PORTAL_AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0 + 16}`;
/** Over the box on the Nether's bedrock roof: the client sees the box from there, out of the fall's way. */
const ROOF = { x: 586.5, y: 128, z: 1084.5 };
/** The built rooms' places in the Nether (the bot's feet cell), one each. */
const ROOMS: Record<string, Vec3> = { fall: new Vec3(3000, 70, 3000), "fall-high": new Vec3(3040, 70, 3000), pool: new Vec3(3080, 70, 3000) };

before(async () => {
  arena = await openArena("LavaFallBot");
  lavaComingKnobs.step = COMING;
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  lavaComingKnobs.step = true;
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`setblock ${SPRING.x} ${SPRING.y} ${SPRING.z} minecraft:cave_air`).catch(() => undefined);
  await nether(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  for (const o of Object.values(ROOMS)) await nether(`forceload remove ${o.x - 10} ${o.z - 10} ${o.x + 10} ${o.z + 10}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset();
  forgetLavaEscapes(arena.bot);
});

/**
 * z11m-s8's kit at the death: full iron, a stone sword, a shield on, a water bucket, cobblestone; no ender pearl.
 * old4 (docs/phases/old4.md): the golden helmet on in place of the iron one, as the owner's rule has it since this drill was
 * written (12s, 2026-11-28): in the Nether a gold piece is always worn, made at once on the arrival (15a, 2026-11-30), and that
 * piece is the golden helmet (15b, 2026-12-01; netherGold.ts). With the run's iron helmet the gold watch (nether_gold) took the
 * bot off for gold before the lava came: in the "fall" room it dug out of the room and the lava never reached it.
 */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("stone_sword");
  await h.give("iron_pickaxe");
  await h.give("stone_pickaxe", 2);
  await h.give("shield");
  await h.give("water_bucket");
  await h.give("cobblestone", 64);
  await h.give("cobbled_deepslate", 3);
  await h.give("cooked_porkchop", 11);
  await h.give("cooked_beef", 5);
  await h.give("oak_planks", 23);
  await h.give("oak_boat", 2);
  await h.give("flint_and_steel");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

/** Commands laying cells: runs along x of one state as fills. */
function fills(cells: Array<[number, number, number, string]>): string[] {
  const sorted = [...cells].sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[0] - b[0]);
  const out: string[] = [];
  let run: [number, number, number, string, number] | null = null;
  const flush = (): void => {
    if (!run) return;
    const [x, y, z, s, n] = run;
    out.push(n === 1 ? `setblock ${x} ${y} ${z} ${s}` : `fill ${x} ${y} ${z} ${x + n - 1} ${y} ${z} ${s}`);
    run = null;
  };
  for (const [x, y, z, s] of sorted) {
    if (run && run[1] === y && run[2] === z && run[3] === s && run[0] + run[4] === x) run[4]++;
    else {
      flush();
      run = [x, y, z, s, 1];
    }
  }
  flush();
  return out;
}

/** The portal case's place put back (the bot on the roof over it): the cells set, the portal lit. */
async function portalPlace(): Promise<{ set: number[]; off: number; lit: boolean }> {
  const bot = arena.bot;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${ROOF.x} ${ROOF.y} ${ROOF.z} 180 0`);
  await eventually(() => bot.game?.dimension?.includes("nether") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 60000);
  await sleep(1500);
  // The spring out first (its fall then runs dry), then the place cell by cell.
  await nether(`setblock ${SPRING.x} ${SPRING.y} ${SPRING.z} minecraft:cave_air`);
  const set = await patchSite(nether, before12s, (p) => bot.blockAt(p), 6, 2500);
  // The portal: a fire in its empty frame lights it (portal blocks set one by one break).
  let lit = PORTAL_INSIDE.every((c) => bot.blockAt(c)?.name === "nether_portal");
  if (!lit) {
    for (const c of PORTAL_INSIDE) await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:air`);
    await nether(`setblock ${PORTAL_INSIDE[0].x} ${PORTAL_INSIDE[0].y} ${PORTAL_INSIDE[0].z} minecraft:fire`);
    lit = await eventually(() => PORTAL_INSIDE.every((c) => bot.blockAt(c)?.name === "nether_portal"), "the portal lit", 5000).then(
      () => true,
      () => false
    );
  }
  const portal = new Set(PORTAL_INSIDE.map((c) => c.toString()));
  let off = 0;
  for (const { p, state } of siteCells(before12s)) {
    if (portal.has(p.toString())) continue;
    const want = state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
    const b = bot.blockAt(p);
    if (b && b.name !== want && !(/air$/.test(b.name) && /air$/.test(want))) off++;
  }
  await nether(`kill @e[type=!minecraft:player,${PORTAL_AREA}]`);
  return { set, off, lit };
}

/** A built room laid at `o` (its box netherrack, its cells), the bot on the Nether's roof over it; its lava not yet. */
async function roomPlace(room: Room, o: Vec3): Promise<void> {
  const bot = arena.bot;
  await nether(`forceload add ${o.x - 10} ${o.z - 10} ${o.x + 10} ${o.z + 10}`);
  await nether(`tp {bot} ${o.x + 0.5} ${ROOF.y} ${o.z + 0.5} 180 0`);
  await eventually(() => bot.game?.dimension?.includes("nether") === true && bot.blockAt(o) !== null, "the room's place seen", 30000);
  const [lx, ly, lz] = room.lo;
  const [hx, hy, hz] = room.hi;
  for (let tries = 0; tries < 50; tries++) {
    const r = await nether(`fill ${o.x + lx} ${o.y + ly} ${o.z + lz} ${o.x + hx} ${o.y + hy} ${o.z + hz} minecraft:netherrack`);
    if (/Successfully|No blocks/.test(r)) break;
    await sleep(200);
  }
  for (const c of fills(room.cells.map(([x, y, z, s]) => [o.x + x, o.y + y, o.z + z, s]))) await nether(c);
  await nether(`kill @e[type=!minecraft:player,x=${o.x - 12},y=${o.y - 10},z=${o.z - 12},dx=24,dy=50,dz=24]`);
  await sleep(800);
}

for (const CASE of CASES) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`lava fall ${CASE} ${rep}: z11m-s8's ${CASE === "portal" ? "arrival room, the fall from the spring" : CASE} with no pearl: out to a dry cell, alive`, { timeout: 240_000 }, async () => {
      const bot = arena.bot;
      let place: unknown = null;
      let o: Vec3;
      let start: { x: number; y: number; z: number };
      let room: Room | null = null;
      if (CASE === "portal") {
        place = await portalPlace();
        o = new Vec3(586, 96, 1084);
        start = ARRIVAL;
      } else {
        room = CASE === "pool" ? poolRoom() : fallRoom(CASE === "fall");
        o = ROOMS[CASE];
        await roomPlace(room, o);
        start = { x: o.x + 0.5, y: o.y, z: o.z + 0.5 };
      }
      await kit();
      await nether(`tp {bot} ${start.x} ${start.y} ${start.z} 180 0`);
      await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - start.x) < 0.3 && Math.abs(bot.entity.position.z - start.z) < 0.3, "at the start", 10000);
      await nether("effect clear {bot}");
      await sleep(500);
      const lines: string[] = [];
      const reactions: string[] = [];
      let lowest = bot.health;
      let firstAt: number | null = null;
      let firstHealth: number | null = null;
      let outAt: number | null = null;
      let outHealth: number | null = null;
      let standSince: number | null = null;
      let lastLavaAt = 0;
      let lavaTicks = 0;
      // Lava first in a cell beside the feet at their level (the column's landing beside the bot): how long before it ran in.
      let besideAt: number | null = null;
      let besideCell: string | null = null;
      const track: string[] = [];
      let ticks = 0;
      const deaths0 = deaths;
      const onEscape = (what: string): void => void lines.push(`${firstAt === null ? "?" : ((Date.now() - firstAt) / 1000).toFixed(1)} ${what}`);
      const onReaction = (d: { name: string; why: string }): void => void reactions.push(`${d.name}: ${String(d.why).slice(0, 60)}`);
      const onHealth = (): void => void (lowest = Math.min(lowest, bot.health));
      const onTick = (): void => {
        if (!bot.entity || bot.health <= 0) return;
        const q = bot.entity.position;
        const lava = boxInLava((p) => bot.blockAt(p), q);
        if (besideAt === null && firstAt === null) {
          const feet = q.floored();
          for (const d of [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)]) {
            if (bot.blockAt(feet.plus(d))?.name !== "lava") continue;
            besideAt = Date.now();
            besideCell = feet.plus(d).toString();
            break;
          }
        }
        if (lava) {
          lavaTicks++;
          lastLavaAt = Date.now();
          firstAt ??= Date.now();
          firstHealth ??= at1(bot.health);
          standSince = null;
        } else if (firstAt !== null && outAt === null && bot.entity.onGround) {
          standSince ??= Date.now();
          if (Date.now() - standSince >= 400) {
            outAt = Date.now();
            outHealth = at1(bot.health);
          }
        } else standSince = null;
        if (firstAt !== null && Date.now() - firstAt < 10_000 && ticks++ % 4 === 0) track.push(`${((Date.now() - firstAt) / 1000).toFixed(1)}:${at1(q.x)},${at1(q.y)},${at1(q.z)}${lava ? "L" : ""}${bot.entity.onGround ? "g" : ""}`);
      };
      bot.on("lava_escape" as never, onEscape as never);
      bot.on("reaction_start" as never, onReaction as never);
      bot.on("health", onHealth);
      bot.on("physicsTick", onTick);
      const t0 = Date.now();
      arena.body.reflexes.start();
      try {
        // The lava that comes: the spring (portal), the room's source, the pool's sources.
        if (CASE === "portal") await nether(`setblock ${SPRING.x} ${SPRING.y} ${SPRING.z} minecraft:lava`);
        else for (const c of fills(room!.lava.map(([x, y, z, s]) => [o.x + x, o.y + y, o.z + z, s]))) await nether(c);
        const until = Date.now() + 75_000;
        while (Date.now() < until && deaths === deaths0) {
          if (firstAt === null && Date.now() - t0 > 30_000) break;
          if (firstAt !== null && Date.now() - lastLavaAt > 18_000 && arena.body.reflexes.reacting === null) break;
          await sleep(250);
        }
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        bot.removeListener("lava_escape" as never, onEscape as never);
        bot.removeListener("reaction_start" as never, onReaction as never);
        bot.removeListener("health", onHealth);
        bot.removeListener("physicsTick", onTick);
        if (CASE === "portal") await nether(`setblock ${SPRING.x} ${SPRING.y} ${SPRING.z} minecraft:cave_air`).catch(() => undefined);
        else for (const c of fills(room!.lava.map(([x, y, z]) => [o.x + x, o.y + y, o.z + z, "minecraft:netherrack"]))) await nether(c).catch(() => undefined);
      }
      const died = deaths > deaths0;
      const p = bot.entity?.position;
      const record = {
        died,
        inLava: firstAt !== null,
        firstLavaAfter: firstAt !== null ? at1((firstAt - t0) / 1000) : null,
        besideBefore: besideAt !== null && firstAt !== null ? at1((firstAt - besideAt) / 1000) : null,
        besideCell,
        healthIn: firstHealth,
        lavaSeconds: at1(lavaTicks / 20),
        outAfter: firstAt !== null && outAt !== null ? at1((outAt - firstAt) / 1000) : null,
        healthOut: outHealth,
        lowest: at1(lowest),
        healthEnd: died ? 0 : at1(bot.health),
        at: p && !died ? { x: at1(p.x - o.x), y: at1(p.y - o.y), z: at1(p.z - o.z) } : null,
        place,
        seconds: Math.round((Date.now() - t0) / 1000),
        lines: lines.slice(0, 10),
        reactions: reactions.slice(0, 8),
        track
      };
      console.log(`FALL12S ${TREE} ${CASE} ${rep} ${JSON.stringify(record)}`);
      if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
      if (CHECK && COMING && CASE !== "pool") {
        // flow1: the step's measure: alive, never in the lava or out of it standing.
        assert.ok(!died, "alive");
        assert.ok(firstAt === null || outAt !== null, "never in the lava, or out of it standing");
      } else if (CHECK && CASE !== "fall-high") {
        assert.ok(firstAt !== null, "in the lava, as the run");
        assert.ok(!died, "alive");
        assert.ok(outAt !== null, "out of the lava, standing");
      }
    });
  }
}
