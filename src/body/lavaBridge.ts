// Bridging over lava (5k). A player crosses a lava lake on a bridge of blocks: sneaking backwards
// to the edge, placing a block against it, stepping on, again. Dangerous, but often the way, also
// in a fortress and toward one. The pathfinder never walks over lava (nav.ts, lavaStepCost), and
// through it a bridge did not work (its search found no way over a 12-wide channel in 10 s), so
// the bridge is this routine of its own, sneak held the whole way (the plugin's release of sneak
// after a place never comes into it).
//
// When (the user's conditions): no dangerous mob close (no hostile within 16; zombified piglins
// and piglins not counted unless angry at the bot, or the Nether would rarely allow a bridge);
// blocks for the bridge and a reserve of 8 (16 at least); health 16 or more; not within a minute of
// a bridge given up. A shooter merely in sight does not forbid it (a blaze shoots from beyond any
// distance a rule could keep); what is actually fired at the bot ends it.
// On the bridge: what is fired at the bot (a fireball, an arrow coming), a hostile coming close or
// a hurt ends it, and the bot sprints back along the bridge's line to the shore it came from, sneak
// let go (the user's word: fleeing, a sneak back is the more dangerous). (5j's shield rule, once
// merged, raises the shield at a projectile; which of the two, by what is nearer and safer.)
//
// Over a deadly drop too (5k, the coordinator's call): a gap with lava close under it, or with a
// drop under it that cliffEdgeStepCost counts deadly (20 or more, or onto lava or fire). The
// plugin's own bridging never goes over those (nav.ts, bridgeOverDropCost), so this routine, sneak
// held the whole way and by the same verdict, is the only way across them.
//
// goTo (runGoalOrBridge): when the straight way to its target crosses such a gap at the feet's level, it
// weighs the way round (a short search with lava forbidden, as before) against the bridge (to the
// near shore, across, the rest straight) and bridges when that is safe and the way round is twice
// as long or none; else it goes round as before.
//
// 20d3 (docs/phases/20d3.md, the owner's 108; pickaxePlan.ts cobbleKeepKnobs.bridge): in the Nether the blocks to bridge with
// count of the overworld's stone only what lies beyond 20d2's reserve for spare stone pickaxes (the last 11, pickaxePlan.ts
// stoneFree), so the verdict, the walk's plan and the kind the bridge is built of leave those 11 alone: netherrack or another
// kind in its stead, or no bridge (as with too few blocks). A bridge begun keeps its kind to its end (its own checks on the
// way count every block carried, as before).
//
// 24b3 (docs/phases/24b3.md; z24c, snap-0fa94fb2, 107.8 min, the Nether, burned to death; 24b's open point 1, taken with its
// recommendation by the owner's standing word): the way round's search (wayRound, 4 s) stood the bot on the end of its own bridge,
// one block wide and 2 over the lava sea, 2.4 s after a ghast's fireball had come at it there ("searched 4001 ms" from 6467.4);
// the ghast's next fireball came 0.6 s into it, and its burst threw the bot off into the lava. The owner's word for ghasts (8w):
// keep moving, no standing. Now (ghastSearchKnobs.back) the way round is not searched where a ghast's shot at the bot was found
// within the last 5 s (12b's and 9t's "firing") and the push of its burst from the ghast through the stand carries the bot over a
// deadly edge (fightEdge.ts pushCarriesOver): the bot goes back along the way it came (its trail, airPocket.ts airTrailOf) to the
// first stand there whose push is clear and whose floor holds (ghastDodge.ts backStandClear), SHORE_TRAIL along it at most, and the
// walk begins again from there. With no such stand on its trail, the search where it stands, as before.
//
// 24b4 (docs/phases/24b4.md; 24b3's open point 1, taken with its recommendation by the owner's standing word): from the stand it
// went back to, the bridge's verdict refused for the ghast's shot ("no bridge: a ghast's shot heard, 44 off", 24b3's drill 8 of 8)
// and the walk went on by its own plan (nav.ts): out along the bridge it had built to its end, over the lava sea, where it stood
// some 8 s, and under the fire the shots that came there were met by the hit back at that stand (24b3's `firing`, 64 of 100). Now
// (ghastEndKnobs.end) the walk that went back under the fire (`backed`) ends at that stand with the refusal walkWithBridges throws
// ("the way on goes over a lava bridge of N from (x, y, z), not now: <why>", an `unreachable`) while the ghast's fire is on (its
// shot at the bot within SEARCH_FIRING_MS, or the refusal's own why a ghast's shot), the stand clear of its burst's push, so the
// model takes the next step; and (ghastEndKnobs.kept) the walks of the model's next programs that begin at that stand while the
// same fire is on end there so too. The callers that took any walk's `unreachable` for a walk that got nowhere and walked again
// (fortressSearch.ts, pearlHunt.ts) pass this one on to the program (walkEndedUnderFire).
//
// 25d2 (docs/phases/25d2.md; 25d's open points 1 and 2), z25f (snap-dfcd9f95) at 423.6 to 428.4 min, the walk back to the known
// fortress on a netherrack cliff over a lava sea 34 below (y 31): the straight leg bridged 32 north (25d: no more), then the leg's
// plan with bridges, out of its time, built the last run of its partial way, 21 north from that bridge's end toward the top of a
// basalt pillar 34 down (firstBridge's run of 3 or more with no far side at all), and the model's goTos 1 and 19 more. The bridge
// was netherrack (the kind there was most of beyond 20d3's 11: 83 netherrack against 80 of 91 cobblestone), which a ghast's burst
// breaks (blastFloor.ts BLAST_PROOF); a burst broke its one layer at 428.4, a fall of 41.7 into the lava. Two changes:
// - partialRunKnobs.farSide (BRIDGE_PARTIAL_FAR_SIDE=off: the line): 20b's rule for that run too. A partial plan's last run out
//   over the lava, and a run of it that turns on the bridge with no ground the world has on the plan after it (the drill on the
//   place: 21 north, 3 west, 2 north, ...), is `dangling`: begun only where its far side is known straight on within the blocks
//   carried less the reserve (walkLegs.ts farSideAhead: a floor, a wall, water, a drop the walk goes down, or land beside past
//   the run; 25d's crossingCell), not toward a drop a fall does not outlive (deadlyColumn) or the unknown: walkWithBridges refuses it with 20b's words.
// - deepBridgeKnobs.blastProof (BRIDGE_DEEP_BLAST_PROOF=off: the line): a bridge over a deep drop (a cell of it with the column
//   under its floor open 20 or more: lava whose top lies 20 or more below the bridge's, or a dry drop deadlyColumn calls deadly)
//   is laid of a kind a ghast's burst does not break (BLAST_PROOF: cobblestone, cobbled deepslate, stone, blackstone, deepslate,
//   andesite, diorite, granite, end stone, basalt), the one with most free blocks of those that carry the bridge and its reserve.
//   Free: as every bridge counts (20d3, the last 11 of the overworld's stone kept in the Nether short of iron and pickaxes), and
//   the pickaxes' stone (cobblestone, cobbled deepslate, blackstone together) only beyond the 11 the walks' towers keep while
//   another block does as well (20d2's STONE_KEPT), anywhere. The Nether's 32 of cobblestone (roomReserves.ts NETHER_STONE_KEPT,
//   25b2) are not kept from it: the owner's word of 2026-12-11 (on 25d2's question), "yes, a bridge over a deep drop
//   may spend the Nether's cobblestone down to the towers' 11; safety over the deep lava comes first": the 32 stay the room's
//   rule against throwing it out, no reserve of the deep bridge. Short of that, the kind as before (the most of beyond 20d3's
//   11, netherrack, dirt and the rest among them).
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { sleep, throwIfAborted, waitFor, type ActionContext } from "./context";
import { SPAN_HOLD_MS, markBridging, spanHold } from "./ghastBridge";
import { ActionError } from "./errors";
import { equipUnlocked } from "./items";
import { nearbyEntities } from "./observe";
import { bridgingMovements, deadlyColumn } from "./nav";
import { endermanKnown, fightEnderman } from "./endermanFight";
import { angryForBody } from "./gaze";
import { isDead, isProvoked, lastAttacker } from "./threats";
import { pathTurn } from "./pathBudget";
import { reactingOf } from "./reacting";
import { cagePhase } from "./cagePhase";
import { arrowShotHeard, bigShotHeard, projectilePerceived, shotSightKnobs, vanillaShots } from "./shotSight";
import { shotHeard } from "./farBlaze";
import { chooseWeapon, cooldownMs } from "./combat";
import { entityInReach } from "./vanilla";
import { PICKAXE_STONES, STONE_KEPT, carriedNow, cobbleKeepKnobs, stoneFree, stoneKeepOf, type StoneKeep } from "./pickaxePlan";
import { airTrailOf } from "./airPocket";
import { BLAST_PROOF, resistanceOf, type Resistance } from "./blastFloor";
import { pushCarriesOver } from "./fightEdge";
import { ghastFiringLately } from "./ghastAway";
import { backStandClear } from "./ghastDodge";

export const LAVA_BRIDGE_MIN_HEALTH = 16;
export const LAVA_BRIDGE_MIN_BLOCKS = 16;
export const LAVA_BRIDGE_RESERVE = 8;
/** After a bridge given up, none for this long. */
export const LAVA_BRIDGE_PAUSE_MS = 60000;
/** The longest bridge looked for on the way (and built). */
export const LAVA_BRIDGE_MAX = 64;
/** Land at the feet's level this long or shorter between two gaps is an island on the bridge's way (5m). */
export const LAVA_BRIDGE_ISLAND = 3;
/** goTo bridges when the way round is at least this many times the bridge's way. */
const ROUND_FACTOR = 2;
/** The way round is searched this long. */
const ROUND_SEARCH_MS = 4000;
const NEAR_HOSTILE = 16;
/** Not dangerous unless angry at the bot. */
const NEUTRAL_UNLESS_ANGRY = new Set(["zombified_piglin", "piglin"]);
const PROJECTILES = new Set(["fireball", "small_fireball", "arrow", "spectral_arrow", "wither_skull", "dragon_fireball"]);
/** A lava column under a bridge's floor is looked for this deep. */
const LAVA_UNDER = 6;
/** Blocks to bridge with, best first (what a player carries for it). */
export const BRIDGE_BLOCKS = ["cobblestone", "netherrack", "cobbled_deepslate", "blackstone", "stone", "dirt", "andesite", "diorite", "granite", "deepslate", "end_stone", "basalt"];

type Verdict = { ok: true } | { ok: false; why: string };
type BlockLookup = (p: Vec3) => { name: string; boundingBox: string } | null;

interface BridgeState {
  pausedUntil: number;
  events: string[];
}
const states = new WeakMap<Bot, BridgeState>();

function stateOf(bot: Bot): BridgeState {
  let s = states.get(bot);
  if (!s) {
    s = { pausedUntil: 0, events: [] };
    states.set(bot, s);
  }
  return s;
}

/** Kept for the tests and the record, and said as the bot's "lava_bridge" event (the eval trace writes it). */
function note(bot: Bot, what: string): void {
  const s = stateOf(bot);
  s.events.push(`${new Date().toISOString().slice(11, 19)} ${what}`);
  if (s.events.length > 40) s.events.splice(0, s.events.length - 40);
  (bot as unknown as { emit(event: string, what: string): void }).emit("lava_bridge", what);
}

/** For the tests: no pause after a bridge given up. */
export function forgetLavaBridgePause(bot: Bot): void {
  stateOf(bot).pausedUntil = 0;
}

/** What the lava bridge did lately (for the tests and the record). */
export function lavaBridgeEvents(bot: Bot): string[] {
  return [...stateOf(bot).events];
}

/**
 * The blocks carried to bridge with: the kind there is most of, and how many. 20d3 (cobbleKeepKnobs.bridge): of the overworld's
 * stone only what lies beyond the Nether's reserve (bridgeBlocksOf); `all`: every block carried (the bridge's checks on its way).
 */
