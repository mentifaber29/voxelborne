// Round 15a on the server (docs/phases/15a.md): the owner's word of 2026-11-30 (a gold piece always worn in the Nether; the
// entry allowed without one, then a piece crafted at once of the nuggets and the gold ingots carried, netherGold.ts). z14i-s6
// (the line a1f6ae18, server 6, 434.0 min, "slain by Hoglin" after two piglins' blows): back into the Nether at 421.9 with 4
// gold ingots, no nuggets, a leather helmet and no gold piece.
//
// The drill goes through a real portal with the model's call, mc.enterPortal (Body.runProgram, the api's binding: the trip,
// secureArrival, the step out), from a sky platform in the overworld at (8600, 200, 8200) to a built Nether site round the
// portal it links to, (1075, 100, 1025): netherrack 19 by 21 at y 99, barriers round it and over it, a lit obsidian frame along x
// at z 1025 (the opening x 1075..1076, y 100..102); natural spawning off. Each rep: the run's kit at 421.9 (worn: a leather
// helmet, iron chestplate 25 %, leggings 20 %, boots 94 %, a shield 92 %; carried: a spare iron boots, 2 shields, a diamond sword,
// an iron pickaxe, 6 dark oak planks and 12 logs, 12 cooked porkchops and 6 chickens, a furnace and 23 coal, 2 boats, a water
// bucket, 11 pearls and 8 rods) with the case's gold; health 20, food 17 (no regeneration in the measure). Two piglins stand
// 9 and 10 off south of the portal (a golden spear, a crossbow: the run's spear blows and arrow), held (NoAI) until the bot is
// in the Nether, then let go. The reflexes on; the trip; then REP_MS with no program (the model's next turn took 24.6 s in the
// run), the reflexes acting as they do.
// Cases (GOLD15A, a comma list; default "none,some,ore,watch"):
//   none   the run's gold: 4 gold_ingot, no nugget; two piglins (GOLD15A_REPS pairs, default 6);
//   some   4 gold_ingot and 14 gold_nugget (the helmet's 5: the line's 11s quiet moment makes it too, once one comes); two
//          piglins (GOLD15A_SOME pairs, default 3);
//   ore    1 gold_ingot, no piglin, 16 nether_gold_ore in a wall 5 east of the portal (the arrival mines it; 1 pair);
//   watch  arrived with a golden helmet at 4 %, the 4 ingots: a program's mc.wait(25000) runs and the helmet breaks (taken off
//          by command, as a break leaves the slot); the watch cuts into the wait (1 pair).
// Round 15b's cases (docs/phases/15b.md, the owner's word of 2026-12-01: the golden helmet; golden boots only with no pickaxe
// for the nuggets), GOLD15A=hfull,hpart,hnone,hnopick,hbroken: the arms "line" (15a's pieces, netherGoldKnobs.helmet off) and
// "fix" (the helmet, on), the watch on in both; an iron helmet worn (the full kit's 15 points with the iron set), no piglin;
// GOLD15B_PAIRS pairs each (default 2):
//   hfull    5 gold_ingot;
//   hpart    4 gold_ingot, the ore wall;
//   hnone    no gold, the ore wall;
//   hnopick  4 gold_ingot, no ore: a program's mc.wait(40000), the pickaxe taken 3 s in (by command); 15 s later a pickaxe and
//            45 gold_nugget given (a pickaxe there again and the helmet's worth: the boots took the 4 ingots);
//   hbroken  arrived with a golden helmet at 4 % (the iron one carried), 4 gold_ingot, the ore wall: a program's
//            mc.wait(30000), the helmet broken 3 s in.
// The kit carries 8 iron ingots: the Nether's gate asks for the iron reserve since 14s3 and 14s4 (without it no trip, 15a's
// cases too: "missing_kit ... no iron ingots for new pickaxes"). The bastion book is forgotten before each rep (bastion.ts
// forgetBastions): in the first 15b set a zone noted in one rep put the ore wall in it for the reps after; each line says
// whether the wall lay in a zone at the rep's end.
// Arms (GOLD15A_ARMS, default "line,fix", alternating which comes first): "line" netherGoldKnobs.piece off; "fix" on.
// One GOLD15A line a rep: the arm, the case, the arrival's words, when a gold piece went on (s after the arrival), the piglins'
// blows (and the first's time), dead or not, the lowest health, the reactions. Asserted after all reps of a case: the fix wore
// gold in every rep of every case (by the arrival, or the watch once the reflexes let go), the piece the gold makes; the line
// never did in none, ore and watch. A rep whose trip did not happen (no change of world in 60 s) is said and run again.
// Round 20d3 (docs/phases/20d3.md, the owner's 109: never break obsidian or a portal frame for a table fetch, walk round, else a
// new table of the 4 planks): hbroken's GOLD20D3_ARMS ("rdoff,rdon": tableKitKnobs.round off or on, 20d2's goldFirst off in both
// so that 19g2's fetch acts before mc.wait) with the frame laid again and the table left beyond it each rep; GOLD20D3_WALL=1 the
// table walled in with obsidian (no way round). See RD_ARMS below.
// Round 20d4 (docs/phases/20d4.md, stationBack.ts stationBackKnobs.spare; the owner's 142: the other take-backs spare obsidian
// and a portal's frame now): GOLD15A=hback, the take-back of the body's own station at 20d3's place beyond the arrival portal's
// frame (9i's kept table, 6s's furnace), GOLD20D4_ARMS "sboff,sbon". See SB_ARMS below.
// Run: npx tsx tools/coordinator/lockrun.ts 9 "15a gold" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/netherGold15a.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { stopHits, watchHits } from "../eval/hits";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { forgetCaution } from "./caution";
import { wearsGold } from "./items";
import { stopNavigation } from "./nav";
import { forgetBastions, inBastionZone } from "./bastion";
import { leftTablesOf, noteLeftByCut, releaseTable, takeStationBack } from "./crafting";
import { helmetAheadKnobs } from "./helmetAhead";
import { forgetNetherGold, netherGoldKnobs } from "./netherGold";
import { setReacting } from "./reacting";
import { stationBackKnobs } from "./stationBack";
import { tableKitKnobs } from "./tableKit";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";
import { summonArmed } from "./testing/spawnHand";

const CASES = (process.env.GOLD15A ?? "none,some,ore,watch").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.GOLD15A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean) as Array<"line" | "fix">;
const REPS = Math.max(1, Number(process.env.GOLD15A_REPS ?? 6));
const SOME_REPS = Math.max(1, Number(process.env.GOLD15A_SOME ?? 3));
const REP_MS = Number(process.env.GOLD15A_MS ?? 40_000);
/** GOLD15A_TRACK=1: the bot's place, its dig and the item spawns each second in the rep's line. */
const TRACK = process.env.GOLD15A_TRACK === "1";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const inNether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const inOver = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

