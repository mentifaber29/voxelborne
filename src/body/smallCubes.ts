import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { sleep, type ActionContext } from "./context";
import type { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { chooseWeapon } from "./combat";
import { cubeSize, cubesNear, touchRadius } from "./cubeFight";
import { stepMarksOf, taskStepOf } from "./oreSearch";
import { pushCarriesOver } from "./fightEdge";
import { equipUnlocked } from "./items";
import { shieldInOffHand } from "./shield";
import { afterArmour } from "./spiderPair";
import { deathOf, isDead, lastAttacker } from "./threats";
import { entityInReach } from "./vanilla";

// ---- 12o, the owner's word (2026-11-27, z11j-s4) ------------------------------------------------------------------
// "the very small magma cubes ... he should simply ignore when he is not looking for magma cubes on purpose, so not kill
// every one, the big and medium ones yes, in melee, since they do damage." In z11j-s4's basalt delta the reflexes
// cut the fortress search 31 times for magma cubes (10 of them for a small one), and the model went back to the
// overworld twice "for a safer Nether entry". The smallest magma cubes (size 1: one hit of anything kills one, they drop
// no magma cream) are let be by the reflexes: no fight_cubes, no defend, no chase. One that strikes the bot is struck
// once where it stands (beside a program, the program goes on: reflexes.ts swatSmallCube), as a player swats it and
// walks on. Medium and big ones are fought in melee as before (cubeFight.ts). A plan step that names magma cream or
// magma cubes (the cubes wanted) keeps the old rule: every cube fought.

// ---- 17i, the owner's word (2026-12-02, z17g-s8; docs/phases/17i.md) --------------------------------------------------
// "kill small magma cubes from 3 on with the sword." z17g-s8 (187.0 min, the Nether, full iron, a shield, an iron sword):
// fight_cubes killed a big cube and its five medium splits in 21 s with no hit taken and let their twelve small splits be
// ("none left within 8 (12 small let be)"); about a dozen small cubes then struck the bot 17 times in 27 s, 1.1 a blow, 20 to
// 0. No flight counts a small cube (5r: it weighs nothing), the swats struck with what the hand held (three with a melon slice:
// its 1 against the cube's armour 3 is 0.9, under the cube's 1 health, and those cubes struck again), and a meal begun each tick
// was cut at the next by a small cube in reach. Now three or more small cubes about the bot (smallSwarmKnobs.from, within
// SWARM_RADIUS of its feet) are not let be: fight_cubes kills them with the sword as it kills the medium and big ones (one hit
// each: the iron sword at the fight's 250 ms is 6 x 0.35 = 2.1, 1.9 through the armour), and once a fight has met such a swarm
// it lets no small cube about the bot be to its end, the last one or two too (on z17g-s8's place a swarm counted afresh each tick
// ended the fight with two about and the rest near, which struck again: 6 blows); small ones further off than SWARM_RADIUS are
// not waited for (every small one in the fight's 8 kept it standing 6 to 28 s for the last ones out of its reach). Fewer than
// three about: 12o's rule as before. smallSwarmKnobs.on off: the line's 12o.

// ---- 17i2, the owner's answers to 17i (2026-12-02, z17g-s8; docs/phases/17i2.md) ---------------------------------------------
// "small cubes should not interrupt eating." "only to the sword when the cube does not die with the current one." In
// z17g-s8 11 meals were begun in 9 s beside the model's goTo and none eaten: each was cut at the next tick by a small cube in
// reach (reflexes.ts mealCut: "the meal stopped: magma_cube 1.5 blocks away, in reach") or by its blow, and each left the melon
// slice in the hand; the swats then struck with it (its 1 through the cube's armour 3 is 0.9, under the cube's 1 health) and
// those cubes struck again. Now (letBeKnobs.meal) a small cube 12o lets be (the cubes not wanted, its blow's push over no deadly
// edge, fewer than three about: 17i's swarm is fought and cuts a meal as before) neither cuts a meal (its reach, its blow,
// answer_hit's count of its blows) nor keeps one from beginning (the meal's wait after a mob's blow); and (letBeKnobs.sword) a
// swat strikes with the item in hand only where that kills a small cube at the charge it has (swatKills: vanilla's hit through
// the armour), else it takes the best weapon carried first (combat.ts chooseWeapon), waits the server's tick that arms it and the
// charge that weapon needs (armWaitMs: 0.1 s for an iron sword), and strikes then (swatWith); answer_hit's strike once
// (swatOnce) the same.

// ---- cube1 (tobyclara2 run 20; docs/phases/cube1.md): the swat before the step off the magma ---------------------------------
// run 20 (the Nether, full iron, an iron sword): a small cube on a ledge one up struck the bot at its stand beside a magma block
// in a nook walled on three sides; each blow pushed it onto the magma, out of the cube's touch and within the sword's reach
// (2.5 from the eyes, the cube in sight). The swat came at the blow ("in the air": the push lifts the bot), and at the landing
// off_magma came first in the tick: its walk led back to the stand, the only cell off the magma there, into the cube's touch,
// the reaction and its half second of quiet kept the swat away, and the next blow came a quarter second after the walk. Ten
// times in 11 s, 20 to 0, the cube never struck. Now (swatFirstKnobs.on) off_magma does not begin while the swat of the small
// cube that struck the bot comes now or is under way (swatFirst): 25b's hold (magmaFight.ts magmaFightHold, FIGHT_WAIT_MS at
// most from its first tick), so the tick goes on to the swat, and off_magma walks off once the cube is dead or the swat cannot
// be. A walk off already under way goes on (no cut); a cube out of reach, a busy hand, a fight: off_magma as before.

/** A plan step about magma cream or magma cubes: the cubes are what the bot is after. */
const CUBES_WANTED = /\bmagma[\s_-]*(cream|cubes?)\b/i;

/** Whether the plan's current step (its title) is after magma cream or magma cubes. Pure. */
export function cubesWanted(step: string | null | undefined): boolean {
  return !!step && CUBES_WANTED.test(step);
}

/**
 * rt5: whether the bot's current plan step is after magma cubes: a model's word where the step router gave one
 * (oreSearch.ts stepMarksOf, in any language), else the title's words above.
 */
export function stepWantsCubes(bot: Bot): boolean {
  const marks = stepMarksOf(bot);
  return marks ? marks.cubes : cubesWanted(taskStepOf(bot));
}

/** Whether a magma cube is the smallest kind (size 1). */
export function smallMagmaCube(entity: { name?: string; metadata?: unknown[] } | undefined): boolean {
  return !!entity && entity.name === "magma_cube" && cubeSize(entity) <= 1;
}

/** Whether the reflexes let this mob be: a small magma cube while the cubes are not wanted. Pure. */
export function cubeLetBe(entity: { name?: string; metadata?: unknown[] } | undefined, wanted: boolean): boolean {
  return !wanted && smallMagmaCube(entity);
}

/**
 * The measure (12o, smallCube12o.itest "measure", server 2, easy): a small cube's blow takes 1.1 in full iron (2.5 bare) and
 * pushes the bot 1.4 blocks (1.36 to 1.58), as any mob's blow does. So one is let be only where that push does not carry the
 * bot over a deadly edge (lava, fire, a drop the health does not outlive: fightEdge.ts pushCarriesOver): this far along its way.
 */
export const SMALL_PUSH_KEEP = 2;
/** A small cube nearer than its touch and this much (the reflex's own CUBE_FIGHT_FROM) is at hand for the rim's rule. */
const AT_HAND_PAST_TOUCH = 2;

/**
 * Whether a small cube at hand (within its touch and 2, 1.6 up or down) would push the bot over a deadly edge with its blow:
 * then it is not let be (the cube fight's steps keep off the lava and the edges, 5x). Pure.
 */
export function smallCubeAtRim(blockAt: (p: Vec3) => { name: string; boundingBox: string } | null, feet: Vec3Like, cube: Vec3Like, health: number): boolean {
  const across = Math.hypot(feet.x - cube.x, feet.z - cube.z);
  if (across > touchRadius(1) + AT_HAND_PAST_TOUCH || Math.abs(feet.y - cube.y) > 1.6) return false;
  return pushCarriesOver(blockAt, feet, { x: feet.x - cube.x, z: feet.z - cube.z }, health, SMALL_PUSH_KEEP);
}

/** A small cube's blow is answered within this long of it (its i-frames are half a second: the next blow comes no sooner). */
export const SWAT_WITHIN_MS = 1500;
/** One swat at a cube at most this often (a hit with no charge from a pickaxe or the fist may not kill it). */
export const SWAT_AGAIN_MS = 600;

/** 17i, the owner's word: from this many small cubes about the bot on they are fought with the sword (`on` false: the line's 12o). */
export const smallSwarmKnobs = { on: true, from: 3 };

/**
 * 17i: a small cube about the bot is within this of its feet (3D, as the reflexes' distances): its touch and AT_HAND_PAST_TOUCH,
 * the reach the reflex starts the cube fight at (5x CUBE_FIGHT_FROM: "near enough to leap at the bot"), 3.4. In z17g-s8 the
 * cubes struck from 1.0 to 2.4 off; a small cube's leap carries it a block or two at a time.
 */
export const SWARM_RADIUS = touchRadius(1) + AT_HAND_PAST_TOUCH;

/** 17i: whether `cube` is a small magma cube about the bot standing at `feet` (within SWARM_RADIUS). Pure. */
export function smallCubeAbout(feet: Vec3Like, cube: { name?: string; metadata?: unknown[]; position?: Vec3Like } | undefined): boolean {
  if (!cube?.position || !smallMagmaCube(cube)) return false;
  return Math.hypot(cube.position.x - feet.x, cube.position.y - feet.y, cube.position.z - feet.z) <= SWARM_RADIUS;
}

/** 17i: whether `count` small cubes about the bot are fought, not let be: smallSwarmKnobs.from or more, the knob on. Pure. */
export function swarmFought(count: number): boolean {
  return smallSwarmKnobs.on && count >= smallSwarmKnobs.from;
}

/** 17i: the fight asks for each cube every tick; the swarm about it is read once in this long. */
const SWARM_READ_MS = 40;

/**
 * The reflex's cube fight's `letBe` (cubeFight.ts): a small magma cube that has not struck the bot within SWAT_WITHIN_MS and
 * whose blow would not push the bot over a deadly edge (smallCubeAtRim), read live through the fight; null when the cubes
 * are wanted (every one fought). 17i: none about the bot (smallCubeAbout) from the moment three or more small cubes the fight
 * sees (`seen`: cubeFight.ts cubesNear, in reach or in sight) are about it (swarmFought) to the fight's end (the predicate is the
 * fight's own); those further off as before.
 */
export function fightLetsBe(bot: Bot, wanted: boolean, seen: (bot: Bot) => Entity[] = (b) => cubesNear(b, SWARM_RADIUS)): ((cube: Entity) => boolean) | null {
  if (wanted) return null;
  let readAt = -Infinity;
  let swarm = false;
  const swarmNow = (): boolean => {
    if (!smallSwarmKnobs.on || !bot.entity) return false;
    if (swarm) return true;
    const now = Date.now();
    if (now - readAt >= SWARM_READ_MS) {
      readAt = now;
      const feet = bot.entity.position;
      swarm = swarmFought(seen(bot).filter((c) => smallCubeAbout(feet, c)).length);
    }
    return swarm;
  };
  return (cube) => {
    if (!smallMagmaCube(cube)) return false;
    if (swarmNow() && bot.entity && smallCubeAbout(bot.entity.position, cube)) return false;
    const hit = lastAttacker(bot);
    if (hit && hit.id === cube.id && Date.now() - hit.t <= SWAT_WITHIN_MS) return false;
    return !(bot.entity && cube.position && typeof bot.blockAt === "function" && smallCubeAtRim((p) => bot.blockAt(p) as { name: string; boundingBox: string } | null, bot.entity.position, cube.position, bot.health));
  };
}

export interface SwatState {
  /** The last mob the server named for a hit on the bot, and when (threats.ts lastAttacker). */
  hitBy: { id: number; t: number } | null;
  now: number;
  /** That mob as the client knows it now (undefined: gone). */
  cube: { name?: string; metadata?: unknown[] } | undefined;
  dead: boolean;
  wanted: boolean;
  /** Its box within the sword's reach and in sight (vanilla.ts entityInReach). */
  inReach: boolean;
  /** A fight of the program's or a reflex's holds the bot (its own cubes are its business). */
  fighting: boolean;
  /** The hand is busy: a block placed or dug, a meal, a bow drawn, the shield up for a shot. */
  handBusy: boolean;
  /** A neutral beside it the sword's sweep would hit (a zombified piglin: never angered for a cube). */
  sweepsANeutral: boolean;
  /** The bot off the ground (a jump, a fall): the turn would steer its walk's keys there (a gap over lava). */
  airborne: boolean;
  /** When this cube was swatted last (0: never). */
  lastSwat: number;
}

/** Whether the small cube that struck the bot is struck once now, or why not (null: yes). Pure, for the tests. */
export function swatWhyNot(s: SwatState): string | null {
  if (!s.hitBy || s.now - s.hitBy.t > SWAT_WITHIN_MS) return "no blow lately";
  if (!s.cube || s.dead) return "gone";
  if (!cubeLetBe(s.cube, s.wanted)) return "not a small cube let be";
  if (s.fighting) return "a fight holds the bot";
  if (s.handBusy) return "the hand is busy";
  if (s.airborne) return "in the air";
  if (!s.inReach) return "out of reach";
  if (s.sweepsANeutral) return "a neutral in the sweep";
  if (s.now - s.lastSwat < SWAT_AGAIN_MS) return "swatted just now";
  return null;
}

/** cube1 (docs/phases/cube1.md): off_magma waits for the swat of the small cube that struck the bot (swatFirst); off: the line. */
export const swatFirstKnobs = { on: true };

/**
 * cube1: whether off_magma waits for the swat of the small cube that struck the bot (pure, for the tests): the knob on, and the
 * swat comes now (swatWhyNot null: the tick goes on to it) or is under way (the cube swatted within SWAT_AGAIN_MS, alive, and the
 * swat's hand still at it or its death not seen yet: "the hand is busy", "swatted just now"). Not for a cube out of reach, in the
 * air, a fight, a hand busy with anything else: off_magma as before.
 */
export function swatFirst(s: SwatState): boolean {
  if (!swatFirstKnobs.on) return false;
  const why = swatWhyNot(s);
  if (why === null) return true;
  const underWay = s.lastSwat > 0 && s.now - s.lastSwat < SWAT_AGAIN_MS;
  return underWay && (why === "the hand is busy" || why === "swatted just now");
}

/**
 * 17i2, the owner's answers: a small cube let be cuts no meal under way (`meal`: its reach, its blow, answer_hit's count of its
 * blows); the swat takes the sword where the hand would not kill (`sword`). Off: 17i's line. `start`: its blow does not hold the
 * next meal back either (MEAL_AFTER_HIT_MS) — off: measured worse (docs/phases/17i2.md: the meals came one after the other while
 * a cube struck, every blow in a meal or in the quiet second after it, none swatted; 8 and 9 blows, health 4), so a fresh blow
 * holds the next meal 3 s as before and the swat (the sword) answers it first.
 */
export const letBeKnobs = { meal: true, sword: true, start: false };

/** 17i2: a small magma cube's health (size 1: 1) and armour (the game's, for a magma cube: 3 a size). */
export const SMALL_CUBE_HEALTH = 1;
export const SMALL_CUBE_ARMOUR = 3;

const TIER_BONUS: Readonly<Record<string, number>> = { wooden: 0, golden: 0, stone: 1, copper: 1, iron: 2, diamond: 3, netherite: 4 };
/** An axe's hit and its attacks a second by tier (vanilla 1.21.11, the player's 1 with it). */
const AXES: Readonly<Record<string, readonly [number, number]>> = { wooden: [7, 0.8], golden: [7, 1], stone: [9, 0.8], copper: [9, 0.8], iron: [9, 0.9], diamond: [9, 1], netherite: [10, 1] };

/**
 * 17i2: an item's hit at full charge and its attacks a second (vanilla 1.21.11's attack_damage with the player's 1, its
 * attack_speed): a sword 4 and the tier's bonus (wooden and golden 0, stone and copper 1, iron 2, diamond 3, netherite 4) at 1.6,
 * a pickaxe 2 and the bonus at 1.2, a shovel 2.5 and the bonus at 1, an axe 7 to 10, a trident 9, a mace 6; anything else (the
 * hand, a melon slice, a block, a hoe) 1 at 4. Pure.
 */
export function handHit(item: string | null | undefined): { damage: number; speed: number } {
  const m = item ? /^(wooden|golden|stone|copper|iron|diamond|netherite)_(sword|pickaxe|shovel|axe)$/.exec(item) : null;
  if (m) {
    const bonus = TIER_BONUS[m[1]];
    if (m[2] === "sword") return { damage: 4 + bonus, speed: 1.6 };
    if (m[2] === "pickaxe") return { damage: 2 + bonus, speed: 1.2 };
    if (m[2] === "shovel") return { damage: 2.5 + bonus, speed: 1 };
    const [damage, speed] = AXES[m[1]];
    return { damage, speed };
  }
  if (item === "trident") return { damage: 9, speed: 1.1 };
  if (item === "mace") return { damage: 6, speed: 0.6 };
  return { damage: 1, speed: 4 };
}

/**
 * 17i2: what one hit of `item` takes off a small cube `ticks` after the hand was armed or last struck (the game's attack: the
 * hit times 0.2 + 0.8 c x c, c the charge (ticks + 0.5) / (20 / speed) up to 1; the armour rule through the cube's armour 3). 17i's
 * `hand` measure: a melon slice never kills (0.9), a stone pickaxe at full charge (2.8) but not a tick after the swap (0.6 to
 * 0.7), an iron sword at either (1.1 and 5.8). Pure.
 */
export function smallCubeHit(item: string | null | undefined, ticks: number): number {
  const { damage, speed } = handHit(item);
  const charge = Math.min(1, Math.max(0, (ticks + 0.5) / (20 / speed)));
  return afterArmour(damage * (0.2 + 0.8 * charge * charge), SMALL_CUBE_ARMOUR);
}

/** 17i2: whether one hit of `item` kills a small cube `ticks` after the hand was armed or last struck. Pure. */
export function swatKills(item: string | null | undefined, ticks: number): boolean {
  return smallCubeHit(item, ticks) >= SMALL_CUBE_HEALTH;
}

/** 17i2: the ticks after its arming `item` needs to kill a small cube with one hit (0: at once); null: never (the hand, a melon slice). Pure. */
export function ticksToKill(item: string | null | undefined): number | null {
  const full = Math.ceil(20 / handHit(item).speed);
  for (let t = 0; t <= full; t++) if (swatKills(item, t)) return t;
  return null;
}

/**
 * 17i2, the owner's word ("small cubes should not interrupt eating"; letBeKnobs.meal): whether the mob `cube` neither cuts a
 * meal nor keeps one from beginning (its reach, its blows): a small magma cube 12o lets be (the cubes not `wanted`, its blow's
 * push over no deadly edge: not `atRim`, smallCubeAtRim) while fewer than three small ones are about the bot (`swarm`, counted as
 * 17i's: swarmFought; a swarm is fought, and cuts a meal as before); `cube` undefined (gone): one the swat struck (`swatted`,
 * only small cubes are). False with the knob off (the line's). Pure.
 */
export function cubeCutsNoMeal(cube: { name?: string; metadata?: unknown[] } | undefined, s: { wanted: boolean; swarm: number; atRim: boolean; swatted: boolean }): boolean {
  if (!letBeKnobs.meal || s.wanted || swarmFought(s.swarm)) return false;
  if (!cube) return s.swatted;
  return cubeLetBe(cube, false) && !s.atRim;
}

/** 17i2: the hand's charge is counted this many ticks short of the client's clock (the server's own tick, the packets' way). */
export const CHARGE_MARGIN_TICKS = 1;

/** 17i2: the whole ticks of charge `ms` after the hand was armed or last struck, CHARGE_MARGIN_TICKS short. Pure. */
export function chargedTicks(ms: number): number {
  return Math.max(0, Math.floor(ms / 50) - CHARGE_MARGIN_TICKS);
}

/**
 * 17i2: a weapon swapped into the hand is armed at the server's next tick (the player's tick there: its attack damage and the charge's reset
 * come with that tick; a strike within the same tick is the old item's), so a strike waits this long after the swap at least.
 */
export const ARM_SETTLE_MS = 100;

/** 17i2: how long after the swap a strike with `weapon` waits to kill a small cube: ARM_SETTLE_MS and the charge it needs. Pure. */
export function armWaitMs(weapon: string): number {
  return ARM_SETTLE_MS + 50 * (ticksToKill(weapon) ?? 0);
}

/**
 * 17i2, the owner's word ("only to the sword when the cube does not die with the current one"): the weapon a swat takes first,
 * `best` (combat.ts chooseWeapon), when `held` would not kill a small cube at the charge it has (`chargedMs` since it came into
 * the hand or last struck); null: the strike with what is in hand (it kills, no weapon carried, the best one in hand already,
 * the knob off: the line's). Pure.
 */
export function swatWeapon(held: string | null | undefined, chargedMs: number, best: string | null): string | null {
  if (!letBeKnobs.sword || !best || best === held) return null;
  return swatKills(held, chargedTicks(chargedMs)) ? null : best;
}

/** 17i2: per bot, the kind of item in hand and since when (the start of its charge), and the swat's last strike. */
const handWatch = new WeakMap<Bot, { name: string | null; since: number; struck: number }>();

/**
 * 17i2: the hand's charge watched from now on (once per bot): a new kind of item in the hand starts it again (the server's
 * player tick resets it when the item is not the same; a count or a wear does not), and so does a strike of the swat's.
 */
export function watchHand(bot: Bot): void {
  if (handWatch.has(bot) || typeof (bot as { on?: unknown }).on !== "function") return;
  const w = { name: bot.heldItem?.name ?? null, since: Date.now(), struck: 0 };
  handWatch.set(bot, w);
  bot.on("heldItemChanged", (item) => {
    const name = item?.name ?? null;
    if (name !== w.name) {
      w.name = name;
      w.since = Date.now();
    }
  });
}

/** 17i2: a strike of the swat's (the charge starts again). */
export function noteStrike(bot: Bot): void {
  const w = handWatch.get(bot);
  if (w) w.struck = Date.now();
}

/** 17i2: how long the item in hand has been charging (since it came into the hand or the swat's last strike); 0 when not watched. */
export function msCharged(bot: Bot, now = Date.now()): number {
  const w = handWatch.get(bot);
  if (!w || w.name !== (bot.heldItem?.name ?? null)) return 0;
  return Math.max(0, now - Math.max(w.since, w.struck));
}

/** 17i2: the swat with a weapon taken first waits for the ground this long at most (a blow's push lifts the bot). */
const SWAT_ARMED_MS = 1000;

/**
 * 17i2: the swat with `weapon` taken first (swatWeapon): into the hand, the arming's tick and the charge it needs waited for
 * (armWaitMs) and the ground (SWAT_ARMED_MS at most), then the cube struck once if it is there and in reach, turned to (12o's
 * swat). Under the hand (the caller's hold). Whether it struck, and its words.
 */
export async function swatWith(ctx: ActionContext, id: number, weapon: string): Promise<{ struck: boolean; text: string }> {
  const { bot } = ctx;
  const was = bot.heldItem?.name ?? "the hand";
  const why = `taken for it: ${was} would not kill it`;
  const until = Date.now() + SWAT_ARMED_MS;
  await equipUnlocked(ctx, weapon);
  const armed = Date.now() + armWaitMs(weapon);
  while (!ctx.signal.aborted && (Date.now() < armed || (!bot.entity?.onGround && Date.now() < until))) await sleep(ctx, 25);
  const cube = bot.entities[id];
  if (!cube || isDead(bot, cube) || deathOf(bot, id)) return { struck: false, text: `not struck, it is gone (${weapon} ${why})` };
  if (!bot.entity?.onGround) return { struck: false, text: `not struck, in the air (${weapon} ${why})` };
  const reach = entityInReach(bot, cube);
  if (!reach.ok) return { struck: false, text: `not struck, out of reach (${weapon} ${why})` };
  if (shieldInOffHand(bot) && bot.usingHeldItem) bot.deactivateItem();
  await bot.lookAt(reach.point, true).catch(() => undefined);
  bot.attack(cube);
  noteStrike(bot);
  return { struck: true, text: `struck once with ${weapon} (${why})` };
}

/** How long the strike once waits for the cube to come into reach (it is not gone after). */
const SWAT_ONCE_MS = 3000;

/**
 * 12o: the strike once as a reaction (answer_hit's for a small cube whose blows the swat beside could not answer): the
 * cube struck once it is in reach, turned to; no step after it. Ends when it is dead, or after SWAT_ONCE_MS.
 */
export async function swatOnce(ctx: ActionContext, id: number): Promise<string> {
  const { bot } = ctx;
  const until = Date.now() + SWAT_ONCE_MS;
  let swings = 0;
  let last = 0;
  while (Date.now() < until && !ctx.signal.aborted) {
    const cube = bot.entities[id];
    if (!cube || isDead(bot, cube) || deathOf(bot, id)) return swings > 0 ? `struck it ${swings === 1 ? "once" : `${swings} times`}: dead` : "it is gone";
    const reach = entityInReach(bot, cube);
    if (reach.ok && Date.now() - last >= SWAT_AGAIN_MS) {
      // 17i2 (letBeKnobs.sword): the item in hand that would not kill it gives way to the best weapon first.
      const weapon = swatWeapon(bot.heldItem?.name, msCharged(bot), chooseWeapon(bot));
      if (weapon) {
        const r = await ctx.hand.run(() => swatWith(ctx, id, weapon), { signal: ctx.signal, ms: 1000, what: "the swat" }).catch(() => ({ struck: false, text: "" }));
        if (r.struck) swings += 1;
        last = Date.now();
        continue;
      }
      if (shieldInOffHand(bot) && bot.usingHeldItem) bot.deactivateItem();
      await bot.lookAt(reach.point, true).catch(() => undefined);
      bot.attack(cube);
      noteStrike(bot);
      swings += 1;
      last = Date.now();
    }
    await sleep(ctx, 50);
  }
  const cube = bot.entities[id];
  const dead = !cube || isDead(bot, cube) || !!deathOf(bot, id);
  return swings === 0 ? "it stayed out of reach: let be" : `struck it ${swings === 1 ? "once" : `${swings} times`}${dead ? ": dead" : ", still alive: let be"}`;
}
