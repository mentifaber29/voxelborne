// Round 16u on the server (docs/phases/16u.md): z16b-s2's death (the line ad423e5a, server 2, 225.4 min, "slain by Zombified
// Piglin") on its own place. The full kit (a golden helmet, iron chestplate, leggings and boots, a shield, a diamond sword), 5
// pearls, health and food 20, in the warped forest at (1693, 63, -996) where mc.pearlHunt's enderman watcher had set its boat trap
// (endermen.ts setTrap) with six calm zombified piglins about. The fight over, the trap's fetch broke the boat with the sword at
// full charge on the ground (boatDrop.ts breakBoat); vanilla's sweep from that hit hurt the piglin by the boat, its kind turned on
// the bot; the group's flight (53 blocks down to a ledge over the lava sea, four of them at its heels), the walls there among them,
// dead 28 s after the break. The fix (boatSweep.ts boatSweepKnobs): a sword's hit on the boat beside a mob to spare off the ground
// (5j's strike), no sweep.
// The place: the fixture 16u-z16b-s2-forest (x 1670..1756, y 38..76, z -1014..-976), read offline (regionSite.ts) from a copy of
// the death world's region file (saved about an hour after the death) and laid by its differences (15f2's layDiff), fire as it
// was, the seven cobblestones of the bot's last walls as the air they were before them. The zombified piglins summoned with their
// golden swords where the interrupted program's observation had them (-28.17 s), adults, persistent; natural spawning off, easy
// (the death world's), vanilla perception, the End run's mode (the bow locked as in the run). The model's rhythm after the start
// (W16U_RHYTHM): "run" (the default), the run's own next program at once once the first is cut (its pearlHunt walked to the
// forest seen at (1731, 49, -980): here mc.goTo there), then 4 s of its turn and a program (mc.wait 6 s), again; "wait", 16t's
// (the waits only). The reflexes cut them as they would the model's.
// Cases (W16U_CASES, default "probe,sweep"):
//  - "probe": the sweep itself, nothing else: one zombified piglin by the boat held still (NoAI: in 1.21.11 it then takes no
//    anger at all, its goals do not run: the probe reads the hurt), the bot where the run's stood (1693.1, 63, -996), the boat
//    where the trap put it (1691.9, 63, -995.21); breakAndPickUp as the fetch calls it, no reflexes; the piglin's health after.
//  - "sweep": the run's moment of the fetch: the six calm at their places, #50509 by the boat (1692, 63, -993.6: within the
//    sweep's reach of the boat and 2.6 from the bot; 0.15 s later the run's observation had it at (1692, 63.7, -992.4), up in the
//    air), the fetch under the hunt's own stop rule (tidy.ts whileSafe with endermen.ts huntUnsafe) beside a program (pearlHunt's
//    in the run: here mc.wait), the reflexes on; then the rhythm.
// Arms (W16U_ARMS, run in turn in each rep, the order turned every other rep): "line" (boatSweepKnobs.offGround false) and "fix".
// A rep ends at a death, at W16U_MS (default 60 s), or calm (no zombified piglin angry at the server and no reaction 10 s after
// the start's act).
// One MEASURE line a rep: dead (and by what), the lowest health, the piglins angry at the server (1.21.11's anger_end_time past
// the game time) and to the body, the blows (the shield down or up), the flights (their distance, the nearest piglin at their
// start and end), the walls' lines and blocks, the bot's strikes and kills, the reactions.
// Env: W16U_CASES, W16U_ARMS (default "line,fix"), W16U_REPS (default 1), W16U_MS, W16U_RHYTHM, W16U_KEEP_WALLS (1: the run's
// last walls laid as the fixture has them), W16U_LOG (an event and tick log), W16U_STOP (a file whose presence stops before the
// next rep).
// Run (line against fix, 8 reps a case): W16U_REPS=8 W16U_CASES=sweep npx tsx tools/coordinator/lockrun.ts 2 "16u drill" --limit
// 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/boatSweep16u.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { boatCount, breakAndPickUp } from "./boatDrop";
import * as sweepModule from "./boatSweep";
import { setEndRun } from "./bowLock";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { huntUnsafe } from "./endermen";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield, sweepWouldHit } from "./shield";
import { isProvoked } from "./threats";
import { whileSafe } from "./tidy";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = "16u-z16b-s2-forest";
/** The bot at the run's observation of -28.17 s, its look there (the game's degrees: yaw 0 south; pitch down positive). */
const BOT: P = { x: 1693.1, y: 63, z: -996.0 };
const LOOK = { yaw: 21.7, pitch: 58.4 };
/** The trap's boat (boat_down at -38.82 s). */
const BOAT: P = { x: 1691.9, y: 63, z: -995.21 };
/** The six at -28.17 s (the observation's "hostile" list), by the run's entity ids. */
const PIGLINS: Array<{ id: string; p: P }> = [
  { id: "50433", p: { x: 1694.8, y: 63, z: -992.8 } },
  { id: "50509", p: { x: 1692.0, y: 63, z: -992.4 } },
  { id: "50430", p: { x: 1693.8, y: 63, z: -991.3 } },
  { id: "50812", p: { x: 1688.3, y: 63, z: -1000.5 } },
  { id: "50511", p: { x: 1683.8, y: 62, z: -1003.3 } },
  { id: "50753", p: { x: 1680.7, y: 64, z: -988.8 } }
];
/**
 * The walls' seven cobblestones of the run's last seconds (cobblestone 45 to 38: west, east and the south's base, feet and head
 * round (1743, 44, -1000)), in the fixture read an hour after: laid as the air they were before (W16U_KEEP_WALLS=1 keeps them).
 */
