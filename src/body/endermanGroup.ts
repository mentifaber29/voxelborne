// Round 10u, the death of z10m-s7 (2026-11-26, the line f0f14a4, server 7, 179.2 min, "slain by Enderman" at (1363, 53, 1714),
// docs/phases/10u.md): in a warped forest's pearl hunt with 7 pearls of 12, iron armour and a golden helmet with one use left, a
// stone sword, a shield. Three endermen angry at the bot at once (the hunt had made them so: endermen.ts 10u), on a slope over a
// drop: the defend reflex at the first was cut at health 13 for the group (5r: two that strike, the need 2 under 14), the
// model's wait, then the group's flight found no way off the slope ("a pocket of 299 cells shut in all round") and its walls
// none to close (twisting vines in two sides' cells): 8 blows in 10 s, dead. A flight from endermen gets nowhere in vanilla
// (they teleport to whoever runs and are faster), walls round the feet keep none off (an enderman's eyes at 2.55 see over a
// wall two high from the corner cells, and its blow reaches across them).
//
// What keeps endermen off in vanilla: a block over the head. An enderman is 2.9 tall and cannot step under a roof two over
// the floor; its blow needs its box widened by 0.83 to touch the player's and its eyes to see the player's
// (eyes to eyes). From the same floor beside a cell whose roof is two over it, the line from its
// eyes (2.55 up) down to the bot's (1.62 up) crosses into the bot's column at 2.55 - 0.93 * dE / (dE + dB) (dE its middle off
// the column's side, dB the bot's eyes in from it): through the roof wherever its blow reaches (dE + dB <= 1.43) when the bot
// stands at the cell's back (dB 0.7); at the front (dB 0.4) an enderman 0.7 back still sees in (the plain probe: four blows).
// Measured (this round's server test, the roof probe): an angry enderman 0.8 off a bot under such a roof, 15 s: no swing, no
// blow; the same in the open: 14 blows, dead. And the bot strikes it from there (its legs and body are in sight below the
// roof), its eyes never in the bot's (no stare: the game asks the player's sight of its eyes first).
//
// So (the owner to confirm, docs/phases/10u.md; endermanGroupKnobs.answer):
// - "nook" (the default): two or more angry endermen known within ENDERMAN_GROUP_NEAR (the vanilla profile's knowledge: in
//   sight, heard, its hit) in the overworld or the Nether: a cell with a solid roof two over its floor (no block an enderman
//   takes), the cheapest of the bot's own cell under a roof, a cell beside dug into a wall with rock over it, or a shaft dug 1
//   to 4 down and a cell beside its bottom (nookPlan, pure); the bot in it, the endermen struck as they come to its mouth (the sword at its cooldown, the
//   shield up between), a meal when nothing is in reach; held while one is known near, at most NOOK_HOLD_MS; the pearls picked
//   up after when none is about; out of a shaft by a pillar up it again. None to be had (no ground the pickaxe digs quickly,
//   lava or water by it): the group's flight as before.
// - "fight": the defend reflex not cut for an enderman group (readDanger: every member an enderman, at most ENDERMAN_FIGHT_MOST
//   near, no shooter, armed for them with a shield): one at a time by the shield rule (endermanFight.ts).
// - "flee": the line's answer (the group's flight, its walls).
//
// Round 12l, the death of z11i-s5 (2026-11-27, snap-1a286af, server 5, 83.6 min, "slain by Enderman" at (-2225, 62, 633),
// docs/phases/12l.md): full iron with the golden helmet, an iron sword, the shield at 0.97; two angry endermen 4 and 15 off.
// The nook began three times with the nearest 3.9, 1.5 and 1.1 off, each "a shaft 4 down and a cell beside its bottom (6
// dug)", each pushed off its first dig by their blows; the defend reflex that would have fought was cut for the group the
// whole 9 s: 20 to 0 in 8.4 s, no blow struck back. The owner's word (2026-11-27): measure how many the bot beats
// at once in full gear with a shield and set the count by it; up to it, fight; the nook only without gear (from two) or above
// the count, and only with the time to dig it; none once they are near, whatever the count; a nook that failed not again in
// the same encounter; three or more at once is rare, a death there accepted. So the answer is endermanGroupAnswer's (pure):
// - "auto" (the default): full gear (plainCrowd.ts fullKit: an iron or better sword, 15 armour points not worn out, a
//   shield) and at most `fightMost` (ENDERMAN_FIGHT_MOST, the measure's) angry: "fight"; else the nook when one is to be had,
//   none has failed in this encounter, and its digs (nookSeconds) end before the nearest angry one is at the bot
//   (endermanEtaSeconds: its walk at ENDERMAN_RUN_BPS); else full gear "fight", without it the line's group rules ("flee").
// - "nook", "fight", "flee": 10u's knobs for the server tests (the nook from two whatever the time; the fight when armed by
//   10u's rule, up to `fightMost`; the line's flight).
import type { Bot } from "mineflayer";
import type { Block } from "prismarine-block";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { pickTool } from "./blocks";
import { careGearOf } from "./caution";
import { chooseWeapon } from "./combat";
import { guarded, sleep, waitFor, type ActionContext } from "./context";
import { endermanKnown, mustDropsNear, mustWords, pickUpMustDrops } from "./endermanFight";
import { chooseFood, eat } from "./food";
import { angryForBody } from "./gaze";
import { equipUnlocked } from "./items";
import { stopNavigation } from "./nav";
import { pillar } from "./pillar";
import { KIT_SWORDS } from "./plainCrowd";
import { readyShield, shieldInOffHand, strike } from "./shield";
import { isDead, provoke, recentHits } from "./threats";
import { whileSafe } from "./tidy";
import { entityInReach } from "./vanilla";

