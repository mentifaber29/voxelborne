// Round 11j (docs/phases/11j.md): the random drill. z10t-s6's basalt delta (fixtures/sites/11e-z10t-delta.json.gz, laid at
// its own place in server 6's Nether, put back cell by cell before each rep: siteFixture.patchSite), a floor of blocks set
// with lava cells and magma on two levels: 701 lava cells, 649 standable cells within 2 across of lava. Each rep starts on a
// random standable cell beside lava (not magma) and makes LAVA11J_ACTIONS random movements, the reflexes on (escape_lava,
// out_of_fire, off_magma walk as they do), mobs off, fire resistance on (a touch is counted, not burnt):
//   goto  the program's mc.goTo to a random standable cell 4 to 12 across, range 0 (the pathfinder's walk);
//   keys  a program's own keys: a random look, forward, sprint (half the time), jump (a third), for 10 to 40 ticks, let go;
//   cell  the reflexes' walk to a cell (fireWayOut.walkToCell) to a random standable cell 2 to 6 across, sprint or not;
//   fire  a fire set in the body's cell: out_of_fire's walk out of it (and off_magma's, where it ends on magma).
// The random sequence is the rep's (LAVA11J_SEED + rep): line and fix make the same moves from the same cells.
// Counted (testing/lavaTouches.ts): the body's lava touches, each said with what brought it there (its own movement, a
// push, the server placing it), the action under way and the reaction steering. One DRILL11J line a rep. Asserted
// (LAVA11J_ASSERT=1, off by default: a measurement): no touch by movement outside escape_lava.
// LAVA11J_REPS (default 6), LAVA11J_ACTIONS (default 8), LAVA11J_SEED (the first rep's less one, default 1100),
// LAVA11J_HEALTH (default 20), LAVA11J_TREE (a name for the rows). Needs a running server
// (MC_SERVER=6, under lockrun).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { walkToCell } from "./fireWayOut";
import { forgetLavaEscapes, inLavaNow } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { countLavaTouches } from "./testing/lavaTouches";
import { patchSite, readSite, siteLookup } from "./testing/siteFixture";

const REPS = Number(process.env.LAVA11J_REPS ?? 6);
const ACTIONS = Number(process.env.LAVA11J_ACTIONS ?? 8);
const SEED = Number(process.env.LAVA11J_SEED ?? 1100);
const TREE = process.env.LAVA11J_TREE ?? "fix";
const CHECK = process.env.LAVA11J_ASSERT === "1";
/** LAVA11J_REP=n: only that rep; LAVA11J_TRACE=1: every tick's place, keys (the steering's and, on the fix, the physics') and the plans, said. */
const ONLY_REP = Number(process.env.LAVA11J_REP ?? 0);
/** LAVA11J_HEALTH=n: the reps' health (default 20; under 16 the walks are planned in danger, nav.ts judgeWalkMode). */
const HEALTH = Number(process.env.LAVA11J_HEALTH ?? 20);
const TRACE = process.env.LAVA11J_TRACE === "1";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const fixture = readSite("11e-z10t-delta");
const K = fixture.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
const site = siteLookup(fixture);

