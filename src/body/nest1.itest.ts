// Round nest1 on the server (docs/phases/nest1.md): a run's death in a nest of three cave spider spawners in a mineshaft (z1-complete-minecraft,
// minute 46: "slain by Cave Spider" in a cobweb at (-332, -4, -317), full iron, a shield, an iron sword, 28 bites in 58 s). The place is
// cut out of the run's own recording (replaySite.ts, second 2729: before the first break_spawner) and laid at its own coordinates in the
// test server's overworld: x -368 to -288, y -40 to 24, z -348 to -284, 173 cobwebs, the spawners (-335, -4, -317), (-325, -3, -318) and
// (-312, -3, -309), which spawn by themselves as the game's do (their first spawn a second after a player is within 16).
// The "model" runs the run's program again and again (mc.stripMine for lava, the next one NEST1_GAP ms after the last ends), and the
// reflexes are on. Starts (NEST1_AT): `stair` the end of the strip mine's own stair 15.5 off the nearest spawner, health 20, no spider yet
// (the first break_spawner's moment); `walls` the ledge at (-332.7, 2, -310.3) where it stood before the last one, health 19, the eight
// cave spiders of that moment summoned where the recording has them; `web` in the web it died in, second 2773.3, six cave spiders round it
// (the floor it had set at (-333, -3, -316) in place). NEST1_SPAWNERS: `three` (the place), `one` (only the spawner
// (-335, -4, -317), the other two made cobwebs: the same nest with a single spawner).
// NEST1_FOES (the web's start): how many of the six cave spiders are there, the nearest first; under six the spawners are quiet for the case.
// NEST1_AT=past: from the stair's ledge out of the reach (-330.5, 8, -300.5), all three spawners seen before, no spider: a walk of the
// model's to a place beyond the nest (-336, -7, -339) and one into it, mc.mine of a spawner and of a block beside the bot.
// It measures only (a green result proves nothing): one MEASURE line a rep.
//   NEST1_ARMS=line NEST1_REPS=4 npm run test:file -- src/body/nest1.itest.ts --keep
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { CUT_FROM, cobwebKnobs } from "./cobweb";
import { stopNavigation } from "./nav";
import { forgetNests, nestKnobs } from "./nest";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { SPAWNER_REACH, forgetSpawners, knownSpawners, lookForSpawners, offSpawner, spawnerKnobs } from "./spawners";
import { forgetStripMine } from "./stripMine";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { withCells } from "./testing/stair16o";
import { summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.NEST1_ARMS ?? "line").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.NEST1_REPS ?? 3);
const CASE_MS = Number(process.env.NEST1_MS ?? 180_000);
const GAP_MS = Number(process.env.NEST1_GAP ?? 3000);
const AT = process.env.NEST1_AT ?? "stair";
const WHICH = process.env.NEST1_SPAWNERS ?? "three";
const LOG = (process.env.NEST1_LOG ?? "off") === "on";
/** NEST1_AT=web: how many of the six cave spiders are there (the nearest first). */
const FOES = Number(process.env.NEST1_FOES ?? 6);
const PROGRAM = "const r = await mc.stripMine({ want: { lava: true } }); return { why: r.stoppedBecause, next: r.next, pos: mc.observe().position };";

