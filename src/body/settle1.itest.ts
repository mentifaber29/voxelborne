// Round settle1 on the server (docs/phases/settle1.md): cm4gc-02 (a555372c, 108.8 min, "slain by Enderman" in a warped forest of
// the Nether at (10, 70, 163), during mc.pearlHunt). Two angry endermen at the bot in a golden helmet, iron chestplate, leggings and
// boots, the shield at 0.5 in the off hand, an iron sword; health 20, food 19. The defend reflex fought the first (#19171) 11.4 s
// and struck 4 blows, none for 7 s while one of them struck the shield about once a second; at health 10 fight_close took over
// three times, each ending "it went out of reach after 1 hits" with an enderman 0.7 to 0.9 off; xh2's gate held 5 of its blows for
// the look's settling and 1 for a look into the floor. About 10 swings in 24 s, dead.
//
// The place: a floor of warped nylium over netherrack in the Nether's sky (10u's and 12l's box, moved: barrier walls and roof, the
// biome warped forest), shroomlight cells in the floor round the bot's cell (the case's (8, 69, 163) beside the bot's feet) and a
// few warped stems 3 to 5 off. The run's kit and food. Two endermen summoned still (NoAI), let go, made angry at the bot by a blow
// of 1 named the bot's (A first, B SETTLE1_B_AFTER ms later), the reflexes on at once and the model's rhythm of the run beside them
// (mc.pearlHunt; cut by a reflex, its turn of 2 s, again).
// Cases (SETTLE1_CASES, default "close"):
//  - "close": A 1.3 off in front (east, the defend's "enderman 1.3 blocks away"), B 1.6 off behind the bot's left (the run's two
//    at hand from the start: two hurts in its first 2.4 s came within 10 ticks of a blocked blow, the other's).
//  - "spread": A 1.3 off in front, B 4 off behind.
//  - "crown": as "close", on a crown of warped wart blocks 10 over the floor (buildBox's `crown`: the run's place).
//  - "apart": the mechanism of the run's 7 s with no swing. A 1.3 off in front, made angry; B still (NoAI) behind. APART_MS after
//    the first reaction began (the defend on A), A is set still on a netherrack pillar 11 east, its feet 5 up (seen, angry, out of
//    the sword's reach and beyond the 10 the defend walks to: the bot stands, as it stood in the run), and B is let go and made
//    angry at the bot. The model's program is a wait (the body busy between the reactions, no idle chore). The rep ends when B is
//    dead (A cannot be reached) or at SETTLE1_MS. (A first try, the pillar 6 east and no program, had the defend walk toward the
//    pillar and early_gear begin after B's death, and its process ran out of heap in the rep after.)
//  - "apartlow": as "apart" with the health at 10 from the start (magic damage, 12l's way): the first reaction is fight_close (the
//    run's last 12 s), not the defend.
// Arms (SETTLE1_ARMS, default "line,fix"): "line" every knob of the round off (fightLook.ts settleKnobs.strikeOnBox false: xh2's
// settling; enderAside.ts asideKnobs.on false: each fight on its one enderman; the line e60f487e); "fix" every knob on; "settle"
// only the owner's order (the settling dropped); "aside" only the enderman at hand fought while the one fought is out of reach.
// Counted a rep (one MEASURE line): died, the lowest and the last health, the bot's swings (its attack packets) by target, the blows
// that hurt an enderman (damage_event caused by the bot), the endermen killed and when, swings a second over the fight, the
// endermen's swings at hand, the blows on the bot (health drops of 1 or more; named by the server with the shield up or down), the
// blocks (the shield's sound), the gate's holds by reason (strikeLog.ts lines and fightLookReport), the longest stretch with no
// swing while an angry enderman was within 3 and what swung at the bot in it, the reactions.
// Env: SETTLE1_CASES, SETTLE1_ARMS, SETTLE1_REPS (default 6), SETTLE1_MS (a rep, default 45 s), SETTLE1_B_AFTER (ms, default 300),
// SETTLE1_PROGRAM (hunt: the model's mc.pearlHunt from the first reaction on, SETTLE1_TURN_MS after it, default 5 s; none: the
// reflexes alone), SETTLE1_APART_MS (the apart cases: A set on its pillar this long after the first reaction, default 1000),
// SETTLE1_LOG (a log: every event, a line every 2 ticks).
// Measured (docs/phases/settle1.md): close and crown 6 reps of line, settle and fix (no death in any arm); apart 6 reps of line
// and fix (the line's gap in every rep, none with the fix); apartlow 3 reps of line and fix.
// Run: SETTLE1_REPS=6 npm run test:file -- --keep src/body/settle1.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { fromPacket, sentRotation } from "./aim";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { asideKnobs } from "./enderAside";
import { resetEndermanWatch } from "./endermen";
import { fightLookReport, settleKnobs } from "./fightLook";
import { forgetSearch } from "./fortressSearch";
import { soundName } from "./hearing";
import { forgetPearlHunt } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";

