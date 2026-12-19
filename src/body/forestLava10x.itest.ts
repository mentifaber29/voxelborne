// Round 10x (docs/phases/10x.md): z10n-s1's death in a warped forest at its own place, server 1 (its world z10n-s1's). The
// box (fixtures/sites/10x-z10n-before.json.gz) is the place as the walk met it: read after the death and the trench the
// walk dug put back as the world generated it, the lava falls run in again from over the box (they come from the
// ceiling, y 107 and 116); it is put back before each rep cell by cell (siteFixture.patchSite: a laySite would spread the
// falls over the box's top). Nether sprouts at (-1206, 41, -1269), on the trench's floor block (the run's plants there are
// gone: the lava took them; popped with the dig under them they woke the fall's landing beside them, 10x.md 4.2).
//
// Cases (FOREST10X_CASE):
//  - walk: the run's kit, full health, calm, reflexes on, at the hunt's walk's start (-1190.5, 38, -1268.5); the hunt's
//    walk on foot (pearlHunt.ts huntWalk: onFootMovements, no bridge, no boat) by the program's mc.goTo to the floor not
//    walked yet at (-1219, 42, -1287), range 2: the plan's digs, in lava or not, the escape, alive or not.
//  - walk-nodig: the same with the walk's 10x dig rule (nav.ts lavaOverDig) taken out for the rep: the run's trench, the
//    lava in it, and escape_lava from there (on the line, which has no such rule, the same as walk).
// FOREST10X_REPS=n (default 1), FOREST10X_ASSERT=0 logs only, FOREST10X_TREE names the tree in the log, FOREST10X_PEARLS=n
// the pearls carried (default the run's 9).
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER. Its world must be z10n-s1's (server 1).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { onFootMovements } from "./blastFloor";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow } from "./lavaEscape";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, siteCells } from "./testing/siteFixture";

const REPS = Number(process.env.FOREST10X_REPS ?? 1);
const CHECK = process.env.FOREST10X_ASSERT !== "0";
const TREE = process.env.FOREST10X_TREE ?? "fix";
const CASE = (process.env.FOREST10X_CASE ?? "walk") as "walk" | "walk-nodig";
/** FOREST10X_PEARLS=n: the pearls carried (the run's 9 by default; 0 for the ways without one). */
const PEARLS = Number(process.env.FOREST10X_PEARLS ?? 9);

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const at1 = (n: number): number => Math.round(n * 10) / 10;
const fixture = readSite("10x-z10n-before");
const K = fixture.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0 + 32}`;
/** The hunt's walk's start (z10n-s1 at 157.02 min, after the kill: the cell (-1191, 38, -1269)). */
const START = { x: -1190.5, y: 38, z: -1268.5 };
/** "on to the forest's floor not walked yet at (-1219, 42, -1287)" (157.018 min). */
const GOAL = { x: -1219, y: 42, z: -1287 };
/** The plant on the trench's floor block whose pop wakes the landing at (-1206, 41, -1270). */
const PLANTS: Array<[number, number, number, string]> = [[-1206, 41, -1269, "nether_sprouts"]];

before(async () => {
  arena = await openArena("ForestLavaBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  setEndRun(arena.bot, false);
  await placeBack().catch(() => undefined);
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
  await arena.reset();
  forgetLavaEscapes(arena.bot);
});

/** The place as the walk met it, the bot at the start (its client sees the box). The cells set by round. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 90 0`);
  await eventually(() => bot.game?.dimension?.includes("nether") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 30000);
  await sleep(1500);
  const set = await patchSite(nether, fixture, (p) => bot.blockAt(p));
  for (const [x, y, z, plant] of PLANTS) await nether(`setblock ${x} ${y} ${z} minecraft:${plant}`);
  return set;
}

/** The box's cells the world holds otherwise than the fixture (the plants set aside), up to 8 named: the place as the walk met it or not. */
function offTheFixture(): { count: number; cells: string[] } {
  const plants = new Set(PLANTS.map(([x, y, z]) => `${x},${y},${z}`));
  const off: string[] = [];
  for (const { p, state } of siteCells(fixture)) {
    const k = `${p.x},${p.y},${p.z}`;
    if (plants.has(k)) continue;
    const b = arena.bot.blockAt(p);
    const want = state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
    if (b && b.name !== want && !(b.name === "cave_air" && want === "air")) off.push(`${k}:${b.name}`);
  }
  return { count: off.length, cells: off.slice(0, 8) };
}