/** The overworld's platform: the floor's top at y 200, the portal along x at z 8200 (the opening x 8600..8601, y 201..203). */
const O = { x: 8600, y: 201, z: 8200 };
/** The Nether's site: the floor's top at y 99 (feet at 100), the portal along x at z 1025 (the opening x 1075..1076, y 100..102). */
const N = { x: 1075, y: 100, z: 1025 };
const NR = { x0: N.x - 9, x1: N.x + 9, z0: N.z - 10, z1: N.z + 10 };
const N_AREA = `x=${NR.x0 - 2},y=${N.y - 4},z=${NR.z0 - 2},dx=${NR.x1 - NR.x0 + 4},dy=16,dz=${NR.z1 - NR.z0 + 4}`;
const O_AREA = `x=${O.x - 8},y=${O.y - 4},z=${O.z - 8},dx=16,dy=16,dz=16`;

async function fillWith(run: (c: string) => Promise<string>, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await run(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** The overworld's platform and portal (one chunk), and the Nether's site and portal (four chunks), both forceloaded. */
async function buildSites(): Promise<void> {
  await inOver(`forceload add ${O.x - 6} ${O.z - 6} ${O.x + 6} ${O.z + 6}`);
  await fillWith(inOver, O.x - 6, O.y - 2, O.z - 6, O.x + 7, O.y + 7, O.z + 6, "barrier");
  await fillWith(inOver, O.x - 5, O.y, O.z - 5, O.x + 6, O.y + 6, O.z + 5, "air");
  await fillWith(inOver, O.x - 5, O.y - 1, O.z - 5, O.x + 6, O.y - 1, O.z + 5, "stone");
  await fillWith(inOver, O.x - 1, O.y - 1, O.z, O.x + 2, O.y + 3, O.z, "obsidian");
  await fillWith(inOver, O.x, O.y, O.z, O.x + 1, O.y + 2, O.z, "nether_portal[axis=x]");
  await inNether(`forceload add ${NR.x0 - 1} ${NR.z0 - 1} ${NR.x1 + 1} ${NR.z1 + 1}`);
  await fillWith(inNether, NR.x0 - 1, N.y - 2, NR.z0 - 1, NR.x1 + 1, N.y + 8, NR.z1 + 1, "barrier");
  await fillWith(inNether, NR.x0, N.y, NR.z0, NR.x1, N.y + 7, NR.z1, "air");
  await fillWith(inNether, NR.x0, N.y - 1, NR.z0, NR.x1, N.y - 1, NR.z1, "netherrack");
  await fillWith(inNether, N.x - 1, N.y - 1, N.z, N.x + 2, N.y + 3, N.z, "obsidian");
  await fillWith(inNether, N.x, N.y, N.z, N.x + 1, N.y + 2, N.z, "nether_portal[axis=x]");
  // 15b: the server's own nether gold ore round the site, seen through the barriers and out of any path (15b's hnopick: the watch
  // walked at it 40 s while the pickaxe went), made netherrack: only the drill's ore wall is gold here.
  await inNether(`forceload add ${NR.x0 - 16} ${NR.z0 - 16} ${NR.x1 + 16} ${NR.z1 + 16}`);
  for (let y = N.y - 12; y <= N.y + 12; y += 8) await fillWith(inNether, NR.x0 - 16, y, NR.z0 - 16, NR.x1 + 16, Math.min(N.y + 12, y + 7), NR.z1 + 16, "netherrack replace minecraft:nether_gold_ore");
  await inNether(`forceload remove ${NR.x0 - 16} ${NR.z0 - 16} ${NR.x1 + 16} ${NR.z1 + 16}`);
  await inNether(`forceload add ${NR.x0 - 1} ${NR.z0 - 1} ${NR.x1 + 1} ${NR.z1 + 1}`);
}

/** 20d2: the obsidian of the Nether's portal frame still standing (14 when whole). */
function frameLeft(): number {
  let n = 0;
  for (let x = N.x - 1; x <= N.x + 2; x++) for (let y = N.y - 1; y <= N.y + 3; y++) if (arena.bot.blockAt(new Vec3(x, y, N.z))?.name === "obsidian") n += 1;
  return n;
}

/** The ore case's wall: netherrack 2 deep at x N.x+6..7, its face of nether gold ore at x N.x+5, 8 long and 2 high (z N.z+1..8). */
async function oreWall(on: boolean): Promise<void> {
  await fillWith(inNether, N.x + 5, N.y, N.z + 1, N.x + 7, N.y + 2, N.z + 8, on ? "netherrack" : "air");
  if (on) await fillWith(inNether, N.x + 5, N.y, N.z + 1, N.x + 5, N.y + 1, N.z + 8, "nether_gold_ore");
}

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** 15b: the kit's pickaxe (none: the boots' one way), more carried, and the arms' knob (15b: line 15a's pieces, fix the helmet). */
interface KitOptions {
  pickaxe?: boolean;
  extra?: Array<[string, number]>;
  helmetArms?: boolean;
}

/** z14i-s6's kit at 421.9 (the trace's state and equipment) with `gold` and the head `head`; 15b: 8 iron ingots (the gate); 16j: 10, 16b's reserve. */
async function kit(gold: Array<[string, number]>, head: string, opts: KitOptions = {}): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", head], ["chest", worn("iron_chestplate", 0.25)], ["legs", worn("iron_leggings", 0.2)], ["feet", worn("iron_boots", 0.94)]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with ${item}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.92)}`);
  await arena.cmd("give {bot} minecraft:diamond_sword");
  const items: Array<[string, number]> = [...(opts.pickaxe === false ? [] : ([["iron_pickaxe", 1]] as Array<[string, number]>)), ["iron_ingot", 10], ...(opts.extra ?? []), ["iron_boots", 1], ["shield", 2], ["dark_oak_planks", 6], ["dark_oak_log", 12], ["cooked_porkchop", 12], ["cooked_chicken", 6], ["furnace", 1], ["coal", 23], ["dark_oak_boat", 2], ["water_bucket", 1], ["ender_pearl", 11], ["blaze_rod", 8], ["flint_and_steel", 1], ["arrow", 13], ...gold];
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => bot.inventory.items().some((i) => i.name === "blaze_rod") && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield", "the kit", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  // Food 17 (the bar under 18: no regeneration in the measure), then the health full.
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
}