const RUN_WALLS = new Set(["1742,44,-1000", "1742,45,-1000", "1744,44,-1000", "1744,45,-1000", "1743,43,-999", "1743,44,-999", "1743,45,-999"]);
const KEEP_WALLS = process.env.W16U_KEEP_WALLS === "1";
/** #50509 at the break: by the boat, in the sweep's reach of it and within 3 of the bot. */
const BY_BOAT: P = { x: 1692.0, y: 63, z: -993.6 };

const ONLY = (process.env.W16U_CASES ?? "probe,sweep").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.W16U_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.W16U_REPS ?? 1));
const CASE_MS = Number(process.env.W16U_MS ?? 60_000);
const LOG = process.env.W16U_LOG ?? "";
const STOP = process.env.W16U_STOP ?? "";
const TAG = "w16u";
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
/** No piglin angry and no reaction this long after the start's act: the rep is over (calm). */
const CALM_MS = 10_000;
/** The model's programs: "run" (the run's walk to the forest first, then the waits) or "wait" (16t's: the waits only). */
const RHYTHM = process.env.W16U_RHYTHM ?? "run";
/** The forest floor the run's second pearlHunt walked to (its "to the forest seen at (1731, 49, -980)"). */
const FOREST: P = { x: 1731, y: 50, z: -980 };

const knobs = (sweepModule as unknown as { boatSweepKnobs?: { offGround: boolean } }).boatSweepKnobs ?? null;
const knobsWere = knobs ? { ...knobs } : null;

