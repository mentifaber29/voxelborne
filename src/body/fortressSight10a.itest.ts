// Round 10a on the server: a fortress seen while another program runs is kept, the model is told, and mc.findFortress
// walks back to it. The owner, 2026-11-24 (translated), watching z9x-s6: "as soon as he sees nether bricks it
// should be recognised that a fortress is there, also while he is doing the pearl hunt ... if not, it must be built in".
// In z9x-s6 the bot's pearl hunt walked the basalt delta by a fortress (x -2146 to -1936, z -2183 to -2043 on the shared
// seed) and the search for the forest dropped every brick it saw (fortressSearch.ts's lookRound: "a fortress's blocks are
// no floor for another target's search"); nothing else looked.
//
// The site: in the Nether above its roof at (5200, 150, 5200) (no mob spawns there), a barrier box x -10..170, z -60..60
// round S, 22 high, a floor of netherrack. A path along z 0 from x 0 to 160. North of it a wall of netherrack along z 20
// from x 0 to 160, full height, with a gap at x 80..90; behind the gap "a fortress": a deck of nether bricks x 70..100,
// z 40..44 at y +5 with fences along both edges and five pillars down to the floor. From the path it is in sight only
// through the gap, 40 to 58 off; from the box's south-west corner (x -5, z -50) not at all (the wall). The bot in the
// run's Nether kit, the vanilla profile (in sight only), the reflexes on.
// The file names only what the line has too (the round's module by a dynamic import), so the same file runs on the line.
// Case (FORT10A: a comma list, all by default; FORT10A_REPS reps, default 1; FORT10A_ASSERT=0 measures only):
//  - "pass": another program, the model's mc.goTo from the start (x 0) to the path's end (x 160), passes the gap: the
//    fortress_seen events (when, how far), the observation's FORTRESS line after the walk, the event loop's longest hold
//    during the walk (a timer every 20 ms) and the watcher's looks (their count and time); then the bot is put at the
//    south-west corner, 125 off the fortress and out of its sight, and `return await mc.findFortress({ maxSeconds: 150 })`
//    as the model calls it: found or not, the seconds, the blocks walked, the trail. The fix: seen 30 to 60 off, the
//    line says it, the search walks back to where it was seen from and finds it; the line keeps nothing and searches.
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { forgetSearch } from "./fortressSearch";
import { observe } from "./observe";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";

const ONLY = (process.env.FORT10A ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.FORT10A_REPS ?? 1);
const LABEL = process.env.FORT10A_LABEL ?? "";
const ASSERT = process.env.FORT10A_ASSERT !== "0";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;

const S = { x: 5200, y: 150, z: 5200 };
const BOX = { x0: S.x - 10, x1: S.x + 170, y0: S.y - 2, y1: S.y + 20, z0: S.z - 60, z1: S.z + 60 };
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, y: number, dz: number): Vec3Like => ({ x: S.x + dx, y, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 10},dz=${BOX.z1 - BOX.z0}`;
const WALL_Z = 20;
const GAP = { x0: 80, x1: 90 };
const PILLARS = [70, 78, 86, 94, 100];
const CORNER = N(-5, S.y, -50);

/** The round's module on the fix, none on the line (its own file is not there). */
type SightModule = {
  forgetFortressSightings(bot: unknown): void;
  fortressWatchStats(bot: unknown): { looks: number; lookMsMax: number; lookMsTotal: number; seen: number };
};
const sightModule = async (): Promise<SightModule | null> => (await import(`./fortressSight${""}`).catch(() => null)) as SightModule | null;

before(async () => {
  arena = await openArena("Fort10aBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  await arena.reset().catch(async () => {
    await sleep(3000);
    await arena.reset();
  });
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
});

/** The box, its floor, the wall with its gap, the fortress behind it; built while the bot is in the overworld (no block updates at the client: the bricks come with their chunks, as a fortress's do). */
async function build(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (const y of [y0, y1]) await fillN({ x: x0, y, z: z0 }, { x: x1, y, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z1 }, "barrier");
  await fillN({ x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, "barrier");
  await fillN({ x: x0, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, "barrier");
  for (let y = y0 + 1; y <= y1 - 1; y++) await fillN({ x: x0 + 1, y, z: z0 + 1 }, { x: x1 - 1, y, z: z1 - 1 }, "air");
  // No mob spawns in the box: part of it lies in a soul sand valley over the roof (skeletons, ghasts: the first run's walk
  // was cut by a skeleton's arrows at 2 s). The void's biome has none.
  for (let y = y0; y <= y1; y += 4) {
    for (let x = x0; x <= x1; x += 60) {
      const reply = await nether(`fillbiome ${x} ${y} ${z0} ${Math.min(x + 59, x1)} ${Math.min(y + 3, y1)} ${z1} minecraft:the_void`);
      if (!/^\d+ biome entr|^Successfully|biome/i.test(reply)) throw new Error(`fillbiome: ${reply}`);
    }
  }
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await fillN({ x: x0 + 1, y: S.y - 1, z: z0 + 1 }, { x: x1 - 1, y: S.y - 1, z: z1 - 1 }, "netherrack");
  await fillN(N(0, S.y, WALL_Z), N(GAP.x0 - 1, y1 - 1, WALL_Z), "netherrack");
  await fillN(N(GAP.x1 + 1, S.y, WALL_Z), N(160, y1 - 1, WALL_Z), "netherrack");
  await fillN(N(70, S.y + 5, 40), N(100, S.y + 5, 44), "nether_bricks");
  await fillN(N(70, S.y + 6, 40), N(100, S.y + 6, 40), "nether_brick_fence");
  await fillN(N(70, S.y + 6, 44), N(100, S.y + 6, 44), "nether_brick_fence");
  for (const x of PILLARS) await fillN(N(x, S.y, 42), N(x, S.y + 4, 42), "nether_bricks");
}

/** The run's Nether kit (the armour worn by command, the shield in the off hand). */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  await h.give("stone_pickaxe");
  await h.give("shield", 3);
  await h.give("cooked_beef", 16);
  await h.give("netherrack", 64);
  await h.give("oak_log", 8);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[5]?.name === "golden_helmet", "the kit on");
}

/** To a place in the box, the client's world there loaded (the floor and the fortress's deck), at rest. */
async function putAt(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${yaw} 0`);
  await eventually(
    () => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (p.x + 0.5)) < 0.4 && Math.abs(bot.entity.position.z - (p.z + 0.5)) < 0.4 && bot.blockAt(new Vec3(S.x + 85, S.y + 5, S.z + 42))?.name === "nether_bricks" && bot.blockAt(new Vec3(S.x + 40, S.y + 3, S.z + WALL_Z))?.name === "netherrack",
    "there, the site at the client",
    30000
  );
}

