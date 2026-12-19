// Round 10l: an angry enderman fought by the owner's rules (2026-11-25, watching z10a-s5; docs/phases/10l.md).
//
// The owner (translated): "In vanilla the agent must not know where an aggro enderman is when it is not in its field of
// view; currently it knows through walls where the enderman is. When an enderman is aggro on it, it holds the shield up
// until the enderman hits it and then strikes at once." And: "On narrow bridges it must not make endermen aggro, or not
// move on narrow bridges while one is aggro on it. That is how it just died on server 5." z10a-s5 died at 227.9 min on a
// lava bridge one block wide (its own, the model's goTo, 15 blocks out over the lava sea): an angry enderman came, the
// bridge was given up and walked back along, the enderman's blows with the shield down (17 of the run's 23 enderman hits
// were "down"), the defend reaction moved the bot on the bridge, and a blow put it into the lava.
//
// What is here:
// - endermanKnown: under the vanilla profile (in sight only) an enderman is known while the eyes see it (sight.ts
//   entityInSight), while a sound of it is fresh at its place (hearing.ts: the client plays it there), or just after it
//   hit the bot (the server names the attacker with the hit); the open profile knows every one, as before.
// - narrowFooting: the bot stands where a step aside is lava or a drop its health does not outlive (nav.ts lavaBeside,
//   deepestDropBeside against fightEdge.ts unsafeDrop): a bridge, a ledge, the lava sea's shore.
// - fightEnderman: the shield up and facing it until its blow lands (its swing: the game's melee blow swings as it strikes),
//   then the sword at once, the shield up again; it is looked at by its feet (an angry enderman looked in the eyes within
//   4 teleports off). Out of sight it is not followed nor turned to through the rock; lost for LOST_MS the fight ends. On
//   a narrow place the bot does not move at all: sneak held (the edge clamp keeps a blow's push from carrying it off, as
//   vanilla's), the shield toward it (a blocked blow sends the player no push at all: the server marks no hurt). On wide
//   ground an enderman that stays out of reach is stepped toward on foot (no block placed), never onto a narrow place.
// - mustDropsNear / pickUpMustDrops: the pearls (and rods, eyes) lying after a kill picked up, room made for them
//   (makeRoom.ts must), the hunt waiting for it.
//
// 14a (z13k-s2, df303ec1, 175.8 min, "slain by Enderman" in the Nether at (1308, 43, 1764); docs/phases/14a.md): the hunt's
// fight stood in its own netherrack tunnel along the west rim of a warped pit, the pit's open air beside the feet 16 deep
// (not a narrow place at 20 health: unsafeDrop is 18), an angry enderman down in the pit within the hunt's 16. The approach on
// foot began (GoalFollow, the plugin's plan south along the tunnel and down through the netherrack), but the fight's loop
// kept turning the look to the enderman's feet between the ticks, and the physics walks by the look: the plugin's forward
// and sprint took the body south-east toward the enderman, off the rim, 17.3 down (20 to 6), onto the two angry endermen.
// The step guard had judged the plugin's step with the plugin's own look; the turn after it only the lava guard saw, which
// holds back a fall that kills and this one did not. Now, while its approach walk steers (out of reach, the plugin walking),
// the fight leaves the look to the walk (facesItNow); in reach, standing, or the walk stopped it faces it as before
// (fightKnobs.walkOwnLook, ENDERMAN14A_WALK_LOOK=off: the look turned all the time, as before, for measuring).
//
// 21d (z21b, 4cf14b9f, 233.1 min, "slain by Enderman" in a warped forest of the Nether; docs/phases/21d.md): defend cut a walk
// down a column of twisting vines 4.7 over the floor; the climb hold (vines.ts 78) held sneak there, and narrowFooting read the
// plants as "at an edge: no floor under the middle", so the fight stood crouched in the column (no step, decided once) and went
// on so on the floor after a blow's push threw it down. The owner's word (2026-12-06): in an enderman fight he leaves the vines,
// which block and get in the way. Now a body held by climb plants is read at the foot of their slide (vineFightKnobs.footing),
// and the fight begins with the way out of them (leaveTheVines: the slide down, a step to a stand without plants;
// vineFightKnobs.leave), the climb hold yielding through it (markVineFight). The fight's own footing (fightFooting) only: the
// hunt's and the watch's narrowFooting as before. VINE21D_KNOBS=off: the line.
//
// 23a (z23c, snap-bb0c2db4, 164.1 min, in lava in the Nether at (2, 31, 177); docs/phases/23a.md): mc.findFortress walked north
// on a band of gravel one block thick over the lava sea (the gravel at y 33, air at 32, the lava's top at 31), 3 to 5 wide.
// The watch held at its east rim ("a drop of 20 or more (or onto lava) beside the feet at (5, 34, 178)"); 0.3 s on, one step in,
// every cell round the feet was gravel, nothing beside them read narrow, and the cut began the hunt there. The boat caught the
// enderman; the walk to the stand off it set a cobblestone beside the band's gravel (endermen.ts trapStandKnobs), the gravel
// fell at the update (it falls when a block beside it changes), the floor under the bot with it, 4.3 s after the cut, into the
// lava. Now a floor of a block that falls (gravel, sand, concrete powder) with open air under it down to lava or a drop the
// health does not outlive is a narrow place too (fallingFloorUnder; fallingFloorKnobs.on, ENDER23A_ARMS=line: the line). The
// owner's word after it (floatingFloor.ts): such a floor is no place to stand at all, whatever lies under it: any floating floor
// reads narrow (fallingFloorKnobs.wide), so no hunt begins on one and a fight begun there stands as on a bridge.
//
// Round settle1 (docs/phases/settle1.md; cm4gc-02, 108.8 min, "slain by Enderman" on a warped fungus's crown): the defend fought
// #19171 to its end, and for about 7 s it stood out of the sword's reach while #19241 struck the shield once a second; the window
// opens only on the fought one's swing, so no blow went out. With `aside` (the reflexes' defend, enderAside.ts asideKnobs.on;
// SETTLE1_ASIDE=off: the line) another angry at the bot that swings at hand while the fought one is out of reach is fought from
// that swing on. The fight's words stay the line's; the switch goes to the trace (enderman_aside).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { droppedStack, itemEntityIds, pickUpNewDrops } from "./blocks";
import { onFootMovements, weakLayer } from "./blastFloor";
import { FALLING_BLOCK, floatingAt } from "./floatingFloor";
import { chooseWeapon } from "./combat";
import { sleep, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { stepOutOfThePush } from "./edge";
import { DROP_LOOK, unsafeDrop } from "./fightEdge";
import { soundsKept } from "./hearing";
import { equipUnlocked } from "./items";
import { roomForDrop, roomForItem, thrownByBody } from "./makeRoom";
import { deepestDropBeside, lavaBeside, runGoal } from "./nav";
import { inSightOnly, perceptionOf } from "./perception";
import { mustPick } from "./roomChoice";
import { heldGuard, noteGuard } from "./heldShield";
import { letGoOfJump, readyShield, shieldInOffHand, strike } from "./shield";
import { blowLanded } from "./neutralSwing";
import { entityInSight } from "./sight";
import { deathOf, isDead, provoke, recentHits } from "./threats";
import { entityInReach } from "./vanilla";
import { leaveTheVines, markVineFight, vineFightKnobs, vineFooting } from "./vineFight";
import { asideOthers, asideSwinger, lastSwingOf, noteAside, watchEndermanSwings } from "./enderAside";
import { climbPlants } from "./vines";

/** A sound of it this fresh, this near where it is, makes it known (the client plays an entity's sound at the entity). */
export const HEARD_MS = 1500;
export const HEARD_NEAR = 3;
/** Just after it hit the bot it is known (the hurt names it). */
export const HIT_KNOWN_MS = 1500;
/** Not known for this long: the fight ends (it is not followed through the rock). */
export const LOST_MS = 6000;
/**
 * Its swing this lately: its blow just landed, the window for the sword. Its next blow comes 20 ticks (1 s) after,
 * and a shield raised blocks after 5 ticks (250 ms): a blow struck within 450 ms of its swing and the
 * shield up again RAISE_AFTER_MS after it leaves the shield up in time, with the network's 50 to 100 ms.
 */
export const SWING_WINDOW_MS = 450;
const RAISE_AFTER_MS = 100;
/** In reach this long with no swing of its (it cannot reach the bot, or stands): the sword anyway. */
export const QUIET_STRIKE_MS = 3000;
/** The sword's own pause between blows. */
const OUR_COOLDOWN_MS = 650;
/** anger1 (`rimStep`): the step out of its push from this long after its swing (its push's air time past)... */
const RIM_STEP_AFTER_MS = 150;
/** ...to this long after it (its next blow a second after), as shield.ts's rim guard (RIM_GUARD_AFTER_MS, RIM_GUARD_MS). */
const RIM_STEP_WITHIN_MS = 1000;
/** On wide ground, out of reach this long while known: a few steps toward it on foot. */
const APPROACH_AFTER_MS = 2000;
const APPROACH_WITHIN = 10;

/** 14a: the switch for measuring (walkOwnLook off: the fight turns the look to it while its approach walks, as before 14a). */
export const fightKnobs = {
  walkOwnLook: (process.env.ENDERMAN14A_WALK_LOOK ?? "on").trim().toLowerCase() !== "off",
  /** old4b (refollowNow): the approach's follow set anew at the enderman's cell once its goal is reached out of reach. */
  refollow: (process.env.ENDERMAN_OLD4B_REFOLLOW ?? "on").trim().toLowerCase() !== "off"
};

/**
 * old4b (docs/phases/old4b.md; the coordinator's review run on test server 2 beside six whole runs of z25: survival's "at
 * low health under a ceiling three up" red with "hit it 0 times, moved 1.7 blocks"; the round's own drill beside that load,
 * ediag2 "on" rep 11): the approach's GoalFollow(mob, 2) counts as reached within 2 of the cell the enderman stood in when
 * the goal was last moved, and the plugin moves it only once the enderman is more than 2 from that cell. An enderman that
 * stepped back by up to 2 while the bot came leaves the bot up to 4 off, out of reach, with the goal reached: the plugin
 * stands, and the fight sets no new goal while its walk is on (ediag2 "on" rep 11: the walk from 0.5 to 3.5 as the
 * enderman went from 4.0 to 7.4, then both still, 3.9 apart, in sight, for 17 s, 0 blows, the reaction's 20 s out). Whether
 * the follow is to be set anew at the enderman's cell now: the goal reached at the bot's cell while the enderman stands in
 * another (set there, it is reached at once only where the bot is within 2 of that cell already: no new goal after it).
 * Pure.
 */
export function refollowNow(goal: { x: number; y: number; z: number; rangeSq: number }, botCell: Vec3Like, mobCell: Vec3Like, on = fightKnobs.refollow): boolean {
  if (!on) return false;
  const reached = (goal.x - botCell.x) ** 2 + (goal.y - botCell.y) ** 2 + (goal.z - botCell.z) ** 2 <= goal.rangeSq;
  return reached && (goal.x !== mobCell.x || goal.y !== mobCell.y || goal.z !== mobCell.z);
}

/**
 * 14a (z13k-s2): whether the fight turns the look to the enderman now. Not while its approach walk steers (`walking`, the
 * enderman out of reach): the physics walks by the look, and a look turned to it between two ticks takes the plugin's keys
 * off the plugin's plan toward it, over what lies between (z13k-s2: a pit's rim 16 deep). In reach the walk stops and it is
 * faced; standing it is faced. Pure.
 */
export function facesItNow(walking: boolean, inReach: boolean, walkOwnLook = fightKnobs.walkOwnLook): boolean {
  return !(walkOwnLook && walking && !inReach);
}

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/**
 * 13i (z11z-s3: two angry endermen 9 and 13 off in a pit 7 below for minutes, the bot facing them, no blow either way): whether
 * one comes (or is got to). Fed each check with its distance; `stalled` once it has not come `by` nearer than the closest so
 * far for `ms`. Pure (the caller's clock).
 */
export class ComingWatch {
  private closest = Number.POSITIVE_INFINITY;
  private at = 0;
  constructor(private readonly by: number, private readonly ms: number) {}
  stalled(distance: number, now: number): boolean {
    if (distance <= this.closest - this.by) {
      this.closest = distance;
      this.at = now;
      return false;
    }
    return now - this.at >= this.ms;
  }
  reset(): void {
    this.closest = Number.POSITIVE_INFINITY;
  }
  /** How long since it last came nearer (0 before the first feed). */
  since(now: number): number {
    return Number.isFinite(this.closest) ? now - this.at : 0;
  }
}

/** Whether the bot may know where this enderman is now (the vanilla profile's rule above; the open profile: always). */
export function endermanKnown(bot: Bot, entity: Entity, now = Date.now()): boolean {
  if (!entity.position) return false;
  if (!inSightOnly(perceptionOf(bot))) return true;
  if (entityInSight(bot, entity)) return true;
  return heardOrHit(bot, entity, now);
}

/**
 * Whether the profile sees it now (vanilla: the eyes; open: always). A fight is begun only with one seen: one only heard
 * behind the rock is not stared at through it (the hunt's first server test: its ambient sounds made a shut-in one known
 * every few seconds, and the hunt looked at the rock for 3 s nine times in 30 s); an angry one comes by itself.
 */
export function endermanInView(bot: Bot, entity: Entity): boolean {
  if (!entity.position) return false;
  return !inSightOnly(perceptionOf(bot)) || entityInSight(bot, entity);
}

/** 11v: this near, an enderman is faced where it is whether the eyes see it or not (at hand: its blow and the shield's side). */
export const FACE_AT_HAND = 4.5;

/**
 * 11v: the point to face an enderman by in the vanilla profile: where it is while the eyes see some of it or it is at hand
 * (FACE_AT_HAND); else where it was heard last (the place of its latest fresh sound near it: the client plays it there),
 * else `last` (where it was seen); never its place behind the rock as the server has it. Under 10l a sound or its hit made
 * it known for HEARD_MS, and the fights looked at its place as it moved behind the rock all that time (z11c-s2r's angry
 * ones, faced through the warped stems). The other profiles: where it is.
 */
export function facePoint(bot: Bot, entity: Entity, last: Vec3 | null, now = Date.now()): Vec3 | null {
  if (!entity.position) return last;
  if (perceptionOf(bot).mode !== "vanilla") return entity.position.clone();
  if (bot.entity && entity.position.distanceTo(bot.entity.position) <= FACE_AT_HAND) return entity.position.clone();
  if (entityInSight(bot, entity)) return entity.position.clone();
  const p = entity.position;
  let heard: Vec3Like | null = null;
  let at = -Infinity;
  for (const s of soundsKept(bot)) {
    if (!s.name.includes("enderman") || now - s.t > HEARD_MS || s.t < at) continue;
    if (Math.hypot(s.position.x - p.x, s.position.y - p.y, s.position.z - p.z) > HEARD_NEAR) continue;
    heard = s.position;
    at = s.t;
  }
  return heard ? new Vec3(heard.x, heard.y, heard.z) : last;
}

/** A fresh sound of it at its place, or its hit just now (pure but for the bot's records). */
export function heardOrHit(bot: Bot, entity: Entity, now = Date.now()): boolean {
  if (recentHits(bot, HIT_KNOWN_MS, now).some((h) => h.id === entity.id)) return true;
  const p = entity.position;
  return soundsKept(bot).some((s) => s.name.includes("enderman") && now - s.t <= HEARD_MS && Math.hypot(s.position.x - p.x, s.position.y - p.y, s.position.z - p.z) <= HEARD_NEAR);
}

/** The cells the feet stand over: the one under the middle and those under the box's corners that hold it. */
function footCells(lookup: BlockLookup, pos: Vec3Like): Vec3[] {
  const y = Math.floor(pos.y + 0.2);
  const cells = new Map<string, Vec3>();
  for (const dx of [0, -0.3, 0.3]) {
    for (const dz of [0, -0.3, 0.3]) {
      const c = new Vec3(Math.floor(pos.x + dx), y, Math.floor(pos.z + dz));
      if ((dx === 0 && dz === 0) || lookup(c.offset(0, -1, 0))?.boundingBox === "block") cells.set(`${c.x},${c.z}`, c);
    }
  }
  return [...cells.values()];
}

/**
 * Why the bot's footing is narrow (a blow or a step aside ends in lava or a drop the health does not outlive), or null:
 * lava beside a cell it stands over, a drop beside of unsafeDrop(health) or more, or the middle over no floor (at an edge
 * already). Pure but for the lookup.
 */
export function narrowFootingAt(lookup: BlockLookup, pos: Vec3Like, health: number): string | null {
  const cells = footCells(lookup, pos);
  const middle = new Vec3(Math.floor(pos.x), Math.floor(pos.y + 0.2), Math.floor(pos.z));
  const deep = unsafeDrop(health);
  for (const c of cells) {
    if (lavaBeside(lookup, c)) return `lava beside the feet at (${c.x}, ${c.y}, ${c.z})`;
    const drop = deepestDropBeside(lookup, c);
    if (drop >= deep) return `a drop of ${drop > 20 ? "20 or more (or onto lava)" : drop} beside the feet at (${c.x}, ${c.y}, ${c.z})`;
  }
  if (fallingFloorKnobs.on) {
    for (const c of cells) {
      const falling = fallingFloorUnder(lookup, c, health);
      if (falling) return falling;
    }
  }
  const under = lookup(middle.offset(0, -1, 0));
  if (under && under.boundingBox !== "block" && cells.length <= 1) return "at an edge: no floor under the middle";
  return null;
}

/**
 * 23a (docs/phases/23a.md): a floor that falls read as a narrow place (fallingFloorUnder); `on` false: the line. `wide`: any
 * floating floor (floatingFloor.ts floatingAt), the owner's word after z23c; false: only one over lava or a deadly drop.
 */
export const fallingFloorKnobs = { on: true, wide: true };

/** 23a: blastFloor.ts weakLayer's resistance read so that only a block that falls is a weak layer. */
const fallsOnly = (name: string): number => (FALLING_BLOCK.test(name) ? 0 : Infinity);

/**
 * 23a (z23c, docs/phases/23a.md): the cell's floor is a floating block that falls (gravel, sand, concrete powder; floatingFloor.ts
 * floatingAt): why, or null. Over lava or fire or a drop the health does not outlive (blastFloor.ts weakLayer, unsafeDrop) said
 * so; over anything else only with fallingFloorKnobs.wide. A floor with a block under it holds. Pure but for the lookup.
 * `wide` false: the first reading alone, whatever the knob (23a2, floatingStep.ts floatingDangerUnder: docs/phases/23a2.md).
 */
export function fallingFloorUnder(lookup: BlockLookup, cell: Vec3, health: number, wide = fallingFloorKnobs.wide): string | null {
  const floor = lookup(cell.offset(0, -1, 0));
  if (!floor || !FALLING_BLOCK.test(floor.name) || !floatingAt(lookup, cell.offset(0, -1, 0))) return null;
  const at = `under the feet at (${cell.x}, ${cell.y}, ${cell.z})`;
  const layer = weakLayer(lookup, fallsOnly, cell.x, cell.y - 1, cell.z, unsafeDrop(health));
  if (!layer) return wide ? `a floor of ${floor.name} with nothing under it to hold it ${at}` : null;
  const below = layer.lava ? `lava ${layer.fall} below` : `a drop of ${layer.fall > DROP_LOOK ? `${DROP_LOOK} or more` : layer.fall}`;
  return `a floor of ${floor.name} over ${below} ${at}`;
}

export function narrowFooting(bot: Bot): string | null {
  if (!bot.entity) return null;
  return narrowFootingAt((p) => bot.blockAt(p), bot.entity.position, bot.health);
}

/**
 * 21d (vineFight.ts vineFooting, vineFightKnobs.footing, docs/phases/21d.md): the fight's own footing: narrowFooting, with a body
 * hanging in climb plants read where their slide lets it down, not "at an edge" for the plants under it (z21b: the fight stood
 * crouched in twisting vines, and on after a push threw it down). The fight's alone: the hunt's and the watch's reads of a narrow
 * place (not to stare there) stay narrowFooting's.
 */
export function fightFooting(bot: Bot): string | null {
  if (!bot.entity) return null;
  if (!vineFightKnobs.footing) return narrowFooting(bot);
  const lookup = (p: Vec3) => bot.blockAt(p);
  const plants = climbPlants();
  const down = vineFooting(lookup, bot.entity.position, bot.entity.onGround, (n) => n !== undefined && plants.includes(n));
  return narrowFootingAt(lookup, down ?? bot.entity.position, bot.health);
}

export interface EndermanFight {
  killed: boolean;
  text: string;
  /** settle1: the enderman fought last (the one asked for, or one at hand it went on with: `aside`). */
  target?: number;
  /** Its swings seen at hand, its blows on the bot (hurt by it), the bot's blows. */
  swings: number;
  hurt: number;
  struck: number;
  /** The fight stood (a narrow place): no step at all. */
  stood: boolean;
}

/** What a fight with an enderman takes besides its id. */
export interface EndermanFightOptions {
  timeoutMs?: number;
  stand?: boolean;
  notComingMs?: number;
  approachWithin?: number;
  rimStep?: boolean;
  /**
   * settle1 (enderAside.ts, the reflexes' fights): while the one fought is out of the sword's reach, another angry at the bot that
   * swung at hand within SWING_WINDOW_MS and is in reach is fought instead, from that swing on (EndermanFight.target says which).
   */
  aside?: boolean;
}

/**
 * The fight with one angry enderman (see the file's head): the shield up until its blow, the sword at once after it,
 * the shield up again; known only by the vanilla rule; no move on a narrow place (sneak held), a short approach on foot
 * on wide ground. Returns whether it died and what happened.
 * 21d (vineFight.ts, vineFightKnobs.leave, the owner's word after z21b): begun in or on climb plants, out of them first
 * (leaveTheVines: the slide down, a step to a stand without plants), and no climb hold through the fight (markVineFight).
 */
export async function fightEnderman(ctx: ActionContext, id: number, options: EndermanFightOptions = {}): Promise<EndermanFight> {
  const unmark = vineFightKnobs.leave ? markVineFight(ctx.bot) : null;
  try {
    const left = await leaveTheVines(ctx, climbPlants(), id);
    const fought = await fightEndermanWhere(ctx, id, options);
    return left ? { ...fought, text: `${left}; ${fought.text}` } : fought;
  } finally {
    unmark?.();
  }
}

async function fightEndermanWhere(ctx: ActionContext, firstId: number, options: EndermanFightOptions): Promise<EndermanFight> {
  const { bot } = ctx;
  const t0 = Date.now();
  const timeoutMs = options.timeoutMs ?? 30_000;
  // settle1 (enderAside.ts, `aside`): the enderman fought now; another at hand that swung while this one was out of reach. The
  // fight's words stay the line's (the model reads them): the switch is told to the trace (noteAside).
  let id = firstId;
  if (options.aside) watchEndermanSwings(bot);
  // anger1: the steps out of its push (rimStep) said after the fight's own words.
  const out = (killed: boolean, text: string): EndermanFight => ({ killed, text: steps.length ? `${text}; ${steps.join("; ")}` : text, swings, hurt, struck, stood, target: id });
  let swings = 0;
  let hurt = 0;
  let struck = 0;
  let theirSwing = 0;
  let ourSwing = 0;
  let inReachSince = 0;
  let outOfReachSince = 0;
  let lastKnown = Date.now();
  let lastPos: Vec3 | null = bot.entities[id]?.position?.clone() ?? null;
  // 13i: with `notComingMs` (the hunt's fights, mc.attack's): out of reach that long with its distance not 1 shorter (it does
  // not come, and the approach on foot gets no nearer: no way, a narrow place, too far) the fight ends.
  const far = options.notComingMs !== undefined ? new ComingWatch(1, options.notComingMs) : null;
  // 13i: the hunt's fights walk to one that does not come from further (APPROACH_WITHIN the defend's own).
  const approachWithin = options.approachWithin ?? APPROACH_WITHIN;
  const narrowAtStart = fightFooting(bot);
  let stood = options.stand === true || narrowAtStart !== null;
  const weapon = chooseWeapon(bot);
  if (weapon) await equipUnlocked(ctx, weapon).catch((error: unknown) => {
    if (ctx.signal.aborted) throw error;
  });
  await readyShield(bot).catch(() => false);
  const onSwing = (e: Entity): void => {
    if (e.id !== id || !bot.entity || !e.position || e.position.distanceTo(bot.entity.position) > 5) return;
    theirSwing = Date.now();
    swings += 1;
  };
  const healthBefore = { v: bot.health };
  const onHealth = (): void => {
    if (bot.health < healthBefore.v - 0.01 && recentHits(bot, 300).some((h) => h.id === id)) hurt += 1;
    healthBefore.v = bot.health;
  };
  bot.on("entitySwingArm", onSwing);
  bot.on("health", onHealth);
  // Up already (raised as it came): kept up, not raised again (a second use starts the shield's 5 ticks anew).
  let raised = bot.usingHeldItem && shieldInOffHand(bot);
  const raise = (): void => {
    if (!raised && shieldInOffHand(bot)) {
      if (!bot.usingHeldItem) bot.activateItem(true);
      raised = true;
    }
  };
  const lower = (): void => {
    if (raised) {
      bot.deactivateItem();
      raised = false;
    }
  };
  const sneakWasOn = bot.getControlState("sneak");
  const usual = bot.pathfinder?.movements;
  let walking = false;
  let follow: InstanceType<typeof goals.GoalFollow> | null = null;
  const stopWalk = (): void => {
    if (!walking) return;
    walking = false;
    bot.pathfinder.setGoal(null);
    if (usual) bot.pathfinder.setMovements(usual);
  };
  // anger1 (angerLeft.ts, tobyclara1 run 16): `rimStep`, the hunt's fight: where the enderman's open blow carries the bot over a
  // deadly edge, 16q's step out of its push (edge.ts stepOutOfThePush, within the step's reach, no walk) before the stand, and
  // again after each of its swings back on the ground (shield.ts's rim guard's moment, fight_close's since 16q). The footing is
  // read anew after a step: on a narrow place the fight stands where the step put it (sneak held), on wide ground it goes on so.
  const steps: string[] = [];
  let guardedSwing = 0;
  const holdStill = (): void => {
    bot.pathfinder?.setGoal(null);
    for (const key of ["forward", "back", "left", "right", "sprint", "jump"] as const) bot.setControlState(key, false);
    bot.setControlState("sneak", true);
  };
  const stepOut = async (): Promise<string> => {
    stopWalk();
    // The shield left up at the step's end (19d2's keepShield, as rimCharge's): lowered there, raised again by the loop, its
    // quarter second began anew, and the enderman's next blow came open (the drill's first fix arm: one open blow a fight).
    const words = await stepOutOfThePush(ctx, { keepShield: true });
    if (!words) return "";
    if (!steps.includes(words)) steps.push(words);
    raised = bot.usingHeldItem && shieldInOffHand(bot);
    stood = options.stand === true || fightFooting(bot) !== null;
    if (stood) holdStill();
    else if (!sneakWasOn) bot.setControlState("sneak", false);
    return words;
  };
  try {
    if (options.rimStep) await stepOut();
    if (stood) holdStill();
    while (Date.now() - t0 < timeoutMs) {
      if (ctx.signal.aborted) throw new ActionError("aborted", String(ctx.signal.reason ?? "aborted"));
      const mob = bot.entities[id];
      if (deathOf(bot, id) || (mob && isDead(bot, mob))) return out(true, `killed it with ${struck} blows, its ${swings} swings met with the shield up (${hurt} of them hurt)${stood ? ", standing on a narrow place" : ""}`);
      if (!mob || mob.isValid === false) return out(false, `it is gone after ${struck} blows`);
      const now = Date.now();
      const known = endermanKnown(bot, mob, now);
      if (known) {
        lastKnown = now;
        // 11v: in the vanilla profile faced where it is seen (or at hand), else where it was heard: not through the rock.
        lastPos = facePoint(bot, mob, lastPos, now) ?? mob.position.clone();
      } else if (now - lastKnown > LOST_MS) {
        return out(false, `out of sight for ${Math.round(LOST_MS / 1000)} s after ${struck} blows: not followed through the rock`);
      }
      const reach = known ? entityInReach(bot, mob) : null;
      // settle1 (enderAside.ts asideSwinger): this one out of the sword's reach, another angry at the bot that swung at hand within
      // the window and is in reach: that one is fought from its swing on (cm4gc-02: 7 s of the defend with no blow while #19241's
      // swings met the shield and #19171 stood out of reach).
      if (options.aside && reach?.ok !== true) {
        const other = asideSwinger(false, asideOthers(bot, id, (e) => entityInReach(bot, e).ok, (e) => endermanKnown(bot, e, now)), now, SWING_WINDOW_MS);
        const next = other === null ? undefined : bot.entities[other];
        if (next?.position) {
          noteAside(bot, "defend", next.id, id, mob, now);
          id = next.id;
          theirSwing = lastSwingOf(bot, next.id);
          inReachSince = 0;
          outOfReachSince = 0;
          lastKnown = now;
          lastPos = next.position.clone();
          far?.reset();
          continue;
        }
      }
      if (reach?.ok) {
        outOfReachSince = 0;
        inReachSince ||= now;
        far?.reset();
      } else {
        inReachSince = 0;
        outOfReachSince ||= now;
        if (far) {
          const d = mob.position.distanceTo(bot.entity.position);
          if (far.stalled(d, now)) {
            return out(false, `out of reach ${Math.round(d)} off for ${Math.round((now - outOfReachSince) / 1000)} s after ${struck} blows, neither coming nor got to${stood ? " (a narrow place: no step)" : d > approachWithin ? ` (beyond the ${approachWithin} it is walked to)` : walking ? " (the walk to it gets no nearer)" : ""}`);
          }
        }
      }
      // anger1: after its swing, back on the ground (from RIM_STEP_AFTER_MS to RIM_STEP_WITHIN_MS after it): out of its push.
      if (options.rimStep && theirSwing > guardedSwing && now - theirSwing >= RIM_STEP_AFTER_MS && now - theirSwing < RIM_STEP_WITHIN_MS && bot.entity.onGround) {
        guardedSwing = theirSwing;
        if (await stepOut()) continue;
      }
      // 28a (heldShield.ts, docs/phases/28a.md): a blow at it that nm1's crosshair holds (a mob to spare before it, no part of it
      // free) is not tried: no lower, no jump, no count; the shield up and faced toward the endermen that strike, until it is free.
      const held = heldGuard(bot, mob, reach?.ok === true, now);
      // Facing it by its feet (the shield blocks what comes from the front; its eyes are not looked into): where it was
      // last known while it is out of sight. 14a: not while the approach walks (the walk's look is the walk's).
      if (held) await bot.lookAt(held.face, true);
      else if (lastPos && facesItNow(walking, reach?.ok === true)) await bot.lookAt(lastPos.offset(0, 0.3, 0), true);
      const window = now - theirSwing < SWING_WINDOW_MS || (inReachSince > 0 && now - Math.max(inReachSince, theirSwing) > QUIET_STRIKE_MS) || !shieldInOffHand(bot);
      const due = reach?.ok === true && window && now - ourSwing >= OUR_COOLDOWN_MS;
      if (held) {
        letGoOfJump(bot);
        if (now - ourSwing > RAISE_AFTER_MS) raise();
        noteGuard(bot, mob, held, due, now);
      } else if (due) {
        stopWalk();
        lower();
        // 10u: the sword back in the hand first (the meal reflex beside a fight leaves the food there: the A/B's gather rep, 13 s
        // of a hunt's fight with sweet berries in the hand, 4 blows taken, the enderman alive).
        if (weapon && bot.heldItem?.name !== weapon) {
          await equipUnlocked(ctx, weapon).catch((error: unknown) => {
            if (ctx.signal.aborted) throw error;
          });
          await sleep(ctx, 50);
          continue;
        }
        provoke(bot, mob);
        const asked = Date.now();
        if (strike(bot, mob)) {
          ourSwing = Date.now();
          // 28a2 (neutralSwing.ts blowLanded): a blow that went to the one in front, hostile to the bot, is no blow at this one.
          if (blowLanded(bot, mob.id, asked)) struck += 1;
        }
      } else if (now - ourSwing > RAISE_AFTER_MS) {
        raise();
      }
      // On wide ground, one that stays out of reach while known is stepped toward on foot; never off onto a narrow place.
      if (!stood && known && !reach?.ok && outOfReachSince && now - outOfReachSince > APPROACH_AFTER_MS && mob.position.distanceTo(bot.entity.position) <= approachWithin && !narrowFooting(bot)) {
        if (!walking && usual) {
          walking = true;
          bot.pathfinder.setMovements(onFootMovements(usual));
          follow = new goals.GoalFollow(mob, 2);
          bot.pathfinder.setGoal(follow, true);
        } else if (walking && follow && refollowNow(follow, bot.entity.position.floored(), mob.position.floored())) {
          // old4b: reached out of reach (it stepped back as the bot came): followed anew from where it stands now.
          follow = new goals.GoalFollow(mob, 2);
          bot.pathfinder.setGoal(follow, true);
        }
      } else stopWalk();
      if (walking && fightFooting(bot)) stopWalk();
      await sleep(ctx, 50);
    }
    return out(false, `it still lives after ${Math.round(timeoutMs / 1000)} s and ${struck} blows`);
  } finally {
    bot.removeListener("entitySwingArm", onSwing);
    bot.removeListener("health", onHealth);
    stopWalk();
    lower();
    if (stood && !sneakWasOn) bot.setControlState("sneak", false);
  }
}

// ---- the pearls picked up ------------------------------------------------------------------------------------

/** A MUST_PICK drop lying is looked for this far from the bot. */
export const MUST_LOOK = 16;
/** The hunt waits for the pickup at most this long. */
export const MUST_PICKUP_MS = 25_000;

/** The MUST_PICK items lying within `radius` of `around` (default the bot) that the profile perceives, nearest first. */
export function mustDropsNear(bot: Bot, around?: Vec3Like, radius = MUST_LOOK): Array<{ id: number; name: string; position: Vec3 }> {
  if (!bot.entity) return [];
  const at = around ? new Vec3(around.x, around.y, around.z) : bot.entity.position;
  const thrown = thrownByBody(bot);
  const vanilla = inSightOnly(perceptionOf(bot));
  const out: Array<{ id: number; name: string; position: Vec3 }> = [];
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "item" || !e.position || thrown.has(e.id)) continue;
    if (e.position.distanceTo(at) > radius || e.position.distanceTo(bot.entity.position) > MUST_LOOK) continue;
    const stack = droppedStack(e);
    if (!stack || !mustPick(stack.name)) continue;
    if (vanilla && e.position.distanceTo(bot.entity.position) > 4 && !entityInSight(bot, e)) continue;
    out.push({ id: e.id, name: stack.name, position: e.position.clone() });
  }
  return out.sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position));
}