/**
 * Angry endermen known this near make the group: within 16 an angry one walks to its target (beyond it teleports toward it),
 * a sprint's 2 to 3 s, about the nook's digs on open ground (5 cells: the plain probe took 3 blows in them with the trigger at
 * 12, the endermen at the bot already).
 */
export const ENDERMAN_GROUP_NEAR = 16;
/**
 * 12l: in full gear up to this many angry endermen at once are fought one at a time by the shield rule. The measure
 * (docs/phases/12l.md 5: 1 to 4 angry at a bot in z11i-s5's kit, full iron with the golden helmet, an iron sword, a shield;
 * the nook off; 4 reps each at z11i-s5's place and on a flat forest floor): one 8 of 8 alive (the lowest 17.8), two 8 of 8
 * alive (the lowest 15.3 to 17.8, both killed in 15 to 19 s); three 3 of 8 dead (the five alive down to 1.5 to 12.7), four 7 of
 * 8 dead. The owner's "2 easily, perhaps 3": 2.
 */
export const ENDERMAN_FIGHT_MOST = 2;
/**
 * 12l: an angry enderman's walk at its target, blocks a second (the drill on z11i-s5's place: 16.8 to 2.1 off in 1.6 s once it
 * moved, 9.3 a second; the game's 0.3 with its 0.15 attack boost against a player's walk of 0.1 at 4.3 a second).
 */
export const ENDERMAN_RUN_BPS = 9;
/** 12l: this near it is at the bot (its blow: its box widened 0.83 across touches the player's). */
export const ENDERMAN_AT_BOT = 2;
/** 12l: a dig of the nook's beyond the block's own dig time (the tool, the look, the server's break, the fall): 10u's shaft of 6 in 3.2 s. */
export const NOOK_DIG_EXTRA_S = 0.4;
/** 12l: the step into the cell beside (stepInto). */
export const NOOK_STEP_S = 0.5;
/** 12l: an encounter ends once no angry enderman has been known within ENDERMAN_GROUP_NEAR for this long (the failed nook's mark goes with it). */
export const ENCOUNTER_QUIET_MS = 15_000;

// Round 15c, the death of z15f-s6 (2026-11-30, the line 20e3637f, server 6, 120.8 min, "slain by Enderman" at (-2179, 62, 625) in a
// warped forest, docs/phases/15c.md): 15a's golden boots (the bug, 15b's) left 14 armour points, under the full kit's 15; two
// angry endermen, the defend at one while the other struck its back, cut at 10.5 for the group's flight, dead 5 s later. The
// owner's word of 2026-12-01 (translated): "the rule that under 15 armour does not count as fully equipped seems not
// optimal to me, above all against a fight with endermen he should be able to fight them well with one armour piece less too;
// besides, endermen always catch you anyway, running away brings nothing, rather build in then and fight from there." So:
// - the fight with up to `fightMost` angry endermen asks one armour piece less (endermanKit, ENDERMAN_KIT_ARMOUR 13: full iron
//   without the boots or the helmet); KIT_ARMOUR (15) stays for every other fight. Measured: two angry, 13 points, the iron
//   sword and the shield, 14 of 14 alive (the lowest 12.5 to 20), both killed in 16 to 20 s; 12l's 15 points 8 of 8 (15.3).
// - never the group's flight from endermen (`otherwise`, "byArms"): up to `fightMost` and armed (10u's: a stone or better sword,
//   10 armour points, a shield in the off hand) the fight where it stands, the nook only with the time to dig it (12l's rule);
//   not armed, or more than `fightMost`, the nook whatever the time. A nook that failed, or none to be had: the fight. Measured
//   (docs/phases/15c.md section 6), two angry at full health: armed below the kit (11 points and the shield) the fight 10 of 10
//   alive, the line 2 of 8 dead (its flight once under 14), the nook begun near 3 of 10, a climb 3 of 5; at health 12 all lose
//   (the fight 7 of 8 dead, the line 4 of 5, the nook 4 of 8). Not armed (the sword only) all lose too: the line 9 of 9 dead,
//   the fight 8 of 9, the nook 7 of 9, a climb 5 of 8. Three angry: 10u's measure, the nook at once 0 of 8 dead, the fight one at
//   a time 7 of 8, the flight 7 of 8.

/** 15c: the armour points the fight with up to `fightMost` angry endermen asks: the full kit's 15 less one piece (2 points). */
export const ENDERMAN_KIT_ARMOUR = 13;

/**
 * 15c: where the fight's answer is not (less than the kit, or more than `fightMost`), the answer instead of the group's flight:
 * "flee" (the line: the nook with time, else the group's rules), "fight" (the nook with time, else the fight where it stands),
 * "nook" (the nook whatever the time, else the fight), "byArms" (the default: armed and up to `fightMost` "fight", else "nook").
 */
export type EndermanOtherwise = "flee" | "fight" | "nook" | "byArms";

