// Round wither1 (docs/phases/wither1.md): mc.fightWither, the skill of the task mode `wither` (src/core/taskModes.ts; its line is
// in MODE_SKILLS and the mode's pack tells the model of it). The owner, 2026-12-28: the bot summons the wither itself, builds an
// iron golem right beside it and lets the golem fight, while it stands behind the golem and mends it with iron ingots until the
// wither is dead; deep below ground, so that the wither does not get away. In one call, because a golem that is hit by three
// heads is dead within seconds and no model answers inside them:
//  1. Not above y 0: refused in words. It looks for solid rock near (witherPlan.ts, the pure half, has the room and what the game
//     does), digs its way to the stand and the room out of the rock.
//  2. The wither's T of soul sand on the far wall with two of its skulls, then the golem (golemBuild.ts; one
//     since wither1b, mended with ingots, two with { golems: 2 }: one alone can stand in the hole of the birth blast and reach the wither no more), then the last skull:
//     220 ticks in which the wither is out and does nothing. The bot goes back to the doorway and round the corner: the birth
//     blast finds it behind rock.
//  3. It mends a golem with one ingot whenever that shows its first cracks (under 75 of its 100 health), so none is wasted.
//  4. The wither dead: into the room for the nether star.
//  Every golem dead: another is built when its parts are carried. None left, or the bot's own health low: it digs itself away
//  through the rock, the tunnel shut behind it, and says what is left.
// golemBuild.ts builds and mends; witherPhase.ts holds the reflexes back while a wither is out.
// Errors, by code: missing_item (data.missing), cannot_place (too high up, no solid rock near), failed (data.why: "no_wither",
// "golem_dead", "health", "time", "wither_gone"; data.wither: its health and place), and those of the digs and the walks.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory, type Vec3Like } from "../core/worldState";
import { mine, place } from "./blocks";
import { stepDoing } from "./bodyNow";
import { guarded, sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { craft } from "./crafting";
import { difficultyOf } from "./difficulty";
import { ActionError } from "./errors";
import { walkToCell } from "./fireWayOut";
import { buildGolem, golemHealth, golemKindOf, golemsNear, healGolem } from "./golemBuild";
import { golemNeeds, planAt } from "./golemPlan";
import { equipUnlocked, inventoryCount } from "./items";
import { freeSlots, throwOutJunk } from "./junk";
import { runGoal, stopNavigation } from "./nav";
import { reactingOf } from "./reacting";
import { readyShield, shieldInOffHand } from "./shield";
import { beginWait } from "./standstill";
import { blockSight, boxInLine, entityInReach, eyesOf } from "./vanilla";
import { setWitherPhase } from "./witherPhase";
import { cellAt, DEEP_BELOW, wayCells, LOWEST, planRoom, ROOM, ROOM_FOR_TWO, SKULL, SKULLS_NEEDED, SOUL_NEEDED, soulOf, type Cell, type RockKind, type RoomSize, type WitherRoom } from "./witherPlan";

export interface FightWitherOptions {
  /** How many iron golems are built before the wither is summoned, 1 or 2. Default: 1 (the owner, 2026-12-29: one, mended with ingots). */
  golems?: number;
}

export interface FightWitherResult {
  killed: boolean;
  /** Nether stars picked up. */
  star: number;
  golems: { built: number; left: number };
  /** Iron ingots given to the golems. */
  ingots: number;
  /** The bot's own health lost from the last skull to the end, and the lowest it was. */
  healthLost: number;
  lowest: number;
  /** From the end of the wither's birth to its death. */
  fightSeconds: number;
  seconds: number;
  said: string;
}

export const witherFightKnobs: { room: RoomSize; roomForTwo: RoomSize; stance: "window" | "behind"; shutWhole: boolean; follow: boolean; rebuild: boolean; milk: boolean; openWay: boolean; golemAfter: number; healUnder: number; ingotsAsked: number; golems: number; roomForStar: boolean; starTries: number } = {
  room: { ...ROOM },
  roomForTwo: { ...ROOM_FOR_TWO },
  /** Where the bot stands: in the doorway's window, or in the room behind the golem with the shield up. */
  stance: "behind",
  /** The doorway shut whole while the wither is born, not its lower half alone: the blast took the same 4 of the bot, and going in a second longer. */
  shutWhole: false,
  /** From the window into the room behind the golem when that is out of reach and needs an ingot. */
  follow: true,
  /** Every golem dead and the parts of one more carried: another is built beside the wither. */
  rebuild: true,
  /** The withering drunk away with milk. On hard one skull that got through withers for 40 s, 1 health a second: the bot died of it. */
  milk: true,
  /**
   * The wither's health at no new low for STALL_MS: the rock between the golem nearest to it and the wither is dug open at the old
   * floor's height. A golem in the blast's hole, or under a ceiling 3 high, does not get up into the wither's tunnel.
   */
  openWay: true,
  /** So many times opened in a row with no new low: one more golem is built, its parts carried. */
  golemAfter: 2,
  healUnder: 75,
  ingotsAsked: 16,
  /** wither1b: one, as the owner asked (two before); a second one's parts carried are the reserve (rebuild, golemAfter). */
  golems: 1,
  /**
   * wither1b: with no slot free the spoil is thrown out before the walk to the star (a run with a model came to it with 440 cobbled deepslate
   * and no free slot: the body's own chore stands back in the fight's phase, and a star fits no full inventory).
   */
  roomForStar: true,
  /** star1: so many walks a call makes to the star (none: a test's way to a call that ends without it). */
  starTries: 5
};

/** Under this health the bot goes, and with less than this it begins none. */
export const LEAVE_AT = 10;
export const BEGIN_WITH = 16;
/** The wither's birth lasts 11 s; the fight gets this long after it. */
const BIRTH_MS = 11_000;
export const FIGHT_MS = 240_000;
/** From the golem's middle to the bot behind it: an ingot reaches it from here, and the skulls' bursts on it (2 blocks) do not reach the bot. */
const BEHIND = 2.6;
/** No new low of the wither's health for this long: the golems do not reach it. */
const STALL_MS = 8000;
/** So often one more golem is begun before the fight goes on without it. */
const REBUILD_TRIES = 3;
/** The digging of one way gets this long. */
const WAY_MS = 20_000;
/** The cells of the tunnel the bot leaves through. */
const BURROW = 10;
/** Buckets of milk asked for on hard; on easy the skulls do not wither, on normal for 10 s. */
export const MILK_ON_HARD = 2;
/** Withered for less than this it is left to run out: a bucket takes 1.6 s with the shield down. */
const MILK_FROM_MS = 4000;
const EYE = 1.62;
const HEALTH = 9;
const v = (c: Vec3Like): Vec3 => new Vec3(c.x, c.y, c.z);
const fmt = (c: Vec3Like): string => `(${Math.floor(c.x)}, ${Math.floor(c.y)}, ${Math.floor(c.z)})`;
const secs = (ms: number): number => Math.round(ms / 100) / 10;
const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|.*anvil|pointed_dripstone)$/;
const LIQUID = /water|lava|bubble_column|kelp|seagrass/;