const CASES = (process.env.SETTLE1_CASES ?? "close").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.SETTLE1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.SETTLE1_REPS ?? 6));
const REP_MS = Number(process.env.SETTLE1_MS ?? 45_000);
const B_AFTER = Number(process.env.SETTLE1_B_AFTER ?? 300);
const LOG = process.env.SETTLE1_LOG ?? "";
const PROGRAM = process.env.SETTLE1_PROGRAM ?? "hunt";
const MODEL_TURN_MS = Number(process.env.SETTLE1_TURN_MS ?? 5000);
const TAG = "st1";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
/** A look (mineflayer's radians) in the game's degrees: yaw, pitch down positive. */
const deg = (look: { yaw: number; pitch: number } | null): string => (look ? `${r1(((((180 - (look.yaw * 180) / Math.PI) % 360) + 540) % 360) - 180)}/${r1((-look.pitch * 180) / Math.PI)}` : "-");

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
let deaths = 0;
const settleWas = settleKnobs.strikeOnBox;
const asideWas = asideKnobs.on;

/** The arms: the round's knobs as each sets them. */
function setArm(arm: string): void {
  if (arm === "line") {
    settleKnobs.strikeOnBox = false;
    asideKnobs.on = false;
  } else if (arm === "settle") {
    settleKnobs.strikeOnBox = true;
    asideKnobs.on = false;
  } else if (arm === "aside") {
    settleKnobs.strikeOnBox = false;
    asideKnobs.on = true;
  } else if (arm === "fix") {
    settleKnobs.strikeOnBox = true;
    asideKnobs.on = true;
  } else throw new Error(`no arm ${arm} (line, settle, aside, fix)`);
}