/**
 * 12l: the group's answer (endermanGroupAnswer): "auto" (default: by the gear, the count and the time to dig), or 10u's knobs
 * "nook", "fight", "flee" for the server tests; `fightMost` the most angry endermen fought at once in full gear.
 * 15c: `kitArmour` the armour points the fight asks (ENDERMAN_KIT_ARMOUR; the line's 15); `otherwise` (EndermanOtherwise; the
 * line's "flee").
 */
export const endermanGroupKnobs: { answer: "auto" | "nook" | "fight" | "flee"; fightMost: number; kitArmour: number; otherwise: EndermanOtherwise } = { answer: "auto", fightMost: ENDERMAN_FIGHT_MOST, kitArmour: ENDERMAN_KIT_ARMOUR, otherwise: "byArms" };

/**
 * 15c: the gear the fight with angry endermen asks (pure; careGearOf's read): an iron or better sword, a shield carried,
 * `kitArmour` armour points not worn out (ENDERMAN_KIT_ARMOUR: one piece less than the full kit's 15).
 */
export function endermanKit(gear: { weapon: string | null; armour: number; shield: boolean }, kitArmour = endermanGroupKnobs.kitArmour): boolean {
  return gear.weapon !== null && KIT_SWORDS.has(gear.weapon) && gear.shield && gear.armour >= kitArmour;
}
/** The nook's hold at most. */
export const NOOK_HOLD_MS = 45_000;
/** The hold ends once no angry enderman is known within NOOK_CLEAR for this long. */
export const NOOK_QUIET_MS = 4000;
export const NOOK_CLEAR = 16;
/**
 * A shaft at most this deep: a warped forest's open floor is one layer of nylium over netherrack, and nylium is no roof (an
 * enderman takes it: ENDERMAN_TAKES); four down, the cell beside its bottom has netherrack two layers under the nylium over it.
 */
export const NOOK_MAX_DOWN = 4;
/**
 * The blocks an enderman picks up (1.21.11's block tag enderman_holdable): no roof nor wall of a nook (the
 * plain A/B's fourth nook rep: its nylium roof taken 6 s in, then 8 blows in 11 s, dead).
 */
export const ENDERMAN_TAKES: ReadonlySet<string> = new Set(["dirt", "grass_block", "podzol", "coarse_dirt", "mycelium", "rooted_dirt", "moss_block", "pale_moss_block", "mud", "muddy_mangrove_roots", "sand", "red_sand", "gravel", "brown_mushroom", "red_mushroom", "tnt", "cactus", "clay", "pumpkin", "carved_pumpkin", "melon", "crimson_fungus", "crimson_nylium", "crimson_roots", "warped_fungus", "warped_nylium", "warped_roots", "cactus_flower"]);
/** Blocks the pickaxe digs quickly enough under blows (hardness at most this: netherrack and nylium 0.4, stone 1.5). */
export const NOOK_HARDNESS = 1.5;
/** The sword's own pause between blows (attack speed 1.6). */
const STRIKE_MS = 650;

type Cell = { name: string; boundingBox: string; hardness?: number | null } | null | undefined;
export type NookLookup = (x: number, y: number, z: number) => Cell;

const FALLS = /^(sand|red_sand|gravel|suspicious_sand|suspicious_gravel|.*_concrete_powder|anvil|chipped_anvil|damaged_anvil|dragon_egg|pointed_dripstone)$/;
const LIQUID = new Set(["water", "lava", "bubble_column"]);
const HAZARD = new Set(["lava", "fire", "soul_fire", "powder_snow", "sweet_berry_bush", "cobweb", "magma_block", "campfire", "soul_campfire"]);
const SIDES: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const AROUND: ReadonlyArray<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export interface NookPlan {
  /** The nook's floor cell: the bot's feet there. */
  stand: Vec3Like;
  /** How far down the shaft goes first (0: none), and the side (0, 0: the bot's own cell). */
  down: number;
  dx: number;
  dz: number;
  /** The cells to dig, in order: the shaft's (top first), then the nook's head and feet. */
  digs: Vec3Like[];
  why: string;
}

/**
 * The cheapest nook from `feet` (pure): a cell whose roof (two over its floor) is a solid block that does not fall, its feet and
 * head cells open or quick to dig, its floor solid, no liquid by any cell dug, and round it (the 8 cells at its level) a wall or
 * a floor at its own level (an enderman a step lower sees under the roof). The bot's own cell first, then a cell beside, then a
 * shaft 1 to NOOK_MAX_DOWN down and a cell beside its bottom; the fewest digs.
 */