/** What the tests and the trace hear of a fight: one line a moment. */
export const witherWatch: { on: ((line: string) => void) | null } = { on: null };

function rockKind(bot: Bot, c: Cell): RockKind {
  const b = bot.blockAt(v(c));
  if (!b || LIQUID.test(b.name)) return "bad";
  const k = golemKindOf(b);
  if (k === "air" || k === "clear") return "air";
  if (k !== "full" || FALLS.test(b.name) || b.name.startsWith("infested_") || !b.diggable) return "bad";
  return "rock";
}

/** The lava within 40 blocks, a sample of it when there is much. */
function lavaNear(bot: Bot): Cell[] {
  const id = bot.registry.blocksByName.lava?.id;
  return id === undefined ? [] : bot.findBlocks({ matching: id, maxDistance: 40, count: 400 }).map((p) => ({ x: p.x, y: p.y, z: p.z }));
}

const witherOf = (bot: Bot, id: number): Entity | null => {
  const e = bot.entities[id];
  return e && e.isValid !== false ? e : null;
};
const witherHealth = (e: Entity | null): number | null => {
  const h = (e?.metadata as unknown[] | undefined)?.[HEALTH];
  return typeof h === "number" ? h : null;
};

/** What the fight asks for and is not carried. */
export function missingForWither(carried: Record<string, number>, golems: number, ingots: number, milk = 0): Record<string, number> {
  const missing: Record<string, number> = {};
  if ((carried.milk_bucket ?? 0) < milk) missing.milk_bucket = milk - (carried.milk_bucket ?? 0);
  if (!soulOf(carried)) missing.soul_sand = SOUL_NEEDED - (carried.soul_sand ?? 0);
  const skulls = SKULLS_NEEDED - (carried[SKULL] ?? 0);
  if (skulls > 0) missing[SKULL] = skulls;
  const needs = golemNeeds(carried, 4 * golems);
  Object.assign(missing, needs.missing);
  const heads = (carried.carved_pumpkin ?? 0) + (carried.jack_o_lantern ?? 0) + (carried.shears ? (carried.pumpkin ?? 0) : 0);
  if (heads < golems) missing.carved_pumpkin = golems - heads;
  if (heads < golems) {
    delete missing.pumpkin;
    delete missing.shears;
  }
  const left = (carried.iron_ingot ?? 0) - needs.craft * 9;
  if (left < ingots) missing.iron_ingot = ingots - left;
  return missing;
}

/** The fight won whose star the bot has not got yet: what saves its life (lava, a dripstone's tip) cut two calls on the way to it. */
const starLeft = new WeakMap<object, Fight>();
/** So long a call goes for that star first (an item lies for five minutes). */
const STAR_LIES_MS = 5 * 60_000;

export async function fightWither(ctx: ActionContext, options: FightWitherOptions = {}): Promise<FightWitherResult> {
  const { bot } = ctx;
  const t0 = Date.now();
  const wanted = options.golems ?? witherFightKnobs.golems;
  if (!Number.isInteger(wanted) || wanted < 1 || wanted > 2) throw new ActionError("invalid_argument", `golems must be 1 or 2, got ${String(options.golems)}`);
  const won = starLeft.get(bot);
  starLeft.delete(bot);
  if (won && Date.now() - won.wonAt < STAR_LIES_MS && won.starMissing()) return await won.starOnly(ctx);
  const difficulty = difficultyOf(bot);
  if (difficulty === "peaceful") throw new ActionError("cannot_place", "the server is on peaceful: no wither comes out there");
  const feet = bot.entity.position.floored();
  if (feet.y > DEEP_BELOW || feet.y < LOWEST) {
    throw new ActionError("cannot_place", `the wither is fought deep below ground, with the feet between y ${LOWEST} and y ${DEEP_BELOW}, so that it does not get away; the bot is at y ${feet.y}. mc.digDown(-30) first`, { y: feet.y, from: LOWEST, to: DEEP_BELOW });
  }
  const missing = missingForWither(countInventory(bot.inventory.slots), wanted, witherFightKnobs.ingotsAsked, difficulty === "hard" && witherFightKnobs.milk ? MILK_ON_HARD : 0);
  if (Object.keys(missing).length > 0) {
    throw new ActionError("missing_item", `for the wither the bot is short of ${Object.entries(missing).map(([n, c]) => `${c} ${n}`).join(", ")} (4 soul_sand or soul_soil, 3 ${SKULL}, for each iron golem 4 iron_block or 36 iron_ingot and a carved_pumpkin, and ${witherFightKnobs.ingotsAsked} iron_ingot to mend it with; on hard ${MILK_ON_HARD} milk_bucket against the withering)`, { missing });
  }
  if (bot.health < BEGIN_WITH) throw new ActionError("failed", `the bot has ${Math.round(bot.health)} of 20 health: ${BEGIN_WITH} at least before a wither is summoned`, { why: "health", health: bot.health });
  const plan = (not: Cell[]): ReturnType<typeof planRoom> => {
    const at = bot.entity.position.floored();
    return planRoom((c) => rockKind(bot, c), { x: at.x, y: at.y, z: at.z }, wanted === 2 ? witherFightKnobs.roomForTwo : witherFightKnobs.room, undefined, lavaNear(bot), not);
  };
  const first = plan([]);
  if ("why" in first) throw new ActionError("cannot_place", `no solid rock for the wither's room within 16 blocks of ${fmt(feet)}: ${first.why}. Dig on (mc.digDown(${Math.max(LOWEST, feet.y - 8)}) or 20 blocks across) and call again`, { why: first.why });
  let room: WitherRoom = first;

  let words = `digs the room for the wither at ${fmt(room.room[0])}`;
  const endStep = stepDoing(bot, { call: "mc.fightWither", words: () => words, limitMs: null, ends: null });
  const came = bot.entity.position.clone();
  try {
    // A place no walk leads to (one was behind a cave): the next best one, three in all.
    for (const not: Cell[] = []; ; ) {
      try {
        await toTheStand(ctx, room);
        break;
      } catch (error) {
        not.push(room.stand);
        const other = error instanceof ActionError && (error.code === "unreachable" || error.code === "timeout") && not.length < 3 ? plan(not) : null;
        if (!other || "why" in other) throw error;
        room = other;
        words = `digs the room for the wither at ${fmt(room.room[0])}`;
      }
    }
    await readyRoom(ctx, room);
    words = "sets the wither's soul sand and two skulls and builds the iron golem";
    await setTheT(ctx, room);
    const ids: number[] = [];
    // Two: the first one's iron laid without its head, the second built whole, then the head on the first. A golem that stands
    // about while the next one's iron is laid was in its way (both rooms of the first try).
    const spots = room.golems.slice(0, wanted);
    await clearRoom(ctx, room);
    for (const spot of spots.slice(0, -1)) await layIron(ctx, room, spot);
    for (const spot of [...spots].reverse()) {
      await clearRoom(ctx, room);
      ids.push(await golemInRoom(ctx, spot));
    }
    words = "has the wither out and keeps the iron golem alive";
    return await new Fight(ctx, room, ids, came, t0).run();
  } finally {
    endStep();
  }
}