export function bridgeBlocks(bot: Bot, all = false): { name: string | null; count: number } {
  if (!all && cobbleKeepKnobs.bridge === "on") return bridgeBlocksOf(carriedNow(bot), stoneKeepOf(bot));
  let best: { name: string | null; count: number } = { name: null, count: 0 };
  for (const name of BRIDGE_BLOCKS) {
    const count = bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
    if (count > best.count) best = { name, count };
  }
  return best;
}

/** 20d3 (pure): bridgeBlocks of what is carried, the overworld's stone counted only beyond the reserve (pickaxePlan.ts stoneFree). */
export function bridgeBlocksOf(carried: Readonly<Record<string, number>>, keep: StoneKeep = {}, knob: "on" | "off" = "on"): { name: string | null; count: number } {
  let best: { name: string | null; count: number } = { name: null, count: 0 };
  for (const name of BRIDGE_BLOCKS) {
    const count = stoneFree(name, carried, keep, knob);
    if (count > best.count) best = { name, count };
  }
  return best;
}

/**
 * 25d2 (the file's head): a bridge over a deep drop is laid of a blast-proof kind first (`blastProof`); off: the kind as before
 * (BRIDGE_DEEP_BLAST_PROOF=off).
 */
export const deepBridgeKnobs = { blastProof: (process.env.BRIDGE_DEEP_BLAST_PROOF ?? "on").trim().toLowerCase() !== "off" };
/**
 * 25d2: a fall through the bridge's floor this deep or deeper is a deep drop: nav.ts DEADLY_DROP's 20 (a fall onto dry ground no
 * one outlives), written out: nav.ts loads this module before its own constants (lavaBridge25d2.test.ts holds them equal).
 */
export const DEEP_UNDER = 20;

/**
 * 25d2 (pure but for the lookup): a fall through the bridge's block under the feet's cell `cell` lands DEEP_UNDER or more below
 * its top: deadlyColumn from the floor's cell down (open 20 and more, onto ground or lava; water or the unknown none), with no
 * lava or fire nearer than that (deadlyColumn calls lava at any depth deadly: lava close under a bridge is the kind as before).
 */
export function deepUnder(blockAt: BlockLookup, cell: Vec3Like): boolean {
  for (let dy = 1; dy <= DEEP_UNDER; dy++) {
    const b = blockAt(new Vec3(cell.x, cell.y - dy, cell.z));
    if (!b || b.name === "lava" || b.name === "fire" || b.name === "soul_fire") return false;
  }
  return deadlyColumn(blockAt as never, cell.x, cell.y - 1, cell.z);
}

/** 25d2 (pure but for the lookup): a cell the bridge over `gap` lays a block under (no floor there yet) is over a deep drop (deepUnder). */
export function deepGap(blockAt: BlockLookup, gap: Pick<LavaGap, "shore" | "dir" | "span">): boolean {
  for (let k = 1; k <= gap.span; k++) {
    const c = gap.shore.plus(gap.dir.scaled(k));
    if (solidAt(blockAt, c.offset(0, -1, 0))) continue;
    if (deepUnder(blockAt, c)) return true;
  }
  return false;
}

/**
 * 25d2 (pure): of `name` carried, how many a bridge over a deep drop may take for its blast-proof kind: what every bridge may
 * (bridgeBlocksOf: 20d3's stoneFree with cobbleKeepKnobs.bridge), and of the pickaxes' stone (PICKAXE_STONES, together) only
 * beyond STONE_KEPT, the 11 the walks' towers keep while another block does as well (20d2, nav.ts keepStoneForPickaxes: the
 * preference takes a stone where another block does as well), anywhere. Not the Nether's 32 (NETHER_STONE_KEPT): the owner's
 * word of 2026-12-11, safety over the deep lava first; the 32 are the room's throw rule (25b2).
 */
export function deepFree(name: string, carried: Readonly<Record<string, number>>, keep: StoneKeep = {}): number {
  const free = cobbleKeepKnobs.bridge === "on" ? stoneFree(name, carried, keep) : (carried[name] ?? 0);
  if (!PICKAXE_STONES.includes(name)) return free;
  return Math.min(free, Math.max(0, PICKAXE_STONES.reduce((n, m) => n + (carried[m] ?? 0), 0) - STONE_KEPT));
}

/**
 * 25d2 (pure): the kind a bridge of `length` blocks is laid of. Over a deep drop (`deep`, deepGap) with the knob on: of the
 * BRIDGE_BLOCKS a ghast's burst does not break (`resistance` BLAST_PROOF or more), the one with the most free (deepFree) among
 * those of which the bridge and its reserve (LAVA_BRIDGE_RESERVE) are free; with none such, or not deep, the kind as before
 * (bridgeBlocksOf / the knob off: every block). `blastProof` says which way it went.
 */
export function bridgeKindOf(carried: Readonly<Record<string, number>>, keep: StoneKeep, deep: boolean, length: number, resistance: Resistance, on = deepBridgeKnobs.blastProof): { name: string | null; count: number; blastProof: boolean } {
  const line = cobbleKeepKnobs.bridge === "on" ? bridgeBlocksOf(carried, keep) : bridgeBlocksOf(carried, {}, "off");
  if (!on || !deep) return { ...line, blastProof: false };
  let best: { name: string; count: number } | null = null;
  for (const name of BRIDGE_BLOCKS) {
    if (resistance(name) < BLAST_PROOF) continue;
    const count = deepFree(name, carried, keep);
    if (count >= length + LAVA_BRIDGE_RESERVE && count > (best?.count ?? 0)) best = { name, count };
  }
  return best ? { ...best, blastProof: true } : { ...line, blastProof: false };
}

/** 25d2: the kind the bridge over `gap` is laid of (bridgeKindOf on the bot), and why when it is not the kind as before. */
export function bridgeKind(bot: Bot, gap: LavaGap): { name: string | null; count: number; why: string | null } {
  const line = bridgeBlocks(bot);
  // No registry (a test's bot without the game's blocks): no resistance to read, the kind as before.
  if (!deepBridgeKnobs.blastProof || !bot.registry?.blocksByName) return { ...line, why: null };
  const deep = deepGap((p) => bot.blockAt(p), gap);
  const kind = bridgeKindOf(carriedNow(bot), stoneKeepOf(bot), deep, gap.length, resistanceOf(bot));
  if (!kind.blastProof || kind.name === line.name) return { ...line, why: null };
  return { name: kind.name, count: kind.count, why: `a bridge of ${gap.length} over a deep drop (a fall of ${DEEP_UNDER} or more through its floor): ${kind.name}, ${kind.count} of it free, which a ghast's burst does not break, not ${line.name} (${line.count})` };
}

/** True when the cell (feet) has lava under its floor's cell within LAVA_UNDER, nothing solid between. */
export function overLava(blockAt: BlockLookup, cell: Vec3Like): boolean {
  for (let dy = 2; dy <= LAVA_UNDER; dy++) {
    const b = blockAt(new Vec3(cell.x, cell.y - dy, cell.z));
    if (!b) return false;
    if (b.name === "lava") return true;
    if (b.boundingBox === "block") return false;
  }
  return false;
}

/**
 * True when the floorless cell has a deadly drop under it (nav's cliffEdgeStepCost rule: open 21
 * down, or open down to lava or fire): the plugin's own bridging never goes there (bridgeOverDropCost),
 * so this routine crosses such a gap as it crosses one over lava (5k, the coordinator's call).
 */
export function overDeadlyDrop(blockAt: BlockLookup, cell: Vec3Like): boolean {
  return deadlyColumn(blockAt as never, cell.x, cell.y - 1, cell.z);
}

/** A gap cell to bridge: lava close under it, or a deadly drop. */
function gapUnder(blockAt: BlockLookup, cell: Vec3Like): boolean {
  return overLava(blockAt, cell) || overDeadlyDrop(blockAt, cell);
}

/** Where each projectile was first seen (the client often has no velocity for a fireball). */
const projectilesSeen = new WeakMap<Bot, Map<number, Vec3>>();

/**
 * What is fired at the bot: a fireball or an arrow within 32 coming its way (its velocity, else the
 * way it has moved since first seen; a ghast's or a blaze's fireball not yet seen moving is taken
 * as aimed at the bot, as they are). Why, or null.
 */
export function firedAtBot(bot: Bot): string | null {
  const p = bot.entity.position;
  let seen = projectilesSeen.get(bot);
  if (!seen) {
    seen = new Map();
    projectilesSeen.set(bot, seen);
  }
  const present = new Set<number>();
  let found: string | null = null;
  const gated = shotSightKnobs.waits && vanillaShots(bot);
  for (const entity of Object.values(bot.entities) as Entity[]) {
    if (!entity.position || !PROJECTILES.has(entity.name ?? "")) continue;
    present.add(entity.id);
    const first = seen.get(entity.id) ?? entity.position.clone();
    if (!seen.has(entity.id)) seen.set(entity.id, first);
    const toBot = new Vec3(p.x - entity.position.x, p.y + 0.9 - entity.position.y, p.z - entity.position.z);
    if (found || toBot.norm() > 32) continue;
    // 20c4 (shotSight.ts shotSightKnobs.waits): in the vanilla profile only one seen.
    if (gated && !projectilePerceived(bot, entity)) continue;
    const v = entity.velocity && entity.velocity.norm() > 0.01 ? entity.velocity : entity.position.minus(first);
    const coming = v.norm() > 0.01 ? v.dot(toBot) > 0 : entity.name === "fireball" || entity.name === "small_fireball";
    if (coming) found = `a ${entity.name} coming, ${Math.round(toBot.norm())} off`;
  }
  for (const id of seen.keys()) if (!present.has(id)) seen.delete(id);
  // 20c4: a shot heard and still answered (its projectile not seen yet) counts as one fired at the bot.
  if (!found && gated) {
    const heard = arrowShotHeard(bot) ?? bigShotHeard(bot);
    const blaze = shotHeard(bot);
    if (heard) found = `a ${heard.shooter.name}'s shot heard, ${Math.round(heard.distance)} off`;
    else if (blaze) found = `a blaze's shot heard, ${Math.round(blaze.distance)} off`;
  }
  return found;
}

/**
 * Mobs that come at the bot only by walking, jumping or climbing nothing: one this far below the
 * feet does not reach a bridge in the time it takes (5q: in 5p's n4 run R198 a bridge in a basalt
 * delta was refused for a magma cube 15 off; in a delta they hop about on the lava sea and the low
 * ground under every bridge). Fliers, shooters, spiders and endermen count at any height.
 */
const GROUND_BOUND = new Set(["magma_cube", "slime", "zombie", "husk", "zombie_villager", "zombified_piglin", "hoglin", "zoglin", "piglin_brute", "wither_skeleton", "creeper", "silverfish", "endermite"]);
export const FAR_BELOW = 8;

/** Whether a mob does not count for the bridge's 16: ground-bound and FAR_BELOW or more under the feet. */
export function belowTheBridge(name: string, mobY: number, feetY: number): boolean {
  return GROUND_BOUND.has(name) && feetY - mobY >= FAR_BELOW;
}

/**
 * old5b (docs/phases/old5b.md; old5's open point 4, taken with its recommendation by the owner's standing word). 12o, the owner's
 * word of 2026-11-27 (smallCubes.ts): the smallest magma cubes (size 1) are let be, no chase and no programs for them. The
 * bridge's 16 counted every magma cube, the smallest too: openCaverns' ledge (old5, the site not cleared) had its bridge given up
 * after 3 and after 0 cells for "a magma_cube 16 off", every bridge then off for a minute. Now (`smallLetBe`) a small magma cube
 * does not count for the 16, unless 17i's swarm is about the bot (three or more small ones within SWARM_RADIUS of the feet:
 * fought, not let be). Medium and big ones count as before. `smallLetBe` false is the line.
 */
export const bridgeCubeKnobs = { smallLetBe: true };