export function nookPlan(lookup: NookLookup, feet: Vec3Like): NookPlan | null {
  const at = (x: number, y: number, z: number): Cell => lookup(x, y, z);
  const solid = (c: Cell): boolean => !!c && c.boundingBox === "block" && !LIQUID.has(c.name);
  const open = (c: Cell): boolean => !!c && c.boundingBox === "empty" && !LIQUID.has(c.name) && !HAZARD.has(c.name);
  const quick = (c: Cell): boolean => solid(c) && !FALLS.test(c!.name) && !HAZARD.has(c!.name) && c!.hardness !== null && c!.hardness !== undefined && c!.hardness >= 0 && c!.hardness <= NOOK_HARDNESS;
  // Not one that falls, nor one an enderman takes (ENDERMAN_TAKES).
  const kept = (c: Cell): boolean => solid(c) && !ENDERMAN_TAKES.has(c!.name);
  const roofOk = (c: Cell): boolean => kept(c) && !FALLS.test(c!.name);
  const floorOk = (c: Cell): boolean => solid(c) && !HAZARD.has(c!.name);
  const wet = (x: number, y: number, z: number): boolean => [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => LIQUID.has(at(x + a, y + b, z + c)?.name ?? ""));
  /** Round the nook at its level: a wall (its feet or head cell solid) or a floor at its own level, nothing lower beside. */
  const enclosedLevel = (x: number, y: number, z: number, shaft: { x: number; z: number } | null): boolean =>
    AROUND.every(([dx, dz]) => {
      const nx = x + dx;
      const nz = z + dz;
      if (shaft && nx === shaft.x && nz === shaft.z) return true;
      return kept(at(nx, y, nz)) || kept(at(nx, y + 1, nz)) || solid(at(nx, y - 1, nz));
    });
  const plans: NookPlan[] = [];
  // The bot's own cell under a roof already.
  if (roofOk(at(feet.x, feet.y + 2, feet.z)) && enclosedLevel(feet.x, feet.y, feet.z, null)) plans.push({ stand: { ...feet }, down: 0, dx: 0, dz: 0, digs: [], why: "under a roof where it stands" });
  for (let down = 0; down <= NOOK_MAX_DOWN; down++) {
    // The shaft: the cells under the feet, quick to dig, no liquid by them, a floor under its bottom.
    const shaft: Vec3Like[] = [];
    let shaftOk = true;
    for (let k = 1; k <= down; k++) {
      const c = { x: feet.x, y: feet.y - k, z: feet.z };
      if (!quick(at(c.x, c.y, c.z)) || wet(c.x, c.y, c.z)) {
        shaftOk = false;
        break;
      }
      shaft.push(c);
    }
    if (!shaftOk) break;
    const fy = feet.y - down;
    if (down > 0 && !floorOk(at(feet.x, fy - 1, feet.z))) continue;
    for (const [dx, dz] of SIDES) {
      const sx = feet.x + dx;
      const sz = feet.z + dz;
      const cells = [{ x: sx, y: fy + 1, z: sz }, { x: sx, y: fy, z: sz }];
      if (!cells.every((c) => open(at(c.x, c.y, c.z)) || (quick(at(c.x, c.y, c.z)) && !wet(c.x, c.y, c.z)))) continue;
      if (!roofOk(at(sx, fy + 2, sz)) || !floorOk(at(sx, fy - 1, sz))) continue;
      if (!enclosedLevel(sx, fy, sz, { x: feet.x, z: feet.z })) continue;
      // The shaft's bottom (the mouth) at the nook's level: a floor there (checked), and from a shaft nothing lower beside it.
      const digs = [...shaft, ...cells.filter((c) => solid(at(c.x, c.y, c.z)))];
      plans.push({ stand: { x: sx, y: fy, z: sz }, down, dx, dz, digs, why: down === 0 ? `a cell beside dug into the rock (${digs.length} dug)` : `a shaft ${down} down and a cell beside its bottom (${digs.length} dug)` });
    }
  }
  plans.sort((a, b) => a.digs.length - b.digs.length || a.down - b.down);
  return plans[0] ?? null;
}

/** The world's cells for nookPlan (hardness from the game's data). */
export function nookLookupOf(bot: Bot): NookLookup {
  return (x, y, z) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, boundingBox: b.boundingBox, hardness: (b as unknown as { hardness?: number | null }).hardness ?? null } : null;
  };
}

/**
 * The angry endermen the profile knows of within `range` (angry: the game's flag, or provoked by the bot), nearest first. 28a2
 * (gaze.ts angryForBody): angry at the bot (z28e's count of 3 held: #35310 was angry at the bot by the world's save).
 */
export function angryEndermenKnown(bot: Bot, range = ENDERMAN_GROUP_NEAR): Entity[] {
  if (!bot.entity) return [];
  const here = bot.entity.position;
  return Object.values(bot.entities)
    .filter((e) => e.name === "enderman" && e.position && !isDead(bot, e) && e.position.distanceTo(here) <= range && angryForBody(bot, e) && endermanKnown(bot, e))
    .sort((a, b) => a.position.distanceTo(here) - b.position.distanceTo(here));
}

/**
 * 13i (z11z-s3, 166 to 174 min: two angry endermen 10 and 13 off that did not come, the bot in full gear; the hunt's fight at
 * the one in view stopped again and again for the other's anger, then held "2 angry endermen known about: no walk on" for
 * minutes): in full gear (fullKit) the angry endermen known within `range` are two up to `fightMost` (12l's measure: two fought
 * one at a time, 8 of 8 alive): the pair, nearest first, the hunt's to fight one at a time (the other's anger no stop); else
 * null. Not under 10u's knobs "nook" and "flee" (the server tests' arms).
 */
export function angryPairInGear(bot: Bot, range = 32, fought?: number): Entity[] | null {
  if (endermanGroupKnobs.answer === "nook" || endermanGroupKnobs.answer === "flee" || !bot.entity) return null;
  const angry = angryEndermenKnown(bot, range);
  // `fought`: the one under the fight counts whether the eyes have it this moment or not (the drill: out of view a moment on
  // the walk to it, the pair read as one and the other's anger stopped the fight).
  const target = fought !== undefined ? bot.entities[fought] : undefined;
  const extra = target && !isDead(bot, target) && !angry.some((e) => e.id === fought) && angryForBody(bot, target) ? 1 : 0;
  const count = angry.length + extra;
  if (count < 2 || count > endermanGroupKnobs.fightMost) return null;
  return endermanKit(careGearOf(bot)) ? angry : null;
}

