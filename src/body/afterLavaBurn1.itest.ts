// Server tests of round burn1 (docs/phases/burn1.md): Toby's death of 2026-12-11 in the owner's own world (out of the lava at 5
// health and burning, no water bucket, cooked meals carried; escape_lava walked clear of the edge and "to water", the thin end of
// the portal cast's run across the lava, for the rest of its 8 s; the meal began at 0.1 health). The owner's order: the bucket,
// else water the body steps into directly, else the meal at once. Rebuilt by command at a place of its own.
//
// The place: a dry shore (stone, its top at y 1) west of x -1, a strip of lava two wide and one deep (x 0 and 1, its top level
// with the shore's floor), and east of it from x 2 a floor of obsidian. The bot, in iron with the run's food and blocks and no
// water bucket, health 11 and food 16 (no healing under 18), is set into the lava at (0, 0, 0) and comes out burning.
// Cases (BURN1, a comma list; BURN1_REPS the reps of each, default 2; BURN1_ARMS "fix", "line" or both, default "fix,line"):
//   dry     no water anywhere: the meal in the reaction;
//   run     Toby's: a water source at (9, 1, 0) on the obsidian, its run west to the lip at x 2, three blocks from the shore
//           across the lava: no water to step into (lavaEscape.ts directWater), the meal at once, no walk to it;
//   pool    a pool in the shore's floor at (-3, 0, 0), two cells from the lava: stepped into, the fire out, no meal needed.
// An arm's knob: lavaEscape.ts afterLavaKnobs.order (the line: off). The fix is asserted, the line measured (one MEASURE line a rep).
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { afterLavaKnobs, forgetLavaEscapes, inLavaNow } from "./lavaEscape";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.BURN1 ?? "dry,run,pool").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.BURN1_REPS ?? 2);
const ARMS = (process.env.BURN1_ARMS ?? "fix,line").split(",").map((s) => s.trim()).filter(Boolean);
/** The lava cell the bot is set into (the strip's west column, at the shore). */
const S = { x: 9040, y: 150, z: 8760 };
let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const W = (dx: number, dy: number, dz: number): Vec3 => new Vec3(S.x + dx, S.y + dy, S.z + dz);
const r1 = (n: number): number => Math.round(n * 10) / 10;