const ALL = [
  { x: -335, y: -4, z: -317 },
  { x: -325, y: -3, z: -318 },
  { x: -312, y: -3, z: -309 }
];
const PAST = `for (const [name, f] of [["into", () => mc.goTo({ x: -325, y: -2, z: -316 })], ["mine", () => mc.mine({ x: -335, y: -4, z: -317 })], ["beyond", () => mc.goTo({ x: -336, y: -7, z: -339 }, { timeoutMs: 90000 })]]) { try { await f(); log(name + ": ok"); } catch (e) { log(name + ": " + e.code + " " + e.message); } } return { pos: mc.observe().position };`;
const SPAWNERS = WHICH === "one" ? ALL.slice(0, 1) : ALL;
const SITE = withCells(readSite("nest1-three-spawners"), [
  ...(WHICH === "one" ? ALL.slice(1).map((c) => ({ ...c, state: "minecraft:cobweb" })) : []),
  ...(AT === "web" ? [{ x: -333, y: -3, z: -316, state: "minecraft:cobblestone" }] : [])
]);
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;
const START = AT === "past" ? { x: -330.5, y: 8, z: -300.5 } : AT === "web" ? { x: -332.38, y: -2.1, z: -316.38 } : AT === "walls" ? { x: -332.7, y: 2, z: -310.3 } : { x: -332.5, y: 8, z: -305.5 };
/** The cave spiders about at the third start (recording second 2769.6). */
const SPIDERS = AT === "web" ? [[-333.2, -1, -315.4], [-332.5, -1, -314.5], [-331.6, -3, -316], [-331.3, -4, -317.8], [-336, -3, -316.6], [-329.3, -4, -315.4]] : [[-339.7, 0.4, -308.6], [-337.3, 0.9, -306.4], [-335.6, -5, -321.7], [-329.2, -4, -315.4], [-335.7, 1.9, -320.2], [-322.5, -9, -314.7], [-326.3, -3, -317.6], [-322, -3, -317.5]];
/** The run's hunger at the start. */
const FOOD = AT === "web" ? 17 : AT === "walls" ? 19 : 16;
/** A rep is out once the bot has been this far from every spawner, or this deep, for OUT_MS. */
const OUT = 32;
const OUT_MS = 10_000;

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
let laid = false;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const fmt = (p: { x: number; y: number; z: number }): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

/**
 * The arms: `line` everything of the round off; `nest` the nest's rule alone (nest.ts nestKnobs.on); `cut` the web cut first alone,
 * whatever is at hand and however long it takes (cobwebKnobs.cutFrom 1); `web` the web's rule as built (cutFrom 3 and cutShort); `near`
 * the second try from beside the spawner alone (spawnerKnobs.nearer); `fix` all of it as built, the default knobs.
 */
const BUILT = { nest: nestKnobs.on, cut: cobwebKnobs.cutFrom, short: cobwebKnobs.cutShort, nearer: spawnerKnobs.nearer };
function applyArm(arm: string): void {
  nestKnobs.on = arm === "nest" || (arm === "fix" && BUILT.nest);
  cobwebKnobs.cutFrom = arm === "fix" ? BUILT.cut : arm === "cut" ? 1 : arm === "web" ? CUT_FROM : Infinity;
  cobwebKnobs.cutShort = arm === "web" || (arm === "fix" && BUILT.short);
  spawnerKnobs.nearer = arm === "near" || (arm === "fix" && BUILT.nearer);
}

before(async () => {
  arena = await openArena("NestBot1");
  arena.bot.on("death", () => void (deaths += 1));
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`NEST1 difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  applyArm("line");
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("gamemode creative {bot}");
  await arena.cmd("effect give {bot} minecraft:resistance 600 255 true");
  await arena.cmd("effect give {bot} minecraft:slow_falling 600 0 true");
  await ow(`tp {bot} ${START.x} 200 ${START.z} 0 0`);
  const seen = (): boolean => [K.x0, -330, K.x1].every((x) => [K.z0, -315, K.z1].every((z) => bot.blockAt(new Vec3(x, 0, z)) !== null));
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && seen(), "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
    // The client's light and blocks anew (webSpawner20e.itest.ts placeBack).
    await ow(`tp {bot} ${START.x + 2000} 200 ${START.z} 0 0`);
    await eventually(() => bot.blockAt(new Vec3(K.x0, 0, K.z0)) === null, "the place unloaded", 60000).catch(() => undefined);
    await ow(`tp {bot} ${START.x} 200 ${START.z} 0 0`);
    await eventually(seen, "the box seen again", 120000);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  for (const s of SPAWNERS) {
    await ow(`setblock ${s.x} ${s.y} ${s.z} minecraft:air`);
    await ow(`setblock ${s.x} ${s.y} ${s.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:cave_spider"}},Delay:${AT === "web" && FOES < 6 ? 32000 : 20}s}`);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await h.give("dirt", 9);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 142, 250)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 42, 131)}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword"), "the stone sword", 8000);
  await h.give("crafting_table", 2);
  await arena.cmd(`give {bot} ${worn("stone_axe", 75, 131)}`);
  await h.give("furnace", 2);
  for (const n of [64, 64, 64, 64, 15]) await h.give("cobblestone", n);
  await h.give("iron_sword", 1);
  const rest: Array<[string, number]> = [
    ["jungle_log", 19], ["stick", 3], ["oak_door", 3], ["water_bucket", 1], ["leather", 15], ["andesite", 57], ["gravel", 32], ["apple", 1], ["cocoa_beans", 3], ["diorite", 19], ["cooked_porkchop", 5],
    ["white_wool", 2], ["chicken", 1], ["cooked_mutton", 2], ["feather", 4], ["cooked_beef", 35], ["granite", 31], ["iron_ingot", 11], ["ender_pearl", 1], ["grass_block", 1], ["flint", 6], ["flint_and_steel", 1], ["cooked_chicken", 2]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots", "the run's kit", 10000);
}

async function atStart(): Promise<void> {
  const bot = arena.bot;
  await kit();
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  // The run's hunger (16 at the first start, 19 at the walls', 17 in the web), its saturation used up: a full bot heals a bite in half a
  // second, the run's healed none under 18. High over the place, falling slowly, out of every spawner's reach.
  await arena.cmd("effect clear {bot} minecraft:saturation");
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} ${START.x} 300 ${START.z} 0 0`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
  await eventually(() => bot.food <= FOOD, "hungry", 30000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  forgetSpawners(bot);
  forgetNests(bot);
  forgetStripMine(bot);
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} 180 20`);
  await arena.cmd("effect clear {bot}");
  await eventually(() => (bot.entity.onGround || AT === "web") && Math.abs(bot.entity.position.x - START.x) < 0.15 && Math.abs(bot.entity.position.y - START.y) < 0.6, "at the start", 10000);
}