/** In the overworld or the Nether (the End's endermen are the End pack's). */
export function endermanGroupHere(bot: Bot): boolean {
  const dim = String(bot.game?.dimension ?? "").replace(/^minecraft:/, "");
  return dim === "overworld" || dim === "the_nether" || dim === "nether";
}

/**
 * "fight" (pure, for readDanger): the group's answer is the fight (endermanGroupAnswer, `fight`), every member of the group an
 * enderman, no shooter.
 */
export function endermanGroupFights(members: readonly string[], shooters: number, fight: boolean): boolean {
  return fight && shooters === 0 && members.length > 0 && members.every((n) => n === "enderman");
}

export type EndermanGroupAnswer = "fight" | "nook" | "flee";

/** 12l: what the group's answer reads (pure input of endermanGroupAnswer). */
export interface EndermanGroupRead {
  /** Angry endermen known within ENDERMAN_GROUP_NEAR, and the nearest's distance. */
  angry: number;
  nearest: number;
  /** 15c endermanKit (12l: plainCrowd.ts fullKit): an iron or better sword, the kit's armour points not worn out, a shield. */
  fullGear: boolean;
  /** 10u's "fight" knob's: a stone or better sword, 10 armour points, a shield in the off hand. */
  armed: boolean;
  /** The nook to be had from where the bot stands (nookPlan; null: none, or not here: water, a boat, walled in) and its seconds (nookSeconds). */
  nook: { why: string; seconds: number } | null;
  /** A nook failed in this encounter already. */
  failed: boolean;
}

/** 12l: the seconds before an angry enderman this far is at the bot (pure): its walk at ENDERMAN_RUN_BPS to ENDERMAN_AT_BOT. */
export function endermanEtaSeconds(distance: number): number {
  return Math.max(0, distance - ENDERMAN_AT_BOT) / ENDERMAN_RUN_BPS;
}

/**
 * 12l: the seconds the nook takes (pure): each dig its block's own time (`digMs`, with the best tool carried) and
 * NOOK_DIG_EXTRA_S, the step into a cell beside NOOK_STEP_S; a nook where the bot stands with nothing to dig: none.
 */
export function nookSeconds(plan: Pick<NookPlan, "digs" | "dx" | "dz">, digMs: (c: Vec3Like) => number): number {
  let s = 0;
  for (const c of plan.digs) s += Math.max(0, digMs(c)) / 1000 + NOOK_DIG_EXTRA_S;
  if (plan.dx !== 0 || plan.dz !== 0) s += NOOK_STEP_S;
  return Math.round(s * 100) / 100;
}

const s1 = (v: number): number => Math.round(v * 10) / 10;

/**
 * 12l, the owner's word (the file's head): the answer to two or more angry endermen known near (pure); null under two.
 * "auto": full gear and at most `fightMost` of them: the fight; else the nook when one is to be had, none failed in this
 * encounter, and its digs end before the nearest is at the bot; else the fight in full gear, the line's group rules without.
 */
export function endermanGroupAnswer(read: EndermanGroupRead, knobs: { answer: string; fightMost: number; otherwise?: EndermanOtherwise } = endermanGroupKnobs): { answer: EndermanGroupAnswer; why: string } | null {
  if (read.angry < 2) return null;
  const count = `${read.angry} angry endermen within ${ENDERMAN_GROUP_NEAR} (nearest ${s1(read.nearest)})`;
  if (knobs.answer === "flee") return { answer: "flee", why: `${count}: the group's rules` };
  if (knobs.answer === "fight") return read.armed && read.angry <= knobs.fightMost ? { answer: "fight", why: `${count}: fought one at a time` } : { answer: "flee", why: `${count}: not armed for them or more than ${knobs.fightMost}` };
  if (knobs.answer === "nook") return read.nook ? { answer: "nook", why: `${count}: ${read.nook.why}` } : { answer: "flee", why: `${count}: no nook to be had` };
  if (read.fullGear && read.angry <= knobs.fightMost) return { answer: "fight", why: `${count}, full gear: fought one at a time by the shield rule (up to ${knobs.fightMost})` };
  const gear = read.fullGear ? `more than ${knobs.fightMost} in full gear` : "not in full gear";
  const eta = endermanEtaSeconds(read.nearest);
  // 15c (the owner's word: running away brings nothing, rather build in and fight from there): never the group's flight.
  const otherwise = knobs.otherwise ?? "flee";
  if (otherwise !== "flee") {
    const anyTime = otherwise === "nook" || (otherwise === "byArms" && (!read.armed || read.angry > knobs.fightMost));
    if (anyTime && read.nook && !read.failed) return { answer: "nook", why: `${count}, ${gear}${read.armed ? "" : ", not armed (a shield, 10 armour points)"}: ${read.nook.why} (${read.nook.seconds} s of digs, the nearest at the bot in ${s1(eta)} s)` };
    if (read.nook && !read.failed && read.nook.seconds <= eta) return { answer: "nook", why: `${count}, ${gear}: ${read.nook.why}, ${read.nook.seconds} s of digs before the nearest is at the bot (${s1(eta)} s)` };
    const none = read.failed ? "a nook failed already in this encounter" : !read.nook ? "no nook to be had" : `no time for the nook (${read.nook.seconds} s of digs, the nearest at the bot in ${s1(eta)} s)`;
    return { answer: "fight", why: `${count}, ${gear}, ${none}: fought where it stands (no flight from endermen)` };
  }
  if (read.nook && !read.failed && read.nook.seconds <= eta) return { answer: "nook", why: `${count}, ${gear}: ${read.nook.why}, ${read.nook.seconds} s of digs before the nearest is at the bot (${s1(eta)} s)` };
  const none = read.failed ? "a nook failed already in this encounter" : !read.nook ? "no nook to be had" : `no time for the nook (${read.nook.seconds} s of digs, the nearest at the bot in ${s1(eta)} s)`;
  return read.fullGear ? { answer: "fight", why: `${count}, ${gear}, ${none}: fought one at a time by the shield rule` } : { answer: "flee", why: `${count}, ${gear}, ${none}: the group's rules` };
}