/**
 * old5b: smallCubes.ts read when asked, not at load (as 20c3's farBlaze.ts reads perception.ts): nav.ts imports this module,
 * cubeFight.ts imports nav.ts, and smallCubes.ts reckons its SWARM_RADIUS from cubeFight's touchRadius as it loads; a static
 * import ran it before cubeFight had its constants when cubeFight was loaded first ("Cannot access 'TOUCH_PAST_BOX' before
 * initialization": six unit test files of the cubes, the fights and the walls).
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const cubes = (): typeof import("./smallCubes") => require("./smallCubes") as typeof import("./smallCubes");

/** old5b: whether this mob is a small magma cube the bridge's 16 lets be (`smallsAbout`: the small ones about the feet). Pure. */
export function bridgeLetsBe(entity: { name?: string; metadata?: unknown[] } | undefined, smallsAbout: number): boolean {
  return bridgeCubeKnobs.smallLetBe && cubes().smallMagmaCube(entity) && !cubes().swarmFought(smallsAbout);
}

/** A dangerous mob close (the 16-block rule): why, or null. */
export function lavaBridgeThreat(bot: Bot): string | null {
  // 10l (z10a-s5 at 227.4 min: "an angry enderman 27 blocks away", then a bridge of 26 over the lava sea begun, the
  // enderman on the bridge at 25, a blow, the lava): no bridge while an angry enderman the profile knows of is within its
  // reach for a target (it teleports to its target from 64), and one that turns angry gives the bridge up.
  const angry = angryEndermanNear(bot, ANGRY_ENDERMAN_REACH);
  if (angry) return `an angry enderman ${Math.round(angry.distance)} off`;
  const near = nearbyEntities(bot, { maxDistance: NEAR_HOSTILE });
  const feet = bot.entity.position;
  const smallsAbout = near.filter((e) => cubes().smallCubeAbout(feet, bot.entities[e.id] as Entity | undefined)).length;
  for (const e of near) {
    const entity = bot.entities[e.id] as Entity | undefined;
    if (!entity || e.kind !== "hostile") continue;
    if (entity.position && belowTheBridge(e.name, entity.position.y, bot.entity.position.y)) continue;
    if (bridgeLetsBe(entity, smallsAbout)) continue;
    if (NEUTRAL_UNLESS_ANGRY.has(e.name)) {
      const attacker = lastAttacker(bot);
      const angry = isProvoked(bot, entity) || (attacker !== null && attacker.id === e.id && Date.now() - attacker.t < 30000);
      if (!angry) continue;
    }
    return `a ${e.name} ${Math.round(e.distance)} off`;
  }
  return null;
}

/** 10l: an angry enderman this near stops a bridge (the game's follow range: it teleports toward its target from there). */
export const ANGRY_ENDERMAN_REACH = 64;

/** 10l: the nearest angry enderman (its anger flag, or provoked; 28a2, gaze.ts angryForBody: at the bot) within `within` that the profile knows of, or null. */
export function angryEndermanNear(bot: Bot, within: number): { id: number; distance: number } | null {
  if (!bot.entity) return null;
  let best: { id: number; distance: number } | null = null;
  for (const e of Object.values(bot.entities)) {
    if (e.name !== "enderman" || !e.position || isDead(bot, e)) continue;
    const distance = e.position.distanceTo(bot.entity.position);
    if (distance > within || (best && distance >= best.distance)) continue;
    if (!angryForBody(bot, e)) continue;
    if (!endermanKnown(bot, e)) continue;
    best = { id: e.id, distance };
  }
  return best;
}

/** May the bot bridge over lava now, `length` blocks: the user's conditions (above). */
export function lavaBridgeVerdict(bot: Bot, length = 0): Verdict {
  const s = stateOf(bot);
  if (!bot.entity) return { ok: false, why: "no bot" };
  if (Date.now() < s.pausedUntil) return { ok: false, why: `a bridge was given up ${Math.round((Date.now() - (s.pausedUntil - LAVA_BRIDGE_PAUSE_MS)) / 1000)} s ago (none for a minute after)` };
  if (bot.health < LAVA_BRIDGE_MIN_HEALTH) return { ok: false, why: `health ${Math.round(bot.health)}/20, ${LAVA_BRIDGE_MIN_HEALTH} wanted` };
  const blocks = bridgeBlocks(bot);
  const want = Math.max(LAVA_BRIDGE_MIN_BLOCKS, length + LAVA_BRIDGE_RESERVE);
  if (blocks.count < want) return { ok: false, why: `${blocks.count} blocks to bridge with, ${want} wanted (the bridge${length ? ` of ${length}` : ""} and ${LAVA_BRIDGE_RESERVE} in reserve)` };
  const threat = lavaBridgeThreat(bot) ?? firedAtBot(bot);
  if (threat) return { ok: false, why: threat };
  return { ok: true };
}

/**
 * 17k (docs/phases/17k.md), z17a-s1 (f6d87da5, server 1) at 152.9 min, on its way back to the portal over the lava sea: a bridge
 * of 32 south from (-2088, 34, 143), its sixth block at (-2088, 33, 149) "did not go in". A strider stood on the lava under that
 * cell (its box 1.7 high from the lava's top at 31.5, up into the cell at 33: the server takes no block into the box of a mob, a
 * boat or the bot itself), out of it 1.3 s later; the routine had clicked once, given up, sprinted back to the shore and kept
 * every bridge off for a minute, and the walk ended "unreachable" (in that minute the magma cubes came: 40 minutes of walks back
 * to that shore, then the death). A player clicks again: a block that did not go in is clicked again, BRIDGE_PLACE_TRIES clicks
 * in all, a box that keeps it out of its cell (blockerInCell) waited out first, BRIDGE_BLOCKED_WAIT_MS at most, the bridge's
 * danger watched all the while as on the bridge (a danger gives it up as before); the bot's own box in the cell (a shore lower
 * than a whole block: soul sand) is said, not waited for. A block still out is given up as before, its why said: what is in its
 * cell, or the click's refusal. `retry` off: one click, as before (the drill's line).
 */
export const bridgeBlockKnobs = { retry: true, strike: true };
/** 17k: clicks for one block of the bridge, the first among them. */
export const BRIDGE_PLACE_TRIES = 3;
/** 17k: a box in the block's cell is waited out this long at most (ms), for the block in all. */
export const BRIDGE_BLOCKED_WAIT_MS = 10000;

/*
 * 18a (docs/phases/18a.md), the owner's word on 17k (2026-12-03): "bridges where a strider is in the way: the strider is to be knocked
 * away, not the way broken off". 17k waited a box in the cell out, BRIDGE_BLOCKED_WAIT_MS, and a strider standing on there gave the
 * bridge up (the walk "unreachable", every bridge paused a minute). Now a strider whose box keeps the block out of its cell is struck
 * off the line as a player does from the bridge's end: the best melee weapon carried in hand (combat.ts chooseWeapon; none: what is
 * held), turned to it, a blow when it is in reach and sight from the eyes (vanilla.ts entityInReach), again every
 * BRIDGE_STRIKE_AGAIN_MS while it is still in the cell. The blow's push carries it out (a strider has no resistance to a push; a hurt
 * one runs), or the blows kill it (20 health: an iron sword's four). In the same BRIDGE_BLOCKED_WAIT_MS and under the same danger
 * watch as the wait; then the block is clicked as before, and given up as before when the cell is not clear by then. Only a strider
 * with nothing riding it (strikeOffLine): any other box is waited out as before (a zombified piglin struck angers its kin; a rider
 * is in the way of the blow). `strike` off: the strider waited out (17k, the drill's line).
 */
/** 18a: a strider still in the cell is struck again this long after a blow (ms): a sword's full swing, past the half second a hurt mob takes no blow. */
export const BRIDGE_STRIKE_AGAIN_MS = 650;

/** 18a: whether the box in the bridge's cell is struck off the line: a strider with nothing riding it. Pure. */
export function strikeOffLine(e: { name?: string; passengers?: readonly unknown[] }): boolean {
  return e.name === "strider" && !(e.passengers && e.passengers.length > 0);
}

/** 17k: what keeps no block out of its cell (the game lets a block into their cells): items, orbs, projectiles, markers, hanging things. */
const NOT_BUILDING_BLOCKERS = new Set([
  "item", "experience_orb", "arrow", "spectral_arrow", "trident", "snowball", "egg", "ender_pearl", "eye_of_ender", "fireball", "small_fireball",
  "dragon_fireball", "wither_skull", "potion", "splash_potion", "lingering_potion", "experience_bottle", "firework_rocket", "fishing_bobber",
  "area_effect_cloud", "marker", "lightning_bolt", "llama_spit", "shulker_bullet", "evoker_fangs", "wind_charge", "breeze_wind_charge",
  "interaction", "block_display", "item_display", "text_display", "leash_knot", "painting", "item_frame", "glow_item_frame", "ominous_item_spawner"
]);

/** An entity as far as its box goes: its feet's middle, its width across and its height up. */
export type BoxedEntity = { id: number; name?: string; position?: Vec3Like; width?: number; height?: number; passengers?: readonly unknown[] };

/** 17k: whether a box (feet's middle `position`, `width` across, `height` up) overlaps the cell's block; a touch at a face is none. */
export function boxInCell(position: Vec3Like, width: number, height: number, cell: Vec3Like): boolean {
  const half = width / 2;
  const e = 1e-6;
  return position.x - half < cell.x + 1 - e && position.x + half > cell.x + e && position.y < cell.y + 1 - e && position.y + height > cell.y + e && position.z - half < cell.z + 1 - e && position.z + half > cell.z + e;
}

/** 17k: the first entity whose box keeps a block out of `cell` (a mob, a player, a boat, by the game's rule; walls.ts keepsBlocksOut), or null. */
export function blockerInCell(entities: Iterable<BoxedEntity>, cell: Vec3Like): BoxedEntity | null {
  for (const e of entities) {
    if (!e.position || !e.width || !e.height || NOT_BUILDING_BLOCKERS.has(e.name ?? "")) continue;
    if (boxInCell(e.position, e.width, e.height, cell)) return e;
  }
  return null;
}

export interface LavaGap {
  /** The feet's cell on firm ground at the edge. */
  shore: Vec3;
  /** The bridge's way, a unit step along x or z. */
  dir: Vec3;
  /** Blocks to place. */
  length: number;
  /** Cells from the shore to the far shore, islands of land on the way counted (5m); length when none. */
  span: number;
  /** The first firm cell beyond. */
  far: Vec3;
  /** 25d2: a partial plan's run with no ground after it on the plan (firstBridge `partial`: its last run, or a turn on the bridge
   * that never lands): out over the lava, its far side not on the plan (`far` its last block). */
  dangling?: boolean;
}

const solidAt = (blockAt: BlockLookup, p: Vec3): boolean => blockAt(p)?.boundingBox === "block";
const openAt = (blockAt: BlockLookup, p: Vec3): boolean => {
  const b = blockAt(p);
  return !!b && b.boundingBox === "empty" && b.name !== "lava" && b.name !== "fire";
};

/**
 * The lava gap on the straight way from the feet's cell `from` toward `to`, along x or z
 * (whichever is longer), at the feet's level, within `within`: its near shore (the last cell with a
 * floor), its length and the firm cell beyond. Null without one, or where it cannot be bridged:
 * head room missing, the lava at the floor's own level (a bridge goes a block above it at least),
 * longer than LAVA_BRIDGE_MAX, or a cell without a floor before it that is a drop and no lava; or a
 * wall on the straight way, before the lava or as its far end (k6b: a bridge toward a netherrack
 * wall, its last cell with no way on).
 */
