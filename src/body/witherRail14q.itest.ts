// Round 14q on the server (docs/phases/14q.md): z14g-s1's death (the line d64ef2a1, server 1, 150.0 min, "slain by Magma Cube" at
// (1458, 59, 1363) in the Nether). In the run: a golden helmet (73 of 77), an iron chestplate (209 of 240), leggings (194 of 225)
// and boots (164 of 195), the shield in the off hand at 305 of 336 (two more carried), an iron sword (144 of 250), 55 cobblestone,
// no rods yet. The group's flight from two wither skeletons had run it 20 blocks west along the top of a fortress bridge's north
// rail (the bridge's deck at y 70, its rails one high at y 71, the bot's feet at 72 on the rail's top, one block wide; north of it
// a drop of 8 onto a ledge one wide at 63, and beside that ledge an open column down to a lava pool at 57). At -6.8 s the defend
// reflex began on the rail's top at (1462.7, 72, 1366.5) against #29006 on the deck at (1464.9, 71, 1367.5), 2.6 off: 10z's step
// out of the push read no deadly edge there (the drops along its push 8 and 11, under 7b's 16 at health 18.8). Its first blow
// (the shield raised 0.2 s before, not yet up) pushed the bot to the rail's outer edge (1462.1, 72, 1365.9), where the same
// reading is a deadly edge (the column to the lava 1.5 along the push). One blow on the shield; then, 1.5 s with no swing, the
// shield fight's quiet rule lowered the shield for the sword as the skeleton came back in, and its blow with the shield down at
// -4.0 s put the bot off the rail: 8.6 down (13.8 to 8.8) onto the ledge; climb_away there, a blow from the skeleton come down
// beside it 2 up its pillar, 7.3 down onto the lava pool's rim (5.3 to 1.3), the magma cube's blow.
//
// The place is the fixture 14q-z14g-s1-rail (server 1's world copy at the death, x 1448..1492, y 54..80, z 1352..1384, read
// offline with regionSite.ts; the run's last pillar at (1461, 64..65, 1365) set back to air), laid in place before each rep by its
// differences (14o's layDiff); natural spawning off, easy, vanilla perception, the run's kit at -6.8 s, health and food full, no
// program: the reflexes alone.
// Cases (WITHER14Q_CASE), the magma cube below where it sat in each ((1456.1, 61, 1362.4), medium):
//   "walk" (default) the run's last turn before the blows: the bot on the rail's top where the flight left it ((1461.6, 72,
//          1366.5), -7.4 s), the model's call of turn 192 (mc.goTo to its portal approach, east along the rail), the skeleton on
//          the deck 5.6 east ((1467, 71, 1367.5): the flight's "nearest 5.8"), coming; the defend cuts the walk as in the run.
//   "run"  the bot standing on the rail's top where the defend began, facing the skeleton, the skeleton on the deck where the
//          model's look saw it (-6.8 s), no program.
//   "edge" the bot standing on the rail's outer edge where the first blow left it ((1462.1, 72, 1365.9)), the skeleton on the deck
//          at (1464.3, 71, 1367.9), no program.
// WITHER14Q_CUBE "medium" (default), "small", "big" or "none"; WITHER14Q_SECOND "east": a second wither skeleton on the deck 12 east;
// WITHER14Q_HEALTH the skeleton's health (default 20, vanilla's): more makes the fight at the rim last, a magnifier of how often
// the quiet rule's swing meets its blow (the run's fight lasted 4 s, a fresh one in the drill dies to 4 or 5 hits in 3 to 5 s).
// Arms (WITHER14Q_ARMS, default "line,fix", taken in turn, the first one alternating): "line" this round's knob off (rimFence.ts
// witherRimKnobs.hold false), "fix" on. The file runs on a tree without the knob too (both arms the line there).
// Measured per rep (one MEASURE line): died and by what, the lowest health, the falls of 3 or more (from, to), whether the bot
// left the rail over its north side while the skeleton lived (`offRail`: the feet under 71.5 north of the rail's box, z under
// 1365.7; after the kill a walk to its bones goes down there too), the wither skeleton's blows (the shield up or down as each
// landed), the blows blocked (the shield's sound), the wither's hurts, the bot's strikes, the skeleton killed, the reactions;
// and at a deadly rim by 10z's reading (fightEdge.ts blowsCarryOver: the skeleton's open blow from where it is carries the bot
// over a deadly edge, read here whatever the knob): the time the bot stood there on the ground with the skeleton within 4.5
// (`rimSeconds`), its strikes there (`rimStrikes`; `rimQuietStrikes` those with no wither skeleton's swing within 0.7 s before:
// the quiet rule's, shield.ts QUIET_SWING_MS), the skeleton's blows there with the shield down (`rimBlowsDown`).
// Env: WITHER14Q_REPS (rounds of the arms, default 6), WITHER14Q_MS (a rep's length, default 40 s; it ends 4 s after the kill),
// WITHER14Q_LOG (an event and tick log), WITHER14Q_STOP (a file whose presence stops before the next rep).
// Run: npx tsx tools/coordinator/lockrun.ts 7 "14q drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherRail14q.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { recordFalls, type FallRecord } from "./fallLog";
import { blowsCarryOver } from "./fightEdge";
import { soundName } from "./hearing";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import * as rimFenceModule from "./rimFence";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const ARMS = (process.env.WITHER14Q_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.WITHER14Q_REPS ?? 6));
const CASE_MS = Number(process.env.WITHER14Q_MS ?? 40_000);
const CASE = (process.env.WITHER14Q_CASE ?? "walk").trim();
const CUBE = (process.env.WITHER14Q_CUBE ?? "medium").trim();
const SECOND = (process.env.WITHER14Q_SECOND ?? "").trim();
const SKELETON_HEALTH = Number(process.env.WITHER14Q_HEALTH ?? 20);
const LOG = process.env.WITHER14Q_LOG ?? "";
const STOP = process.env.WITHER14Q_STOP ?? "";
const SITE = "14q-z14g-s1-rail";
const TAG = "w14q";
/** The rep ends this long after the skeleton's death (the bot's aftermath: a reaction's end, a step). */
const AFTER_KILL_MS = 4000;
/** The bot where the flight left it (-7.4 s), where the defend began (-6.8 s, the model's look, facing south-east), or where its first blow left it. */
const BOT: P = CASE === "edge" ? { x: 1462.1, y: 72, z: 1365.9 } : CASE === "run" ? { x: 1462.7, y: 72, z: 1366.5 } : { x: 1461.6, y: 72, z: 1366.5 };
const BOT_YAW = CASE === "walk" ? -90 : -65;
/** #29006 on the deck 5.6 east (the flight's end), where the model's look saw it (-6.8 s), or where its blow at -6.6 s came from. */
const SKELETON: P = CASE === "edge" ? { x: 1464.3, y: 71, z: 1367.9 } : CASE === "run" ? { x: 1464.9, y: 71, z: 1367.5 } : { x: 1467.0, y: 71, z: 1367.5 };
/** The model's call of turn 192 (-7.4 s), case "walk". */
const GO = "const r = await mc.goTo({ x: 1485, y: 44, z: 1379 }, { range: 3, timeoutMs: 90000 });\nlog(r);\nreturn mc.observe();";
const SECOND_AT: P = { x: 1474.5, y: 71, z: 1368.5 };
/** #29247 where it sat from -6.8 s to the end (1456.1, 61, 1362.4). */
const CUBE_AT: P = { x: 1456.1, y: 61, z: 1362.4 };
/** The rail's top: the bot's feet at 72 there. */
const RAIL_FEET = 72;
/** North of this the bot's box is off the north rail (its cells at z 1366, the box 0.3 a side). */
const RAIL_NORTH_OFF = 1365.7;