function websAbout(): number {
  const bot = arena.bot;
  const p = bot.entity.position;
  let n = 0;
  const e = 1e-3;
  for (let x = Math.floor(p.x - 0.3 + e); x <= Math.floor(p.x + 0.3 - e); x++)
    for (let y = Math.floor(p.y + e); y <= Math.floor(p.y + 1.8 - e); y++)
      for (let z = Math.floor(p.z - 0.3 + e); z <= Math.floor(p.z + 0.3 - e); z++) if (bot.blockAt(new Vec3(x, y, z))?.name === "cobweb") n += 1;
  return n;
}

async function nestCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 6680");
  await placeBack();
  await atStart();
  const cursor = arena.body.events.cursor();
  const t0 = Date.now();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const deaths0 = deaths;
  const lines: string[] = [];
  const by: Record<string, number> = {};
  const started: Record<string, number> = {};
  let hits = 0;
  let min = bot.health;
  let webTicks = 0;
  let run = 0;
  let longest = 0;
  let inReachTicks = 0;
  let near8 = false;
  let entered = 0;
  let outSince: number | null = null;
  let nearest = Infinity;
  let deepest = bot.entity.position.y;
  let ticks = 0;
  const trail: string[] = [];
  const offAll = (): number => Math.min(...ALL.slice(0, SPAWNERS.length).map((s) => offSpawner(s, bot.entity.position)));
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; cause: { name?: string } | null; health: number[]; reaction: string | null; at: number[] };
    const who = d.cause?.name ?? d.damage;
    by[who] = (by[who] ?? 0) + 1;
    hits += 1;
    lines.push(`${secs()}s HURT ${who} ${d.health[0].toFixed(1)}->${d.health[1].toFixed(1)} at ${fmt({ x: d.at[0], y: d.at[1], z: d.at[2] })} ${d.reaction ?? "-"}`);
  });
  const onTick = (): void => {
    if (!bot.entity || bot.health <= 0) return;
    ticks += 1;
    min = Math.min(min, bot.health);
    const w = websAbout();
    if (w > 0) webTicks += 1;
    run = w > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
    const d = offAll();
    nearest = Math.min(nearest, d);
    if (d <= SPAWNER_REACH) inReachTicks += 1;
    if (d <= 8 && !near8) {
      near8 = true;
      entered += 1;
    } else if (d > SPAWNER_REACH) near8 = false;
    deepest = Math.min(deepest, bot.entity.position.y);
    outSince = d > OUT ? (outSince ?? Date.now()) : null;
    if (ticks % 40 === 0) trail.push(`${secs()} ${fmt(bot.entity.position)} h${r1(bot.health)}${w ? " WEB" : ""} ${arena.body.reflexes.reacting ?? "-"}`);
  };
  bot.on("physicsTick", onTick);
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      started[d.name] = (started[d.name] ?? 0) + 1;
      lines.push(`${secs()}s start ${d.name} ${bot.entity ? fmt(bot.entity.position) : "?"} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void lines.push(`${secs()}s end ${d.name} ${bot.entity ? fmt(bot.entity.position) : "?"} h${r1(bot.health)}: ${String(d.outcome).slice(0, 300)}`))
  ];
  if (AT === "past") {
    lookForSpawners(bot);
    setPerception(bot, OPEN);
    lookForSpawners(bot);
    for (const s of knownSpawners(bot)) Object.assign(s, { sighted: true, kind: "cave_spider" });
    setPerception(bot, VANILLA);
  } else if (AT !== "stair") {
    await arena.cmd(`damage {bot} ${AT === "web" ? 4 : 1}`);
    for (const [x, y, z] of AT === "web" ? SPIDERS.slice(0, FOES) : SPIDERS) await summonArmed(ow, `summon minecraft:cave_spider ${x} ${y} ${z} {PersistenceRequired:1b}`);
  }
  const mode = `${bot.game?.gameMode}, health ${r1(bot.health)}, food ${bot.food}`;
  arena.body.reflexes.start();
  const programs: string[] = [];
  let over = false;
  const model = (async (): Promise<void> => {
    while (!over && Date.now() - t0 < CASE_MS - 1000 && bot.health > 0 && deaths === deaths0) {
      const r = await arena.body.runProgram(AT === "past" ? PAST : PROGRAM, { timeoutMs: Math.max(1000, CASE_MS - (Date.now() - t0)) }).catch((e: unknown) => ({ status: "threw", error: { message: String(e) } }) as { status: string; error?: { message?: string }; value?: unknown });
      const out = r as { status: string; error?: { message?: string }; value?: { why?: string } };
      programs.push(`${secs()}s ${out.status}${out.error ? `: ${String(out.error.message).slice(0, 200)}` : `: ${JSON.stringify(out.value ?? null).slice(0, AT === "past" ? 1500 : 400)}`}`);
      if (AT === "past") {
        const logs = ((r as { logs?: unknown[] }).logs ?? []).map((x) => String(x).slice(0, 400));
        programs.push(...logs, `nearest ${r1(nearest)}`);
        if (logs.some((x) => /beyond: ok/.test(x))) break;
      }
      if (bot.health <= 0) break;
      await sleep(GAP_MS);
    }
  })();
  let modelOver = false;
  if (AT === "past") void model.then(() => (modelOver = true));
  const isOut = (): boolean => modelOver || outSince !== null && Date.now() - outSince >= OUT_MS;
  while (Date.now() - t0 < CASE_MS && deaths === deaths0 && !isOut()) await sleep(100);
  const died = deaths > deaths0;
  const took = (Date.now() - t0) / 1000;
  const end = bot.entity?.position ? fmt(bot.entity.position) : "?";
  const health = r1(bot.health);
  over = true;
  arena.body.interrupt("the case's end");
  await Promise.race([model, sleep(3000)]);
  await quiet();
  bot.removeListener("physicsTick", onTick);
  for (const off of offs) off();
  stopHits(bot);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  const broken = SPAWNERS.map((s) => {
    const b = bot.blockAt(new Vec3(s.x, s.y, s.z));
    return b ? b.name !== "spawner" : null;
  });
  const said = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && /spawner|nest/.test(e.name) ? [`${e.name}: ${String(e.detail).slice(0, 500)}`] : []));
  const data = { died, out: outSince !== null && !died, s: r1(took), minHealth: died ? 0 : r1(min), health: died ? 0 : health, hits, by, webS: r1(webTicks / 20), longestWebS: r1(longest / 20), inReachS: r1(inReachTicks / 20), entered, breaks: started.break_spawner ?? 0, broken, deepest: r1(deepest), end, mode, started, programs, said, trail, ...(LOG ? { lines } : { lines: lines.slice(0, 120) }) };
  console.log(`MEASURE nest1 ${arm} ${rep} ${AT} ${WHICH} ${JSON.stringify(data)}`);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of ARMS) {
    test(`nest ${arm} ${rep} (${AT}, ${WHICH}): the strip mine started again and again at a mineshaft's cave spider nest`, { timeout: CASE_MS + 240_000 }, async () => {
      await nestCase(arm, rep);
    });
  }
}