/** mulberry32: the rep's own sequence. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const open = (b: { name: string; boundingBox: string } | null): boolean => !!b && b.boundingBox === "empty" && !["lava", "fire", "soul_fire", "water"].includes(b.name);
/** The fixture's standable cells (a full block under, the feet and the head open, no lava or fire), 2 in from its sides; those within 2 across and 3 down of lava. */
const STAND: Array<{ p: Vec3; magma: boolean; nearLava: boolean }> = (() => {
  const lava: Vec3[] = [];
  for (let x = K.x0; x <= K.x1; x++) for (let y = K.y0; y <= K.y1; y++) for (let z = K.z0; z <= K.z1; z++) if (site(new Vec3(x, y, z))?.name === "lava") lava.push(new Vec3(x, y, z));
  const out: Array<{ p: Vec3; magma: boolean; nearLava: boolean }> = [];
  for (let x = K.x0 + 2; x <= K.x1 - 2; x++) {
    for (let y = K.y0 + 1; y <= K.y1 - 2; y++) {
      for (let z = K.z0 + 2; z <= K.z1 - 2; z++) {
        const below = site(new Vec3(x, y - 1, z));
        if (!below || below.boundingBox !== "block" || !open(site(new Vec3(x, y, z))) || !open(site(new Vec3(x, y + 1, z)))) continue;
        const nearLava = lava.some((l) => Math.abs(l.x - x) <= 2 && Math.abs(l.z - z) <= 2 && l.y >= y - 3 && l.y <= y);
        out.push({ p: new Vec3(x, y, z), magma: below.name === "magma_block", nearLava });
      }
    }
  }
  return out;
})();

