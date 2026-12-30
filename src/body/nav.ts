import type { Bot } from "mineflayer";
import { cagePhase } from "./cagePhase";
import { Movements, goals, pathfinder } from "mineflayer-pathfinder";
import type { Block } from "prismarine-block";
import { Vec3 } from "vec3";
import { matchesName } from "../core/conditions";
import type { Vec3Like } from "../core/worldState";
import { guarded, insideHold, sleep, throwIfAborted, type ActionContext } from "./context";
import { currentKnobs, diagonalAgainstCurrent } from "./currentCorner";
import { ActionError } from "./errors";
import { fixPickaxeMaterials } from "./knowledge";
import { giveListenersRoom } from "./listenerRoom";
import { spareToolsWhenPathfinding } from "./tools";
import { blockSight, eyesAt, eyesOf } from "./vanilla";
import { builtTooHigh, cachedShooterSeeing, trailClimbGround } from "./climbRule";
import { builtOntoRim, cachedRimShooters } from "./blazeRim";
import { reactingOf, reactionGround, trailClimbOf } from "./reacting";
import { nearbyEntities } from "./observe";
import { DRAGON_PROOF_BLOCKS, PERCH_Y, perchY } from "./dragon";
import { dropTowards } from "./drops";
import { noteWalkWedged } from "./edgeStep";
import { boxInWater, goUnderWater, outOfWater, stepBlock, surfaceAt, swimAcross, swimWorse, underWaterGoTo, waterBetween, waterRun } from "./swim";
import { holdsWater } from "./breathing";
import { monumentKnobs, outToEdge, zoneNear } from "./monument";
import { afloatWanted } from "./underwater";
import { dragonReachStepCost } from "./dragonReach";
import { bearStepCost } from "./bears";
import { runGoalOrBridge, walkWithBridges } from "./lavaBridge";
import { trailWords } from "./trail";
import { followTrail, trailTick, type TrailFollow } from "./trailWalk";
import { boxInLava, diagonalPastLava, lavaBesideTheCellOver, lavaOverTheFeetBeside, lavaStreamBeside } from "./lavaFlow";
import { carriesWebCutter, cobwebKnobs, diagonalPastWeb, webDigCost, websPastDrop } from "./cobweb";
import { BOAT_MIN_DROP, boatDown, carriedBoat, landingFloor, recentRefusal } from "./boatDrop";
import { worldStepCache } from "./stepCostCache";
import { spawnBreakCost, spawnPlaceCost } from "./spawnCell";
import { portalFrameBreakCost } from "./portalFrame";
import { floatingDigCost, floatingFloorKnobs, floatingPlaceCost } from "./floatingFloor";
import { stillSearching, walkOnRules } from "./walkOn";
import { breathClouds, inCloud } from "./breath";
import { FallTracker, LOGGED_FALL, type FallRecord } from "./fallLog";
import { FIGHT_LANDING, edgeStrict, fightFloorBarred, fightFloorKnobs, floatingFallUnder, inFight } from "./fightEdge";
import { keepWalksAtTheSurface, runningWater, surfaceRule } from "./surfaceWalk";
import { swimOverBridges } from "./waterBridge";
import { PICKAXE_STONES, STONE_STAND_INS, carriedNow, pickaxeWantedFor, stoneKeepOf, stoneKept, type PickaxeNow } from "./pickaxePlan";
import { witchStepCost } from "./witchWays";
import { piglinStepCost } from "./piglinWays";
import { burningInTheGap, guardJumpKind, holdJumps, jumpFlightKept, jumpKnobs, jumpRefusal, jumpWatch, keepJumpsOnTheirLanding, leaveLongJumpsOut, livePath, plannedJump, simpleJump, tapPlan, underFire, updateJumpWatch, type JumpLimit } from "./jumps";
import { waitingOnPurpose } from "./standstill";
import { FLIGHT_STEERING, FLIGHT_WORST_FALL, installLavaGuard, lavaGuardOf } from "./lavaGuard";
import { fallBreakerOf } from "./fallBreak";
import { lavaCellStepKnobs, stepOutOfTheLavaReading } from "./lavaCellStep";
import { shutWallsWords, wallGuardBreak, wallGuardPlace, wallsToStayShut } from "./wallHold";
import { legsUnderWay, walkInLegs, type Aim } from "./walkLegs";
import { watchIceDrift } from "./iceDrift";
import { noStandOnStalks } from "./bamboo";
import { aimAtLadderFeet, climbControl, inClimbCell, ladderCatchesStep, noClimbTraps } from "./vines";
import { shutPortalsWhileHeld } from "./netherExit";
import { voidAllowedEvery, voidDeathKnobs } from "./voidDeath";
import { minYOf } from "./floorDig";
import { QUICK_PLAN_MS, spawnerWalkKnobs, spawnerWalkOf, takeQuickPlan } from "./spawnerWalk";
import { diagonalPastRaisedCorner, digThePostFirst, forgetPost, lowerLeftUpOnWalk, markPost, postInTheCell, shieldLeftUp, stateBoxes, wedgeKnobs, wedgeSteps, type CellAt, type CellBox } from "./wedge";
import { joinPathBudget, pathTurn } from "./pathBudget";
import type { EdgeState } from "./boatEdge";
import { keepWalksOffWebs } from "./webWalks";
import { climbDigRule } from "./climbDig";
import { installSwimStroke, keepGlide, stageEndsAfloat, strokeThroughStage } from "./swimStroke";
import { walkStage } from "./walkFlow";
import { outOfRunFirst } from "./runLip";
import { crouchTick, planCrouchMoves, type CrouchMove } from "./crouch";

const PROTECTED_BLOCKS = ["crafting_table", "furnace", "blast_furnace", "smoker", "chest", "trapped_chest", "barrel", "*_bed", "*shulker_box", "enchanting_table", "anvil", "brewing_stand", "torch", "wall_torch"];
const STUCK_AFTER_MS = 12000;
/** Getting this far from where the bot last made progress counts as new progress. */
const STUCK_MIN_MOVE = 1.5;
/** 8k: afloat, a place progress was made at counts as one the bot has been at for this long (and the watch stays so armed that long after). */
export const STUCK_RECENT_MS = 30000;

/**
 * Decides whether navigation still gets anywhere. Progress means ending up somewhere else,
 * not merely moving: a bot that steps back and forth between two blocks is as stuck as one
 * that stands still, and it used to keep a goal alive until the program's time limit.
 * 8k: afloat (in water off the ground, now or within the last STUCK_RECENT_MS) also somewhere it has not been in that
 * time: at z3a-s1's river the plugin's way alternated between one along the bed and one up the bank and back down, the
 * bot between its spot afloat and the bank 2.4 apart every 3.5 s, and each leg counted as progress for 3 minutes. A
 * walk that has not been afloat for that long (every walk on land, wading in the shallows) is judged exactly as before
 * (the owner's rule: a hardening touches only what it is for).
 */
export class ProgressWatch {
  private anchor: Vec3Like;
  private anchoredAt: number;
  /** Armed (afloat within recentMs): the places progress was made at, with when. */
  private recent: Array<{ p: Vec3Like; at: number }> = [];
  private afloatAt = -Infinity;

  constructor(position: Vec3Like, now: number, private readonly stuckAfterMs = STUCK_AFTER_MS, private readonly minMove = STUCK_MIN_MOVE, private readonly recentMs = STUCK_RECENT_MS) {
    this.anchor = { x: position.x, y: position.y, z: position.z };
    this.anchoredAt = now;
  }

  /** Feed the current position (`afloat`: the body in water off the ground there); returns true once there has been no progress for too long. */
  update(position: Vec3Like, digging: boolean, now: number, afloat = false): boolean {
    const away = (a: Vec3Like): boolean => Math.hypot(position.x - a.x, position.y - a.y, position.z - a.z) >= this.minMove;
    if (afloat) this.afloatAt = now;
    const armed = now - this.afloatAt <= this.recentMs;
    this.recent = armed ? this.recent.filter((r) => now - r.at <= this.recentMs) : [];
    const moved = away(this.anchor) && this.recent.every((r) => away(r.p));
    // Digging through an obstacle takes time on the spot, so it counts as progress too.
    if (moved || digging) {
      if (moved) {
        this.anchor = { x: position.x, y: position.y, z: position.z };
        if (armed) this.recent.push({ p: this.anchor, at: now });
      }
      this.anchoredAt = now;
      return false;
    }
    return now - this.anchoredAt >= this.stuckAfterMs;
  }
}

/** A goTo({x, z}) swims across a stretch of water this long or longer by default (4o2, measured). */
export const SWIM_ACROSS_FROM = 8;

export interface GoToOptions {
  /** How close is close enough, in blocks. Default 1. Use 0 to stand in exactly that block. */
  range?: number;
  timeoutMs?: number;
  /** Under water (4o): swim with air stops, tunnel under the sea bed, dive to the sea bed and dig down from there, or (default) by the place. */
  underWater?: "swim" | "tunnel" | "dive" | "auto";
  /** With no way on land, plan one with lava bridges and build them (5q, lavaBridge's walkWithBridges); default true. The fortress search's hops pass false. */
  bridges?: boolean;
  /** With no way on land to a goal 4 or more below and a boat carried: down by boat (5t, boatDrop.ts); default true. */
  boat?: boolean;
  /** The boat lands no lower than this (the fortress search's floor above the lava sea). */
  boatLowestY?: number;
}

export interface GoToResult {
  position: Vec3Like;
  /** Remaining distance to the target. */
  distance: number;
  /** Under water (4o): the way taken, and where the air came from on it; "boat" when it went down by boat on the way (5t). */
  way?: "swim" | "tunnel" | "dive" | "boat";
  /** The boat descents on the way (5t): how far down, where the boat came to rest, the boat picked up again. */
  boat?: Array<{ height: number; landedAt: Vec3Like; boatBack: boolean }>;
  air?: string[];
  /** Seconds waited for a cloud of the dragon's to go: every way from here went through it (4p). */
  waitedForCloud?: number;
  /** 6b: a fall of 5 or more on the way that still ended at the goal (one that did not is an error). */
  fell?: { blocks: number; from: Vec3Like; to: Vec3Like; landedIn: string };
  /** 6m: how the bot got out of the water onto dry land on the way (the walk from the water got nowhere), or off a stream at the end. */
  outOfWater?: string;
  /** 7m: across the water by boat on the way (boatWater.ts): blocks rowed, seconds in the boat, where it got out, the boat back. */
  rowed?: { blocks: number; seconds: number; out: string; boatBack: boolean };
  /** mount2: the way was the vehicle's the bot sits in the first seat of (steer.ts): rowed in a boat, ridden on a saddled horse; the bot is still on it. */
  rode?: { vehicle: string; blocks: number; seconds: number };
  /** 19e: at FOOD OUT out of a fortress first the fastest way (api.ts, bastion.ts fortressFoodLeaving): the walk's words. */
  outOfFortress?: string;
  /** mon1: the end lay in an ocean monument's reach (its guardians' 16, its elder guardians' 50): where the way ended instead. */
  monument?: string;
  /** 25e: in the Nether, the known way followed first (trailWalk.ts): how much of it, and where it was lost. */
  trail?: string;
}

/**
 * 7m: across open water by a carried boat (boatWater.ts rowTo) when it helps (boatAcrossHelps: a boat, no
 * reflex steering, BOAT_ACROSS_FROM or more of water on the way); null when it does not or the boat could
 * not be set or got into (the swim or the walk then). 16g: `run`, the stretch as the water's edge read it (boatEdge.ts),
 * for the one at the feet's height; `why` gets the reason a crossing that was tried failed.
 */
async function rowAcross(ctx: ActionContext, target: { x: number; z: number; y?: number }, range: number, options: GoToOptions, run?: number, why?: string[]): Promise<GoToResult["rowed"] | null> {
  const { bot } = ctx;
  if (options.boat === false) return null;
  const { boatAcrossHelps, rowTo } = await import("./boatWater");
  if (!boatAcrossHelps(bot, run ?? waterRun(bot, { x: target.x, y: bot.entity.position.y, z: target.z }), reactingOf(bot) !== null)) return null;
  try {
    const r = await rowTo(ctx, target, { range: Math.max(range, 1.5), ...(options.timeoutMs ? { timeoutMs: options.timeoutMs } : {}) });
    return { blocks: r.rode, seconds: r.rideSeconds, out: r.out, boatBack: r.boatBack };
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    why?.push(error.message);
    return null;
  }
}

/** 16g: the crossings of one goTo joined (blocks and seconds summed, the last one's way out, every boat back). */
function joinRows(a: GoToResult["rowed"] | null | undefined, b: GoToResult["rowed"] | null | undefined): GoToResult["rowed"] | null {
  if (!a || !b) return a ?? b ?? null;
  return { blocks: Math.round((a.blocks + b.blocks) * 10) / 10, seconds: Math.round((a.seconds + b.seconds) * 10) / 10, out: b.out, boatBack: a.boatBack && b.boatBack };
}

/** 16g: one goTo's stops at the water's edge (boatEdge.ts) and what they rowed. */
interface EdgeRows {
  state: EdgeState;
  rowed: GoToResult["rowed"] | null;
}

function edgeRows(): EdgeRows {
  return { state: { tries: 0, failedAt: [], fired: null }, rowed: null };
}

/**
 * 16g (boatEdge.ts, docs/phases/16g.md): goTo's walk toward `target` watched for the water's edge before a long stretch with a
 * boat carried; stopped there, the crossing from there (rowAcross: the boat set, rowed, the landing, the take-back), then the
 * walk again from where it got out (none when `there`). A stop that rowed nothing is said, and the walk swims on from there as
 * before. Not where goTo takes no boat (`boat: false`) or the swim is the caller's choice (`underWater` set).
 */