/**
 * 12l: whether a nook could be the answer at all (pure): it would be with one to be had at once (no digs). False: full gear up to
 * the count, a nook failed in this encounter, the knobs' flight and fight; then no plan is read.
 */
export function nookMayAnswer(read: Omit<EndermanGroupRead, "nook">, knobs: { answer: string; fightMost: number } = endermanGroupKnobs): boolean {
  return endermanGroupAnswer({ ...read, nook: { why: "", seconds: 0 } }, knobs)?.answer === "nook";
}

/** 12l: a nook's outcome (nookAgainst's words) that did not get the bot into it. */
export function nookFailed(outcome: string): boolean {
  return outcome.startsWith("the nook not made") || outcome.includes("the step into it failed");
}

/**
 * 12l: the ms to dig the block at `c` with the best tool carried for it (breath.ts's way); 0 when it is open. 19c: `quickest`, with
 * the quickest that harvests it (quickestTool).
 */
export function nookDigMs(bot: Bot, c: Vec3Like, quickest = false): number {
  const block = bot.blockAt(new Vec3(c.x, c.y, c.z)) as Block | null;
  if (!block || block.boundingBox !== "block") return 0;
  let tool: string | null = null;
  try {
    tool = quickest ? quickestTool(bot, block) : pickTool(bot, block, true);
  } catch {
    tool = null;
  }
  const item = tool ? bot.inventory.items().find((i) => i.name === tool) : undefined;
  return block.digTime(item?.type ?? null, false, false, false, [], bot.entity.effects);
}

/** 12l: an enderman's blow on the bot since `t0` (the nook's digs cannot follow its push: z11i-s5's three nooks). */
export function enderBlowSince(bot: Bot, t0: number, now = Date.now()): string | null {
  const hit = recentHits(bot, now - t0 + 1, now).find((h) => h.name === "enderman");
  return hit ? `an enderman's blow ${s1((hit.t - t0) / 1000)} s into the digs: they are at the bot` : null;
}

function note(bot: Bot, what: string): void {
  try {
    (bot as unknown as { emit(event: string, data: unknown): void }).emit("nook", what);
  } catch {
    // a listener's trouble is not the nook's
  }
}

/**
 * 19c (caveFlight.ts, the dig into the wall under zombies' blows): the carried tool that digs `block` soonest and harvests it,
 * pickTool's choice where none is quicker than the hand. pickTool spares the precious tiers (7p, 5s: the wooden or stone pickaxe
 * on stone, the iron one kept): z19c-s3's place, the nook's two stone blocks with the wooden pickaxe 3.1 s under two zombies,
 * with the iron one 0.6 to 0.8 s.
 */
export function quickestTool(bot: Bot, block: Block): string | null {
  const effects = bot.entity.effects;
  const ms = (type: number | null): number => block.digTime(type, false, false, false, [], effects);
  let best: { name: string; ms: number } | null = null;
  for (const item of bot.inventory.items()) {
    if (block.harvestTools && !block.canHarvest(item.type)) continue;
    const t = ms(item.type);
    if (!best || t < best.ms) best = { name: item.name, ms: t };
  }
  return best && best.ms < ms(null) ? best.name : pickTool(bot, block, true);
}

/** One cell dug as a player digs it (the tool for it, a look at it, the dig), waited for till it is open. 19c: `quickest`, quickestTool's tool. */
async function digCell(ctx: ActionContext, c: Vec3Like, quickest = false): Promise<void> {
  const { bot } = ctx;
  const p = new Vec3(c.x, c.y, c.z);
  const block = bot.blockAt(p);
  if (!block || block.boundingBox !== "block") return;
  const tool = quickest ? quickestTool(bot, block) : pickTool(bot, block, true);
  if (tool) await equipUnlocked(ctx, tool);
  if (bot.usingHeldItem) bot.deactivateItem();
  await bot.lookAt(p.offset(0.5, 0.5, 0.5), true);
  await guarded(ctx, bot.dig(block, true), { timeoutMs: bot.digTime(block) + 3000, cancel: () => bot.stopDigging(), what: `digging the ${block.name} for the nook` });
  await waitFor(ctx, () => bot.blockAt(p)?.boundingBox !== "block", 600, 25);
}

/**
 * Into the cell beside (the nook) on foot, to its back (`back`: the side away from the mouth, dx/dz): a look there at the
 * eyes' height (not at a mob), forward, at most 1.5 s. The back matters: the line from an enderman's eyes at the mouth to the
 * bot's enters the nook under its roof (below 2) when the bot stands at the front and the enderman stands back from the mouth
 * (this round's plain probe: the bot 0.4 into the nook, the enderman 0.7 back in the shaft, four blows); from the back (the
 * bot's middle 0.7 in) every place its blow reaches from has the line through the roof.
 */
