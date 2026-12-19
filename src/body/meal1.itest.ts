// Round meal1 on the server (docs/phases/meal1.md): no meal of the body begins that its own cut ends at once (mealStart.ts
// mealStartKnobs.reach), line (off: a meal begun in the fight, cut at the next tick) against fix (on). tobycm9's run 13, the pearl
// hunt in the warped forest: in its fights with an angry enderman at hand the body's meal began 11 times, each cut at the next
// tick ("enderman 0.6 blocks away, in reach"), the sweet berries in the hand each time and the iron sword's next blow 1.2 of its 6.
//
// The place: the overworld sky arena at midnight (no daylight teleport), weather clear, easy, no mob spawns; run 13's kit then (iron
// armour, an iron sword in hand, the shield in the off hand, sweet berries beside the sword); health 17 and food 16 (hungry: no
// healing under 18, and the bar under 18 with the health under 20 is the body's meal's reading). One enderman 1.6 blocks in front,
// still (its walk's speed 0, Slowness X, knockback resistance 1: in the sword's reach the whole fight, as the run's stood at 0.6 to
// 2.8), made angry at the bot by a blow of 1 named the bot's. The reflexes on, and the fight as the hunt fights it: the body's
// activity marked fighting (pearlHunt.ts around huntEnderman: the reflexes leave the fight to it; without the mark the defend
// reflex takes the body over, as a first try with the program mc.attack showed), the hunt's fightOne under whileSafe through
// endermen.ts killEnderman.
// Counted a rep: the meals begun, eaten and cut (the reflexes' meal_start and meal_end, with why), the bot's blows (each drop of the
// enderman's health, the game's own number) and the weak ones (under 3 of the iron sword's 6: struck with the charge started anew),
// the enderman killed and when, the bot's lowest health and its health drops (the enderman's blows that came through).
// Env: MEAL1_ARMS (default "line,fix"), MEAL1_REPS (default 4 an arm; the arms' order turned every other rep), MEAL1_MS (a rep's
// limit, default 30 s).
// Run: npm run test:file -- src/body/meal1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { killEnderman } from "./endermen";
import { mealStartKnobs } from "./mealStart";
import { readyShield } from "./shield";
import { deathOf, trackDeaths } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ARMS = (process.env.MEAL1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.MEAL1_REPS ?? 4));
const REP_MS = Number(process.env.MEAL1_MS ?? 30_000);
const TAG = "meal1";
const HEALTH = 17;
const FOOD = 16;
/** The enderman's health (the game's metadata: living_entity's `health`, index 9 for 1.21.11). */
const HEALTH_KEY = 9;

const r1 = (v: number): number => Math.round(v * 10) / 10;
let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const knobWas = mealStartKnobs.reach;

function setArm(arm: string): void {
  if (arm === "line") mealStartKnobs.reach = false;
  else if (arm === "fix") mealStartKnobs.reach = true;
  else throw new Error(`no arm ${arm} (line, fix)`);
}

before(async () => {
  arena = await openArena("Meal_1");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  trackDeaths(arena.bot);
});

after(async () => {
  mealStartKnobs.reach = knobWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Run 13's kit in the hunt: iron armour, the iron sword in hand, the shield in the off hand, sweet berries beside the sword. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:iron_sword");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:sweet_berries 22");
  await arena.cmd("item replace entity {bot} hotbar.2 with minecraft:netherrack 32");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[36]?.name === "iron_sword" && bot.inventory.slots[37]?.name === "sweet_berries", "the kit", 10000);
  bot.setQuickBarSlot(0);
  await eventually(() => bot.heldItem?.name === "iron_sword", "the sword in hand", 4000);
  await readyShield(bot).catch(() => false);
}