async function walkRowingAtEdges(ctx: ActionContext, target: { x: number; z: number; y?: number }, range: number, options: GoToOptions, edges: EdgeRows, there: () => boolean, walk: () => Promise<number>): Promise<number> {
  const { bot } = ctx;
  if (options.boat === false || !(options.underWater === undefined || options.underWater === "auto")) return walk();
  const { boatEdgeKnobs, watchTheEdge } = await import("./boatEdge");
  if (!boatEdgeKnobs.edge) return walk();
  for (;;) {
    const watch = watchTheEdge(ctx, target, edges.state);
    let fired: EdgeState["fired"] = null;
    try {
      return await walk();
    } catch (error) {
      fired = edges.state.fired;
      if (!fired || ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    } finally {
      watch.stop();
      edges.state.fired = null;
    }
    edges.state.tries++;
    const why: string[] = [];
    const r = await rowAcross(ctx, target, range, options, fired.run, why);
    throwIfAborted(ctx);
    if (r) edges.rowed = joinRows(edges.rowed, r);
    else {
      edges.state.failedAt.push(fired.at);
      const { noteBoatWater } = await import("./boatWater");
      noteBoatWater(bot, `not rowed from the water's edge at ${fmtPos(bot.entity.position)}: ${why.join("; ").slice(0, 200) || "the crossing not taken here"}; the walk on as before`);
    }
    if (there()) return 0;
  }
}

/** 15e: the boat crafted before a walk across a long stretch with none carried (boatCraft.ts boatFirst); not where goTo takes no boat. */
async function boatFirstOf(ctx: ActionContext, target: { x: number; z: number }, options: GoToOptions): Promise<void> {
  if (options.boat === false) return;
  const { boatFirst } = await import("./boatCraft");
  await boatFirst(ctx, target, reactingOf(ctx.bot) !== null);
}

/** mount1: a walk goes round a boat or a raft that stands in its way (off: through its cells, as before the round). */
export const boatWallKnobs = { round: true };

/** Loads the pathfinder and sets how the bot is allowed to move. Call once per bot. */
export function setupNavigation(bot: Bot): void {
  // lis1: room for the listeners below before the first of them, for a bot with no body too (listenerRoom.ts).
  giveListenersRoom(bot);
  fixPickaxeMaterials(bot.registry);
  bot.loadPlugin(pathfinder);
  const movements = new Movements(bot);
  movements.canDig = true;
  movements.allowSprinting = true;
  movements.allowParkour = true;
  movements.allow1by1towers = true;
  movements.maxDropDown = 4;
  // No drop into water from higher than that either (the plugin's default allows any height): in
  // 5i's r1 run 4 a walk dropped 12 blocks into a cave pool it found no way out of and drowned there.
  movements.infiniteLiquidDropdownDistance = false;
  // Towers and bridges of what the dragon cannot break first, when carried (dragon.ts); the
  // plugin's own list is dirt, then cobblestone, and it uses the first it finds in that order.
  const dragonProof = DRAGON_PROOF_BLOCKS.map((name) => bot.registry.itemsByName[name]?.id).filter((id): id is number => id !== undefined);
  (movements as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks.unshift(...dragonProof);
  keepStoneForPickaxes(movements);
  // Do not break blocks that would let water or lava flow in.
  movements.dontCreateFlow = true;
  // 10x: nor one with lava beside the open cell over it (lavaFlow.lavaBesideTheCellOver; the plugin's rule sees lava over
  // the block and beside it only): z10n-s1's walk dug a trench beside two lava falls' landings and burned in it.
  movements.exclusionAreasBreak.push(lavaOverDigRule(stateLookup(bot)));
  // Prefer walking around water over swimming through it (not in the plugin's typings).
  (movements as unknown as { liquidCost: number }).liquidCost = 4;
  // The pathfinder digs through anything diggable in its way; keep it off things the bot placed on purpose.
  for (const block of bot.registry.blocksArray) {
    if (PROTECTED_BLOCKS.some((pattern) => matchesName(pattern, block.name))) {
      movements.blocksCantBreak.add(block.id);
    }
  }
  keepOffLavaAndFire(bot, movements);
  holdReactionsToTheClimbRule(bot, movements);
  // mount1 (mount.ts, docs/phases/mount1.md): a boat or a raft is a wall to a player (the server sets a move into its box
  // back), and to the plugin's search an entity is a cell that costs 1: off the boat of another player, set down beside
  // it by the game, a walk whose way led through the boat made "no progress for 12 s" (seatMount1.itest.ts). Their cells
  // cost 100 each (the plugin's own price for an entity to avoid): gone round wherever there is a way round.
  movements.entitiesToAvoid = { has: (name: string) => boatWallKnobs.round && /(_boat|_raft)$/.test(name) } as Set<string>;
  // 13h, the owner's "Portal refused": in the End run no walk through a nether portal out of the Nether while
  // mc.enterPortal refuses the way out (netherExit.ts: its cells avoided then).
  shutPortalsWhileHeld(bot, movements);
  // 8k: in water only the ways the body can follow, at the surface (z3a-s1's river: its way along the bed, the plants on it air to the plugin).
  keepWalksAtTheSurface(bot, movements);
  // 13f, the owner's word (2026-11-28: in open water swim, never bridge over it; round drowned): no planned block over open
  // water in the overworld, a swim's step by a drowned dearer, on every walk but the flight from drowned (waterBridge.ts).
  swimOverBridges(bot, movements, () => (reactingOf(bot) === "flee_drowned" ? "the flight from drowned" : null));
  // 6e: no tower or bridge block into the spawn point's room, no dig of the block under it (spawnCell.ts).
  movements.exclusionAreasPlace.push(spawnPlaceCost(bot));
  movements.exclusionAreasBreak.push(spawnBreakCost(bot));
  // frame1: no dig of a Nether portal's frame (portalFrame.ts).
  movements.exclusionAreasBreak.push(portalFrameBreakCost(bot));
  // 11m (z10y-s5: the walk of the program after the hold dug the bot's own head wall with two wither skeletons at it, and one
  // came over it): no dig of the bot's own walls, nor a tower step up out of them, while two or more that strike stand at
  // them (wallHold.ts).
  movements.exclusionAreasBreak.push(wallGuardBreak(bot));
  // 20e (cobweb.ts webDigCost, cobwebKnobs.swordOnly; the owner's word after z20a-s1): a cobweb in a walk's way is dug only
  // with a sword carried; with none the way goes round it or is none. 20e2 (cobwebKnobs.shears, the owner's word): or shears.
  movements.exclusionAreasBreak.push((block: { name?: string }) => (cobwebKnobs.swordOnly && block.name ? webDigCost(block.name, () => carriesWebCutter(bot)) : 0));
  movements.exclusionAreasPlace.push(wallGuardPlace(bot));
  // 21e (climbDig.ts climbDigRule, floodClimbKnobs.waterlogged; z21d: the climb dug the block under a waterlogged glow lichen
  // on a flooded cave's floor): in the climb to the surface no dig of a block that a block holding water touches over it or beside it.
  movements.exclusionAreasBreak.push(climbDigRule(bot));
  // The rules that read the world alone (lava under and beside, the exit portal, the void's edge,
  // the cliff edge's verdict) cached per cell, forgotten when a block they read changes
  // (stepCostCache.ts): the plugin asks them for every block of every move it weighs, some 60 times
  // a visited node, and in a basalt delta a search spent 7 of its 10 s in them and timed out (5k).
  const world = worldStepCache(bot);
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const dimension = (): string => String(bot.game?.dimension ?? "");
  // Lava in two parts (5q, the owner's word; walkModeOf): what no walk does in any mode (into lava or
  // fire, over a column down to lava, a fire put out first), and lava beside, weighed only in danger.
  const stepRule = world.cell([
    (block) => (block.position ? lavaNeverCost(lookup, block.position) : 0),
    (block) => (block.position ? voidEdgeStepCost(dimension(), lookup, block.position) : 0)
  ]);
  movements.exclusionAreasStep.push(stepRule);
  // The exit portal's cost (reads no block, so no cache), off on the way home through it once the dragon is dead (14m,
  // walkHome): with 40 a step every cell round the fountain is, a walk of two onto its rim planned out of its time.
  movements.exclusionAreasStep.push((block) => (block.position && !homeWalks.has(bot) ? exitPortalStepCost(dimension(), block.position, perchY(bot)) : 0));
  const lavaSides = world.cell([(block) => (block.position ? lavaBesideCost(lookup, block.position) : 0)]);
  movements.exclusionAreasStep.push((block) => (walkModeOf(bot) === "danger" ? lavaSides(block) : 0));
  // The columns beside a cell looked at once, not for every cell weighed beside them (5j: the look of
  // up to 8 x 21 blocks a cell slowed the search from 2.6k to 1.6k cells a second; it kept them a
  // second), now kept until a block in them changes (5k). The edge verdict is cached per cell; whether
  // it is weighed (near the bot, or a walk to a goal within 24: edgeWeighed) is asked on every call.
  const deadly: DeadlyColumn = world.column(deadlyColumn);
  const edge = world.cell([(block) => (block.position ? cliffEdgeStepCost(dimension(), lookup, block.position, deadly) : 0)]);
  // The edge weighed in danger only, and dearer there (5q, the owner's word): calm, a fortress's edge
  // over the lava is walked as a player walks it.
  const gated = gatedEdgeRule(() => bot.entity?.position ?? null, () => (bot.pathfinder?.goal as GoalPoint | null) ?? null, edge);
  movements.exclusionAreasStep.push((block) => (walkModeOf(bot) === "danger" ? gated(block) * DANGER_EDGE_FACTOR : 0));
  // At low health no step beside lava (5k, the coordinator's call: r2's run b died at health 2 on a
  // goTo beside lava, one touch). Whether lava is beside a cell is cached; the health is asked on
  // every call, outside the cache, as the edge gate is.
  const besideLava = world.cell([(block) => (block.position && lavaBeside(lookup, block.position) ? 1 : 0)]);
  movements.exclusionAreasStep.push(lowHealthLavaRule(() => bot.health, besideLava));
  // 6d: in every mode no step beside running lava at the body's height (lavaFlow.lavaStreamBeside): a touch is 19 health bare.
  movements.exclusionAreasStep.push(world.cell([(block) => (block.position && lavaStreamBeside(lookup, block.position) ? FORBIDDEN : 0)]));
  // 9v: and none on a floor lower than a lava's top beside it at the floor's level (lavaFlow.lavaOverTheFeetBeside: soul
  // sand by a source at its level, the source's top 1/72 over the feet): the box there touches it as 6d's does (z9s-s6).
  movements.exclusionAreasStep.push(world.cell([(block) => (block.position && lavaOverTheFeetBeside(lookup, block.position) ? FORBIDDEN : 0)]));
  // 5s: at low health a step beside a drop that health does not outlive is priced as a deadly edge
  // (5p's r1 R168: "doomed to fall by Skeleton", an arrow's push off a 6.3 drop in a cave at
  // health 1.5, in take_cover). The deepest drop beside a cell is cached; the health is asked on each
  // call, and it is weighed where the edge cost is (near the bot, or on a walk to a goal within 24).
  // Above that health it is one comparison a cell (the planner asks for every block of every move).
  const dropBeside = world.cell([(block) => (block.position ? deepestDropBeside(lookup, block.position) : 0)]);
  const lowEdge = gatedEdgeRule(() => bot.entity?.position ?? null, () => (bot.pathfinder?.goal as GoalPoint | null) ?? null, lowHealthEdgeRule(() => bot.health, () => String(bot.game?.dimension ?? ""), dropBeside));
  movements.exclusionAreasStep.push((block) => (bot.health > LOW_HEALTH_EDGE ? 0 : lowEdge(block)));
  // A fortress's own blocks weigh FORTRESS_DIG_COST each to dig (5q, the owner's item): its corridors
  // and bridges walked, not tunnels dug through its walls (fortressDigCost).
  movements.exclusionAreasStep.push(fortressDigCost);
  // While the dragon is on the exit portal, no step into its reach (4n; dragonReach.ts).
  movements.exclusionAreasStep.push((block) => (block.position ? dragonReachStepCost(bot, block.position) : 0));
  // 7o: a step within 16 of a polar bear family (an adult about its cub) costs a little more: round them where that is not much longer (bears.ts).
  movements.exclusionAreasStep.push(bearStepCost(bot));
  // 9e, the owner's word (2026-11-24: witches walked round where that can be): a step a witch sees costs more, within its
  // throw most: round its sight where that is not much longer (witchWays.ts witchStepCost).
  movements.exclusionAreasStep.push(witchStepCost(bot));
  // 20d (z20g-s8, the handoff's fix: without a golden helmet keep away from piglins): in the Nether with no gold worn, a step
  // within 16 of a piglin costs as a bear family's: round them where that is not much longer (piglinWays.ts piglinStepCost).
  movements.exclusionAreasStep.push(piglinStepCost(bot));
  const placeRule = (block: { position?: Vec3 }): number => (block.position ? bridgeOverDropCost(lookup, block.position, deadly) : 0);
  movements.exclusionAreasPlace.push(placeRule);
  // 23a (floatingFloor.ts; the owner's words after z23c): no planned block that touches a floating falling block or is set from
  // one (floatingPlaceCost; floatingFloorKnobs.noPlace), and no dig of a block under or beside one (floatingDigCost, the
  // plugin's can't-break; floatingFloorKnobs.noDig): the body refuses them (vanilla.ts). Both cached per cell.
  const floatPlace = world.cell([(block) => (block.position ? floatingPlaceCost(lookup, block.position) : 0)]);
  movements.exclusionAreasPlace.push((block) => (floatingFloorKnobs.noPlace ? floatPlace(block) : 0));
  const floatDig = world.cell([(block) => (block.position ? floatingDigCost(lookup, block.position) : 0)]);
  movements.exclusionAreasBreak.push((block: { position?: Vec3 }) => (floatingFloorKnobs.noDig ? floatDig(block) : 0));
  // 23a3 (fightEdge.ts floatingFallUnder, fightFloorKnobs.plan; docs/phases/23a3.md, the defend's chase back onto z23c's band and
  // a blow over its edge into the lava): while the bot fights (inFight), no step onto a cell whose floor is a floating falling
  // block over lava or fire, or over a drop the health does not outlive. What lies under the floor is cached per cell; the
  // fight and the health are asked on every call, outside the cache, the fight first (out of a fight no look at all).
  const fightFall = world.cell([(block) => (block.position ? floatingFallUnder(lookup, block.position) : 0)]);
  movements.exclusionAreasStep.push((block) => (fightFloorKnobs.plan && inFight(bot) && fightFloorBarred(fightFall(block), bot.health) ? FORBIDDEN : 0));
  // The rules a plan with lava bridges eases (bridgingMovements, 5q).
  navRules.set(bot, { step: stepRule, place: placeRule });
  bot.pathfinder.setMovements(movements);
  bot.pathfinder.thinkTimeout = 10000;
  // After the pathfinder's own tick (its listener is older): no step backwards off a deadly edge
  // without sneak (5j; backEdgeGuard).
  // And the plugin's recentring kept on the floor (5q; keepTheRecentringOnTheFloor), in the same
  // listener: one listener more on physicsTick and every goTo's tick count warned of a leak.
  const recentring = keepTheRecentringOnTheFloor(bot);
  // 11j, the owner's word (2026-11-26: never a walk into lava): the last line under every movement (lavaGuard.ts). The keys
  // every steering sets are its intended keys; at the end of each physics tick (after every listener of it) and when they
  // change between ticks, the guard follows the next tick with them and the let-go after it to rest with the body's
  // physics (or holds on a move it let through), and gives the physics the let-go (sneak held) or the brake instead when
  // that way touches lava or ends in a fall that kills (the owner's word widened: onto ground by the health and the armour,
  // into the void). Installed before the drift's hold, whose wrapper of setControlState sits outside it; its let-go is the
  // step guard's for the reflexes' walks (keysLetGoAt).
  installLavaGuard(bot, {
    onLetGo: () => keysLetGo.set(bot, Date.now()),
    // The owner's word widened (11j): a fall that kills is held back too, but for a drop drops.ts takeDrop announced.
    dropAnnounced: () => fallBreakerOf(bot)?.dropExpected === true,
    // 11i: the fall reflex's steer back into the water a push took the body out of is a reaction the guard lets be.
    steeringBack: () => fallBreakerOf(bot)?.steeringBack === true,
    // 17e: a step off the body announced (expectStepOff: the clutch drop's take-off, a drop's, a portal's) is no flight's
    // fall that hurts (lavaGuard.ts FLIGHT_HURTING_FALL): the clutch's 4 with its block, the owner's own exception; not a
    // clutch's take-off with no block to place (noteClutchBlock).
    stepOffExpected: () => (stepOffExpected.get(bot) ?? 0) > Date.now() && !((clutchBlockless.get(bot) ?? 0) > Date.now()),
    // gap1b (clutchDrop.ts flightDropCatch, the owner's word on tobycm1 run 02): a flight's drop of 4 the clutch catches with a block.
    flightDrop: (cell, fall) => flightDropCatchers.get(bot)?.(cell, fall) === true,
    // 19h3 (voidDeath.ts, the owner's word): in the End with none of the means against the crystals (a death allowed there,
    // crystalBook.ts deathAllowed) a way into the void is let through; asked at most every 250 ms.
    voidAllowed: voidAllowedEvery(bot),
    // 12k: a long one only where the jumps' rules let it be taken now (jumps.ts guardJumpKind): its flight held to its landing.
    jumpPlanned: () => {
      const jump = plannedJump(bot);
      if (!jump || jump.simple) return guardJumpKind(jump, null);
      return guardJumpKind(jump, underFire(bot), (bot.pathfinder?.movements as { jumpLimit?: JumpLimit } | undefined)?.jumpLimit);
    }
  });
  // 6b: no drift off an edge with the keys let go (holdTheDriftAtEdges), in the same listener.
  const driftHold = holdTheDriftAtEdges(bot);
  // 19f4 (vines.ts climbControl, docs/phases/19f4.md): the owner's word 78, with the keys let go in a climb cell over no floor
  // sneak held (the hold on); 79, the plugin's way down a column of climb plants walked as a player climbs down (its keys over
  // the plugin's, the next target its live path's first: jumps.ts tapPlan). In the same listener, after the drift's hold.
  tapPlan(bot);
  const climbHold = climbControl(bot, () => livePath(bot)[0] ?? null);
  // 6b: no step that misses its landing (keepStepsOnTheirLanding), before the drift's hold.
  const stepHold = keepStepsOnTheirLanding(bot, () => movements.maxDropDown, () => driftHold.holding());
  // 11a: no node after a dig or placement aimed at its raw corner over a deadly drop (centreRawCornersOverDrops).
  centreRawCornersOverDrops(bot);
  // ladder1 (vines.ts ladderFootNodes): a plan's node in a ladder's foot aimed at its floor, not at the ladder's top.
  aimAtLadderFeet(bot);
  // 13r: no jump left held by a tower step whose plan is gone (releaseStaleJump).
  releaseStaleJump(bot);
  // 10c: the parkour jump's take-off (jumps.ts holdJumps): not a long one under fire, none onto a hostile, none into a shot.
  const jumpHold = holdJumps(bot);
  // 11e: a simple jump over lava onto a landing one deep with lava past it kept on its way when the plan changes in its
  // flight (jumps.ts keepJumpsOnTheirLanding), after the take-off's hold.
  const jumpKeep = keepJumpsOnTheirLanding(bot, (cell) => lavaNeverCost((p) => bot.blockAt(p), cell) >= FORBIDDEN);
  let ticks = 0;
  // The physicsTick listeners counted (5p): 8 to 10 for good with the reflexes and an eval run, a goTo's tick count
  // and a pillar's step on top; 24 for good since (lis1). The bound is listenerRoom.ts's, set at the top.
  bot.on("physicsTick", () => {
    if (BACK_EDGE_GUARD && backOffDeadlyEdge(bot)) bot.setControlState("back", false);
    recentring();
    stepHold();
    // 10c: what can hit the bot in a jump's flight, looked at every 4 ticks (the plan's rule reads it).
    if (ticks % 4 === 0) updateJumpWatch(bot);
    jumpHold();
    jumpKeep();
    driftHold();
    climbHold();
    if (ticks++ % 5 === 0) updateWalkMode(bot);
    // 25e (trailWalk.ts): the Nether's known way, the cell the feet stand on, in this listener (5p: no listener more).
    trailTick(bot);
    // crouch1 (crouch.ts): a crouching move's keys over the plugin's, shift let go after it, the pose's height and eyes; last.
    crouchTick(bot, bot.pathfinder?.isMoving?.() ? (livePath(bot)[0] as CrouchMove | undefined) : undefined);
  });
  // swim1 (swimStroke.ts): the stroke across open water on the plugin's ways, a listener after the plugin's and this one.
  installSwimStroke(bot);
  // When it digs its way, the pathfinder too keeps the iron pickaxe for what needs it.
  spareToolsWhenPathfinding(bot);
  // w12: its searches share the process's thread with those of the other bots in it (pathBudget.ts).
  bot.once("end", joinPathBudget(bot));
  // 10j (walkOn.ts, clutchDrop.ts): the plain blocks the body carries to build with, a block into a plant's or a snow
  // layer's cell as a player's, the 4-high drop onto a block placed in the fall, and the plugin's goto that waits for
  // its search (no "no move from here" while it searches on).
  walkOnRules(bot, movements, treadWhilePlanning);
  // crouch1 (crouch.ts, the owner's word after Toby's marketplace): through a gap only a crouching body fits (1.5 high: a slab
  // under the feet or over the head), with no dig and no block; before the wrappers below, so that theirs hold for it too.
  planCrouchMoves(movements);
  // 19f: no planned stand on a bamboo stalk (bamboo.ts), over every move the wrappers above add.
  noStandOnStalks(bot, movements);
  // 20e: no drop beside a cobweb, over the drop the clutch's wrapper above leaves (walkOn.ts planClutchDrops).
  keepDropsOffWebs(bot, movements);
  // 19f2: no planned jump with a vine over its gap, no diagonal past a corner beside a vine column under a ceiling
  // (vines.ts), over every move above.
  noClimbTraps(bot, movements);
  // wedge1 (wedge.ts post): after a wedge beside a fence or a wall in the start cell, the moves from it dig it first.
  digThePostFirst(bot, movements);
  // 20e6 (webWalks.ts, the owner's word on 20e4's questions 3 and 5): with neither a sword nor shears carried, no move over a
  // cobweb and none whose dig a web hides from the eyes, over every move above (the last wrapper: it sees their digs).
  keepWalksOffWebs(bot, movements);
}

/**
 * 20e (cobweb.ts websPastDrop, cobwebKnobs.dropClear; the owner's word after z20a-s1: walking, never into a web): a drop down a
 * ledge with a web in the cell beyond its landing at a height the box falls past (the run off the ledge carries the box a
 * quarter block on, into it) cuts that web first from the ledge, as the move's own dig (the plugin's safeOrBreak with the break
 * rules: a sword, cobwebKnobs.swordOnly), else is no step. Over the movements' drop as it stands (the clutch's wrapper replaces
 * the plugin's with its own, so this one comes after it, setupNavigation); the clutch drop's own moves as they are. On the
 * movements given, an own property: their copies take it along.
 */
export function keepDropsOffWebs(bot: Pick<Bot, "world" | "registry" | "blockAt">, movements: Movements): void {
  type Node = { x: number; y: number; z: number };
  type Drop = Node & { toBreak: Node[]; cost: number; clutch?: unknown };
  type Self = { getMoveDropDown(node: Node, dir: Node, neighbors: Drop[]): void; getBlock(node: Node, dx: number, dy: number, dz: number): unknown; safeOrBreak(block: unknown, toBreak: Node[]): number };
  const web = bot.registry.blocksByName.cobweb;
  if (!web) return;
  const isWeb = (p: Vec3): boolean => {
    const world = bot.world as { getBlockStateId?: (p: Vec3) => number | undefined } | undefined;
    if (!world?.getBlockStateId) return bot.blockAt(p)?.name === "cobweb";
    const id = world.getBlockStateId(p);
    return typeof id === "number" && id >= web.minStateId && id <= web.maxStateId;
  };
  const before = (movements as unknown as Self).getMoveDropDown;
  (movements as unknown as Self).getMoveDropDown = function (this: Self, node: Node, dir: Node, neighbors: Drop[]): void {
    const from = neighbors.length;
    before.call(this, node, dir, neighbors);
    if (!cobwebKnobs.dropClear) return;
    for (let i = neighbors.length - 1; i >= from; i--) {
      const next = neighbors[i];
      if (next.clutch) continue;
      let extra = 0;
      let refused = false;
      for (const c of websPastDrop(isWeb, node, dir, next.y, next.toBreak)) {
        // The plugin's own: 100 for a block it may not break.
        const cost = this.safeOrBreak(this.getBlock(c, 0, 0, 0), next.toBreak);
        if (cost >= 100) refused = true;
        extra += cost;
      }
      if (refused) neighbors.splice(i, 1);
      else next.cost += extra;
    }
  };
}

type ScaffoldItem = { name: string; type: number };
type Scaffolding = { bot: Bot; scafoldingBlocks: number[]; getScaffoldingItem(): ScaffoldItem | null };

/**
 * 9f: the stone for the next pickaxes kept back from the plugin's towers and bridges (pickaxePlan.ts's stoneKept): its
 * pick (the first of its list carried: end stone, dirt, cobblestone) when that is a stone-type block and the stone is
 * down to STONE_KEPT gives way to a block of its list that is none, else to netherrack carried (z7b-s6's towers took
 * the last 20 cobblestone with 100 netherrack carried). The plan counts the blocks as before (the plugin's own count);
 * only what is placed changes. An own property: the copies (Object.assign of the movements) take it along with their
 * own list (an empty list still gives none).
 */
export function keepStoneForPickaxes(movements: Movements): void {
  const m = movements as unknown as Scaffolding;
  const own = Object.getPrototypeOf(movements).getScaffoldingItem as (this: Scaffolding) => ScaffoldItem | null;
  m.getScaffoldingItem = function (this: Scaffolding): ScaffoldItem | null {
    const item = own.call(this);
    if (!item || !PICKAXE_STONES.includes(item.name)) return item;
    const carried = carriedNow(this.bot);
    // 20d2: in the Nether the overworld's stone kept too, whatever blackstone is carried (pickaxePlan.ts cobbleKeepKnobs).
    if (!stoneKept(carried, stoneKeepOf(this.bot))) return item;
    const items = this.bot.inventory.items();
    const listed = this.scafoldingBlocks.map((id) => items.find((i) => i.type === id && !PICKAXE_STONES.includes(i.name))).find((i) => i !== undefined);
    return listed ?? items.find((i) => STONE_STAND_INS.includes(i.name)) ?? item;
  };
}

type ExclusionRule = (block: { position?: Vec3 }) => number;
const navRules = new WeakMap<Bot, { step: ExclusionRule; place: ExclusionRule }>();

/** Besides the plugin's own, what a plan with lava bridges counts as blocks to bridge with (lavaBridge's BRIDGE_BLOCKS). */
const BRIDGE_SCAFFOLD = ["netherrack", "cobbled_deepslate", "blackstone", "stone", "andesite", "diorite", "granite", "deepslate", "basalt"];
/** What a lava bridge's block costs a plan that may bridge (bridgingMovements): the step's, the cells over the gap (each), the placing. */
export const BRIDGE_CELL_COST = 1;
export const BRIDGE_PLACE_COST = 1;

/**
 * A cell a lava bridge's walk may pass (5q; bridgingMovements): not burning itself, nor the cell
 * under it (the block the bridge places there stands a block above the lava at least, as the lava
 * bridge's own routine has it).
 */
export function bridgeableCell(blockAt: BlockLookup, cell: Vec3): boolean {
  const here = blockAt(cell);
  const under = blockAt(cell.offset(0, -1, 0));
  return !!here && !!under && !BURNING.has(here.name) && !BURNING.has(under.name) && under.boundingBox === "empty";
}

/**
 * Movements for a plan that may cross lava and deadly drops by a bridge (5q, the delta's way): a copy
 * of the bot's own, where a straight step forward onto a block it places (the plugin's
 * getMoveForward, the only move that bridges level) may go over a column that ends in lava or is a
 * deadly drop, at BRIDGE_CELL_COST a cell and BRIDGE_PLACE_COST a block on top of the place cost,
 * which the bot's own rules forbid (lavaStepCost, bridgeOverDropCost). Every other move keeps them:
 * no tower, no step up or down, no diagonal over lava. Such a plan is walked by the plugin on land
 * and by the lava bridge's own routine over each gap (lavaBridge.ts, walkWithBridges), sneak held,
 * by its verdict; the plugin never places those blocks. Null before setupNavigation.
 */
export function bridgingMovements(bot: Bot): Movements | null {
  const rules = navRules.get(bot);
  if (!rules) return null;
  const base = bot.pathfinder.movements;
  const copy = Object.assign(Object.create(Object.getPrototypeOf(base)), base) as Movements & { getMoveForward(node: unknown, dir: unknown, neighbors: unknown[]): void };
  // Over the ground as it is and the bridges (5q): no way through the rock and no towers in this
  // plan, or its search spent its 12 s on them in the delta and found no bridge; the legs on land
  // are walked by the bot's own movements, which may dig.
  copy.canDig = false;
  copy.allow1by1towers = false;
  // A bridge's block at the plugin's own place cost (not the Nether's 3, 5n's against towers): a
  // dearer bridge sent the plan's search round every spike of the delta first, and it ran out of its
  // time with no bridge in its best way (3 of 5 tries at the delta of R198).
  copy.placeCost = 1;
  // 10c's follow-up (10l's z10a-s5 place): no jump over a column down to lava in this plan, as before 10c. A plan with lava
  // bridges is walked as runs of bridge blocks (lavaBridge.ts firstBridge); 10c's simple jump over lava took the last cell
  // of a bridge of 26 (a jump from its 25th block onto the far shore), the run no longer ended on the shore, and the walk
  // found "none with a lava bridge either" where 969162a bridged.
  (copy as unknown as { jumpOverLava: boolean }).jumpOverLava = false;
  // The blocks the plan may count on are the lava bridge's own (bridgeBlocks: netherrack and the
  // rest a player bridges with), not only the plugin's dirt and cobblestone.
  const scaffold = (base as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks;
  const more = BRIDGE_SCAFFOLD.map((name) => bot.registry.itemsByName[name]?.id).filter((id): id is number => id !== undefined && !scaffold.includes(id));
  (copy as unknown as { scafoldingBlocks: number[] }).scafoldingBlocks = [...scaffold, ...more];
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  let forward = false;
  type Areas = { exclusionAreasStep: ExclusionRule[]; exclusionAreasPlace: ExclusionRule[] };
  const from = base as unknown as Areas;
  const to = copy as unknown as Areas;
  to.exclusionAreasStep = from.exclusionAreasStep.map((rule) =>
    rule === rules.step
      ? (block: { position?: Vec3 }): number => {
          const cost = rule(block);
          return cost >= FORBIDDEN && forward && block.position && bridgeableCell(lookup, block.position) ? BRIDGE_CELL_COST : cost;
        }
      : rule
  );
  to.exclusionAreasPlace = from.exclusionAreasPlace.map((rule) =>
    rule === rules.place
      ? (block: { position?: Vec3 }): number => {
          const cost = rule(block);
          return cost >= FORBIDDEN && forward ? BRIDGE_PLACE_COST : cost;
        }
      : rule
  );
  const step = (Object.getPrototypeOf(base) as { getMoveForward(node: unknown, dir: unknown, neighbors: unknown[]): void }).getMoveForward;
  copy.getMoveForward = function (this: unknown, node: unknown, dir: unknown, neighbors: unknown[]): void {
    forward = true;
    try {
      step.call(this, node, dir, neighbors);
    } finally {
      forward = false;
    }
  };
  return copy;
}

/** A fortress's own blocks (5q): nether bricks and their fences, stairs, slabs and walls. */
const FORTRESS_BLOCK = /^(nether_bricks|nether_brick_fence|nether_brick_stairs|nether_brick_slab|nether_brick_wall|cracked_nether_bricks|chiseled_nether_bricks)$/;
/** What a fortress block in the way costs the plan on top of its dig (5q; fortressDigCost). */
export const FORTRESS_DIG_COST = 10;

/**
 * The cost of a cell of the body's way that holds a fortress block (5q, the owner's item: "the bot
 * always digs a lot of tunnels in fortresses although normal paths exist"): the plugin weighs a dig
 * by its time, and a nether brick with an iron pickaxe (hardness 2, 0.5 s) costs 2.5, a step 1, so a
 * wall two high was dearer than a way round of five steps only: the plans went through the walls of
 * the fortress's corridors and the floors of its bridges, and every replan from a new spot dug
 * another way. A player walks the corridors and bridges: such a cell costs FORTRESS_DIG_COST more
 * (a wall of two blocks is then a way round of 20 or more). Air, or a block that is no fortress's,
 * nothing. The plugin asks it for each cell a move enters or digs (its step rule), the floor dug for a
 * way down too.
 */
export function fortressDigCost(block: { name?: string; boundingBox?: string }): number {
  return block.name && block.boundingBox === "block" && FORTRESS_BLOCK.test(block.name) ? FORTRESS_DIG_COST : 0;
}

/** Above the void in the End: this many blocks below a cell with nothing to stand on. */
const VOID_DEPTH = 12;
/** Per step on a cell beside the void (the arrival platform's outer row, the island's rim). */
export const VOID_EDGE_COST = 12;

/**
 * The cost of a step on a cell in the End with the void beside it: a neighbouring column (of the 8)
 * that is open for VOID_DEPTH below the cell. On the arrival platform (5 by 5 over the void) that is
 * its outer row; on the island its rim. In 4k `g2` run 4 the bot slipped off the platform's last row
 * after a fall caught there, and a planned drop had landed half over the void before (4n, part B).
 * The pathfinder passes a move's feet and head cells: the head cell's column is the same column.
 */
export function voidEdgeStepCost(dimension: string, blockAt: (p: Vec3) => { boundingBox?: string } | null, p: Vec3Like): number {
  if (dimension.replace(/^minecraft:/, "") !== "the_end") return 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let open = true;
    for (let dy = 1; dy <= VOID_DEPTH && open; dy++) {
      const b = blockAt(new Vec3(p.x + dx, p.y - dy, p.z + dz));
      // Not loaded: not known to be the void.
      if (!b || b.boundingBox === "block") open = false;
    }
    if (open) return VOID_EDGE_COST;
  }
  return 0;
}

/**
 * The edge cost is weighed only for cells this near (each axis) to where the bot stands as the way
 * is planned: the step back from an edge where the bot is (where a hit or a fight comes), not over a
 * whole wide Nether. Weighed everywhere, it made the planner too slow there (5j, the walkway probe at
 * the bisect fortress: d6ee7da plans the near spawner from three starts in 0.1, 7.0 and 0.0 s, the
 * far one in 11.7 and 24.0 s from two; with the edge cost everywhere the near one from below took
 * 12.2 s, over goTo's limit of 10 s, a "no path", and the far one none in 40 s; within 6 the same as
 * d6ee7da, within 10 the near one from below over 10 s again). A walk to a goal within 24 keeps
 * the cost all the way (EDGE_LOOK_WHOLE_WITHIN): 5i's walk along a shelf's edge.
 */
export const EDGE_LOOK = 6;

export function withinEdgeLook(here: Vec3Like, cell: Vec3Like): boolean {
  return Math.abs(cell.x - here.x) <= EDGE_LOOK && Math.abs(cell.y - here.y) <= EDGE_LOOK && Math.abs(cell.z - here.z) <= EDGE_LOOK;
}

/** A walk to a goal this near (across) is weighed for edges all the way: its search stays small. */
export const EDGE_LOOK_WHOLE_WITHIN = 24;

export type GoalPoint = { x?: unknown; y?: unknown; z?: unknown };

/** Whether the edge cost is weighed for `cell`: near the bot, or anywhere on a walk to a goal within 24. */
export function edgeWeighed(here: Vec3Like, cell: Vec3Like, goal: GoalPoint | null | undefined): boolean {
  if (withinEdgeLook(here, cell)) return true;
  if (!goal || typeof goal.x !== "number" || typeof goal.z !== "number") return false;
  return Math.hypot(goal.x - here.x, goal.z - here.z) <= EDGE_LOOK_WHOLE_WITHIN;
}

/**
 * The edge cost as the pathfinder asks it (5k): the cell's verdict, cached by the caller, weighed
 * only where edgeWeighed says, from where the bot stands and the goal it follows at that call; the
 * gate is never part of what is cached.
 */
export function gatedEdgeRule(here: () => Vec3Like | null, goal: () => GoalPoint | null, edge: (block: { position?: Vec3 }) => number): (block: { position?: Vec3 }) => number {
  return (block) => {
    const at = here();
    return block.position && at && edgeWeighed(at, block.position, goal()) ? edge(block) : 0;
  };
}

/** A fall this deep (or onto lava or fire at any depth) is one the bot may not survive: about 20 hurts 17. */
export const DEADLY_DROP = 20;
/** Per step on a cell beside such a drop: as a cell beside the void in the End. */
export const CLIFF_EDGE_COST = 12;

/**
 * The cost of a step on a cell with a deadly drop beside it (outside the End, where
 * voidEdgeStepCost does this): a neighbouring column (of the 8) open for DEADLY_DROP blocks below
 * the cell's floor, or open down to lava or fire. A player keeps a step back from such an edge;
 * a slip, a hit or a missed key there is a death (5i: three falls of 23, 46 and 60 blocks on
 * Nether walks in three `r1` runs, one into the lava sea with the whole kit). Water within 20 below
 * breaks a fall; deeper the column is not looked at (this is asked for every cell the pathfinder
 * weighs). An unloaded column is not known to be a drop. A narrow ledge stays walkable.
 */
export function cliffEdgeStepCost(dimension: string, blockAt: BlockLookup, p: Vec3Like, deadly: DeadlyColumn = deadlyColumn): number {
  if (dimension.replace(/^minecraft:/, "") === "the_end") return 0;
  // A cell with no floor of its own is a bridge cell: its placement has its own cost
  // (bridgeOverDropCost). Weighed as an edge as well, a bridge over a 25-deep pit stalled on the
  // server after its first block ("no progress for 12 s", 5 of 5; 5 of 5 across without; 5j).
  const own = blockAt(new Vec3(p.x, p.y - 1, p.z));
  if (own && own.boundingBox !== "block") return 0;
  // A wall, a fence or a block at body height between the cell and a drop is a railing: no one falls
  // over it (5j, the coordinator's lead: a fortress walkway is a bridge high over the lava sea, and
  // its railed cells were all priced as edges). A cell walled on both sides of an axis is a walkway
  // between railings, or a corridor.
  const barrier = (dx: number, dz: number): boolean => blockAt(new Vec3(p.x + dx, p.y, p.z + dz))?.boundingBox === "block";
  if ((barrier(1, 0) && barrier(-1, 0)) || (barrier(0, 1) && barrier(0, -1))) return 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    // Railed off: the neighbour itself blocked at body height, or, for a diagonal one, both cells
    // between.
    if (barrier(dx, dz) || (dx !== 0 && dz !== 0 && barrier(dx, 0) && barrier(0, dz))) continue;
    if (deadly(blockAt, p.x + dx, p.y - 1, p.z + dz)) return CLIFF_EDGE_COST;
  }
  return 0;
}

/** Whether the column from (x, top, z) down is a deadly drop (cliffEdgeStepCost's rule). */
export type DeadlyColumn = (blockAt: BlockLookup, x: number, top: number, z: number) => boolean;

/**
 * The column from (x, top, z) down: open for DEADLY_DROP + 1 (deadly whatever lies further down: no
 * need to look further, this is asked for many cells), or open down to lava or fire. Water within
 * that breaks a fall; an unloaded block ends the look (not known to be a drop).
 */
export function deadlyColumn(blockAt: BlockLookup, x: number, top: number, z: number): boolean {
  for (let dy = 0; dy <= DEADLY_DROP; dy++) {
    const b = blockAt(new Vec3(x, top - dy, z));
    if (!b || b.name === "water") return false;
    if (BURNING.has(b.name)) return dy > 0;
    if (b.boundingBox === "block") return dy >= DEADLY_DROP;
    if (dy >= DEADLY_DROP) return true;
  }
  return false;
}

/** The guard below, on (a switch for measuring it against the plugin's own bridging). */
export const BACK_EDGE_GUARD = true;

/**
 * True when the back key would walk the bot off a deadly edge: it holds back without sneak, on the
 * ground, and the cell under the point a little behind it has no floor, with a deadly drop below
 * (cliffEdgeStepCost's rule: 20 or more, or onto lava or fire). The pathfinder bridges walking
 * backwards to the edge with sneak held and lets sneak go once its block is placed; in 5j's n3 run
 * the keys showed back and sneak for half a second, then back alone, and a 28-block fall. A player
 * keeps sneak down until the new block is under the feet: here the back key stops that tick.
 */
export function backOffDeadlyEdge(bot: Bot): boolean {
  if (!bot.getControlState("back") || bot.getControlState("sneak") || !bot.entity.onGround) return false;
  return deadlyBehind((p) => bot.blockAt(p), bot.entity.position, bot.entity.yaw);
}

/** The pure part: a deadly drop under the point 0.45 behind `pos` (yaw as mineflayer's: forward is (-sin, 0, -cos)). */
export function deadlyBehind(blockAt: BlockLookup, pos: Vec3Like, yaw: number): boolean {
  const behind = new Vec3(Math.floor(pos.x + Math.sin(yaw) * 0.45), Math.floor(pos.y), Math.floor(pos.z + Math.cos(yaw) * 0.45));
  const floor = blockAt(behind.offset(0, -1, 0));
  if (!floor || floor.boundingBox === "block") return false;
  // The column under it: lava or fire at any depth up to the look's limit, or open for DEADLY_DROP.
  for (let dy = 1; dy <= DEADLY_DROP + 1; dy++) {
    const b = blockAt(behind.offset(0, -dy, 0));
    if (!b || b.name === "water") return false;
    if (BURNING.has(b.name)) return true;
    if (b.boundingBox === "block") return dy > DEADLY_DROP;
  }
  return true;
}

/** 6b: what a drift on the ground keeps of its speed each tick (prismarine-physics: a block's slip 0.6 times 0.91). */
export const GROUND_INERTIA = 0.546;
/** 6b: a drift slower than this, in blocks a tick, is done (the physics' own cut: below it the speed is set to 0). */
export const DRIFT_DONE = 0.003;
/** 6b: a drop this deep under the floor's level hurts (a fall of n blocks hurts n - 3). */
export const HURTING_DROP = 4;

/** 6b: whether the column from (x, top, z) down is open for HURTING_DROP or more, or open down to lava or fire (looked at down to DEADLY_DROP). */
export function hurtingColumn(blockAt: BlockLookup, x: number, top: number, z: number): boolean {
  for (let dy = 0; dy <= DEADLY_DROP; dy++) {
    const b = blockAt(new Vec3(x, top - dy, z));
    if (!b || b.name === "water") return false;
    if (BURNING.has(b.name)) return true;
    if (b.boundingBox === "block") return dy >= HURTING_DROP;
  }
  return true;
}

/**
 * 6b, the fall through a basalt delta's floor (`runs/revline2/2026-11-19`, 34.7 min): where the
 * drift of a body on the ground with no key held carries it off its floor over a drop that hurts, the
 * cell of that drop; else null. The speed goes on GROUND_INERTIA a tick: v / (1 - GROUND_INERTIA) blocks
 * more, and a little for the rounding. In the run the walk's stop let go of the keys in the air over a
 * corner of the delta's edge, the sprint's speed left; it landed over the corner's edge and drifted off
 * it, 33 down into the lava sea.
 */
export function driftOverEdge(blockAt: BlockLookup, pos: Vec3Like, vel: { x: number; z: number }): Vec3 | null {
  const speed = Math.hypot(vel.x, vel.z);
  if (speed < DRIFT_DONE) return null;
  const on = speed / (1 - GROUND_INERTIA) + 0.05;
  const end = { x: pos.x + (vel.x / speed) * on, y: pos.y, z: pos.z + (vel.z / speed) * on };
  if (standsOnSomething(blockAt, end)) return null;
  const top = Math.floor(pos.y - 0.01);
  for (const x of new Set([Math.floor(end.x - 0.3), Math.floor(end.x + 0.3)])) {
    for (const z of new Set([Math.floor(end.z - 0.3), Math.floor(end.z + 0.3)])) {
      if (hurtingColumn(blockAt, x, top, z)) return new Vec3(x, top, z);
    }
  }
  return null;
}

/**
 * 6b: a player who lets go of the keys at an edge crouches there, and the edge holds the crouching
 * body (vanilla's and prismarine-physics' own rule for sneak on the ground). Every stop of a walk lets
 * go of the keys (runGoal's stopNavigation, the plugin's setGoal and clearControlStates) and only the
 * plugin's own fullStop takes the speed away. Here, on the ground with no movement key held, when the
 * drift left would carry the bot off its floor over a drop that hurts (driftOverEdge), sneak is held
 * until the drift is done; let go again once a key is pressed, the bot leaves the ground, or the drift
 * ends. Sneak written by anything else is that writer's from then on (never let go of by this).
 */
export function holdTheDriftAtEdges(bot: Bot): (() => void) & { holding: () => boolean } {
  let ours = false;
  let self = false;
  const raw = bot.setControlState.bind(bot);
  bot.setControlState = ((control: Parameters<Bot["setControlState"]>[0], state: boolean) => {
    if (control === "sneak" && !self) ours = false;
    raw(control, state);
  }) as Bot["setControlState"];
  const sneak = (state: boolean): void => {
    self = true;
    try {
      bot.setControlState("sneak", state);
    } finally {
      self = false;
    }
  };
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const tick = (): void => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
    if (!e?.position || !e.velocity) return;
    const c = bot.controlState;
    const keys = c.forward || c.back || c.left || c.right || c.jump;
    if (ours) {
      if (keys || !e.onGround || Math.hypot(e.velocity.x, e.velocity.z) < DRIFT_DONE) {
        ours = false;
        if (c.sneak) sneak(false);
      }
      return;
    }
    if (keys || c.sneak || !e.onGround || e.isInWater || e.isInLava || (bot as unknown as { vehicle?: unknown }).vehicle) return;
    const over = driftOverEdge(lookup, e.position, e.velocity);
    if (!over) return;
    sneak(true);
    ours = true;
    bot.emit("edge_hold" as never, `drifting at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)} (speed ${Math.hypot(e.velocity.x, e.velocity.z).toFixed(3)}) toward the drop at ${over.x},${over.y},${over.z}: sneak held` as never);
  };
  return Object.assign(tick, { holding: () => ours && bot.controlState.sneak });
}