async function stepInto(ctx: ActionContext, stand: Vec3Like, back?: { dx: number; dz: number }): Promise<boolean> {
  const { bot } = ctx;
  const middle = new Vec3(stand.x + 0.5 + (back?.dx ?? 0) * 0.2, stand.y, stand.z + 0.5 + (back?.dz ?? 0) * 0.2);
  const inside = (): boolean => Math.abs(bot.entity.position.x - middle.x) < 0.1 && Math.abs(bot.entity.position.z - middle.z) < 0.1 && Math.floor(bot.entity.position.y + 0.2) === stand.y;
  stopNavigation(bot);
  const until = Date.now() + 1500;
  try {
    while (!inside() && Date.now() < until) {
      await bot.lookAt(middle.offset(0, 1.6, 0), true);
      bot.setControlState("forward", true);
      await sleep(ctx, 50);
    }
  } finally {
    bot.setControlState("forward", false);
  }
  await sleep(ctx, 100);
  return Math.floor(bot.entity.position.x) === stand.x && Math.floor(bot.entity.position.z) === stand.z && Math.floor(bot.entity.position.y + 0.2) === stand.y;
}

/** 20a3 (caveFlight.ts shooterDigMoves): the step into a nook dug once more (stepInto's, to its back); whether the bot is in it. */
export function stepIntoNook(ctx: ActionContext, plan: NookPlan): Promise<boolean> {
  return stepInto(ctx, plan.stand, plan.dx !== 0 || plan.dz !== 0 ? { dx: plan.dx, dz: plan.dz } : undefined);
}

/**
 * The nook made: the shaft dug down (pillar's own way: a block at a time under the feet), the nook's cells dug, the step in.
 * 19c: `quickest`, each cell with the quickest tool carried (quickestTool: the cave's dig into the wall under blows).
 */
export async function digNook(ctx: ActionContext, plan: NookPlan, quickest = false): Promise<string> {
  const { bot } = ctx;
  if (plan.down > 0) await pillar(ctx, -plan.down);
  for (const c of plan.digs.slice(plan.down)) await digCell(ctx, c, quickest);
  if (plan.dx !== 0 || plan.dz !== 0) {
    if (!(await stepInto(ctx, plan.stand, { dx: plan.dx, dz: plan.dz }))) return `the nook dug at (${plan.stand.x}, ${plan.stand.y}, ${plan.stand.z}), but the step into it failed (at ${fmtP(bot.entity.position)})`;
  }
  return `in a nook at (${plan.stand.x}, ${plan.stand.y}, ${plan.stand.z}): ${plan.why}`;
}

const fmtP = (p: Vec3Like): string => `${Math.round(p.x * 10) / 10}, ${Math.round(p.y * 10) / 10}, ${Math.round(p.z * 10) / 10}`;

/**
 * From the nook: an angry enderman in reach (known) struck at the sword's pace (its body: the reach's own point, below the roof,
 * never its eyes), the shield up between the blows; a meal when hurt and none in reach; until none is known within NOOK_CLEAR for
 * NOOK_QUIET_MS, or `holdMs`. Says what it did.
 */
export async function holdNook(ctx: ActionContext, holdMs = NOOK_HOLD_MS, nook?: NookPlan): Promise<{ killed: number; struck: number; text: string }> {
  const { bot } = ctx;
  const t0 = Date.now();
  let struck = 0;
  let killed = 0;
  let lastStrike = 0;
  let quietSince = 0;
  const fought = new Set<number>();
  const weapon = chooseWeapon(bot);
  if (weapon) await equipUnlocked(ctx, weapon).catch((error: unknown) => {
    if (ctx.signal.aborted) throw error;
  });
  await readyShield(bot).catch(() => false);
  try {
    // 10u: kept at the nook's back (stepInto): a step back there when it is off it (nothing pushes it there: no enderman's box
    // reaches into a column under a roof two high).
    const back = nook && (nook.dx !== 0 || nook.dz !== 0) ? nook : null;
    const offBack = (): boolean => !!back && (bot.entity.position.x - (back.stand.x + 0.5)) * back.dx + (bot.entity.position.z - (back.stand.z + 0.5)) * back.dz < 0.12;
    while (Date.now() - t0 < holdMs) {
      if (offBack() && Math.floor(bot.entity.position.x) === back!.stand.x && Math.floor(bot.entity.position.z) === back!.stand.z) {
        if (bot.usingHeldItem) bot.deactivateItem();
        await stepInto(ctx, back!.stand, { dx: back!.dx, dz: back!.dz });
      }
      for (const id of [...fought]) if (!bot.entities[id] || isDead(bot, bot.entities[id])) {
        fought.delete(id);
        killed += 1;
      }
      const angry = angryEndermenKnown(bot, NOOK_CLEAR);
      if (angry.length === 0) {
        quietSince ||= Date.now();
        if (Date.now() - quietSince >= NOOK_QUIET_MS) break;
      } else quietSince = 0;
      let inReach: { e: Entity; point: Vec3 } | null = null;
      for (const e of angry) {
        const reach = entityInReach(bot, e);
        if (reach.ok) {
          inReach = { e, point: reach.point };
          break;
        }
      }
      if (inReach && Date.now() - lastStrike >= STRIKE_MS) {
        if (weapon && bot.heldItem?.name !== weapon) await equipUnlocked(ctx, weapon).catch(() => undefined);
        if (bot.usingHeldItem) bot.deactivateItem();
        await bot.lookAt(inReach.point, true);
        provoke(bot, inReach.e);
        if (strike(bot, inReach.e)) {
          lastStrike = Date.now();
          struck += 1;
          fought.add(inReach.e.id);
        }
      } else if (!inReach && bot.health < 16 && bot.food < 20 && chooseFood(bot) && !bot.usingHeldItem) {
        await eat(ctx).catch((error: unknown) => {
          if (ctx.signal.aborted) throw error;
        });
      } else if (Date.now() - lastStrike > 100 && shieldInOffHand(bot) && !bot.usingHeldItem) {
        // Up between the blows (another mob may come; the endermen strike nothing here), looking at the floor before it.
        bot.activateItem(true);
      }
      await sleep(ctx, 50);
    }
  } finally {
    if (bot.usingHeldItem && shieldInOffHand(bot)) bot.deactivateItem();
  }
  const left = angryEndermenKnown(bot, NOOK_CLEAR).length;
  const secs = Math.round((Date.now() - t0) / 1000);
  return { killed, struck, text: `held ${secs} s in it, ${struck} blows, ${killed} killed${left ? `, ${left} still angry about` : ""}` };
}