async function toTheStand(ctx: ActionContext, room: WitherRoom): Promise<void> {
  await runGoal(ctx, new goals.GoalBlock(room.stand.x, room.stand.y, room.stand.z), 150_000, `walk to ${fmt(room.stand)}, the stand before the wither's room`);
}

async function readyRoom(ctx: ActionContext, room: WitherRoom): Promise<void> {
  const { bot } = ctx;
  const open = (c: Cell): boolean => rockKind(bot, c) === "air";
  const doorway = [room.window, room.sill, ...room.niche];
  for (const c of doorway) if (!open(c)) await mine(ctx, c, { pickUp: false, allowNoDrop: true });
  // Row by row from its middle cell: dug from the doorway, the dig's own way to the side cells led through the wall beside the
  // niche, and the birth blast through that hole (4 of the bot's health on easy, 9 on normal).
  const along = (c: Cell): number => (c.x - room.stand.x) * room.into.x + (c.z - room.stand.z) * room.into.z;
  const side = (c: Cell): number => (c.z - room.stand.z) * room.into.x - (c.x - room.stand.x) * room.into.z;
  for (const row of new Set(room.room.map(along))) {
    const cells = room.room.filter((c) => along(c) === row);
    for (const c of cells) if (side(c) === 0 && c.y <= room.stand.y + 1 && !open(c)) await mine(ctx, c, { pickUp: false, allowNoDrop: true });
    if (cells.every(open)) continue;
    await toCell(ctx, cellAt(room.stand, room.into, row, 0, 0), "walk into the wither's room");
    for (const c of cells) if (!open(c)) await mine(ctx, c, { pickUp: false, allowNoDrop: true });
  }
  // A drop of gravel or a block a mob set: looked at once more.
  for (const c of room.room) if (!open(c)) await mine(ctx, c, { pickUp: false, allowNoDrop: true });
}

async function toCell(ctx: ActionContext, c: Cell, what: string): Promise<void> {
  const { bot } = ctx;
  const there = (): boolean => Math.floor(bot.entity.position.x) === c.x && Math.floor(bot.entity.position.z) === c.z;
  if (!there()) await runGoal(ctx, new goals.GoalBlock(c.x, c.y, c.z), 15_000, what);
  await waitFor(ctx, () => bot.entity.onGround && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.01, 600, 25);
}

async function setTheT(ctx: ActionContext, room: WitherRoom): Promise<void> {
  const { bot } = ctx;
  const soul = soulOf(countInventory(bot.inventory.slots)) as string;
  await toCell(ctx, room.summonFrom, "walk to where the wither's blocks are set from");
  for (const c of room.soul) await place(ctx, soul, c);
  for (const c of room.skulls.slice(0, 2)) await place(ctx, SKULL, c);
}

/** A golem's four iron blocks where buildGolem will find them, its head left out. */
async function layIron(ctx: ActionContext, room: WitherRoom, spot: Cell): Promise<void> {
  const { bot } = ctx;
  const short = 4 - inventoryCount(bot, "iron_block");
  if (short > 0) await craft(ctx, "iron_block", short, undefined, true);
  const plan = planAt((c) => golemKindOf(bot.blockAt(v(c))), spot, { x: -room.into.x, z: -room.into.z });
  if ("why" in plan) throw new ActionError("cannot_place", `no iron golem can be built to stand at ${fmt(spot)}: ${plan.why}`);
  await toCell(ctx, plan.stand, "walk to where the first iron golem is built from");
  for (const c of plan.iron) await place(ctx, "iron_block", c, { stayPut: true, noLean: true });
}

/** One golem built in the room; the one built before may stand in the way for a moment. */
async function golemInRoom(ctx: ActionContext, spot: Cell): Promise<number> {
  for (let tries = 0; ; tries++) {
    try {
      return (await buildGolem(ctx, { at: spot })).id;
    } catch (error) {
      if (!(error instanceof ActionError) || error.code === "aborted" || error.code === "missing_item" || tries >= 4) throw error;
      await sleep(ctx, 1000);
    }
  }
}