// The box in the Nether's sky (10u's and 12l's, moved): warped nylium over netherrack, barrier round it.
const S = { x: 5600, y: 150, z: -5600 };
const BOX = { x0: S.x - 16, x1: S.x + 16, y0: S.y - 5, y1: S.y + 24, z0: S.z - 16, z1: S.z + 16 };
/** The crown case's top: the bot's feet on a fungus's crown 10 over the forest's floor. */
const CROWN_UP = 10;
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 20},dz=${BOX.z1 - BOX.z0}`;

before(async () => {
  arena = await openArena("Settle_1");
  arena.bot.setMaxListeners(60);
  useArena(arena);
  setPerception(arena.bot, VANILLA);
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
  settleKnobs.strikeOnBox = settleWas;
  asideKnobs.on = asideWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/**
 * The box: warped nylium over netherrack, barrier walls and roof, the biome warped forest; shroomlight in the floor, stems. With
 * `crown` (the run's place: the observation at the defend's start, "warped_wart_block 165 @7,69,162", the shroomlight at
 * (8, 69, 163) under the feet, netherrack at (7, 70, 160) two north at the feet's level, nylium heard ~10 below): a crown of warped
 * wart blocks 7 by 7, its top CROWN_UP over the floor, three shroomlights in it, a warped stem under it, a netherrack rise north
 * of it a block over its top; drops of CROWN_UP on its other three sides.
 */
async function buildBox(crown = false): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  const fillN = (a: P, b: P, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (let y = y0; y <= y1; y++) {
    await fillN({ x: x0, y, z: z0 }, { x: x1, y, z: z1 }, "barrier");
    if (y === y0 || y === y1) continue;
    const inner = y < S.y - 1 ? "netherrack" : y === S.y - 1 ? "warped_nylium" : "air";
    await fillN({ x: x0 + 1, y, z: z0 + 1 }, { x: x1 - 1, y, z: z1 - 1 }, inner);
  }
  // The case's shroomlight beside the bot's feet (8, 69, 163 west of it at 9.7), and a few more in the floor round it.
  for (const [dx, dz] of [[1, 0], [-1, 1], [2, -2], [-2, -1], [0, 3]]) await nether(`setblock ${S.x + dx} ${S.y - 1} ${S.z + dz} minecraft:shroomlight`);
  // Warped stems 3 to 5 off, 4 high (a forest's trunks; none in the endermen's way at the start).
  for (const [dx, dz] of [[4, 3], [-3, 4], [-4, -3], [3, -5]]) await fillN({ x: S.x + dx, y: S.y, z: S.z + dz }, { x: S.x + dx, y: S.y + 3, z: S.z + dz }, "warped_stem");
  if (crown) {
    const top = S.y + CROWN_UP - 1;
    await fillN({ x: S.x - 3, y: top, z: S.z - 3 }, { x: S.x + 3, y: top, z: S.z + 3 }, "warped_wart_block");
    for (const [dx, dz] of [[1, 0], [-1, 1], [2, -2]]) await nether(`setblock ${S.x + dx} ${top} ${S.z + dz} minecraft:shroomlight`);
    await fillN({ x: S.x, y: S.y, z: S.z }, { x: S.x, y: top - 1, z: S.z }, "warped_stem");
    await fillN({ x: S.x - 6, y: S.y, z: S.z - 8 }, { x: S.x + 6, y: top + 1, z: S.z - 4 }, "netherrack");
  }
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await nether(`fillbiome ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:warped_forest`);
}

/** An item with `left` of its durability (0 to 1). */
function worn(item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** cm4gc-02's kit at 6502.9 s (its equipment and hotbar lines): the iron sword in the hand, the shield at 0.5 in the off hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "golden_helmet", 0.7], ["chest", "iron_chestplate", 0.89], ["legs", "iron_leggings", 0.88], ["feet", "iron_boots", 0.86]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.5)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["iron_pickaxe", 1, 0.62], ["iron_sword", 1, 0.46], ["warped_nylium", 1, undefined], ["netherrack", 16, undefined], ["cobblestone", 63, undefined], ["cobblestone", 64, undefined], ["ender_pearl", 1, undefined], ["cooked_mutton", 30, undefined], ["cobblestone", 10, undefined]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await arena.cmd(`item replace entity {bot} hotbar.${i} with ${worn(item, left)} ${n}`);
  }
  for (const [item, n] of [["oak_log", 8], ["cooked_beef", 10], ["charcoal", 2], ["iron_ingot", 10], ["gravel", 7], ["coal", 3], ["arrow", 3], ["blaze_rod", 7], ["string", 1], ["feather", 5], ["cobbled_deepslate", 6], ["furnace", 1], ["flint", 4], ["crafting_table", 1], ["stick", 1], ["gold_nugget", 4], ["water_bucket", 1], ["oak_door", 3], ["cooked_porkchop", 23], ["blackstone", 3], ["netherrack", 64]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[37]?.name === "iron_sword" && bot.inventory.items().some((i) => i.name === "blackstone"), "the run's kit", 10000);
  bot.setQuickBarSlot(1);
  await readyShield(bot).catch(() => false);
}

/**
 * Health 20, food 19 and its saturation spent (the run's: food 19, a heal of 1 in 4 s): food 20 with saturation would heal the bot
 * every half second and no blow of the case would count.
 */
async function startState(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await sleep(300);
  // Hunger until the food falls to 19 (its saturation spent first), then none.
  await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
  await eventually(() => bot.food <= 19, "food 19", 25000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
}

/** An enderman summoned (tagged), waited for at the client. */
async function summonEnderman(p: P, name: string, extra = ""): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const out = await nether(`summon minecraft:enderman ${p.x.toFixed(3)} ${p.y} ${p.z.toFixed(3)} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"]${extra ? `,${extra}` : ""}}`);
  assert.match(out, /Summoned/, out);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 4)), `enderman ${name} at the client`, 10000);
  return found!;
}

