import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { countInventory } from "../core/worldState";
import { sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { ActionError } from "./errors";
import { isFusing } from "./creeper";
import { equipUnlocked, gained, inventoryCount } from "./items";
import { eyePosition, roundPos, stopNavigation } from "./nav";
import { carriesBow, clearShot, destroyedByAHit, holdsBowAndArrows, maxShotDistance, neutralInLine, shoot, shootOnce, type ShootOptions, type ShootResult } from "./archery";
import { bowHeldBack } from "./bowLock";
import { CELL_SLACK, DRAGON_HEAD_PART, dragonHead, dragonHeadStand, dragonPerched, headStandFeet, inSittingReachAcross, isDragon, leavesNoDrops, sittingReachAround, sittingReachKnobs } from "./dragon";
import { deathOf, isDead, lastAttacker, provoke, watchDeath, type Death } from "./threats";
import { chooseFood, eat } from "./food";
import { describeEntity, nearbyEntities } from "./observe";
import { pickUpNewDrops, itemEntityIds } from "./blocks";
import { entityInReach, entitySight } from "./vanilla";
import { KEEP_VIEW, hitAllowed, keepFightLook } from "./fightLook";
import { BREATH_OUT_SECONDS, breathMovements, fightDragonAtPortal, portalFightKnobs, sittingDragonGoal, sprintOutOfBreath } from "./dragonFight";
import { clearOf, type BreathCloud } from "./breath";
import { chaseInWater, swimToward } from "./swim";
import { diveAim, diveRefusal } from "./lowWater";
import { carriesShield, endGuard, fightWithShield, guardStep, shieldFightFor, strike, type MeleeShieldOptions } from "./shield";
import { holdAtRim } from "./rimGuard";
import { simpleJumpsOnly } from "./jumps";
import { enterFight, fightFloorKnobs, fightWaitFor } from "./fightEdge";
import { STRIKER_FIGHT_MS, strikerAtHand, watchBlows } from "./chaseStriker";
import { guardTheRim, holdForTheBlow, pairWaitFor } from "./rimFence";
import { attackRimKnobs, holdOutOfThePush, offThePushFirst, pushKind, RIM_LAND_MS, rimHeldWords } from "./attackRim";
import { reactingOf } from "./reacting";
import { dragonFightRefusal } from "./crystalBook";
import { homeAfterKill, homeKnobs } from "./endExit";
import { armingPlan } from "./armUp";
import { bestPickaxe, swordKnobs } from "./swordBreak";
import { ballSentBack } from "./ballFight";

/** 6j: what mc.attack says about a creeper that fuses. */
const FUSING_REFUSAL = "the creeper is fusing: it explodes within 1.5 s, and a hit does not stop it; never hit a fusing creeper. Get more than 7 blocks from it, or raise the shield toward it (the body does this itself)";
import { CUBES, fightCubes } from "./cubeFight";
import { waitingOnPurpose } from "./standstill";

const MELEE_RANGE = 3;
/** A target that stays out of reach this long without the bot getting closer is given up on. */
const OUT_OF_REACH_MS = 8000;
const TIERS = ["netherite", "diamond", "iron", "stone", "copper", "golden", "wooden"];

/** The best carried melee weapon: swords before axes, better material first (the axes so by their damage too: 10, 9, 9, 9, 9, 7, 7). */
export function chooseWeapon(bot: Bot): string | null {
  const carried = Object.keys(countInventory(bot.inventory.slots));
  for (const kind of ["sword", "axe"]) {
    for (const tier of TIERS) {
      const name = `${tier}_${kind}`;
      if (carried.includes(name)) return name;
    }
  }
  return null;
}

/**
 * 16i, the owner's word (swordBreak.ts swordKnobs.nextBest, docs/phases/16i.md): the weapon for a fight already under way whose
 * weapon broke: chooseWeapon's (another sword, an axe), else, with no sword to be made of what is carried (armUp.ts armingPlan),
 * the best pickaxe by its damage. "Only in the fight under way": never for a new fight (chooseWeapon, the tick's `armed`, stays the
 * line's).
 */
export function fightWeapon(bot: Bot): string | null {
  const weapon = chooseWeapon(bot);
  if (weapon || !swordKnobs.nextBest) return weapon;
  const pickaxe = bestPickaxe(Object.keys(countInventory(bot.inventory.slots)));
  return pickaxe && !swordPossible(bot) ? pickaxe : null;
}

/** 16i: swordPossible's last read per bot (a table's search is 16 blocks round): kept while the inventory is the same, a second at most. */
const possibleRead = new WeakMap<Bot, { at: number; inv: string; possible: boolean }>();
const POSSIBLE_KEEP_MS = 1000;

/** 16i: whether a sword can be made of what is carried now (armUp.ts armingPlan), read at most once a second per inventory. */
export function swordPossible(bot: Bot): boolean {
  const inv = bot.inventory.slots.map((s) => (s ? `${s.name}:${s.count}` : "")).join(",");
  const last = possibleRead.get(bot);
  const now = Date.now();
  if (last && last.inv === inv && now - last.at < POSSIBLE_KEEP_MS) return last.possible;
  let possible = true;
  try {
    possible = armingPlan(bot) !== null;
  } catch {
    // no world to read (the unit tests' fakes): the line's answer, no pickaxe for a weapon
  }
  possibleRead.set(bot, { at: now, inv, possible });
  return possible;
}

/** Time between swings that lets the attack recharge fully. */
export function cooldownMs(weapon: string | null): number {
  if (!weapon) return 300;
  return weapon.endsWith("_axe") ? 1100 : 650;
}

const cautious = new WeakMap<object, Movements>();

/**
 * Where to stand to hit the sitting dragon's head: within 1.5 of the spot under it, feet at the
 * highest a sitting dragon's head and neck do not reach, or a block lower. The ground there is
 * often lower (4k's first g2 round: four attacks ended "out of reach" from the end stone at 61 to
 * 63, eyes 4 below the head); the pathfinder builds up to it then, as a player would. Never higher:
 * one block more is in the head and neck's reach.
 */
/**
 * The usual rules (building allowed), with every cell in the sitting dragon's reach shut: within
 * 12.5 of it across, the head above the highest that reach allows. The way under its head went over
 * a cell a block higher otherwise (4k's server test: feet at 66 beside a dragon at 69.2).
 * 21g2 (dragonFight.ts portalFightKnobs.shutWhole): a cell any part of which is within the 12.5 (its middle up to half its
 * diagonal more), and a jump's landing by its head cell as a step is (shutLanding).
 * 22d (dragon.ts sittingReachKnobs): the reach across as the sitting dragon's head and neck have it: with `headTip` a cell
 * its grown boxes touch (any part of the cell, at its heading now or on its turn to the cell: inSittingReachAcross, read
 * live), else within `radius`'s 9.96 (the line: 12.5), as wide again with shutWhole.
 */
export function underHeadMovements(usual: Movements, dragon: Entity): Movements {
  type Step = (block: { position?: Vec3 }) => number;
  type Node = { x: number; y: number; z: number };
  const m = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
  const headMax = headStandFeet(dragon.position.y) + 1;
  const { x, z } = dragon.position;
  const whole = portalFightKnobs.shutWhole;
  const across = sittingReachAround() + (whole ? Math.SQRT1_2 : 0);
  const tip = sittingReachKnobs.headTip;
  const inReach = (bx: number, bz: number): boolean => (tip ? inSittingReachAcross(dragon, bx + 0.5, bz + 0.5, CELL_SLACK) : Math.hypot(bx + 0.5 - x, bz + 0.5 - z) <= across);
  const shut: Step = (block) => (block.position && block.position.y > headMax && inReach(block.position.x, block.position.z) ? 1000 : 0);
  const steps = (usual as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep ?? [];
  (m as unknown as { exclusionAreasStep: Step[] }).exclusionAreasStep = [...steps, shut];
  if (whole) {
    const moves = m as unknown as { getMoveParkourForward?: (node: Node, dir: Node, neighbors: Node[]) => void };
    const jump = moves.getMoveParkourForward;
    if (jump) {
      moves.getMoveParkourForward = function (this: unknown, node: Node, dir: Node, neighbors: Node[]): void {
        const before = neighbors.length;
        jump.call(this, node, dir, neighbors);
        for (let i = neighbors.length - 1; i >= before; i--) if (shutLanding(shut, neighbors[i])) neighbors.splice(i, 1);
      };
    }
  }
  return m;
}

/**
 * 21g2 (portalFightKnobs.shutWhole): a jump's landing shut by its head cell. The plugin weighs a jump down (2 to 4 out, a
 * block lower) by its landing's feet cell only, a step and a jump on or up by the head cell, and the shut reads the head
 * cell: in z21a's drill (the first fix arm) the walk in under the head jumped from the 64 ridge 14 to 15 out onto the 63
 * plateau 9.5 to 10.8 out, in the reach of the dragon sitting at 66.1, three times in two sittings (the reach reflex's cut each
 * time).
 */
export function shutLanding(shut: (block: { position?: Vec3 }) => number, landing: { x: number; y: number; z: number }): boolean {
  return shut({ position: new Vec3(landing.x, landing.y + 1, landing.z) }) > 0;
}

export class GoalUnderHead extends goals.Goal {
  constructor(
    readonly x: number,
    readonly feet: number,
    readonly z: number,
    /** The bottom of the head's box: the eyes within reach of it, 2.3 below at most. */
    readonly headY: number = feet + 3,
    /** Cells in these clouds are no stand (4p: the sitting dragon's breath; a stand above it is). */
    readonly avoid: BreathCloud[] = []
  ) {
    super();
  }
  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.hypot(node.x + 0.5 - this.x, node.z + 0.5 - this.z) + Math.abs(node.y - this.feet);
  }
  isEnd(node: { x: number; y: number; z: number }): boolean {
    // A block lower than the highest allowed is out of reach of the head when the dragon sits low
    // (4k's last g2 round: at 68.6 the feet stood at 63 for 25 s, eyes 3 below the head, no hit).
    return node.y <= this.feet && this.headY - (node.y + 1.62) <= 2.3 && Math.hypot(node.x + 0.5 - this.x, node.z + 0.5 - this.z) <= 1.5 && this.avoid.every((c) => clearOf(c, node, BREATH_OUT_SECONDS));
  }
}

/**
 * How the bot may move while it fights: no blocks placed (no bridge out towards a blaze hovering
 * beside a fortress bridge, no tower up to it), no drop of more than 2. Chasing a
 * flying mob with the usual rules once took the bot out onto a ledge of its own cobblestone,
 * from which a fireball knocked it 32 blocks down. On solid ground it waits for the mob to come
 * within reach instead. 10c, the owner's word: the simple jumps (over a gap one wide, jumps.ts), not the long ones (no
 * parkour at all before).
 */
export function fightingMovements(usual: Movements): Movements {
  let movements = cautious.get(usual);
  if (!movements) {
    movements = Object.assign(Object.create(Object.getPrototypeOf(usual)) as Movements, usual);
    const m = movements as Movements & { scafoldingBlocks: number[] };
    m.scafoldingBlocks = [];
    m.allow1by1towers = false;
    simpleJumpsOnly(m, usual);
    m.maxDropDown = 2;
    m.infiniteLiquidDropdownDistance = false;
    cautious.set(usual, movements);
  }
  return movements;
}

export interface AttackTarget {
  /** Entity name such as "zombie" or "cow". */
  name: string;
  /** How far to look for it. Default 16. */
  maxDistance?: number;
}

export interface AttackOptions {
  timeoutMs?: number;
  /**
   * Heal before starting a fight the bot is too hurt for (default true). The reflexes pass false:
   * their target is on the bot already.
   */
  heal?: boolean;
  /**
   * For the ender dragon: the fight at the exit portal (dragonFight.ts): wait beside the portal,
   * under the head the moment it sits, until it is dead or the time is over.
   */
  atPortal?: boolean;
  /**
   * 17a (pillagers.ts closeInWanted, z17b-s2): the chase planned afresh to where the target is whenever it is out of the
   * sword's reach and the bot stands (CLOSE_IN_REPLAN_MS at most), and given up after CLOSE_OUT_OF_REACH_MS out of reach with
   * no progress (not OUT_OF_REACH_MS standing in its shots).
   */
  closeIn?: boolean;
  /**
   * 18d (shooterFight.ts noWayKnobs.defend, docs/phases/18d.md): given up after this long stood out of the sword's reach short
   * of the follow's goal with no way on (noWayStep), an "unreachable" ActionError whose data has `noWay: true`. Unset: the
   * line's (OUT_OF_REACH_MS without progress).
   */
  noWayMs?: number;
}

/**
 * 17a (z17b-s2, docs/phases/17a.md): the pathfinder's GoalFollow follows a target only once it has moved more than its range
 * from where the goal last took it (mineflayer-pathfinder's hasChanged). A pillager the bot's hits knocked a block or two back
 * down a slope stood 3.5 to 4.5 off, out of the sword's reach, the goal reached by the old cell: the bot stood in its bolts for
 * 8 s (the round's line: 2 of 3 so, "stayed out of reach (5 blocks away ...) for 8 s"). With closeIn the follow is set afresh.
 */
export const CLOSE_IN_REPLAN_MS = 500;
export const CLOSE_OUT_OF_REACH_MS = 3000;

/**
 * 17a2 (docs/phases/17a2.md), the owner's word on 17a's question (2026-12-02, translated: "yes, make it so for the other mobs
 * too where this fault can come at the attack"): GoalFollow's stale aim is in every chase of mc.attack (a program's, the defend
 * reflex's, a hunt's): a zombie or a skeleton the bot's hits knocked a block or two down a slope stands 3 to 5 off as z17b-s2's
 * pillager did, the goal's old cell reached, the bot standing out of the sword's reach until OUT_OF_REACH_MS. The switch (off:
 * the line's, the re-aim for a pillager's closeIn only):
 * - `reaim`: the bot standing at the follow's goal (reached), the target out of reach and not moving away fast (its distance
 *   grown by less than REAIM_AWAY in REAIM_AWAY_MS: one that runs off is followed by GoalFollow itself), the follow set afresh to
 *   where it is (CLOSE_IN_REPLAN_MS at most). Not in water (the swim's chase), not the dragon. 17a's pillager specifics (closeIn:
 *   the re-aim whenever out of reach and standing, the give-up after CLOSE_OUT_OF_REACH_MS and out of its sight) stay the
 *   pillager's.
 */
export const chaseKnobs = { reaim: true };
/** 17a2: a target whose distance grew by this much in REAIM_AWAY_MS moves away fast (a knock's flight, a run). */
export const REAIM_AWAY = 1;
export const REAIM_AWAY_MS = 500;

/** 17a2 (pure): the bot's feet at a GoalFollow's end as the pathfinder reads it when a path is done (the feet's cell or the one over it). */
export function atFollowGoal(goal: { x: number; y: number; z: number; rangeSq: number }, feet: { x: number; y: number; z: number }): boolean {
  return [0, 1].some((up) => (goal.x - feet.x) ** 2 + (goal.y - feet.y - up) ** 2 + (goal.z - feet.z) ** 2 <= goal.rangeSq);
}

/** 17a2 (chaseKnobs.reaim, pure): whether the chase's follow is set afresh now. */
export function reaimWanted(s: { inReach: boolean; moving: boolean; atGoal: boolean; inWater: boolean; awayBy: number; sinceLastMs: number }, knobs: typeof chaseKnobs = chaseKnobs): boolean {
  return knobs.reaim && !s.inReach && !s.moving && s.atGoal && !s.inWater && s.awayBy < REAIM_AWAY && s.sinceLastMs >= CLOSE_IN_REPLAN_MS;
}

/** 18d: a stand of the chase holds while the feet stay this near where it began (an arrow's knock carries the bot about one). */
export const NO_WAY_MOVED = 2;

/** 18d: where and since when the chase has stood out of reach short of its goal. */
export interface NoWayStand {
  at: { x: number; y: number; z: number };
  since: number;
}

/**
 * 18d (docs/phases/18d.md, pure): the chase's stand with no way on, carried from one look to the next: null while the target
 * is in the sword's reach, the bot at the follow's goal (17a2's stale aim, which the re-aim takes) or in water (the swim's
 * chase); else the stand, kept while the feet stay within NO_WAY_MOVED of where it began, begun afresh where they went
 * further. With no way to the target (on a pillar, across a gap, behind lava) mineflayer-pathfinder walks to its best node
 * (the nearest it gets) and stops there; at a rim over lava or a deadly drop the rim guard holds the bot at it with the
 * path's last step not taken (the pathfinder still "moving"): stood either way.
 */
export function noWayStep(prev: NoWayStand | null, s: { inReach: boolean; atGoal: boolean; inWater: boolean; feet: { x: number; y: number; z: number }; now: number }): NoWayStand | null {
  if (s.inReach || s.atGoal || s.inWater) return null;
  if (prev && Math.hypot(s.feet.x - prev.at.x, s.feet.y - prev.at.y, s.feet.z - prev.at.z) < NO_WAY_MOVED) return prev;
  return { at: { x: s.feet.x, y: s.feet.y, z: s.feet.z }, since: s.now };
}

/** Below this health a program's fight against a mob that is not on the bot yet starts with healing. */
export const HEAL_BEFORE_FIGHT_BELOW = 14;
const HEAL_TO = 18;
const HEAL_MAX_MS = 40000;

export interface Healed {
  from: number;
  to: number;
  seconds: number;
}

/**
 * Gets the bot healthy before a fight it is too hurt for: eats, and waits where it is while the
 * target keeps its distance. Measured in 4a: fights chained without healing were the main cause
 * of death (one fight with an enderman costs 4 to 9 health on easy, and the next one started at
 * once; an n3 run with 6 rods fought again at 9.9 after a flight and died 15 s later).
 * Returns null when it did not wait: healthy enough, the target is on the bot already, or there
 * is no way to heal (no food and a hunger bar too low to regenerate).
 */
export async function healBeforeFight(ctx: ActionContext, entity: Entity): Promise<Healed | null> {
  const { bot } = ctx;
  if (bot.health >= HEAL_BEFORE_FIGHT_BELOW) return null;
  const onTheBot = (): boolean => {
    const hit = lastAttacker(bot);
    return bot.entity.position.distanceTo(entity.position) < 5 || Boolean(hit && hit.id === entity.id && Date.now() - hit.t < 5000);
  };
  if (onTheBot()) return null;
  if (!chooseFood(bot) && bot.food < 18) return null;
  const from = bot.health;
  const started = Date.now();
  stopNavigation(bot);
  // 10k: the heal before the fight is a wait of its own (standstill.ts).
  await waitingOnPurpose(bot, "healing before the fight", async () => {
    while (bot.health < HEAL_TO && Date.now() - started < HEAL_MAX_MS && !onTheBot() && !isDead(bot, entity)) {
      // Eating keeps the hunger bar full; a full bar with saturation heals about a heart a second.
      if (bot.food < 20 && chooseFood(bot)) await eat(ctx).catch(() => undefined);
      await sleep(ctx, 500);
    }
  });
  return { from: Math.round(from * 10) / 10, to: Math.round(bot.health * 10) / 10, seconds: Math.round((Date.now() - started) / 1000) };
}

export interface AttackResult {
  killed: string;
  collected: Record<string, number>;
  /** Arrows shot at a target that stayed out of melee reach. */
  arrowsShot?: number;
  /** The target had died already (a reflex got it first); its drops were picked up. */
  alreadyDead?: boolean;
  /** The bot was too hurt to start the fight and healed first. */
  healedFirst?: Healed;
  /** The fight at the portal (atPortal): the dragon's sittings meanwhile, and the hits on its head. */
  sittings?: number;
  headHits?: number;
  /** The swings at the head in them (atPortal). */
  headSwings?: number;
  /** 12h: the mobs at hand whose blows landed during the chase, fought first (chaseStriker.ts): what each fight came to. */
  struckFirst?: string[];
  /** 14m: after the portal fight's kill in the End run, the way home through the exit portal (endExit.ts): how it went. 21f: after a plain attack's kill of the dragon too. */
  home?: string;
}

/**
 * 12j, the owner (2026-11-27): "there must be checks that keep it from going over to the dragon fight as long as crystals
 * are still active". Every fight with the dragon a program starts comes through attack or shootTarget; while a pillar of the
 * End is not known cleared (crystalBook.ts), they throw failed with the open pillars and what to do about them.
 */
function refuseDragonFight(bot: Bot, entity: Entity): void {
  if (!isDragon(entity)) return;
  const shut = dragonFightRefusal(bot);
  if (shut) throw new ActionError("failed", shut.message, shut.data);
}

/** Thrown inside resolveTarget for a target that has already died; attack and shoot turn it into a kill. */
class AlreadyDead extends Error {
  constructor(readonly death: Death) {
    super(`${death.name} is already dead`);
  }
}

export function resolveTarget(bot: Bot, target: unknown): Entity {
  if (typeof target === "number") {
    const entity = bot.entities[target];
    const death = deathOf(bot, target);
    if (death && (!entity || isDead(bot, entity))) throw new AlreadyDead(death);
    if (!entity) throw new ActionError("not_found", `no entity with id ${target} nearby`);
    return entity;
  }
  const spec = target as Partial<AttackTarget> | null;
  if (!spec || typeof spec.name !== "string" || !spec.name) {
    throw new ActionError("invalid_argument", `attack target must be an entity id or {name}, got ${JSON.stringify(target)}`);
  }
  const maxDistance = spec.maxDistance ?? 16;
  const [nearest] = nearbyEntities(bot, { name: spec.name, maxDistance });
  if (!nearest) {
    throw new ActionError("not_found", `no ${spec.name} within ${maxDistance} blocks`);
  }
  return bot.entities[nearest.id];
}

/** Out of reach this long, with a bow and arrows carried and a clear line, the bot shoots instead of waiting. */
const SHOOT_AFTER_MS = 2000;
/**
 * An enderman looked in the eye turns angry and teleports to the one looking. On e1 the walk up
 * to one across a warped forest ended "out of reach" again and again, while the endermen that
 * came by themselves were killed. So a distant enderman is looked at first, and fought where it arrives.
 */
const STARE_MS = 2500;
const MAX_STARES = 3;

/**
 * Fights one entity until it is dead, in melee with the best carried weapon, then picks up what it
 * dropped. Pass an entity id or {name} for the nearest of that kind. A target that stays out of
 * reach is shot at when a bow and arrows are carried; without them the fight is given up after 8 s.
 * A target that teleports is followed to where it went; one that is gone from sight (an enderman
 * teleporting far away) ends the fight with not_found, not with a kill.
 */
export async function attack(ctx: ActionContext, target: unknown, options: AttackOptions = {}): Promise<AttackResult> {
  const { bot } = ctx;
  let entity: Entity;
  try {
    entity = resolveTarget(bot, target);
  } catch (error) {
    if (error instanceof AlreadyDead) return { ...(await collectFromDeath(ctx, error.death)), alreadyDead: true };
    throw error;
  }
  const info = describeEntity(bot, entity);
  if (info.kind === "item" || entity === bot.entity) {
    throw new ActionError("invalid_argument", `${info.name} cannot be attacked`);
  }
  // Hit at arm's length an end crystal explodes with the bot beside it, about 50 damage through iron armour.
  if (destroyedByAHit(entity)) {
    throw new ActionError("invalid_argument", `an ${info.name} explodes when it is hit, and at arm's length that kills: shoot it with the bow from 10 blocks or more, or (no arrows left) break it by hand from cover with mc.smashCrystal(${entity.id})`);
  }
  // 24e (ballFight.ts ballFightKnobs.sentBack, docs/phases/24e.md; z24b): a ghast's fireball the bot sent back flies off, out of
  // reach for good: no fight at it (its chase held the reflexes' answer to the ghast's next fireball back for 2.35 s).
  const sentBack = ballSentBack(bot, entity);
  if (sentBack) throw new ActionError("invalid_argument", sentBack);
  // 6j, the owner's word: never a hit on a creeper that fuses (creeper.ts): it goes off within 1.5 s whatever it is hit with.
  if (isFusing(bot, entity)) throw new ActionError("failed", FUSING_REFUSAL);
  // 12j, the owner's word: no fight with the dragon (at the portal or any other) while an end crystal may stand: the open pillars instead (crystalBook.ts).
  refuseDragonFight(bot, entity);

  if (isDragon(entity) && options.atPortal) {
    const fought = await fightDragonAtPortal(ctx, options.timeoutMs ?? 600000);
    // 14m, the owner's word (endExit.ts): the dragon dead in the End run, the way home through the exit portal in the
    // middle as a speedrun ends (unless the task names more to do in the End), in the same call.
    const home = fought.killed ? await homeAfterKill(ctx) : null;
    return { killed: info.name, collected: {}, sittings: fought.sittings, headHits: fought.headHits, headSwings: fought.headSwings, ...(fought.arrows > 0 ? { arrowsShot: fought.arrows } : {}), ...(home ? { home } : {}) };
  }
  // 19d (attackRim.ts, the owner's word: "near an edge no hoglin is attacked"): a program's attack at a kind that pushes (a
  // hoglin, a zoglin) keeps 11d's edge rule in its chase and its stand; a reflex's own attack keeps its reaction's.
  const rimRule = attackRimKnobs.on && pushKind(entity.name) && !isDragon(entity) && reactingOf(bot) === null;
  // 19d: the defend reflex's stand options (reflexes.ts defendFight) for the attack's shield fights at such a kind.
  const standOptions = (weapon: string | null): MeleeShieldOptions => ({ rimGuard: () => guardTheRim(ctx, { weapon }), holdForBlow: (m) => holdForTheBlow(bot, m), pairWait: pairWaitFor(bot) });
  // 5j: a shield carried, the mob in reach: the shield by its kind (shield.ts: between a melee mob's swings, against a shooter's projectiles).
  if (shieldFightFor(bot, entity)) {
    // 19d: off a stand where its blow carries the bot over a deadly edge first (no stand clear of it: the attack given up).
    if (rimRule) await ctx.hand.run(() => offThePushFirst(ctx, [entity]));
    const fought = await ctx.hand.run(() => fightWithShield(ctx, entity.id, chooseWeapon(bot), options.timeoutMs ?? 60000, rimRule ? standOptions(chooseWeapon(bot)) : {}));
    if (fought.killed) return collectFromDeath(ctx, deathOf(bot, entity.id) ?? { name: info.name, position: entity.position, t: Date.now() });
  }
  // 5x: a magma cube (or a slime) fought out of its touch, the sword as it lands in reach, its splits
  // after it (cubeFight.ts); the chase below walks into it, and a cube hurts whoever it touches.
  if (CUBES.has(entity.name ?? "")) {
    const healed = options.heal === false ? null : await healBeforeFight(ctx, entity);
    const before = countInventory(bot.inventory.slots);
    const knownDrops = itemEntityIds(bot);
    const at = entity.position.clone();
    const range = Math.min(16, Math.max(8, bot.entity.position.distanceTo(entity.position) + 2));
    const fought = await ctx.hand.run(() => fightCubes(ctx, { weapon: chooseWeapon(bot), first: entity.id, maxMs: options.timeoutMs ?? 60000, range }));
    throwIfAborted(ctx);
    const dead = !!deathOf(bot, entity.id) || !bot.entities[entity.id] || isDead(bot, entity);
    if (!dead) throw new ActionError("timeout", `${info.name} is still alive: ${fought.text}`, { entity: describeEntity(bot, entity) });
    await pickUpNewDrops(ctx, at, knownDrops);
    return { killed: info.name, collected: gained(before, countInventory(bot.inventory.slots)), ...(healed ? { healedFirst: healed } : {}) };
  }
  const before = countInventory(bot.inventory.slots);
  const knownDrops = itemEntityIds(bot);
  const death = watchDeath(bot, entity);
  let lastKnown = entity.position.clone();
  let arrows = 0;
  // 12h: the blows on the bot noted for the chase's striker (chaseStriker.ts).
  watchBlows(bot);
  const struckFirst: string[] = [];
  const healedFirst = options.heal === false ? null : await healBeforeFight(ctx, entity);
  // The time limit is for the fight; healing before it does not use it up.
  const deadline = Date.now() + (options.timeoutMs ?? 60000);
  if (isDead(bot, entity)) return { ...(await collectFromDeath(ctx, deathOf(bot, entity.id) ?? { name: info.name, position: entity.position, t: Date.now() })), alreadyDead: true };
  // A neutral mob the bot hits fights back; the reflexes must know it is hostile now.
  if (info.kind === "neutral") provoke(bot, entity);

  try {
    await ctx.hand.run(async () => {
      let weapon = chooseWeapon(bot);
      const ready = async (): Promise<void> => {
        // 16i (swordBreak.ts swordKnobs.nextBest): the weapon broke in the fight (no longer carried): the next best carried
        // (another sword, an axe, the pickaxe with no sword to be made: fightWeapon), as blazeCage.ts's 13x does. None: its
        // missing_item as on the line.
        if (swordKnobs.nextBest && weapon && inventoryCount(bot, weapon) === 0) {
          const next = fightWeapon(bot);
          if (next) {
            weapon = next;
            pause = cooldownMs(weapon);
          }
        }
        if (weapon) await equipUnlocked(ctx, weapon);
      };
      let pause = cooldownMs(weapon);
      await ready();
      let lastSwing = 0;
      ctx.activity.fighting = true;
      const usual = bot.pathfinder.movements;
      const dragon = isDragon(entity);
      // 17a2: the follow's goal set last (its cell moves on with the target only past its range), for the re-aim.
      let followGoal: InstanceType<typeof goals.GoalFollow> | null = null;
      // 23a3 (fightEdge.ts fightWaitFor, fightFloorKnobs.wait; docs/phases/23a3.md): why the chase waits where the bot stands
      // (its own cell's floor no floating block) for its target to come, the target on or beside a floating floor over lava or a
      // drop the health does not outlive; null: it follows. The follow is set again whenever that changes (the loop below).
      let floorWait: string | null = null;
      const floorWaitNow = (): string | null => (fightFloorKnobs.wait && !dragon ? fightWaitFor((p) => bot.blockAt(p), bot.entity.position, entity, bot.health) : null);
      // A perched dragon is fought at its head, a block below where the client sees it, 6.5 out
      // along its heading: the main entity sits on the portal's pillar, out of reach.
      const follow = (): void => {
        followGoal = null;
        const wait = floorWaitNow();
        if (wait !== null && wait !== floorWait) bot.emit("fight_floor_wait" as never, wait as never);
        floorWait = wait;
        // In water (4o): the pathfinder moves only level there; the loop swims at it instead.
        if (!dragon && chaseInWater(bot, entity.position)) {
          stopNavigation(bot);
          return;
        }
        if (dragon && dragonPerched(bot, entity)) {
          // Building allowed to get up to it (the fighting rules place nothing), never into its reach;
          // out of its breath (4p): a stand under the head out of it, or a place out of it to wait.
          const sitting = sittingDragonGoal(bot, entity);
          breathWait = sitting.kind === "breath";
          bot.pathfinder.setMovements(breathWait ? breathMovements(usual, entity) : underHeadMovements(usual, entity));
          bot.pathfinder.setGoal(sitting.goal, false);
        } else if (floorWait !== null) {
          // 23a3: no goal; the zombies come to the bot, the sword strikes them in reach (the loop below).
          stopNavigation(bot);
        } else {
          bot.pathfinder.setMovements(fightingMovements(usual));
          followGoal = new goals.GoalFollow(entity, 2);
          bot.pathfinder.setGoal(followGoal, true);
        }
      };
      let stares = 0;
      let lastFollow = 0;
      // 17a: the last follow set afresh by closeIn (17a2: or by the re-aim).
      let lastCloseIn = 0;
      // 17a2: the target's distance across in the last REAIM_AWAY_MS (moving away fast or not).
      const awaySamples: Array<{ t: number; d: number }> = [];
      const outOfReachMs = options.closeIn ? CLOSE_OUT_OF_REACH_MS : OUT_OF_REACH_MS;
      // 18d (noWayMs): the chase's stand out of reach short of its goal (noWayStep), or null.
      let noWay: NoWayStand | null = null;
      /** Waiting out of the sitting dragon's breath (4p): its walk out is not stopped at the head. */
      let breathWait = false;
      let breathSprintFor = "";
      let airborneSince: number | null = null;
      const stare = async (): Promise<void> => {
        stares += 1;
        stopNavigation(bot);
        const until = Date.now() + STARE_MS;
        while (Date.now() < until && !death.dead() && !death.gone() && bot.entity.position.distanceTo(entity.position) > MELEE_RANGE + 1) {
          await bot.lookAt(entity.position.offset(0, (entity.height ?? 2.9) - 0.25, 0), true);
          await sleep(ctx, 100);
        }
      };
      const staresAtIt = entity.name === "enderman";
      // 5k: the chase stops at a rim over a deadly drop or lava (rimGuard.ts), every tick after the pathfinder's keys.
      // 7b: the rim by the health left, and the fight's step rules (fightEdge.ts, nav.ts keepStepsOnTheirLanding)
      // for the chase: no step or jump that lands deeper than a drop that does not hurt. Not the dragon's (its
      // island's walks plan drops of 4).
      // 19d (attackRim.ts): at a kind that pushes, no step into a stand where its blow carries the bot over a deadly edge.
      let rimHeldAt = 0;
      let lastGround = Date.now();
      const atRim = (): void => {
        if (holdAtRim(bot) || !rimRule) return;
        if (holdOutOfThePush(bot, bot.entities[entity.id])) rimHeldAt = Date.now();
      };
      const leaveFight = dragon ? null : enterFight(bot);
      bot.on("physicsTick", atRim);
      // xh2 (fightLook.ts, the owner's word): the look kept on the target on the ticks of the loop's wait, the walk stopped in
      // reach (set again out of reach); not the dragon's, not in water (the swim's), not with the hand in use (a shield up).
      const keeper = dragon
        ? null
        : keepFightLook(bot, {
            target: () => bot.entities[entity.id] ?? null,
            handles: () => !chaseInWater(bot, entity.position) && !bot.usingHeldItem,
            reach: () => {
              const r = entityInReach(bot, entity);
              return r.ok ? r.point : null;
            },
            view: () => {
              const r = entitySight(bot, entity, KEEP_VIEW);
              return r.ok ? r.point : null;
            },
            walking: () => bot.pathfinder.isMoving(),
            stopWalk: () => stopNavigation(bot),
            resumeWalk: () => follow()
          });
      try {
        bot.pathfinder.setMovements(fightingMovements(usual));
        if (staresAtIt && bot.entity.position.distanceTo(entity.position) > MELEE_RANGE + 1) await stare();
        follow();
        // Progress is being in reach, or getting at least a block closer than before.
        let closest = Number.POSITIVE_INFINITY;
        let progressAt = Date.now();
        let lastPosition = entity.position.clone();
        while (!death.dead()) {
          throwIfAborted(ctx);
          if (death.gone()) {
            throw new ActionError("not_found", `the ${info.name} went out of sight (teleported or walked away) before it died`, { lastSeen: roundPos(lastKnown) });
          }
          if (Date.now() > deadline) {
            throw new ActionError("timeout", `${info.name} is still alive after ${Math.round((options.timeoutMs ?? 60000) / 1000)} s`, { entity: describeEntity(bot, entity) });
          }
          lastKnown = entity.position.clone();
          // A teleport: start the approach over from where it is now.
          if (entity.position.distanceTo(lastPosition) > 4) {
            closest = Number.POSITIVE_INFINITY;
            progressAt = Date.now();
            follow();
          }
          lastPosition = entity.position.clone();
          // 23a3: the wait begun or over (the target onto or off such a floor, the bot off its own floor that holds): the follow again.
          if (!dragon && (floorWaitNow() !== null) !== (floorWait !== null)) follow();
          // 6j: a creeper that begins to fuse is hit no more (the reflexes meet it: away, or the shield).
          if (isFusing(bot, entity)) throw new ActionError("failed", FUSING_REFUSAL);
          // 12h (z11h-s1, chaseStriker.ts): a mob whose own blow landed on the bot lately and that is in the sword's reach now,
          // the target or another, fought first by the shield fight at hand (shield.ts fightWithShield: the shield up only for a
          // shot in flight, facing it, the sword between), the chase afresh after it. The guard below had turned the shield to
          // the bursts of the target hovering over a wall 2.9 off while two blazes at hand punched the bot from behind it, 20 to
          // 11.4 in 27 s, none struck (the reflexes leave the hits to a program's own fight). A shield carried only.
          const striker = !dragon && carriesShield(bot) ? strikerAtHand(bot) : null;
          // 19d (attackRim.ts): at a kind that pushes, a throw's flight first (the striker's fight begun on the ground), then the
          // stand off the push of the target and the striker before a fight from there; no stand clear of it: given up.
          if (rimRule) {
            if (bot.entity.onGround) lastGround = Date.now();
            else if (striker && pushKind(striker.name) && Date.now() - lastGround < RIM_LAND_MS) {
              await sleep(ctx, 50);
              continue;
            }
            const off = await offThePushFirst(ctx, striker && striker.id !== entity.id ? [entity, striker] : [entity]);
            if (off) {
              rimHeldAt = Date.now();
              closest = Number.POSITIVE_INFINITY;
              progressAt = Date.now();
              if (!death.dead()) follow();
              continue;
            }
          }
          if (striker) {
            endGuard(bot);
            stopNavigation(bot);
            const strikerOptions: MeleeShieldOptions = rimRule && pushKind(striker.name) ? standOptions(weapon) : { rimGuard: () => guardTheRim(ctx, { weapon }) };
            const fought = await fightWithShield(ctx, striker.id, weapon, Math.max(1000, Math.min(STRIKER_FIGHT_MS, deadline - Date.now())), strikerOptions);
            struckFirst.push(`${striker.name ?? "a mob"}${striker.id === entity.id ? " (the target)" : ""}: ${fought.text}`);
            closest = Number.POSITIVE_INFINITY;
            progressAt = Date.now();
            if (!death.dead()) follow();
            continue;
          }
          // 5j, the user's rule: the shield up while a shot comes at the bot, the hand free (shield.ts guardStep).
          if (!dragon && guardStep(bot)) {
            await sleep(ctx, 50);
            continue;
          }
          // For the dragon: how far its head is, if it sits; in flight, the dragon itself.
          const perched = dragon && dragonPerched(bot, entity);
          const head = perched ? dragonHead(entity) : null;
          const distance = head ? eyePosition(bot).distanceTo(head.offset(0, 0.5, 0)) : bot.entity.position.distanceTo(entity.position);
          // A swing lands only where a player's would: the box in sight within 3 of the eyes (the
          // server took hits on the dragon's head from 5 and through blocks; a player cannot).
          const swingTarget = head ? ({ id: entity.id + DRAGON_HEAD_PART } as Entity) : entity;
          const inReach = entityInReach(bot, swingTarget);
          // 17a (closeIn): out of reach and standing, the follow to where it is now (its goal's cell may be stale by up to its range).
          // 17a2 (chaseKnobs.reaim): so for every target once the bot stands at the stale goal reached, the target not moving away fast.
          if (!dragon) {
            const now = Date.now();
            const across = Math.hypot(entity.position.x - bot.entity.position.x, entity.position.z - bot.entity.position.z);
            awaySamples.push({ t: now, d: across });
            while (awaySamples.length > 1 && awaySamples[0].t < now - REAIM_AWAY_MS) awaySamples.shift();
            const closeIn = options.closeIn && !inReach.ok && !bot.pathfinder.isMoving() && now - lastCloseIn >= CLOSE_IN_REPLAN_MS;
            const feet = bot.entity.position.floored();
            const goal = followGoal as InstanceType<typeof goals.GoalFollow> | null;
            const reaim =
              !closeIn &&
              reaimWanted({
                inReach: inReach.ok,
                moving: bot.pathfinder.isMoving(),
                atGoal: goal !== null && atFollowGoal(goal, feet),
                inWater: chaseInWater(bot, entity.position),
                awayBy: across - awaySamples[0].d,
                sinceLastMs: now - lastCloseIn
              });
            if (closeIn || reaim) {
              follow();
              lastCloseIn = now;
            }
            // 18d (noWayMs, the defend's chase at a skeleton): stood out of reach short of its goal, given up after noWayMs.
            if (options.noWayMs !== undefined) {
              noWay = noWayStep(noWay, { inReach: inReach.ok, atGoal: closeIn || reaim || (goal !== null && atFollowGoal(goal, feet)), inWater: chaseInWater(bot, entity.position), feet: bot.entity.position, now });
              if (noWay && now - noWay.since >= options.noWayMs) {
                throw new ActionError("unreachable", `${info.name} has no way to it on foot: out of reach ${Math.round(distance)} blocks away where the way ends for ${Math.round(options.noWayMs / 1000)} s (the bot builds nothing to get to it)`, { entity: describeEntity(bot, entity), noWay: true });
              }
            }
          }
          // In water, at it by swimming (4o): its middle, until in reach.
          if (!dragon && chaseInWater(bot, entity.position)) {
            // 7e: no deeper than the health and the air allow (lowWater.ts): out of reach below that, the chase ends.
            const aim = entity.position.offset(0, (entity.height ?? 0.5) / 2, 0);
            const dive = inReach.ok ? null : diveRefusal(bot, aim);
            if (dive) throw new ActionError("unreachable", `${info.name} ${dive}`, { entity: describeEntity(bot, entity) });
            if (inReach.ok) bot.clearControlStates();
            else await swimToward(bot, diveAim(bot, aim));
          }
          // Jumping in place with the pathfinder done (a tower's block not placed, the jump left on):
          // in reach at the top of each jump, so no goal again, and no hit in 20 s (4n, 2 of 10 runs
          // of the climbing test). After 1.5 s of that: the controls cleared, the head followed again.
          if (perched && !bot.entity.onGround && !bot.pathfinder.isMoving()) {
            airborneSince ??= Date.now();
            if (Date.now() - airborneSince > 1500) {
              bot.clearControlStates();
              follow();
              lastFollow = Date.now();
              airborneSince = null;
            }
          } else airborneSince = null;
          // A breath that came over the stand is left at once: it first hurts a second after it comes.
          const breath = perched ? sittingDragonGoal(bot, entity) : null;
          const breathCame = breath?.kind === "breath" && !breathWait;
          // A sprint out for each breath (and again when its cloud comes where the one foreseen was not).
          const breathIds = breath?.kind === "breath" ? breath.clouds.map((c) => c.id).sort().join(",") : "";
          if (breath && breathIds !== "" && breathIds !== breathSprintFor && bot.entity.onGround && !breath.clouds.every((c) => clearOf(c, bot.entity.position.floored(), BREATH_OUT_SECONDS))) {
            breathSprintFor = breathIds;
            await sprintOutOfBreath(ctx, breath.clouds, entity);
          }
          if (breathIds === "") breathSprintFor = "";
          if (perched && (breathCame || ((!inReach.ok || breathWait) && Date.now() - lastFollow > 1000))) {
            // It turns to whoever is near while it sits: the head moves with it. Its breath comes and
            // goes (4p): out of it while it is there, back under the head when it has gone.
            follow();
            lastFollow = Date.now();
          } else if (perched && inReach.ok && !breathWait && bot.entity.onGround && bot.pathfinder.isMoving()) {
            // (On the ground: in reach at the top of a jump while it builds up, it carries on.)
            // At the head: stay. The goal set again every second while in reach kept the pathfinder
            // building under the bot, the hand going from the sword to cobblestone and back, each
            // change starting the swing's recharge over (4l: 0 hits in 2.5 s at the head).
            stopNavigation(bot);
          }
          // For the breath reflex: at the sitting dragon's head now (4k).
          // Not while it waits out a breath (4p): the reflex's grace at the head is for hits in it,
          // and the reflex is the way out should the attack's own step fail.
          if (head && inReach.ok && !breathWait && !breathCame) ctx.activity.atDragonHead = Date.now();
          // Waiting out of its breath is no want of progress (4p: the attack gave up "out of reach for
          // 8 s" while the bot waited out a puff); the way back in starts its count afresh.
          if (breathWait) {
            closest = Number.POSITIVE_INFINITY;
            progressAt = Date.now();
          }
          if (inReach.ok || distance < closest - 1) {
            closest = Math.min(closest, distance);
            progressAt = Date.now();
          } else if (!perched && Date.now() - progressAt > SHOOT_AFTER_MS && Date.now() - progressAt <= OUT_OF_REACH_MS && carriesBow(bot, entity) && distance <= maxShotDistance(entity) && clearShot(bot, entity) && !neutralInLine(bot, entity)) {
            const shot = await shootOnce(ctx, entity);
            await ready();
            follow();
            // A draw held and let go (a neutral mob walked into the line) is no arrow and no progress.
            if (!shot.held) {
              arrows += 1;
              progressAt = Date.now();
            }
            if (shot.killed) break;
            continue;
          } else if (Date.now() - progressAt > OUT_OF_REACH_MS && staresAtIt && stares < MAX_STARES) {
            await stare();
            follow();
            progressAt = Date.now();
            continue;
          } else if (Date.now() - progressAt > outOfReachMs) {
            // 19d: held back from its push (attackRim.ts holdOutOfThePush) since the last progress: given up as such.
            if (rimRule && rimHeldAt > progressAt) throw new ActionError("unreachable", rimHeldWords(info.name, Math.round(outOfReachMs / 1000)), { entity: describeEntity(bot, entity), atDeadlyEdge: true });
            // 6h: the bow locked for the End says so (bowLock.ts), not "a bow would reach it".
            const held = !carriesBow(bot, entity) && holdsBowAndArrows(bot) ? bowHeldBack(bot, `attack on ${info.name} out of reach`, entity) : null;
            throw new ActionError("unreachable", `${info.name} stayed out of reach (${Math.round(distance)} blocks away, the bot builds nothing to get to it) for ${outOfReachMs / 1000} s${carriesBow(bot, entity) ? " with no clear shot" : held ? `; ${held}` : "; a bow would reach it"}`, {
              entity: describeEntity(bot, entity)
            });
          }
          if (inReach.ok && weapon && bot.heldItem?.name !== weapon) {
            // Building on the way (up to the sitting dragon's head) leaves a block in the hand: a hit
            // with it does 1 (4k). Taking the weapon starts its recharge over, as for a player.
            // Not in the air nor while the pathfinder builds: in reach at the top of a tower's jump,
            // the sword taken, the pathfinder's block back, the sword again every tick or two, and
            // the block not placed (4n: the climbing test's one run in 10 with no hit). At the head,
            // standing, the pathfinder is stopped above, and the sword taken then.
            if (!perched || (bot.entity.onGround && !bot.pathfinder.isMoving())) {
              await ready();
              lastSwing = Date.now();
            }
          } else if (inReach.ok && Date.now() - lastSwing >= pause) {
            // The dragon's head part has an id of its own: a hit there counts four times one on the body.
            // xh2: a look the keep holds is left to it (no turn at the hit).
            if (!keeper?.holds()) await bot.lookAt(inReach.point, true);
            let struck = true;
            // xh2 (fightLook.ts hitAllowed): no hit until the look the server has is on the box and settled; the keep (or the look
            // above) turns it on the ticks of the wait below.
            if (!dragon && !hitAllowed(bot, swingTarget)) {
              struck = false;
            } else {
              try {
                // 5j: near a mob to spare, the hit off the ground: the sword's sweep touches nothing (shield.ts strike).
                struck = dragon ? (bot.attack(swingTarget), true) : strike(bot, swingTarget);
              } catch (error) {
                // Moved out of reach or sight while turning: no swing this time.
                if (!(error instanceof ActionError) || error.code !== "unreachable") throw error;
              }
            }
            if (struck) lastSwing = Date.now();
          }
          keeper?.active(true);
          try {
            await sleep(ctx, 50);
          } finally {
            keeper?.active(false);
          }
        }
      } finally {
        keeper?.dispose();
        bot.removeListener("physicsTick", atRim);
        leaveFight?.();
        endGuard(bot);
        ctx.activity.fighting = false;
        ctx.activity.atDragonHead = 0;
        stopNavigation(bot);
        bot.pathfinder.setMovements(usual);
      }
    });
  } finally {
    death.dispose();
  }

  // The body lies there for a second after the death; programs that look right away should not see it.
  await waitFor(ctx, () => !bot.entities[entity.id], 1500, 50);
  await pickUpNewDrops(ctx, lastKnown, knownDrops);
  // 21f, the owner's word after z21a (endExit.ts homeKnobs.plainKill): the dragon killed by a plain attack (z21a's killing
  // blow, 4.9 s before the model's finish) goes home through the exit portal in the same call, as the portal fight's kill
  // does (unless the task names more to do in the End): into the portal, waiting in it until it lights.
  const home = homeKnobs.plainKill && isDragon(entity) ? await homeAfterKill(ctx) : null;
  return {
    killed: info.name,
    collected: gained(before, countInventory(bot.inventory.slots)),
    ...(arrows > 0 ? { arrowsShot: arrows } : {}),
    ...(healedFirst ? { healedFirst } : {}),
    ...(struckFirst.length > 0 ? { struckFirst } : {}),
    ...(home ? { home } : {})
  };
}

export interface ShootTargetResult extends ShootResult {
  collected: Record<string, number>;
  /** The target had died already (a reflex got it first); its drops were picked up. */
  alreadyDead?: boolean;
  /** The bot was too hurt to start the fight and healed first. */
  healedFirst?: Healed;
}

/** A target that had died before the action got to it: pick up what lies where it died. */
async function collectFromDeath(ctx: ActionContext, death: Death): Promise<{ killed: string; collected: Record<string, number> }> {
  const { bot } = ctx;
  const before = countInventory(bot.inventory.slots);
  const at = new Vec3(death.position.x, death.position.y, death.position.z);
  if (at.distanceTo(bot.entity.position) <= 24 && !leavesNoDrops(death)) await pickUpNewDrops(ctx, at, new Set());
  const collected = gained(before, countInventory(bot.inventory.slots));
  return { killed: death.name, collected };
}

/** Shoots at an entity (id or {name}) with the bow until it dies or the arrows given are gone, then picks up its drops. */
export async function shootTarget(ctx: ActionContext, target: unknown, options: ShootOptions = {}): Promise<ShootTargetResult> {
  const { bot } = ctx;
  let entity: Entity;
  try {
    entity = resolveTarget(bot, target);
  } catch (error) {
    if (error instanceof AlreadyDead) {
      const { killed, collected } = await collectFromDeath(ctx, error.death);
      return { target: killed, shots: 0, hits: 0, arrowsUsed: 0, killed: true, collected, alreadyDead: true };
    }
    throw error;
  }
  const info = describeEntity(bot, entity);
  if (info.kind === "item" || entity === bot.entity) {
    throw new ActionError("invalid_argument", `${info.name} cannot be shot at`);
  }
  // 12j: nor the dragon shot at while an end crystal may stand.
  refuseDragonFight(bot, entity);
  const healedFirst = options.heal === false ? null : await healBeforeFight(ctx, entity);
  if (info.kind === "neutral") provoke(bot, entity);
  const before = countInventory(bot.inventory.slots);
  const knownDrops = itemEntityIds(bot);
  let lastKnown = entity.position.clone();
  const tracker = setInterval(() => {
    if (entity.position) lastKnown = entity.position.clone();
  }, 100);
  let result: ShootResult;
  try {
    result = await shoot(ctx, entity, options);
  } finally {
    clearInterval(tracker);
  }
  if (result.killed && !leavesNoDrops(entity)) await pickUpNewDrops(ctx, lastKnown, knownDrops);
  const collected = gained(before, countInventory(bot.inventory.slots));
  delete collected.arrow;
  return { ...result, collected, ...(healedFirst ? { healedFirst } : {}) };
}