// The copy of prismarine-physics mineflayer's physics loads, so that a prediction moves as the bot will (as fallBreak.ts does).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const physicsModule = require(require.resolve("prismarine-physics", { paths: [require.resolve("mineflayer")] })) as {
  PlayerState: new (bot: unknown, control: Record<string, boolean>) => { pos: Vec3; vel: Vec3; onGround: boolean; isInWater: boolean; isInLava: boolean; yaw: number };
};

/** 6b: the ticks a step ahead is followed (a drop of 5 takes about 12). */
const STEP_LOOK_TICKS = 30;
/** 6b: how far ahead (blocks) a drop that hurts makes the step worth following with the physics. */
const STEP_LOOK_AHEAD = 2.5;
/** 7b: in a fight the body's middle keeps this far (blocks) from a rim over a drop that hurts (its box 0.2). */
const RIM_KEEP = 0.5;

export type StepLanding = "stays" | "lands" | "misses";

/**
 * 6b: where a step with these keys lands, by the bot's own physics, the yaw as it is: "stays" on the
 * ground for the whole look, "lands" on a floor no more than maxDrop below (or in water), "misses" (in
 * lava, deeper, or still falling at the end of the look).
 * 10y: `jumpQueued`, the jump mineflayer has queued (setControlState queues one whenever the jump key goes down, and
 * its physics jumps on the next tick on the ground whether the key is still down or not; the state copies it from the
 * bot): given, the look's own (false: the jump let go with its queue, letGoOfTheJump, as the caller will do).
 * 19f5 (docs/phases/19f5.md, vines.ts vineKnobs.ladderStep; the owner's word 126, ladders climbed down): the fall counted as
 * the game counts it in a ladder: none there (the game's climbing rule resets it every tick the feet's cell is one). A
 * tick in a ladder is a stand the fall is counted from again, and the body still in one at the look's end "lands" (held, or
 * sliding down it with no fall). The step off a rim into a ladder on an open wall read as a fall the whole look long ("still
 * falling"), and the walk's step onto the ladder was held at the rim until the wedged watch put the body over the ladder's cell.
 */
export function stepLanding(bot: Bot, keys: Record<string, boolean>, maxDrop: number, keyTicks = STEP_LOOK_TICKS, jumpQueued?: boolean): StepLanding {
  const state = new physicsModule.PlayerState(bot, { ...keys }) as InstanceType<typeof physicsModule.PlayerState> & { control: Record<string, boolean>; jumpQueued: boolean };
  if (jumpQueued !== undefined) state.jumpQueued = jumpQueued;
  const world = { getBlock: (p: Vec3) => bot.blockAt(p, false) };
  const sim = bot.physics as unknown as { simulatePlayer: (s: unknown, w: unknown) => void };
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  // 19f5: the height the fall is counted from (the start's, then the last tick's in a ladder), and whether the body is in one.
  let startY = bot.entity.position.y;
  const ladderAt = ladderCatchesStep() ? (p: Vec3): boolean => bot.blockAt(p.floored(), false)?.name === "ladder" : null;
  let inLadder = false;
  let left = false;
  for (let i = 0; i < STEP_LOOK_TICKS; i++) {
    if (i === keyTicks) state.control = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
    sim.simulatePlayer(state, world);
    if (state.isInLava) return "misses";
    if (state.isInWater) return "lands";
    if (ladderAt?.(state.pos)) {
      left = true;
      inLadder = true;
      startY = state.pos.y;
      continue;
    }
    inLadder = false;
    if (!state.onGround) left = true;
    else if (left) {
      if (state.pos.y < startY - maxDrop - 0.01) return "misses";
      // On the ground the tick it lands, the box may be past the edge already (the physics meets the
      // floor before it moves along): a landing it stands on, its speed left not carrying it off.
      return standsOnSomething(lookup, state.pos) && !driftOverEdge(lookup, state.pos, state.vel) ? "lands" : "misses";
    }
    if (state.pos.y < startY - maxDrop - 1) return "misses";
  }
  return inLadder ? "lands" : left ? "misses" : "stays";
}

/** 8q: how long a step's fall is followed for a landing in lava (a fall of 60 takes about 80 ticks). */
const LAVA_FALL_TICKS = 100;

/**
 * 8q: whether a step with these keys goes into lava, by the bot's own physics as stepLanding follows it (the yaw as it
 * is, the keys for its look's ticks, then let go): the body steps off its floor over columns all down to lava or fire (the
 * planner's own rule for a cell, lavaNeverCost, for each open column under its box then), or, followed past the look's
 * depth until it stands again, swims or LAVA_FALL_TICKS pass, it comes down in lava. A drop whose landing is lava is a
 * step into lava, however deep it lies; the columns are looked at because the fall's line after the take-off is not
 * the body's own (the plugin lets go of its keys in the air: z4h-s8). 9v: `keyTicks`, how many ticks the keys are held
 * (as stepLanding's): 1 is a jump whose keys the plugin lets go of in the air after its first tick.
 */
export function stepEndsInLava(bot: Bot, keys: Record<string, boolean>, keyTicks = STEP_LOOK_TICKS): boolean {
  const state = new physicsModule.PlayerState(bot, { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, ...keys }) as InstanceType<typeof physicsModule.PlayerState> & { control: Record<string, boolean> };
  const world = { getBlock: (p: Vec3) => bot.blockAt(p, false) };
  const sim = bot.physics as unknown as { simulatePlayer: (s: unknown, w: unknown) => void };
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const feet = Math.floor(bot.entity.position.y + 1e-3);
  let left = false;
  for (let i = 0; i < LAVA_FALL_TICKS; i++) {
    if (i === keyTicks) state.control = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
    sim.simulatePlayer(state, world);
    if (state.isInLava) return true;
    if (state.isInWater) return false;
    if (!state.onGround) {
      if (left) continue;
      left = true;
      // A jump's take-off rises: where it comes down is the followed fall's.
      if (state.vel.y > 0) continue;
      let open = 0;
      let lava = 0;
      for (const x of new Set([Math.floor(state.pos.x - 0.3), Math.floor(state.pos.x + 0.3)])) {
        for (const z of new Set([Math.floor(state.pos.z - 0.3), Math.floor(state.pos.z + 0.3)])) {
          if (lookup(new Vec3(x, feet - 1, z))?.boundingBox === "block") continue;
          open++;
          if (lavaNeverCost(lookup, new Vec3(x, feet, z)) >= FORBIDDEN) lava++;
        }
      }
      if (open > 0 && lava === open) return true;
    } else if (left) return false;
  }
  return false;
}

/**
 * 19h3 (docs/phases/19h3.md, voidDeath.ts): whether a step with these keys ends in the void, by the bot's own physics as
 * stepEndsInLava follows it (the keys for `keyTicks`, then let go, LAVA_FALL_TICKS at most): the body under the world's floor
 * before it stands, swims or touches lava again. In the End with none of the means against the crystals (a death allowed
 * there) such a step is not held back by keepStepsOnTheirLanding; the lava guard judges its way (the void let through there).
 */
export function stepEndsInVoid(bot: Bot, keys: Record<string, boolean>, keyTicks = STEP_LOOK_TICKS): boolean {
  const state = new physicsModule.PlayerState(bot, { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false, ...keys }) as InstanceType<typeof physicsModule.PlayerState> & { control: Record<string, boolean> };
  const world = { getBlock: (p: Vec3) => bot.blockAt(p, false) };
  const sim = bot.physics as unknown as { simulatePlayer: (s: unknown, w: unknown) => void };
  const minY = minYOf(bot);
  let left = false;
  for (let i = 0; i < LAVA_FALL_TICKS; i++) {
    if (i === keyTicks) state.control = { forward: false, back: false, left: false, right: false, jump: false, sprint: false, sneak: false };
    sim.simulatePlayer(state, world);
    if (state.pos.y < minY) return true;
    if (state.isInLava || state.isInWater) return false;
    if (!state.onGround) left = true;
    else if (left) return false;
  }
  return false;
}

const stepOffExpected = new WeakMap<Bot, number>();
/**
 * 17e (docs/phases/17e.md): until when the clutch drop armed at its take-off (clutchDrop.ts) has no block to place in the fall
 * (none found for the hand: the blocks used up since the plan, or the plan's count wrong). On z17d-s5's place a flight's walk
 * down the hole's 4 with no block carried armed a clutch all the same ("no block placed (the block was not in hand yet);
 * landed at y 45 after 4", 3 to 2): the owner's exception is the block placed in the fall, so the guard is not told of that
 * step off (lavaGuard.ts stepOffExpected: a flight's drop of 4 held back, FLIGHT_HURTING_FALL).
 */
const clutchBlockless = new WeakMap<Bot, number>();

const flightDropCatchers = new WeakMap<Bot, (cell: Vec3, fall: number) => boolean>();

/** gap1b: who answers the lava guard for a flight's drop it would hold for 17e (clutchDrop.ts catchDropsWithABlock). */
export function setFlightDropCatcher(bot: Bot, catcher: (cell: Vec3, fall: number) => boolean): void {
  flightDropCatchers.set(bot, catcher);
}

/** 17e: the clutch drop's take-off armed, with or without a block to place in the fall (for `ms`). */
export function noteClutchBlock(bot: Bot, block: boolean, ms: number): void {
  if (block) clutchBlockless.delete(bot);
  else clutchBlockless.set(bot, Date.now() + ms);
}
const keysLetGo = new WeakMap<Bot, number>();

/**
 * 9s: when keepStepsOnTheirLanding last let go of the keys for a step that would miss its landing (epoch ms, 0 never).
 * A walk that presses its keys from a timer, not in the physics tick (fireWayOut.ts walkToCell), pressed them again
 * before the next tick: z9r-s3's walk off the magma was let go of three times and stepped on into the lava each time.
 */
export function keysLetGoAt(bot: Bot): number {
  return keysLetGo.get(bot) ?? 0;
}

/** 6b: a step off an edge planned by the body itself (drops.ts: a drop the fall reflex catches) is not held back for this long. */
export function expectStepOff(bot: Bot, ms: number): void {
  stepOffExpected.set(bot, Date.now() + ms);
}

/** 6b: whether a drop that hurts lies under the way ahead (the facing's direction, up to `reach`: STEP_LOOK_AHEAD). */
export function hurtingDropAhead(blockAt: BlockLookup, pos: Vec3Like, yaw: number, reach = STEP_LOOK_AHEAD): boolean {
  const top = Math.floor(pos.y - 0.01);
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  for (let d = 0.5; d <= reach; d += 0.5) {
    const x = Math.floor(pos.x + dx * d);
    const z = Math.floor(pos.z + dz * d);
    if (blockAt(new Vec3(x, top, z))?.boundingBox === "block") continue;
    if (hurtingColumn(blockAt, x, top, z)) return true;
  }
  return false;
}

/** 7n: lava at the feet's or the head's height on the way ahead (the facing's direction, up to `reach`): a step into it is weighed (keepStepsOnTheirLanding). */
export function lavaAhead(blockAt: BlockLookup, pos: Vec3Like, yaw: number, reach = 1.5): boolean {
  const feet = Math.floor(pos.y + 0.01);
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  for (let d = 0.5; d <= reach; d += 0.5) {
    const x = Math.floor(pos.x + dx * d);
    const z = Math.floor(pos.z + dz * d);
    if (blockAt(new Vec3(x, feet, z))?.name === "lava" || blockAt(new Vec3(x, feet + 1, z))?.name === "lava") return true;
  }
  return false;
}

/**
 * 6b, the second fall at the delta's corner (deltaFall.itest, the run's walk): from a block placed on
 * the step above the corner, the plugin sprinted south into its drop of 2 onto the corner, a cell one
 * deep with the lava sea's drop beyond it, and flew over the corner: its own check ("can it straight
 * line") counts a node as reached in the air. A player walks, not sprints, off a step onto a ledge
 * over a drop. On the ground with the forward key and a drop that hurts ahead, the step is followed
 * with the physics: when it would miss its landing (in lava, or more than the plugin's own drop
 * below), sprint goes off if the walk lands, else the keys are let go (and the drift held,
 * holdTheDriftAtEdges); a jump the plugin may be about to make counted too (8q: not when the step goes into
 * lava). Planned drops (4 at most) land; nothing changes on a plain walk.
 */
export function keepStepsOnTheirLanding(bot: Bot, maxDrop: () => number, driftHeld: () => boolean = () => false): () => void {
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  // 19h3: the void let through now (voidDeath.ts: the End, a death allowed there), asked at most every 250 ms.
  const voidOk = voidAllowedEvery(bot);
  return () => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
    if (!e?.position || !e.onGround || e.isInWater || e.isInLava || (bot as unknown as { vehicle?: unknown }).vehicle) return;
    const c = bot.controlState;
    // Sneak of another's (a lava bridge's, a placement's) is theirs and holds the edge itself; the drift's hold is this guard's to look past.
    const held = driftHeld();
    if (!c.forward || (c.sneak && !held) || typeof (bot.physics as unknown as { simulatePlayer?: unknown })?.simulatePlayer !== "function") return;
    // Not a drop the body plans itself, nor an escape out of lava or fire (their own rules).
    if ((stepOffExpected.get(bot) ?? 0) > Date.now() || /^escape_/.test(reactingOf(bot) ?? "")) return;
    // 7b: in a fight (mc.attack's chase, the defend and fight_close reactions; fightEdge.ts) every jump is
    // weighed, and the way the bot moves as well as the way it faces is looked along (a look turned to the
    // mob between two ticks moves the body that way). 7n: the reflexes' movements out of a danger the same
    // (take_cover, the flights, the swims, the climb, the creeper's run, the break-off's, firm_ground:
    // fightEdge.ts edgeStrict), and lava at the feet or the head ahead is weighed as a drop that hurts is.
    const fight = edgeStrict(bot);
    const v = e.velocity;
    const moving = fight && v && Math.hypot(v.x, v.z) > 0.03 ? Math.atan2(-v.x, -v.z) : null;
    const lava = fight && (lavaAhead(lookup, e.position, e.yaw) || (moving !== null && lavaAhead(lookup, e.position, moving)));
    const keys = { forward: c.forward, back: c.back, left: c.left, right: c.right, jump: c.jump, sprint: c.sprint, sneak: false };
    // 9v: a jump pressed outside a fight whose way with every key let go after its first tick comes down in lava
    // (stepEndsInLava, keyTicks 1). The plugin lets go of every key in the air when its checks reach the next node no
    // more (7b's finding), and a partial plan replaced in the air does so too: z9o-s2's diagonal jump up onto a step at
    // a pit's corner, judged to land with the keys held; its plan, still being made, turned to a way 13 back east the
    // next tick, every key let go, and the jump's way south carried the body over the pit, 5.7 into the lava sea.
    // Only lava (the owner's word, 8q: lava is never a landing for a jump); a dry miss of that kind stays the calm walk's.
    // Only the plugin's walk (its path under way): it is the plugin that lets go in the air; a walk that presses its own
    // keys (fireWayOut's walkToCell for out_of_fire and off_magma) holds them through its jump.
    const pluginWalk = (bot.pathfinder as { isMoving?: () => boolean } | undefined)?.isMoving?.() === true;
    const letGoIntoLava = (k: typeof keys): boolean => !fight && pluginWalk && k.jump && stepEndsInLava(bot, k, 1);
    let ownLetGo: boolean | null = null;
    const keysLetGoIntoLava = (): boolean => (ownLetGo ??= letGoIntoLava(keys));
    // 8q, the owner's word: lava is never a landing for a jump, in any mode: a jump pressed outside a fight (where every
    // jump is weighed) is weighed too when it goes into lava (stepEndsInLava), with the keys held or (9v) let go.
    if (!(fight && c.jump) && !lava && !hurtingDropAhead(lookup, e.position, e.yaw) && !(moving !== null && hurtingDropAhead(lookup, e.position, moving)) && !(c.jump && (stepEndsInLava(bot, keys) || keysLetGoIntoLava()))) return;
    // Held at an edge by the drift's hold: the keys as they will be once it lets go (it lets go for a key).
    // 7b: in a fight no landing deeper than a drop that does not hurt (FIGHT_LANDING), or than the fight's own
    // walk plans (its rules: 2); and a step lands only if it lands too with every key let go after its first
    // tick: the plugin lets go in the air when its checks reach the next node no more (z1m-s2c: a sprint-jump
    // judged to land on the ledge beyond with the keys held came down short, 18 into the ravine).
    const planned = (bot.pathfinder?.movements as { maxDropDown?: number } | undefined)?.maxDropDown;
    const drop = fight ? Math.max(FIGHT_LANDING, typeof planned === "number" ? planned : 0) : maxDrop();
    const misses = (k: typeof keys): boolean => stepLanding(bot, k, drop) === "misses" || (fight && stepLanding(bot, k, drop, 1) === "misses");
    // 9v: a jump that comes down in lava with the keys let go after its first tick goes down the same ladder (sprint off
    // if the walk's jump does not, else a step instead, else the keys let go).
    const fails = (k: typeof keys): boolean => misses(k) || (k === keys ? keysLetGoIntoLava() : letGoIntoLava(k));
    const keysMiss = misses(keys);
    if (!keysMiss && !keysLetGoIntoLava()) return;
    // 19h3 (voidDeath.ts, the owner's word): a step whose miss is the void, in the End with none of the means against the
    // crystals (a death allowed there), is not held; the lava guard's way judges it (lava and a fall onto ground held there).
    if (voidDeathKnobs.stepHold && keysMiss && voidOk() && stepEndsInVoid(bot, keys)) return;
    // A jump the plugin may be about to make counted too; 7b: not in a fight (its walk makes no jump across a
    // gap: a step that misses without one is held, and a jump pressed is weighed on its own tick). 8q: nor when the
    // step goes into lava (stepEndsInLava; the owner's rule: never a step into lava, in any mode): no plan jumps
    // over a column down to lava (keepOffLavaAndFire), and z4h-s8's walk, calm, stepped off a ledge's corner the
    // plugin aimed at, a jump judged to clear the shaft, none made: 10.8 into the lava sea.
    if (!fight && !keys.jump && !misses({ ...keys, jump: true }) && !stepEndsInLava(bot, keys)) return;
    if (keys.sprint && !fails({ ...keys, sprint: false })) {
      bot.setControlState("sprint", false);
      // 9v: said apart when only the jump's way with the keys let go went into lava.
      const why = !keysMiss ? "sprinting the jump would come down in lava with the keys let go in the air" : "sprinting it would miss its landing";
      bot.emit("step_held" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}: ${why}; walked` as never);
      return;
    }
    // Slower still, as a player edges toward a ledge: the key for this tick only, let go after it (the
    // plugin presses it again next tick, and this looks again). 7b: in a fight only while the floor goes on
    // half a block ahead, the way it faces and the way it moves: tick by tick, each tick's step safe alone,
    // that edged the chase to the last hair of a ravine's rim, and over it (the server test: 16 down).
    const edged =
      fight &&
      (hurtingDropAhead(lookup, e.position, e.yaw, RIM_KEEP) ||
        (moving !== null && hurtingDropAhead(lookup, e.position, moving, RIM_KEEP)) ||
        (lava && (lavaAhead(lookup, e.position, e.yaw, RIM_KEEP) || (moving !== null && lavaAhead(lookup, e.position, moving, RIM_KEEP)))));
    // 10y (z10o-s4): the step looked at without the jump's queue too: the plugin's jump pressed this tick is queued
    // (mineflayer's setControlState), the state copied it, and the look "lands" was the jump's, the jump then let go of
    // below with its queue: a 1-tick step judged to land from a hole's rim, 34 down into the lava sea.
    if (!edged && stepLanding(bot, { ...keys, sprint: false, jump: false }, drop, 1, false) !== "misses") {
      bot.setControlState("sprint", false);
      letGoOfTheJump(bot);
      // A jump taken back in a fight is said (the creep's every tick is not); 9v: and one taken back out of one for lava.
      if (fight && keys.jump) bot.emit("step_held" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}: the jump would miss its landing with the keys let go in the air; a step instead` as never);
      else if (!keysMiss) bot.emit("step_held" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}: the jump would come down in lava with the keys let go in the air; a step instead` as never);
      return;
    }
    bot.setControlState("forward", false);
    bot.setControlState("sprint", false);
    letGoOfTheJump(bot);
    keysLetGo.set(bot, Date.now());
    bot.emit("step_held" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}: the step would miss its landing; keys let go` as never);
  };
}

/**
 * 7b: the jump key let go, and the jump it queued with it. mineflayer queues a jump whenever the key goes down
 * (setControlState: jumpQueued) and its physics jumps on the next tick on the ground whether the key is still
 * down or not, so a guard that lets go of a jump the plugin pressed in the same tick took it back from the keys
 * only: the bot jumped all the same.
 */
export function letGoOfTheJump(bot: Bot): void {
  bot.setControlState("jump", false);
  (bot as unknown as { jumpQueued?: boolean }).jumpQueued = false;
}

/**
 * airstop1 (docs/phases/airstop1.md; tobycm12's runs 01 and 49, the owner's word of 2026-12-17 after the lava report): the
 * plugin's stop in the air over a deadly drop. Its placement begins with its fullStop wherever the body is (its dig waits for
 * the ground, its placement does not), and its arrival at a node counts in the air (within 0.35 across, under 1 up or down).
 * 01 (68.6 min): a sprint jump over a one-wide shaft had its speed taken at the top of its arc, over the shaft's middle with
 * nothing to recentre (within 0.2), which 5q never looks at: 8.3 straight down into the lava. 49 (117.7 min): 5q set the body
 * back over the block it left, and the placement's own stop a tick later put it on its cell's middle over the open column (5q
 * acts once in a time in the air): 34.6 down into the lava. In both the placement's edge walk (moveToEdge) then pressed back
 * and sneak in the air, toward the cell to be placed, over the gap.
 * With the knob on, in the air with no 11e flight kept (jumps.ts jumpFlightKept), where a stop of the plugin's leaves the body
 * over a deadly drop (deadlyUnderTheBox) and the block it left is within 5q's half block: back over that block, a stop that
 * only took the speed too, and from then until it is down (on the ground, in a liquid, AIR_HOLD_TICKS at most) no key but
 * sneak and every further stop's recentring undone: it comes straight down onto the block's edge and the plugin's placement
 * goes on from there. Anywhere else everything as before. AIRSTOP1=off for the line.
 */
export const airStopKnobs = { on: (process.env.AIRSTOP1 ?? "on").trim().toLowerCase() !== "off" };
/** airstop1: the hold ends after this many ticks in the air at most (a jump's way down onto the block it left is a few). */
export const AIR_HOLD_TICKS = 30;