/** What the fight's own blocks are: they stay in the room. */
const OURS = new Set(["soul_sand", "soul_soil", SKULL, "wither_skeleton_wall_skull", "iron_block", "carved_pumpkin", "jack_o_lantern"]);

/** The blocks taken away that stand in the room and are none of the fight's: one the bot had set under itself lay where the golem was to go (last1c 432). */
async function clearRoom(ctx: ActionContext, room: WitherRoom): Promise<void> {
  for (const c of room.room) {
    const b = ctx.bot.blockAt(v(c));
    if (b && !OURS.has(b.name) && rockKind(ctx.bot, c) !== "air") await mine(ctx, c, { pickUp: false, allowNoDrop: true });
  }
}

type End = "dead" | "golem_dead" | "health" | "time" | "wither_gone";

class Fight {
  private readonly bot: Bot;
  private wither = -1;
  private born = 0;
  private ingots = 0;
  private lost = 0;
  private lowest = 20;
  private lastHealth = 20;
  private out = false;
  private raised = false;
  private outOfReachSince = 0;
  /** The tunnel the bot left through is shut behind it. */
  private shutIn = false;
  /** The walk after the golem, under way beside the loop. */
  private walking: { stop: AbortController; done: Promise<void> } | null = null;
  private least = Infinity;
  private leastAt = 0;
  /** Ways opened since the wither's last new low. */
  private stalls = 0;
  private way: Cell[] = [];
  private wayUntil = 0;
  private witheredSince = 0;
  private noWayUntil = 0;
  private lastSeen: { at: Vec3; health: number } | null = null;
  /** When the wither was dead, how long that took, and the stars carried before. */
  wonAt = 0;
  private fightMs = 0;
  private hadStars = 0;

  constructor(
    private ctx: ActionContext,
    private readonly room: WitherRoom,
    private readonly golems: number[],
    private readonly came: Vec3,
    private readonly t0: number
  ) {
    this.bot = ctx.bot;
  }

  async run(): Promise<FightWitherResult> {
    const { ctx, bot, room } = this;
    await toCell(ctx, room.summonFrom, "walk to where the last skull is set from");
    this.lastHealth = this.lowest = bot.health;
    const onHealth = (): void => {
      if (bot.health < this.lastHealth) {
        this.lost += this.lastHealth - bot.health;
        this.say(`hurt ${(this.lastHealth - bot.health).toFixed(1)} to ${bot.health.toFixed(1)}`);
      }
      this.lastHealth = bot.health;
      this.lowest = Math.min(this.lowest, bot.health);
    };
    const endWait = beginWait(bot, "keeping the iron golem alive against the wither");
    bot.on("health", onHealth);
    setWitherPhase(bot, true);
    let end: End = "time";
    let star = 0;
    this.hadStars = inventoryCount(bot, "nether_star");
    try {
      await readyShield(bot);
      await this.lastSkull();
      await this.hide();
      end = await this.fight();
      this.fightMs = Date.now() - this.born - BIRTH_MS;
      if (end === "dead") {
        this.wonAt = Date.now();
        starLeft.set(bot, this);
      }
      await this.halt();
      this.lower();
      if (end !== "dead") await this.leave(end);
      // Still in the phase: a chore of the body took the walk to the star over.
      else star = await this.fetchStar();
    } finally {
      await this.halt();
      this.lower();
      bot.clearControlStates();
      bot.off("health", onHealth);
      setWitherPhase(bot, false);
      endWait();
    }
    if (end === "dead") return this.result(star);
    starLeft.delete(bot);
    const w = this.lastSeen;
    const tally = this.tally();
    const how = { golem_dead: "the iron golem is dead", health: `the bot's own health was down to ${Math.round(this.lowest)}`, time: `the wither was not dead after ${FIGHT_MS / 1000} s`, wither_gone: "the wither is out of sight" }[end];
    throw new ActionError("failed", `${how}: the wither lives${w ? ` with about ${Math.round(w.health)} of 300 health, last seen at ${fmt(w.at)}` : ""}; the bot is ${this.shutIn ? "in a tunnel of its own shut behind it" : "away from it, with nothing shut behind it,"} at ${fmt(bot.entity.position)} (${tally})`, { why: end, wither: w ? { health: Math.round(w.health), position: { x: Math.floor(w.at.x), y: Math.floor(w.at.y), z: Math.floor(w.at.z) } } : null, ingots: this.ingots, golemsLeft: this.living().length });
  }

  /** star1: whether the star is still to be fetched: not when the bot has picked it up by itself since (the call then is for a new wither). */
  starMissing(): boolean {
    return inventoryCount(this.bot, "nether_star") <= this.hadStars;
  }

  /** The call after one that was cut on the way to the star, or did not get to it: the star alone. */
  async starOnly(ctx: ActionContext): Promise<FightWitherResult> {
    this.ctx = ctx;
    this.out = true;
    setWitherPhase(this.bot, true);
    try {
      starLeft.set(this.bot, this);
      return this.result(await this.fetchStar());
    } finally {
      setWitherPhase(this.bot, false);
    }
  }

  private tally(): string {
    return `${this.golems.length} iron golem${this.golems.length > 1 ? "s" : ""} built, ${this.living().length} left, ${this.ingots} ingots given, ${Math.round(this.lost)} health of its own lost`;
  }

  private result(star: number): FightWitherResult {
    // star1: a star that lies there in sight is the next call's.
    const lies = star > 0 ? null : this.star();
    if (lies) starLeft.set(this.bot, this);
    else starLeft.delete(this.bot);
    return {
      killed: true,
      star,
      golems: { built: this.golems.length, left: this.living().length },
      ingots: this.ingots,
      healthLost: Math.round(this.lost * 10) / 10,
      lowest: Math.round(this.lowest * 10) / 10,
      fightSeconds: secs(this.fightMs),
      seconds: secs(Date.now() - this.t0),
      said: `the wither is dead ${secs(this.fightMs)} s after its birth (${this.tally()}); ${star > 0 ? `${star} nether_star picked up` : lies ? `its nether star was not picked up: it lies at ${fmt(lies.position)}; mc.fightWither() again goes for it alone` : `its nether star was not picked up: it lies near ${this.lastSeen ? fmt(this.lastSeen.at) : "the room"}`}`
    };
  }