before(async () => {
  arena = await openArena("LavaDrillBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The run's kit of 11e (no pearls: the escape's ways after it), the armour on. */
const KIT: Array<[string, number]> = [
  ["water_bucket", 1], ["brown_wool", 5], ["acacia_planks", 8], ["stone_sword", 1], ["cooked_porkchop", 9], ["gravel", 6], ["netherrack", 32], ["diamond_sword", 1], ["iron_pickaxe", 1], ["cooked_mutton", 21]
];

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function placeBack(at: Vec3Like): Promise<number[]> {
  const bot = arena.bot;
  await nether(`tp {bot} ${at.x} ${at.y + 6} ${at.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("nether") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 30000);
  await sleep(1500);
  return patchSite(nether, fixture, (p) => bot.blockAt(p));
}

async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, n] of KIT) await h.give(item, n);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  if (HEALTH >= 20) await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  await eventually(() => arena.bot.health >= 19.9, "full health", 5000).catch(() => undefined);
  if (HEALTH < 20) {
    await arena.cmd(`damage {bot} ${(arena.bot.health - HEALTH).toFixed(1)} minecraft:starve`);
    await eventually(() => Math.abs(arena.bot.health - HEALTH) < 0.6, `health ${HEALTH}`, 3000).catch(() => undefined);
    // No saturation now: the health stays where it was set for the rep (its regeneration slow).
  }
}

/** At rest (on the ground or in a liquid, still), the reflexes done; at most `ms`. */
async function settle(ms: number): Promise<void> {
  const bot = arena.bot;
  const until = Date.now() + ms;
  let still = 0;
  while (Date.now() < until) {
    const e = bot.entity as typeof bot.entity & { isInWater?: boolean };
    const resting = (e.onGround || e.isInWater) && Math.hypot(e.velocity.x, e.velocity.z) < 0.01 && arena.body.reflexes.reacting === null && !inLavaNow(bot);
    still = resting ? still + 1 : 0;
    if (still >= 4) return;
    await sleep(100);
  }
}

const near = (from: Vec3Like, lo: number, hi: number): Array<{ p: Vec3; magma: boolean; nearLava: boolean }> =>
  STAND.filter((c) => {
    const d = Math.hypot(c.p.x + 0.5 - from.x, c.p.z + 0.5 - from.z);
    return d >= lo && d <= hi && Math.abs(c.p.y - from.y) <= 4;
  });

type Kind = "goto" | "keys" | "cell" | "fire";

for (let rep = 1; rep <= REPS; rep++) {
  if (ONLY_REP && rep !== ONLY_REP) continue;
  test(`lava drill ${rep}: ${ACTIONS} random movements in z10t-s6's delta (seed ${SEED + rep}): the touches counted`, { timeout: 600_000 }, async (t) => {
    const bot = arena.bot;
    const rnd = random(SEED + rep);
    const pick = <T>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
    const starts = STAND.filter((c) => c.nearLava && !c.magma);
    const start = pick(starts).p;
    await quiet();
    const patched = await placeBack({ x: start.x + 0.5, y: start.y, z: start.z + 0.5 });
    await nether(`kill @e[type=!minecraft:player,${AREA}]`);
    await nether(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5} ${Math.round(rnd() * 360 - 180)} 0`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.z - (start.z + 0.5)) < 0.3, "at the start", 10000);
    await kit();
    forgetLavaEscapes(bot);
    const guardMod = (await import("./lavaGuard").catch(() => null)) as { lavaGuardOf?: (b: unknown) => { stats(): Record<string, number> } | null } | null;
    const stats0 = guardMod?.lavaGuardOf?.(bot)?.stats() ?? null;
    let action = "start";
    const touches: string[] = [];
    const byAction: Record<string, number> = {};
    const counter = countLavaTouches(bot, (line) => {
      if (line.startsWith("LAVA_TOUCH ")) {
        const kind = /^LAVA_TOUCH (\w+)/.exec(line)?.[1] ?? "?";
        const reacting = / reacting (\S+)/.exec(line)?.[1] ?? "-";
        if (kind === "movement") byAction[`${action}${reacting === "escape_lava" ? "/escape" : ""}`] = (byAction[`${action}${reacting === "escape_lava" ? "/escape" : ""}`] ?? 0) + 1;
        touches.push(`${action}: ${line.slice(11, 200)}`);
      }
    });
    const stops: string[] = [];
    const onStop = (s: string): void => void stops.push(`${action}: ${String(s).slice(0, 160)}`);
    const reactions: string[] = [];
    const onReaction = (d: { name: string; why?: string }): void => void reactions.push(`${action}: ${d.name}`);
    bot.on("lava_guard" as never, onStop as never);
    bot.on("reaction_start" as never, onReaction as never);
    const deaths0 = deaths;
    const done: string[] = [];
    const t0 = Date.now();
    const keyString = (k: Record<string, boolean> | undefined): string => (k ? (["forward", "back", "left", "right", "jump", "sprint", "sneak"] as const).filter((c) => k[c]).map((c) => (c === "sneak" ? "c" : c[0])).join("") || "-" : "?");
    const onTrace = (): void => {
      const e = bot.entity;
      const g = guardMod?.lavaGuardOf?.(bot) as { real?: () => Record<string, boolean> } | null | undefined;
      console.log(`TRACE ${((Date.now() - t0) / 1000).toFixed(2)} ${action} ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} ${e.onGround ? "g" : "a"} yaw ${e.yaw.toFixed(2)} v ${e.velocity.x.toFixed(3)},${e.velocity.y.toFixed(3)},${e.velocity.z.toFixed(3)} keys ${keyString(bot.controlState as unknown as Record<string, boolean>)} real ${keyString(g?.real?.())}`);
    };
    const onPlan = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toBreak?: unknown[]; toPlace?: unknown[]; parkour?: boolean }> }): void => {
      console.log(`TRACE_PLAN ${((Date.now() - t0) / 1000).toFixed(2)} ${r?.status} ${(r?.path ?? []).slice(0, 12).map((n) => `${n.x},${n.y},${n.z}${n.toBreak?.length ? `b${n.toBreak.length}` : ""}${n.toPlace?.length ? `p${n.toPlace.length}` : ""}${n.parkour ? "J" : ""}`).join(" ")}`);
    };
    if (TRACE) {
      bot.on("physicsTick", onTrace);
      bot.on("path_update" as never, onPlan as never);
    }
    arena.body.reflexes.start();
    try {
      for (let i = 0; i < ACTIONS && deaths === deaths0; i++) {
        const r = rnd();
        const kind: Kind = r < 0.35 ? "goto" : r < 0.65 ? "keys" : r < 0.85 ? "cell" : "fire";
        const p = bot.entity.position;
        action = `${i + 1}.${kind}`;
        let what = "";
        if (kind === "goto") {
          const cells = near(p, 4, 12);
          if (cells.length === 0) continue;
          const g = pick(cells).p;
          const res = await arena.body.runProgram(`return await mc.goTo({x:${g.x},y:${g.y},z:${g.z}},{range:0,timeoutMs:15000});`, { timeoutMs: 20_000 });
          what = `goto ${g.x},${g.y},${g.z}: ${res.status}${res.error ? ` ${res.error.message.slice(0, 90)}` : ""}`;
        } else if (kind === "keys") {
          const yaw = rnd() * Math.PI * 2 - Math.PI;
          const sprint = rnd() < 0.5;
          const jump = rnd() < 0.33;
          const ticks = 10 + Math.floor(rnd() * 31);
          await bot.look(yaw, 0, true);
          bot.setControlState("forward", true);
          bot.setControlState("sprint", sprint);
          bot.setControlState("jump", jump);
          await bot.waitForTicks(ticks);
          bot.clearControlStates();
          what = `keys yaw ${yaw.toFixed(2)}${sprint ? " sprint" : ""}${jump ? " jump" : ""} ${ticks} ticks`;
        } else if (kind === "cell") {
          const cells = near(p, 2, 6);
          if (cells.length === 0) continue;
          const g = pick(cells).p;
          const sprint = rnd() < 0.5;
          const res = await walkToCell(arena.body.context(), g, { ms: 8000, sprint, done: (atCell) => atCell }).catch((e: unknown) => `threw ${e instanceof Error ? e.message.slice(0, 80) : String(e)}`);
          what = `cell ${g.x},${g.y},${g.z}${sprint ? " sprint" : ""}: ${res}`;
        } else {
          const c = bot.entity.position.floored();
          await nether(`setblock ${c.x} ${c.y} ${c.z} minecraft:fire keep`);
          await sleep(300);
          what = `fire at ${c.x},${c.y},${c.z}`;
        }
        await settle(12_000);
        const q = bot.entity.position;
        done.push(`${action} ${what} -> ${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}`);
      }
    } finally {
      bot.removeListener("physicsTick", onTrace);
      bot.removeListener("path_update" as never, onPlan as never);
      await quiet();
      counter.stop();
      bot.removeListener("lava_guard" as never, onStop as never);
      bot.removeListener("reaction_start" as never, onReaction as never);
    }
    const stats1 = guardMod?.lavaGuardOf?.(bot)?.stats() ?? null;
    const cost = stats0 && stats1 ? Object.fromEntries(Object.keys(stats1).map((k) => [k, Math.round((stats1[k] - stats0[k]) * 10) / 10])) : null;
    const c = counter.counts();
    const outsideEscape = Object.entries(byAction).filter(([k]) => !k.endsWith("/escape")).reduce((s, [, n]) => s + n, 0);
    const row = `DRILL11J ${TREE} ${rep} seed ${SEED + rep}: start ${start}; movement=${c.movement} (outside escape_lava ${outsideEscape}) push=${c.push} placed=${c.placed}; by action ${JSON.stringify(byAction)}; deaths ${deaths - deaths0}; guard stops ${stops.length}; patched ${JSON.stringify(patched)}; cost ${JSON.stringify(cost)}`;
    console.log(row);
    t.diagnostic(row);
    for (const line of done) console.log(`DRILL11J_ACTION ${TREE} ${rep} ${line}`);
    for (const line of touches) console.log(`DRILL11J_TOUCH ${TREE} ${rep} ${line}`);
    for (const line of stops.slice(0, 12)) console.log(`DRILL11J_STOP ${TREE} ${rep} ${line}`);
    console.log(`DRILL11J_REACTIONS ${TREE} ${rep} ${reactions.join(" | ")}`);
    if (deaths > deaths0) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
    if (CHECK) assert.equal(outsideEscape, 0, `no lava touch by movement outside escape_lava: ${touches.join(" | ")}`);
  });
}