/**
 * airstop1: whether every column under a body's box (0.6 wide, cellsUnderTheBox) with its feet at `p` is a deadly drop
 * (deadlyColumn from the level its feet come down on): no part of the box comes down on a floor that holds it.
 */
export function deadlyUnderTheBox(blockAt: BlockLookup, p: Vec3Like, deadly: DeadlyColumn = deadlyColumn): boolean {
  const top = Math.floor(p.y - 0.01);
  for (const x of cellsUnderTheBox(p.x)) {
    for (const z of cellsUnderTheBox(p.z)) if (!deadly(blockAt, x, top, z)) return false;
  }
  return true;
}

/**
 * The plugin's stop (its fullStop: before a dig, before a placement, at a node) sets the bot's
 * position to the middle of the cell its position floors to when it is more than 0.2 off it, in
 * the client, between two physics ticks. Sneaking backwards to a bridge's edge the bot stands past
 * its block's edge, its middle over the gap's cell, held there by sneak: the recentring puts it
 * wholly over the gap, and it falls (5o's k6 B: 14 blocks in the Nether, the keys back and sneak, one
 * tick with none, then x 10280.2 to 10280.5 and the fall; 5q). Here the position the physics left
 * (taken by a listener before the plugin's) is put back when a listener moved the bot sideways
 * within its cell's reach, stopped, from a floor onto none.
 * airstop1 (airStopKnobs): in the air over a deadly drop, a stop that only took the speed is answered too, and the body set
 * back over the block it left is held there until it is down.
 */
export function keepTheRecentringOnTheFloor(bot: Bot): () => void {
  let settled: Vec3 | null = null;
  let speed: { x: number; z: number } = { x: 0, z: 0 };
  /** The block the bot last stood on (its cell over that block), while on the ground. */
  let tookOff: Vec3 | null = null;
  /**
   * The guard has acted in this time in the air (5t's n4 run C): at most once from take-off to the
   * ground. The plugin's stops came again and again in the air (its placement's start stops the bot
   * without a look at the ground, and each failed placement plans again and stops again); each time
   * the guard set the bot back over the block it left with its feet below that block's top, and, in
   * the air with no speed, onto that block's middle as if on the ground: the box into the block both
   * times. The server took neither, set the bot back where it hung, and after 80 ticks of it, floating,
   * kicked it for flying. Once set back, the fall is gravity's and the plugin's.
   */
  let actedInAir = false;
  /** airstop1: the ticks the body has been held since a stop of the plugin's over a deadly drop; null while none holds. */
  let held: number | null = null;
  const lookupBefore: BlockLookup = (p) => bot.blockAt(p);
  bot.prependListener("physicsTick", () => {
    settled = bot.entity?.position?.clone() ?? null;
    speed = { x: bot.entity?.velocity?.x ?? 0, z: bot.entity?.velocity?.z ?? 0 };
    if (settled && bot.entity.onGround) {
      tookOff = supportingCell(lookupBefore, settled) ?? tookOff;
      actedInAir = false;
    }
  });
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const shapes: ShapeLookup = (p) => bot.blockAt(p);
  const inLiquid = (): boolean => {
    const e = bot.entity as Bot["entity"] & { isInWater?: boolean; isInLava?: boolean };
    return e.isInWater === true || e.isInLava === true;
  };
  /** The point over the block it left (5q), when that is within half a block of `before` and the box is free there. */
  const backOver = (before: Vec3): { x: number; z: number } | null => {
    const back = tookOff && before.y >= tookOff.y - 1e-3 ? overTheBlock(before, tookOff) : null;
    const near = back && Math.hypot(back.x - before.x, back.z - before.z) <= 0.6 && boxFree(shapes, { x: back.x, y: before.y, z: back.z });
    return back && near ? back : null;
  };
  /** airstop1: the keys the plugin pressed let go, but sneak (the edge walk of its placement: back and sneak, toward the gap). */
  const letGo = (): void => {
    for (const k of ["forward", "back", "left", "right", "sprint"] as const) if (bot.getControlState(k)) bot.setControlState(k, false);
    letGoOfTheJump(bot);
  };
  /**
   * airstop1: the hold's tick (true while it holds): down on the ground, in a liquid or after AIR_HOLD_TICKS it ends; else a
   * further stop of the plugin's (no speed across, the body moved within its cell's reach at its height) is undone, and no key
   * but sneak is left for the next tick.
   */
  const holding = (before: Vec3, p: Vec3): boolean => {
    if (held === null) return false;
    if (!airStopKnobs.on || bot.entity.onGround || inLiquid() || held >= AIR_HOLD_TICKS || !(bot.health > 0)) {
      held = null;
      return false;
    }
    held += 1;
    const v = bot.entity.velocity;
    if ((p.x !== before.x || p.z !== before.z) && p.y === before.y && v.x === 0 && v.z === 0 && Math.hypot(p.x - before.x, p.z - before.z) <= 0.75) {
      bot.emit("recentre_kept" as never, `in the air at ${before.x.toFixed(2)},${before.z.toFixed(2)}: stopped again, held there over the block it left, not ${p.x.toFixed(2)},${p.z.toFixed(2)}` as never);
      p.x = before.x;
      p.z = before.z;
    }
    letGo();
    return true;
  };
  // The check, for a listener after the plugin's.
  return () => {
    const before = settled;
    const p = bot.entity?.position;
    if (!before || !p) return;
    if (holding(before, p)) return;
    if (p.x === before.x && p.z === before.z) {
      // airstop1 (01): a stop in the air that took the speed and left the body where it was, over a deadly drop.
      if (!airStopKnobs.on || bot.entity.onGround || actedInAir || inLiquid() || (speed.x === 0 && speed.z === 0)) return;
      if (bot.entity.velocity.x !== 0 || bot.entity.velocity.z !== 0 || jumpFlightKept(bot) || !deadlyUnderTheBox(lookup, p)) return;
      const back = backOver(before);
      if (!back) return;
      actedInAir = true;
      held = 0;
      bot.emit("recentre_kept" as never, `in the air at ${before.x.toFixed(2)},${before.z.toFixed(2)} over a deadly drop, its speed taken: over the block it left, ${back.x.toFixed(2)},${back.z.toFixed(2)}, no key until down` as never);
      p.x = back.x;
      p.z = back.z;
      letGo();
      return;
    }
    if (p.y !== before.y || Math.hypot(p.x - before.x, p.z - before.z) > 0.75) return;
    if (bot.entity.velocity.x !== 0 || bot.entity.velocity.z !== 0) return;
    // 7p: never into lava. z1v-s8's stop before a dig set the body onto the middle of the cell its position floored
    // to, the tip of a pool of flowing lava one down beside the ledge (a floor under it all the same): kept where it was.
    if (boxInLava(lookup, p)) {
      bot.emit("recentre_kept" as never, `${p.x.toFixed(2)},${p.z.toFixed(2)} in lava: kept at ${before.x.toFixed(2)},${before.z.toFixed(2)}` as never);
      p.x = before.x;
      p.z = before.z;
      return;
    }
    // In the air (5q): the plugin's stop before a placement came mid-jump, a sprint jump toward its
    // next node over a gap. Set on its cell's middle with no speed the bot fell 21 into lava (n4
    // R271); with the jump kept going it flew on over the gap and fell 9.8 into lava (n4 R303).
    // The stop's own intent, no speed, but back over the block it took off from when that is within
    // half a block (the body's box over its edge), so it comes down there; else where it is.
    // Never more than once in one time in the air, and never anything else in the air: after it, the
    // plugin's stops and the fall go their own way (a short fall into the gap is better than a kick).
    if (!bot.entity.onGround) {
      if (actedInAir || (speed.x === 0 && speed.z === 0)) return;
      actedInAir = true;
      // Over the block only while the feet are not below its top and the box there is free: lower,
      // it would go into the block's side (n4 C: 0.05 into it, which the server refused).
      const back = backOver(before);
      const to = back ?? { x: before.x, z: before.z };
      // airstop1 (49): the stop's place over a deadly drop: held over the block it left until down (the plugin's next stop
      // a tick later put the body on its cell's middle over the open column, and its edge walk presses back in the air).
      const hold = back !== null && airStopKnobs.on && !inLiquid() && !jumpFlightKept(bot) && deadlyUnderTheBox(lookup, p);
      bot.emit("recentre_kept" as never, `in the air at ${before.x.toFixed(2)},${before.z.toFixed(2)}: stopped ${to === back ? `over the block it left, ${to.x.toFixed(2)},${to.z.toFixed(2)}` : "where it was"}, not ${p.x.toFixed(2)},${p.z.toFixed(2)}${hold ? " (a deadly drop under it), no key until down" : ""}` as never);
      p.x = to.x;
      p.z = to.z;
      if (hold) {
        held = 0;
        letGo();
      }
      return;
    }
    if (!standsOnSomething(lookup, before) || standsOnSomething(lookup, p)) return;
    // Onto the middle of the block it stood on (the stop's own intent), else back where it was.
    const onto = supportingCell(lookup, before);
    const to = onto ? { x: onto.x + 0.5, z: onto.z + 0.5 } : { x: before.x, z: before.z };
    bot.emit("recentre_kept" as never, `${p.x.toFixed(2)},${p.z.toFixed(2)} over no floor: ${to.x.toFixed(2)},${to.z.toFixed(2)} instead` as never);
    p.x = to.x;
    p.z = to.z;
  };
}

/**
 * The cell whose block a body (0.6 wide) with its feet at `p` stands on, nearest its middle, when its
 * feet and head cells are the body's (nothing with a box in them); null when none. A body over a
 * block's edge stands on that block while its position floors to the cell beside it (5q).
 */
export function supportingCell(blockAt: BlockLookup, p: Vec3Like): Vec3 | null {
  const y = Math.floor(p.y - 0.01) + 1;
  let best: { cell: Vec3; d: number } | null = null;
  // 10o: the cells the box reaches into as the physics counts them (cellsUnderTheBox), not a block it only touches.
  for (const x of cellsUnderTheBox(p.x)) {
    for (const z of cellsUnderTheBox(p.z)) {
      const cell = new Vec3(x, y, z);
      if (blockAt(cell.offset(0, -1, 0))?.boundingBox !== "block") continue;
      if (blockAt(cell)?.boundingBox !== "empty" || blockAt(cell.offset(0, 1, 0))?.boundingBox !== "empty") continue;
      // 7p: a lava cell over a floor is no block to stand on (its box is empty all the same).
      if (blockAt(cell)?.name === "lava") continue;
      const d = Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z);
      if (!best || d < best.d) best = { cell, d };
    }
  }
  return best?.cell ?? null;
}

/**
 * When the bot stands over a block's edge, its position over the cell beside (no floor there): onto
 * the middle of the block it stands on (supportingCell), before a walk is planned from its cell
 * (5q: a plan from a cell with no floor started the bot's way into the air; in the reach test a lava
 * bridge from such a "shore" ended in the lava sea). What was done, or null.
 */
export function ontoItsBlock(bot: Bot): string | null {
  const p = bot.entity?.position;
  if (!p || !bot.entity.onGround || typeof bot.blockAt !== "function") return null;
  const lookup: BlockLookup = (q) => bot.blockAt(q);
  if (lookup(p.floored().offset(0, -1, 0))?.boundingBox === "block") return null;
  const onto = supportingCell(lookup, p);
  if (!onto) return null;
  const from = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
  bot.entity.velocity.x = 0;
  bot.entity.velocity.z = 0;
  p.x = onto.x + 0.5;
  p.z = onto.z + 0.5;
  return `from ${from} onto ${onto.x},${onto.y - 1},${onto.z}`;
}

/** The point nearest `p` where a body (0.6 wide) is over the block under `cell` by a little (5q). */
export function overTheBlock(p: { x: number; z: number }, cell: { x: number; z: number }): { x: number; z: number } {
  const clamp = (v: number, lo: number): number => Math.max(lo - 0.25, Math.min(lo + 1.25, v));
  return { x: clamp(p.x, cell.x), z: clamp(p.z, cell.z) };
}

type ShapeLookup = (p: Vec3) => { boundingBox: string; shapes?: number[][] } | null;

/** Whether a body's box (0.6 wide, 1.8 high) with its feet at `p` is clear of every block's shape (5t). */
export function boxFree(blockAt: ShapeLookup, p: Vec3Like): boolean {
  const e = 1e-6;
  const lo = { x: p.x - 0.3 + e, y: p.y + e, z: p.z - 0.3 + e };
  const hi = { x: p.x + 0.3 - e, y: p.y + 1.8 - e, z: p.z + 0.3 - e };
  // From a block under the feet' cell: a fence's or a wall's shape reaches 1.5 high.
  for (let x = Math.floor(lo.x); x <= Math.floor(hi.x); x++) {
    for (let y = Math.floor(lo.y) - 1; y <= Math.floor(hi.y); y++) {
      for (let z = Math.floor(lo.z); z <= Math.floor(hi.z); z++) {
        const b = blockAt(new Vec3(x, y, z));
        if (!b || b.boundingBox !== "block") continue;
        for (const s of b.shapes ?? [[0, 0, 0, 1, 1, 1]]) {
          if (x + s[0] < hi.x && x + s[3] > lo.x && y + s[1] < hi.y && y + s[4] > lo.y && z + s[2] < hi.z && z + s[5] > lo.z) return false;
        }
      }
    }
  }
  return true;
}

/**
 * 10o: the cells along one axis that a body's box (0.6 wide) with its middle at `v` reaches into, as the physics counts
 * them (prismarine-physics: the box from v - 0.3 to v + 0.3, a block under it only when it overlaps it, `minZ < box's
 * maxZ`), not a block whose face it only touches. Pressed against a wall the box's far face lies on the wall's face:
 * z10f-s3 (152.20 min) stood at (-1375.2, 47, 2135.7), its box against netherrack at z 2136, over the edge of
 * (-1375, 46, 2135); the plugin's stop put it on x -1375.5, over the open column down to the lava sea, and the stop's
 * guard took the block beyond the face, (-1376, 46, 2136), for a floor (2135.6999999999998 + 0.3 is 2136, which
 * Math.floor counts): it let the stop be, and the body fell 15.9 into the lava sea.
 */
export function cellsUnderTheBox(v: number): number[] {
  const lo = v - 0.3;
  const hi = v + 0.3;
  const cells: number[] = [];
  for (let c = Math.floor(lo); c <= Math.floor(hi); c++) if (c < hi && c + 1 > lo) cells.push(c);
  return cells;
}

/** Whether a body (0.6 wide) with its feet at `p` has a block under some part of it (10o: as the physics counts it, cellsUnderTheBox). */
export function standsOnSomething(blockAt: BlockLookup, p: Vec3Like): boolean {
  const y = Math.floor(p.y - 0.01);
  for (const x of cellsUnderTheBox(p.x)) {
    for (const z of cellsUnderTheBox(p.z)) {
      if (blockAt(new Vec3(x, y, z))?.boundingBox === "block") return true;
    }
  }
  return false;
}

/**
 * 11a (z10r-s4, line 7f184d0, 127.0 min): mineflayer-pathfinder's postProcessPath sets a node's x and z to the middle of
 * its floor's top only up to the first node with a block to break or place; that node and every one after it keep their
 * cell's corner (the Move's floored x and z, the cell's north-west corner), and the plugin walks to that point (8q's open
 * point, "the plugin's raw corners"). The run's goTo dug two blocks at a stand, stepped down one and dropped 2 onto a lone
 * block at a wall's corner, aimed at that block's corner on the wall's face: the body, pressed against the wall, slid
 * along it past the block's edge in the air, the plugin's stop at the node (reached in the air) took its speed over the
 * column beside, open down to the lava sea.
 * Whether a body (0.6 wide) at a raw node's corner reaches over a deadly drop: one of the three cells beside the node's own
 * that its box reaches into there, open at the feet and the head (the diagonal one only when both cells between are open
 * too: a block at the body's height keeps the box out of its row), with lava or fire at the feet, the head or the floor's
 * level, or a column from the floor's level down that holds lava or fire before a floor or is open for DEADLY_DROP
 * (deadlyColumn). A node whose x and z are not whole (the plugin's own centred ones) is no raw corner: false.
 */
export function rawCornerOverDeadlyDrop(blockAt: BlockLookup, node: Vec3Like): boolean {
  if (!Number.isInteger(node.x) || !Number.isInteger(node.z)) return false;
  const feet = Math.floor(node.y + 1e-3);
  const at = (x: number, y: number, z: number): { name: string; boundingBox: string } | null => blockAt(new Vec3(x, y, z));
  const open = (x: number, z: number): boolean => at(x, feet, z)?.boundingBox === "empty" && at(x, feet + 1, z)?.boundingBox === "empty";
  const deadly = (x: number, z: number): boolean => [feet + 1, feet, feet - 1].some((y) => BURNING.has(at(x, y, z)?.name ?? "")) || deadlyColumn(blockAt, x, feet - 1, z);
  const west = open(node.x - 1, node.z);
  const north = open(node.x, node.z - 1);
  if (west && deadly(node.x - 1, node.z)) return true;
  if (north && deadly(node.x, node.z - 1)) return true;
  return west && north && open(node.x - 1, node.z - 1) && deadly(node.x - 1, node.z - 1);
}

/**
 * 11a: a plan's raw landings over a deadly drop aimed at their floor's middle, in place (the plugin's own nodes), as the
 * plugin aims every node before its first dig or placement: a raw node lower than the plan's node before it by more than
 * half a block, a drop or a step down, whose corner reaches over a deadly drop (rawCornerOverDeadlyDrop). The plugin counts
 * such a node reached only once the body has come down to within 1 of it, so the corner is where the body comes down, its
 * speed carrying it on (z10r-s4: 0.3 past it, over the column). The plan's first node is not judged: the body's own height
 * is no node (a plan made at a jump's top on z3a-s1's tower, 8l, starts with a step at the tower's own level). A raw node
 * at the same level or higher keeps its corner: on that tower's top, beside its shaft, the next node's corner is the point
 * between the tower and the step, where the body stops on the tower. Only x and z change. The raw corners centred, "x,y,z".
 */
export function centreRawLandingsOverDrops(blockAt: BlockLookup, path: Array<{ x: number; y: number; z: number }>): string[] {
  const centred: string[] = [];
  for (let i = 1; i < path.length; i++) {
    const n = path[i];
    if (!(n.y < path[i - 1].y - 0.5) || !rawCornerOverDeadlyDrop(blockAt, n)) continue;
    centred.push(`${n.x},${n.y},${n.z}`);
    n.x += 0.5;
    n.z += 0.5;
  }
  return centred;
}

/**
 * 11a: each plan the plugin makes (path_update: it walks the array it emits, the same nodes) with its raw landings over a
 * deadly drop aimed at their floor's middle (centreRawLandingsOverDrops), said as `corner_centred`.
 */
export function centreRawCornersOverDrops(bot: Bot): void {
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  bot.on("path_update" as never, ((results: { path?: Array<{ x: number; y: number; z: number }> } | undefined) => {
    if (!results?.path?.length) return;
    const centred = centreRawLandingsOverDrops(lookup, results.path);
    if (centred.length > 0) bot.emit("corner_centred" as never, `the plan's raw landing${centred.length > 1 ? "s" : ""} over a deadly drop aimed at the middle: ${centred.join(" ")}` as never);
  }) as never);
}

/** 13r: the switch for measuring (off: the plugin's jump left as it leaves it). */
export const staleJumpKnobs = { release: true };

/** 13r: the plugin's resets that leave its keys as they are (mineflayer-pathfinder resetPath(reason, false)). */
const KEYS_KEPT_RESETS: ReadonlySet<string> = new Set(["block_updated", "chunk_loaded", "goal_moved"]);

/**
 * 13r: whether the plugin's jump is left held with no plan to steer it: a reset that keeps the keys (KEYS_KEPT_RESETS) came
 * before, the plan made after it has no move, the jump is down, the body not in water (a swim's jump is the swim's). Pure.
 */
export function staleJump(resetKeptKeys: boolean, planMoves: number, jumpHeld: boolean, inWater: boolean): boolean {
  return resetKeptKeys && planMoves === 0 && jumpHeld && !inWater;
}

/**
 * 13r, the owner (2026-11-29, translated): "falling into a lava sea must not happen under any circumstances." 13k's drill at
 * (-6144, -9217): a walk's tower step on the end of a pier of cobblestone over the lava sea placed its block; the plugin's
 * own placement reset its path without letting go of its keys (blockUpdate: resetPath("block_updated", false)), the plan
 * made after it had no move, and the jump the tower step had pressed stayed down: the body hopped on the one block over the
 * lava sea for ten seconds (8 of 8 reps of the shore drill, shoreFall13r.itest.ts), in the air most of the time, until the
 * walk gave up; a blow then (a mob's, an arrow's) carried it off into the lava (2 of 2). The plugin presses no key without a
 * plan; a jump held then is the tower step's left over: let go.
 */
