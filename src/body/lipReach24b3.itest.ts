// Round 24b3 on the server (docs/phases/24b3.md), part 2: escape_lava's edge way takes no lip whose underside the eyes do not come
// within a player's reach (4.5) of on the lip's way (lavaEscape.ts lipReachKnobs.reach; lipReach). The place: z24c's lava sea by
// its bridge (snap-0fa94fb2, 107.8 min, the fixture 24b-z24c-bridge, read offline from the run's world), laid in the test server's
// Nether under 24b's lid of netherrack at y 59 (the test world's lava over the box: 24b's section 6.4). The arms
// (LIP24B3_ARM "line" or "fix", default fix): lipReachKnobs.reach off (the line: a lip chosen by its place alone) or on. The cases
// (LIP24B3 names them, a comma list; LIP24B3_REPS the reps of each, default 8):
//   z24c   the run's: the bot in the lava at (-72, 29, 196), health 18, as z24c's escape_lava began there (6470.3 s) after the
//          ghast's burst threw it off its bridge's end: put at (-71.5, 29.1, 196.1).
//   deep   24b's line rep 5 before the lid: thrown off the bridge's end, the body sank to (-72, 27, 195) before escape_lava began,
//          health 13 (its first plan "the edge at (-72, 31, 192), a block under the lip at (-72, 31, 191)", the lip's underside 5.2
//          and 5.4 from the eyes; dead at its foot): put at (-71.3, 27.6, 195.9).
//   deep20 `deep` with health 20: what the edge chosen does with the time to reach it (at 13 both arms' bodies die within 4.1 s).
// Every rep: z24c's kit (24b's drill's), food 20 and no saturation (17g's: no quick healing between the lava's hurts), not
// burning, the reflexes on, vanilla perception, difficulty hard (the run's). Measured (one MEASURE line a rep, the watch through
// the burn after the lava, as 17g's drill): alive, out (a stand out of the lava), the seconds in the lava (the server's rule), the
// seconds to the first stand out and the health then, the lowest health, the blocks placed, the edges the escape chose (its spot,
// its lip and the lip's reach as lipReach reads it) and every line it said.
// Run (one server-test job, a test server of its own):
//   LIP24B3=z24c,deep LIP24B3_ARM=line LIP24B3_REPS=8 npm run test:file -- --keep src/body/lipReach24b3.itest.ts
// chk3 (docs/phases/chk3.md): the kit put the shield on before the client held one. The gives are commands over RCON, and the
// client may get the items after the commands' answers (over the game's own connection); readyShield, asked right after the
// last give, found no shield carried and did nothing, and the wait for "the shield on" ran out before the rep began. The
// coordinator's runs of 2026-12-09 under eleven test servers' load: main's "z24c fix 6" and f86069d7's "deep fix 8" (the same
// message a line before the owner's merge); none in 7f651a3b's 32 reps. chk3's own runs: the client held 0 of the 3 shields
// right after the gives at 3 of 32 kits, and the kit of before failed there with main's words; the kit alone as a drill
// (shieldKitChk3.itest) left the off hand empty at 5 of 40 kits before, at 0 of 40 now. Now the kit waits for the three
// shields at the client and puts one on until the off hand holds it (LIP24B3_KIT=line: the kit of before, for the measure).
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { inventoryCount } from "./items";
import { forgetLavaEscapes, inLavaNow, lipReach, lipReachKnobs } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.LIP24B3 ?? "z24c,deep").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.LIP24B3_REPS ?? 8);
const ARM = (process.env.LIP24B3_ARM ?? "fix").trim().toLowerCase();
/** chk3: "line" puts the shield on as before (right after the gives, once). */
const KIT_LINE = (process.env.LIP24B3_KIT ?? "").trim().toLowerCase() === "line";
const TAG = "lip24b3";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