// The round's knob (rimFence.ts witherRimKnobs, 14q): absent on the line's tree.
const roundKnobs = (rimFenceModule as unknown as { witherRimKnobs?: { hold: boolean } }).witherRimKnobs ?? null;
const roundWere = roundKnobs ? { ...roundKnobs } : null;

function setArm(arm: string): void {
  if (roundKnobs) roundKnobs.hold = arm === "fix";
}

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const falls: FallRecord[] = [];

before(async () => {
  arena = await openArena("Rail14q");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  recordFalls(arena.bot, (fall) => falls.push(fall));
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
  if (roundKnobs && roundWere) Object.assign(roundKnobs, roundWere);
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await clearSite(readSite(SITE)).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it. */
async function clearSite(site: SiteFixture): Promise<void> {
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

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14o's layDiff. */
async function layDiff(site: SiteFixture): Promise<number> {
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
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
        if (same) {
          flush();
          continue;
        }
        cells++;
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

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client): 14o's. */
async function laySite(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  const t = Date.now();
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})`);
  if (passes[passes.length - 1] > 400) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite(site);
}

function worn(item: string, usesLeft?: number): string {
  if (usesLeft === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z14g-s1's kit at -6.8 s (the observation of turn 192 and the hotbar record at -6.7 s), the iron sword in slot 8. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 73], ["chest", "iron_chestplate", 209], ["legs", "iron_leggings", 194], ["feet", "iron_boots", 164]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 305)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["cobblestone", 55, undefined], ["stone_pickaxe", 1, 95], ["cooked_mutton", 43, undefined], ["cooked_chicken", 9, undefined], ["water_bucket", 1, undefined], ["lapis_lazuli", 7, undefined], ["crafting_table", 2, undefined], ["stone_pickaxe", 1, 130], ["iron_sword", 1, 144]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  for (const [item, n] of [["cobbled_deepslate", 47], ["basalt", 15], ["dark_oak_log", 13], ["cooked_porkchop", 6], ["blackstone", 5], ["netherrack", 5], ["shield", 1], ["shield", 1], ["iron_helmet", 1], ["oak_boat", 2], ["dark_oak_door", 3], ["flint", 4], ["gravel", 3]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.items().some((i) => i.name === "iron_sword"), "the run's kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

async function summonSkeleton(p: P, name: string): Promise<void> {
  const health = SKELETON_HEALTH !== 20 ? `,Health:${SKELETON_HEALTH}f,attributes:[{id:"minecraft:max_health",base:${SKELETON_HEALTH}d}]` : "";
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}},Rotation:[90f,0f]${health}}`);
  assert.match(out, /Summoned/, out);
}