export function releaseStaleJump(bot: Bot): void {
  let resetKeptKeys = false;
  bot.on("path_reset" as never, ((reason: string) => {
    resetKeptKeys = KEYS_KEPT_RESETS.has(String(reason));
  }) as never);
  bot.on("path_update" as never, ((results: { path?: unknown[] } | undefined) => {
    const moves = results?.path?.length ?? 0;
    if (staleJumpKnobs.release && staleJump(resetKeptKeys, moves, bot.getControlState("jump"), (bot.entity as unknown as { isInWater?: boolean } | undefined)?.isInWater === true)) {
      bot.setControlState("jump", false);
      const p = bot.entity?.position;
      bot.emit("stale_jump" as never, `the jump a tower step left held with no plan let go${p ? ` at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : ""}` as never);
    }
    if (moves > 0) resetKeptKeys = false;
  }) as never);
}

/**
 * 14m (endExit.ts, portal.ts): the walks of the way home through the End's exit portal, the dragon dead: the portal's step
 * cost off while one is under way (counted, the way home's walk and enterPortal's walk onto the rim in it). itest2 of the
 * round: from (0.5, 66, 4.5) beside the fountain, the walk of 1.5 onto its rim ended "no path" four times in a row (every
 * cell there 40 a step: the plan weighed the island round it first). HOME_WALK=off for the line (the cost kept).
 */
const homeWalks = new WeakMap<Bot, number>();
export async function walkHome<T>(bot: Bot, walk: () => Promise<T>): Promise<T> {
  if ((process.env.HOME_WALK ?? "on").trim().toLowerCase() === "off") return walk();
  homeWalks.set(bot, (homeWalks.get(bot) ?? 0) + 1);
  try {
    return await walk();
  } finally {
    const left = (homeWalks.get(bot) ?? 1) - 1;
    if (left > 0) homeWalks.set(bot, left);
    else homeWalks.delete(bot);
  }
}

/** The exit portal in the middle of the End's main island, with its bedrock rim (radius 3). */
const EXIT_PORTAL_RADIUS = 5;
/** Per step: well above a detour round it, below the pathfinder's cut-off, so a goal inside it can still be reached. */
export const EXIT_PORTAL_COST = 40;

/**
 * The cost of stepping on a block at the exit portal in the End: the dragon lands there and
 * breathes, and on g1 a walk across it stuck on the rim three times in one run.
 * 21g: y 50 to 80 round mcagent-eval's portal (its perch at 68.9); on another island moved with its perch (`perch`).
 */
export function exitPortalStepCost(dimension: string, p: Vec3Like, perch: number = PERCH_Y): number {
  if (dimension.replace(/^minecraft:/, "") !== "the_end") return 0;
  const shift = perch - PERCH_Y;
  if (p.y < 50 + shift || p.y > 80 + shift) return 0;
  return Math.hypot(p.x + 0.5, p.z + 0.5) <= EXIT_PORTAL_RADIUS ? EXIT_PORTAL_COST : 0;
}

/**
 * Open cells under the cell the pathfinder places at (or, bridging forward, under the cell it steps
 * into, the placed block's own cell counted) from which on a block placed there is a bridge over a
 * fall that hurts, where a knock lands the bot far below.
 */
export const DEEP_DROP_CELLS = 5;
/** Per block placed over such a fall: well above going down a tower and walking on the ground (about 3 a block dug and 1 a block walked). */
export const BRIDGE_OVER_DROP_COST = 10;

/**
 * The cost of placing a block with a long fall under it. Bridging is how the pathfinder walks
 * from a tower top to a goal on the ground beside it: on g1 4e a goTo from 19 up on a pillar
 * bridged twelve blocks across at 81 to its goal, and the dragon knocked the bot off there
 * ("doomed to fall by Ender Dragon"); another went ten up across twenty blocks, where a
 * fireball's cloud caught it on the bridge with no way out. A player goes down first and walks.
 * Towers are not affected: what a tower places stands on the tower.
 */
export function bridgeOverDropCost(blockAt: BlockLookup, cell: Vec3, deadly: DeadlyColumn = deadlyColumn): number {
  // Never over a deadly drop (cliffEdgeStepCost's rule: 20 or more, or onto lava or fire): the
  // plugin's bridging lets sneak go after each block, and fell so 3 of 4 times at a lava lake's
  // rim (5k, cliff.itest, once a cached search was quick enough to find that way). Such a gap is
  // crossed by the lava bridge's own routine, sneak held the whole way, by its safety verdict
  // (lavaBridge.ts, runGoalOrBridge), or not at all. The coordinator's call.
  if (deadly(blockAt, cell.x, cell.y - 1, cell.z)) return FORBIDDEN;
  for (let dy = 1; dy <= DEEP_DROP_CELLS; dy++) {
    const below = blockAt(cell.offset(0, -dy, 0));
    if (!below || below.boundingBox !== "empty" || below.name === "water") return 0;
  }
  return BRIDGE_OVER_DROP_COST;
}

/** What burns: never stepped into, and never crossed on a bridge. */
const BURNING = new Set(["lava", "fire", "soul_fire"]);
/**
 * Fire a player punches out (5l): one hit puts out a fire or soul fire block (hardness 0), so a
 * fire on the way is no wall. The pathfinder keeps both in its blocks to avoid, which makes the
 * cell not safe to stand in: it breaks the fire first, as one of the move's blocks to break,
 * and never drops into one it has not put out. Only the step costs a little more.
 */
const PUNCHED_OUT = new Set(["fire", "soul_fire"]);
/** The cost of a step into a fire cell, on top of the plugin's own dig cost for it (5l). */
export const FIRE_PUNCH_COST = 2;
/**
 * The column below a cell is searched this deep for lava: the Nether's whole height (its lava sea
 * at y 31, its ground up to y 120). At 48, 5i's `r1` run 3 had a way planned across the lava sea
 * 56 below its arrival shelf, and fell into it with its whole kit 25 s after the arrival.
 */
export const LAVA_COLUMN = 128;
/** Extra cost per lava block beside a cell, so paths keep their distance from lava lakes. */
export const LAVA_NEIGHBOUR_COST = 3;
export const MAGMA_FLOOR_COST = 20;
/** More than the pathfinder's cut-off of 100: a move with this cost is never made. */
export const FORBIDDEN = 1000;
const SIDES = [new Vec3(1, 0, 0), new Vec3(-1, 0, 0), new Vec3(0, 0, 1), new Vec3(0, 0, -1)];

type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

/**
 * The cost of standing (or holding the head) in `cell`: FORBIDDEN in lava, and above a column
 * that ends in lava or fire before it ends on a floor, which is what a bridge over a lava lake,
 * a drop into lava and a walk across a lava surface have in common. Lava beside the cell and
 * magma underfoot only cost extra. The pathfinder's own rules already keep it out of lava; they
 * do not stop it from bridging across.
 *
 * A fire cell is passed by putting it out first (5l; PUNCHED_OUT): FIRE_PUNCH_COST, unless lava
 * is beside it or below it, and a fire lying on a floor ends the column below like the floor (the
 * head cell above a fire on the way). A fire with nothing under it stays a column of fire.
 */
export function lavaStepCost(blockAt: BlockLookup, cell: Vec3): number {
  const never = lavaNeverCost(blockAt, cell);
  return never >= FORBIDDEN ? never : never + lavaBesideCost(blockAt, cell);
}

/** lavaStepCost's part that holds in every mode (5q): into lava or fire, over a column to lava, a fire put out, magma underfoot. */
export function lavaNeverCost(blockAt: BlockLookup, cell: Vec3): number {
  const here = blockAt(cell);
  let cost = 0;
  if (here && PUNCHED_OUT.has(here.name)) {
    if (lavaAround(blockAt, cell)) return FORBIDDEN;
    cost += FIRE_PUNCH_COST;
  } else if (here && BURNING.has(here.name)) return FORBIDDEN;
  for (let dy = 1; dy <= LAVA_COLUMN; dy++) {
    const below = blockAt(cell.offset(0, -dy, 0));
    if (!below) break;
    if (PUNCHED_OUT.has(below.name) && blockAt(cell.offset(0, -dy - 1, 0))?.boundingBox === "block") break;
    if (BURNING.has(below.name)) return FORBIDDEN;
    if (below.boundingBox === "block") {
      if (dy === 1 && below.name === "magma_block") cost += MAGMA_FLOOR_COST;
      // 5s: never onto pointed dripstone: a fall onto a stalagmite hurts double and more (5m's review
      // r1 R060: "took 13 damage in 4 hits" on a goTo through a dripstone cave, then twice
      // "impaled on a stalagmite", a flight at health 7 among them). Its box reads as a full block.
      if (dy === 1 && below.name === "pointed_dripstone") return FORBIDDEN;
      break;
    }
  }
  return cost;
}

/**
 * 10x: the break rule: FORBIDDEN (the plugin's "can't break" at 100 and more) for a block with lava beside the open cell
 * over it (lavaFlow.lavaBesideTheCellOver), in every mode. Not cached: it reads over the block, which the step caches do
 * not watch (stepCostCache.ts); the plugin asks it only for a block it would dig, after its own dontCreateFlow.
 */
export function lavaOverDigRule(blockAt: BlockLookup): (block: { position?: Vec3 }) => number {
  // Named: the server test takes it out by its name to let the run's trench come (forestLava10x.itest.ts, walk-nodig).
  return function lavaOverDig(block) {
    return block.position && lavaBesideTheCellOver(blockAt, block.position) ? FORBIDDEN : 0;
  };
}

/** The block's type at a cell by its state id (name and box; no Block made: the rule above is asked for every dig weighed), null unloaded. */
function stateLookup(bot: Bot): BlockLookup {
  const types = bot.registry.blocksByStateId as unknown as Record<number, { name: string; boundingBox: string } | undefined>;
  return (p) => {
    if (!bot.world.getColumnAt(p)) return null;
    return types[bot.world.getBlockStateId(p)] ?? null;
  };
}

/** lavaStepCost's part for lava beside the cell (at its level or the floor's), weighed in danger only (5q). */
export function lavaBesideCost(blockAt: BlockLookup, cell: Vec3): number {
  let cost = 0;
  for (const side of SIDES) {
    if (blockAt(cell.plus(side))?.name === "lava") cost += LAVA_NEIGHBOUR_COST;
    if (blockAt(cell.plus(side).offset(0, -1, 0))?.name === "lava") cost += LAVA_NEIGHBOUR_COST;
  }
  return cost;
}

/**
 * How the bot walks (5q, the owner's word): "when it has full health and is in no fight, it should
 * walk quite normally, without extra lava rules, and be able to find things; when it is fighting or
 * fleeing, or dangerous mobs are right beside it, it should avoid lava and not walk at fortress edges
 * with lava below". Calm: health CALM_HEALTH or more, no reflex reaction steering it, no hostile within
 * DANGER_NEAR. Then the plan weighs no lava beside a cell and no deadly edge; what no walk does in
 * any mode stays (into lava or fire, a column down to lava, the plugin's own blocks to avoid, the
 * void's edge in the End, the exit portal, the bridge's rules, the low-health lava rule). Danger:
 * lava beside costs as before, a deadly edge (a drop of 20 or onto lava, no railing) DANGER_EDGE_FACTOR
 * times its cost. Judged every 5 ticks (updateWalkMode); a walk is planned again when it changes
 * (runGoal). Pure, for the unit test.
 */
export type WalkMode = "calm" | "danger";
export const CALM_HEALTH = 16;
export const DANGER_NEAR = 5;
export const DANGER_EDGE_FACTOR = 3;

export function judgeWalkMode(state: { health: number; reacting: string | null; hostileWithin: number | null; held?: string | null }): { mode: WalkMode; why: string } {
  if (state.reacting) return { mode: "danger", why: `the reflex ${state.reacting}` };
  if (state.health < CALM_HEALTH) return { mode: "danger", why: `health ${Math.round(state.health)}` };
  if (state.hostileWithin !== null && state.hostileWithin <= DANGER_NEAR) return { mode: "danger", why: `a hostile ${state.hostileWithin.toFixed(1)} off` };
  // anger1 (angerLeft.ts): a hold a call puts on its walks (the pearl hunt's, while an enderman angry at the bot may come back).
  if (state.held) return { mode: "danger", why: state.held };
  return { mode: "calm", why: "calm" };
}

/** anger1 (angerLeft.ts): the holds a call puts on the bot's walks, each a reason for the danger mode or null. */
const dangerHolds = new WeakMap<Bot, Set<() => string | null>>();

/** anger1: while the release is not called, `why` (asked at each judgement) can hold the walks in the danger mode. */
export function holdWalkDanger(bot: Bot, why: () => string | null): () => void {
  let holds = dangerHolds.get(bot);
  if (!holds) {
    holds = new Set();
    dangerHolds.set(bot, holds);
  }
  holds.add(why);
  return () => {
    dangerHolds.get(bot)?.delete(why);
  };
}

function heldDanger(bot: Bot): string | null {
  for (const why of dangerHolds.get(bot) ?? []) {
    const words = why();
    if (words) return words;
  }
  return null;
}

const walkModes = new WeakMap<Bot, { mode: WalkMode; why: string }>();

/** The bot's walk mode as last judged (calm before the first judgement). */
export function walkModeOf(bot: Bot): WalkMode {
  return walkModes.get(bot)?.mode ?? "calm";
}

/** Judges the walk mode now; says "walk_mode" on a change. */
export function updateWalkMode(bot: Bot): WalkMode {
  if (!bot.entity?.position || !bot.entities) return walkModeOf(bot);
  const hostile = nearbyEntities(bot, { maxDistance: DANGER_NEAR + 1, kind: "hostile" })[0];
  const judged = judgeWalkMode({ health: bot.health, reacting: reactingOf(bot), hostileWithin: hostile ? hostile.distance : null, held: heldDanger(bot) });
  const before = walkModes.get(bot)?.mode ?? "calm";
  walkModes.set(bot, judged);
  if (judged.mode !== before) bot.emit("walk_mode" as never, `${judged.mode}: ${judged.why}` as never);
  return judged.mode;
}

/** Lava beside a cell (at its level or below it), or right under it. */
function lavaAround(blockAt: BlockLookup, cell: Vec3): boolean {
  if (blockAt(cell.offset(0, -1, 0))?.name === "lava") return true;
  return SIDES.some((side) => blockAt(cell.plus(side))?.name === "lava" || blockAt(cell.plus(side).offset(0, -1, 0))?.name === "lava");
}

// 5s: the edge by the health left. A fall of n blocks hurts n - 3; at health h a drop of h + 3 kills.

/** At this health or less a cell beside a drop the health would not outlive costs CLIFF_EDGE_COST (lowHealthEdgeRule). */
export const LOW_HEALTH_EDGE = 8;

/**
 * The deepest drop beside the cell, in blocks, by cliffEdgeStepCost's reading of an edge (the 8
 * neighbouring columns from the cell's floor level down, railings and walkways not counted, no
 * floor of its own no edge): up to DEADLY_DROP + 1; lava or fire under the open column counts as
 * DEADLY_DROP + 1; water breaks the fall (0), as an unloaded block does.
 */
export function deepestDropBeside(blockAt: BlockLookup, p: Vec3Like): number {
  const own = blockAt(new Vec3(p.x, p.y - 1, p.z));
  if (own && own.boundingBox !== "block") return 0;
  const barrier = (dx: number, dz: number): boolean => blockAt(new Vec3(p.x + dx, p.y, p.z + dz))?.boundingBox === "block";
  if ((barrier(1, 0) && barrier(-1, 0)) || (barrier(0, 1) && barrier(0, -1))) return 0;
  let deepest = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    if (barrier(dx, dz) || (dx !== 0 && dz !== 0 && barrier(dx, 0) && barrier(0, dz))) continue;
    for (let dy = 0; dy <= DEADLY_DROP; dy++) {
      const b = blockAt(new Vec3(p.x + dx, p.y - 1 - dy, p.z + dz));
      if (!b || b.name === "water") break;
      if (BURNING.has(b.name)) {
        if (dy > 0) deepest = DEADLY_DROP + 1;
        break;
      }
      if (b.boundingBox === "block") {
        deepest = Math.max(deepest, dy);
        break;
      }
      if (dy === DEADLY_DROP) deepest = DEADLY_DROP + 1;
    }
  }
  return deepest;
}

/** The step rule: CLIFF_EDGE_COST for a cell beside a drop of the health + 3 or more while health is LOW_HEALTH_EDGE or less (not in the End: its void has its own). */
export function lowHealthEdgeRule(health: () => number, dimension: () => string, dropBeside: (block: { position?: Vec3 }) => number): (block: { position?: Vec3 }) => number {
  return (block) => {
    if (!block.position) return 0;
    const h = health();
    if (h > LOW_HEALTH_EDGE || dimension().replace(/^minecraft:/, "") === "the_end") return 0;
    const drop = dropBeside(block);
    // The deadly drops of 20 and more have their own cost already (cliffEdgeStepCost).
    return drop >= h + 3 && drop <= DEADLY_DROP ? CLIFF_EDGE_COST : 0;
  };
}

/** At this health or less a cell beside lava is no step (lowHealthLavaRule). */
export const LOW_HEALTH_LAVA = 6;

/** Lava beside the cell (a side at the feet or the floor's level) or right under its floor. */
export function lavaBeside(blockAt: BlockLookup, cell: Vec3): boolean {
  if (blockAt(cell.offset(0, -2, 0))?.name === "lava" && blockAt(cell.offset(0, -1, 0))?.boundingBox === "block") return true;
  return SIDES.some((side) => blockAt(cell.plus(side))?.name === "lava" || blockAt(cell.plus(side).offset(0, -1, 0))?.name === "lava");
}

/** The step rule: FORBIDDEN for a cell beside lava (the cached verdict) while health is LOW_HEALTH_LAVA or less. */
export function lowHealthLavaRule(health: () => number, besideLava: (block: { position?: Vec3 }) => number): (block: { position?: Vec3 }) => number {
  return (block) => (block.position && health() <= LOW_HEALTH_LAVA && besideLava(block) > 0 ? FORBIDDEN : 0);
}

/**
 * Pathfinder rules for lava and fire, in every dimension, and the parkour jump's rules (10c, jumps.ts: the
 * Nether's jumps as the overworld's since 10c; 3b had none there, "where a missed jump lands in a lava lake far more
 * often than on the ground").
 */
export function keepOffLavaAndFire(bot: Bot, movements: Movements): void {
  // Fire (the plugin's own entry) and soul fire are blocks to avoid: never a cell to stand in as
  // it is, so a move through one breaks it first (one punch), and no drop lands in one (5l).
  const soulFire = bot.registry.blocksByName.soul_fire;
  if (soulFire) movements.blocksToAvoid.add(soulFire.id);
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  // Its step rule (lavaStepCost) is setupNavigation's, through the step-cost cache (5k).
  // A parkour jump is only checked where it lands; the gap it flies over can be a lava channel.
  // The wrappers call the plugin's own move on the object they are called on (`this`), not on
  // these movements: archery, combat and swimming copy them (Object.assign onto a new object, the
  // wrappers with them) and change what the copy may do (no digging, no towers); a wrapper bound
  // to the original made every copy move as the original (5l: archery's step out walled in dug
  // its way out).
  type Node = { x: number; y: number; z: number };
  type Self = Movements & { getMoveParkourForward(node: Node, dir: Node, neighbors: Node[]): void; getMoveDown(node: Node, neighbors: Node[]): void };
  const plugin = Object.getPrototypeOf(movements) as Self;
  const parkourMoves = movements as unknown as Self;
  type Steps = { getBlock(node: Node, dx: number, dy: number, dz: number): { position?: Vec3 }; exclusionStep(block: { position?: Vec3 }): number; jumpLimit?: JumpLimit; jumpOverLava?: boolean };
  parkourMoves.getMoveParkourForward = function (this: Self, node: Node, dir: Node, neighbors: Node[]): void {
    const before = neighbors.length;
    plugin.getMoveParkourForward.call(this, node, dir, neighbors);
    if (neighbors.length === before) return;
    // 10c: the jump's rules by the body's physics (jumps.ts): a fight's moves (jumpLimit), the fire, the hostiles about.
    const steps = this as unknown as Steps;
    const fire = underFire(bot);
    const hostiles = jumpWatch(bot).hostiles;
    for (let i = neighbors.length - 1; i >= before; i--) {
      const landing = neighbors[i];
      const length = Math.max(Math.abs(landing.x - node.x), Math.abs(landing.z - node.z));
      // 8a: nor a jump through a waterfall onto solid ground (z2b-s3, 16.78 min: a jump of 4 over a gap 17 deep, its
      // line through the falling water at a waterfall's top; the water took the jump's speed and the bot fell 17.7 into
      // the pool below). 8k, the owner's word: only that; a jump into water, out of or over still water is a jump
      // (jumpThroughFalls).
      if (jumpThroughFalls((p) => bot.blockAt(p), node, dir, landing)) {
        neighbors.splice(i, 1);
        continue;
      }
      // 10c: lava or fire in the gap at a height the body passes: never (a jump down beside a lava channel at its landing).
      if (burningInTheGap(lookup, node, landing)) {
        neighbors.splice(i, 1);
        continue;
      }
      // A long jump over a column down to lava (3b): never. 10c, the owner's word: a simple jump over one is a jump (it
      // lands with the keys let go and under a hit's push from the side or behind; lava is never its landing); not in a
      // plan with lava bridges (bridgingMovements: jumpOverLava false), which bridges such a column.
      let refused = false;
      if (!simpleJump(node, landing) || steps.jumpOverLava === false) {
        for (let d = 1; d < length && !refused; d++) refused = lavaStepCost(lookup, new Vec3(node.x + dir.x * d, node.y, node.z + dir.z * d)) >= FORBIDDEN;
      }
      // 10c: lava is never a landing: the landing cell's own step rules (the plugin weighs a forward jump's head cell only):
      // running lava beside (6d), lava over the feet beside (9v), the low-health lava rule, dripstone underfoot.
      if (!refused) refused = steps.exclusionStep(steps.getBlock(landing, 0, 0, 0)) >= FORBIDDEN;
      // 10c: a long jump in a fight's moves or under fire, a hostile at the landing (jumps.ts jumpRefusal).
      if (!refused) refused = jumpRefusal({ node, landing, limit: steps.jumpLimit, fire, hostiles }) !== null;
      // 10c: in the Nether the simple jumps only (jumps.ts jumpKnobs.netherLong; docs/phases/10c.md section 7: the search
      // there with the long ones visited twice the nodes, and ran out of its time on the bisect fortress's hard plan).
      if (!refused && !jumpKnobs.netherLong && !simpleJump(node, landing) && String(bot.game?.dimension ?? "").includes("nether")) refused = true;
      if (refused) neighbors.splice(i, 1);
      else {
        if (jumpKnobs.lengthCost > 0) (landing as Node & { cost: number }).cost += jumpKnobs.lengthCost * (length - 1);
        if (jumpKnobs.deadlyCost > 0) {
          let over = false;
          for (let d = 1; d < length && !over; d++) over = deadlyColumn(lookup, node.x + dir.x * d, node.y - 1, node.z + dir.z * d);
          if (over) (landing as Node & { cost: number }).cost += jumpKnobs.deadlyCost;
        }
      }
    }
  };
  // A straight drop down (the floor dug, or the start cell over a hole) lands in water at any depth:
  // the plugin limits a landing on ground to maxDropDown, and a drop beside into water only by
  // infiniteLiquidDropdownDistance, not this one (5i: from the rim of a 12-deep shaft, the bot's
  // centre over the hole, the path went straight down into the pool at its foot).
  parkourMoves.getMoveDown = function (this: Self, node: Node, neighbors: Node[]): void {
    const before = neighbors.length;
    plugin.getMoveDown.call(this, node, neighbors);
    if (this.infiniteLiquidDropdownDistance) return;
    for (let i = neighbors.length - 1; i >= before; i--) {
      if (node.y - neighbors[i].y > this.maxDropDown) neighbors.splice(i, 1);
    }
  };
  // A diagonal step up through rock digs the block over the head first (5p): the plugin's move digs
  // one side's two blocks, the target's two and the block over the head last, and the side's upper
  // block is hidden behind the block over the head until then. The vanilla rule refused that dig
  // ("... is in the way"), and the plugin planned the same way again, some 230 times a walk, until
  // the stuck watch ended it after 12 s; each refusal left a pair of diggingAborted/diggingCompleted
  // listeners behind (the plugin's resetPath while its digging flag is still set). A player digs
  // over the head first (diagonalDig.itest).
  type Breaking = Node & { toBreak: Node[] };
  type Diagonal = { getMoveDiagonal(node: Node, dir: Node, neighbors: Breaking[]): void };
  const pluginDiagonal = plugin as unknown as Diagonal;
  // 8y: a cobweb's cell by its state id (cobweb.ts diagonalPastWeb), no block object for it; a bot with no world of its
  // own (the planner's unit tests, over blockAt alone) by the block.
  const web = bot.registry.blocksByName.cobweb;
  const isWeb = (p: Vec3): boolean => {
    if (!web) return false;
    const world = bot.world as { getBlockStateId?: (p: Vec3) => number | undefined } | undefined;
    if (!world?.getBlockStateId) return bot.blockAt(p)?.name === "cobweb";
    const id = world.getBlockStateId(p);
    return typeof id === "number" && id >= web.minStateId && id <= web.maxStateId;
  };
  // wedge1: the corner rule's cells by their state ids (wedge.ts stateBoxes); a bot with no world of its own by the plugin's getBlock.
  const boxAt = stateBoxes(bot);
  (movements as unknown as Diagonal).getMoveDiagonal = function (this: Diagonal, node: Node, dir: Node, neighbors: Breaking[]): void {
    const before = neighbors.length;
    pluginDiagonal.getMoveDiagonal.call(this, node, dir, neighbors);
    // 5q: no diagonal jump up past a corner (diagonalJumpClear).
    const self = this as unknown as { getBlock(node: Node, dx: number, dy: number, dz: number): { physical: boolean; position?: Node } };
    for (let i = neighbors.length - 1; i >= before; i--) {
      const next = neighbors[i];
      // 6d: none past a corner of lava or fire (lavaFlow.diagonalPastLava): the box crosses into it.
      if (diagonalPastLava(lookup, node, dir, next.y)) {
        neighbors.splice(i, 1);
        continue;
      }
      // 8y, the owner's word: a cobweb counts as a block; none past a web's corner the step does not dig (cobweb.ts).
      if (diagonalPastWeb(isWeb, node, dir, next.y, next.toBreak)) {
        neighbors.splice(i, 1);
        continue;
      }
      // wedge1 (wedge.ts corner, docs/phases/wedge1.md): none level or down past a corner both of whose sides are closed for the
      // box, one by a raised floor it cannot step onto (p2b walk-2's corridor: two fences' tops under a ceiling two high).
      if (wedgeKnobs.corner && next.y <= node.y) {
        const cells = self as unknown as { getBlock(node: Node, dx: number, dy: number, dz: number): CellBox };
        const at: CellAt = boxAt ? (dx, dy, dz) => boxAt(node.x + dx, node.y + dy, node.z + dz) : (dx, dy, dz) => cells.getBlock(node, dx, dy, dz);
        const dug = (dx: number, dy: number, dz: number): boolean => next.toBreak.some((b) => b.x === node.x + dx && b.y === node.y + dy && b.z === node.z + dz);
        if (diagonalPastRaisedCorner(at, dir, next.y - node.y, dug)) {
          neighbors.splice(i, 1);
          continue;
        }
      }
      // star1 (currentCorner.ts): none past a closed corner in running water; the current holds the body there, straight steps get round.
      if (currentKnobs.corner) {
        const dug = (x: number, y: number, z: number): boolean => next.toBreak.some((b) => b.x === x && b.y === y && b.z === z);
        const blockedAt = (dx: number, dy: number, dz: number): boolean => self.getBlock(node, dx, dy, dz).physical && !dug(node.x + dx, node.y + dy, node.z + dz);
        if (diagonalAgainstCurrent((c) => bot.blockAt(c), blockedAt, node, dir)) {
          neighbors.splice(i, 1);
          continue;
        }
      }
      // 12r (z11j-s4): in a flight no level or downward diagonal past a wall's corner with a hole beside (diagonalPastHoleCorner):
      // the box meets the corner, slides along the wall over the hole and falls when the keys go.
      if (next.y <= node.y && FLIGHT_STEERING.has(reactingOf(bot) ?? "")) {
        const dug = new Set(next.toBreak.map((b) => `${b.x},${b.y},${b.z}`));
        const blockedAt = (dx: number, dy: number, dz: number): boolean => {
          const b = self.getBlock(node, dx, dy, dz);
          return b.physical && !dug.has(`${node.x + dx},${node.y + dy},${node.z + dz}`);
        };
        if (diagonalPastHoleCorner(lookup, blockedAt, node, dir)) {
          neighbors.splice(i, 1);
          continue;
        }
      }
      if (next.y > node.y) {
        const breaks = new Set(next.toBreak.map((b) => `${b.x},${b.y},${b.z}`));
        const blocked = (dx: number, dy: number, dz: number): boolean => {
          const b = self.getBlock(node, dx, dy, dz);
          return b.physical && !breaks.has(`${node.x + dx},${node.y + dy},${node.z + dz}`);
        };
        if (!diagonalJumpClear(blocked, dir)) {
          neighbors.splice(i, 1);
          continue;
        }
        // 10c: none past a hole's corner (diagonalUpPastHole): the box catches on the step's face and slides over the hole.
        if (diagonalUpPastHole(lookup, node, dir)) {
          neighbors.splice(i, 1);
          continue;
        }
      }
      digOverTheHeadFirst(node, next.toBreak);
    }
  };
  // 10c, the owner's word: the plugin's parkour in the Nether too (3b had none there, "where a missed jump lands in a lava
  // lake far more often than on the ground", a rule from before every lava rule above): the simple jumps (the long ones
  // off there: the parkour wrapper, jumpKnobs.netherLong), lava never a landing (8q, 9v), the take-off's guards the same.
  const byDimension = (): void => {
    const dimension = String(bot.game?.dimension ?? "").replace(/^minecraft:/, "");
    movements.placeCost = placeCostIn(dimension);
  };
  byDimension();
  bot.on("spawn", byDimension);
  bot.on("game", byDimension);
}

/**
 * 8a, narrowed in 8k (the owner's word, 2026-11-23: "he should still be allowed to jump into water; only when he really
 * wants to jump through a waterfall, the landing block a solid one and flowing water in his path, he should not"):
 * whether a parkour jump from the feet cell `node` along `dir` to the feet cell `landing` goes through running water
 * (runningWater) at the feet's or the head's height anywhere on its line, the landing's column too, onto solid ground
 * (the landing's feet cell holds no water). A jump into water, or over or out of still water, is not one.
 */
export function jumpThroughFalls(blockAt: (p: Vec3) => Block | null, node: Vec3Like, dir: { x: number; z: number }, landing: Vec3Like): boolean {
  if (holdsWater(blockAt(new Vec3(landing.x, landing.y, landing.z)))) return false;
  const length = Math.max(Math.abs(landing.x - node.x), Math.abs(landing.z - node.z));
  for (let d = 1; d <= length; d++) {
    for (const dy of [0, 1]) if (runningWater(blockAt(new Vec3(node.x + dir.x * d, node.y + dy, node.z + dir.z * d)))) return true;
  }
  return false;
}

/**
 * Whether a diagonal jump up (one across, one along, one up) has room on both sides (5q): the cells
 * beside the way at the body's height over the jump (one and two above the start's feet cell), on
 * both sides, free or dug by the move. The plugin takes the move when one side
 * is free; with the other side a wall the body's box catches its corner in the jump, and the
 * plugin's own simulation of the jump says it cannot be done: it holds no key, plans the same move
 * again after its 3.5 s, and the stuck watch ends the walk after 12 s. On the bisect fortress's
 * west start every walk of a search stuck so at one spot (8 walks, 100 s), and in 5p's n4 run
 * R198 four walks at another: a basalt step one high on one side, a wall two high on the other,
 * the bot pressed into the corner. Two straight moves go round the corner. `blocked(dx, dy, dz)`:
 * that cell (from the start's feet cell) stops the body and is not dug by the move.
 */
export function diagonalJumpClear(blocked: (dx: number, dy: number, dz: number) => boolean, dir: { x: number; z: number }): boolean {
  for (const [sx, sz] of [
    [dir.x, 0],
    [0, dir.z]
  ]) {
    if (blocked(sx, 1, sz) || blocked(sx, 2, sz)) return false;
  }
  return true;
}

/**
 * 10c: whether a diagonal jump up from the feet cell `node` along `dir` passes a hole's corner: a side cell of the two it
 * passes (one across, one along) with no floor under it and a drop that hurts below (hurtingColumn: 4 or more, or down to
 * lava or fire). The plugin's diagonal move takes the cheaper side and needs the other side's cells free only; from a
 * take-off off its node's middle (the plugin counts a node reached within 0.35) the box meets the step's face in the
 * jump's first ticks, held on that axis while the other carries it on over the side cell: with the keys held the plugin
 * climbs on once the feet are over the step; with them let go in the air (a plan turned in the air, a hit) it falls
 * into the hole (9v's z9o-s2 at the pit's corner, into lava; the round's lab and server case dry). Two straight moves
 * (a step along, a jump up) have no corner to catch.
 */
export function diagonalUpPastHole(blockAt: BlockLookup, node: Vec3Like, dir: { x: number; z: number }): boolean {
  for (const [sx, sz] of [
    [dir.x, 0],
    [0, dir.z]
  ]) {
    const x = node.x + sx;
    const z = node.z + sz;
    if (blockAt(new Vec3(x, node.y - 1, z))?.boundingBox === "block") continue;
    if (hurtingColumn(blockAt, x, node.y - 1, z)) return true;
  }
  return false;
}

/**
 * 12r, z11j-s4's death (263 min, a cave): the flight from a creeper walked a one-wide ledge round the pit's wall, its plan
 * a level diagonal from (1343, 50, -8745) to (1344, 50, -8744) past the wall's corner at (1344, 50, -8745), the other side
 * (1343, 50, -8744) open over the pit, 13 down. The plugin's diagonal takes the free side and asks nothing of its floor; the
 * box met the corner, was held on x at 1343.7 and slid on along the wall's face until it was over the pit, its edge on the
 * next floor's edge (x 1344.0): the step guard let the keys go there three times (its fight's rule: a step lands with the
 * keys let go after its first tick), the drift's sneak was held (prismarine-physics' edge clamp counts any block in the box's
 * cells a floor, the wall's too), and at a tick with no key the body fell, 17.5 to 10, into the zombies below.
 * Whether a level or downward diagonal from the feet cell `node` along `dir` passes such a corner (pure but for the reads):
 * one side cell (one across, one along) blocked at the feet or the head (`blockedAt`: not dug by the move), the other open at
 * both with no floor under it and a fall of FLIGHT_WORST_FALL or more below (or lava or fire). Two straight moves (round the
 * corner, a step up and down) keep the box on floors. Both sides open: no corner to catch.
 */
export function diagonalPastHoleCorner(blockAt: BlockLookup, blockedAt: (dx: number, dy: number, dz: number) => boolean, node: Vec3Like, dir: { x: number; z: number }): boolean {
  const sides: Array<[number, number]> = [
    [dir.x, 0],
    [0, dir.z]
  ];
  const blocked = sides.map(([sx, sz]) => blockedAt(sx, 0, sz) || blockedAt(sx, 1, sz));
  for (let k = 0; k < 2; k++) {
    if (!blocked[1 - k] || blocked[k]) continue;
    const [sx, sz] = sides[k];
    const x = node.x + sx;
    const z = node.z + sz;
    if (blockAt(new Vec3(x, node.y - 1, z))?.boundingBox === "block") continue;
    if (fallColumn(blockAt, x, node.y - 1, z, FLIGHT_WORST_FALL)) return true;
  }
  return false;
}

/** 12r: whether the column from (x, top, z) down is open for `depth` or more (no water ends it first), or open down to lava or fire (looked at down to DEADLY_DROP). */
export function fallColumn(blockAt: BlockLookup, x: number, top: number, z: number, depth: number): boolean {
  for (let dy = 0; dy <= DEADLY_DROP; dy++) {
    const b = blockAt(new Vec3(x, top - dy, z));
    if (!b || b.name === "water") return false;
    if (BURNING.has(b.name)) return true;
    if (b.boundingBox === "block") return dy >= depth;
  }
  return true;
}

/** A move's digs with the block over the head (node + (0, 2, 0)) first, when it is among them (5p; keepOffLavaAndFire). */
export function digOverTheHeadFirst(node: Vec3Like, toBreak: Vec3Like[]): void {
  const k = toBreak.findIndex((b) => b.x === node.x && b.y === node.y + 2 && b.z === node.z);
  if (k > 0) toBreak.unshift(...toBreak.splice(k, 1));
}

/**
 * What a block the pathfinder places costs (a tower's step, a bridge's), on top of the move: the
 * plugin's 1 makes a tower's step (2) as cheap as a natural step up, so a goTo towered where a way
 * already led (5n, the owner's note; the probe at 5l's spots, same seed: from run I's start up onto
 * the fortress bridge the plan towered 20 blocks, 12 in one column, where a way of 91 moves led with
 * no block placed; with 3 it took that way; back up to run J's start, 19 tower blocks with 1, 8 with
 * 3). In the Nether only: there a way usually leads along the fortress, and the search, with more
 * to weigh, took 1.6 to 6.0 s for J's and 5.7 to 7.0 s for I's (a plan out of goTo's 10 s is walked
 * in stages, stagedGoto).
 */
export const NETHER_PLACE_COST = 3;

export function placeCostIn(dimension: string): number {
  return dimension.replace(/^minecraft:/, "") === "the_nether" ? NETHER_PLACE_COST : 1;
}

/**
 * No reaction builds the bot higher than three above the ground it started from, nor at all while
 * a shooter sees it (5l; climbRule.ts): a flight's way that towers or builds a stair up is cut at
 * that top. The reaction's ground is set when it starts (reacting.ts); a program's goTo is not held, but for 11y's rule: no
 * step up built onto a stand a blaze's or a ghast's push carries over a deadly edge while one sees the bot (blazeRim.ts).
 */
export function holdReactionsToTheClimbRule(bot: Bot, movements: Movements): void {
  type Node = { x: number; y: number; z: number; toPlace?: unknown[] };
  type Self = { getNeighbors(node: Node): Node[] };
  // On the object it is called on (a copy of these movements too: see keepOffLavaAndFire).
  const plugin = Object.getPrototypeOf(movements) as Self;
  const moves = movements as unknown as Self;
  const shooter = cachedShooterSeeing(bot);
  const rimShooters = cachedRimShooters(bot);
  moves.getNeighbors = function (this: Self, node: Node): Node[] {
    const all = plugin.getNeighbors.call(this, node);
    const ground = reactionGround(bot);
    if (ground === null) {
      // 11y (blazeRim.ts builtOntoRim): a program's walk builds no step up onto a stand a blaze's or a ghast's push, from one
      // that sees the bot, carries over a deadly edge (z11c-s2r2: its walk's tower and the step built on from its top).
      const shooters = rimShooters();
      if (shooters.length === 0) return all;
      const lookup = stateLookup(bot);
      return all.filter((next) => next.y <= node.y || !next.toPlace?.length || !builtOntoRim(lookup, node, next, shooters, bot.health));
    }
    // 10m: on a retreat's leg back along its trail, up to the trail's point it walks back to (reacting.ts trailClimbOf).
    const held = trailClimbGround(ground, trailClimbOf(bot));
    return all.filter((next) => next.y <= node.y || !next.toPlace?.length || !builtTooHigh(held, node, next, shooter() !== null));
  };
}

/**
 * Cancels navigation right now. Not `bot.pathfinder.stop()`: that only sets a flag that is
 * honoured at the next path node, and when nothing is running it cancels the *next* goto.
 */
export function stopNavigation(bot: Bot): void {
  bot.pathfinder.setGoal(null);
  bot.clearControlStates();
}

export function roundPos(p: Vec3Like): Vec3Like {
  const r = (n: number): number => Math.round(n * 10) / 10;
  return { x: r(p.x), y: r(p.y), z: r(p.z) };
}

export function requirePos(value: unknown, what: string): Vec3 {
  const p = value as Partial<Vec3Like> | null | undefined;
  if (!p || ![p.x, p.y, p.z].every((n) => typeof n === "number" && Number.isFinite(n))) {
    throw new ActionError("invalid_argument", `${what} must be {x, y, z} with finite numbers, got ${JSON.stringify(value)}`);
  }
  return new Vec3(p.x as number, p.y as number, p.z as number);
}

/**
 * Runs a pathfinder goal with a timeout, abort handling and stuck detection,
 * and turns pathfinder's errors into ActionErrors.
 */
/** What tells why navigation got stuck: taken at the moment it is detected, before anything is reset. */
export interface StuckDiagnostics {
  /** Physics ticks per second while the goal ran; 20 is normal, 0 means the bot's physics did not run. */
  physicsTicksPerSecond: number;
  physicsEnabled: boolean;
  /** Movement keys held at that moment. */
  controls: string[];
  pathfinder: { moving: boolean; mining: boolean; building: boolean };
  velocity: Vec3Like;
  onGround: boolean;
  /** Blocks at the feet, at the head and under the bot. */
  blocks: { feet: string | null; head: string | null; below: string | null };
}

type DiagnosableBot = Pick<Bot, "physicsEnabled" | "controlState" | "entity" | "blockAt"> & {
  pathfinder: Pick<Bot["pathfinder"], "isMoving" | "isMining" | "isBuilding">;
};

export function stuckDiagnostics(bot: DiagnosableBot, physicsTicks: number, seconds: number): StuckDiagnostics {
  const feet = bot.entity.position.floored();
  const name = (dy: number): string | null => bot.blockAt(feet.offset(0, dy, 0))?.name ?? null;
  const v = bot.entity.velocity;
  return {
    physicsTicksPerSecond: Math.round((physicsTicks / Math.max(seconds, 0.001)) * 10) / 10,
    physicsEnabled: bot.physicsEnabled,
    controls: Object.entries(bot.controlState)
      .filter(([, held]) => held)
      .map(([key]) => key),
    pathfinder: { moving: bot.pathfinder.isMoving(), mining: bot.pathfinder.isMining(), building: bot.pathfinder.isBuilding() },
    velocity: { x: Math.round(v.x * 100) / 100, y: Math.round(v.y * 100) / 100, z: Math.round(v.z * 100) / 100 },
    onGround: bot.entity.onGround,
    blocks: { feet: name(0), head: name(1), below: name(-1) }
  };
}

/** A tower's step that gets the bot neither sideways nor a block up in this long is planned again (runGoal). */
export const TOWER_STUCK_MS = 3000;
/** At most this often in one walk; then the stuck watch decides. */
export const TOWER_REPLANS = 3;
/** The plugin idle this long with its goal set and not reached: its goal set again (runGoal). */
export const IDLE_REPLAN_MS = 2000;
export const IDLE_REPLANS = 3;

/** The plugin following a path with no key held this long, the bot still: onto its cell's middle and planned again (runGoal). */
export const WEDGED_MS = 1500;
export const WEDGED_REPLANS = 3;

/**
 * The bot set on the middle of its cell, as the plugin's own stop does when it is more than 0.2 off
 * it (5q, the wedged walk: 0.2 off, pressed into a corner, the plugin's stop left it there): only
 * when the feet and head cells are the body's (nothing with a box in them) and the floor under the
 * middle is a block, so the move is within the body's own cell and onto its floor. What was done.
 * 16m (lavaCellStep.ts): not into a cell of lava over its floor (7p's reading in supportingCell: no block to stand on). The
 * first version of 16m on z15i-s11's portal stairs: the walk wedged on the stair's low half with its middle over the run of
 * lava beside it, set on that cell's middle, came down in the lava (21 ticks).
 */
export function intoTheMiddle(bot: Bot): string {
  const p = bot.entity.position;
  const cell = p.floored();
  const free = (dy: number): boolean => bot.blockAt(cell.offset(0, dy, 0))?.boundingBox === "empty";
  if (!free(0) || !free(1) || bot.blockAt(cell.offset(0, -1, 0))?.boundingBox !== "block") return `left at ${p.x.toFixed(2)},${p.z.toFixed(2)}`;
  if (lavaCellStepKnobs.on && bot.blockAt(cell)?.name === "lava") return `left at ${p.x.toFixed(2)},${p.z.toFixed(2)} (its cell's middle in lava)`;
  const from = `${p.x.toFixed(2)},${p.z.toFixed(2)}`;
  bot.entity.velocity.x = 0;
  bot.entity.velocity.z = 0;
  p.x = cell.x + 0.5;
  p.z = cell.z + 0.5;
  return `from ${from} to the middle`;
}

/**
 * 8k: jump held while 6i's treading water wants it (underwater.ts afloatWanted: in water open to the air over the whole
 * box, near the surface, the eyes in it or not standing; no falling water over the head), let go out of it: for
 * stagedGoto's whole-way plan, a wait of up to 10 s with no goal set, so nothing else holds it (z3a-s1's river: the bot
 * sank to the bed meanwhile, its eyes under). On land, wading, under a ceiling or deeper down: nothing, as before.
 * The stop lets go of the jump it held.
 */
export function treadWhilePlanning(bot: Bot): () => void {
  let held = false;
  const tick = (): void => {
    const want = !!bot.entity && bot.health > 0 && afloatWanted(bot);
    if (want === held) return;
    held = want;
    bot.setControlState("jump", want);
  };
  tick();
  bot.on("physicsTick", tick);
  return () => {
    bot.removeListener("physicsTick", tick);
    if (held) bot.setControlState("jump", false);
    held = false;
  };
}

/** A long walk goes in stages of this many moves of its planned way (stagedGoto). */
export const STAGE_MOVES = 8;

function named(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

type Planned = { status: string; path: Array<{ x: number; y: number; z: number }> };
type Planning = { movements: Movements; getPathFromTo: (movements: Movements, start: Vec3, goal: goals.Goal, options: { timeout: number }) => Generator<{ result: Planned }> };

/**
 * 8u: a judge of a walk's planned way (the feet's cells of its moves, the plan's status: "partial", "success",
 * "timeout", or STAGE_PLAN, the walk's own words, runGoal's `what`, and, 9q, where the walk began: the bot's place when
 * runGoal started, the same for every plan of the walk), bound to one context (withWalkVeto): an error refuses the walk,
 * the bot stopped where it stands. Every walk of runGoal under that context asks it of each plan (the plugin's
 * path_update, the staged walk's whole way); the walks of other contexts (the reflexes') never.
 */
export type WalkVeto = (path: ReadonlyArray<{ x: number; y: number; z: number }>, status: string, what: string, from?: Vec3Like) => ActionError | null;
const walkVetoes = new WeakMap<ActionContext, WalkVeto>();
/**
 * 9q: the status a judge is told for the plan of a stage of a staged walk (stagedGoto) whose whole way was planned whole
 * ("success") and judged already: a plan to a point on that way, not the walk's end. The plugin calls it "success";
 * bareCave.ts's guard read the stage's end as the walk's, so a walk out of a cave was refused at its first stage
 * ("ends in the open cave you are in", z9n-s1 at 5.46 min).
 */
export const STAGE_PLAN = "stage";

/**
 * 9q: the judge bound to a context (withWalkVeto), so that a context derived from it keeps it (tidy.ts whileSafe: the
 * gather reflex's walks, judged by the cave guard since 9q, ran in a copy of the guarded context and were never judged).
 */
export function walkVetoOf(ctx: ActionContext): WalkVeto | undefined {
  return walkVetoes.get(ctx);
}

/** 8u: the context with a judge of its walks' ways (a copy: the context given stays as it was). */
export function withWalkVeto(ctx: ActionContext, veto: WalkVeto): ActionContext {
  const judged: ActionContext = { ...ctx };
  walkVetoes.set(judged, veto);
  return judged;
}

/** A whole-way plan out of time is walked as far as it got and planned again from there, this many times at most (5k). */
export const PARTIAL_ROUNDS = 4;
/** A plan out of time counts as getting clearly closer when its end is this much nearer the goal (blocks), or a quarter of the way. */
export const PARTIAL_GAIN = 8;

/** How far a point is from the goal's point (its given axes). */
function toGoal(p: Vec3Like, goal: GoalPoint): number {
  const dx = typeof goal.x === "number" ? goal.x - p.x : 0;
  const dy = typeof goal.y === "number" ? goal.y - p.y : 0;
  const dz = typeof goal.z === "number" ? goal.z - p.z : 0;
  return Math.hypot(dx, dy, dz);
}

/**
 * Whether a plan that ran out of time is worth walking (5k): its last node clearly nearer the goal
 * than where the walk stands, PARTIAL_GAIN blocks or a quarter of the way. A player walks toward a
 * far goal and looks again; one that does not get closer is no way.
 */
export function partialWorthWalking(here: Vec3Like, end: Vec3Like | undefined, goal: GoalPoint): boolean {
  if (!end) return false;
  const from = toGoal(here, goal);
  const gain = from - toGoal(end, goal);
  return gain >= Math.min(PARTIAL_GAIN, from / 4) && gain > 0;
}

/** Whether a round's walk along a plan out of time got the bot closer: half the gain a plan must promise. */
export function roundGotCloser(before: number, after: number): boolean {
  return before - after >= Math.min(PARTIAL_GAIN, before / 4) / 2;
}

/** 19e3: since when a staged walk's whole-way plan holds the bot standing (stagedGoto), per bot (docs/phases/19e3.md). */
const planningSince = new WeakMap<Bot, number>();

/** 19e3: when the whole-way plan of the staged walk under way began (the bot standing for it), or null. */
export function planningNow(bot: Bot): number | null {
  return planningSince.get(bot) ?? null;
}

/**
 * The plugin's goto, in stages on a walk to a goal further than 24 across (5j, the coordinator's
 * note): the edge cost is weighed only within 6 of the bot as a way is planned, and the plugin plans
 * again on its own only when a block on its path changes, so a fortress walkway 30 blocks on was
 * walked at its rim. The whole way is planned once (in the plugin's slices of 40 ms, between ticks,
 * as its own goto does), then walked to a point STAGE_MOVES moves on along it at a time, each stage a
 * short plan of its own with the edges of that stretch weighed where the bot then stands; the last
 * stage to the goal itself. A stage that finds no way leaves the rest to the plugin's own goto.
 * A whole-way plan that runs out of its 10 s with a best way that gets clearly closer (5k, the
 * coordinator's note: the bisect fortress's far spawner plans in 28 to 37 s, so goTo said "no path")
 * is walked as far as it got, in the same stages, and planned again from there, PARTIAL_ROUNDS times
 * at most; "no path" when a plan out of time does not get clearly closer, or a round's walk did not.
 */
async function stagedGoto(bot: Bot, goal: goals.Goal, halted: () => boolean, walk: { planning: boolean; stage?: boolean } = { planning: false }, judge?: (path: Planned["path"], status: string) => void): Promise<void> {
  // swim1: the stroke's stage mode (swimStroke.ts strokeThroughStage) ends with the staged walk, whichever way it ends.
  try {
    return await stagedWalk(bot, goal, halted, walk, judge);
  } finally {
    strokeThroughStage(bot, null);
  }
}

/**
 * swim1: the plugin's goto for a stage, the stroke's glide kept over its start: the new goal lets go of every key (the
 * plugin's resetPath) between two ticks, and the pose, which lasts only while the sprint is held, would end there (the first
 * wired arm, sea-30: the pose lost at every stage's end, a dive of a second each). A stage's goto goes through walk1's
 * walkStage (walkFlow.ts: its hand-on is never in water, so a stage's end afloat keeps the plugin's stop, and the glide);
 * the walk's last goto is the plugin's own.
 */
function gotoGliding(bot: Bot, goal: goals.Goal, stage = false): Promise<void> {
  const going = stage ? walkStage(bot, goal) : bot.pathfinder.goto(goal);
  keepGlide(bot);
  return going;
}

async function stagedWalk(bot: Bot, goal: goals.Goal, halted: () => boolean, walk: { planning: boolean; stage?: boolean }, judge?: (path: Planned["path"], status: string) => void): Promise<void> {
  const target = goal as unknown as GoalPoint;
  const here = bot.entity.position;
  if (typeof target.x !== "number" || typeof target.z !== "number" || Math.hypot(target.x - here.x, target.z - here.z) <= EDGE_LOOK_WHOLE_WITHIN) return bot.pathfinder.goto(goal);
  const planning = bot.pathfinder as unknown as Planning;
  // 19e3 (spawnerWalk.ts quickPlan, docs/phases/19e3.md): the plans taken early by a blaze spawner on the walk out.
  let quick = 0;
  for (let round = 0; ; round++) {
    // 19e3: by a blaze spawner on the walk out (the lock, a spawner and a blaze about), its reason; read before the plan.
    const bySpawner = spawnerWalkKnobs.quickPlan ? spawnerWalkOf(bot) : null;
    let taken = false;
    // No goal set while the whole way is planned: the edge cost near the bot only (edgeWeighed).
    bot.pathfinder.setGoal(null);
    // The bot stands while the whole way is planned (up to 10 s): no "no progress" for that (5k: with a
    // plan out of time walked, the stuck watch's 12 s ran out before the walk began).
    walk.planning = true;
    planningSince.set(bot, Date.now());
    // 8k: afloat, the head kept out of the water meanwhile, as a player treads water (z3a-s1's river: the bot sank to the
    // bed for the plan's 10 s, its eyes under).
    const tread = treadWhilePlanning(bot);
    let planned: Planned;
    try {
      const gen = planning.getPathFromTo(planning.movements, bot.entity.position, goal, { timeout: bot.pathfinder.thinkTimeout });
      const began = Date.now();
      planned = gen.next().value!.result;
      while (planned.status === "partial") {
        // 19e3: by the spawner, the way found by QUICK_PLAN_MS taken as a plan out of its time is, when worth walking.
        if (takeQuickPlan({ why: bySpawner, elapsedMs: Date.now() - began, worth: bySpawner !== null && partialWorthWalking(bot.entity.position, planned.path[planned.path.length - 1], target), taken: quick })) {
          planned = { ...planned, status: "timeout" };
          taken = true;
          quick++;
          break;
        }
        // w12 (pathBudget.ts): the event loop let go as before, and with more bots in the process until the window has room.
        await pathTurn();
        if (halted()) throw named("PathStopped", "the walk was stopped while its way was planned");
        planned = gen.next().value!.result;
      }
    } finally {
      walk.planning = false;
      planningSince.delete(bot);
      tread();
    }
    if (planned.status === "noPath") throw named("NoPath", "No path to the goal!");
    // 8u: the whole way judged before a step of it is walked.
    judge?.(planned.path, planned.status);
    if (halted()) throw named("PathStopped", "the walk was stopped as its way was judged");
    const path = planned.path;
    const partial = planned.status === "timeout";
    const last = path[path.length - 1];
    bot.emit("staged_walk" as never, `round ${round}: ${planned.status}, ${path.length} moves${last ? ` to ${last.x},${last.y},${last.z}` : ""}${taken ? `, taken at ${(QUICK_PLAN_MS / 1000).toFixed(1)} s by a blaze spawner (${bySpawner})` : ""}` as never);
    const before = toGoal(bot.entity.position, target);
    // 19e3: the quick plans by a spawner not counted among the rounds of plans out of time.
    if (partial && (round - quick >= PARTIAL_ROUNDS || !partialWorthWalking(bot.entity.position, path[path.length - 1], target))) throw named("Timeout", "Took to long to decide path to goal!");
    // 9q: the stages of a whole way judged whole are judged as stages (STAGE_PLAN), the walk's end being the goal's.
    walk.stage = planned.status === "success";
    // swim1: a stage that ends afloat in open water is swum through its end, the pose held over the stop to the next
    // stage's way ("stage"); the goto after it glides over that stop only ("glide").
    let afloat = false;
    try {
      for (let i = STAGE_MOVES - 1; i < path.length - STAGE_MOVES / 2; i += STAGE_MOVES) {
        if (halted()) throw named("PathStopped", "the walk was stopped between its stages");
        const node = path[i];
        bot.emit("staged_walk" as never, `stage to ${node.x},${node.y},${node.z} (move ${i + 1})` as never);
        const ends = stageEndsAfloat(bot, node);
        strokeThroughStage(bot, ends ? "stage" : afloat ? "glide" : null);
        afloat = ends;
        try {
          await gotoGliding(bot, new goals.GoalNear(node.x, node.y, node.z, 2), true);
        } catch (error) {
          const name = error instanceof Error ? error.name : "";
          bot.emit("staged_walk" as never, `stage ended: ${name}` as never);
          if (name === "NoPath" || name === "Timeout") break;
          throw error;
        }
      }
    } finally {
      walk.stage = false;
    }
    if (halted()) throw named("PathStopped", "the walk was stopped between its stages");
    strokeThroughStage(bot, afloat ? "glide" : null);
    if (!partial) return gotoGliding(bot, goal);
    // To the end of the way it got, then a new plan from there, if the walk got clearly closer.
    const end = path[path.length - 1];
    await gotoGliding(bot, new goals.GoalNear(end.x, end.y, end.z, 2)).catch((error: unknown) => {
      const name = error instanceof Error ? error.name : "";
      if (name !== "NoPath" && name !== "Timeout") throw error;
    });
    bot.emit("partial_walked" as never, round as never, before as never, toGoal(bot.entity.position, target) as never);
    if (!roundGotCloser(before, toGoal(bot.entity.position, target))) throw named("Timeout", "Took to long to decide path to goal!");
  }
}

/** 9f: pickaxes a walk makes at most (a stone one digs 131 blocks: a walk of 30 s needs one). */
export const PICKAXES_PER_WALK = 2;
/** 11j: the lava guard holding a walk's keys back this long, the body not a block on from where it stopped: planned again from there. */
export const LAVA_STOP_MS = 1500;
/** 11j: so many times a walk; the next stop ends the walk, "the way runs into lava". */
export const LAVA_REPLANS = 2;

export async function runGoal(ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string): Promise<void> {
  const { bot } = ctx;
  throwIfAborted(ctx);
  // 9q: where the walk began, for the judge of its ways (WalkVeto's `from`).
  // lip1 (runLip.ts): begun in a run of water that carries the body to lava, out of the run on foot before anything is planned
  // (the plan from a cell of the run jumps out of the water, which a wading body beside lava does not).
  const leftRun = reactingOf(bot) === null ? await outOfRunFirst(ctx) : null;
  if (leftRun) bot.emit("run_left" as never, leftRun as never);
  const walkFrom = bot.entity.position.clone();
  const onto = ontoItsBlock(bot);
  if (onto) bot.emit("onto_its_block" as never, onto as never);
  // 16m (lavaCellStep.ts): on a block the client's physics reads in the lava beside it (the server does not: its top is
  // under the feet), a step onto that block first, else the plugin walks no way from there (z15i-s11's portal stairs).
  const stepped = await stepOutOfTheLavaReading(ctx);
  if (stepped) bot.emit("lava_read_step" as never, stepped as never);

  let stuck = false;
  let diagnostics: StuckDiagnostics | null = null;
  let physicsTicks = 0;
  // 9f: the plugin digging a block that needs a pickaxe by hand, none carried, one to be made (pickaxePlan.ts): the walk
  // stops at once (the hand's dig with it), the pickaxe is made where the bot stands, and the walk goes on (walkOn).
  // Not in a reflex's walk (a flight digs on as before); at most PICKAXES_PER_WALK a walk; none can be made: said once.
  const pickaxe: { wanted: { block: string; plan: PickaxeNow } | null; making: boolean; made: number; refused: string | null } = { wanted: null, making: false, made: 0, refused: null };
  // 9m: nor in a walk inside the hand's hold (a shot's step to a spot with a line, the walk to a boat being broken): the
  // making crafts, and a craft takes the hand, which the walk's caller holds: it would wait for itself for good (z9g-s6's
  // digDown). Those walks dig by hand as before 9f.
  const inHold = insideHold(ctx.hand);
  const countTick = (): void => {
    physicsTicks += 1;
    // wedge2 (wedge.ts shieldOnWalk, docs/phases/wedge2.md, the owner's word on wedge1's question 1): as the walk goes on, a shield
    // left up by nobody (not the guard's, no reaction's, no fight's: they keep their own) lowered at once, as a player lowers it to
    // walk on; before, the walk went at a fifth of its pace (useSlow.ts) to the wedge's 1.5 s with no key, or to its end. Not
    // where the guard raises for a shot now: it takes the shield then (reflexes.ts shieldBeside).
    const lowered = lowerLeftUpOnWalk(bot, reactingOf(bot) !== null || !!ctx.activity?.fighting);
    if (lowered) bot.emit("wedge2" as never, lowered as never);
    const dug = bot.targetDigBlock as Block | null | undefined;
    if (!dug || inHold || pickaxe.wanted || pickaxe.refused !== null || pickaxe.made >= PICKAXES_PER_WALK || bot.heldItem?.name.endsWith("_pickaxe") || !bot.pathfinder.isMining()) return;
    const plan = pickaxeWantedFor(bot, dug, (why) => {
      pickaxe.refused = why;
      bot.emit("pickaxe_first" as never, `${what}: digging ${dug.name} by hand: no pickaxe carried, and none made (${why})` as never);
    });
    if (!plan) return;
    pickaxe.wanted = { block: `${dug.name} at ${dug.position.x},${dug.position.y},${dug.position.z}`, plan };
    stopNavigation(bot);
  };
  bot.on("physicsTick", countTick);
  // 17b2 (iceDrift.ts): over ice, a slide that carries the bot past or off its plan's next node answered (planned again).
  const drift = watchIceDrift(bot, what);
  const startedAt = Date.now();
  const progress = new ProgressWatch(bot.entity.position, Date.now());
  // A tower's step stuck in place (5k): the plugin jumps until the feet are above the cell it places
  // at and returns, so its own futility check never comes; with the bot off that cell's column (in a
  // basalt delta it slid two blocks off as the way was planned) it jumped until the stuck watch ended
  // the walk. Neither 0.5 sideways nor landed a block higher in TOWER_STUCK_MS: the goal it follows
  // (a stage's in stagedGoto, the same object, so its goto stands) set again, planned from here.
  let tower: { x: number; z: number; ground: number; since: number } | null = null;
  let towerReplans = 0;
  // The plugin idle with its goal set and not reached (5k, the bisect fortress's far spawner in
  // stages: a stage's path ran out a block short of its goal, and with its plan once made the plugin
  // plans again only when a block changes; it stood until the stuck watch ended the walk): set again,
  // planned from here, after IDLE_REPLAN_MS, a few times a walk.
  let idleSince: number | null = null;
  let idleReplans = 0;
  let wedgedSince: number | null = null;
  let wedgedReplans = 0;
  // 11j: the lava guard's stop (lavaGuard.ts blocking): planned again, then the walk ends with the lava's cell said.
  let lavaReplans = 0;
  let lavaReplannedAt = 0;
  let lavaStopped: { cell: Vec3 | null; at: Vec3; harm: string; hurts?: boolean; over?: "flight" | "half" } | null = null;
  // 12k: the long jumps left out of this walk's plans after a stop at one (jumps.ts leaveLongJumpsOut): the way back.
  const longJumps: { back: (() => void) | null } = { back: null };
  // The walk mode changed (5q; walkModeOf): planned again at once, under the rules of the new mode
  // (at the watchdog's next look the bot had run on 5 blocks: a wither skeleton by a walkway passed
  // on its rim).
  updateWalkMode(bot);
  const onMode = (): void => {
    const following = bot.pathfinder.goal;
    if (following && !walk.planning) {
      bot.emit("mode_replan" as never, walkModeOf(bot) as never);
      bot.pathfinder.setGoal(following);
    }
  };
  bot.on("walk_mode" as never, onMode as never);
  // Only a plan made in full and walked to its end counts as idle: one still being made (partial,
  // over several ticks) is not.
  let lastPlan = "";
  // 8u: the context's judge of the ways (withWalkVeto), asked of every plan; its refusal stops the walk where the bot is.
  const veto = walkVetoes.get(ctx);
  const vetoed: { error: ActionError | null } = { error: null };
  const judge = (path: Planned["path"] | undefined, status: string): void => {
    if (!veto || vetoed.error || ctx.signal.aborted || !path?.length) return;
    const refusal = veto(path, status, what, walkFrom);
    if (!refusal) return;
    vetoed.error = refusal;
    // The plugin takes the path it just emitted as its own after the emit (`path = results.path`), and would follow it
    // for the rest of the tick with no goal: emptied here, in place, nothing of it is walked or dug.
    path.length = 0;
    stopNavigation(bot);
  };
  const onPlan = (...a: unknown[]): void => {
    const plan = a[0] as { status?: string; path?: Planned["path"] } | undefined;
    lastPlan = plan?.status ?? "";
    judge(plan?.path, walk.stage ? STAGE_PLAN : lastPlan);
  };
  bot.on("path_update" as never, onPlan as never);
  const watchdog = setInterval(() => {
    const p = bot.entity.position;
    const following = bot.pathfinder.goal;
    if (following && lastPlan === "success" && !walk.planning && !bot.pathfinder.isMoving() && !bot.pathfinder.isMining() && !bot.pathfinder.isBuilding()) {
      idleSince ??= Date.now();
      if (Date.now() - idleSince >= IDLE_REPLAN_MS && idleReplans < IDLE_REPLANS) {
        idleReplans++;
        idleSince = null;
        bot.emit("idle_replan" as never);
        bot.pathfinder.setGoal(following);
      }
    } else idleSince = null;
    // Wedged (5q): the plugin follows a path, digs and places nothing, and holds no key, the bot on
    // the ground and still: its own simulation finds the next move cannot be walked or jumped (a
    // corner caught; diagonalJumpClear for the case seen), and it plans the same again after 3.5 s.
    // After WEDGED_MS: onto the middle of its cell, as the plugin's own stop puts it (the cell is the
    // body's: nothing in it), and the goal set again, planned from there; a few times a walk.
    const keys = bot.controlState.forward || bot.controlState.back || bot.controlState.jump || bot.controlState.left || bot.controlState.right;
    const still = Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) < 0.01;
    if (following && !walk.planning && bot.pathfinder.isMoving() && !bot.pathfinder.isMining() && !bot.pathfinder.isBuilding() && bot.entity.onGround && !keys && still) {
      wedgedSince ??= Date.now();
      // 30f (edgeStep.ts walkWedgedNow, docs/phases/30f.md): the wedge said to the ghast's gate (reflexes.ts).
      noteWalkWedged(bot, wedgedSince);
      if (Date.now() - wedgedSince >= WEDGED_MS && wedgedReplans < WEDGED_REPLANS) {
        wedgedReplans++;
        wedgedSince = null;
        noteWalkWedged(bot, null);
        // wedge1 (wedge.ts, docs/phases/wedge1.md): a shield left up by nobody lowered (at a fifth of the pace the plugin's
        // simulation finds no keys for a jump up), and a bot whose middle is over no floor put onto the block it stands on
        // (5q's move at a walk's start: the plan from the air cell is not the body's), before the plan again.
        const here = bot.entity.position;
        const steps = wedgeSteps({
          floorUnderMiddle: bot.blockAt(here.floored().offset(0, -1, 0))?.boundingBox === "block",
          standsBeside: supportingCell((q) => bot.blockAt(q), here) !== null,
          shieldLeftUp: shieldLeftUp(bot, reactingOf(bot) !== null || !!ctx.activity?.fighting)
        });
        const done: string[] = [];
        if (steps.lower) {
          bot.deactivateItem();
          done.push("the shield left up lowered");
        }
        const onto = steps.onto ? ontoItsBlock(bot) : null;
        if (onto) done.push(`onto its block ${onto}`);
        // wedge1 (wedge.ts post): beside a fence or a wall in its own cell (the plugin's start), that block dug first.
        const cell = here.floored();
        const inCell = bot.blockAt(cell);
        if (!onto && postInTheCell({ name: inCell?.name ?? null, boxFree: boxFree((q) => bot.blockAt(q), here), floorUnder: bot.blockAt(cell.offset(0, -1, 0))?.boundingBox === "block" })) {
          markPost(bot, cell);
          done.push(`the ${inCell?.name} beside it in its cell at ${cell.x},${cell.y},${cell.z} dug first`);
        }
        if (done.length > 0) bot.emit("wedge1" as never, done.join(", ") as never);
        const middle = onto ? `onto its block ${onto}` : intoTheMiddle(bot);
        bot.emit("wedged_replan" as never, middle as never);
        bot.pathfinder.setGoal(following);
      }
    } else {
      wedgedSince = null;
      noteWalkWedged(bot, null);
    }
    // 11j: the lava guard holds the walk's keys back and the body has not moved a block on since: the way the plugin
    // walks runs into lava (a corner cut, a step past its node, a jump that lands only with its keys held). Planned
    // again from here a few times (the plan from a stand differs); then the walk ends, never a stand for good.
    const held = lavaGuardOf(bot)?.blocking();
    if (held && following && !lavaStopped && Math.hypot(p.x - held.from.x, p.z - held.from.z) < 1 && Date.now() - Math.max(held.since, lavaReplannedAt) >= LAVA_STOP_MS) {
      if (lavaReplans < LAVA_REPLANS) {
        lavaReplans++;
        lavaReplannedAt = Date.now();
        // 12k: held at the plan's long jump (its flight held does not land either): planned again without long jumps for
        // the rest of the walk, not the same plan with the same jump (11t's course: twice the same jump, then "unreachable").
        const leftOut = held.jump === "long" && !longJumps.back && !!bot.pathfinder.movements;
        if (leftOut) longJumps.back = leaveLongJumpsOut(bot.pathfinder.movements);
        bot.emit("lava_replan" as never, `${held.cell ? `${held.cell.x},${held.cell.y},${held.cell.z}` : "?"} from ${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}${leftOut ? ", the long jumps left out" : ""}` as never);
        bot.pathfinder.setGoal(following);
      } else {
        lavaStopped = { cell: held.cell, at: p.clone(), harm: held.harm, hurts: held.hurts === true, ...(held.over ? { over: held.over } : {}) };
        stopNavigation(bot);
      }
    }
    // 12p: a dig under way is no tower stuck (the plugin's placing flag left on by a step it dropped: z11j-s4's climb, the
    // drill's tower_replan cut the hand's 7.5 s dig of the stone over the head three times in a row, 3 s into each).
    if (!bot.pathfinder.isBuilding() || bot.pathfinder.isMining()) tower = null;
    else if (!tower || Math.hypot(p.x - tower.x, p.z - tower.z) > 0.5 || (bot.entity.onGround && p.y >= tower.ground + 0.9)) {
      tower = { x: p.x, z: p.z, ground: bot.entity.onGround || !tower ? p.y : tower.ground, since: Date.now() };
    } else if (Date.now() - tower.since >= TOWER_STUCK_MS && towerReplans < TOWER_REPLANS) {
      const following = bot.pathfinder.goal;
      tower = null;
      if (following) {
        towerReplans++;
        bot.emit("tower_replan" as never);
        bot.pathfinder.setGoal(following);
      }
    }
    // 8k: afloat (in water off the ground) arms the watch's memory of the places (ProgressWatch).
    // 10j: the plugin's own search under way with no way yet (walkOn.ts stillSearching) is planning too.
    if (progress.update(bot.entity.position, Boolean(bot.targetDigBlock) || walk.planning || pickaxe.making || stillSearching(bot), Date.now(), (bot.entity as unknown as { isInWater?: boolean }).isInWater === true && !bot.entity.onGround)) {
      stuck = true;
      diagnostics = stuckDiagnostics(bot, physicsTicks, (Date.now() - startedAt) / 1000);
      stopNavigation(bot);
    }
  }, 500);

  let cancelled = false;
  const halted = (): boolean => cancelled || stuck || ctx.signal.aborted || vetoed.error !== null || pickaxe.wanted !== null || lavaStopped !== null;
  const lavaError = (): ActionError => {
    const here = roundPos(bot.entity.position);
    const c = lavaStopped?.cell;
    // 12r: a flight's drop of more than it may (lavaGuard.ts FLIGHT_WORST_FALL), not one that kills; 14a: one that would cost
    // more than half the full health.
    const into = lavaStopped?.harm === "fall" ? (lavaStopped.hurts ? (lavaStopped.over === "half" ? "off a drop that would cost more than half the health" : "off a drop too deep for a flight") : "off a drop that would kill") : lavaStopped?.harm === "void" ? "into the void" : "into lava";
    return new ActionError("unreachable", `${what}: the way runs ${into}${c ? ` at (${c.x}, ${c.y}, ${c.z})` : ""}: the body's guard held the keys back at (${here.x}, ${here.y}, ${here.z}); another way or goal is needed`, { position: here });
  };
  const walk = { planning: false, stage: false };
  // 8k: the surface rule (surfaceWalk.ts) for a walk that starts out of the water, as z3a-s1's from the desert into
  // the river; one that starts in it (afloat, or on a pool's floor: the body in water, or its feet's cell water) is
  // planned as the line plans it, its ways out (6m's, 7m's, 8f's) as they were (with the rule the 7m crossing's walk
  // from the water swam 50 round to a level shore: 64 s, not 27).
  const surface = surfaceRule(bot);
  const surfaceWas = surface?.on;
  if (surface) {
    surface.on = !((bot.entity as unknown as { isInWater?: boolean }).isInWater === true || holdsWater(bot.blockAt(bot.entity.position.floored())));
    surface.floated = 0;
  }
  const walkOnce = (ms: number): Promise<void> =>
    guarded(ctx, stagedGoto(bot, goal, halted, walk, veto ? judge : undefined), {
      timeoutMs: ms,
      cancel: () => {
        cancelled = true;
        stopNavigation(bot);
      },
      what
    });
  // 9f: a walk stopped for a pickaxe (countTick): the pickaxe made where the bot stands (pickaxeFirst.ts), then the walk
  // again from there, the time the making took given back; a making that fails is said and the walk goes on as before.
  const walkOn = async (ms: number): Promise<void> => {
    let until = Date.now() + ms;
    for (;;) {
      try {
        await walkOnce(Math.max(1, until - Date.now()));
        return;
      } catch (error) {
        const want = pickaxe.wanted;
        if (!want || ctx.signal.aborted || cancelled || stuck || vetoed.error || lavaStopped) throw error;
        pickaxe.wanted = null;
        const t = Date.now();
        pickaxe.making = true;
        try {
          stopNavigation(bot);
          const { makePickaxe, tellPickaxe } = await import("./pickaxeFirst");
          try {
            tellPickaxe(ctx, `${what}: ${want.block} needs a pickaxe, none carried: the walk stopped, ${await makePickaxe(ctx, want.plan)}`);
            pickaxe.made += 1;
          } catch (failure) {
            if (ctx.signal.aborted) throw failure;
            pickaxe.refused = failure instanceof Error ? failure.message : String(failure);
            tellPickaxe(ctx, `${what}: ${want.block} needs a pickaxe, none carried, and none could be made (${pickaxe.refused.slice(0, 200)}): the walk goes on, its digs by hand`);
          }
        } finally {
          pickaxe.making = false;
        }
        until += Date.now() - t;
      }
    }
  };
  try {
    try {
      await walkOn(timeoutMs);
    } catch (error) {
      // A plan out of time with the Nether's place cost (5n, NETHER_PLACE_COST): planned once more as
      // the plugin weighs a placed block, which finds a built way sooner (a tower where the search
      // ran out among the ways round), within what is left of the walk's time.
      const movements = bot.pathfinder.movements;
      const name = error instanceof Error ? error.name : "";
      const left = timeoutMs - (Date.now() - startedAt);
      // 8k: no way with the surface rule that lifted nodes on this walk (out of deep water onto a bank one high it has
      // no move): planned once more without it, as the line plans (its way along the bed, a stair dug up the bank).
      if (name === "NoPath" && !halted() && surface?.on && surface.floated > 0 && left >= 5000) {
        bot.emit("surface_replan" as never, surface.floated as never);
        surface.on = false;
        await walkOn(left);
      } else {
        // 11t: not in a walk in legs (walkLegs.ts): its legs are planned with that place cost, and the replan's 10 s more
        // standing (z11c-s2: 20 s of plans out of time before the plan with bridges, the standstill watch's 30 s first).
        if (name !== "Timeout" || halted() || movements.placeCost <= 1 || left < 5000 || legsUnderWay(bot)) throw error;
        const usual = movements.placeCost;
        bot.emit("place_cost_replan" as never, usual as never);
        movements.placeCost = 1;
        try {
          await walkOn(left);
        } finally {
          movements.placeCost = usual;
        }
      }
    }
    // 8u: a way the context's judge refused: its words, the bot where it stopped.
    if (vetoed.error) throw vetoed.error;
    if (lavaStopped) throw lavaError();
    // The pathfinder's goto also resolves on an empty path, which it computes when no move at all
    // leads anywhere from where the bot is: an "ok" without moving (4o, an ocean r3 run: three goTos
    // out of a hole in a beach's sand returned at once, the bot still in it). Arrived, or no path.
    // In the air it gets one too (a bridge gone from under it): that is the fall reflex's, and the
    // goTo ends as before (fall.itest's program waits on after it, which the reflex cuts).
    // 6b: in the air on a step of its own (the delta's corner: the empty path came as the bot dropped
    // a block onto it, and the walk said nothing), the landing first, then judged as at rest; a long
    // fall is goTo's to say (watchWalkFall).
    const end = goal as unknown as { isEnd: (p: Vec3) => boolean };
    const resting = (): boolean => {
      const e = bot.entity as unknown as { onGround: boolean; isInWater?: boolean; isInLava?: boolean };
      return e.onGround || e.isInWater === true || e.isInLava === true;
    };
    if (!resting()) {
      stopNavigation(bot);
      const until = Date.now() + LANDING_WAIT_MS;
      while (!resting() && Date.now() < until && !ctx.signal.aborted) await new Promise((resolve) => setTimeout(resolve, 50));
      throwIfAborted(ctx);
    }
    const at = bot.entity.position.floored();
    const atRest = bot.entity.onGround || (bot.entity as unknown as { isInWater?: boolean }).isInWater === true;
    if (atRest && !end.isEnd(at) && !end.isEnd(at.offset(0, 1, 0))) {
      const here = roundPos(bot.entity.position);
      // 11m: shut in by its own walls with two or more that strike at them (wallHold.ts): said, so the model waits in them.
      const shut = wallsToStayShut(bot) ? `; ${shutWallsWords(bot)}` : "";
      throw new ActionError("unreachable", `${what}: no path from (${here.x}, ${here.y}, ${here.z}) (the pathfinder found no move from here)${shut}`, { position: here, plan: "noMove" });
    }
  } catch (error) {
    if (vetoed.error && !ctx.signal.aborted) throw vetoed.error;
    if (lavaStopped && !ctx.signal.aborted) throw lavaError();
    if (error instanceof ActionError) throw error;
    const here = roundPos(bot.entity.position);
    if (stuck) {
      throw new ActionError("stuck", `${what}: no progress for ${STUCK_AFTER_MS / 1000} s at (${here.x}, ${here.y}, ${here.z})`, { position: here, ...(diagnostics ? { diagnostics } : {}) });
    }
    const name = error instanceof Error ? error.name : "";
    const message = error instanceof Error ? error.message : String(error);
    if (name === "GoalChanged" || /goal was changed/i.test(message)) {
      throw new ActionError("failed", `${what}: something else took over the movement (a reflex, or another action); try again`, { position: here });
    }
    if (name === "NoPath" || name === "Timeout" || /no path|took to long/i.test(message)) {
      // 11t: what the plan did (walkLegs.ts legsFor: the walks in legs go on past these two).
      throw new ActionError("unreachable", `${what}: no path from (${here.x}, ${here.y}, ${here.z})`, { position: here, plan: name === "NoPath" || /no path/i.test(message) ? "noPath" : "timeout" });
    }
    throw new ActionError("failed", `${what}: ${message}`, { position: here });
  } finally {
    if (surface && surfaceWas !== undefined) surface.on = surfaceWas;
    longJumps.back?.();
    clearInterval(watchdog);
    noteWalkWedged(bot, null);
    forgetPost(bot);
    bot.removeListener("walk_mode" as never, onMode as never);
    bot.removeListener("path_update" as never, onPlan as never);
    bot.removeListener("physicsTick", countTick);
    drift.stop();
    // A goto that failed leaves its goal set, and the bot would keep following a partial path.
    // It can also resolve while a movement key is still held for a tick.
    stopNavigation(bot);
  }
}

/** 6b: how long a walk that ended in the air waits for its landing before it is judged (a fall of 40 takes about 3 s). */
const LANDING_WAIT_MS = 5000;

/** 6b: a fall of this many blocks or more on a walk is said, never "ok": the walk's own moves drop 4 at most (maxDropDown). */
export const WALK_FALL = LOGGED_FALL;

/**
 * 6b: the falls on a walk (fallLog's tracker, tick by tick), the deepest kept; none counted while
 * paused (a boat's descent is a ride, not a fall).
 */
export function watchWalkFall(bot: Bot): { fell: () => FallRecord | null; pause: (on: boolean) => void; stop: () => void } {
  let tracker = new FallTracker();
  let paused = false;
  let deepest: FallRecord | null = null;
  const onTick = (): void => {
    const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
    if (!e?.position || paused) return;
    // 19f3 (vines.ts inClimbCell): in a climb plant the game counts no fall (its distance reset there): a stand, not the air.
    // 19f4: on a ladder too (vineKnobs.ladders).
    const record = tracker.step({ gap: 0, x: e.position.x, y: e.position.y, z: e.position.z, ground: e.onGround || inClimbCell(bot), liquid: e.isInLava ? "lava" : e.isInWater ? "water" : null, keys: "" });
    if (record && record.blocks >= WALK_FALL && (!deepest || record.blocks > deepest.blocks)) deepest = record;
  };
  bot.on("physicsTick", onTick);
  return {
    fell: () => deepest,
    pause: (on) => {
      paused = on;
      if (!on) tracker = new FallTracker();
    },
    stop: () => bot.removeListener("physicsTick", onTick)
  };
}

/** The walk's failure for a fall (6b): what fell how far, from where to where. */
export function fellError(what: string, fell: FallRecord, after?: string): ActionError {
  const into = fell.landedIn === "ground" ? "" : ` into ${fell.landedIn}`;
  const p = (q: Vec3Like): string => `(${q.x}, ${q.y}, ${q.z})`;
  return new ActionError("failed", `${what}: fell ${Math.round(fell.blocks)} blocks${into}, from ${p(fell.from)} to ${p(fell.to)}${after ? `; then ${after}` : ""}`, { position: fell.to, fell: { blocks: fell.blocks, from: fell.from, to: fell.to, landedIn: fell.landedIn } });
}

/** A cloud this near the bot (across) may be what stands in the way when no path is found: wait for it to go. */
const CLOUD_IN_THE_WAY = 16;
/** At most this long: a fireball's cloud lasts 31 s, a sitting dragon's breath 10 (4p). */
const CLOUD_WAIT_MS = 32000;

/**
 * runGoal; and when no path is found with a cloud of the dragon's beside the bot (the pathfinder
 * never steps into one, 4p), the clouds' going waited for, as a player waits out a breath across
 * the only way, and the goal tried again. The ms waited, 0 when none.
 */
async function runGoalRoundClouds(ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string): Promise<number> {
  const { bot } = ctx;
  try {
    await runGoal(ctx, goal, timeoutMs, what);
    return 0;
  } catch (error) {
    if (!(error instanceof ActionError) || error.code !== "unreachable") throw error;
    const feet = bot.entity.position;
    const near = breathClouds(bot).filter((c) => !inCloud(c, feet, 0) && Math.hypot(c.position.x - feet.x, c.position.z - feet.z) <= CLOUD_IN_THE_WAY && Math.abs(c.position.y - feet.y) <= 6);
    if (near.length === 0) throw error;
    const started = Date.now();
    const there = (): boolean => near.some((c) => bot.entities[c.id]?.position);
    // 10k: the cloud waited out is a wait of its own (standstill.ts).
    await waitingOnPurpose(bot, "a breath cloud waited out", async () => {
      while (there() && Date.now() - started < CLOUD_WAIT_MS) await sleep(ctx, 250);
    });
    const waited = Date.now() - started;
    if (there()) throw new ActionError("unreachable", `${error.message}; every way from here goes through a dragon's breath cloud, still there after ${Math.round(waited / 1000)} s`, error.data);
    await runGoal(ctx, goal, timeoutMs, what);
    return waited;
  }
}

export function defaultNavTimeout(distance: number): number {
  return Math.min(300000, 20000 + distance * 1500);
}

/** Walks to a position, digging or bridging if the pathfinder decides it has to. */
export async function goTo(ctx: ActionContext, target: Vec3Like | { x: number; z: number; y?: null }, options: GoToOptions = {}): Promise<GoToResult> {
  const { bot } = ctx;
  const range = options.range ?? 1;
  if (!Number.isFinite(range) || range < 0) {
    throw new ActionError("invalid_argument", `goTo range must be >= 0, got ${String(options.range)}`);
  }
  // With a full water bucket, from a tower's or a pillar's top: down by a drop the fall reflex
  // catches, not by digging the tower down (4j). One at a time, the water back before the next.
  const aim = target as Partial<Vec3Like> | null;
  if (aim && typeof aim.x === "number" && typeof aim.z === "number" && Number.isFinite(aim.x) && Number.isFinite(aim.z)) {
    for (let i = 0; i < MAX_DROPS_PER_GOTO; i++) {
      throwIfAborted(ctx);
      const account = await dropTowards(ctx, { x: aim.x, y: typeof aim.y === "number" ? aim.y : null, z: aim.z }, range);
      // On only after a drop that was taken and caught; one that did not happen is not tried again.
      if (!account || !/^a planned drop: .*water placed/.test(account)) break;
    }
  }
  // 6b: the walk watched for a fall from here on (the drops above are planned ones, a boat's descent a
  // ride): a fall of WALK_FALL or more is said, never "ok" (the delta's corner: "ok after 4.9 s, at
  // 2144,28,1167", 36 below the walk's start, in the lava sea).
  const watch = watchWalkFall(bot);
  const named = aim && typeof aim.y === "number" ? `goTo (${aim.x}, ${aim.y}, ${aim.z})` : `goTo (${aim?.x}, ${aim?.z})`;
  let along: TrailFollow | null = null;
  try {
    // 25e (trailWalk.ts, the owner's word of 2026-12-10): in the Nether to a far goal the known way first, then the walk as
    // before from where it ended (near the goal, or where the way was lost).
    along = await alongTheKnownWay(ctx, target, options, range, watch, named);
    const walked = await walkThere(ctx, target, options, range, watch);
    const result = along ? { ...walked, trail: trailWords(along.walked, along.total, along.lost) } : walked;
    const fell = watch.fell();
    if (!fell) return result;
    if (result.distance > range + 1) throw fellError(named, fell);
    return { ...result, fell: { blocks: fell.blocks, from: fell.from, to: fell.to, landedIn: fell.landedIn } };
  } catch (error) {
    const fell = watch.fell();
    const before = along && error instanceof ActionError && error.code !== "aborted" ? new ActionError(error.code, `${error.message}; before that ${trailWords(along.walked, along.total, along.lost)}`, error.data) : error;
    if (fell && before instanceof ActionError && before.code !== "aborted" && !(before.data as { fell?: unknown }).fell) throw fellError(named, fell, before.message);
    throw before;
  } finally {
    watch.stop();
  }
}

/**
 * 25e (trailWalk.ts followTrail): goTo's walk along the known way, its legs the body's own walk (runGoal), a leg that fails
 * today's walk (walkThere: lava bridges, the boat) to a point further on; null when it follows none. Its time is goTo's.
 */
async function alongTheKnownWay(ctx: ActionContext, target: Vec3Like | { x: number; z: number; y?: null }, options: GoToOptions, range: number, watch: ReturnType<typeof watchWalkFall>, named: string): Promise<TrailFollow | null> {
  const t = target as Partial<Vec3Like> | null;
  if (!t || typeof t.x !== "number" || typeof t.z !== "number" || !Number.isFinite(t.x) || !Number.isFinite(t.z) || !ctx.bot.entity) return null;
  const goal = { x: t.x, y: typeof t.y === "number" && Number.isFinite(t.y) ? t.y : null, z: t.z };
  const p = ctx.bot.entity.position;
  if (Math.hypot(goal.x - p.x, goal.z - p.z) <= range) return null;
  const timeoutMs = options.timeoutMs ?? defaultNavTimeout(Math.hypot(goal.x - p.x, goal.z - p.z));
  return followTrail(
    ctx,
    goal,
    {
      leg: (g, ms, what) => runGoal(ctx, g, ms, what),
      detour: (to, ms) => walkThere(ctx, { x: to.x, y: to.y, z: to.z }, { ...options, timeoutMs: ms }, 2, watch)
    },
    named,
    timeoutMs
  );
}

/**
 * 6m: a goTo's way out of water: whether its target is on dry land (no water at the target's feet, head
 * or under it), whether the step out was tried (once a goTo), and what it did.
 */
interface OutOfWaterState {
  targetDry: boolean;
  tried: boolean;
  notes: string[];
}

/** 8f: a target this near (from afloat) is got to out of the water first. */
const OUT_FIRST_WITHIN = 8;

/**
 * 8f: afloat in water at least two deep under the feet (the feet's cell and the one under them water, not on the
 * ground). A walk planned from there lets the bot sink while it thinks (the server test's goTo from the hole at
 * z2c-s7's stair's foot, with the dive under the "sea bed" taken out, sank to the hole's floor, its eyes under).
 */
export function afloat(bot: Bot): boolean {
  if (!bot.entity || bot.entity.onGround) return false;
  const feet = bot.entity.position.floored();
  return holdsWater(bot.blockAt(feet)) && holdsWater(bot.blockAt(feet.offset(0, -1, 0)));
}

function dryTargetCell(bot: Bot, pos: Vec3Like): boolean {
  const c = new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
  return ![0, 1, -1].some((dy) => holdsWater(bot.blockAt(c.offset(0, dy, 0))));
}

/** swim.ts outOfWater, null for a failure of its own (a dig refused): the walk's own error is the one to say. */
async function outOfWaterOrNull(ctx: ActionContext, toward: Vec3Like, options?: Parameters<typeof outOfWater>[2]): Promise<string | null> {
  try {
    return await outOfWater(ctx, toward, options);
  } catch (error) {
    if (ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted")) throw error;
    return null;
  }
}

/**
 * 6m: the walk; and when it gets nowhere (stuck, or no way) with water in or under the bot's box and the
 * target on dry land, out of the water onto the land first, as a player climbs out (swim.ts outOfWater:
 * up and over a bank one high, or a step dug into a higher one), then the walk once more from there. In
 * z1g's gully every goTo from the seat in the falls stopped with "no progress for 12 s", and the swim to
 * the target itself, goTo's fallback after it, had "no way through the water to there": the land up the
 * bank is beyond the swim's plan, which goes through water and along level ground only.
 */
async function walkOutOfWater<T>(ctx: ActionContext, toward: Vec3Like, state: OutOfWaterState, walk: () => Promise<T>): Promise<T> {
  try {
    return await walk();
  } catch (error) {
    if (!(error instanceof ActionError) || (error.code !== "unreachable" && error.code !== "stuck") || state.tried || !state.targetDry) throw error;
    if (!boxInWater((p) => ctx.bot.blockAt(p), ctx.bot.entity.position)) throw error;
    state.tried = true;
    // 13f: with a block carried to set a step of, first out onto the land on the target's side (no farther from it than the
    // bot is, but for a block), a step set against a bank three or more over the water too: the swim that replaced the bridge
    // ends at the far bank's foot, and the way out the swim's plan found first was back onto the bank it came from (the
    // drill's far bank one high: the walk into the water again). Then anywhere, as before (with no block: as before alone).
    const { PILLAR_BLOCKS } = await import("./pillar");
    const from = Math.hypot(ctx.bot.entity.position.x - toward.x, ctx.bot.entity.position.z - toward.z);
    const ahead = (c: Vec3): boolean => Math.hypot(c.x + 0.5 - toward.x, c.z + 0.5 - toward.z) <= from + 1;
    const first = stepBlock(ctx.bot, PILLAR_BLOCKS) ? await outOfWaterOrNull(ctx, toward, { tall: true, accept: ahead }) : null;
    const out = first ?? (await outOfWaterOrNull(ctx, toward));
    if (!out) throw error;
    state.notes.push(out);
    return walk();
  }
}

/**
 * 6m: a walk to dry land that ended with water in or under the box (a goal by a stream takes a cell in
 * its current, and the current carries a bot that stands there off): on to a dry cell the goal accepts,
 * clear of the water where there is one, by the swim's steps; left as it is when there is none.
 */
async function offTheStream(ctx: ActionContext, goal: goals.Goal, toward: Vec3Like, state: OutOfWaterState): Promise<void> {
  const { bot } = ctx;
  if (!state.targetDry || !boxInWater((p) => bot.blockAt(p), bot.entity.position)) return;
  const end = goal as unknown as { isEnd: (p: Vec3) => boolean };
  const out = await outOfWaterOrNull(ctx, toward, { accept: (c) => end.isEnd(c), dig: false });
  if (out) state.notes.push(`off the water at the end: ${out}`);
}

const outNote = (state: OutOfWaterState): { outOfWater?: string } => (state.notes.length > 0 ? { outOfWater: state.notes.join("; ") } : {});

/** goTo's walk itself, after its drops: by the column, under water, or on land with the boat and the bridges. */
async function walkThere(ctx: ActionContext, target: Vec3Like | { x: number; z: number; y?: null }, options: GoToOptions, range: number, watch: ReturnType<typeof watchWalkFall>): Promise<GoToResult> {
  const { bot } = ctx;
  // Without a y: to the column, at whatever height the ground there has. Far off, the height of a
  // point is rarely known, and a guessed one lies inside a hill or in the air: "no path".
  const t = target as Partial<Vec3Like> | null;
  if (t && (t.y === undefined || t.y === null) && [t.x, t.z].every((n) => typeof n === "number" && Number.isFinite(n))) {
    let x = t.x as number;
    let z = t.z as number;
    // mon1 (monument.ts monumentKnobs.endOut; the owner's word of 2026-12-08): no way ends in an ocean monument's zone (its
    // guardians' 16, its elder guardians' 50, whose Mining Fatigue stops every dig): an end in it over the water moves out to its
    // edge on the side the bot comes from, looked at again as the way goes on (the zone's chunks come in on the way).
    let monumentNote: string | undefined;
    const endOut = (): void => {
      if (!monumentKnobs.endOut) return;
      const p = bot.entity.position;
      if (surfaceAt((q) => bot.blockAt(q), x, z, p.y) === null && !holdsWater(bot.blockAt(new Vec3(Math.floor(x), Math.floor(p.y), Math.floor(z))))) return;
      const moved = outToEdge(zoneNear(bot, { x, y: p.y, z }), { x, z }, p);
      if (moved.x === x && moved.z === z) return;
      monumentNote = `the end (${Math.floor(t.x as number)}, ${Math.floor(t.z as number)}) lies in an ocean monument's reach (its guardians beam within 16, its elder guardians' Mining Fatigue within 50 stops every dig): the way ends at its edge (${Math.floor(moved.x)}, ${Math.floor(moved.z)}), ${Math.round(Math.hypot((t.x as number) - moved.x, (t.z as number) - moved.z))} short`;
      x = moved.x;
      z = moved.z;
    };
    endOut();
    const flat = (): number => Math.hypot(bot.entity.position.x - x, bot.entity.position.z - z);
    if (flat() > range) {
      const swum = async (): Promise<GoToResult | null> => {
        const air: string[] = [];
        if (!(await swimAcross(ctx, x, z, Math.max(range, 1.5), air))) return null;
        // mon1: the swim's end moved out of a monument's zone known by now (swimAcross looks again on the way): not on into it.
        endOut();
        // Onto the land there, if it is land.
        await runGoal(ctx, new goals.GoalNearXZ(x, z, Math.max(range, 0.5)), 20000, `goTo (${x}, ${z})`).catch(() => undefined);
        return { position: roundPos(bot.entity.position), distance: Math.round(flat() * 10) / 10, way: "swim", air };
      };
      const across = (): boolean => waterBetween(bot, { x, y: bot.entity.position.y, z });
      // Asked to swim, or by default over a stretch of water of SWIM_ACROSS_FROM or more: at the
      // surface, not on the pathfinder's bridge of carried blocks (an ocean r3 run's goTo across a
      // bay of 50 laid 63 cobblestone, the dive's seal among them, 4o.md D). Measured (4o2.md, the
      // crossing series, channels 8 deep): 5 across the bridge 3.1 s and 2 blocks, the swim 3.9 s;
      // 10 across 6.4 s and 7 blocks against 5.6 s; 30 across 19.6 s and 27 against 15.9 s; 60
      // across 41.3 s and 57 against 32.1 s; no harm either way.
      // Not by default where the swim is the worse way: a drowned (or a guardian) in the water near the
      // way, or lava by it; the pathfinder (its bridge) then, as before.
      const byDefault = options.underWater === undefined || options.underWater === "auto";
      // 15e (boatCraft.ts): a boat crafted first for a long stretch of open water on the line, none carried.
      if (byDefault) await boatFirstOf(ctx, { x, z }, options);
      // 7m: a carried boat across open water (also with drowned about: they cannot keep up with it).
      // 16g: where it was tried and rowed nothing, no stop at the water's edge near (walkRowingAtEdges).
      const edges = edgeRows();
      const startWhy: string[] = [];
      const rowed = byDefault && across() ? await rowAcross(ctx, { x, z }, range, options, undefined, startWhy) : null;
      if (startWhy.length > 0) edges.state.failedAt.push(roundPos(bot.entity.position));
      const withRow = <R extends GoToResult>(r: R): R => {
        const all = joinRows(rowed, edges.rowed);
        const out = monumentNote ? { ...r, monument: monumentNote } : r;
        return all ? { ...out, rowed: all } : out;
      };
      // mon1: the zone as the ride saw it on the way (its chunks loaded by then).
      endOut();
      if (rowed && flat() <= Math.max(range, 1.5)) return withRow({ position: roundPos(bot.entity.position), distance: Math.round(flat() * 10) / 10 });
      const swimFirst = options.underWater === "swim" || (byDefault && waterRun(bot, { x, y: bot.entity.position.y, z }) >= SWIM_ACROSS_FROM && !swimWorse(bot, { x, y: bot.entity.position.y, z }));
      if (swimFirst && across()) {
        const done = await swum();
        if (done) return withRow(done);
      }
      let waitedForCloud = 0;
      // 6m: the column's ground dry (no water's surface there at the bot's height): out of the water first when the walk gets nowhere.
      const column = new goals.GoalNearXZ(x, z, Math.max(range, 0.5));
      const toward = { x, y: bot.entity.position.y, z };
      const out: OutOfWaterState = { targetDry: surfaceAt((p) => bot.blockAt(p), x, z, bot.entity.position.y) === null, tried: false, notes: [] };
      try {
        // 11t: the walk to the column in legs where its plan runs out of time or finds no way (walkLegs.ts), not across water.
        const legRun = walkLegsFor(column, { x, y: null, z }, options, () => !across());
        // 16g: the carried boat at the water's edge mid-walk (walkRowingAtEdges, boatEdge.ts).
        waitedForCloud = await walkOutOfWater(ctx, toward, out, () => walkRowingAtEdges(ctx, { x, z }, range, options, edges, () => flat() <= range, () => runGoalOrBridge(ctx, column, options.timeoutMs ?? defaultNavTimeout(flat()), `goTo (${x}, ${z})`, { x, z }, legRun, options.bridges !== false)));
        await landed(bot);
        await offTheStream(ctx, column, toward, out);
      } catch (error) {
        // Open water between (4o): the pathfinder does not swim it; across it at the surface, in legs.
        if (!(error instanceof ActionError) || error.code !== "unreachable" || !across()) throw error;
        const done = await swum();
        if (!done) throw error;
        return withRow(done);
      }
      if (waitedForCloud > 0) return withRow({ position: roundPos(bot.entity.position), distance: Math.round(flat() * 10) / 10, waitedForCloud: Math.round(waitedForCloud / 100) / 10, ...outNote(out) });
      return withRow({ position: roundPos(bot.entity.position), distance: Math.round(flat() * 10) / 10, ...outNote(out) });
    }
    return { position: roundPos(bot.entity.position), distance: Math.round(flat() * 10) / 10, ...(monumentNote ? { monument: monumentNote } : {}) };
  }
  const pos = requirePos(target, "goTo target");
  // Under water the pathfinder plans no move down or up (4o): the swim with its air, or a tunnel.
  if ((options.underWater && options.underWater !== "auto") || underWaterGoTo(bot, pos)) {
    if (bot.entity.position.distanceTo(pos) <= range) return { position: roundPos(bot.entity.position), distance: Math.round(bot.entity.position.distanceTo(pos) * 10) / 10 };
    return goUnderWater(ctx, pos, { range, way: options.underWater, timeoutMs: options.timeoutMs });
  }

  const descents: NonNullable<GoToResult["boat"]> = [];
  const out: OutOfWaterState = { targetDry: dryTargetCell(bot, pos), tried: false, notes: [] };
  // 15e (boatCraft.ts): a boat crafted first for a long stretch of open water on the line, none carried.
  if (bot.entity.position.distanceTo(pos) > range && (options.underWater === undefined || options.underWater === "auto")) await boatFirstOf(ctx, pos, options);
  // 7m: a carried boat across open water on the way first (boatWater.ts), then the walk from where it got out.
  // 16g: where it was tried and rowed nothing, no stop at the water's edge near (walkRowingAtEdges).
  const edges = edgeRows();
  const startWhy: string[] = [];
  const rowed = bot.entity.position.distanceTo(pos) > range && (options.underWater === undefined || options.underWater === "auto") && waterBetween(bot, pos) ? await rowAcross(ctx, pos, range, options, undefined, startWhy) : null;
  if (startWhy.length > 0) edges.state.failedAt.push(roundPos(bot.entity.position));
  const distance = bot.entity.position.distanceTo(pos);
  const done = (waited = 0): GoToResult => ({
    position: roundPos(bot.entity.position),
    distance: Math.round(bot.entity.position.distanceTo(pos) * 10) / 10,
    ...(waited > 0 ? { waitedForCloud: Math.round(waited / 100) / 10 } : {}),
    ...(descents.length > 0 ? { way: "boat" as const, boat: descents } : {}),
    ...outNote(out),
    ...(joinRows(rowed, edges.rowed) ? { rowed: joinRows(rowed, edges.rowed) as NonNullable<GoToResult["rowed"]> } : {})
  });
  if (distance > range) {
    // 8f: afloat with the target on dry land near: out of the water first, as a player climbs out (swim.ts outOfWater),
    // the walk from where it got out; with no way out found the walk as before. A far target (across a lake) as before:
    // the walk, then the swim across.
    if (out.targetDry && distance <= OUT_FIRST_WITHIN && afloat(bot)) {
      out.tried = true;
      const first = await outOfWaterOrNull(ctx, pos);
      if (first) out.notes.push(first);
      if (bot.entity.position.distanceTo(pos) <= range) return done();
    }
    const goal = range === 0 ? new goals.GoalBlock(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)) : new goals.GoalNear(pos.x, pos.y, pos.z, range);
    const what = `goTo (${pos.x}, ${pos.y}, ${pos.z})`;
    const timeoutMs = options.timeoutMs ?? defaultNavTimeout(distance);
    const started = Date.now();
    const left = (): number => Math.max(5000, timeoutMs - (Date.now() - started));
    // 11t: the walk in legs where its plan runs out of time or finds no way (walkLegs.ts), not across water.
    const legRun = walkLegsFor(goal, { x: pos.x, y: pos.y, z: pos.z }, options, () => !waterBetween(bot, pos) && !boxInWater((p) => bot.blockAt(p), bot.entity.position));
    for (;;) {
      // The order (5t): the way on land first; then, to a goal far below, the boat before the lava
      // bridges (a bridge keeps the bot at its level, the goal needs it down); else the bridges as
      // before (5q). Never the boat before the walk was tried.
      const byBoat = boatMayHelp(ctx, pos, options, descents.length);
      try {
        // 6m: from water to dry land, out of the water first when the walk gets nowhere (walkOutOfWater).
        // 16g: the carried boat at the water's edge mid-walk (walkRowingAtEdges, boatEdge.ts).
        const waited = await walkOutOfWater(ctx, pos, out, () => walkRowingAtEdges(ctx, pos, range, options, edges, () => bot.entity.position.distanceTo(pos) <= range, () => runGoalOrBridge(ctx, goal, left(), what, pos, legRun, options.bridges !== false && !byBoat)));
        await landed(bot);
        await offTheStream(ctx, goal, pos, out);
        return done(waited);
      } catch (error) {
        if (!(error instanceof ActionError) || (error.code !== "unreachable" && error.code !== "stuck")) throw error;
        // The pathfinder does not swim across water it cannot wade (4o): a lake between, the swim. Also
        // when it got stuck at the water's edge (4o2: a flooded passage it would not enter).
        if (waterBetween(bot, pos)) {
          return goUnderWater(ctx, pos, { range, way: "swim", timeoutMs: options.timeoutMs }).catch((swim: unknown) => {
            if (!(swim instanceof ActionError) || swim.code === "aborted") throw swim;
            throw new ActionError(swim.code, `${error.message}; and swimming: ${swim.message}`, swim.data);
          });
        }
        // 18b (boatHole.ts): the boat asked again from where the walk ended; before, only from where it began (z17a-s1's way to
        // its portal began level with it, climbed, and ended 13 straight over it: the walk's "no path" with no boat asked for).
        const { askBoatAfterWalk, boatDownMade, madeEdgeFits } = await import("./boatHole");
        let byBoatNow = byBoat || (askBoatAfterWalk(bot) && boatMayHelp(ctx, pos, options, descents.length));
        // down1 (dropBoat.ts): the boat that would be asked for, but none carried: one crafted of the wood carried, then the
        // boat as before; where none was made, why ends the error (before, it said nothing of a boat).
        let noBoat = "";
        if (!byBoatNow) {
          const { boatForDrop } = await import("./dropBoat");
          const made = await boatForDrop(ctx, pos, boatMayHelp(ctx, pos, options, descents.length, true));
          if (made?.made) byBoatNow = boatMayHelp(ctx, pos, options, descents.length);
          else if (made) noBoat = `; by boat: ${made.words}`;
        }
        if (!byBoatNow) {
          if (descents.length === 0) {
            if (noBoat) throw new ActionError(error.code, `${error.message}${noBoat}`, error.data);
            throw error;
          }
          throw new ActionError(error.code, `${error.message} (after ${descents.length} descent${descents.length > 1 ? "s" : ""} by boat, now at ${fmtPos(bot.entity.position)})${noBoat}`, { ...(error.data as object), boat: descents });
        }
        try {
          // Refused here a moment ago (the same edges looked down again): the reason as it was (5t part 2: five walks of one n4 search, each 20 s, from one spot).
          // down2 (boatDrop.ts refusalKnobs): only a refusal judged with this call's lowest landing.
          const boatOptions = { toward: pos, ...(options.boatLowestY !== undefined ? { lowestY: options.boatLowestY } : {}) };
          const before = recentRefusal(bot, { lowestY: landingFloor(bot, boatOptions) });
          if (before) throw new ActionError("failed", `${before} (looked at here less than a minute ago)`);
          watch.pause(true);
          const down = await boatDown(ctx, boatOptions).finally(() => watch.pause(false));
          descents.push({ height: down.height, landedAt: down.landedAt, boatBack: down.boatBack });
        } catch (boatError) {
          if (!(boatError instanceof ActionError) || boatError.code === "aborted") throw boatError;
          // 18b (boatHole.ts): no edge here, or none whose ride is safe, with the goal straight below (the Nether): a boat edge
          // made in the floor, where its ride lands on land (the owner's word: a little aside where the drop's foot is at an edge).
          let madeWhy = "";
          let madeDown = false;
          if (madeEdgeFits(bot, pos)) {
            try {
              watch.pause(true);
              const down = await boatDownMade(ctx, { toward: pos, ...(options.boatLowestY !== undefined ? { lowestY: options.boatLowestY } : {}) }).finally(() => watch.pause(false));
              descents.push({ height: down.height, landedAt: down.landedAt, boatBack: down.boatBack });
              madeDown = true;
            } catch (madeError) {
              if (!(madeError instanceof ActionError) || madeError.code === "aborted") throw madeError;
              madeWhy = `; a boat edge made: ${madeError.message}`;
            }
          }
          if (!madeDown) {
            // No way down by boat here: the lava bridges now, as the walk would have tried them (18b: a walk that had them, the boat
            // asked only after it, ends here).
            const byBoatWhy = `by boat: ${boatError.message}${madeWhy}`;
            if (options.bridges !== false && byBoat) {
              try {
                const waited = await walkWithBridges(ctx, goal, left(), what, legRun, error);
                await landed(bot);
                await offTheStream(ctx, goal, pos, out);
                return done(waited);
              } catch (bridgeError) {
                if (!(bridgeError instanceof ActionError) || bridgeError.code === "aborted") throw bridgeError;
                const also = bridgeError.message === error.message ? "" : `; with lava bridges: ${bridgeError.message}`;
                throw new ActionError(error.code, `${error.message}; ${byBoatWhy}${also}`, { ...(error.data as object), ...(descents.length ? { boat: descents } : {}) });
              }
            }
            throw new ActionError(error.code, `${error.message}; ${byBoatWhy}`, { ...(error.data as object), ...(descents.length ? { boat: descents } : {}) });
          }
        }
        // Down: the walk on from where it landed.
        if (bot.entity.position.distanceTo(pos) <= range) return done();
      }
    }
  }
  return done();
}

/**
 * 11t: the run of a goTo's walk (runGoalRoundClouds), in legs for the walk's own goal (walkLegs.ts walkInLegs): another goal
 * (a lava bridge's shore, a stretch nearer on land) is walked as before. `wanted`: legs fit the walk now (not across water).
 */
function walkLegsFor(goal: goals.Goal, aim: Aim, options: GoToOptions, wanted: () => boolean): (ctx: ActionContext, g: goals.Goal, ms: number, what: string) => Promise<number> {
  return (ctx, g, ms, what) => (g === goal ? walkInLegs(ctx, g, aim, ms, what, runGoalRoundClouds, { bridges: options.bridges !== false, wanted }) : runGoalRoundClouds(ctx, g, ms, what));
}

/** At most this many boat descents in one goTo (5t), each only after one that went down. */
export const MAX_BOAT_DESCENTS = 2;

const fmtPos = (p: Vec3Like): string => `(${Math.round(p.x * 10) / 10}, ${Math.round(p.y * 10) / 10}, ${Math.round(p.z * 10) / 10})`;

/**
 * Whether goTo may go down by boat when the walk finds no way (5t): the goal BOAT_MIN_DROP or more
 * below the feet, a boat carried, fewer than MAX_BOAT_DESCENTS so far, and no danger at hand: not
 * while a reflex steers the bot (a flight, a fight), not in a fight, not with a hostile within
 * DANGER_NEAR (a descent stands the bot at an edge for seconds, the boat breaks at one blaze's shot).
 * Low health alone does not forbid it: in a boat no fall hurts, which no other way down offers.
 */
export function boatMayHelp(ctx: ActionContext, pos: Vec3Like, options: GoToOptions, descents: number, boatless = false): boolean {
  const { bot } = ctx;
  if (options.boat === false || descents >= MAX_BOAT_DESCENTS || !bot.entity) return false;
  if (pos.y > bot.entity.position.y - BOAT_MIN_DROP) return false;
  // down1: `boatless`, the rule but the boat (dropBoat.ts asks whether one crafted would be taken).
  if (!boatless && !carriedBoat(bot)) return false;
  if (reactingOf(bot) || ctx.activity?.fighting) return false;
  // 5w: never out of the blaze cage by boat (its phase: cagePhase.ts).
  if (cagePhase(bot)) return false;
  return !nearbyEntities(bot, { maxDistance: DANGER_NEAR + 1, kind: "hostile" }).some((e) => e.distance <= DANGER_NEAR);
}

/**
 * Waits (up to 5 s) until a falling bot is on the ground or in a liquid again. Mid-air the
 * pathfinder plans an empty path and its goto resolves on one: in 5i's `r1` run 3 goTo returned
 * "ok" at y 71 with 96 blocks to go, falling, and the result said nothing of the fall.
 */
async function landed(bot: Bot, ms = 5000): Promise<void> {
  const entity = bot.entity as Bot["entity"] & { isInWater?: boolean; isInLava?: boolean };
  const deadline = Date.now() + ms;
  // Falling, not on a ladder or at a jump's top.
  while (!entity.onGround && !entity.isInWater && !entity.isInLava && entity.velocity.y < -0.1 && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

/**
 * Done once the bot's eyes are within reach of the block's centre. No line of sight is needed:
 * the server only checks the distance when a block is dug, placed against or opened, and a
 * line-of-sight goal searches without end for a log that leaves hide from every side.
 */
export class GoalReach extends goals.Goal {
  private readonly centre: Vec3;

  /** With `world`, the block must also be in sight from there, as a player needs it to click it. */
  constructor(
    private readonly target: Vec3,
    private readonly reach: number,
    private readonly world?: Bot["world"]
  ) {
    super();
    this.centre = target.offset(0.5, 0.5, 0.5);
  }

  heuristic(node: { x: number; y: number; z: number }): number {
    const dx = this.centre.x - (node.x + 0.5);
    const dy = this.centre.y - (node.y + EYE_HEIGHT);
    const dz = this.centre.z - (node.z + 0.5);
    return Math.max(0, Math.sqrt(dx * dx + dy * dy + dz * dz) - this.reach);
  }

  isEnd(node: { x: number; y: number; z: number }): boolean {
    // Not standing in the block itself, or under it with the head inside.
    if (node.x === this.target.x && node.z === this.target.z && (node.y === this.target.y || node.y + 1 === this.target.y)) return false;
    if (eyeDistance({ x: node.x + 0.5, y: node.y, z: node.z + 0.5 }, this.centre) > this.reach) return false;
    return !this.world || "sight" in blockSight(this.world, eyesAt(node), this.target);
  }
}

function eyeDistance(feet: Vec3Like, point: Vec3): number {
  return Math.hypot(point.x - feet.x, point.y - (feet.y + EYE_HEIGHT), point.z - feet.z);
}

/**
 * Walks to where the block is in reach and in sight: a player clicks (digs, opens) only a block its
 * eyes see within 4.5, nothing behind another block. Already there, it does not move: from a tower
 * top a bar 4.4 away to its nearest point is dug from where the bot stands (g1).
 */
export async function goWithinReach(ctx: ActionContext, pos: Vec3, what: string): Promise<void> {
  const { bot } = ctx;
  if ("sight" in blockSight(bot.world, eyesOf(bot), pos)) return;
  const distance = bot.entity.position.distanceTo(pos);
  await runGoal(ctx, new GoalReach(pos, REACH, bot.world), defaultNavTimeout(distance), what);
}

/** How far the bot reaches from its eyes. Survival reach is 4.5; this leaves a margin. */
export const REACH = 4;
/** Survival reach from the eyes to the nearest point of a block. */
export const BLOCK_REACH = 4.5;

/** From a point to the nearest point of the block cube at `pos`. */
export function distanceToBlock(from: Vec3Like, pos: Vec3Like): number {
  const nearest = (v: number, lo: number): number => Math.max(lo, Math.min(lo + 1, v));
  return Math.hypot(from.x - nearest(from.x, pos.x), from.y - nearest(from.y, pos.y), from.z - nearest(from.z, pos.z));
}
const EYE_HEIGHT = 1.62;

export function eyePosition(bot: Bot): Vec3 {
  return bot.entity.position.offset(0, EYE_HEIGHT, 0);
}

/** Drops a goTo may take one after the other (each with the water back in the bucket before the next). */
const MAX_DROPS_PER_GOTO = 3;

/**
 * True when the bot stands up in the air on something narrow, a tower, a pillar top or a one-wide
 * bridge: stepping off two or more of its sides is a fall of two blocks or more. The end of a
 * tunnel is not (its sides are rock), nor a step of a staircase dug into the ground. From up there
 * a walk to a drop is a walk along the air: in g1 4e from a tower in the corner beside a caged
 * pillar (the pillar on two of its sides) the walk to a bar's drop went in under the cage, and from
 * a bridge at the cage's height another walked onto the pillar's top.
 */
export function onNarrowPerch(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  const open = (cell: Vec3): boolean => bot.blockAt(cell)?.boundingBox === "empty";
  const falls = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1]
  ].filter(([dx, dz]) => open(feet.offset(dx, 0, dz)) && open(feet.offset(dx, -1, dz)) && open(feet.offset(dx, -2, dz))).length;
  return falls >= 2;
}