const SITE = readSite("24b-z24c-bridge");
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 10},dz=${K.z1 - K.z0}`;
const LID_Y = K.y1 + 1;
/** The fixture's own blocks: the lip's reach read from each start as the escape reads it (lipReach). */
const FIXTURE = siteLookup(SITE) as unknown as Parameters<typeof lipReach>[0];
/** The bridge's shore end, where the bot is parked while the place is laid (its client sees the box). */
const PARK = { x: -62.5, y: 34, z: 197.5 };
const CASES: Readonly<Record<string, { at: Vec3Like; health: number }>> = {
  z24c: { at: { x: -71.5, y: 29.1, z: 196.1 }, health: 18 },
  deep: { at: { x: -71.3, y: 27.6, z: 195.9 }, health: 13 },
  deep20: { at: { x: -71.3, y: 27.6, z: 195.9 }, health: 20 }
};

/** z24c's kit at 107.8 min (24b's drill's; worn: a golden helmet, iron chest and legs, diamond boots; a shield in the off hand). */
const KIT: Array<[string, number]> = [
  ["diamond_sword", 1], ["diamond_pickaxe", 1], ["stone_pickaxe", 1], ["cobbled_deepslate", 56], ["cobblestone", 5], ["cooked_mutton", 24], ["soul_sand", 25],
  ["coal", 24], ["gravel", 10], ["iron_ingot", 10], ["water_bucket", 1], ["oak_door", 3], ["oak_planks", 7], ["crafting_table", 1], ["flint_and_steel", 1], ["shield", 2],
  ["iron_helmet", 1]
];
const BLOCKS = ["cobbled_deepslate", "cobblestone", "soul_sand", "gravel", "oak_planks"];
const blocksHeld = (): number => BLOCKS.reduce((n, b) => n + inventoryCount(arena.bot, b), 0);

before(async () => {
  arena = await openArena("LipReach24b3");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty hard");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  lipReachKnobs.reach = true;
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("difficulty easy").catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  await putOut();
  lipReachKnobs.reach = ARM !== "line";
});

/** 24b's lay: the lid first (y 59), the place, the box's mobs and the Nether's ghasts and fireballs gone. */
async function layThePlace(): Promise<void> {
  const t0 = Date.now();
  await nether(`fill ${K.x0} ${LID_Y} ${K.z0} ${K.x1} ${LID_Y} ${K.z1} minecraft:netherrack`);
  await laySite((c) => nether(c), SITE);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`);
  await nether("kill @e[type=minecraft:ghast]").catch(() => undefined);
  await nether("kill @e[type=minecraft:fireball]").catch(() => undefined);
  console.log(`${TAG}: laid z24c's place in ${Math.round((Date.now() - t0) / 1000)} s`);
}

async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "diamond_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [item, count] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${count}`);
  await arena.cmd("give {bot} minecraft:shield 1");
  const bot = arena.bot;
  // chk3: what the client held right after the gives (said when short).
  const before = { shields: inventoryCount(bot, "shield"), offHand: bot.inventory.slots[45]?.name ?? null };
  if (before.shields < 3) console.log(`${TAG}: kit: right after the gives the client held ${before.shields} of the 3 shields (off hand ${before.offHand ?? "empty"})`);
  if (KIT_LINE) {
    const said = await readyShield(bot);
    if (!said) console.log(`${TAG}: kit (line): readyShield false, off hand ${bot.inventory.slots[45]?.name ?? "empty"}, shields ${inventoryCount(bot, "shield")}`);
  } else {
    // chk3: the three shields at the client first, then one put on until the off hand holds it.
    await eventually(() => inventoryCount(bot, "shield") >= 3, "the shields at the client", 10000);
    const deadline = Date.now() + 8000;
    let tries = 0;
    while (bot.inventory.slots[45]?.name !== "shield" && Date.now() < deadline) {
      tries += 1;
      const said = await readyShield(bot);
      if (bot.inventory.slots[45]?.name !== "shield") await sleep(250);
      if (tries > 1 || !said) console.log(`${TAG}: kit: the shield put on, try ${tries}: readyShield ${said}, off hand ${bot.inventory.slots[45]?.name ?? "empty"}`);
    }
  }
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[8]?.name === "diamond_boots", "the armour on");
}

const saturationOf = (): number => (arena.bot as unknown as { foodSaturation?: number }).foodSaturation ?? 0;

/** 17g's vitals: health `health`, food 20 and no saturation. */
async function vitals(health: number): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await vitalsOnce(health);
    } catch (error) {
      if (attempt >= 3) throw error;
      console.log(`${TAG}: vitals again (${error instanceof Error ? error.message : String(error)}, health ${r1(arena.bot.health)})`);
    }
  }
}

async function vitalsOnce(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => saturationOf() <= 0.05, "the saturation used up", 10000);
  await arena.cmd("effect clear {bot}");
  for (let i = 0; i < 8 && bot.health > health + 0.1; i++) {
    await arena.cmd(`damage {bot} ${r1(bot.health - health)} minecraft:magic`);
    await sleep(600);
  }
  await eventually(() => Math.abs(bot.health - health) < 0.6, `health ${health}`, 3000);
}

const burningNow = (): boolean => ((((arena.bot.entity?.metadata as unknown[] | undefined)?.[0] as number | undefined) ?? 0) & 0x01) !== 0;

/** 17g's: not burning (in water at the overworld's arena, which is taken back after). */
async function putOut(): Promise<void> {
  const bot = arena.bot;
  if (!burningNow()) return;
  const o = arena.at(0, 0, 0);
  await arena.cmd(`execute in minecraft:overworld run setblock ${o.x} ${o.y} ${o.z} minecraft:water`);
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
  await eventually(() => !burningNow(), "the fire out", 8000).catch(() => undefined);
  await arena.cmd(`execute in minecraft:overworld run setblock ${o.x} ${o.y} ${o.z} minecraft:air`);
}

async function toPlace(p: Vec3Like): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x.toFixed(3)} ${p.y.toFixed(3)} ${p.z.toFixed(3)} 0 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