async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("stone_pickaxe");
  await h.give("iron_pickaxe");
  await h.give("shield", 2);
  await h.give("netherrack", 120);
  await h.give("cobblestone", 8);
  await h.give("cooked_porkchop", 6);
  await h.give("cooked_mutton", 2);
  if (PEARLS > 0) await h.give("ender_pearl", PEARLS);
  await h.give("oak_log", 5);
  await h.give("oak_boat");
  await h.give("acacia_boat");
  await h.give("flint_and_steel");
  await h.give("water_bucket");
  await h.give("bucket");
  await h.give("iron_helmet");
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`forest lava ${CASE} ${rep}: z10n-s1's ${CASE === "walk" ? "hunt walk past the lava falls' landings: never in the lava" : "hunt walk with no dig rule, its trench: out of the lava"}, alive`, { timeout: 300_000 }, async () => {
    const bot = arena.bot;
    const patched = await placeBack();
    await sleep(2000);
    const off = offTheFixture();
    await nether(`kill @e[type=!minecraft:player,${AREA}]`);
    await nether(`tp {bot} ${START.x} ${START.y} ${START.z} 90 0`);
    await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - START.x) < 0.5, "at the start", 10000);
    await nether("effect clear {bot}");
    await kit();
    setEndRun(bot, true);
    const lines: string[] = [];
    const reactions: string[] = [];
    const dug: string[] = [];
    let lowest = 20;
    let inLavaAt: number | null = null;
    let lavaTicks = 0;
    let firstLava: string | null = null;
    let lastLavaAt = 0;
    // The body's track from the first lava on, every 4 ticks for 8 s: where the escape took it.
    const track: string[] = [];
    let ticks = 0;
    const deaths0 = deaths;
    const onEscape = (what: string): void => void lines.push(what);
    const onReaction = (d: { name: string; why: string }): void => void reactions.push(`${d.name}: ${String(d.why).slice(0, 60)}`);
    const onHealth = (): void => void (lowest = Math.min(lowest, bot.health));
    // A solid block gone near the falls' landings (the walk's digs).
    const onDug = (old: { position: Vec3; name: string; boundingBox: string } | null, now: { boundingBox: string; name: string } | null): void => {
      if (!old || !now || old.boundingBox !== "block" || now.boundingBox !== "empty") return;
      const q = old.position;
      if (q.x >= -1212 && q.x <= -1195 && q.y >= 36 && q.y <= 44 && q.z >= -1275 && q.z <= -1262) dug.push(`${q.x},${q.y},${q.z}`);
    };
    const onTick = (): void => {
      if (inLavaAt !== null && Date.now() - inLavaAt < 8000 && ticks++ % 4 === 0 && bot.entity) {
        const q = bot.entity.position;
        track.push(`${((Date.now() - inLavaAt) / 1000).toFixed(1)}:${at1(q.x)},${at1(q.y)},${at1(q.z)}${inLavaNow(bot) ? "L" : ""}${bot.entity.onGround ? "g" : ""}`);
      }
      if (bot.entity && inLavaNow(bot)) {
        lavaTicks += 1;
        lastLavaAt = Date.now();
        if (inLavaAt === null) {
          inLavaAt = Date.now();
          const p = bot.entity.position;
          firstLava = `${at1(p.x)},${at1(p.y)},${at1(p.z)}`;
        }
      }
    };
    bot.on("lava_escape" as never, onEscape as never);
    bot.on("reaction_start" as never, onReaction as never);
    bot.on("health", onHealth);
    bot.on("blockUpdate", onDug);
    bot.on("physicsTick", onTick);
    const usual = bot.pathfinder.movements;
    const taken: unknown[] = [];
    const t0 = Date.now();
    let program: string | null = null;
    try {
      // The hunt's walk in a forest reached (pearlHunt.ts huntWalk): on foot, no bridge, no boat; 9 meals, sprinting.
      bot.pathfinder.setMovements(onFootMovements(usual));
      if (CASE === "walk-nodig") {
        const rules = (bot.pathfinder.movements as unknown as { exclusionAreasBreak: Array<{ name: string }> }).exclusionAreasBreak;
        for (let i = rules.length - 1; i >= 0; i--) if (rules[i].name === "lavaOverDig") taken.push(...(rules.splice(i, 1) as never[]));
      }
      arena.body.reflexes.start();
      const r = await arena.body.runProgram(`return await mc.goTo(${JSON.stringify(GOAL)}, { range: 2, bridges: false, boat: false, timeoutMs: 38000 });`, { timeoutMs: 45_000 });
      program = `${r.status}${r.error ? `: ${r.error.message.slice(0, 120)}` : ""}`;
      // The escape (if any) to its end, then the burning out (15 s after the lava).
      const until = Date.now() + 45_000;
      while (Date.now() < until && deaths === deaths0) {
        const quiet = !inLavaNow(bot) && arena.body.reflexes.reacting === null;
        if (quiet && (inLavaAt === null || Date.now() - lastLavaAt > 17_000)) break;
        await sleep(250);
      }
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      (usual as unknown as { exclusionAreasBreak: unknown[] }).exclusionAreasBreak.push(...taken);
      bot.pathfinder.setMovements(usual);
      bot.removeListener("lava_escape" as never, onEscape as never);
      bot.removeListener("reaction_start" as never, onReaction as never);
      bot.removeListener("health", onHealth);
      bot.removeListener("blockUpdate", onDug);
      bot.removeListener("physicsTick", onTick);
      setEndRun(bot, false);
    }
    const died = deaths > deaths0;
    const p = bot.entity?.position;
    const record = {
      died,
      inLava: inLavaAt !== null,
      firstLava,
      lavaSeconds: at1(lavaTicks / 20),
      lowestHealth: at1(lowest),
      healthEnd: died ? 0 : at1(bot.health),
      pearlsLeft: died ? null : inventoryCount(bot, "ender_pearl"),
      at: p && !died ? { x: at1(p.x), y: at1(p.y), z: at1(p.z) } : null,
      toGoal: p && !died ? at1(Math.hypot(p.x - GOAL.x, p.z - GOAL.z)) : null,
      program,
      dug: dug.slice(0, 16),
      patched,
      off,
      ruleTaken: taken.length,
      seconds: Math.round((Date.now() - t0) / 1000),
      lines: lines.slice(0, 10),
      track,
      reactions: reactions.slice(0, 8)
    };
    console.log(`FOREST10X ${TREE} ${CASE}${PEARLS === 9 ? "" : `-p${PEARLS}`} ${rep} ${JSON.stringify(record)}`);
    if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
    if (CHECK) {
      assert.ok(!died, "alive");
      if (CASE === "walk") assert.ok(inLavaAt === null, `never in lava (in it at ${firstLava})`);
      else assert.ok(inLavaAt !== null, "in the trench's lava, as the run");
    }
  });
}