const rel = (p: Vec3Like = arena.bot.entity.position): string => `(${(p.x - S.x).toFixed(1)}, ${p.y.toFixed(1)}, ${(p.z - S.z).toFixed(1)})`;
const short = (v: unknown): string => (JSON.stringify(v, (k, x) => (k === "log" || k === "decisions" || k === "open" ? undefined : x)) ?? "").slice(0, 900);

/** The longest hold of the event loop while `run` runs: a timer every 20 ms, its lateness. */
async function withLag<T>(run: () => Promise<T>): Promise<{ value: T; lagMax: number; lagOver50: number }> {
  let last = Date.now();
  let lagMax = 0;
  let lagOver50 = 0;
  const timer = setInterval(() => {
    const late = Date.now() - last - 20;
    last = Date.now();
    if (late > lagMax) lagMax = late;
    if (late > 50) lagOver50 += 1;
  }, 20);
  try {
    return { value: await run(), lagMax, lagOver50 };
  } finally {
    clearInterval(timer);
  }
}

/** The program as the model sends it, the box swept of mobs every 3 s, the reflexes on. */
async function program(code: string, timeoutMs: number): Promise<{ status: string; value?: Record<string, unknown>; error?: string; ms: number }> {
  const sweep = setInterval(() => void nether(`kill @e[type=!minecraft:player,type=!minecraft:item,${BOX_SEL}]`).catch(() => undefined), 3000);
  arena.body.reflexes.start();
  const t0 = Date.now();
  try {
    const r = await arena.body.runProgram(code, { timeoutMs });
    return { status: r.status, ms: Date.now() - t0, ...(r.value && typeof r.value === "object" ? { value: r.value as Record<string, unknown> } : {}), ...(r.error ? { error: `${r.error.code}: ${r.error.message.slice(0, 200)}` } : {}) };
  } finally {
    clearInterval(sweep);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
}

describe("10a: a fortress seen while another program runs is kept, told, and walked back to", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`pass ${rep}: the model's goTo passes a fortress in sight 40 to 60 off through a gap; then mc.findFortress from the far corner, out of its sight`, { skip: !want("pass"), timeout: 900_000 }, async () => {
      const bot = arena.bot;
      const mod = await sightModule();
      await build();
      await kit();
      await putAt(N(0, S.y, 0), -90);
      setPerception(bot, VANILLA);
      // sight.ts keeps a look round 3 s for the same eye cell: let it run out, then forget what was noted before.
      await sleep(3500);
      resetWarpedForest(bot);
      forgetSearch(bot);
      mod?.forgetFortressSightings(bot);
      const deathsBefore = deaths;
      const t0 = Date.now();
      const seen: Array<{ s: number; at: Vec3Like; distance: number; from: Vec3Like; foundFirst: boolean }> = [];
      const onSeen = (d: { at: Vec3Like; distance: number; from: Vec3Like; foundFirst: boolean }): void => {
        seen.push({ s: Math.round((Date.now() - t0) / 100) / 10, at: d.at, distance: d.distance, from: d.from, foundFirst: d.foundFirst });
      };
      const trailLines: string[] = [];
      const onTrail = (l: unknown): void => {
        if (trailLines.length < 300) trailLines.push(String(l));
      };
      bot.on("fortress_seen" as never, onSeen as never);
      bot.on("fortress_search" as never, onTrail as never);
      let walk: Awaited<ReturnType<typeof program>>;
      let search: Awaited<ReturnType<typeof program>>;
      let walkLag: { lagMax: number; lagOver50: number };
      let searchLag: { lagMax: number; lagOver50: number };
      let line: string | undefined;
      let statsWalk: ReturnType<SightModule["fortressWatchStats"]> | null = null;
      try {
        const before = mod?.fortressWatchStats(bot) ?? null;
        const w = await withLag(() => program(`return await mc.goTo({ x: ${S.x + 160}, y: ${S.y}, z: ${S.z} }, { range: 1, timeoutMs: 120000 });`, 150_000));
        walk = w.value;
        walkLag = w;
        const afterWalk = mod?.fortressWatchStats(bot) ?? null;
        if (before && afterWalk) statsWalk = { looks: afterWalk.looks - before.looks, lookMsMax: afterWalk.lookMsMax, lookMsTotal: afterWalk.lookMsTotal - before.lookMsTotal, seen: afterWalk.seen - before.seen };
        line = observe(bot).fortress as string | undefined;
        console.log(`${LABEL} PASS ${rep} WALK: ${walk.status} ${walk.error ?? ""} in ${(walk.ms / 1000).toFixed(1)} s, at ${rel()}; fortress_seen ${seen.length}: ${seen.map((x) => `${x.s} s ${x.distance} off at ${rel(x.at)} from ${rel(x.from)}${x.foundFirst ? " (found first)" : ""}`).join("; ") || "none"}; line: ${line ?? "none"}; loop: longest hold ${walkLag.lagMax} ms, ${walkLag.lagOver50} over 50; the watcher: ${statsWalk ? `${statsWalk.looks} looks, ${(statsWalk.lookMsTotal / Math.max(1, statsWalk.looks)).toFixed(1)} ms each, longest ${statsWalk.lookMsMax} ms` : "none (the line)"}`);
        // From the far corner, out of the fortress's sight (the wall), as the model calls it.
        await putAt(CORNER, 0);
        await sleep(3500);
        const t1 = Date.now();
        trailLines.length = 0;
        const s = await withLag(() => program("return await mc.findFortress({ maxSeconds: 150 });", 180_000));
        search = s.value;
        searchLag = s;
        const v = search.value ?? {};
        console.log(`${LABEL} PASS ${rep} SEARCH: ${search.status} ${search.error ?? ""} found ${String(v.found)} at ${v.at ? rel(v.at as Vec3Like) : "-"} ${String(v.distance ?? "")} off, ${String(v.seconds)} s, walked ${String(v.walked)}, signs ${JSON.stringify(v.signs ?? [])}, at ${rel()}, ${Math.round((Date.now() - t1) / 1000)} s in all; loop: longest hold ${searchLag.lagMax} ms; result ${short(v)}`);
        console.log(`${LABEL} PASS ${rep} TRAIL: ${trailLines.slice(0, 40).map((l) => l.slice(0, 220)).join(" | ")}`);
      } finally {
        bot.removeListener("fortress_seen" as never, onSeen as never);
        bot.removeListener("fortress_search" as never, onTrail as never);
        setPerception(bot, OPEN);
      }
      const v = search.value ?? {};
      console.log(`${LABEL} PASS ${rep} RESULT: seen ${seen.length ? `${seen[0].distance} off at ${seen[0].s} s` : "no"}, line ${line ? "yes" : "no"}, search found ${String(v.found)} in ${String(v.seconds)} s and ${String(v.walked)} blocks, walked back ${(v.signs as string[] | undefined)?.some((x) => /walked back to the fortress seen/.test(x)) ? "yes" : "no"}, alive ${deaths === deathsBefore}`);
      assert.equal(walk.status, "ok", walk.error);
      assert.ok(deaths === deathsBefore, "alive");
      if (!ASSERT) return;
      assert.ok(seen.length >= 1, "the fortress seen during the walk");
      assert.ok(seen[0].distance >= 30 && seen[0].distance <= 60, `first seen 30 to 60 off: ${seen[0].distance}`);
      assert.match(line ?? "", /^FORTRESS seen .*: nether_brick\w* at \(\d+, \d+, \d+\), \d+ blocks [a-z-]+ of here; blaze rods 0 of 7\. mc\.findFortress\(\) walks back there first/);
      assert.equal(search.status, "ok", search.error);
      assert.equal(v.found, true, "found");
      assert.ok((v.signs as string[]).some((x) => /walked back to the fortress seen/.test(x)), "walked back to it");
    });
  }
});