/** The registry's damage types in id order (12x's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

const skeletons = (): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "wither_skeleton" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0) as Array<{ id: number; position: Vec3 }>;

interface Outcome {
  arm: string;
  died: boolean;
  by: string;
  lowest: number;
  falls: string[];
  offRail: boolean;
  blowsUp: number;
  blowsDown: number;
  blocked: number;
  witherHurts: number;
  strikes: number;
  killed: number;
  reactions: string;
  where: string;
  seconds: number;
  rimSeconds: number;
  rimStrikes: number;
  rimQuietStrikes: number;
  rimBlowsDown: number;
}

async function runRep(arm: string, rep: number): Promise<Outcome> {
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
  await laySite(site);
  await runKit();
  await nether(`tp {bot} ${BOT.x} ${BOT.y} ${BOT.z} ${BOT_YAW} 10`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(BOT.x, BOT.y, BOT.z)) < 0.3 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await clearSite(site);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && (e.name === "wither_skeleton" || e.name === "magma_cube")) delete bot.entities[e.id];
  setArm(arm);
  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  const falls0 = falls.length;
  let lowest = bot.health;
  let blowsUp = 0;
  let blowsDown = 0;
  let blocked = 0;
  let witherHurts = 0;
  let strikes = 0;
  let by = "";
  let rimTicks = 0;
  let rimStrikes = 0;
  let rimQuietStrikes = 0;
  let rimBlowsDown = 0;
  let lastSwing = 0;
  let offRail = false;
  /** 10z's reading at the feet now against the nearest wither skeleton within 4.5 (none: false). */
  const atRim = (): boolean => {
    const me = bot.entity?.position;
    if (!me) return false;
    const sk = skeletons().filter((s) => s.position.distanceTo(me) <= 4.5).sort((a, b) => a.position.distanceTo(me) - b.position.distanceTo(me))[0];
    return !!sk && blowsCarryOver((q) => bot.blockAt(q), me, [{ x: sk.position.x, y: sk.position.y, z: sk.position.z, name: "wither_skeleton" }], bot.health).length > 0;
  };
  const reactions: Record<string, number> = {};
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    log(`${sec().toFixed(2)} START ${d.name} at ${fmt(bot.entity.position)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name} at ${fmt(bot.entity.position)}: ${String(d.outcome ?? "")}`);
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "wither_skeleton") {
      const rim = atRim();
      if (bot.usingHeldItem) blowsUp += 1;
      else {
        blowsDown += 1;
        if (rim) rimBlowsDown += 1;
      }
      log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${fmt(bot.entity.position)}${rim ? " AT THE RIM" : ""} from ${cause.id} ${fmt(cause.position)} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (DAMAGE_TYPES[p.sourceTypeId] === "wither") witherHurts += 1;
    else log(`${sec().toFixed(2)} HURT ${cause?.name ?? "-"} ${DAMAGE_TYPES[p.sourceTypeId] ?? p.sourceTypeId} at ${fmt(bot.entity.position)} h ${r1(bot.health)}`);
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const name = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(name) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      blocked += 1;
      log(`${sec().toFixed(2)} BLOCKED at ${fmt(bot.entity.position)}`);
    }
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered/.test(text)) by = text;
  };
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === "wither_skeleton") {
      strikes += 1;
      const rim = atRim();
      const quiet = Date.now() - lastSwing > 700;
      if (rim) rimStrikes += 1;
      if (rim && quiet) rimQuietStrikes += 1;
      log(`${sec().toFixed(2)} STRIKE at ${fmt(bot.entity.position)}${rim ? " AT THE RIM" : ""}${quiet ? " quiet" : " in the window"}`);
    }
    return attack(...args);
  };
  const onSwing = (e: { name?: string; id: number; position?: Vec3 }): void => {
    if (e.name !== "wither_skeleton" || !e.position || !bot.entity || e.position.distanceTo(bot.entity.position) > 5) return;
    lastSwing = Date.now();
    log(`${sec().toFixed(2)} SWING ${e.id} from ${r1(e.position.distanceTo(bot.entity.position))} shield ${bot.usingHeldItem ? "up" : "down"}${atRim() ? " AT THE RIM" : ""}`);
  };
  bot.on("entitySwingArm", onSwing as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  bot.on("message", onChat as never);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== rep ${rep} arm ${arm} case ${CASE} cube ${CUBE} second ${SECOND || "none"} skeleton health ${SKELETON_HEALTH} knobs ${JSON.stringify(roundKnobs)} at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}`);
  await summonSkeleton(SKELETON, "a");
  if (SECOND === "east") await summonSkeleton(SECOND_AT, "b");
  if (CUBE !== "none") {
    const out = await nether(`summon minecraft:magma_cube ${CUBE_AT.x} ${CUBE_AT.y} ${CUBE_AT.z} {PersistenceRequired:1b,Size:${CUBE === "big" ? 3 : CUBE === "small" ? 0 : 1},Tags:["${TAG}","${TAG}c"]}`);
    assert.match(out, /Summoned/, out);
  }
  const want = SECOND === "east" ? 2 : 1;
  await eventually(() => skeletons().length >= want, "the skeletons at the client", 5000).catch(() => undefined);
  const ids = new Set(skeletons().map((s) => s.id));
  let killed = 0;
  let killedAt = 0;
  const onDead = (e: { id: number }): void => {
    if (ids.has(e.id)) {
      ids.delete(e.id);
      killed += 1;
      if (ids.size === 0) killedAt = Date.now();
      log(`${sec().toFixed(2)} KILLED ${e.id}`);
    }
  };
  bot.on("entityDead", onDead as never);
  arena.body.reflexes.start();
  // "walk": the model's call, once (the run's next turn came after the falls); cut by a reflex, the reflexes alone after.
  const model = CASE === "walk" ? arena.body.runProgram(GO, { timeoutMs: 120_000 }).then((r) => log(`${sec().toFixed(2)} PROGRAM ${r.status} ${JSON.stringify((r as { error?: unknown }).error ?? "").slice(0, 300)}`), (error: unknown) => log(`${sec().toFixed(2)} PROGRAM threw ${String(error).slice(0, 200)}`)) : Promise.resolve();
  let tick = 0;
  try {
    while (sec() * 1000 < CASE_MS && deaths === deathsBefore && !(killedAt > 0 && Date.now() - killedAt > AFTER_KILL_MS)) {
      const p = bot.entity.position;
      if (bot.entity.onGround && atRim()) rimTicks += 1;
      if (!offRail && killedAt === 0 && p.y < RAIL_FEET - 0.5 && p.z < RAIL_NORTH_OFF) {
        offRail = true;
        log(`${sec().toFixed(2)} OFF THE RAIL at ${fmt(p)}`);
      }
      if (tick % 2 === 0) {
        const sk = skeletons().map((s) => `${s.id}@${fmt(s.position)}/${r1(s.position.distanceTo(p))}`).join(" ");
        log(`${sec().toFixed(2)} T ${fmt(p)} h${r1(bot.health)} ${bot.entity.onGround ? "G" : "A"} ${bot.usingHeldItem ? "USE" : ""} hand ${bot.heldItem?.name ?? "-"} ${arena.body.reflexes.reacting ?? "-"} | ${sk}`);
      }
      tick++;
      await sleep(125);
    }
  } finally {
    bot.removeListener("entitySwingArm", onSwing as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("message", onChat as never);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
    bot.removeListener("entityDead", onDead as never);
    (bot as unknown as { attack: unknown }).attack = attack;
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  const where = fmt(bot.entity.position);
  arena.body.interrupt("the rep's end");
  await Promise.race([model, sleep(10000)]);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const repFalls = falls.slice(falls0).filter((f) => f.blocks >= 3);
  for (const f of repFalls) log(`FALL ${f.blocks} ${fmt(f.from)} -> ${fmt(f.to)} into ${f.landedIn}`);
  const out: Outcome = {
    arm,
    died,
    by,
    lowest: r1(lowest),
    falls: repFalls.map((f) => `${f.blocks} ${fmt(f.from)}->${fmt(f.to)}`),
    offRail,
    blowsUp,
    blowsDown,
    blocked,
    witherHurts,
    strikes,
    killed,
    reactions: Object.entries(reactions).map(([k, v]) => `${k} ${v}`).join(", "),
    where,
    seconds: r1(seconds),
    rimSeconds: r1(rimTicks * 0.125),
    rimStrikes,
    rimQuietStrikes,
    rimBlowsDown
  };
  console.log(`MEASURE ${TAG} ${CASE} rep ${rep} ${JSON.stringify(out)}`);
  log(`MEASURE ${JSON.stringify(out)}`);
  return out;
}

const outcomes: Outcome[] = [];

test(`14q: z14g-s1's rail, the wither skeleton's blow at its rim (case ${CASE}, arms ${ARMS.join("/")}, ${REPS} rounds)`, { timeout: 6 * 3600_000 }, async () => {
  for (let rep = 1; rep <= REPS; rep++) {
    // Alternate which arm comes first, so neither always meets a fresh lay.
    const order = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
    for (const arm of order) {
      if (STOP && fs.existsSync(STOP)) break;
      outcomes.push(await runRep(arm, rep));
    }
  }
  for (const arm of ARMS) {
    const of = outcomes.filter((o) => o.arm === arm);
    const line = `SUMMARY ${CASE} ${arm}${roundKnobs ? "" : " (no knob on this tree)"}: ${of.length} reps, ${of.filter((o) => o.died).length} died, off the rail ${of.filter((o) => o.offRail).length}, lowest ${of.map((o) => o.lowest).join("/")}, blows ${of.map((o) => `${o.blowsUp + o.blowsDown}(${o.blowsDown}d)`).join("/")}, blocked ${of.map((o) => o.blocked).join("/")}, strikes ${of.map((o) => o.strikes).join("/")}, killed ${of.map((o) => o.killed).join("/")}; at the rim: seconds ${of.map((o) => o.rimSeconds).join("/")}, strikes ${of.map((o) => o.rimStrikes).join("/")} (quiet ${of.map((o) => o.rimQuietStrikes).join("/")}), open blows ${of.map((o) => o.rimBlowsDown).join("/")}`;
    console.log(line);
    log(line);
  }
});