/** Health and food full, the food down to FOOD (its saturation spent with it), then the health down to HEALTH (magic: no armour). */
async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000);
  if (bot.food > FOOD) {
    await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
    await eventually(() => bot.food <= FOOD, `food ${FOOD}`, 30000);
  }
  await arena.cmd("effect clear {bot}");
  await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - HEALTH)} minecraft:magic`);
  await eventually(() => Math.abs(bot.health - HEALTH) < 0.6, `health ${HEALTH}`, 8000);
}

interface Outcome {
  arm: string;
  rep: number;
  begun: number;
  eaten: number;
  cut: number;
  cutWhy: string[];
  blows: number[];
  weak: number;
  killed: boolean;
  killedAt: number | null;
  lowest: number;
  hurts: number;
  words: string;
  seconds: number;
}

function line(o: Outcome): string {
  return `MEASURE meal1 ${o.arm} rep ${o.rep}: meals begun ${o.begun}, eaten ${o.eaten}, cut ${o.cut}${o.cutWhy.length ? ` (${[...new Set(o.cutWhy)].join("; ")})` : ""}; blows ${o.blows.length} (weak ${o.weak}: ${o.blows.map(r1).join("/")}); ${o.killed ? `killed at ${o.killedAt} s` : "not killed"}; health lowest ${o.lowest}, hurt ${o.hurts} times; ${o.seconds} s; the call: ${o.words.slice(0, 200)}`;
}

async function runRep(arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await arena.cmd(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await arena.reset();
  await kit();
  await arena.cmd("time set 18000");
  await arena.cmd("weather clear");
  await vitals();
  setArm(arm);
  const o = arena.origin;
  const cx = o.x + 0.5;
  const cz = o.z + 0.5;
  const y = o.y;
  await ow(`tp {bot} ${cx.toFixed(3)} ${y} ${cz.toFixed(3)} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - cx) < 0.2 && Math.abs(bot.entity.position.z - cz) < 0.2 && bot.entity.onGround, "the bot at the middle", 8000);
  const known = new Set(Object.keys(bot.entities).map(Number));
  await ow(`summon minecraft:enderman ${(cx + 1.6).toFixed(3)} ${y} ${cz.toFixed(3)} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let ender: Entity | undefined;
  await eventually(() => !!(ender = Object.values(bot.entities).find((e) => e.name === "enderman" && !known.has(e.id) && !!e.position)), "the enderman at the client", 8000);
  await ow(`attribute @e[tag=${TAG},limit=1] minecraft:movement_speed base set 0`);
  await ow(`attribute @e[tag=${TAG},limit=1] minecraft:knockback_resistance base set 1`);
  await ow(`effect give @e[tag=${TAG},limit=1] minecraft:slowness infinite 9 true`);
  await sleep(300);
  await ow(`damage @e[tag=${TAG},limit=1] 1 minecraft:player_attack by ${bot.username}`);
  const id = ender!.id;
  const healthOf = (): number | null => {
    const v = (bot.entities[id]?.metadata as unknown[] | undefined)?.[HEALTH_KEY];
    return typeof v === "number" ? v : null;
  };
  await eventually(() => (healthOf() ?? 40) < 40, "the enderman's blow of 1 at the client", 4000).catch(() => undefined);

  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  let begun = 0;
  let eaten = 0;
  let cut = 0;
  const cutWhy: string[] = [];
  const blows: number[] = [];
  let lastHealth = healthOf() ?? 39;
  let killedAt: number | null = null;
  let lowest = bot.health;
  let was = bot.health;
  let hurts = 0;
  const onStart = (): void => {
    begun += 1;
  };
  const onEnd = (d: { ate: string | null; why?: string }): void => {
    if (d.ate) eaten += 1;
    else {
      cut += 1;
      if (d.why) cutWhy.push(d.why.replace(/[\d.]+ blocks/, "N blocks"));
    }
  };
  const onTick = (): void => {
    const h = healthOf();
    if (h !== null && h < lastHealth - 0.05) {
      blows.push(lastHealth - h);
      lastHealth = h;
    }
    if (killedAt === null && (deathOf(bot, id) || (h !== null && h <= 0))) killedAt = sec();
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health < was - 0.5) hurts += 1;
    was = bot.health;
  };
  bot.on("meal_start" as never, onStart as never);
  bot.on("meal_end" as never, onEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  arena.body.reflexes.start();
  let words = "";
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort("the rep's limit"), REP_MS);
  const ctx = arena.body.context(stop.signal);
  try {
    ctx.activity.fighting = true;
    try {
      words = `ok: ${JSON.stringify(await killEnderman(ctx, id, { timeoutMs: REP_MS - 1000 }))}`;
    } catch (error) {
      words = `error: ${String(error).slice(0, 200)}`;
    } finally {
      ctx.activity.fighting = false;
    }
    // The last blow's death at the client, and the drop of its health.
    await eventually(() => killedAt !== null, "the death at the client", 1500).catch(() => undefined);
  } finally {
    clearTimeout(timer);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("meal_start" as never, onStart as never);
    bot.removeListener("meal_end" as never, onEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    bot.clearControlStates();
  }
  const out: Outcome = { arm, rep, begun, eaten, cut, cutWhy, blows, weak: blows.filter((b) => b < 3).length, killed: killedAt !== null, killedAt, lowest: r1(lowest), hurts, words, seconds: sec() };
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await sleep(300);
  return out;
}

test(`meal1: the enderman's fight, hungry, line against fix, ${REPS} reps an arm`, { timeout: 60 * 60_000 }, async (t) => {
  const outs: Outcome[] = [];
  for (let rep = 1; rep <= REPS; rep++) {
    const arms = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
    for (const arm of arms) {
      const o = await runRep(arm, rep);
      outs.push(o);
      console.log(line(o));
      t.diagnostic(line(o));
    }
  }
  for (const arm of ARMS) {
    const mine = outs.filter((o) => o.arm === arm);
    const sum = (f: (o: Outcome) => number): number => mine.reduce((n, o) => n + f(o), 0);
    const text = `SUMMARY meal1 ${arm}: ${mine.length} reps; meals begun ${sum((o) => o.begun)}, eaten ${sum((o) => o.eaten)}, cut ${sum((o) => o.cut)}; blows ${sum((o) => o.blows.length)}, weak ${sum((o) => o.weak)}; killed ${mine.filter((o) => o.killed).length} (at ${mine.map((o) => o.killedAt ?? "-").join("/")} s); lowest ${mine.map((o) => o.lowest).join("/")}; hurt ${sum((o) => o.hurts)}`;
    console.log(text);
    t.diagnostic(text);
  }
  const fix = outs.filter((o) => o.arm === "fix");
  // The fix: no meal begun while the angry enderman stood in the sword's reach (one may begin after its death, which is eaten).
  if (fix.length > 0) assert.equal(fix.reduce((n, o) => n + o.cut, 0), 0, "the fix: a meal begun and cut in the fight");
});