async function summon(type: string, x: number, z: number, hand: string): Promise<void> {
  const out = await summonArmed(inNether, `summon minecraft:${type} ${x} ${N.y} ${z} {NoAI:1b,PersistenceRequired:1b,CanPickUpLoot:0b,IsImmuneToZombification:1b,equipment:{mainhand:{id:"minecraft:${hand}",count:1}}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

/** The bot on the overworld's platform, 3 south of the portal, facing it; reflexes off; the books of the Nether forgotten. */
async function toPlatform(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  await inOver(`tp {bot} ${O.x + 1} ${O.y} ${O.z + 3.5} 180 0`);
  await eventually(() => normalizeDimension(bot.game?.dimension) === "overworld" && Math.abs(bot.entity.position.z - (O.z + 3.5)) < 0.3 && bot.entity.onGround, "on the platform", 20000);
  await inNether(`kill @e[type=!minecraft:player,${N_AREA}]`);
  await inOver(`kill @e[type=!minecraft:player,${O_AREA}]`);
  forgetNetherGold(bot);
  forgetCaution(bot);
  resetWarpedForest(bot);
  forgetBastions(bot);
  await sleep(500);
}

interface Rep {
  arm: "line" | "fix";
  name: string;
  arrival: string;
  goldAt: number | null;
  goldPiece: string | null;
  blows: number;
  firstBlow: number | null;
  /** Arrows spawned within 24 of the bot (the crossbow piglin's shots). */
  arrows: number;
  /** The piglins' acts (a blow, an arrow, a reaction to a piglin or an arrow) from 3 s after the gold went on (the line: after the arrival) on. */
  lateActs: number;
  died: boolean;
  lowest: number;
  reactions: string[];
  /** 15b: when a golden helmet and golden boots were first worn (s after the arrival), what was worn at the end and its points. */
  helmetAt?: number | null;
  bootsAt?: number | null;
  endWorn?: string;
  points?: number;
}
const reps: Rep[] = [];

/** 15b: the armour points of the pieces the drills wear. */
const POINTS: Readonly<Record<string, number>> = { leather_helmet: 1, golden_helmet: 2, iron_helmet: 2, iron_chestplate: 6, golden_chestplate: 5, iron_leggings: 5, golden_leggings: 3, iron_boots: 2, golden_boots: 1, leather_boots: 1 };
const wornNow = (): string[] => [5, 6, 7, 8].map((i) => arena.bot.inventory.slots[i]?.name ?? "-");
const pointsOf = (worn: string[]): number => worn.reduce((n, w) => n + (POINTS[w] ?? 0), 0);

/**
 * One rep: the kit, the piglins (held), the reflexes on, the trip by mc.enterPortal; at the arrival the piglins let go; then
 * `ms` with no program, or `then` (the watch case's program and the break).
 */
async function once(arm: "line" | "fix", name: string, gold: Array<[string, number]>, head: string, piglins: boolean, ms: number, then?: () => Promise<void>, opts: KitOptions = {}): Promise<Rep | null> {
  const bot = arena.bot;
  // 15a's cases: line the watch off, fix on (15a's pieces); 15b's: the watch on, line 15a's pieces, fix the helmet.
  netherGoldKnobs.piece = opts.helmetArms ? "on" : arm === "line" ? "off" : "on";
  netherGoldKnobs.helmet = opts.helmetArms && arm === "fix" ? "on" : "off";
  await toPlatform();
  await kit(gold, head, opts);
  if (piglins) {
    await summon("piglin", N.x + 0.5, N.z + 9.5, "golden_spear");
    await summon("piglin", N.x + 3.5, N.z + 10.5 - 1, "crossbow");
  }
  const reactions: string[] = [];
  let arrivedAt = 0;
  /** The piglins' acts, s after the arrival. */
  const acts: number[] = [];
  const since = (): number => (arrivedAt > 0 ? (Date.now() - arrivedAt) / 1000 : 0);
  const onStart = (d: { name: string; why?: string }): void => {
    const why = String(d.why ?? "");
    reactions.push(`${since().toFixed(1)} ${d.name}: ${why.slice(0, 90)}`);
    if (arrivedAt > 0 && !/^(nether_gold|early_gear)$/.test(d.name) && /piglin|arrow/.test(why)) acts.push(since());
  };
  const ends: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${since().toFixed(1)} ${d.name} -> ${String(d.outcome ?? "").slice(0, 80)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  let arrows = 0;
  const onSpawn = (e: { name?: string; position?: { distanceTo(p: unknown): number } }): void => {
    if (arrivedAt === 0 || e.name !== "arrow" || !e.position || !bot.entity || e.position.distanceTo(bot.entity.position) > 24) return;
    arrows += 1;
    acts.push(since());
  };
  bot.on("entitySpawn", onSpawn as never);
  const golds: string[] = [];
  const onGold = (d: Record<string, unknown>): void => void golds.push(`${since().toFixed(1)} ${JSON.stringify(d).slice(0, 220)}`);
  bot.on("nether_gold" as never, onGold as never);
  let blows = 0;
  let firstBlow: number | null = null;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const cause = (data as { cause?: { name?: string } | null }).cause;
    if (cause?.name !== "piglin") return;
    blows += 1;
    if (arrivedAt > 0) acts.push(since());
    if (firstBlow === null && arrivedAt > 0) firstBlow = since();
  });
  let lowest = bot.health;
  let goldAt: number | null = null;
  let goldPiece: string | null = null;
  let helmetAt: number | null = null;
  let bootsAt: number | null = null;
  const onTick = (): void => {
    if (!bot.entity) return;
    lowest = Math.min(lowest, bot.health);
    if (arrivedAt > 0 && helmetAt === null && bot.inventory.slots[5]?.name === "golden_helmet") helmetAt = (Date.now() - arrivedAt) / 1000;
    if (arrivedAt > 0 && bootsAt === null && bot.inventory.slots[8]?.name === "golden_boots") bootsAt = (Date.now() - arrivedAt) / 1000;
    if (arrivedAt > 0 && goldAt === null && wearsGold(bot)) {
      goldAt = (Date.now() - arrivedAt) / 1000;
      goldPiece = [5, 6, 7, 8].map((i) => bot.inventory.slots[i]?.name ?? "").find((n) => n.startsWith("golden_")) ?? null;
    }
  };
  bot.on("physicsTick", onTick);
  const track: string[] = [];
  const tracker = TRACK
    ? setInterval(() => {
        const p = bot.entity?.position;
        if (p) track.push(`${since().toFixed(1)} ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)} ${bot.targetDigBlock?.name ?? "-"} ${bot.game?.dimension?.replace("minecraft:", "") ?? ""}`);
      }, 1000)
    : null;
  const deaths0 = deaths;
  let arrival = "";
  let tripFailed = false;
  try {
    arena.body.reflexes.start();
    const trip = arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 120_000 });
    const tripStart = Date.now();
    while (normalizeDimension(bot.game?.dimension) !== "the_nether" && Date.now() - tripStart < 60_000) await sleep(50);
    if (normalizeDimension(bot.game?.dimension) !== "the_nether") {
      // No trip (the walk in or the portal failed): said, and the rep not counted.
      arena.body.interrupt("15a drill: no trip");
      const out = await trip;
      console.log(`GOLD15A ${arm} ${name}: NO TRIP in 60 s: ${out.status} ${JSON.stringify(out.error ?? out.value).slice(0, 400)}`);
      tripFailed = true;
      return null;
    }
    arrivedAt = Date.now();
    if (TRACK) {
      const id = bot.registry.blocksByName.nether_gold_ore.id;
      const look = (): string => `${since().toFixed(1)} ore seen ${bot.findBlocks({ matching: id, maxDistance: 16, count: 20 }).length}, at the wall ${bot.blockAt(new Vec3(N.x + 5, N.y, N.z + 1))?.name ?? "unloaded"}`;
      track.push(look());
      setTimeout(() => track.push(look()), 700);
      setTimeout(() => track.push(look()), 2000);
    }
    if (piglins) await inNether(`execute as @e[type=minecraft:piglin,${N_AREA}] run data merge entity @s {NoAI:0b}`);
    const out = await trip;
    const value = out.value as { arrival?: string } | undefined;
    arrival = out.status === "ok" ? String(value?.arrival ?? "") : `${out.status}: ${JSON.stringify(out.error).slice(0, 200)}`;
    if (then) await then();
    else {
      const until = arrivedAt + ms;
      while (Date.now() < until && deaths === deaths0) await sleep(250);
    }
    await sleep(500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    if (tracker) clearInterval(tracker);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("entitySpawn", onSpawn as never);
    bot.removeListener("nether_gold" as never, onGold as never);
    stopHits(bot);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  if (tripFailed) return null;
  const died = deaths > deaths0;
  const g = goldAt as number | null;
  const lateFrom = Math.max(3, (g ?? 0) + 3);
  const endWorn = wornNow();
  const r: Rep = { arm, name, arrival, goldAt: g, goldPiece: goldPiece as string | null, blows, firstBlow: firstBlow as number | null, arrows, lateActs: acts.filter((t) => t >= lateFrom).length, died, lowest: died ? 0 : lowest, reactions, helmetAt: helmetAt as number | null, bootsAt: bootsAt as number | null, endWorn: endWorn.join(","), points: pointsOf(endWorn) };
  const at = (t: number | null | undefined): string => (t === null || t === undefined ? "never" : `${t.toFixed(1)} s`);
  console.log(
    `GOLD15A ${arm} ${name}: golden_helmet ${at(r.helmetAt)}, golden_boots ${at(r.bootsAt)}; worn at the end ${r.endWorn} (${r.points} points); the ore wall in a bastion's zone ${inBastionZone(bot, { x: N.x + 5, y: N.y, z: N.z + 1 }, "zone")}; gold ${r.goldAt === null ? "never" : `${r.goldPiece} at ${r.goldAt.toFixed(1)} s`}; piglin blows ${r.blows}${r.firstBlow !== null ? ` (first at ${r.firstBlow.toFixed(1)} s)` : ""}, arrows ${r.arrows}, piglin acts from ${lateFrom.toFixed(1)} s ${r.lateActs} (at ${acts.map((t) => t.toFixed(1)).join(",")}); ${died ? "DIED" : "alive"}; lowest ${r.lowest.toFixed(1)}; arrival "${arrival.slice(0, 260)}"; reactions ${reactions.length}: ${reactions.join(" | ").slice(0, 700)} || ends: ${ends.join(" | ").slice(0, 500)}${golds.length ? ` || gold: ${golds.join(" | ").slice(0, 1500)}` : ""}${track.length ? ` || track: ${track.join(" | ")}` : ""}`
  );
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  reps.push(r);
  return r;
}