function setArm(arm: string): void {
  if (!knobs) return;
  if (arm === "line") knobs.offGround = false;
  else if (arm === "fix") knobs.offGround = true;
  else throw new Error(`no arm ${arm} (line, fix)`);
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
let laid = false;

before(async () => {
  arena = await openArena("Pig16u");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  // The run's goal named the dragon: the End run's mode (bowLock.ts: no arrow outside the End under 64; the run's "bow_locked").
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) {
    logFile = LOG;
    fs.writeFileSync(logFile, "");
  }
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (knobs && knobsWere) Object.assign(knobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  if (arena) setEndRun(arena.bot, false);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (laid) {
    await clearBox(readSite(SITE)).catch(() => undefined);
    await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it (the world's own piglins and striders too). */
async function clearBox(site: SiteFixture): Promise<void> {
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
const fireOf = (s: string): boolean => /^minecraft:(soul_)?fire/.test(s);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 15f2's layDiff; a fire is a fire whatever its age. */
async function layDiff(site: SiteFixture, seen: string[] = []): Promise<number> {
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
        const want = !KEEP_WALLS && RUN_WALLS.has(`${x},${y},${z}`) ? "minecraft:air" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want)
          ? liquidOf(want) === liquidOf(have)
          : fireOf(want)
            ? fireOf(have)
            : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (seen.length < 12) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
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

/** The place laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client). */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laid = true;
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127 && Math.abs(bot.entity.position.x - cx - 0.5) < 2, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  const t = Date.now();
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 6; pass++) {
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 50) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearBox(site);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at -28.17 s (the interrupted program's observation: the pieces' uses left; the trap's boat out), the sword in the hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 76], ["chest", "iron_chestplate", 188], ["legs", "iron_leggings", 173], ["feet", "iron_boots", 143]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 71)}`);
  // The hotbar of -27.87 s less the boat picked up in the flight: slot 3 empty.
  const hotbar: Array<[number, string, number, number?]> = [[0, "diamond_sword", 1, 1440], [1, "ender_pearl", 5], [2, "warped_nylium", 4], [4, "bow", 1, 86], [5, "cooked_mutton", 17], [6, "cobblestone", 45], [7, "iron_pickaxe", 1, 19], [8, "spruce_boat", 1]];
  for (const [slot, item, n, left] of hotbar) await arena.cmd(`item replace entity {bot} hotbar.${slot} with ${worn(item, left)} ${n}`);
  for (const [item, n, left] of [["netherrack", 96], ["arrow", 58], ["cooked_porkchop", 30], ["spruce_planks", 29], ["cooked_beef", 25], ["gravel", 16], ["iron_ingot", 10], ["spruce_log", 8], ["feather", 4], ["raw_gold", 4], ["rotten_flesh", 3], ["shield", 1], ["shield", 1], ["spruce_door", 3], ["stick", 3], ["white_wool", 2], ["bone", 1], ["chicken", 1], ["flint_and_steel", 1, 63], ["furnace", 1], ["iron_helmet", 1, 150], ["quartz", 1], ["water_bucket", 1]] as Array<[string, number, number?]>) {
    await arena.cmd(`give {bot} ${worn(item, left)} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/** A zombified piglin as the forest has them: its golden sword (5 on easy with it: 2.5 through this armour, the run's blows). */
async function summonPiglin(p: P, name: string, still = false): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:zombified_piglin ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} {PersistenceRequired:1b,${still ? "NoAI:1b," : ""}Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:golden_sword",count:1}}}`);
  assert.match(out, /Summoned/, out);
}

/** The registry's damage types in id order (12x's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const mobsOf = (name: string): Entity[] => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === name && e.position && e.isValid !== false && (e as { health?: number }).health !== 0);
const boatsAt = (): Entity[] => Object.values(arena.bot.entities).filter((e) => /_boat$/.test(e.name ?? "") && e.position);
const nearestPiglin = (): number => Math.min(Infinity, ...mobsOf("zombified_piglin").map((e) => e.position.distanceTo(arena.bot.entity.position)));

/** The server's anger of each tagged piglin: the ticks of it left (1.21.11's anger_end_time less the game time; 0 calm or gone). */
async function angerAll(): Promise<number[]> {
  const now = Number(/(\d+)/.exec(await nether("time query gametime"))?.[1] ?? 0);
  const out: number[] = [];
  for (const { id } of PIGLINS) {
    const text = await nether(`data get entity @e[tag=${TAG}${id},limit=1] anger_end_time`).catch(() => "");
    const m = /data: (-?\d+)/.exec(text);
    out.push(m ? Math.max(0, Number(m[1]) - now) : 0);
  }
  return out;
}

interface Outcome {
  case: string;
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  /** In the sweep's reach of the boat at the start's act (the hit's moment: the line hits there, the fix jumps). */
  sparedAtHit: string;
  boatBroken: boolean;
  boatsCarried: number;
  /** The piglins angry at the server 2 s and 6 s after the start's act; the most the body took for hostile. */
  angry2: number;
  angry6: number;
  provoked: number;
  probe: string;
  blows: { down: number; up: number };
  blowLines: string[];
  flights: number;
  flightLines: string[];
  walls: string[];
  blocksPlaced: number;
  strikes: number;
  boatHits: { ground: number; air: number };
  kills: number;
  reactions: string;
  ends: string[];
  where: string;
  seconds: number;
  endedBy: string;
}

async function runRep(name: string, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  const site = readSite(SITE);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await layPlace();
  await kit();
  await nether(`tp {bot} ${BOT.x.toFixed(2)} ${BOT.y.toFixed(2)} ${BOT.z.toFixed(2)} ${LOOK.yaw} ${LOOK.pitch}`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(BOT.x, BOT.y, BOT.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  // After a death by fire the client kept the burning flag (the first set's run rhythm: every later rep's fetch stopped at once,
  // tidy.ts "burning"); the bot stands in no fire here (healed, 2 s on the ground): the flag cleared for the rep.
  const flags = (bot.entity.metadata as unknown[] | undefined)?.[0];
  if (typeof flags === "number" && (flags & 0x01) !== 0) {
    (bot.entity.metadata as unknown[])[0] = flags & ~0x01;
    log("a stale burning flag cleared");
  }
  await clearBox(site);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === "zombified_piglin" || /_boat$/.test(e.name ?? ""))) delete bot.entities[e.id];
  setArm(arm);
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  const cobbleBefore = bot.inventory.items().filter((i) => i.name === "cobblestone" || i.name === "netherrack").reduce((n, i) => n + i.count, 0);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let lowest = bot.health;
  const blows = { down: 0, up: 0 };
  const blowLines: string[] = [];
  let flights = 0;
  const flightLines: string[] = [];
  const walls: string[] = [];
  let strikes = 0;
  const boatHits = { ground: 0, air: 0 };
  let by = "";
  const ends: string[] = [];
  const reactions: Record<string, number> = {};
  let flightFrom = Infinity;
  let usingSince = 0;
  const realActivate = bot.activateItem.bind(bot) as (offHand?: boolean) => void;
  const realDeactivate = bot.deactivateItem.bind(bot) as () => void;
  (bot as unknown as { activateItem: (offHand?: boolean) => void }).activateItem = (offHand?: boolean): void => {
    if (!usingSince) usingSince = Date.now();
    realActivate(offHand);
  };
  (bot as unknown as { deactivateItem: () => void }).deactivateItem = (): void => {
    usingSince = 0;
    realDeactivate();
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    if (d.name === "flee_group") {
      flights += 1;
      flightFrom = nearestPiglin();
    }
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const text = String(d.outcome ?? "");
    if (d.name === "flee_group" && flightLines.length < 6) {
      const ran = /ran (\d+) blocks in ([\d.]+) s/.exec(text);
      flightLines.push(`${sec().toFixed(1)} ${ran ? `ran ${ran[1]} in ${ran[2]} s` : text.slice(0, 60)}, nearest ${r1(flightFrom)} to ${r1(nearestPiglin())}`);
    }
    if (ends.length < 12) ends.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 200)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${text}`);
  };
  const onWalls = (text: unknown): void => {
    if (walls.length < 6) walls.push(`${sec().toFixed(1)} ${String(text).slice(0, 140)}`);
    log(`${sec().toFixed(2)} WALLS ${String(text)}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (p.entityId !== bot.entity?.id) {
      const hurt = bot.entities[p.entityId];
      if (hurt?.name === "zombified_piglin") log(`${sec().toFixed(2)} PIGLIN_HURT ${p.entityId} ${type} by ${cause === bot.entity ? "the bot" : (cause?.name ?? "-")} at ${fmt(hurt.position)} ${r1(hurt.position.distanceTo(bot.entity.position))} off`);
      return;
    }
    if (type === "mob_attack" && cause?.name === "zombified_piglin") {
      const up = usingSince > 0;
      blows[up ? "up" : "down"] += 1;
      const line = `${sec().toFixed(2)} ${up ? "up" : "down"} from ${r1(cause.position.distanceTo(bot.entity.position))} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`;
      if (blowLines.length < 12) blowLines.push(line);
      log(`BLOW ${line} at ${fmt(bot.entity.position)} from ${fmt(cause.position)}`);
    } else log(`${sec().toFixed(2)} HURT ${type} ${cause?.name ?? "-"} shield ${usingSince > 0 ? "up" : "down"} h ${r1(bot.health)} at ${fmt(bot.entity.position)}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered|fireball|flames/.test(text)) by = text;
  };
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    const target = args[0] as Entity | undefined;
    if (target?.name === "zombified_piglin") {
      strikes += 1;
      log(`${sec().toFixed(2)} STRIKE piglin shield ${usingSince > 0 ? "up" : "down"}`);
    } else if (/_boat$/.test(target?.name ?? "")) {
      boatHits[bot.entity.onGround ? "ground" : "air"] += 1;
      const spared = sweepWouldHit(bot, target!);
      log(`${sec().toFixed(2)} BOAT_HIT ${bot.entity.onGround ? "on the ground" : "off the ground"} held ${bot.heldItem?.name ?? "-"}; in the sweep's reach: ${spared ? `${spared.name} ${r1(spared.position.distanceTo(bot.entity.position))} off` : "none"}`);
    }
    return attack(...args);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  log(`==== ${name} rep ${rep} arm ${arm} knobs ${JSON.stringify(knobs)} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}`);

  // The mobs and the boat.
  const probe = name === "probe";
  if (name === "probe" || name === "sweep") {
    const out = await nether(`summon minecraft:spruce_boat ${BOAT.x.toFixed(2)} ${BOAT.y.toFixed(2)} ${BOAT.z.toFixed(2)} {Tags:["${TAG}","${TAG}boat"]}`);
    assert.match(out, /Summoned/, out);
  }
  for (const pig of probe ? PIGLINS.filter((x) => x.id === "50509") : PIGLINS) await summonPiglin(pig.id !== "50509" ? pig.p : BY_BOAT, pig.id, probe);
  await eventually(() => mobsOf("zombified_piglin").length >= (probe ? 1 : PIGLINS.length) && boatsAt().length >= 1, "the mobs at the client", 8000);
  if (rep === 1) log(`PROBE ${await arena.cmd("difficulty")} | ${await nether(`attribute @e[tag=${TAG}50509,limit=1] minecraft:attack_damage get`)}`);
  const ids = new Set(mobsOf("zombified_piglin").map((e) => e.id));
  let kills = 0;
  const onDead = (e: { id: number; position?: P }): void => {
    if (ids.has(e.id)) {
      ids.delete(e.id);
      kills += 1;
      log(`${sec().toFixed(2)} KILLED piglin ${e.id} at ${e.position ? fmt(e.position) : "?"} h ${r1(bot.health)}`);
    }
  };
  bot.on("entityDead", onDead as never);
  const boat = boatsAt()[0];
  const boatsBefore = boatCount(bot);
  let sparedAtHit = "";
  let provoked = 0;
  let angry2 = -1;
  let angry6 = -1;
  let probeText = "";
  let endedBy = "time";
  let over = false;
  let model: Promise<void> = Promise.resolve();
  const actAt = Date.now();
  const sinceAct = (): number => Date.now() - actAt;
  try {
    if (probe) {
      // One break as the fetch makes it; no reflexes; the still piglin read after.
      const spared = sweepWouldHit(bot, boat);
      sparedAtHit = spared ? `${spared.name} ${r1(spared.position.distanceTo(bot.entity.position))} off` : "none";
      const back = await breakAndPickUp(arena.body.context(new AbortController().signal), boat, boatsBefore + 1).catch((e: unknown) => `error ${String(e)}`);
      await sleep(1500);
      const health = await nether(`data get entity @e[tag=${TAG}50509,limit=1] Health`);
      const anger = await angerAll();
      probeText = `back ${String(back)}; the piglin's ${health.replace(/.*data: /, "health ")}, anger ${anger[1]}`;
      angry2 = anger.filter((a) => a > 0).length;
      endedBy = "probe";
    } else {
      arena.body.reflexes.start();
      {
        // The fetch beside a program (pearlHunt's in the run), under the hunt's own stop rule; a reaction stops it as the run's flight did.
        const program = arena.body.runProgram(`await mc.wait(30000); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
        await eventually(() => arena.body.busy, "the program under way", 5000);
        const fetch = new AbortController();
        const stopFetch = (): void => fetch.abort("a reaction");
        bot.once("reaction_start" as never, stopFetch as never);
        const spared = sweepWouldHit(bot, boat);
        sparedAtHit = spared ? `${spared.name} ${r1(spared.position.distanceTo(bot.entity.position))} off` : "none";
        const ran = await whileSafe(arena.body.context(fetch.signal), (safe) => breakAndPickUp(safe, boat, boatsBefore + 1), (b) => huntUnsafe(b, -1)).catch((e: unknown) => ({ stopped: `error ${String(e).slice(0, 80)}` }));
        bot.removeListener("reaction_start" as never, stopFetch as never);
        log(`${sec().toFixed(2)} FETCH ${JSON.stringify(ran)}`);
        model = (async (): Promise<void> => {
          await program;
          // "run": the run's next program, at once (the model's call came during the flight): its pearlHunt walked to the forest
          // seen at (1731, 49, -980), 22 off south-west of the flight's end, and was struck 0.6 s in.
          if (RHYTHM === "run" && !over && deaths === deathsBefore) await arena.body.runProgram(`await mc.goTo({ x: ${FOREST.x}, y: ${FOREST.y}, z: ${FOREST.z} }, { timeoutMs: 30000 }); return "there";`, { timeoutMs: 60000 }).catch(() => undefined);
          while (!over && deaths === deathsBefore) {
            await sleep(MODEL_TURN_MS);
            if (over || deaths !== deathsBefore) break;
            await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch(() => undefined);
          }
        })();
      }
      let tick = 0;
      let lastAngerRead = 0;
      let angryNow = -1;
      while (sec() * 1000 < CASE_MS && deaths === deathsBefore) {
        const p = bot.entity.position;
        provoked = Math.max(provoked, mobsOf("zombified_piglin").filter((e) => isProvoked(bot, e)).length);
        if (angry2 < 0 && sinceAct() >= 2000) angry2 = (await angerAll()).filter((a) => a > 0).length;
        if (angry6 < 0 && sinceAct() >= 6000) angry6 = (await angerAll()).filter((a) => a > 0).length;
        if (sinceAct() >= CALM_MS && Date.now() - lastAngerRead >= 2000) {
          lastAngerRead = Date.now();
          angryNow = (await angerAll()).filter((a) => a > 0).length;
          if (angryNow === 0 && !arena.body.reflexes.reacting) {
            endedBy = "calm";
            break;
          }
        }
        const mobs = mobsOf("zombified_piglin")
          .map((s) => `Z${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(p))}${isProvoked(bot, s) ? "!" : ""}`)
          .join(" ");
        if (tick % 2 === 0 || sec() < 6) log(`${sec().toFixed(2)} T ${fmt(p)} h${r1(bot.health)} ${bot.entity.onGround ? "G" : "A"} ${usingSince > 0 ? `USE ${Date.now() - usingSince}` : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} | ${mobs}`);
        tick++;
        await sleep(sec() < 6 ? 100 : 250);
      }
      if (deaths !== deathsBefore) endedBy = "death";
    }
  } finally {
    over = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("entityDead", onDead as never);
    (bot as unknown as { attack: unknown }).attack = attack;
    (bot as unknown as { activateItem: unknown }).activateItem = realActivate;
    (bot as unknown as { deactivateItem: unknown }).deactivateItem = realDeactivate;
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  const boatBroken = !!boat && !bot.entities[boat.id];
  const boatsCarried = died ? -1 : boatCount(bot);
  const cobbleAfter = died ? cobbleBefore : bot.inventory.items().filter((i) => i.name === "cobblestone" || i.name === "netherrack").reduce((n, i) => n + i.count, 0);
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(10000)]);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = {
    case: name,
    arm,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    sparedAtHit,
    boatBroken,
    boatsCarried,
    angry2,
    angry6,
    provoked,
    probe: probeText,
    blows,
    blowLines,
    flights,
    flightLines,
    walls,
    blocksPlaced: cobbleBefore - cobbleAfter,
    strikes,
    boatHits,
    kills,
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    ends,
    where,
    seconds: r1(seconds),
    endedBy
  };
  const line = `MEASURE rep ${rep} ${JSON.stringify(out)}`;
  console.log(line);
  log(line);
  return out;
}

test("16u: the trap's boat broken beside zombified piglins on z16b-s2's place, line against fix", { timeout: 12 * 3600_000 }, async (t) => {
  if (ARMS.some((a) => a !== "line") && !knobs) {
    t.skip("the tree has no 16u knob");
    return;
  }
  const all: Outcome[] = [];
  const cases = ["probe", "sweep"].filter((c) => ONLY.includes(c));
  let stopped = false;
  for (let rep = 1; rep <= REPS && !stopped; rep++) {
    for (const c of cases) {
      for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
        if (STOP && fs.existsSync(STOP)) {
          console.log(`STOP file ${STOP}: stopped before ${c} rep ${rep} ${arm}`);
          stopped = true;
          break;
        }
        all.push(await runRep(c, arm, rep));
      }
      if (stopped) break;
    }
  }
  for (const c of cases) {
    for (const arm of ARMS) {
      const of = all.filter((o) => o.arm === arm && o.case === c);
      if (of.length === 0) continue;
      const sum = (f: (o: Outcome) => number): number => of.reduce((n, o) => n + f(o), 0);
      const line = `SUMMARY ${c} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, angry at 2 s ${of.map((o) => o.angry2).join("/")}, provoked ${of.map((o) => o.provoked).join("/")}, blows ${of.map((o) => o.blows.down + o.blows.up).join("/")} (down ${sum((o) => o.blows.down)}, up ${sum((o) => o.blows.up)}), flights ${sum((o) => o.flights)}, boat hits ground ${sum((o) => o.boatHits.ground)} air ${sum((o) => o.boatHits.air)}, broken ${of.filter((o) => o.boatBroken).length}, kills ${sum((o) => o.kills)}, strikes ${sum((o) => o.strikes)}, ended ${of.map((o) => o.endedBy).join("/")}`;
      console.log(line);
      log(line);
      t.diagnostic(line);
    }
  }
});