  private say(line: string): void {
    witherWatch.on?.(`${this.born ? ((Date.now() - this.born) / 1000).toFixed(1) : "-"} ${line}`);
  }

  private living(): Entity[] {
    return golemsNear(this.bot).filter((e) => this.golems.includes(e.id));
  }

  /** The last skull, on the far wall's face, and the wither it makes: the block is gone the moment it is set. */
  private async lastSkull(): Promise<void> {
    const { ctx, bot, room } = this;
    const cell = room.skulls[2];
    const before = new Set(Object.values(bot.entities).filter((e) => e.name === "wither").map((e) => e.id));
    const out = (): Entity | null => Object.values(bot.entities).find((e) => e.name === "wither" && !before.has(e.id) && e.position.distanceTo(v(room.soul[0])) < 6) ?? null;
    let refused = "";
    for (let tries = 0; tries < 4 && !out(); tries++) {
      await ctx.hand.run(async () => {
        await equipUnlocked(ctx, SKULL);
        stopNavigation(bot);
        const wall = bot.blockAt(v(cell).offset(room.into.x, 0, room.into.z));
        if (!wall) return;
        await Promise.race([
          guarded(ctx, bot.placeBlock(wall, new Vec3(-room.into.x, 0, -room.into.z)), { timeoutMs: 2000, what: "setting the last skull" }).catch((error: unknown) => {
            if (error instanceof ActionError && error.code === "aborted") throw error;
            refused = error instanceof Error ? error.message : String(error);
          }),
          waitFor(ctx, out, 2000, 25)
        ]);
      });
      if (await waitFor(ctx, out, 700, 25)) break;
    }
    const wither = out();
    if (!wither) throw new ActionError("failed", `the wither's soul sand and skulls are set at ${fmt(room.soul[0])} and no wither came out${refused ? ` (${refused.slice(0, 200)})` : ""}`, { why: "no_wither" });
    this.wither = wither.id;
    this.born = Date.now();
    this.say("the wither is out");
  }

  /** To the doorway while the wither is being born; there its lower half shut (the window) or round the corner (behind). */
  private async hide(): Promise<void> {
    const { ctx, bot, room } = this;
    const reached = await this.walk(room.stand, 5000);
    if (!reached) await runGoal(ctx, new goals.GoalBlock(room.stand.x, room.stand.y, room.stand.z), 5000, "walk back to the doorway").catch(this.unlessAborted);
    this.say(`at the doorway, ${fmt(bot.entity.position)}`);
    await this.shut(room.sill);
    if (witherFightKnobs.shutWhole) await this.shut(room.window);
    const round = await this.walk(room.niche[0], 2500);
    this.say(`round the corner: ${round}, ${this.placeOf(bot.entity.position)}`);
    // The wall between the niche and the room, looked at: a cell the digging or a walk opened there lets the blast through.
    for (const up of [0, 1]) {
      const c = cellAt(room.stand, room.into, 1, 1, up);
      if (rockKind(bot, c) !== "air") continue;
      this.say(`a hole in the niche's wall, ${up} up`);
      await this.shut(c);
    }
    // Pressed against the niche's far wall: a shoulder in the doorway's line took 3 to 6 of the blast.
    await bot.lookAt(v(room.niche[0]).offset(0.5, EYE, 0.5).plus(v(room.niche[0]).minus(v(room.stand)).scaled(2)), true);
    bot.setControlState("forward", true);
    await sleep(ctx, 300);
    bot.setControlState("forward", false);
    this.say(`waits at ${this.placeOf(bot.entity.position)}`);
    // The blast comes with the end of the birth; its rays do not lead round the corner.
    await waitFor(ctx, () => Date.now() - this.born > BIRTH_MS + 150, BIRTH_MS + 1000, 25);
    if (witherFightKnobs.stance === "behind") await this.goIn();
    else await this.toWindow();
  }

  private readonly unlessAborted = (error: unknown): void => {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
  };

  private async walk(c: Cell, ms: number): Promise<boolean> {
    return (await walkToCell(this.ctx, v(c), { ms, sprint: true, done: (at) => at })) === "done";
  }

  private async shut(c: Cell): Promise<boolean> {
    const { ctx, bot } = this;
    if (rockKind(bot, c) !== "air") return true;
    const block = ["cobbled_deepslate", "cobblestone", "deepslate", "stone", "tuff", "netherrack", "dirt"].find((n) => inventoryCount(bot, n) > 0);
    if (!block) return false;
    this.lower();
    return place(ctx, block, c, { stayPut: true, noLean: true, quickRefusal: true }).then(
      () => true,
      (error: unknown) => {
        this.unlessAborted(error);
        this.say(`${fmt(c)} not shut: ${(error as Error).message.slice(0, 120)}`);
        return false;
      }
    );
  }

  /** The stand, pressed against the shut lower half: the nearest the eyes get to the room. */
  private async toWindow(): Promise<void> {
    const { bot, room, ctx } = this;
    await this.walk(room.stand, 1500);
    if (rockKind(bot, room.window) !== "air") await mine(ctx, room.window, { pickUp: false, allowNoDrop: true }).catch(this.unlessAborted);
    await bot.lookAt(v(room.window).offset(0.5 + room.into.x, 0.6, 0.5 + room.into.z), true);
    bot.setControlState("forward", true);
    await sleep(ctx, 250);
    bot.setControlState("forward", false);
  }

  private async goIn(): Promise<void> {
    if (rockKind(this.bot, this.room.window) !== "air") await mine(this.ctx, this.room.window, { pickUp: false, allowNoDrop: true }).catch(this.unlessAborted);
    if (rockKind(this.bot, this.room.sill) !== "air") await mine(this.ctx, this.room.sill, { pickUp: false, allowNoDrop: true }).catch(this.unlessAborted);
    this.out = true;
    this.say("goes in behind the golem");
  }