interface Watch {
  lavaTicks: number;
  outAt: number | null;
  outHealth: number | null;
  lastLavaAt: number;
  lowest: number;
  died: boolean;
  lines: string[];
  t0: number;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const w: Watch = { lavaTicks: 0, outAt: null, outHealth: null, lastLavaAt: 0, lowest: bot.health, died: false, lines: [], t0: Date.now(), stop: () => undefined };
  let wasIn = false;
  const onTick = (): void => {
    if (!bot.entity || bot.health <= 0) return;
    w.lowest = Math.min(w.lowest, bot.health);
    if (inLavaNow(bot)) {
      w.lavaTicks += 1;
      w.lastLavaAt = Date.now();
      wasIn = true;
      w.outAt = null;
    } else if (wasIn && bot.entity.onGround && w.outAt === null) {
      w.outAt = Date.now();
      w.outHealth ??= bot.health;
    }
  };
  const onDeath = (): void => {
    w.died = true;
  };
  const onLine = (s: string): void => {
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(1)} ${String(s).slice(0, 300)}`);
  };
  bot.on("physicsTick", onTick);
  bot.on("death", onDeath);
  bot.on("lava_escape" as never, onLine as never);
  w.stop = () => {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("death", onDeath);
    bot.removeListener("lava_escape" as never, onLine as never);
  };
  return w;
}

/** The edges the escape chose (its plan lines: "swim N to the edge at (x, y, z)[, a block under the lip at (...) (its underside R ...)]"). */
function edgesOf(lines: string[]): string[] {
  const out: string[] = [];
  for (const l of lines) {
    const m = /^(\S+) at \(([^)]*)\), health (\d+): swim [\d.]+ to the edge at \(([^)]*)\)(?:, a block under the lip at \(([^)]*)\)(?: \(its underside (\S+))?)?/.exec(l);
    if (m) out.push(`${m[1]}s feet ${m[2]} h${m[3]}: edge ${m[4]}${m[5] ? ` lip ${m[5]}${m[6] ? ` reach ${m[6]}` : ""}` : " (a wall)"}`);
  }
  return out;
}

async function rep(name: string, n: number): Promise<void> {
  const bot = arena.bot;
  const c = CASES[name];
  await layThePlace();
  await toPlace(PARK);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z))), "the place's chunks at the client", 30000);
  await sleep(800);
  await kit();
  await vitals(c.health);
  forgetLavaEscapes(bot);
  const blocks0 = blocksHeld();
  const start0 = { health: r1(bot.health), food: bot.food, saturation: r1(saturationOf()) };
  // The lip (-72, 31, 191) from the start as lipReach reads it on the fixture (24b's line rep 5's lip).
  const lipFromStart = lipReach(FIXTURE, c.at, new Vec3(-72, 31, 192), new Vec3(-72, 31, 191));
  const w = watch();
  try {
    arena.body.reflexes.start();
    await nether(`tp ${bot.username} ${c.at.x.toFixed(3)} ${c.at.y.toFixed(3)} ${c.at.z.toFixed(3)}`);
    w.t0 = Date.now();
    while (!w.died) {
      const settled = w.outAt !== null && Date.now() - w.outAt > 2000 && arena.body.reflexes.reacting === null;
      if (settled && !burningNow()) break;
      if (w.outAt === null && Date.now() - w.t0 > 20000) break;
      if (w.lastLavaAt > 0 && Date.now() - w.lastLavaAt > 20000) break;
      await sleep(100);
    }
  } finally {
    w.stop();
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const p = bot.entity?.position;
  const alive = !w.died && bot.health > 0;
  const data = {
    start: start0,
    lipFromStart: Number.isFinite(lipFromStart) ? r1(lipFromStart) : null,
    alive,
    out: alive && !inLavaNow(bot) && w.outAt !== null,
    lavaS: r1(w.lavaTicks / 20),
    outS: w.outAt === null ? null : r1((w.outAt - w.t0) / 1000),
    outHealth: w.outHealth === null ? null : r1(w.outHealth),
    lowest: r1(w.lowest),
    health: r1(alive ? bot.health : 0),
    placed: alive ? blocks0 - blocksHeld() : null,
    at: p ? `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : null,
    ways: w.lines.filter((l) => / health \d+: /.test(l)).map((l) => l.replace(/^(\S+) at \(([^)]*)\), health (\d+): (\w+).*$/, "$1 $4@$2 h$3")),
    edges: edgesOf(w.lines),
    lines: w.lines
  };
  console.log(`MEASURE ${TAG} ${ARM} ${name} ${n} ${JSON.stringify(data)}`);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

for (let n = 1; n <= REPS; n++) {
  test(`z24c ${ARM} ${n}: z24c's escape at (-72, 29, 196), health 18: the edge it chooses within a player's reach`, { skip: !ONLY.includes("z24c"), timeout: 180_000 }, async () => {
    await rep("z24c", n);
  });
  test(`deep ${ARM} ${n}: 24b's line rep 5, sunk to (-72, 27, 195), health 13: no lip beyond a player's reach chosen`, { skip: !ONLY.includes("deep"), timeout: 180_000 }, async () => {
    await rep("deep", n);
  });
  test(`deep20 ${ARM} ${n}: the same at health 20: the edge chosen with the time to reach it`, { skip: !ONLY.includes("deep20"), timeout: 180_000 }, async () => {
    await rep("deep20", n);
  });
}