/** A rep, again (up to twice more) when the trip did not happen: a rep counts only with the arrival. */
async function rep(arm: "line" | "fix", name: string, gold: Array<[string, number]>, head: string, piglins: boolean, ms: number, then?: () => Promise<void>, opts: KitOptions = {}): Promise<Rep> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await once(arm, name, gold, head, piglins, ms, then, opts);
    if (r) return r;
  }
  throw new Error(`${arm} ${name}: no trip in 3 tries`);
}

before(async () => {
  arena = await openArena("NetherGoldBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
  await buildSites();
});

after(async () => {
  netherGoldKnobs.piece = "on";
  netherGoldKnobs.helmet = "on";
  arena?.body.reflexes.stop();
  if (arena) stopHits(arena.bot);
  const rows = new Map<string, Rep[]>();
  for (const r of reps) rows.set(`${r.arm} ${r.name}`, [...(rows.get(`${r.arm} ${r.name}`) ?? []), r]);
  for (const [k, rs] of rows) {
    const gold = rs.filter((r) => r.goldAt !== null);
    const mean = (xs: number[]): string => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : "-");
    console.log(`GOLD15A SUM ${k}: ${rs.length} reps; gold worn ${gold.length} (at ${mean(gold.map((r) => r.goldAt as number))} s, ${[...new Set(gold.map((r) => r.goldPiece))].join("/")}); hit by piglins ${rs.filter((r) => r.blows > 0).length} (blows ${rs.map((r) => r.blows).join(",")}); arrows ${rs.map((r) => r.arrows).join(",")}; hostile late ${rs.filter((r) => r.lateActs > 0).length} (acts ${rs.map((r) => r.lateActs).join(",")}); dead ${rs.filter((r) => r.died).length}; lowest health ${rs.map((r) => r.lowest.toFixed(1)).join(",")} (mean ${mean(rs.map((r) => r.lowest))})`);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await inNether(`kill @e[type=!minecraft:player,${N_AREA}]`).catch(() => undefined);
  await inOver(`kill @e[type=!minecraft:player,${O_AREA}]`).catch(() => undefined);
  await inNether(`forceload remove ${NR.x0 - 1} ${NR.z0 - 1} ${NR.x1 + 1} ${NR.z1 + 1}`).catch(() => undefined);
  await inOver(`forceload remove ${O.x - 6} ${O.z - 6} ${O.x + 6} ${O.z + 6}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The pairs of a case, alternating which arm comes first. */
function order(pairs: number): Array<"line" | "fix"> {
  const out: Array<"line" | "fix"> = [];
  for (let i = 0; i < pairs; i++) out.push(...(i % 2 === 0 ? ARMS : [...ARMS].reverse()));
  return out;
}

const HEAD = (): string => worn("leather_helmet", 0.8);

test("15a none: z14i-s6's arrival (4 gold_ingot, no nugget, a leather helmet) with two piglins: the fix wears golden boots, the line none", { skip: !CASES.includes("none"), timeout: 3_600_000 }, async () => {
  const done: Rep[] = [];
  let n = 0;
  for (const arm of order(REPS)) done.push(await rep(arm, `none ${++n}`, [["gold_ingot", 4]], HEAD(), true, REP_MS));
  for (const r of done) {
    if (r.arm === "fix") {
      assert.ok(r.goldAt !== null, `${r.name}: no gold`);
      assert.equal(r.goldPiece, "golden_boots", r.name);
    } else assert.equal(r.goldAt, null, r.name);
  }
});

test("15a some: 4 gold_ingot and 14 gold_nugget with two piglins: the fix wears a golden helmet (one ingot of 9 nuggets); the line's 11s quiet moment makes it when it comes", { skip: !CASES.includes("some"), timeout: 3_600_000 }, async () => {
  const done: Rep[] = [];
  let n = 0;
  for (const arm of order(SOME_REPS)) done.push(await rep(arm, `some ${++n}`, [["gold_ingot", 4], ["gold_nugget", 14]], HEAD(), true, REP_MS));
  for (const r of done.filter((d) => d.arm === "fix")) {
    assert.ok(r.goldAt !== null, `${r.name}: no gold`);
    assert.equal(r.goldPiece, "golden_helmet", r.name);
  }
});

test("15a ore: 1 gold_ingot, nether gold ore in sight, no piglin: the fix mines it on the arrival and wears a piece, the line none", { skip: !CASES.includes("ore"), timeout: 1_200_000 }, async () => {
  await oreWall(true);
  try {
    let n = 0;
    for (const arm of order(1)) {
      n += 1;
      await oreWall(true);
      const r = await rep(arm, `ore ${n}`, [["gold_ingot", 1]], HEAD(), false, 20_000);
      if (arm === "fix") assert.ok(r.goldAt !== null, `fix: ${r.arrival}`);
      else assert.equal(r.goldAt, null);
    }
  } finally {
    await oreWall(false);
  }
});

test("15a watch: the golden helmet breaks in a program's wait with 4 gold_ingot carried: the fix's watch cuts in and wears golden boots, the line none", { skip: !CASES.includes("watch"), timeout: 1_200_000 }, async () => {
  let n = 0;
  for (const arm of order(1)) {
    n += 1;
    let after: { status: string; goldAt: number | null } = { status: "", goldAt: null };
    await rep(arm, `watch ${n}`, [["gold_ingot", 4]], worn("golden_helmet", 0.04), false, 0, async () => {
      const bot = arena.bot;
      // The helmet worn: no gold piece to make on the arrival. A program's wait, the helmet broken 3 s in.
      const wait = arena.body.runProgram("await mc.wait(25000); return 'waited';", { timeoutMs: 60_000 });
      await sleep(3000);
      await arena.cmd("item replace entity {bot} armor.head with minecraft:air");
      const broke = Date.now();
      await eventually(() => !wearsGold(bot), "the helmet off", 5000);
      let goldAt: number | null = null;
      while (Date.now() - broke < 25_000 && goldAt === null) {
        if (wearsGold(bot)) goldAt = (Date.now() - broke) / 1000;
        await sleep(100);
      }
      const out = await wait;
      after = { status: out.status, goldAt };
      console.log(`GOLD15A ${arm} watch ${n}: after the break gold ${goldAt === null ? "never" : `at ${goldAt.toFixed(1)} s`} (${[5, 6, 7, 8].map((i) => bot.inventory.slots[i]?.name ?? "-").join(",")}); the wait ${out.status}${out.error ? ` ${out.error.message.slice(0, 160)}` : ""}`);
    });
    if (arm === "fix") assert.ok(after.goldAt !== null && after.goldAt <= 15, `fix: ${JSON.stringify(after)}`);
    else assert.equal(after.goldAt, null);
  }
});

// ---- 15b: the golden helmet (the owner's word of 2026-12-01) -------------------------------------------------------------

const PAIRS15B = Math.max(1, Number(process.env.GOLD15B_PAIRS ?? 2));
const H15B: KitOptions = { helmetArms: true };
/**
 * 20d2 (docs/phases/20d2.md), GOLD20D2_ARMS (a comma list of "gfoff", "gfon", alternating by rep; empty: as before): hbroken's
 * reps with helmetAheadKnobs.goldFirst off (the line: 19g2's fetch of a table a cut left goes first) or on, each rep with the
 * Nether's portal frame laid again and a crafting table a cut left at the ore wall's first cell (where 20d's review found it
 * from the rep before: the fetch before mc.wait dug the frame's obsidian between the eyes and it for 41.7 s).
 */
const GF_ARMS = (process.env.GOLD20D2_ARMS ?? "").split(",").map((s) => s.trim()).filter((s) => s === "gfoff" || s === "gfon");
const TABLE_LEFT = { x: N.x + 5, y: N.y, z: N.z + 1 };
const IRON_HEAD = (): string => worn("iron_helmet", 0.9);
/**
 * 20d3 (docs/phases/20d3.md), GOLD20D3_ARMS (a comma list of "rdoff", "rdon", alternating by rep; empty: as before): hbroken's
 * reps with 20d2's goldFirst off in both (19g2's fetch of the table a cut left acts before mc.wait, as on 20d2's line) and
 * tableKitKnobs.round off (the line: the dig walks to reach only and digs what lies between, the frame) or on (the walk round to
 * the table in sight, on foot, nothing of obsidian broken); each rep the frame and the portal laid again and the table left at
 * TABLE_LEFT, as 20d2's. GOLD20D3_WALL=1: the table walled in with obsidian on its open faces and the ore beside it (west, north,
 * over it, south: WALL_CELLS; east the wall's netherrack), no way round to it: the fix fetches nothing and the helmet's craft
 * makes a table of the planks.
 */
const RD_ARMS = (process.env.GOLD20D3_ARMS ?? "").split(",").map((s) => s.trim()).filter((s) => s === "rdoff" || s === "rdon");
const RD_WALL = process.env.GOLD20D3_WALL === "1";
const WALL_CELLS = [
  { x: TABLE_LEFT.x - 1, y: TABLE_LEFT.y, z: TABLE_LEFT.z },
  { x: TABLE_LEFT.x, y: TABLE_LEFT.y, z: TABLE_LEFT.z - 1 },
  { x: TABLE_LEFT.x, y: TABLE_LEFT.y + 1, z: TABLE_LEFT.z },
  { x: TABLE_LEFT.x, y: TABLE_LEFT.y, z: TABLE_LEFT.z + 1 }
];
/** 20d3: the wall's obsidian still standing (4 when whole). */
const wallLeft = (): number => WALL_CELLS.filter((c) => arena.bot.blockAt(new Vec3(c.x, c.y, c.z))?.name === "obsidian").length;
/** 20d3: the crafting tables standing within 12 of the portal (the left one among them). */
function tablesStanding(): string[] {
  const id = arena.bot.registry.blocksByName.crafting_table.id;
  return arena.bot.findBlocks({ matching: id, point: new Vec3(N.x, N.y, N.z), maxDistance: 12, count: 8 }).map((p) => `${p.x},${p.y},${p.z}`);
}

/**
 * 20d4 (docs/phases/20d4.md, stationBack.ts stationBackKnobs.spare; the owner's 142): GOLD15A=hback, the take-back of a station of
 * the body's own at 20d3's place: the arrival portal's frame and portal laid again each rep, the ore wall's place all netherrack
 * (no gold wanted: a whole golden helmet worn), the station at TABLE_LEFT (the wall's first cell), beyond the frame from where the
 * bot steps out of the portal and within its reach. After the arrival the reflexes are stopped (no quiet moment's chore at the
 * same time) and the take-back is called as the body calls it, in a context of the body's: GOLD20D4_STATIONS (a comma list,
 * default "table,furnace"): "table" 9i's release of the run's kept crafting table at the program's end (crafting.ts releaseTable,
 * body.ts), "furnace" 6s's take-back of mc.smelt's own furnace (crafting.ts takeStationBack); GOLD20D4_ARMS (default
 * "sboff,sbon"): stationBackKnobs.spare off (the line: its dig takes what lies in the way, the frame's obsidian, 41.7 s with the
 * kit's iron pickaxe) or on (the fix: refused at the frame, on foot round its east end, the station dug from there); the order
 * turned each pair; GOLD20D4_REPS pairs a station (default 3). The GOLD15A hback line: the arm, the bot's place at the start,
 * the words, what was dug, the frame's obsidian, the station's fate, the walk, the time.
 */
const SB_ARMS = ((process.env.GOLD20D4_ARMS ?? "sboff,sbon").split(",").map((s) => s.trim()).filter((s) => s === "sboff" || s === "sbon") as Array<"sboff" | "sbon">);
const SB_STATIONS = (process.env.GOLD20D4_STATIONS ?? "table,furnace").split(",").map((s) => s.trim()).filter((s) => s === "table" || s === "furnace") as Array<"table" | "furnace">;
const SB_REPS = Math.max(1, Number(process.env.GOLD20D4_REPS ?? 3));

test("20d4 hback: a take-back of the body's own station beyond the arrival portal's frame: the line digs the frame, the fix walks round, the frame whole", { skip: !CASES.includes("hback"), timeout: 3_600_000 }, async () => {
  const done: Array<{ sb: string; station: string; frame0: number; frame1: number; carried: number; standing: boolean; dug: string[] }> = [];
  try {
    let n = 0;
    for (let i = 0; i < SB_REPS; i++) {
      for (const station of SB_STATIONS) {
        for (const sb of i % 2 === 0 ? SB_ARMS : [...SB_ARMS].reverse()) {
          n += 1;
          const item = station === "table" ? "crafting_table" : "furnace";
          await fillWith(inNether, N.x - 1, N.y - 1, N.z, N.x + 2, N.y + 3, N.z, "obsidian");
          await fillWith(inNether, N.x, N.y, N.z, N.x + 1, N.y + 2, N.z, "nether_portal[axis=x]");
          await inNether(`fill ${N.x - 12} ${N.y - 3} ${N.z - 12} ${N.x + 12} ${N.y + 6} ${N.z + 12} air replace minecraft:crafting_table`);
          await inNether(`fill ${N.x - 12} ${N.y - 3} ${N.z - 12} ${N.x + 12} ${N.y + 6} ${N.z + 12} air replace minecraft:furnace`);
          await fillWith(inNether, N.x + 5, N.y, N.z + 1, N.x + 7, N.y + 2, N.z + 8, "netherrack");
          await fillWith(inNether, TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z, TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z, item === "furnace" ? "furnace[facing=north]" : "crafting_table");
          await rep("fix", `hback ${n} ${station} ${sb}`, [["gold_ingot", 4]], worn("golden_helmet", 1), false, 0, async () => {
            const bot = arena.bot;
            arena.body.reflexes.stop();
            await arena.body.reflexes.settled();
            setReacting(bot, null);
            leftTablesOf(bot).length = 0;
            stationBackKnobs.spare = sb === "sbon";
            const at = new Vec3(TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z);
            await eventually(() => bot.blockAt(at)?.name === item, "the station", 5000);
            const frame0 = frameLeft();
            const had = bot.inventory.items().filter((it) => it.name === item).reduce((c, it) => c + it.count, 0);
            const start = bot.entity.position.clone();
            const dug: string[] = [];
            let walked = 0;
            const t0 = Date.now();
            let firstDig: number | null = null;
            const timer = setInterval(() => {
              const d = bot.targetDigBlock as { name: string } | null | undefined;
              if (d && firstDig === null) firstDig = (Date.now() - t0) / 1000;
              if (d && !dug.includes(d.name)) dug.push(d.name);
              if (bot.entity) walked = Math.max(walked, bot.entity.position.distanceTo(start));
            }, 100);
            const controller = new AbortController();
            const cut = setTimeout(() => controller.abort(), 150_000);
            const ctx = arena.body.context(controller.signal);
            const call = station === "table" ? releaseTable(ctx, { kept: { at, dimension: "the_nether", crafts: 1 } }, "the program's end").then((w) => w ?? "nothing kept") : takeStationBack(ctx, at, "furnace");
            const words = await call.then(
              (w) => w,
              (e: unknown) => `thrown: ${e instanceof Error ? e.message : String(e)}`
            );
            const secs = (Date.now() - t0) / 1000;
            clearTimeout(cut);
            clearInterval(timer);
            bot.stopDigging();
            await sleep(1500);
            const frame1 = frameLeft();
            const carried = bot.inventory.items().filter((it) => it.name === item).reduce((c, it) => c + it.count, 0) - had;
            const standing = bot.blockAt(at)?.name === item;
            const p = bot.entity.position;
            done.push({ sb, station, frame0, frame1, carried, standing, dug });
            console.log(`GOLD15A hback ${n} ${station} ${sb}: from ${start.x.toFixed(1)},${start.y.toFixed(1)},${start.z.toFixed(1)}; ${secs.toFixed(1)} s, first dig ${firstDig === null ? "none" : `${(firstDig as number).toFixed(1)} s`}; dug at ${dug.join(",") || "nothing"}; frame obsidian ${frame0} -> ${frame1}; the ${item} ${standing ? "standing" : "gone"}, carried ${carried >= 0 ? "+" : ""}${carried}; walked ${walked.toFixed(1)} (to ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}); "${words.slice(0, 360)}"`);
          }, { ...H15B, extra: [["iron_helmet", 1]] });
        }
      }
    }
    for (const d of done) {
      const line = JSON.stringify(d);
      if (d.sb === "sbon") {
        assert.equal(d.frame1, d.frame0, `the fix keeps the frame: ${line}`);
        assert.ok(!d.dug.includes("obsidian"), line);
        assert.equal(d.carried, 1, `the fix takes the station back round the frame: ${line}`);
      }
    }
  } finally {
    stationBackKnobs.spare = true;
    await fillWith(inNether, TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z, TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z, "air").catch(() => undefined);
    await fillWith(inNether, N.x - 1, N.y - 1, N.z, N.x + 2, N.y + 3, N.z, "obsidian").catch(() => undefined);
    await fillWith(inNether, N.x, N.y, N.z, N.x + 1, N.y + 2, N.z, "nether_portal[axis=x]").catch(() => undefined);
    await oreWall(false);
  }
});

test("15b hfull: 5 gold_ingot: a golden helmet on the arrival on both arms, no boots", { skip: !CASES.includes("hfull"), timeout: 3_600_000 }, async () => {
  const done: Rep[] = [];
  let n = 0;
  for (const arm of order(PAIRS15B)) done.push(await rep(arm, `hfull ${++n}`, [["gold_ingot", 5]], IRON_HEAD(), false, 12_000, undefined, H15B));
  for (const r of done) {
    assert.ok(r.helmetAt !== null, `${r.arm} ${r.name}: no golden helmet`);
    assert.equal(r.bootsAt, null, `${r.arm} ${r.name}: golden boots`);
  }
});

test("15b hpart: 4 gold_ingot and the ore wall: the fix mines the nuggets missing and wears the golden helmet, no boots; the line golden boots", { skip: !CASES.includes("hpart"), timeout: 3_600_000 }, async () => {
  await oreWall(true);
  try {
    const done: Rep[] = [];
    let n = 0;
    for (const arm of order(PAIRS15B)) {
      await oreWall(true);
      done.push(await rep(arm, `hpart ${++n}`, [["gold_ingot", 4]], IRON_HEAD(), false, 35_000, undefined, H15B));
    }
    for (const r of done.filter((d) => d.arm === "fix")) {
      assert.ok(r.helmetAt !== null, `${r.name}: no golden helmet`);
      assert.equal(r.bootsAt, null, `${r.name}: golden boots`);
    }
  } finally {
    await oreWall(false);
  }
});

test("15b hnone: no gold and the ore wall: the fix mines and wears the golden helmet, no boots", { skip: !CASES.includes("hnone"), timeout: 3_600_000 }, async () => {
  await oreWall(true);
  try {
    const done: Rep[] = [];
    let n = 0;
    for (const arm of order(PAIRS15B)) {
      await oreWall(true);
      done.push(await rep(arm, `hnone ${++n}`, [], IRON_HEAD(), false, 40_000, undefined, H15B));
    }
    for (const r of done.filter((d) => d.arm === "fix")) {
      assert.ok(r.helmetAt !== null, `${r.name}: no golden helmet`);
      assert.equal(r.bootsAt, null, `${r.name}: golden boots`);
    }
  } finally {
    await oreWall(false);
  }
});

test("15b hnopick: 4 gold_ingot, the pickaxe gone in the Nether: the fix's golden boots then, the helmet once a pickaxe and its worth are there, the iron boots back", { skip: !CASES.includes("hnopick"), timeout: 3_600_000 }, async () => {
  let n = 0;
  const after: Array<{ arm: string; boots: number | null; helmet: number | null; worn: string }> = [];
  for (const arm of order(PAIRS15B)) {
    n += 1;
    let seen = { boots: null as number | null, helmet: null as number | null, worn: "" };
    await rep(arm, `hnopick ${n}`, [["gold_ingot", 4]], IRON_HEAD(), false, 0, async () => {
      const bot = arena.bot;
      const wait = arena.body.runProgram("await mc.wait(40000); return 'waited';", { timeoutMs: 60_000 });
      await sleep(3000);
      await arena.cmd("clear {bot} minecraft:iron_pickaxe");
      await eventually(() => !bot.inventory.items().some((i) => i.name.endsWith("_pickaxe")), "the pickaxe gone", 5000);
      const gone = Date.now();
      let boots: number | null = null;
      while (Date.now() - gone < 15_000) {
        if (boots === null && bot.inventory.slots[8]?.name === "golden_boots") boots = (Date.now() - gone) / 1000;
        await sleep(100);
      }
      await arena.cmd("give {bot} minecraft:iron_pickaxe");
      await arena.cmd("give {bot} minecraft:gold_nugget 45");
      const given = Date.now();
      let helmet: number | null = null;
      while (Date.now() - given < 25_000) {
        if (helmet === null && bot.inventory.slots[5]?.name === "golden_helmet") helmet = (Date.now() - given) / 1000;
        if (helmet !== null && bot.inventory.slots[8]?.name !== "golden_boots" && Date.now() - given > 3000) break;
        await sleep(100);
      }
      const out = await wait;
      seen = { boots, helmet, worn: wornNow().join(",") };
      console.log(`GOLD15A ${arm} hnopick ${n}: boots ${boots === null ? "never" : `${boots.toFixed(1)} s`} after the pickaxe went; the golden helmet ${helmet === null ? "never" : `${helmet.toFixed(1)} s`} after a pickaxe and 45 nuggets came; worn ${seen.worn} (${pointsOf(wornNow())} points); the wait ${out.status}${out.error ? ` ${out.error.message.slice(0, 160)}` : ""}`);
    }, H15B);
    after.push({ arm, ...seen });
  }
  for (const a of after.filter((x) => x.arm === "fix")) {
    assert.ok(a.boots !== null, `fix: no golden boots without the pickaxe: ${JSON.stringify(a)}`);
    assert.ok(a.helmet !== null, `fix: no golden helmet once a pickaxe and the worth came: ${JSON.stringify(a)}`);
  }
});

test("15b hbroken: the golden helmet breaks in a wait with 4 gold_ingot and the ore wall: the fix mines and makes a new helmet, no boots; the line golden boots", { skip: !CASES.includes("hbroken"), timeout: 3_600_000 }, async () => {
  await oreWall(true);
  try {
    let n = 0;
    const after: Array<{ arm: string; boots: number | null; helmet: number | null }> = [];
    for (const arm of order(PAIRS15B)) {
      n += 1;
      await oreWall(true);
      // 20d2: the arm of goldFirst, the frame laid again and the table left (GOLD20D2_ARMS).
      // 20d3: the arm of round (GOLD20D3_ARMS), goldFirst off; the same frame and table, the wall with GOLD20D3_WALL.
      const rd = RD_ARMS.length > 0 ? RD_ARMS[(n - 1) % RD_ARMS.length] : null;
      const gf = rd ? "gfoff" : GF_ARMS.length > 0 ? GF_ARMS[(n - 1) % GF_ARMS.length] : null;
      if (rd) {
        tableKitKnobs.round = rd === "rdon";
        // 20d3: no table of a rep before stands near (a craft's new one is left standing for the crafts after it).
        await inNether(`fill ${N.x - 12} ${N.y - 3} ${N.z - 12} ${N.x + 12} ${N.y + 6} ${N.z + 12} air replace minecraft:crafting_table`);
      }
      if (gf) {
        helmetAheadKnobs.goldFirst = gf === "gfoff" ? "off" : "on";
        await fillWith(inNether, N.x - 1, N.y - 1, N.z, N.x + 2, N.y + 3, N.z, "obsidian");
        await fillWith(inNether, N.x, N.y, N.z, N.x + 1, N.y + 2, N.z, "nether_portal[axis=x]");
        await fillWith(inNether, TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z, TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z, "crafting_table");
        if (rd && RD_WALL) for (const c of WALL_CELLS) await fillWith(inNether, c.x, c.y, c.z, c.x, c.y, c.z, "obsidian");
      }
      let seen = { boots: null as number | null, helmet: null as number | null };
      const label = rd ? `${rd}${RD_WALL ? " wall" : ""}` : gf;
      await rep(arm, `hbroken ${n}${label ? ` ${label}` : ""}`, [["gold_ingot", 4]], worn("golden_helmet", 0.04), false, 0, async () => {
        const bot = arena.bot;
        if (gf) {
          leftTablesOf(bot).length = 0;
          noteLeftByCut(bot, TABLE_LEFT, "the_nether");
        }
        const frame0 = gf ? frameLeft() : 0;
        const wall0 = rd && RD_WALL ? wallLeft() : 0;
        const cursor = arena.body.events.cursor();
        const t0 = Date.now();
        const wait = arena.body.runProgram("await mc.wait(30000); return 'waited';", { timeoutMs: 60_000 });
        await sleep(3000);
        await arena.cmd("item replace entity {bot} armor.head with minecraft:air");
        const broke = Date.now();
        await eventually(() => bot.inventory.slots[5]?.name !== "golden_helmet", "the helmet off", 5000);
        let boots: number | null = null;
        let helmet: number | null = null;
        while (Date.now() - broke < 30_000 && helmet === null) {
          if (boots === null && bot.inventory.slots[8]?.name === "golden_boots") boots = (Date.now() - broke) / 1000;
          if (bot.inventory.slots[5]?.name === "golden_helmet") helmet = (Date.now() - broke) / 1000;
          await sleep(100);
        }
        const out = await wait;
        seen = { boots, helmet };
        // 20d2: the frame's obsidian left of its 14, the table where it was left, the reactions' table words.
        let table = gf ? `; frame obsidian ${frame0} -> ${frameLeft()}, the left table ${bot.blockAt(new Vec3(TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z))?.name ?? "unloaded"}, tables carried ${bot.inventory.items().filter((i) => i.name === "crafting_table").length}` : "";
        // 20d3: the wall, the tables standing near the portal, the station lines (the fetch's and the crafts' table words) with their time.
        if (rd) {
          const stations = arena.body.events
            .since(cursor)
            .filter((e) => e.type === "reflex" && (e as { name?: string }).name === "station")
            .map((e) => `${((e.t - t0) / 1000).toFixed(1)} ${String((e as { detail?: string }).detail ?? "").slice(0, 230)}`);
          table += `${RD_WALL ? `; wall obsidian ${wall0} -> ${wallLeft()}` : ""}; tables standing [${tablesStanding().join(" ")}]; station lines: ${stations.join(" | ") || "none"}`;
        }
        console.log(`GOLD15A ${arm} hbroken ${n}${label ? ` ${label}` : ""}: after the break golden_helmet ${helmet === null ? "never" : `${helmet.toFixed(1)} s`}, golden_boots ${boots === null ? "never" : `${boots.toFixed(1)} s`}; worn ${wornNow().join(",")} (${pointsOf(wornNow())} points); the wait ${out.status}${out.error ? ` ${out.error.message.slice(0, 160)}` : ""}${table}`);
      }, { ...H15B, extra: [["iron_helmet", 1]] });
      after.push({ arm, ...seen });
    }
    for (const [i, a] of after.entries()) {
      if (a.arm !== "fix") continue;
      // 20d3: the round arms are measured (the frame's line), not asserted here.
      if (RD_ARMS.length > 0) continue;
      // 20d2: the goldFirst line (gfoff) is measured, not asserted.
      if (GF_ARMS.length > 0 && GF_ARMS[i % GF_ARMS.length] === "gfoff") continue;
      assert.ok(a.helmet !== null, `fix: no new golden helmet: ${JSON.stringify(a)}`);
      assert.equal(a.boots, null, `fix: golden boots: ${JSON.stringify(a)}`);
    }
  } finally {
    helmetAheadKnobs.goldFirst = "on";
    tableKitKnobs.round = true;
    if (RD_WALL) for (const c of WALL_CELLS) await fillWith(inNether, c.x, c.y, c.z, c.x, c.y, c.z, "air").catch(() => undefined);
    await fillWith(inNether, TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z, TABLE_LEFT.x, TABLE_LEFT.y, TABLE_LEFT.z, "air").catch(() => undefined);
    await oreWall(false);
  }
});