  private lower(): void {
    if (!this.raised) return;
    this.raised = false;
    this.bot.deactivateItem();
  }

  private async fight(): Promise<End> {
    const { ctx, bot } = this;
    const until = this.born + BIRTH_MS + FIGHT_MS;
    let gone = 0;
    let told = 0;
    while (Date.now() < until) {
      throwIfAborted(ctx);
      const wither = witherOf(bot, this.wither);
      const health = witherHealth(wither);
      if (health !== null && health <= 0) return "dead";
      if (!wither) {
        // Its body is gone from the client: dead when it was last seen nearly so, or its star lies there.
        if (this.star() || (this.lastSeen?.health ?? 300) < 40) return "dead";
        gone ||= Date.now();
        if (Date.now() - gone > 3000) return "wither_gone";
      } else {
        gone = 0;
        this.lastSeen = { at: wither.position.clone(), health: health ?? this.lastSeen?.health ?? 300 };
      }
      const living = this.living();
      if (living.length === 0) {
        if (witherFightKnobs.rebuild && (await this.another())) continue;
        return "golem_dead";
      }
      if (bot.health <= LEAVE_AT) return "health";
      this.watchStall(wither, health, living);
      if (Date.now() - told > 2000) {
        told = Date.now();
        this.say(`w ${health === null ? "?" : Math.round(health)} ${wither ? this.placeOf(wither.position) : ""} g ${living.map((g) => `${Math.round(golemHealth(g) ?? -1)} ${this.placeOf(g.position)}`).join(" | ")} me ${this.placeOf(bot.entity.position)} ${bot.health.toFixed(0)}`);
      }
      // What saves the bot's life has the body (lava the wither's tunnel let in): nothing here steers it meanwhile. A walk after the
      // golem beside it held the bot in the lava (hard, one death).
      if (reactingOf(bot)) {
        await this.halt();
        await sleep(ctx, 100);
        continue;
      }
      if (await this.milk()) continue;
      if (this.stalls > witherFightKnobs.golemAfter && witherFightKnobs.rebuild) {
        this.stalls = 0;
        this.way = [];
        if (await this.another("the golems do not reach it")) continue;
      }
      const hurt = living.filter((g) => (golemHealth(g) ?? 100) < witherFightKnobs.healUnder).sort((a, b) => (golemHealth(a) ?? 0) - (golemHealth(b) ?? 0));
      const golem = hurt.find((g) => entityInReach(bot, g).ok);
      if (golem && inventoryCount(bot, "iron_ingot") > 0) {
        this.outOfReachSince = 0;
        await this.halt();
        this.lower();
        const r = await healGolem(ctx, golem.id, { ingots: 1, walk: false }).catch(this.unlessAborted);
        if (r) this.ingots += r.used;
        continue;
      }
      if (this.out && this.way.length > 0) {
        await this.digWay(living);
        continue;
      }
      if (hurt.length > 0) this.outOfReachSince ||= Date.now();
      else this.outOfReachSince = 0;
      if (!this.out && witherFightKnobs.follow && this.outOfReachSince && Date.now() - this.outOfReachSince > 700) await this.goIn();
      const me = bot.entity.position;
      const near = (list: Entity[]): Entity => list.reduce((a, b) => (b.position.distanceTo(me) < a.position.distanceTo(me) ? b : a));
      if (this.out) await this.behind(near(hurt.length > 0 ? hurt : living), wither);
      else {
        bot.setControlState("forward", false);
        await this.guard(wither);
      }
      await sleep(ctx, 50);
    }
    return "time";
  }

  /** The wither's health at no new low for a while: the cells to dig open for the golem nearest to it. */
  private watchStall(wither: Entity | null, health: number | null, living: Entity[]): void {
    const now = Date.now();
    if (health !== null && health < this.least) {
      this.least = health;
      this.leastAt = now;
      this.stalls = 0;
    }
    this.leastAt = Math.max(this.leastAt, this.born + BIRTH_MS);
    if (!witherFightKnobs.openWay || !this.out || !wither || this.way.length > 0 || now - this.leastAt < STALL_MS) return;
    this.leastAt = now;
    this.stalls++;
    const golem = living.reduce((a, b) => (b.position.distanceTo(wither.position) < a.position.distanceTo(wither.position) ? b : a));
    this.way = wayCells(golem.position, wither.position, this.room.stand.y).filter((c) => rockKind(this.bot, c) === "rock");
    this.wayUntil = now + WAY_MS;
    this.say(`the wither not hurt for ${STALL_MS / 1000} s, golem ${this.placeOf(golem.position)}, wither ${this.placeOf(wither.position)}: opens the way, ${this.way.length} blocks`);
  }

  /** One block of the way, or one walk nearer to the next; between two the loop looks at the golems again. */
  private async digWay(living: Entity[]): Promise<void> {
    const { ctx, bot } = this;
    await this.halt();
    this.lower();
    this.way = this.way.filter((c) => rockKind(bot, c) === "rock");
    const eye = eyesOf(bot);
    const boxes = Object.values(bot.entities).filter((e) => e === this.bot.entities[this.wither] || living.includes(e));
    const seen = (c: Cell): boolean => {
      const at = blockSight(bot.world as never, eye, v(c));
      return "sight" in at && !boxes.some((e) => boxInLine(e, eye, at.sight.point));
    };
    const next = this.way.find(seen);
    if (next) {
      const dug = await mine(ctx, next, { pickUp: false, allowNoDrop: true }).then(
        () => true,
        (error: unknown) => {
          this.unlessAborted(error);
          this.say(`${fmt(next)} not dug: ${(error as Error).message.slice(0, 100)}`);
          return false;
        }
      );
      if (!dug) this.way = this.way.filter((c) => c !== next);
    } else if (this.way.length > 0) {
      const c = this.way[0];
      await runGoal(ctx, new goals.GoalNear(c.x, c.y, c.z, 2), 2500, "walk to the way for the golem").catch(this.unlessAborted);
      // Not come nearer: that one is left out.
      if (!this.way.some((w) => "sight" in blockSight(bot.world as never, eyesOf(bot), v(w)))) this.way.shift();
      await sleep(ctx, 100);
    }
    if (this.way.length > 0 && Date.now() < this.wayUntil) return;
    this.say(this.way.length > 0 ? `the way left with ${this.way.length} blocks standing` : "the way is open");
    this.way = [];
    this.leastAt = Date.now();
  }