export function lavaGapOnTheWay(blockAt: BlockLookup, from: Vec3, to: Vec3Like, within = 48): LavaGap | null {
  const dx = to.x - (from.x + 0.5);
  const dz = to.z - (from.z + 0.5);
  if (Math.abs(dx) < 1 && Math.abs(dz) < 1) return null;
  const dir = Math.abs(dx) >= Math.abs(dz) ? new Vec3(Math.sign(dx), 0, 0) : new Vec3(0, 0, Math.sign(dz));
  const steps = Math.min(within, Math.ceil(Math.abs(dir.x !== 0 ? dx : dz)) + 1);
  let shore: Vec3 | null = null;
  for (let k = 1; k <= steps; k++) {
    const c = from.plus(dir.scaled(k));
    if (solidAt(blockAt, c.offset(0, -1, 0))) {
      if (!openAt(blockAt, c) || !openAt(blockAt, c.offset(0, 1, 0))) return null;
      shore = c;
      continue;
    }
    // A cell without a floor: lava under it (a gap to bridge), or a drop (the pathfinder's way).
    if (!gapUnder(blockAt, c)) return null;
    const near = shore ?? from;
    let length = 0;
    const firm = (g: Vec3): boolean => solidAt(blockAt, g.offset(0, -1, 0)) && !overLava(blockAt, g);
    const gapCell = (g: Vec3): boolean => openAt(blockAt, g) && openAt(blockAt, g.offset(0, 1, 0)) && openAt(blockAt, g.offset(0, -1, 0)) && gapUnder(blockAt, g);
    for (let j = k; j - k < LAVA_BRIDGE_MAX; j++) {
      const g = from.plus(dir.scaled(j));
      if (firm(g)) {
        // Room for the body on it, or it is a wall: no way on.
        if (length === 0 || !openAt(blockAt, g) || !openAt(blockAt, g.offset(0, 1, 0))) return null;
        // An island (land up to LAVA_BRIDGE_ISLAND long with more lava after it, 5m) is walked over;
        // else it is the far shore.
        let island = 0;
        while (island < LAVA_BRIDGE_ISLAND && firm(from.plus(dir.scaled(j + island))) && openAt(blockAt, from.plus(dir.scaled(j + island))) && openAt(blockAt, from.plus(dir.scaled(j + island)).offset(0, 1, 0))) island++;
        const after = from.plus(dir.scaled(j + island));
        if (island <= LAVA_BRIDGE_ISLAND && !firm(after) && gapCell(after) && j + island - k < LAVA_BRIDGE_MAX) {
          j += island - 1;
          continue;
        }
        return { shore: near, dir, length, span: j - k, far: g };
      }
      // Room for the body, and the floor's cell open above the lava.
      if (!gapCell(g)) return null;
      length++;
    }
    return null;
  }
  return null;
}

/** The firm ground the bot may stand on: the floor solid and no lava under it. */
function onFirm(bot: Bot): boolean {
  const feet = bot.entity.position.floored();
  return bot.entity.onGround && solidAt((p) => bot.blockAt(p), feet.offset(0, -1, 0)) && !overLava((p) => bot.blockAt(p), feet);
}

/** Along the bridge's way: how far the bot's middle is past the cell `c`'s middle. */
const along = (bot: Bot, c: Vec3, dir: Vec3): number => (bot.entity.position.x - (c.x + 0.5)) * dir.x + (bot.entity.position.z - (c.z + 0.5)) * dir.z;
/** Across the bridge's way: how far the bot's middle is off the line through the cells' middles. */
const across = (bot: Bot, c: Vec3, dir: Vec3): number => (bot.entity.position.x - (c.x + 0.5)) * dir.z - (bot.entity.position.z - (c.z + 0.5)) * dir.x;

/**
 * Onto the middle of the cell `c`, sneaking (it keeps the bot on its block): the bridge's line, so
 * the body's sides touch nothing beside the bridge (k6b: from the pathfinder's stop on the shore
 * the bot stood a quarter block off the middle and its side caught a wall beside the bridge's last
 * cell: "could not get to the edge"). Bound by ticks, not the clock. True when within 0.1.
 */
async function centreOn(ctx: ActionContext, c: Vec3, ticks = 60): Promise<boolean> {
  const { bot } = ctx;
  const off = (): { x: number; z: number; d: number } => {
    const x = c.x + 0.5 - bot.entity.position.x;
    const z = c.z + 0.5 - bot.entity.position.z;
    return { x, z, d: Math.hypot(x, z) };
  };
  bot.setControlState("sneak", true);
  try {
    for (let i = 0; i < ticks && off().d > 0.1; i++) {
      throwIfAborted(ctx);
      const o = off();
      await bot.look(Math.atan2(-o.x, -o.z), 0, true);
      // Close to it, a tick's step at a time (no overshoot to walk back from).
      bot.setControlState("forward", o.d > 0.12 || i % 2 === 0);
      await new Promise<void>((resolve) => bot.once("physicsTick", () => resolve()));
    }
  } finally {
    bot.setControlState("forward", false);
  }
  for (let i = 0; i < 10 && Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) > 0.005; i++) {
    await new Promise<void>((resolve) => bot.once("physicsTick", () => resolve()));
  }
  return off().d <= 0.15;
}

/** Walks the bot with the back key (it faces the shore) or forward, sneaking, until `done` or the time. */
async function sneakWalk(ctx: ActionContext, key: "back" | "forward", done: () => boolean, ms: number): Promise<boolean> {
  const { bot } = ctx;
  bot.setControlState("sneak", true);
  bot.setControlState(key, true);
  try {
    return (await waitFor(ctx, () => done() || null, ms, 10)) !== null;
  } finally {
    bot.setControlState(key, false);
  }
}

/**
 * Off the bridge to its shore by the quickest way (the user's word: fleeing, a sneak back is the
 * more dangerous): sneak let go, facing along the bridge's line toward the shore, kept on the
 * line's middle by looking at a point on it two blocks ahead, sprinting straight back, no jump.
 * Sneak is for the placing only.
 */
async function sprintBack(ctx: ActionContext, gap: LavaGap): Promise<{ ticks: number; blocks: number }> {
  const { bot } = ctx;
  // The point of the line's middle `t` past the shore's middle along the bridge's way.
  const middle = (t: number): Vec3 => new Vec3(gap.shore.x + 0.5 + gap.dir.x * t, bot.entity.position.y, gap.shore.z + 0.5 + gap.dir.z * t);
  bot.setControlState("back", false);
  bot.setControlState("jump", false);
  // Well off the line (over the lava beside the bridge's blocks, held there by sneak's edge guard
  // against a wall beside it): onto the middle of the bridge's cell first, still sneaking, or the
  // sprint without sneak drops the bot off its side (the k6b test before the yaw was kept).
  if (Math.abs(across(bot, gap.shore, gap.dir)) > 0.3) {
    const k = Math.max(0, Math.min(gap.span, Math.round(along(bot, gap.shore, gap.dir))));
    await centreOn(ctx, gap.shore.plus(gap.dir.scaled(k)), 20);
  }
  bot.setControlState("sneak", false);
  const from = along(bot, gap.shore, gap.dir);
  // Every physics tick counted (mineflayer runs several at once to catch up after a stall).
  let ticks = 0;
  const count = (): void => {
    ticks++;
  };
  bot.on("physicsTick", count);
  try {
    // Bound by steps, not the clock: a sprint covers a block in 4 ticks.
    for (let i = 0; i < Math.ceil(from) * 10 + 40 && along(bot, gap.shore, gap.dir) > 0.1; i++) {
      // The point on the line two blocks nearer the shore than the bot (or the shore's middle).
      const aim = middle(Math.max(0, along(bot, gap.shore, gap.dir) - 2));
      const p = bot.entity.position;
      await bot.look(Math.atan2(-(aim.x - p.x), -(aim.z - p.z)), 0, true);
      bot.setControlState("forward", true);
      bot.setControlState("sprint", true);
      await new Promise<void>((resolve) => bot.once("physicsTick", () => resolve()));
    }
  } finally {
    bot.removeListener("physicsTick", count);
    bot.setControlState("forward", false);
    bot.setControlState("sprint", false);
  }
  await waitFor(ctx, () => bot.entity.onGround || null, 1000, 25);
  return { ticks, blocks: Math.max(0, from - along(bot, gap.shore, gap.dir)) };
}

/**
 * Across the gap from its shore (the bot standing there), a block at a time, as a player does:
 * facing the shore, sneaking backwards to the edge, the block placed against the edge's side,
 * back onto it. Every tick on the bridge it watches for what is fired at it, a hostile coming close
 * and a hurt: then back to the shore and ActionError "failed". Returns the blocks placed.
 */
export async function bridgeAcross(ctx: ActionContext, gap: LavaGap): Promise<number> {
  // span1 (ghastBridge.ts spanOf): the routine under way, its shore stand too, is where a ghast near is faced and not walked from.
  markBridging(ctx.bot, gap.shore);
  try {
    return await bridgeAcrossMarked(ctx, gap);
  } finally {
    markBridging(ctx.bot, null);
  }
}