/**
 * The nook's reaction: the plan from where the bot stands, the digs, the hold; the pearls picked up when none is about; out of a
 * shaft by a pillar up it. Throws only when stopped from outside.
 */
export async function nookAgainst(ctx: ActionContext, plan: NookPlan): Promise<string> {
  const { bot } = ctx;
  const parts: string[] = [];
  note(bot, `plan: ${plan.why}, stand (${plan.stand.x}, ${plan.stand.y}, ${plan.stand.z})`);
  // 12l: the digs stop at an enderman's blow (they are at the bot: nothing can be dug then; z11i-s5's first dig pushed off its
  // hole by their blows, the reflex given up 3 s later, the shield down meanwhile): the nook failed, the group's other answer.
  const t0 = Date.now();
  try {
    const dug = await whileSafe(ctx, (c) => digNook(c, plan), (b) => enderBlowSince(b, t0));
    if (dug.stopped !== undefined) {
      const why = `the nook not made (${dug.stopped})`;
      note(bot, why);
      return why;
    }
    parts.push(dug.value ?? "");
  } catch (error) {
    if (ctx.signal.aborted) throw error;
    const why = `the nook not made (${error instanceof Error ? error.message.slice(0, 140) : String(error)})`;
    note(bot, why);
    return why;
  }
  note(bot, parts[0]);
  const held = await holdNook(ctx, NOOK_HOLD_MS, plan);
  parts.push(held.text);
  note(bot, held.text);
  if (angryEndermenKnown(bot, NOOK_CLEAR).length === 0) {
    // The pearls of the kills in reach of the nook (in the shaft, at its mouth) first, the rest from above after the climb.
    const pickup = async (ms: number): Promise<void> => {
      if (mustDropsNear(bot, undefined, 8).length === 0) return;
      const p = await pickUpMustDrops(ctx, bot.entity.position, { radius: 8, timeoutMs: ms }).catch((error: unknown) => {
        if (ctx.signal.aborted) throw error;
        return null;
      });
      if (p) parts.push(mustWords(p) || "the pearls not picked up");
    };
    await pickup(6000);
    // Out of the shaft again (a pillar up it: the ground it began from is three up at most).
    if (plan.down > 0) {
      const floor = Math.floor(bot.entity.position.y + 0.2);
      const up = plan.stand.y + plan.down - floor;
      if (up > 0) {
        const back = new Vec3(plan.stand.x - plan.dx + 0.5, floor, plan.stand.z - plan.dz + 0.5);
        if (Math.floor(bot.entity.position.x) !== Math.floor(back.x) || Math.floor(bot.entity.position.z) !== Math.floor(back.z)) await stepInto(ctx, { x: Math.floor(back.x), y: floor, z: Math.floor(back.z) }).catch(() => false);
        try {
          await pillar(ctx, up);
          parts.push(`up the shaft again (${up})`);
          // Off the shaft's filling onto the ground beside: on its own blocks the tidy reflex (clean_up: "on its own pillar 4
          // up, nothing about any more") dug them away again, back down the shaft (the final plain reps).
          const at = bot.entity.position.floored();
          for (const [sx, sz] of [[plan.dx, plan.dz], [-plan.dx, -plan.dz], [plan.dz, plan.dx], [-plan.dz, -plan.dx]]) {
            const c = at.offset(sx, 0, sz);
            const ok = bot.blockAt(c)?.boundingBox === "empty" && bot.blockAt(c.offset(0, 1, 0))?.boundingBox === "empty" && bot.blockAt(c.offset(0, -1, 0))?.boundingBox === "block" && bot.blockAt(c.offset(0, -1, 0))?.name !== "lava";
            if (ok && (await stepInto(ctx, { x: c.x, y: c.y, z: c.z }))) break;
          }
        } catch (error) {
          if (ctx.signal.aborted) throw error;
          parts.push(`not up the shaft (${error instanceof Error ? error.message.slice(0, 100) : String(error)})`);
        }
      }
      await pickup(8000);
    }
  }
  return parts.join("; ");
}