  /** How long the bot is still withered, in ms; 0 when it is not. */
  private witheredFor(): number {
    const { bot } = this;
    const id = (bot.registry as unknown as { effectsByName?: Record<string, { id: number } | undefined> }).effectsByName?.Wither?.id;
    const on = id === undefined ? undefined : (bot.entity.effects as unknown as Record<number, { duration?: number } | undefined> | undefined)?.[id];
    if (!on) {
      this.witheredSince = 0;
      return 0;
    }
    this.witheredSince ||= Date.now();
    return Math.max(1, (on.duration ?? 200) * 50 - (Date.now() - this.witheredSince));
  }

  /** Withered, and a bucket of milk carried: drunk. True when one was. */
  private async milk(): Promise<boolean> {
    const { ctx, bot } = this;
    if (!witherFightKnobs.milk || this.witheredFor() < MILK_FROM_MS) return false;
    const before = inventoryCount(bot, "milk_bucket");
    if (before === 0) return false;
    await this.halt();
    this.lower();
    try {
      await ctx.hand.run(async () => {
        await equipUnlocked(ctx, "milk_bucket");
        await guarded(ctx, bot.consume(), { timeoutMs: 3000, cancel: () => bot.deactivateItem(), what: "drinking milk" });
        // consume() can resolve before the server's "use done" (food.ts, 14d2).
        await waitFor(ctx, () => inventoryCount(bot, "milk_bucket") < before, 2000, 25);
      });
    } catch (error) {
      this.unlessAborted(error);
      this.say(`no milk drunk: ${(error as Error).message.slice(0, 120)}`);
    }
    const drunk = inventoryCount(bot, "milk_bucket") < before;
    if (drunk) this.say(`milk drunk, withered: ${this.witheredFor() > 0}`);
    return drunk;
  }

  /** The parts of one more golem carried: built where the bot is. */
  private async another(why = "every golem dead"): Promise<boolean> {
    const { ctx, bot } = this;
    const carried = countInventory(bot.inventory.slots);
    // wither1b: a pumpkin and shears do as a carved one does (buildGolem carves it where it stands): with one golem the reserve is a part of the plan.
    if (Object.keys(golemNeeds(carried, 4).missing).length > 0) return false;
    await this.halt();
    this.lower();
    this.say(`${why}: builds another`);
    // wither1b: a try that failed (an iron block the server did not set, a skull's burst beside it) is gone on with: what stands of the
    // T counts. Before, the fight was given up on it with 220 s left.
    for (let tries = 1; ; tries++) {
      try {
        const made = await buildGolem(ctx);
        this.golems.push(made.id);
        this.say(`another golem at ${this.placeOf(v(made.at))} in ${made.seconds} s`);
        return true;
      } catch (error) {
        this.unlessAborted(error);
        this.say(`no other golem: ${(error as Error).message.slice(0, 160)}`);
        if (tries >= REBUILD_TRIES || bot.health <= LEAVE_AT || (error instanceof ActionError && error.code === "missing_item")) return false;
      }
    }
  }

  private placeOf(p: Vec3): string {
    const d = p.minus(v(this.room.stand).offset(0.5, 0, 0.5));
    const { into } = this.room;
    return `a${(d.x * into.x + d.z * into.z).toFixed(1)}s${(-d.x * into.z + d.z * into.x).toFixed(1)}u${d.y.toFixed(1)}`;
  }

  /** The shield up toward the wither's heads. */
  private async guard(wither: Entity | null): Promise<void> {
    const { bot } = this;
    if (!shieldInOffHand(bot)) {
      this.raised = false;
      await readyShield(bot).catch(() => false);
      return;
    }
    if (wither) await bot.lookAt(wither.position.offset(0, 2.9, 0), true);
    if (!this.raised || !bot.usingHeldItem) {
      bot.activateItem(true);
      this.raised = true;
    }
  }

  /** The walk after the golem ended, and the keys with it. */
  private async halt(): Promise<void> {
    const w = this.walking;
    if (!w) return;
    w.stop.abort("near the golem");
    await w.done;
    stopNavigation(this.bot);
  }

  /** The way to a golem that is off through what the wither broke: the pathfinder's, beside the loop. */
  private followFar(golem: Entity): void {
    if (this.walking || Date.now() < this.noWayUntil) return;
    this.lower();
    const { ctx } = this;
    const stop = new AbortController();
    const cut = (): void => stop.abort(ctx.signal.reason);
    ctx.signal.addEventListener("abort", cut, { once: true });
    const done = runGoal({ ...ctx, signal: stop.signal }, new goals.GoalFollow(golem, 2), 8000, "walk after the iron golem")
      .catch((error: unknown) => {
        if (stop.signal.aborted) return;
        this.noWayUntil = Date.now() + 1000;
        this.say(`no way after the golem: ${error instanceof Error ? error.message.slice(0, 140) : String(error)}`);
      })
      .finally(() => {
        ctx.signal.removeEventListener("abort", cut);
        this.walking = null;
      });
    this.walking = { stop, done };
  }