export interface MustPickup {
  /** What came into the inventory, by item. */
  picked: Record<string, number>;
  /** What still lies, and why. */
  left: Array<{ id: number; name: string; at: Vec3Like; why: string }>;
  /** The room made for them, in words. */
  room: string[];
}

function countOf(bot: Bot, name: string): number {
  return bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
}

/**
 * Picks up the MUST_PICK drops lying near `around` (default the bot): room made for each that has no slot (roomForDrop:
 * the model's word, else the body's own throw; asked again while the moment is not safe), then the walk onto it
 * (pickUpNewDrops with every other item known, so it goes for that one). Waits up to `timeoutMs`. Throws only when the
 * context is stopped.
 */
export async function pickUpMustDrops(ctx: ActionContext, around?: Vec3Like, options: { radius?: number; timeoutMs?: number } = {}): Promise<MustPickup> {
  const { bot } = ctx;
  const deadline = Date.now() + (options.timeoutMs ?? MUST_PICKUP_MS);
  const result: MustPickup = { picked: {}, left: [], room: [] };
  const gaveUp = new Map<number, string>();
  while (Date.now() < deadline) {
    if (ctx.signal.aborted) throw new ActionError("aborted", String(ctx.signal.reason ?? "aborted"));
    const drop = mustDropsNear(bot, around, options.radius).find((d) => !gaveUp.has(d.id));
    if (!drop) break;
    if (!roomForItem(bot, drop.name)) {
      const room = await roomForDrop(ctx, drop.name, drop.position);
      if (room.made) result.room.push(room.made.thrown.length ? `${room.made.thrown.map((t) => `${t.count} ${t.item}`).join(", ")} out (${room.made.reason.slice(0, 120)})` : `none: ${room.made.skipped ?? "?"}`);
      if (!room.fits) {
        // Not safe a moment to throw, or a request under way: asked again shortly, while the time lasts.
        await sleep(ctx, 700);
        continue;
      }
    }
    const before = countOf(bot, drop.name);
    const known = itemEntityIds(bot);
    known.delete(drop.id);
    try {
      await pickUpNewDrops(ctx, drop.position, known);
    } catch (error) {
      if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    }
    const gained = countOf(bot, drop.name) - before;
    if (gained > 0) result.picked[drop.name] = (result.picked[drop.name] ?? 0) + gained;
    if (bot.entities[drop.id]) gaveUp.set(drop.id, gained > 0 ? "part picked up" : "not reached");
  }
  for (const d of mustDropsNear(bot, around, options.radius)) {
    result.left.push({ id: d.id, name: d.name, at: { x: Math.round(d.position.x * 10) / 10, y: Math.round(d.position.y * 10) / 10, z: Math.round(d.position.z * 10) / 10 }, why: gaveUp.get(d.id) ?? (roomForItem(bot, d.name) ? "the time ran out" : "no slot for it") });
  }
  // 10l2: for the trace and the tests: what was picked up, the room asked for it, what was left and why.
  try {
    (bot.emit as (event: string, data: unknown) => boolean)("must_pickup", { picked: result.picked, room: result.room, left: result.left });
  } catch {
    // a listener's trouble is not the pickup's
  }
  return result;
}


/** A pickup in a few words for a fight's or a hunt's line. */
export function mustWords(p: MustPickup): string {
  const got = Object.entries(p.picked).map(([n, c]) => `${c} ${n}`).join(", ");
  const left = p.left.map((l) => `${l.name} at (${l.at.x}, ${l.at.y}, ${l.at.z}) left: ${l.why}`).join("; ");
  return [got ? `picked up ${got}` : "", p.room.length ? `room: ${p.room.join("; ")}` : "", left].filter(Boolean).join("; ");
}

/** Runs `goal` on foot (no block placed: onFootMovements), the usual movements back after. */
export async function onFoot(ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string): Promise<void> {
  const usual = ctx.bot.pathfinder.movements;
  ctx.bot.pathfinder.setMovements(onFootMovements(usual));
  try {
    await runGoal(ctx, goal, timeoutMs, what);
  } finally {
    ctx.bot.pathfinder.setMovements(usual);
  }
}