async function fill(lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> {
  const a = W(...lo);
  const b = W(...hi);
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await ow(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

type Case = "dry" | "run" | "pool";

/**
 * The box, x -9..16, y -5..6, z -10..10 round S, barriers round it: the floors set anew in place and the room over them emptied
 * (the last rep's water and blocks gone), so that the bot parked on the shore keeps its floor.
 */
async function buildSite(): Promise<void> {
  await ow(`forceload add ${S.x - 10} ${S.z - 11} ${S.x + 17} ${S.z + 11}`);
  await fill([-9, -5, -10], [16, 6, 10], "minecraft:barrier outline");
  await fill([-8, 1, -9], [15, 5, 9], "minecraft:air");
  await fill([-8, -4, -9], [15, -1, 9], "minecraft:deepslate");
  await fill([-8, 0, -9], [-1, 0, 9], "minecraft:stone");
  await fill([2, 0, -9], [15, 0, 9], "minecraft:obsidian");
  await fill([0, 0, -9], [1, 0, 9], "minecraft:lava");
}

/** The case's water, set with the bot parked, and waited for in the bot's own view of the world. */
async function water(which: Case): Promise<void> {
  if (which === "dry") return;
  const [source, seen] = which === "run" ? [W(9, 1, 0), W(2, 1, 0)] : [W(-3, 0, 0), W(-3, 0, 0)];
  await ow(`setblock ${source.x} ${source.y} ${source.z} minecraft:water`);
  // The run spreads to the lip (5 ticks a cell).
  const what = which === "run" ? "run at the lip" : "pool";
  try {
    await eventually(() => arena.bot.blockAt(seen)?.name === "water", `the ${what}`, 12000);
  } catch {
    const server = await ow(`execute if block ${seen.x} ${seen.y} ${seen.z} minecraft:water`).catch(String);
    assert.fail(`the ${what}: the bot reads ${arena.bot.blockAt(seen)?.name} there, the server answers "${server}"`);
  }
}

async function clearSite(): Promise<void> {
  await fill([-9, -5, -10], [16, 6, 10], "minecraft:air").catch(() => undefined);
  await ow(`forceload remove ${S.x - 10} ${S.z - 11} ${S.x + 17} ${S.z + 11}`).catch(() => undefined);
}

before(async () => {
  arena = await openArena("Burn1TestBot");
});

after(async () => {
  afterLavaKnobs.order = true;
  arena?.body.reflexes.stop();
  await clearSite().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Toby's kit in kind: iron and the golden helmet, the shield, blocks, tools, cooked meals; no water bucket. */
async function kit(): Promise<void> {
  await cmd("clear {bot}");
  await eventually(() => arena.bot.inventory.items().length === 0, "empty inventory");
  for (const [slot, item] of [["armor.head", "golden_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) {
    await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  }
  const items: Array<[string, number]> = [["cobblestone", 64], ["lava_bucket", 1], ["iron_pickaxe", 1], ["iron_sword", 1], ["cooked_porkchop", 12], ["bread", 4]];
  for (const [item, count] of items) await cmd(`give {bot} minecraft:${item} ${count}`);
  await eventually(() => items.every(([item, count]) => inventoryCount(arena.bot, item) >= count), "the kit", 8000);
}

const saturationOf = (): number => (arena.bot as unknown as { foodSaturation?: number }).foodSaturation ?? 0;

/** Health and food full, the saturation used up, the bar down to `food` (hunger at a tenth: a point in 4 s), then the health to `health` (17j's way). */
async function vitals(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 1; ; attempt++) {
    await cmd("effect clear {bot}");
    await cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await cmd("effect give {bot} minecraft:saturation 1 20 true");
    await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
    await cmd("effect clear {bot}");
    await cmd("effect give {bot} minecraft:hunger 10 255 true");
    await eventually(() => saturationOf() <= 0.05 || bot.food < 20, "the saturation used up", 10000);
    await cmd("effect clear {bot}");
    if (bot.food > food) {
      await cmd("effect give {bot} minecraft:hunger 60 9 true");
      await eventually(() => bot.food <= food, `food ${food}`, 60000);
      await cmd("effect clear {bot}");
    }
    await sleep(300);
    if (bot.food === food || attempt >= 4) break;
  }
  if (bot.health > health + 0.1) {
    await cmd(`damage {bot} ${r1(bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 5000);
  }
}

/** The bot parked on the shore, the reflexes off, no fire. */
async function park(): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  forgetLavaEscapes(arena.bot);
  const p = W(-6, 1, 6);
  await ow(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - p.x - 0.5, arena.bot.entity.position.z - p.z - 0.5) < 0.6 && !!arena.bot.blockAt(W(4, 0, 0)), "the bot at the site", 30000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => !onFire(arena.bot.entity), "no fire", 20000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,x=${S.x - 9},y=${S.y - 5},z=${S.z - 10},dx=26,dy=12,dz=21]`);
}

interface Outcome {
  arm: string;
  alive: boolean;
  /** Health as it was set into the lava, and at the first tick out of it. */
  startHealth: number;
  outHealth: number | null;
  lowest: number;
  /** Seconds from the first tick out of the lava to the first meal's end (the bar's rise), or null. */
  mealAfterOut: number | null;
  /** Seconds from the first tick out of the lava until the fire was out, or null (dead, or still burning at the end). */
  fireOutAfterOut: number | null;
  meals: number;
  escapes: number;
  lines: string[];
  said: string[];
  at: string;
}

/** Into the lava with the reflexes on; watched `ms` or until a death. */
async function watch(arm: string, ms: number): Promise<Outcome> {
  const bot = arena.bot;
  const startHealth = r1(bot.health);
  let lowest = bot.health;
  let died = false;
  let escapes = 0;
  let wasIn = false;
  let outAt: number | null = null;
  let outHealth: number | null = null;
  let mealAt: number | null = null;
  let fireOutAt: number | null = null;
  let meals = 0;
  let food = bot.food;
  const said: string[] = [];
  const t0 = Date.now();
  const onHealth = (): void => {
    lowest = Math.min(lowest, bot.health);
    if (bot.food > food) {
      meals++;
      mealAt ??= Date.now();
    }
    food = bot.food;
  };
  const onDeath = (): void => {
    died = true;
  };
  const onReaction = (r: { name: string }): void => {
    if (r.name === "escape_lava") escapes++;
  };
  const onSaid = (what: string): void => {
    said.push(`${((Date.now() - t0) / 1000).toFixed(1)} s ${what}`);
  };
  const onTick = (): void => {
    const inLava = inLavaNow(bot);
    if (inLava) wasIn = true;
    else if (wasIn && outAt === null) {
      outAt = Date.now();
      outHealth = r1(bot.health);
    }
    // Back in: the count starts at the last way out.
    if (inLava && outAt !== null && mealAt === null) outAt = null;
    if (outAt !== null && fireOutAt === null && !died && !onFire(bot.entity)) fireOutAt = Date.now();
  };
  bot.on("health", onHealth);
  bot.once("death", onDeath);
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("lava_escape" as never, onSaid as never);
  bot.on("physicsTick", onTick);
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    const p = W(0, 0, 0);
    await ow(`tp {bot} ${p.x + 0.5} ${p.y + 0.7} ${p.z + 0.5}`);
    while (Date.now() - t0 < ms && !died) await sleep(100);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onReaction as never);
    bot.removeListener("lava_escape" as never, onSaid as never);
    bot.removeListener("physicsTick", onTick);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const p = bot.entity.position;
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const since = (t: number | null): number | null => (t === null || outAt === null ? null : r1((t - outAt) / 1000));
  return {
    arm,
    alive: !died && bot.health > 0,
    startHealth,
    outHealth,
    lowest: died ? 0 : r1(lowest),
    mealAfterOut: since(mealAt),
    fireOutAfterOut: died ? null : since(fireOutAt),
    meals,
    escapes,
    lines,
    said,
    at: `(${(p.x - S.x).toFixed(2)}, ${(p.y - S.y).toFixed(2)}, ${(p.z - S.z).toFixed(2)})`
  };
}

function report(t: TestContext, which: string, r: Outcome, rep: number): void {
  const line = `MEASURE burn1 ${which} ${r.arm} #${rep}: ${r.alive ? "alive" : "DEAD"}, health ${r.startHealth} in, ${r.outHealth} out, lowest ${r.lowest}; first meal ${r.mealAfterOut ?? "-"} s after out (${r.meals} meals), fire out ${r.fireOutAfterOut ?? "-"} s after out; ${r.escapes} escapes; at ${r.at}`;
  t.diagnostic(line);
  console.log(line);
  t.diagnostic(`  reflexes: ${r.lines.join(" | ") || "none"}`);
  t.diagnostic(`  escape: ${r.said.join(" / ") || "none"}`);
}

async function one(t: TestContext, which: Case, arm: string, rep: number, ms = 25000): Promise<Outcome> {
  afterLavaKnobs.order = arm !== "line";
  await buildSite();
  await park();
  await kit();
  await water(which);
  await vitals(11, 16);
  const r = await watch(arm, ms);
  report(t, which, r, rep);
  return r;
}

const escapeLine = (r: Outcome): string => r.lines.filter((l) => l.startsWith("escape_lava")).join(" | ");

describe("out of the lava and burning, no water bucket (burn1)", () => {
  test("dry: no water anywhere: the meal in the reaction, alive", { skip: !ONLY.includes("dry"), timeout: 600_000 }, async (t) => {
    for (const arm of ARMS) {
      for (let rep = 1; rep <= REPS; rep++) {
        const r = await one(t, "dry", arm, rep);
        if (arm === "line") continue;
        assert.ok(r.alive, `dead: ${JSON.stringify(r)}`);
        assert.match(escapeLine(r), /still burning at health \d+\/20 \(no water bucket and no water to step into\): ate cooked_porkchop/, JSON.stringify(r.lines));
        assert.ok(r.mealAfterOut !== null && r.mealAfterOut <= 4.5, `the first meal ${r.mealAfterOut} s after out: ${JSON.stringify(r.lines)}`);
      }
    }
  });

  test("run: Toby's place, the cast's run at the lip across the lava: no walk to it, the meal at once, alive", { skip: !ONLY.includes("run"), timeout: 600_000 }, async (t) => {
    for (const arm of ARMS) {
      for (let rep = 1; rep <= REPS; rep++) {
        const r = await one(t, "run", arm, rep);
        if (arm === "line") continue;
        assert.ok(r.alive, `dead: ${JSON.stringify(r)}`);
        assert.doesNotMatch(r.lines.join(" | "), /to water/, JSON.stringify(r.lines));
        assert.match(escapeLine(r), /still burning at health \d+\/20 \(no water bucket and no water to step into\): ate cooked_porkchop/, JSON.stringify(r.lines));
        assert.ok(r.mealAfterOut !== null && r.mealAfterOut <= 4.5, `the first meal ${r.mealAfterOut} s after out: ${JSON.stringify(r.lines)}`);
        // Not carried into the lava again by a walk to the run.
        assert.ok(r.escapes <= 2, `${r.escapes} escapes: ${JSON.stringify(r.said)}`);
      }
    }
  });

  test("pool: water two cells off in the shore's floor: stepped into, the fire out, alive", { skip: !ONLY.includes("pool"), timeout: 600_000 }, async (t) => {
    for (const arm of ARMS) {
      for (let rep = 1; rep <= REPS; rep++) {
        const r = await one(t, "pool", arm, rep);
        if (arm === "line") continue;
        assert.ok(r.alive, `dead: ${JSON.stringify(r)}`);
        assert.match(escapeLine(r), /the fire out in the water at \(9037, 150, 8760\)/, JSON.stringify(r.lines));
        assert.ok(r.fireOutAfterOut !== null && r.fireOutAfterOut <= 4, `the fire out ${r.fireOutAfterOut} s after out: ${JSON.stringify(r.lines)}`);
      }
    }
  });
});