  /** The place behind the golem, seen from the wither: walked to with the shield down when it is far, kept with the shield up. */
  private async behind(golem: Entity, wither: Entity | null): Promise<void> {
    const { bot, room } = this;
    if (golem.position.distanceTo(bot.entity.position) > (this.walking ? 3 : 4) || !entityInReach(bot, golem).ok) return this.followFar(golem);
    await this.halt();
    const from = wither ? golem.position.minus(wither.position) : new Vec3(-room.into.x, 0, -room.into.z);
    const n = Math.hypot(from.x, from.z);
    const dir = n > 0.3 ? new Vec3(from.x / n, 0, from.z / n) : new Vec3(-room.into.x, 0, -room.into.z);
    // No place in the rock: the golem's own side toward the doorway then.
    const at = [dir, new Vec3(-room.into.x, 0, -room.into.z)].map((d) => golem.position.plus(d.scaled(BEHIND))).find((p) => this.stands(p));
    const me = bot.entity.position;
    const off = at ? Math.hypot(at.x - me.x, at.z - me.z) : 0;
    if (at && off > 0.8) {
      if (off > 1.6) this.lower();
      await bot.lookAt(at.offset(0, EYE, 0), true);
      bot.setControlState("forward", true);
      bot.setControlState("sprint", off > 2.5);
      bot.setControlState("jump", Boolean((bot.entity as unknown as { isCollidedHorizontally?: boolean }).isCollidedHorizontally) && bot.entity.onGround);
      return;
    }
    for (const k of ["forward", "sprint", "jump"] as const) bot.setControlState(k, false);
    await this.guard(wither);
  }

  private stands(p: Vec3): boolean {
    const c = { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
    return rockKind(this.bot, c) === "air" && rockKind(this.bot, { ...c, y: c.y + 1 }) === "air";
  }

  /** Back to the stand and from there into the rock, a tunnel of its own shut behind the bot: what the wither is not hurt in, it does not break. */
  private async leave(end: End): Promise<void> {
    const { ctx, bot, room } = this;
    this.say(`leaves: ${end}`);
    for (const k of ["forward", "sprint", "jump"] as const) bot.setControlState(k, false);
    await this.milk();
    // The pathfinder at once: the way out of the blast's hole is a jump, which a walk straight at the doorway did not make.
    if (this.out) await runGoal(ctx, new goals.GoalBlock(room.stand.x, room.stand.y, room.stand.z), 5000, "walk back to the doorway").catch(this.unlessAborted);
    const wither = this.lastSeen?.at ?? v(room.soul[0]);
    const here = bot.entity.position.floored();
    const ways = [room.into, { x: -room.into.x, z: -room.into.z }, { x: room.into.z, z: room.into.x }, { x: -room.into.z, z: -room.into.x }]
      .map((d) => {
        const cells = Array.from({ length: BURROW }, (_, i) => ({ x: here.x + d.x * (i + 1), y: here.y, z: here.z + d.z * (i + 1) }));
        // Dry as far as it goes: nothing loose, wet or open at the cells, over and under them.
        const bad = cells.findIndex((c) => [-1, 0, 1, 2].some((up) => rockKind(bot, { ...c, y: c.y + up }) !== "rock") || [-1, 1].some((s) => [0, 1].some((up) => rockKind(bot, { x: c.x + d.z * s, y: c.y + up, z: c.z + d.x * s }) === "bad")));
        const long = bad < 0 ? BURROW : bad;
        const last = cells[Math.max(0, long - 1)];
        return { cells: cells.slice(0, long), far: Math.hypot(last.x - wither.x, last.z - wither.z) };
      })
      .filter((w) => w.cells.length >= 3)
      .sort((a, b) => b.far - a.far);
    const way = ways[0];
    if (!way) {
      this.say("no rock to dig into: away on foot");
      if (bot.entity.position.distanceTo(this.came) > 1.5) await runGoal(ctx, new goals.GoalNear(this.came.x, this.came.y, this.came.z, 1), 20_000, "walk back the way it came").catch(this.unlessAborted);
      return;
    }
    for (const [i, c] of way.cells.entries()) {
      for (const cell of [{ ...c, y: c.y + 1 }, c]) if (rockKind(bot, cell) === "rock") await mine(ctx, cell, { pickUp: false, allowNoDrop: true }).catch(this.unlessAborted);
      if (!(await this.walk(c, 2500))) break;
      // Two cells in: the first one shut, both halves.
      if (i === 1) this.shutIn = (await this.shut(way.cells[0])) && (await this.shut({ ...way.cells[0], y: way.cells[0].y + 1 }));
    }
    this.say(`in the rock at ${this.placeOf(bot.entity.position)}, shut in: ${this.shutIn}`);
  }

  private star(): Entity | null {
    return Object.values(this.bot.entities).find((e) => e.name === "item" && e.isValid !== false && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === "nether_star") ?? null;
  }

  private async fetchStar(): Promise<number> {
    const { ctx, bot, room } = this;
    const had = this.hadStars;
    const got = (): boolean => inventoryCount(bot, "nether_star") > had;
    if (!this.out && rockKind(bot, room.sill) !== "air") await mine(ctx, room.sill, { pickUp: false, allowNoDrop: true }).catch(this.unlessAborted);
    for (let tries = 0; tries < witherFightKnobs.starTries && !got(); tries++) {
      const star = await waitFor(ctx, () => (got() ? null : this.star()), tries === 0 ? 5000 : 1500, 50);
      this.say(star ? `the star ${this.placeOf(star.position)}, me ${this.placeOf(bot.entity.position)}` : "no star in sight");
      if (!star || got()) {
        // Where the wither died: its star falls there.
        const at = this.lastSeen?.at;
        if (!got() && at) await runGoal(ctx, new goals.GoalNearXZ(at.x, at.z, 3), 15_000, "walk to where the wither died").catch(this.unlessAborted);
        continue;
      }
      if (witherFightKnobs.roomForStar && freeSlots(bot) === 0 && inventoryCount(bot, "nether_star") === 0) {
        this.say(`no slot for the star: ${await throwOutJunk(ctx)}`);
      }
      const p = star.position;
      await runGoal(ctx, new goals.GoalNear(p.x, p.y, p.z, tries === 0 ? 1 : 0.5), 15_000, "walk to the nether star").catch((error: unknown) => {
        this.unlessAborted(error);
        this.say(`the walk to the star: ${(error as Error).message.slice(0, 160)}`);
      });
      await waitFor(ctx, got, 1200, 50);
    }
    return inventoryCount(bot, "nether_star") - had;
  }
}