function creepy(bot: Bot, e: Entity): boolean {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

/** Made angry at the bot as a blow of the bot's makes it (a damage of 1 by the bot), waited for at the client (10l's). */
async function anger(name: string, e: Entity, waitMs = 1000): Promise<boolean> {
  const bot = arena.bot;
  for (let i = 0; i < 4; i++) {
    await nether(`damage @e[type=minecraft:enderman,tag=${TAG}${name},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    try {
      await eventually(() => !!bot.entities[e.id] && creepy(bot, bot.entities[e.id]), `${name} angry at the bot`, waitMs);
      return true;
    } catch {
      // again
    }
  }
  return false;
}

interface Meeting {
  name: string;
  /** On the crown (buildBox's `crown`): the feet CROWN_UP over the floor. */
  crown?: boolean;
  /** The endermen, from the bot's cell's middle (dx, dz), in the order they are made angry (B after B_AFTER). */
  ender: Array<{ name: string; dx: number; dz: number }>;
  /** The mechanism case (see the head): A set out of reach on a pillar once the defend is on it, then B let go at hand. */
  apart?: boolean;
  /** The health at the start (default 20). */
  health?: number;
}

/** The apart case: A set on its pillar this long after the first reaction began. */
const APART_MS = Number(process.env.SETTLE1_APART_MS ?? 1000);
/** The apart case: A's pillar this far east of the bot's cell. */
const APART_EAST = 11;

const MEETINGS: Record<string, Meeting> = {
  close: { name: "close", ender: [{ name: "A", dx: 1.3, dz: 0 }, { name: "B", dx: -0.6, dz: 1.5 }] },
  spread: { name: "spread", ender: [{ name: "A", dx: 1.3, dz: 0 }, { name: "B", dx: -2.8, dz: 2.8 }] },
  crown: { name: "crown", crown: true, ender: [{ name: "A", dx: 1.3, dz: 0 }, { name: "B", dx: -0.6, dz: 1.5 }] },
  apart: { name: "apart", apart: true, ender: [{ name: "A", dx: 1.3, dz: 0 }, { name: "B", dx: -0.6, dz: 1.5 }] },
  apartlow: { name: "apartlow", apart: true, health: 10, ender: [{ name: "A", dx: 1.3, dz: 0 }, { name: "B", dx: -0.6, dz: 1.5 }] }
};

interface Outcome {
  case: string;
  arm: string;
  rep: number;
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  /** The bot's attack packets, all and by enderman name; the blows that hurt one (damage_event caused by the bot). */
  swings: number;
  swingsBy: Record<string, number>;
  landed: number;
  killed: number;
  /** When each was killed (s from the start), "-" for alive. */
  killedAt: Record<string, string>;
  /** The fight's time: to the last kill, the death or the rep's end. */
  fightSeconds: number;
  /** The endermen's swings within 5 of the bot, by name. */
  theirSwings: Record<string, number>;
  hits: number;
  namedUp: number;
  namedDown: number;
  blocked: number;
  /** The gate's holds as strikeLog.ts said them, and fightLookReport's counts. */
  heldOff: number;
  heldUnsettled: number;
  gate: { heldOff: number; heldUnsettled: number; waived: number; front: number; breaks: number };
  /** The longest stretch with no swing while an angry one was within 3 (s), and the endermen's swings in it by name. */
  gap: number;
  gapSwings: string;
  /** settle1's switches to the enderman at hand (enderAside.ts). */
  switches: number;
  reactions: string;
  ended: string[];
  seconds: number;
}

function line(o: Outcome): string {
  const by = (r: Record<string, number>): string => Object.entries(r).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
  return `MEASURE ${o.case} ${o.arm} rep ${o.rep}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}; swings ${o.swings} (${by(o.swingsBy)}), ${r2(o.swings / Math.max(0.1, o.fightSeconds))}/s over ${o.fightSeconds} s; landed ${o.landed}; killed ${o.killed} (${Object.entries(o.killedAt).map(([k, v]) => `${k} ${v}`).join(", ")}); their swings ${by(o.theirSwings)}; hits ${o.hits} (named up ${o.namedUp}, down ${o.namedDown}), blocked ${o.blocked}; gate held off ${o.heldOff}, unsettled ${o.heldUnsettled} (report off ${o.gate.heldOff}, unsettled ${o.gate.heldUnsettled}, waived ${o.gate.waived}, front ${o.gate.front}, breaks ${o.gate.breaks}); longest gap ${o.gap} s (their swings in it: ${o.gapSwings || "none"}); switches ${o.switches}; reactions ${o.reactions}`;
}

async function runRep(m: Meeting, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetPearlHunt(bot);
  forgetSearch(bot);
  resetWarpedForest(bot);
  resetEndermanWatch(bot);
  await nether(`forceload add ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`);
  await nether(`tp {bot} ${S.x + 0.5} ${S.y + 6} ${S.z + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether"), "in the Nether", 20000);
  await buildBox(m.crown === true);
  await runKit();
  const base = m.crown ? S.y + CROWN_UP : S.y;
  // The apart case's pillar: 5 high, 11 east (A's feet on it 5 up: out of the sword's reach from anywhere on the floor, and
  // beyond the defend's walk to it, endermanFight.ts APPROACH_WITHIN 10).
  if (m.apart) await fillIn("the_nether", { x: S.x + APART_EAST, y: base, z: S.z }, { x: S.x + APART_EAST, y: base + 4, z: S.z }, "minecraft:netherrack");
  // Facing A (east): the hunt's walk stopped for it 1 off.
  await nether(`tp {bot} ${S.x + 0.5} ${base} ${S.z + 0.5} -90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(S.x + 0.5, base, S.z + 0.5)) < 0.3 && bot.entity.onGround, "the bot in its place", 20000);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await startState();
  // apartlow: the health by magic (no armour), again until it lands (12l's lowStart: not always just after the instant health).
  if (m.health !== undefined && m.health < 20) {
    const want = m.health;
    let landed = false;
    for (let i = 0; i < 6 && !landed; i++) {
      await arena.cmd(`damage {bot} ${r1(bot.health - want)} minecraft:magic`);
      landed = await eventually(() => bot.health <= want + 0.5, `health ${want}`, 1200).then(() => true, () => false);
    }
    if (!landed) throw new Error(`health ${r1(bot.health)}, not ${want}: the damage did not land`);
  }
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "enderman") delete bot.entities[e.id];
  setArm(arm);
  forgetCaution(bot);
  const gate0 = { ...fightLookReport(bot) };

  const ents = new Map<string, Entity>();
  for (const e of m.ender) ents.set(e.name, await summonEnderman({ x: S.x + 0.5 + e.dx, y: base, z: S.z + 0.5 + e.dz }, e.name, "NoAI:1b"));
  const nameOfId = new Map<number, string>([...ents.entries()].map(([n, e]) => [e.id, n]));
  const nameOf = (id: number): string => nameOfId.get(id) ?? `#${id}`;
  // The apart case lets B go only once A is on its pillar.
  for (const e of m.ender) if (!m.apart || e.name === "A") await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG}${e.name},limit=1] {NoAI:0b}`);
  await sleep(500);

  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  let lowest = bot.health;
  let was = bot.health;
  let hits = 0;
  let namedUp = 0;
  let namedDown = 0;
  let blocked = 0;
  let swings = 0;
  const swingsBy: Record<string, number> = {};
  let landed = 0;
  const theirSwings: Record<string, number> = {};
  let heldOff = 0;
  let heldUnsettled = 0;
  let by = "";
  const deathsBefore = deaths;
  let over = false;
  const counts: Record<string, number> = {};
  const ended: string[] = [];
  // The gap: the last swing, the endermen's swings since, the longest stretch while one angry was within 3.
  let lastSwing = 0;
  let gapFrom = 0;
  let gap = 0;
  let gapSwings = "";
  let since: string[] = [];
  const angryNear = (): boolean => [...ents.values()].some((e) => {
    const x = bot.entities[e.id];
    return !!x?.position && x.isValid !== false && creepy(bot, x) && x.position.distanceTo(bot.entity.position) <= 3;
  });
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health <= was - 1) hits += 1;
    if (Math.abs(bot.health - was) >= 0.1) log(`${sec().toFixed(2)} HEALTH ${r1(was)} -> ${r1(bot.health)}`);
    was = bot.health;
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    const cause = (p.sourceCauseId ?? 0) - 1;
    if (p.entityId === bot.entity?.id) {
      if (bot.usingHeldItem) namedUp += 1;
      else namedDown += 1;
      log(`${sec().toFixed(2)} BLOW by ${nameOf(cause)} shield ${bot.usingHeldItem ? "up" : "down"} h ${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}`);
    } else if (cause === bot.entity?.id && nameOfId.has(p.entityId)) {
      landed += 1;
      log(`${sec().toFixed(2)} LANDED on ${nameOf(p.entityId)}`);
    }
  };
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const name = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(name) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      blocked += 1;
      log(`${sec().toFixed(2)} BLOCKED`);
    }
  };
  const onSwingArm = (e: Entity): void => {
    if (!nameOfId.has(e.id) || !e.position || !bot.entity || e.position.distanceTo(bot.entity.position) > 5) return;
    const n = nameOf(e.id);
    theirSwings[n] = (theirSwings[n] ?? 0) + 1;
    since.push(`${n}@${sec().toFixed(1)}`);
    log(`${sec().toFixed(2)} SWING ${n} ${r2(e.position.distanceTo(bot.entity.position))} off`);
  };
  const onStrike = (d: Record<string, unknown>): void => {
    const held = d.held as { off?: number; unsettled?: number } | undefined;
    if (d.what === "spell") {
      heldOff += held?.off ?? 0;
      heldUnsettled += held?.unsettled ?? 0;
    }
    log(`${sec().toFixed(2)} STRIKE ${JSON.stringify(d)}`);
  };
  const onStart = (d: { name: string; why: string }): void => {
    counts[d.name] = (counts[d.name] ?? 0) + 1;
    log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec().toFixed(1)} ${d.name}: ${String(d.outcome ?? "").slice(0, 160)}`);
    log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered/.test(text)) by = text;
  };
  const onHeld = (what: unknown): void => log(`${sec().toFixed(2)} NEUTRAL_SWING ${String(what)}`);
  let switches = 0;
  const onAside = (what: unknown): void => {
    switches += 1;
    log(`${sec().toFixed(2)} ASIDE ${String(what)}`);
  };
  // The bot's attack packets (bot.attack's use_entity, mouse 1), by target.
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const write = client.write;
  client.write = function (this: unknown, name: string, params: Record<string, unknown>): void {
    if (name === "use_entity" && params?.mouse === 1 && !over) {
      const target = Number(params.target);
      const n = nameOf(target);
      swings += 1;
      swingsBy[n] = (swingsBy[n] ?? 0) + 1;
      const now = sec();
      if (gapFrom > 0 && now - gapFrom > gap) {
        gap = r1(now - gapFrom);
        gapSwings = since.join(" ");
      }
      lastSwing = now;
      gapFrom = 0;
      since = [];
      const sent = sentRotation(bot);
      const look = sent ? fromPacket(sent) : null;
      log(`${now.toFixed(2)} ATTACK ${n} ${r2(bot.entities[target]?.position?.distanceTo(bot.entity.position) ?? -1)} off, ground ${bot.entity.onGround}, sent look ${deg(look)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
    }
    return write.call(this, name, params);
  };
  let ticks = 0;
  const onTick = (): void => {
    ticks += 1;
    // The gap's clock: from the first tick with an angry one within 3 and no swing since.
    if (angryNear()) {
      if (gapFrom === 0) gapFrom = Math.max(lastSwing, sec());
    } else if (gapFrom > 0) {
      const now = sec();
      if (now - gapFrom > gap) {
        gap = r1(now - gapFrom);
        gapSwings = since.join(" ");
      }
      gapFrom = 0;
      since = [];
    }
    if (!logFile || ticks % 2 !== 0) return;
    const e = bot.entity;
    if (!e?.position) return;
    const cs = ["forward", "back", "left", "right", "jump", "sprint", "sneak"].filter((k) => bot.getControlState(k as never)).join("+") || "-";
    const en = [...ents.entries()].map(([n, s]) => {
      const x = bot.entities[s.id];
      return x?.position ? `${n}${creepy(bot, x) ? "!" : ""}@${r2(x.position.x - S.x - 0.5)},${r2(x.position.y - base)},${r2(x.position.z - S.z - 0.5)}/${r2(x.position.distanceTo(e.position))}` : `${n} -`;
    }).join(" ");
    const sent = sentRotation(bot);
    const look = sent ? fromPacket(sent) : null;
    log(`${sec().toFixed(2)} T ${r2(e.position.x - S.x - 0.5)},${r2(e.position.y - base)},${r2(e.position.z - S.z - 0.5)} ${e.onGround ? "G" : "A"} ${cs} ${bot.usingHeldItem ? "USE" : "-"} look ${deg(look)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} h ${r1(bot.health)} | ${en}`);
  };
  bot.on("health", onHealth);
  bot.on("entitySwingArm", onSwingArm);
  bot.on("strike" as never, onStrike as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("neutral_swing" as never, onHeld as never);
  bot.on("enderman_aside" as never, onAside as never);
  bot.on("message", onChat as never);
  bot.on("physicsTick", onTick);
  bot._client.on("damage_event", onDamage);
  bot._client.on("sound_effect", onSound);
  log(`==== ${m.name} rep ${rep} arm ${arm} (strikeOnBox ${settleKnobs.strikeOnBox}, aside ${asideKnobs.on}) at ${fmt(bot.entity.position)} health ${r1(bot.health)} food ${bot.food}; ${[...ents.entries()].map(([n, e]) => `${n} #${e.id}`).join(", ")}`);
  arena.body.reflexes.start();
  const angering = (async (): Promise<void> => {
    if (m.apart) {
      const a = ents.get("A")!;
      const b = ents.get("B")!;
      log(`${sec().toFixed(2)} A angry by a blow ${await anger("A", a)} at ${fmt(bot.entities[a.id]?.position ?? a.position)}`);
      await eventually(() => Object.keys(counts).length > 0, "a reaction", 10000).catch(() => undefined);
      await sleep(APART_MS);
      await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG}A,limit=1] {NoAI:1b}`);
      await nether(`tp @e[type=minecraft:enderman,tag=${TAG}A,limit=1] ${S.x + APART_EAST + 0.5} ${base + 5} ${S.z + 0.5}`);
      log(`${sec().toFixed(2)} A set on the pillar, angry ${bot.entities[a.id] ? creepy(bot, bot.entities[a.id]) : "?"}`);
      await nether(`data merge entity @e[type=minecraft:enderman,tag=${TAG}B,limit=1] {NoAI:0b}`);
      log(`${sec().toFixed(2)} B angry by a blow ${await anger("B", b)} at ${fmt(bot.entities[b.id]?.position ?? b.position)}`);
      return;
    }
    let first = true;
    for (const e of m.ender) {
      if (!first && B_AFTER > 0) await sleep(B_AFTER);
      first = false;
      const ent = ents.get(e.name)!;
      const ok = await anger(e.name, ent);
      log(`${sec().toFixed(2)} ${e.name} angry by a blow ${ok} at ${fmt(bot.entities[ent.id]?.position ?? ent.position)}`);
    }
  })();
  // The model's rhythm of the run: the reflex's reaction first (it cut the hunt's walk 1.3 off the enderman), the model's turn
  // (MODEL_TURN_MS: the run's 5 s), mc.pearlHunt, cut by a reflex, its turn, again. SETTLE1_PROGRAM=none: no program at all.
  const model = (async (): Promise<void> => {
    if (PROGRAM === "none") return;
    while (!over && deaths === deathsBefore && Object.keys(counts).length === 0) await sleep(50);
    await sleep(MODEL_TURN_MS);
    while (!over && deaths === deathsBefore) {
      // The apart case: a program that waits (the body busy, as with the model's; no idle chore between the fights, no hunt).
      const r = await arena.body.runProgram(m.apart ? `await mc.wait(20000); return "waited";` : `return await mc.pearlHunt({ pearls: 14, minutes: 8 });`, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "error", error: { code: "x", message: String(error) } }));
      log(`${sec().toFixed(2)} PROGRAM pearlHunt: ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? "").slice(0, 200)}`);
      if (over || deaths !== deathsBefore) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  const killedAt: Record<string, string> = Object.fromEntries(m.ender.map((e) => [e.name, "-"]));
  let fightEnd = -1;
  try {
    await angering;
    while (sec() * 1000 < REP_MS && deaths === deathsBefore) {
      for (const [n, e] of ents) {
        const x = bot.entities[e.id];
        if (killedAt[n] === "-" && (!x || x.isValid === false)) {
          killedAt[n] = r1(sec()).toFixed(1);
          log(`${sec().toFixed(2)} GONE ${n}`);
        }
      }
      // The apart case: B dead is the end (A on its pillar cannot be reached).
      if (m.apart ? killedAt.B !== "-" : Object.values(killedAt).every((v) => v !== "-")) {
        fightEnd = sec();
        await sleep(2000);
        break;
      }
      await sleep(50);
    }
  } finally {
    over = true;
    client.write = write;
    bot.removeListener("health", onHealth);
    bot.removeListener("entitySwingArm", onSwingArm);
    bot.removeListener("strike" as never, onStrike as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("neutral_swing" as never, onHeld as never);
    bot.removeListener("enderman_aside" as never, onAside as never);
    bot.removeListener("message", onChat as never);
    bot.removeListener("physicsTick", onTick);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("sound_effect", onSound);
  }
  const seconds = sec();
  const died = deaths !== deathsBefore;
  if (died && fightEnd < 0) fightEnd = seconds;
  if (gapFrom > 0 && seconds - gapFrom > gap) {
    gap = r1(seconds - gapFrom);
    gapSwings = since.join(" ");
  }
  // Killed on the server's word (one out of the client's range is not dead).
  let killed = 0;
  for (const e of m.ender) {
    const there = /passed/i.test(await nether(`execute if entity @e[type=minecraft:enderman,tag=${TAG}${e.name}]`).catch(() => "Test passed"));
    if (!there) killed += 1;
    else killedAt[e.name] = "-";
  }
  const gate1 = fightLookReport(bot);
  let modelDone = false;
  void model.finally(() => {
    modelDone = true;
  });
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  for (let i = 0; i < 40 && !modelDone; i++) {
    arena.body.interrupt("the test's watch is over");
    await sleep(250);
  }
  if (!modelDone) log("the model's program did not end");
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const out: Outcome = {
    case: m.name,
    arm,
    rep,
    died,
    by,
    lowest: died ? 0 : r1(lowest),
    end: died ? 0 : r1(bot.health),
    swings,
    swingsBy,
    landed,
    killed,
    killedAt,
    fightSeconds: r1(fightEnd >= 0 ? fightEnd : seconds),
    theirSwings,
    hits,
    namedUp,
    namedDown,
    blocked,
    heldOff,
    heldUnsettled,
    gate: { heldOff: gate1.heldOff - gate0.heldOff, heldUnsettled: gate1.heldUnsettled - gate0.heldUnsettled, waived: gate1.waived - gate0.waived, front: gate1.front - gate0.front, breaks: gate1.breaks - gate0.breaks },
    gap,
    gapSwings,
    switches,
    reactions: Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ") || "none",
    ended,
    seconds: r1(seconds)
  };
  log(line(out));
  log(`  ended: ${ended.join(" | ")}`);
  return out;
}

for (const name of CASES) {
  const m = MEETINGS[name];
  if (!m) throw new Error(`no case ${name} (${Object.keys(MEETINGS).join(", ")})`);
  test(`settle1 ${name}: two angry endermen at the bot, line against fix, ${REPS} reps an arm`, { timeout: REPS * ARMS.length * (REP_MS + 120_000) }, async (t) => {
    const outs: Outcome[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      // The arms' order turned every other rep.
      const arms = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
      for (const arm of arms) {
        const o = await runRep(m, arm, rep);
        outs.push(o);
        console.log(line(o));
        t.diagnostic(line(o));
        t.diagnostic(`  ended: ${o.ended.join(" | ").slice(0, 600)}`);
      }
    }
    for (const arm of ARMS) {
      const mine = outs.filter((o) => o.arm === arm);
      const sum = (f: (o: Outcome) => number): number => mine.reduce((n, o) => n + f(o), 0);
      const fight = sum((o) => o.fightSeconds);
      const killTimes = mine.flatMap((o) => Object.values(o.killedAt).filter((v) => v !== "-").map(Number));
      const text = `SUMMARY ${name} ${arm}: ${mine.length} reps; died ${mine.filter((o) => o.died).length}; health left ${mine.map((o) => o.end).join("/")} (lowest ${mine.map((o) => o.lowest).join("/")}); swings ${sum((o) => o.swings)}, ${r2(sum((o) => o.swings) / Math.max(0.1, fight))}/s over ${r1(fight)} s; landed ${sum((o) => o.landed)}; killed ${sum((o) => o.killed)} of ${mine.length * m.ender.length} (kills at ${killTimes.join("/") || "none"} s); hits ${sum((o) => o.hits)}, blocked ${sum((o) => o.blocked)}; gate held off ${sum((o) => o.heldOff)}, unsettled ${sum((o) => o.heldUnsettled)}, waived ${sum((o) => o.gate.waived)}; longest gaps ${mine.map((o) => o.gap).join("/")} s; switches ${sum((o) => o.switches)}`;
      console.log(text);
      t.diagnostic(text);
      log(text);
    }
    assert.ok(outs.length > 0);
  });
}