async function bridgeAcrossMarked(ctx: ActionContext, gap: LavaGap): Promise<number> {
  const { bot } = ctx;
  const blockAt: BlockLookup = (p) => bot.blockAt(p);
  // 25d2 (deepBridgeKnobs.blastProof): over a deep drop a kind a ghast's burst does not break, when enough of it is free.
  const blocks = bridgeKind(bot, gap);
  if (!blocks.name) throw new ActionError("missing_item", "no blocks to bridge with");
  if (blocks.why) note(bot, blocks.why);
  if (!solidAt(blockAt, gap.shore.offset(0, -1, 0))) throw new ActionError("failed", `no bridge from (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z}): no ground under its shore`);
  await equipUnlocked(ctx, blocks.name);
  const centred = await centreOn(ctx, gap.shore);
  // Facing the shore, the bridge's way behind: mineflayer's yaw looks along (-sin, -cos). Set again
  // before every walk: bot.placeBlock looks at the face it places against, and from a bot off the
  // line's middle that turns it; walking back then takes it further off at each block (its
  // offset grows about fourfold a block: 0.25 to the face against 1 walked).
  const yaw = Math.atan2(gap.dir.x, gap.dir.z);
  const face = (): Promise<void> => bot.look(yaw, -1.42, true);
  await face();
  let placed = 0;
  let health = bot.health;
  const danger = (): string | null => {
    const hurt = bot.health < health - 0.5 ? `hurt, health ${Math.round(bot.health)}` : null;
    health = bot.health;
    return hurt ?? firedAtBot(bot) ?? lavaBridgeThreat(bot);
  };
  const back = async (why: string): Promise<never> => {
    stateOf(bot).pausedUntil = Date.now() + LAVA_BRIDGE_PAUSE_MS;
    // span1 (ghastBridge.ts spanHold, the owner's word): for a ghast within 16, no sprint back along the bridge: it stands, sneak
    // held, for the reflexes' face_ghast; only when that does not come, back as before.
    if (await spanHold(ctx)) note(bot, `bridge given up after ${placed}: ${why}; stood ${SPAN_HOLD_MS} ms for face_ghast, which did not come`);
    // 10l, the owner's word: not along a bridge with an angry enderman at the bot. Fought where it stands first (sneak
    // held: the edge clamp; the shield up until its blow: a blocked blow pushes not at all), then back to the shore.
    const atHand = angryEndermanNear(bot, 6);
    if (atHand) {
      const fought = await fightEnderman(ctx, atHand.id, { stand: true, timeoutMs: 25000 });
      note(bot, `an angry enderman at the bot on the bridge after ${placed}: fought standing (${fought.text})`);
    }
    note(bot, `bridge given up after ${placed}: ${why}; back to the shore at (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z})`);
    const run = await sprintBack(ctx, gap);
    // In game ticks (the physics catches up after a stall, so the wall clock says less).
    note(bot, `back at (${bot.entity.position.x.toFixed(1)}, ${bot.entity.position.y.toFixed(1)}, ${bot.entity.position.z.toFixed(1)}), ${run.blocks.toFixed(1)} blocks sprinted in ${run.ticks} ticks (${run.ticks * 50} ms of game time; sneaking ${Math.round((run.blocks / 1.31) * 1000)} ms)${onFirm(bot) ? ", on firm ground" : ""}`);
    throw new ActionError("failed", `the bridge over the lava was given up after ${placed} blocks: ${why}; back on the shore (no bridge for a minute)`, { placed, why });
  };
  // 17k: a block that did not go in, clicked again (bridgeBlockKnobs): a box in its cell waited out first. Nothing when it is
  // in; else why not, and `danger` when a danger came meanwhile (given up for that, as on the bridge).
  const placeAgain = async (standing: Vec3, floor: Vec3, reference: NonNullable<ReturnType<Bot["blockAt"]>>, first: string | null): Promise<{ why?: string; danger?: string }> => {
    const at = `(${floor.x}, ${floor.y}, ${floor.z})`;
    const inCell = (): BoxedEntity | null => blockerInCell(Object.values(bot.entities) as BoxedEntity[], floor);
    const said = (b: BoxedEntity): string => (b.id === bot.entity.id ? "the bot's own box" : `a ${b.name ?? "mob"}`);
    let refusal = first;
    let waited = 0;
    let blows = 0;
    // 18a: until the cell is clear (true), a danger comes or `ms` is up (false): a strider in it struck (strikeOffLine), turned to,
    // in reach and sight from the eyes, again every BRIDGE_STRIKE_AGAIN_MS while it is there.
    const strikeOff = async (ms: number, seen: { danger: string | null }): Promise<boolean> => {
      const until = Date.now() + ms;
      let last = 0;
      for (;;) {
        throwIfAborted(ctx);
        if ((seen.danger = danger()) !== null) return false;
        const there = inCell();
        if (!there) return true;
        if (Date.now() >= until) return false;
        const target = bot.entities[there.id];
        // A strider dying (its box there till the server takes it away) is struck no more.
        if (target && strikeOffLine(there) && !isDead(bot, target) && Date.now() - last >= BRIDGE_STRIKE_AGAIN_MS) {
          const weapon = chooseWeapon(bot);
          if (weapon && bot.heldItem?.name !== weapon) {
            await equipUnlocked(ctx, weapon).catch(() => undefined);
            // The swing's charge begins at the new item in the server's hand: waited for, a full blow (an iron sword's 6 of a
            // strider's 20; at once it was 1.6, and a strider that does not run was pushed a block down the line a blow, 15 times).
            await sleep(ctx, cooldownMs(weapon));
          }
          const reach = entityInReach(bot, target);
          if (reach.ok) {
            if (bot.usingHeldItem) bot.deactivateItem();
            await bot.lookAt(reach.point, true).catch(() => undefined);
            try {
              bot.attack(target);
              blows += 1;
              last = Date.now();
              note(bot, `a strider in the cell at ${at} struck with ${bot.heldItem?.name ?? "the hand"} (blow ${blows})`);
            } catch (e) {
              note(bot, `a strider in the cell at ${at} not struck: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200));
              last = Date.now();
            }
          }
        }
        await sleep(ctx, 50);
      }
    };
    for (let tries = 1; tries < BRIDGE_PLACE_TRIES; tries++) {
      throwIfAborted(ctx);
      const blocker = inCell();
      if (blocker && blocker.id === bot.entity.id) return { why: `the bot's own box is in its cell (the feet at y ${bot.entity.position.y.toFixed(2)})` };
      if (blocker) {
        // 18a: a strider struck off the line (bridgeBlockKnobs.strike), any other box waited out (17k).
        const strike = bridgeBlockKnobs.strike && strikeOffLine(blocker);
        note(bot, `the block at ${at} did not go in: ${said(blocker)} in its cell; ${strike ? "striking it off the line" : "waiting for it to move on"} (${BRIDGE_BLOCKED_WAIT_MS / 1000} s at most)`);
        const t0 = Date.now();
        const seen: { danger: string | null } = { danger: null };
        const left = Math.max(0, BRIDGE_BLOCKED_WAIT_MS - waited);
        const clear = strike ? await strikeOff(left, seen) : await waitFor(ctx, () => (seen.danger = danger()) !== null || inCell() === null || null, left, 50);
        waited += Date.now() - t0;
        if (seen.danger) return { danger: seen.danger };
        const struck = blows > 0 ? `, struck ${blows === 1 ? "once" : `${blows} times`}` : "";
        if (!clear) return { why: `${said(blocker)} in its cell for ${Math.round(waited / 1000)} s${struck}` };
        note(bot, `${said(blocker)} out of the cell at ${at} after ${(waited / 1000).toFixed(1)} s${struck}: the block clicked again`);
      }
      if (bridgeBlocks(bot, true).count === 0) return { why: "out of blocks" };
      if (bot.heldItem?.name !== blocks.name) await equipUnlocked(ctx, blocks.name!);
      // Still at the edge (sneak held it there while it waited).
      if (along(bot, standing, gap.dir) < 0.6) await sneakWalk(ctx, "back", () => along(bot, standing, gap.dir) >= 0.75, 2500);
      await face();
      refusal = null;
      await bot.placeBlock(reference, gap.dir.clone()).catch((e: unknown) => {
        refusal = e instanceof Error ? e.message : String(e);
      });
      if (await waitFor(ctx, () => solidAt(blockAt, floor) || null, 1000, 10)) {
        note(bot, `the block at ${at} in at click ${tries + 1}`);
        return {};
      }
    }
    const blocker = inCell();
    return { why: blocker ? `${said(blocker)} in its cell` : refusal ? `the click refused (${String(refusal).slice(0, 120)})` : `${BRIDGE_PLACE_TRIES} clicks, none taken` };
  };
  note(bot, `bridging ${gap.length} over lava from (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z}) along (${gap.dir.x}, ${gap.dir.z}), ${across(bot, gap.shore, gap.dir).toFixed(2)} off the line${centred ? "" : " (not centred)"}`);
  try {
    bot.setControlState("sneak", true);
    for (let k = 0; k < gap.span; k++) {
      throwIfAborted(ctx);
      const standing = gap.shore.plus(gap.dir.scaled(k));
      const next = standing.plus(gap.dir);
      const floor = next.offset(0, -1, 0);
      if (Math.abs(across(bot, standing, gap.dir)) > 0.15) await centreOn(ctx, standing);
      await face();
      // Back to the edge: the middle a little past the standing cell's edge (sneak holds it on).
      let atEdge = await sneakWalk(ctx, "back", () => along(bot, standing, gap.dir) >= 0.75 || danger() !== null, 2500);
      let why = danger();
      if (why) return await back(why);
      if (!atEdge && along(bot, standing, gap.dir) < 0.6) {
        // Off the line and caught on something beside it: onto the middle again, then once more.
        const off = across(bot, standing, gap.dir);
        await centreOn(ctx, standing);
        await face();
        atEdge = await sneakWalk(ctx, "back", () => along(bot, standing, gap.dir) >= 0.75 || danger() !== null, 2500);
        why = danger();
        if (why) return await back(why);
        if (!atEdge && along(bot, standing, gap.dir) < 0.6) return await back(`could not get to the edge (${off.toFixed(2)} off the line, then ${across(bot, standing, gap.dir).toFixed(2)})`);
      }
      if (!solidAt(blockAt, floor)) {
        const reference = bot.blockAt(standing.offset(0, -1, 0));
        if (!reference || reference.boundingBox !== "block") return await back("nothing under the feet to place against");
        if (bridgeBlocks(bot, true).count === 0) return await back("out of blocks");
        if (bot.heldItem?.name !== blocks.name) await equipUnlocked(ctx, blocks.name);
        await face();
        let refusal: string | null = null;
        await bot.placeBlock(reference, gap.dir.clone()).catch((e: unknown) => {
          refusal = e instanceof Error ? e.message : String(e);
        });
        await waitFor(ctx, () => solidAt(blockAt, floor) || null, 1500, 10);
        let still = "";
        if (!solidAt(blockAt, floor) && bridgeBlockKnobs.retry) {
          const again = await placeAgain(standing, floor, reference, refusal);
          if (again.danger) return await back(again.danger);
          if (again.why) still = `: ${again.why}`;
        }
        if (!solidAt(blockAt, floor)) return await back(`the block at (${floor.x}, ${floor.y}, ${floor.z}) did not go in${still}`);
        placed++;
      }
      // Onto it: to the next cell's middle, facing along the line again.
      await face();
      await sneakWalk(ctx, "back", () => along(bot, next, gap.dir) >= -0.05 || danger() !== null, 2500);
      const after = danger();
      if (after) return await back(after);
    }
    // Onto the firm cell beyond.
    await face();
    await sneakWalk(ctx, "back", () => along(bot, gap.far, gap.dir) >= -0.1, 2500);
  } finally {
    bot.setControlState("back", false);
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
  }
  await waitFor(ctx, () => bot.entity.onGround || null, 1000, 25);
  note(bot, `across: ${placed} placed, at (${bot.entity.position.x.toFixed(1)}, ${bot.entity.position.y.toFixed(1)}, ${bot.entity.position.z.toFixed(1)})`);
  return placed;
}

export type RunGoal = (ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string) => Promise<number>;

/**
 * 24b (docs/phases/24b.md; z24c, snap-0fa94fb2, 107.8 min, the Nether at (-70, 34, 198), burned to death): the walk's two searches
 * here (wayRound, planWithBridges) stop at the program's abort between their slices, as nav.ts's staged plan stops at its walk's halt
 * (`halted`). A ghast's burst had cut mc.findFortress's lava bridge 7 out over the lava sea (one block wide, 2 over its top) and the
 * hit back had sent the fireball off; the model's next mc.findFortress stood the bot on that bridge's end for the way round's search
 * ("a lava gap of 15 on the way: the bridge (32; the way round none found; searched 4001 ms)", from 0.16 s into the program). At
 * 0.7 s into it the ghast's next fireball was seen 50 off, its burst due in 2.2 s, and the reflexes cut the program for ghast_away
 * ("a program standing where its burst's push carries the bot over a deadly edge within 3"); the search read no abort and held the
 * program to the executor's unwind grace (program.ts UNWIND_GRACE_MS, 3 s), the reaction waiting for it to let go (reflexes.ts
 * react). The burst came 2.2 s on with the bot still standing there and threw it off the bridge into the lava sea; ghast_away began
 * 0.9 s after that, "stopped: in lava", and the escape's nearest edge was 4.4 across through the sea (dead 1.5 short of it). With the
 * abort read the program lets go within a slice and the reaction has the fireball's time (the first fireball's, 2.4 s, was hit back).
 * `abort` off: the line (each search runs its time out under an abort).
 */
export const searchAbortKnobs = { abort: true };

/**
 * A search of the plugin's (getPathFromTo) run in its slices with the event loop let run between them (pathTurn), to its end.
 * 24b (searchAbortKnobs.abort): no slice taken once the program is stopped (`signal` aborted): thrown as the program's other calls
 * are ("aborted").
 */
export async function searchInSlices<R extends { status: string }>(gen: Generator<{ result: R }>, signal?: AbortSignal): Promise<R> {
  let result = gen.next().value!.result;
  while (result.status === "partial") {
    await pathTurn();
    if (searchAbortKnobs.abort && signal?.aborted) {
      const reason: unknown = signal.reason;
      throw new ActionError("aborted", typeof reason === "string" && reason ? `stopped: ${reason}` : "stopped");
    }
    result = gen.next().value!.result;
  }
  return result;
}

/**
 * 24b3 (docs/phases/24b3.md): `back` on (the fix): no way round's search where a ghast fired at the bot within SEARCH_FIRING_MS and
 * its burst's push carries the bot over a deadly edge; back along the trail to a stand clear of it first (searchStandUnderFire,
 * shoreOnTrail). Off: the search where the bot stands (the line).
 */
export const ghastSearchKnobs = { back: true };
/** 24b3: a ghast's shot at the bot found this recently is a ghast firing at it (12b's and 9t's 5 s: it fires every 3 s). */
export const SEARCH_FIRING_MS = 5000;
/** 24b3: how far back along the trail (its points, a block apart) a stand clear of the push is looked for. */
export const SHORE_TRAIL = 16;
/** 24b3: two of the trail's points this far apart are no way walked (a teleport, a respawn, another dimension). */
const TRAIL_GAP = 3;
const SIDES_4 = [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }];

/**
 * 24b3 (pure but for the lookup): why the way round is not searched where the feet stand: a ghast's shot at the bot found `agoMs`
 * ago (within SEARCH_FIRING_MS) from the ghast's `eyes`, and the push of its burst, from the eyes through the stand, carries a body
 * of `health` there over a deadly edge (fightEdge.ts pushCarriesOver: lava, or a drop it does not outlive, within PUSH_KEEP). Null:
 * the search here, as before.
 */
export function searchStandUnderFire(lookup: BlockLookup, feet: Vec3Like, firing: { eyes: Vec3Like; agoMs: number } | null, health: number, on = ghastSearchKnobs.back): string | null {
  if (!on || !firing || firing.agoMs > SEARCH_FIRING_MS) return null;
  const way = { x: feet.x - firing.eyes.x, z: feet.z - firing.eyes.z };
  if (Math.hypot(way.x, way.z) < 0.2 || !pushCarriesOver(lookup as never, feet, way, health)) return null;
  const e = firing.eyes;
  return `a ghast's shot at the bot ${(Math.max(0, firing.agoMs) / 1000).toFixed(1)} s ago (from ${e.x.toFixed(0)}, ${e.y.toFixed(0)}, ${e.z.toFixed(0)}), its burst's push carrying the bot over a deadly edge here`;
}

/**
 * 24b3 (pure but for the lookup): the first stand back along the trail (`trail`: the bot's places, the latest last) from `here`
 * that `fits`, with its floor solid and its two cells open (no lava, no fire), within `reach` walked along the trail; the trail's
 * points within 1 of `here` are passed, and a jump of more than TRAIL_GAP between two ends it. At each point its own cell first,
 * then the cells beside it at its level, the nearest first, and with the point off a whole block's height (a step up or a jump)
 * the same one lower: the trail keeps a point a block moved (airPocket.ts noteAir), so the cell the bot stood in may have none
 * (the drill's `firing`: the shore's one cell clear of the push, stood in on the way back, between two points of the trail in 5
 * of 8 reps; and with the step up onto the bridge, a block over the shore, taken in the air). Null with none.
 */
export function shoreOnTrail(lookup: BlockLookup, here: Vec3Like, trail: readonly Vec3Like[], fits: (c: Vec3) => boolean, reach = SHORE_TRAIL): { cell: Vec3; along: number } | null {
  const home = new Vec3(Math.floor(here.x), Math.floor(here.y + 0.2), Math.floor(here.z));
  let along = 0;
  let last: Vec3Like = here;
  for (let i = trail.length - 1; i >= 0; i--) {
    const p = trail[i];
    const step = Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z);
    if (step > TRAIL_GAP) break;
    along += step;
    if (along > reach) break;
    last = p;
    const own = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
    if (own.equals(home) || Math.hypot(p.x - here.x, p.z - here.z) < 1) continue;
    const near = (a: Vec3, b: Vec3): number => Math.hypot(a.x + 0.5 - p.x, a.z + 0.5 - p.z) - Math.hypot(b.x + 0.5 - p.x, b.z + 0.5 - p.z);
    const level = (o: Vec3): Vec3[] => [o, ...SIDES_4.map((d) => o.offset(d.x, 0, d.z)).sort(near)];
    const aloft = Math.abs(p.y - Math.round(p.y)) > 0.05;
    for (const c of [...level(own), ...(aloft ? level(own.offset(0, -1, 0)) : [])]) {
      if (c.equals(home)) continue;
      if (solidAt(lookup, c.offset(0, -1, 0)) && openAt(lookup, c) && openAt(lookup, c.offset(0, 1, 0)) && fits(c)) return { cell: c, along: Math.round(along * 10) / 10 };
    }
  }
  return null;
}

/**
 * The way round with lava forbidden (the pathfinder's own rules), searched up to ROUND_SEARCH_MS: its
 * length in nodes, or null. In the plugin's slices (its tick's 40 ms) with the event loop let run
 * between them, as stagedGoto plans (5q: in one piece it held the loop 4,082 ms in round 5t's n4 run,
 * the bot in the air at an edge, and the server kicked it for flying; 5p had noted the loop). 24b: stopped between its slices at
 * the program's abort (`signal`; searchAbortKnobs).
 */
async function wayRound(bot: Bot, goal: goals.Goal, signal?: AbortSignal): Promise<number | null> {
  type Result = { status: string; path: unknown[] };
  type Planning = { movements: unknown; getPathFromTo: (movements: unknown, start: Vec3, goal: goals.Goal, options: { timeout: number }) => Generator<{ result: Result }> };
  const pf = bot.pathfinder as unknown as Planning;
  const gen = pf.getPathFromTo(pf.movements, bot.entity.position, goal, { timeout: ROUND_SEARCH_MS });
  const result = await searchInSlices(gen, signal);
  return result.status === "success" ? result.path.length : null;
}

/**
 * 14e (review): movements whose walks build no lava bridge at all, the straight one over a gap on the way (runGoalOrBridge)
 * too; goTo's `bridges: false` keeps out only the plan with bridges. 10l's hunt in a forest found walks and searches on foot
 * with such (pearlHunt.ts huntBridgeKnobs). pearlRoam10l's roam in 14e's review: a rove on foot at (4271, 81, -4206), "a lava
 * gap of 3 on the way: the bridge (56; the way round none found)", 3 placed.
 */
const bridgeless = new WeakSet<object>();
export function bridgelessMovements<M extends object>(movements: M): M {
  bridgeless.add(movements);
  return movements;
}

/**
 * goTo's way to its goal (nav.ts): over a lava gap on the straight way toward `target` by a bridge
 * when that is safe and the way round is twice as long or none; else `run` as before, and when that
 * finds no way, the way with bridges (walkWithBridges). A thin wrapper round the call, so that
 * another (5j's staged walk) can stack on `run` for the legs on land.
 */
export async function runGoalOrBridge(ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string, target: Vec3Like | { x: number; z: number }, run: RunGoal, bridges = true): Promise<number> {
  return goalOrBridge(ctx, goal, timeoutMs, what, target, run, bridges, false);
}

/** runGoalOrBridge; 24b3: `backed`, the walk already gone back along its trail under a ghast's fire (once a walk). */
async function goalOrBridge(ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string, target: Vec3Like | { x: number; z: number }, run: RunGoal, bridges: boolean, backed: boolean): Promise<number> {
  const { bot } = ctx;
  const started = Date.now();
  const onward = (): Promise<number> => (bridges ? walkWithBridges(ctx, goal, Math.max(5000, timeoutMs - (Date.now() - started)), what, run) : run(ctx, goal, Math.max(5000, timeoutMs - (Date.now() - started)), what));
  if (!bot.entity) return run(ctx, goal, timeoutMs, what);
  // 14e (review): no bridge of any kind with bridgeless movements (the hunt on foot in a forest found).
  if (bridgeless.has(bot.pathfinder?.movements as unknown as object)) return run(ctx, goal, timeoutMs, what);
  const feet = bot.entity.position.floored();
  const gap = lavaGapOnTheWay((p) => bot.blockAt(p), feet, { x: target.x, y: feet.y, z: target.z });
  if (!gap) return onward();
  const verdict = lavaBridgeVerdict(bot, gap.length);
  if (!verdict.ok) {
    note(bot, `a lava gap of ${gap.length} on the way, no bridge: ${verdict.why}`);
    // 24b4 (ghastEndKnobs): gone back under a ghast's fire, the walk ends here with the refusal, not on out over the lava.
    endUnderFire(bot, gap, verdict.why, what, backed);
    return onward();
  }
  const bridgeWay = Math.hypot(gap.shore.x - feet.x, gap.shore.z - feet.z) + gap.span + Math.hypot(target.x - gap.far.x, target.z - gap.far.z);
  // 24b3 (ghastSearchKnobs.back): not stood for the search under a ghast's fire where its burst's push carries the bot over a deadly
  // edge: back along the way it came to a stand clear of it, and the walk from there.
  if (!backed && (await backUnderFire(ctx, gap, what, run, Math.max(5000, timeoutMs - (Date.now() - started))))) {
    return goalOrBridge(ctx, goal, Math.max(5000, timeoutMs - (Date.now() - started)), what, target, run, bridges, true);
  }
  const searched = Date.now();
  const round = await wayRound(bot, goal, ctx.signal);
  const searchMs = Date.now() - searched;
  if (round !== null && round < ROUND_FACTOR * bridgeWay) {
    note(bot, `a lava gap of ${gap.length} on the way: round it (${round} against ${Math.round(bridgeWay)} by the bridge; searched ${searchMs} ms)`);
    return onward();
  }
  note(bot, `a lava gap of ${gap.length} on the way: the bridge (${Math.round(bridgeWay)}; the way round ${round ?? "none found"}; searched ${searchMs} ms)`);
  try {
    await run(ctx, new goals.GoalBlock(gap.shore.x, gap.shore.y, gap.shore.z), Math.min(timeoutMs, 60000), `${what}: to the lava's shore`);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    // The shore out of reach: the way as before.
    note(bot, `the lava's shore at (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z}) not reached (${error.code}): the way as before`);
    return onward();
  }
  await bridgeAcross(ctx, gap);
  return onward();
}

/**
 * 24b3: where the way round would be searched under a ghast's fire with its burst's push over a deadly edge (searchStandUnderFire),
 * the walk back along the trail to the first stand clear of it (shoreOnTrail, backStandClear) by `run`. True when it went back (the
 * walk begins again from where that got it, and goes back no more); false: the search where the bot stands (no fire, a clear stand,
 * no such stand on the trail).
 */
async function backUnderFire(ctx: ActionContext, gap: LavaGap, what: string, run: RunGoal, timeoutMs: number): Promise<boolean> {
  const { bot } = ctx;
  if (!ghastSearchKnobs.back || !bot.entity?.position) return false;
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const firing = ghastFiringLately(bot, SEARCH_FIRING_MS);
  const here = bot.entity.position.clone();
  const why = searchStandUnderFire(lookup, here, firing ? { eyes: firing.eyes, agoMs: Date.now() - firing.at } : null, bot.health);
  if (!why || !firing) return false;
  const clear = backStandClear(lookup, resistanceOf(bot), firing.eyes, bot.health);
  const shore = shoreOnTrail(lookup, here, airTrailOf(bot), clear);
  if (!shore) {
    note(bot, `a lava gap of ${gap.length} on the way, ${why}: no stand clear of it on the way it came within ${SHORE_TRAIL}: the way round searched here`);
    return false;
  }
  const c = shore.cell;
  note(bot, `a lava gap of ${gap.length} on the way, ${why}: the way round not searched here; back along the way it came to (${c.x}, ${c.y}, ${c.z}), ${shore.along} along it, first`);
  try {
    await run(ctx, new goals.GoalBlock(c.x, c.y, c.z), Math.min(timeoutMs, 20000), `${what}: back along the way it came under a ghast's fire`);
  } catch (error) {
    if (!(error instanceof ActionError) || error.code === "aborted") throw error;
    note(bot, `the way back to (${c.x}, ${c.y}, ${c.z}) not walked to its end (${error.code}): the walk from where the bot is`);
  }
  return true;
}

/**
 * 24b4 (docs/phases/24b4.md): `end` on (the fix): the walk that went back along its trail under a ghast's fire (backUnderFire,
 * `backed`) ends at the stand it went back to when the bridge's verdict refuses there and the ghast's fire is on, with
 * walkWithBridges' refusal (endsWalkUnderFire); off: the walk on by its own plan (the line: out along the built bridge). `kept`
 * on: a walk that begins at the stand where one ended so, the same fire on, counts as gone back (keptBack: the model's next
 * programs); off: only the walk that went back.
 */
export const ghastEndKnobs = { end: true, kept: true };
/** 24b4: a walk's feet this near (flat, from the cell's middle) the stand where a walk ended under the fire begin there. */
export const KEPT_NEAR = 1;
/** 24b4: an end under the fire older than this counts no more (z24c's model began its next program 1.4 to 8.8 s after one ended, p10 to p90). */
export const KEPT_MS = 60000;

/** 24b4 (pure): the verdict's refusal is for a ghast's shot at the bot (firedAtBot's words for one: its fireball coming, its shot heard). */
export function ghastShotWhy(why: string): boolean {
  return /^a (fireball coming|ghast's shot heard), /.test(why);
}

/**
 * 24b4 (pure): whether the walk ends at this stand with the bridge's refusal (`why`): `end` on, the walk gone back under the
 * ghast's fire (`backed`, or keptBack), the fire on (the refusal's why a ghast's shot, or a ghast's shot at the bot found
 * `firingAgoMs` ago within SEARCH_FIRING_MS: 24b3's "firing"), and the stand clear of its burst's push (`standWhy` null:
 * searchStandUnderFire's reading here). A stand whose push carries the bot over a deadly edge is not held: the walk on as before.
 */
export function endsWalkUnderFire(o: { backed: boolean; why: string; firingAgoMs: number | null; standWhy: string | null }, on = ghastEndKnobs.end): boolean {
  if (!on || !o.backed || o.standWhy !== null) return false;
  return ghastShotWhy(o.why) || (o.firingAgoMs !== null && o.firingAgoMs <= SEARCH_FIRING_MS);
}

/**
 * 24b4 (pure): a walk whose feet stand where a walk ended under a ghast's fire (`ended`: its cell and when, within KEPT_MS),
 * within KEPT_NEAR of the cell's middle at its level, the fire still on (`fireOn`): gone back under it, as that walk was.
 */
export function keptBack(ended: { cell: Vec3Like; t: number } | null, feet: Vec3Like, fireOn: boolean, now = Date.now(), on = ghastEndKnobs.kept): boolean {
  if (!on || !ended || !fireOn || now - ended.t > KEPT_MS) return false;
  return Math.hypot(feet.x - (ended.cell.x + 0.5), feet.z - (ended.cell.z + 0.5)) <= KEPT_NEAR && Math.abs(Math.floor(feet.y + 0.2) - ended.cell.y) === 0;
}

/** 24b4: where (the cell) and when a walk of the bot ended last under a ghast's fire (keptBack). */
const endsUnderFire = new WeakMap<Bot, { cell: Vec3; t: number }>();
/** 24b4: the refusals thrown so (walkEndedUnderFire). */
const refusedUnderFire = new WeakSet<object>();

/**
 * 24b4: whether a walk's error is its end under a ghast's fire (endUnderFire): a caller that walks again on a walk's
 * `unreachable` (another hop, another round) passes this one on to the program instead, so the model takes the next step.
 */
export function walkEndedUnderFire(error: unknown): boolean {
  return typeof error === "object" && error !== null && refusedUnderFire.has(error);
}

/**
 * 24b4: with the bridge's verdict refused (`why`) for a lava gap on the way: when the walk went back under a ghast's fire
 * (`backed`) or begins where one ended so (keptBack), the fire on and the stand clear (endsWalkUnderFire), the walk ends here: the
 * refusal walkWithBridges throws, an `unreachable` ("the way on goes over a lava bridge of N from (x, y, z), not now: <why>"), its
 * data as that one's. Else nothing (the walk on as before). Exported for the tests.
 */
export function endUnderFire(bot: Bot, gap: LavaGap, why: string, what: string, backed: boolean): void {
  if (!ghastEndKnobs.end || !bot.entity?.position) return;
  const here = bot.entity.position.clone();
  const firing = ghastFiringLately(bot, SEARCH_FIRING_MS);
  const firingAgoMs = firing ? Date.now() - firing.at : null;
  const fireOn = ghastShotWhy(why) || (firingAgoMs !== null && firingAgoMs <= SEARCH_FIRING_MS);
  const ended = endsUnderFire.get(bot) ?? null;
  const kept = !backed && keptBack(ended, here, fireOn);
  if (!backed && !kept) return;
  const lookup: BlockLookup = (p) => bot.blockAt(p);
  const standWhy = searchStandUnderFire(lookup, here, firing ? { eyes: firing.eyes, agoMs: firingAgoMs ?? 0 } : null, bot.health);
  const cell = new Vec3(Math.floor(here.x), Math.floor(here.y + 0.2), Math.floor(here.z));
  const where = `(${cell.x}, ${cell.y}, ${cell.z})`;
  const gone = backed ? "gone back there under a ghast's fire" : `where a walk ended under a ghast's fire ${((Date.now() - (ended?.t ?? Date.now())) / 1000).toFixed(1)} s ago, the fire on`;
  if (!endsWalkUnderFire({ backed: true, why, firingAgoMs, standWhy })) {
    if (standWhy) note(bot, `the walk not ended at ${where} (${gone}): ${standWhy}; the way on as before`);
    return;
  }
  endsUnderFire.set(bot, { cell, t: Date.now() });
  note(bot, `the walk ends at ${where}, ${gone}: not on by its own plan out over the lava (the way on goes over a lava bridge of ${gap.length} from (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z}), not now: ${why})`);
  const p = bot.entity.position;
  const error = new ActionError("unreachable", `${what}: the way on goes over a lava bridge of ${gap.length} from (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z}), not now: ${why}`, {
    position: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 },
    bridgeFrom: { x: gap.shore.x, y: gap.shore.y, z: gap.shore.z },
    why
  });
  refusedUnderFire.add(error);
  throw error;
}

/** Bridges one goTo may build on its way (walkWithBridges). */
export const BRIDGES_PER_WALK = 4;
/** A plan with bridges is searched this long (in the plugin's slices, between ticks). */
const BRIDGED_PLAN_MS = 12000;

type PlannedNode = { x: number; y: number; z: number; toPlace: Array<{ x: number; y: number; z: number; dx: number; dy: number; dz: number }>; toBreak: unknown[] };

/**
 * 14b, z13e-s5 (line df303ec1, server 5) at 132.6 min: mc.castPortal's walk to the lake it had seen on a mountain's top, 28 over
 * the bot in a crack of the mountain and 20 across. The walk's own plan (digs and towers allowed, the plugin's 10 s a search)
 * found no way; the leg's plan with lava bridges (walkLegs.ts oneLeg, step 2: over the ground as it lies, no digs, no towers)
 * found one in full, "success, 101 moves to -19673,112,-3988, 47 nearer", out of the crack and up the slope with 5 blocks
 * set for steps, and threw it away: "no way on land, and none with a lava bridge either". The call lit nothing in 300 s; the
 * portal came 13 minutes later. On the place laid again (castMountain14b.itest) the walk's own plan dug up into a cave beside
 * a stream inside the mountain, where the walk in legs does not fit (water on the line: the swim's), and goTo's own plan with
 * bridges found the same way, "success, 109 moves", and threw it away the same. A plan in full with no lava bridge on it is a
 * way on land the walk's own search ran out before: in a program's walk (landWayFits) it is walked, in stages along it by the
 * walk's own `run` (LAND_WAY_STAGE moves on at a time, each stage planned by the bot's own movements and rules, as stagedGoto
 * walks a whole way), then to the goal from its end. `walk` off: thrown away as before (the measuring knob of the drill).
 */
export const landWayKnobs = { walk: true };
/** 14b: moves of the way over the ground walked to at a time (nav.ts STAGE_MOVES). */
export const LAND_WAY_STAGE = 8;

/**
 * 14b: a walk the way over the ground is walked in: the walk in legs' own (walkLegs.ts legsFit) but for the water: no reflex
 * steers the bot (a flight's walk is its own), no fight, not in the End (the void and the dragon), not in the blaze cage's work.
 */
function landWayFits(ctx: ActionContext): boolean {
  const { bot } = ctx;
  if (!bot.entity || ctx.signal.aborted || reactingOf(bot) !== null || ctx.activity?.fighting) return false;
  return String(bot.game?.dimension ?? "").replace(/^minecraft:/, "") !== "the_end" && !cagePhase(bot);
}

/** 14b: the moves of a way of `length` moves a stage walks to (every LAND_WAY_STAGE-th; none in the last half stage: the goal's). */
export function landWayStages(length: number): number[] {
  const out: number[] = [];
  for (let i = LAND_WAY_STAGE - 1; i < length - LAND_WAY_STAGE / 2; i += LAND_WAY_STAGE) out.push(i);
  return out;
}

/** 14b: along a planned way in stages by `run`, each to within 2 of a node of landWayStages, then `run` to the goal. */
async function alongTheWay(ctx: ActionContext, path: readonly PlannedNode[], goal: goals.Goal, run: RunGoal, left: () => number, what: string): Promise<number> {
  const { bot } = ctx;
  for (const i of landWayStages(path.length)) {
    throwIfAborted(ctx);
    if (goal.isEnd(bot.entity.position.floored() as never)) return 0;
    const n = path[i];
    await run(ctx, new goals.GoalNear(n.x, n.y, n.z, 2), left(), `${what}: along the way over the ground, to move ${i + 1} of ${path.length}`);
  }
  return run(ctx, goal, left(), what);
}

/**
 * The first lava bridge on a planned way (5q): the first run of steps, each straight on onto a block
 * placed level under it, whose cells lie over lava or a deadly drop (gapUnder), along x or z at one
 * height, with firm ground after it that the plan steps onto without placing. Its near shore is the
 * step before (or `start`, the bot's cell). Null when the way has none.
 */
export function firstBridge(blockAt: BlockLookup, path: readonly PlannedNode[], start: Vec3, partial = false): LavaGap | null {
  const cell = (n: { x: number; y: number; z: number }): Vec3 => new Vec3(Math.floor(n.x), Math.floor(n.y), Math.floor(n.z));
  const bridging = (n: PlannedNode, from: Vec3): boolean => {
    const c = cell(n);
    const level = n.toPlace.length === 1 && n.toPlace[0].dy === 0 && c.y === from.y && Math.abs(c.x - from.x) + Math.abs(c.z - from.z) === 1;
    return level && gapUnder(blockAt, c);
  };
  let before = start;
  let beforeNode: PlannedNode | null = null;
  for (let i = 0; i < path.length; i++) {
    const c = cell(path[i]);
    if (!bridging(path[i], before)) {
      before = c;
      beforeNode = path[i];
      continue;
    }
    const dir = c.minus(before);
    let j = i;
    while (j + 1 < path.length && bridging(path[j + 1], cell(path[j])) && cell(path[j + 1]).minus(cell(path[j])).equals(dir)) j++;
    const after = path[j + 1];
    // The near shore must be ground the world has (not the bot's cell beside a block's edge), or a
    // block the way there places itself, not over lava (the delta: the plan stepped up onto two
    // blocks of its own and bridged from the second).
    const shoreBuilt = beforeNode !== null && beforeNode.toPlace.length > 0 && !gapUnder(blockAt, before);
    if (!solidAt(blockAt, before.offset(0, -1, 0)) && !shoreBuilt) return null;
    const length = j - i + 1;
    // A plan out of time ends at its best node, out over the lava toward the goal: its last run, 3
    // long or more, is built to its end, and the way planned again from there (a bridge across the
    // lava sea toward what was seen, block by block, as a player builds it).
    // 25d2: marked `dangling` (no far side on the plan): walkWithBridges begins it only with one known (partialRunKnobs).
    if (!after) return partial && length >= 3 ? { shore: before, dir, length, span: length, far: cell(path[j]), dangling: true } : null;
    // 25d2 (the drill on z25f's sea, seaEnd25d2.itest.ts): a plan out of time that turns on the bridge (21 north, 3 west, 2
    // north, ...) and never again stands on ground the world has after this run ends out over the lava as its last run does:
    // this run is dangling too.
    const tail = partial && !path.slice(j + 1).some((n) => solidAt(blockAt, cell(n).offset(0, -1, 0))) ? { dangling: true } : {};
    // A turn on the bridge (the next step bridges another way): this run ends on its own last block,
    // and the next run starts from there (walkWithBridges plans again from it).
    const last = cell(path[j]);
    if (bridging(after, last)) return { shore: before, dir, length, span: length, far: last, ...tail };
    const far = cell(after);
    // 11t (z11c-s2's place: a plan with bridges in full, "success, 62 moves", no bridge taken from it): a run whose next step
    // is not straight on onto firm ground (a turn onto the land, a step up, a block of the plugin's own) is built to its own
    // last block, as a turn on the bridge is, and the way planned again from there.
    if (after.toPlace.length > 0 || !far.minus(last).equals(dir) || !solidAt(blockAt, far.offset(0, -1, 0))) return { shore: before, dir, length, span: length, far: last, ...tail };
    return { shore: before, dir, length, span: length, far, ...tail };
  }
  return null;
}

/**
 * The way planned with bridges allowed (nav's bridgingMovements), in the plugin's slices with the event loop let run between them;
 * searched `planMs` (11t: a walk's leg, shorter). 24b: stopped between its slices at the program's abort (`signal`; searchAbortKnobs).
 */
async function planWithBridges(bot: Bot, goal: goals.Goal, planMs = BRIDGED_PLAN_MS, signal?: AbortSignal): Promise<{ status: string; path: PlannedNode[] } | null> {
  const movements = bridgingMovements(bot);
  if (!movements) return null;
  type Planning = { getPathFromTo: (movements: unknown, start: Vec3, goal: goals.Goal, options: { timeout: number; optimizePath: boolean }) => Generator<{ result: { status: string; path: PlannedNode[] } }> };
  // The goal on ground the world has (not on a block the plan would place): a bridge ends on a far
  // shore, never out over the lava where the goal's range reaches (the fortress's bricks seen with
  // range 12 lie over the lava sea's edge).
  const onGround = Object.create(goal) as goals.Goal;
  type Node = Parameters<goals.Goal["isEnd"]>[0];
  onGround.isEnd = (node: Node) => goal.isEnd(node) && solidAt((p) => bot.blockAt(p), new Vec3(node.x, node.y - 1, node.z));
  const gen = (bot.pathfinder as unknown as Planning).getPathFromTo(movements, bot.entity.position, onGround, { timeout: planMs, optimizePath: false });
  return searchInSlices(gen, signal);
}

/**
 * 14b: the way over the ground to `goal` before the walk's own (castFind.ts tripTo: a lake seen before high above): the plan
 * with lava bridges (planWithBridges) in full with no bridge on it, walked along in stages by `run` (alongTheWay). What it
 * did, or null when there is no such plan (none in its time, or one with a bridge: goTo's walk is for that) or the walk is
 * not one for it (landWayFits). A stage's failure is thrown.
 */
export async function walkOverTheGround(ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string, run: RunGoal): Promise<string | null> {
  const { bot } = ctx;
  if (!landWayFits(ctx)) return null;
  const started = Date.now();
  const planned = await planWithBridges(bot, goal, BRIDGED_PLAN_MS, ctx.signal);
  throwIfAborted(ctx);
  const last = planned?.path[planned.path.length - 1];
  if (!planned || planned.status !== "success" || !last || firstBridge((p) => bot.blockAt(p), planned.path, bot.entity.position.floored())) return null;
  const placed = planned.path.filter((n) => n.toPlace.length > 0).length;
  const said = `${planned.path.length} moves to ${last.x},${last.y},${last.z}, ${placed} blocks set, planned in ${Date.now() - started} ms`;
  note(bot, `the way over the ground first (${said}): walked along it`);
  await alongTheWay(ctx, planned.path, goal, run, () => Math.max(5000, timeoutMs - (Date.now() - started)), what);
  return `over the ground (${said})`;
}

/** 25d2 (the file's head): a partial plan's last run is begun only with its far side known (`farSide`); off: the line (BRIDGE_PARTIAL_FAR_SIDE=off). */
export const partialRunKnobs = { farSide: (process.env.BRIDGE_PARTIAL_FAR_SIDE ?? "on").trim().toLowerCase() !== "off" };

// 25d2: walkLegs.ts read when asked (it imports this module; its crossing's cells are 20b's and 25d's).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const legs = (): typeof import("./walkLegs") => require("./walkLegs") as typeof import("./walkLegs");

/**
 * 25d2 (pure but for the lookup): why a partial plan's last run out over the lava (`gap.dangling`) is not begun: no far side known
 * straight on from its shore within the blocks `carried` less the reserve (walkLegs.ts farSideAhead, land beside past the run
 * counted), in 20b's words (farSideWords). Null: begun as before (not dangling, a far side known, or the knob off).
 */
export function danglingWhy(blockAt: BlockLookup, gap: LavaGap, carried: number, on = partialRunKnobs.farSide): string | null {
  if (!on || !gap.dangling) return null;
  const { farSideAhead, farSideWords } = legs();
  return farSideAhead(blockAt, gap.shore, gap.dir, carried - LAVA_BRIDGE_RESERVE, gap.length) ? null : farSideWords(carried);
}

/**
 * `run`, and when it finds no way (5q, the basalt delta of 5p's n4 run R198: the lava sea under
 * the whole delta, every gap between its spikes a column down to lava, which the pathfinder may
 * never bridge), the way planned with lava bridges allowed (nav's bridgingMovements): on land to
 * the first bridge's shore by `run`, across it by the lava bridge's own routine (bridgeAcross: sneak
 * held, the verdict's conditions, back to the shore on danger), then `run` again from the far shore,
 * BRIDGES_PER_WALK at most. A bridge the verdict refuses ends the walk with the first error and why.
 * 11t: a walk that went in legs (walkLegs.ts; its error says `legs`) planned its legs with bridges already: its error is
 * the walk's. `leg`: a walk's leg (walkLegs.ts): the plan searched `planMs`, no bridge longer than `maxBlocks`.
 * 14b: in a program's walk (landWayFits), a plan in full with no bridge on it is walked along in stages (landWayKnobs), not thrown away.
 * 25d2: a plan out of time's last run out over the lava is begun only with its far side known (danglingWhy), else refused so.
 */
export async function walkWithBridges(ctx: ActionContext, goal: goals.Goal, timeoutMs: number, what: string, run: RunGoal, landTried?: ActionError, leg?: { planMs: number; maxBlocks: number }): Promise<number> {
  const { bot } = ctx;
  const started = Date.now();
  const left = (): number => Math.max(5000, timeoutMs - (Date.now() - started));
  for (let bridges = 0; ; bridges++) {
    let unreachable: ActionError;
    // The land way already tried by the caller (5t: goTo tries the boat between the land and the bridges): straight to the plan with bridges.
    if (bridges === 0 && landTried) {
      if ((landTried.data as { legs?: unknown } | undefined)?.legs) throw landTried;
      unreachable = landTried;
    } else {
      try {
        return await run(ctx, goal, left(), what);
      } catch (error) {
        if (!(error instanceof ActionError) || error.code !== "unreachable" || bridges >= BRIDGES_PER_WALK || !bot.entity || Date.now() - started > timeoutMs - 10000) throw error;
        if ((error.data as { legs?: unknown } | undefined)?.legs) throw error;
        unreachable = error;
      }
    }
    throwIfAborted(ctx);
    const planned = await planWithBridges(bot, goal, leg?.planMs, ctx.signal);
    throwIfAborted(ctx);
    const blockAt: BlockLookup = (p) => bot.blockAt(p);
    const gap = planned && planned.status !== "noPath" ? firstBridge(blockAt, planned.path, bot.entity.position.floored(), planned.status === "timeout") : null;
    if (!gap) {
      // A plan out of time that gets clearly nearer on land (its best node by the goal's own
      // measure): walked to its end, and planned again from there, as stagedGoto walks a plan out
      // of time (in the delta the second bridge came so, from 20 nearer).
      const end = planned?.status === "timeout" ? planned.path[planned.path.length - 1] : undefined;
      const h = (n: { x: number; y: number; z: number }): number => goal.heuristic(new Vec3(Math.floor(n.x), Math.floor(n.y), Math.floor(n.z)) as never);
      if (end && end.toPlace.length === 0 && h(bot.entity.position.floored()) - h(end) >= 8) {
        note(bot, `no way on land to the goal yet: on land to (${end.x}, ${end.y}, ${end.z}), ${Math.round(h(bot.entity.position.floored()) - h(end))} nearer, then planned again`);
        try {
          await run(ctx, new goals.GoalNear(end.x, end.y, end.z, 1), Math.min(left(), 45000), `${what}: nearer on land`);
        } catch (error) {
          if (!(error instanceof ActionError) || error.code === "aborted") throw error;
          throw unreachable;
        }
        continue;
      }
      const last = planned?.path[planned.path.length - 1];
      const placing = planned?.path.filter((n) => n.toPlace.length > 0).map((n) => `${n.x},${n.y},${n.z}${gapUnder(blockAt, new Vec3(n.x, n.y, n.z)) ? " over lava" : ""}`) ?? [];
      // 14b: a way in full with no bridge on it, in a program's walk: walked along (landWayKnobs).
      if (landWayKnobs.walk && planned?.status === "success" && last && landWayFits(ctx)) {
        note(bot, `no way on land in the walk's own plan, one over the ground with no lava bridge (${planned.path.length} moves to ${last.x},${last.y},${last.z}${placing.length ? `; ${placing.length} blocks set, at ${placing.slice(0, 6).join(" / ")}` : ""}): walked along it`);
        return await alongTheWay(ctx, planned.path, goal, run, left, what);
      }
      note(bot, `no way on land, and none with a lava bridge either (${planned?.status ?? "no plan"}${last ? `, ${planned!.path.length} moves to ${last.x},${last.y},${last.z}, ${Math.round(h(bot.entity.position.floored()) - h(last))} nearer` : ""}${placing.length ? `; placing at ${placing.slice(0, 6).join(" / ")}` : ""})`);
      throw unreachable;
    }
    // 25d2 (partialRunKnobs.farSide): the plan's last run out over the lava only toward a far side known within the blocks.
    const dangling = danglingWhy(blockAt, gap, bridgeBlocks(bot).count);
    const verdict: Verdict = leg && gap.length > leg.maxBlocks ? { ok: false, why: `a bridge of ${gap.length}, over the leg's ${leg.maxBlocks} blocks` } : dangling ? { ok: false, why: dangling } : lavaBridgeVerdict(bot, gap.length);
    if (!verdict.ok) {
      note(bot, `the way goes over a lava bridge of ${gap.length} from (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z}), not now: ${verdict.why}`);
      throw new ActionError("unreachable", `${unreachable.message}; the way on goes over a lava bridge of ${gap.length} from (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z}), not now: ${verdict.why}`, { ...(unreachable.data as object), bridgeFrom: { x: gap.shore.x, y: gap.shore.y, z: gap.shore.z }, why: verdict.why });
    }
    note(bot, `no way on land: the way with a lava bridge of ${gap.length} from (${gap.shore.x}, ${gap.shore.y}, ${gap.shore.z}) along (${gap.dir.x}, ${gap.dir.z}) (${planned!.status}, ${planned!.path.length} moves)`);
    const feet = bot.entity.position.floored();
    if (!feet.equals(gap.shore)) await run(ctx, new goals.GoalBlock(gap.shore.x, gap.shore.y, gap.shore.z), Math.min(left(), 60000), `${what}: to the lava's shore`);
    await bridgeAcross(ctx, gap);
  }
}

/**
 * mc.bridge: across the lava gap on the straight way toward `target` (to its far shore), by the
 * same rules and guard as goTo's bridge. Refuses with the reason when it is not safe.
 */
export async function bridgeTo(ctx: ActionContext, target: Vec3Like | { x: number; z: number }, run: RunGoal): Promise<{ bridged: number; length: number; from: Vec3Like; to: Vec3Like }> {
  const { bot } = ctx;
  const feet = bot.entity.position.floored();
  const gap = lavaGapOnTheWay((p) => bot.blockAt(p), feet, { x: target.x, y: feet.y, z: target.z });
  if (!gap) throw new ActionError("not_found", `no lava gap to bridge on the straight way toward (${Math.round(target.x)}, ${Math.round(target.z)}) at the feet's level within 48 (a bridge goes along x or z, a block above the lava at least, ${LAVA_BRIDGE_MAX} at most)`);
  const verdict = lavaBridgeVerdict(bot, gap.length);
  if (!verdict.ok) throw new ActionError("failed", `no bridge over the lava now: ${verdict.why}`, { length: gap.length });
  await run(ctx, new goals.GoalBlock(gap.shore.x, gap.shore.y, gap.shore.z), 60000, "to the lava's shore");
  const bridged = await bridgeAcross(ctx, gap);
  await sleep(ctx, 50);
  const p = bot.entity.position;
  return { bridged, length: gap.length, from: { x: gap.shore.x, y: gap.shore.y, z: gap.shore.z }, to: { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10, z: Math.round(p.z * 10) / 10 } };
}
