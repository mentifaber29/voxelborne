// Round 8y, the owner's word on cobwebs (2026-11-23): "Cobwebs should be avoided in pathing; when there is no danger they
// can also be mined; but they count more or less as whole blocks."
//
// The pathfinder (mineflayer-pathfinder) has the cobweb among its blocks to avoid: no cell of a way is a web, and a web
// in a cell the way goes through is dug first (the fastest tool, a sword or shears) where the walk may dig, else that way
// is none (the flights' movements dig nothing). Its diagonal step, though, wants only one of the two cells beside it
// free: past a solid corner the box slides along the block, but past a cobweb's corner the box (0.6 across) crosses into
// the web's cell and the game holds it there (a quarter of the speed on the ground, about 0.1 a second in the air). On
// z6c-s3's mineshaft fixture (stuckWeb8y.itest.ts "nook", "cell") every goTo past a web's corner stood in it about a
// second with nothing about; z6c-s3's defend ended in the broken spawner's webs at (6282, -9, -13870) beside the ledge
// those walks crossed, and its low-health flight stood there until the bot died. So, as 6d's diagonal past lava
// (lavaFlow.ts diagonalPastLava): no diagonal step past a cobweb's corner that the step does not dig; the way goes round
// the corner as round a block.

import { Vec3 } from "vec3";

/**
 * 20e (docs/phases/20e.md), the owner's word of 2026-12-04 after z20a-s1: never stuck in cobwebs; walking, never through one;
 * dug through only with a sword when one is carried, else not at all; stuck in one, cut out of it with the sword.
 * `swordOnly` (COBWEB_20E_SWORD=off: the line): a walk that may dig digs a web in its way only with a sword carried (nav.ts),
 * else that way is none. `cutOut` (COBWEB_20E_CUT=off: the line): a bot whose box is in a web cuts it with the sword at once,
 * before any other reaction but those that save it from lava, fire, air and the like (reflexes.ts cut_web, webCut.ts).
 * `dropClear` (COBWEB_20E_DROP=off: the line): a drop down a ledge with a web in the cell beyond its landing at a height the
 * box falls past cuts that web first (with a sword, as swordOnly) or is no step (nav.ts, websPastDrop): the walk's run off the
 * ledge carries the box a quarter block on, into that web.
 * `handFirst` (COBWEB_20E_HAND=off: the cut before the fight too): with a mob that strikes at hand (known; flightStall.ts
 * mobsAtHand, 3 blocks) the cut waits and a cut under way stops: the fight where the bot stands (8y's stuck fight, 9m) goes
 * first, the cut when none is at hand any more. Off the ground a web takes 2 s with the shield down: on 8y's place (z6c-s3,
 * stuckWeb8y.itest.ts "web": four webs, a zombie 0.9 and a spider 1.4 off, health 11.3) the cut first died in 1 of 2 and
 * left 0.4 in the other, where 8y's fight left 5 to 7.
 *
 * 20e2 (docs/phases/20e2.md), the owner's word of 2026-12-04 on 20e's questions 2 to 4: in a web with no sword,
 * walk out of it as well as the web lets, the hand only when walking gets the bot nowhere; shears cut webs too, where a sword
 * would; the model's own mc.mine of a web with neither a sword nor shears is refused ("a web is mined only with a sword or
 * shears"), with shears it is allowed.
 * `shears` (COBWEB_20E2_SHEARS=off: the line, 20e's sword alone): shears carried count as a sword does for a web, in the walks'
 * digs (webDigCost, the drop's cut: nav.ts) and in the cut out (cut_web, webCut.ts); with a sword carried the sword is still the
 * one taken (tools.ts chooseTool, 6f: the string).
 * `walkOut` (COBWEB_20E2_WALK=off: the line, the box hangs on): a box in a web with neither carried walks out of it to the
 * nearest clear stand (webCut.ts leave_web): at once with no walk under way, after LEAVE_STUCK_MS of a walk under way that
 * moved less than LEAVE_STUCK_MOVE; the box's webs dug by hand only when that walk got nowhere (no stand, or the walk stalled),
 * and from the ground (off it a hand takes 100 s a web). The fight at hand first as for the cut (`handFirst`), for a bot that
 * fights (`bareHand`).
 * `bareHand` (COBWEB_20E2_BARE=off: handFirst for every bot in a web): the fight at hand holds the walk out back only for a
 * bot that can fight: a weapon carried or a sword to be made of what is carried (armUp.ts armingPlan, arm_up's). With neither no fight comes
 * (the reflexes' answer is a flight, and a flight in a web gets nowhere: on 20e's place with no sword and no wood, 8 of 8 dead
 * in both arms, 11 to 15 flights "stood 0.1 in 2 s" each, leave_web stopped at 2.9 s for the cave spider at hand), so the walk
 * out goes on with a mob at hand (webHandHolds). The cut with a sword or shears keeps handFirst as built (the owner's Q1; on the
 * place the shears' cut under the bites measured no better than the cut held for them).
 * `mineCutter` (COBWEB_20E2_MINE=off: the line, 17b2's break by hand): the model's mc.mine of a cobweb with neither carried is
 * refused (missing_tool, api.ts webMineRefusal), and mc.collect's refusal of one says why (blocks.ts pickForDig).
 *
 * 20e3 (docs/phases/20e3.md), the owner's word on 20e2's question 5 (2026-12-04): "a web is broken only with a sword or
 * shears, else go round it or refuse" holds for the body's own digs too, as for mc.mine since 20e2; they never break a web by hand.
 * `bodyDigs` (COBWEB_20E3_DIGS=off: the line, 17b2's break by hand where a dig only breaks): with neither carried, the stair's
 * steps (descend.ts digDown: a web in a step's cells or under it is a hazard the stair turns from, as lava; all four ways so:
 * it stops and says so), the strip mine's cells (stripMine.ts: a web in the way blocks the way there, the tunnel turns), the
 * dig of mine and collect and of the build's hands (blocks.ts digOne: missing_tool with WEB_CUTTER_ONLY's words; the build's
 * way out of its box goes round a web, buildHands.ts escape) and the line-of-sight digs (blocks.ts clearLineTo: a web between
 * the eyes and the point they see is in the way, as a player's crosshair meets its outline though the box passes through it:
 * cut with the sword or the shears, else refused with the words). The hand's dig out of a web the box hangs in (leave_web,
 * webCut.ts, 20e2's walkOut) is not among them: the owner kept it (20e2's question 1).
 *
 * 20e4 (docs/phases/20e4.md), with the owner's word on 20e3's question 3 (spawners.ts spawnerKnobs.webSide): where the eyes see a
 * block both through a cobweb and past every web, the click goes past them. `sightRound` (COBWEB_20E4_SIGHT=off: the line, the
 * first point the game's ray meets, which passes a web): a dig's and a placement's aim (vanilla.ts) take a point of the block
 * (of the face, for a placement) whose line from the eyes passes no cobweb (webCrossed) when the first one's does and another's
 * does not; with none such, the first as before (nothing is refused here). On z20a-s1's place the spawner's top was the first
 * face seen from the stand south of it, through the web on it, its south face past every web.
 *
 * 20e6 (docs/phases/20e6.md), the owner's word on 20e4's questions 3 and 5 (2026-12-05, the coordinator's 173 and 175):
 * with neither a sword nor shears carried, no dig through a web's outline and no walk over a web.
 * `digPast` (COBWEB_20E6_DIG=off: the line, 20e4's aim past the webs where there is one, else the first point, through a web): a
 * dig whose every point a player aims at lies behind a cobweb from the eyes (every line from them to the block crosses a web's
 * cell; the target's own not counted) is refused (vanilla.ts, the dig patch: under every caller, the walks, the reflexes and the
 * body's skills), and the walks plan none (webWalks.ts keepWalksOffWebs: a move whose dig is so from its stand, the bot's own
 * eyes for the stand it is in). A player's crosshair meets the web's outline there: the block is dug past every web or not at all.
 * `overWebs` (COBWEB_20E6_OVER=off: the line): no walk places a block (a bridge's floor, a jump up's column) over a column whose
 * first cell that is not open, within WEB_UNDER_CELLS under it, is a cobweb, nor jumps over a gap so (webWalks.ts): a box off
 * the edge or short of the landing falls into the web. On z20a-s1's place (20e4's q92a4, the fix's rep 4) the walk to a side of
 * the spawner towered up over the spider corridor and bridged south over its webs, and the box dropped off the first block's
 * edge into the web under it (3751, -6, 16278): 65 s in the webs after.
 */
/** nest1: from so many mobs at hand on the web is cut before the fight, however long that takes (cobwebKnobs.cutFrom). */
export const CUT_FROM = 3;
/** nest1: with fewer at hand it is cut first when that takes this long at most (cutBeforeFight): two webs in the air, any number on the ground. */
export const CUT_SHORT_S = 5;
/** nest1: what a web takes with a sword: 8 ticks on the ground, five times that for a body that hangs (the game's rule), and the look at it. */
const CUT_S = { ground: 0.5, air: 2.2 };
/** nest1: what one or two mobs at hand take off full iron with the shield down, a second (measured at 8y's place). */
const BITES_A_SECOND = 1.1;
/**
 * nest1 (pure): whether the web is cut before the fight with the mobs at hand: `from` or more of them (a crowd's fight has no end), or
 * fewer and the cut of the `webs` the body hangs in is short and ends before their bites do.
 */
export function cutBeforeFight(s: { atHand: number; webs: number; onGround: boolean; health: number; from: number; short: boolean }): boolean {
  if (s.atHand >= s.from) return true;
  if (!s.short || s.from === Infinity) return false;
  const seconds = s.webs * (s.onGround ? CUT_S.ground : CUT_S.air);
  return seconds <= CUT_SHORT_S && s.health > seconds * BITES_A_SECOND + 2;
}

/** nest1: NEST1_CUTFROM as a number of mobs at hand; "off" never. */
function cutFromOf(v: string | undefined): number {
  const n = Number(v ?? CUT_FROM);
  return Number.isFinite(n) && n >= 1 ? n : Infinity;
}

export const cobwebKnobs = {
  swordOnly: (process.env.COBWEB_20E_SWORD ?? "on").trim().toLowerCase() !== "off",
  cutOut: (process.env.COBWEB_20E_CUT ?? "on").trim().toLowerCase() !== "off",
  dropClear: (process.env.COBWEB_20E_DROP ?? "on").trim().toLowerCase() !== "off",
  /**
   * nest1 (docs/phases/nest1.md; NEST1_CUTFROM=off: the line, handFirst's fight first whatever is at hand): with this many mobs at
   * hand or more the cut out of a web goes before the fight (webCut.ts cutHandNow). The owner's word of 2026-12-28 (translated): "when
   * he is stuck, cut the web at once instead of only waiting in it".
   */
  cutFrom: cutFromOf(process.env.NEST1_CUTFROM),
  /**
   * nest1 (NEST1_CUTSHORT=off): with fewer at hand too when the cut is short (cutBeforeFight). Not a long one: at 8y's place the bot hangs in
   * four webs, 8.6 s of cutting under a zombie's and a spider's bites: 5 of 8 dead, the fight first 0 of 8.
   */
  cutShort: (process.env.NEST1_CUTSHORT ?? "on").trim().toLowerCase() !== "off",
  handFirst: (process.env.COBWEB_20E_HAND ?? "on").trim().toLowerCase() !== "off",
  shears: (process.env.COBWEB_20E2_SHEARS ?? "on").trim().toLowerCase() !== "off",
  walkOut: (process.env.COBWEB_20E2_WALK ?? "on").trim().toLowerCase() !== "off",
  mineCutter: (process.env.COBWEB_20E2_MINE ?? "on").trim().toLowerCase() !== "off",
  bareHand: (process.env.COBWEB_20E2_BARE ?? "on").trim().toLowerCase() !== "off",
  bodyDigs: (process.env.COBWEB_20E3_DIGS ?? "on").trim().toLowerCase() !== "off",
  sightRound: (process.env.COBWEB_20E4_SIGHT ?? "on").trim().toLowerCase() !== "off",
  digPast: (process.env.COBWEB_20E6_DIG ?? "on").trim().toLowerCase() !== "off",
  overWebs: (process.env.COBWEB_20E6_OVER ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 20e2 (cobwebKnobs.bareHand, pure): the mobs that strike at hand (`atHand`, those handFirst counts) hold the walk out of a web
 * (leave_web) back: only for a bot that fights them (`armed`: a weapon carried; `armable`: a sword to be made of what is carried).
 */
export function webHandHolds(s: { atHand: number; armed: boolean; armable: boolean }): boolean {
  if (s.atHand === 0) return false;
  return !cobwebKnobs.bareHand || s.armed || s.armable;
}

export interface Point {
  x: number;
  y: number;
  z: number;
}

/**
 * 9u: the bot's box (`width` across, `height` up from the feet at `pos`) in a cobweb's cell (pure): any cell it overlaps
 * is a web (`isWeb`). 8y's measure: a bot in a web gets about 0.1 a second in the air, a quarter of its speed on the
 * ground; a flight from there goes nowhere (reflexes.ts, the answer to 9m's cut).
 */
export function bodyInWeb(isWeb: (p: Vec3) => boolean, pos: Point, width = 0.6, height = 1.8): boolean {
  const h = width / 2;
  const e = 1e-3;
  for (let x = Math.floor(pos.x - h + e); x <= Math.floor(pos.x + h - e); x++) {
    for (let y = Math.floor(pos.y + e); y <= Math.floor(pos.y + height - e); y++) {
      for (let z = Math.floor(pos.z - h + e); z <= Math.floor(pos.z + h - e); z++) if (isWeb(new Vec3(x, y, z))) return true;
    }
  }
  return false;
}

/**
 * A cobweb in a cell beside a diagonal step (pure): the two side cells (node + (dir.x, 0) and node + (0, dir.z)) at the
 * heights the box passes them (the feet's cell to the head's, from the lower of the two feet to the higher's head), not
 * among the cells the step digs (`toBreak`). The first such cell, else null. `isWeb` is asked for each such cell; the
 * pathfinder's own (nav.ts) reads the cell's state id, no block object (each diagonal of a search asks up to six).
 */
export function diagonalPastWeb(isWeb: (p: Vec3) => boolean, node: Point, dir: { x: number; z: number }, nextY: number, toBreak: ReadonlyArray<Point> = []): Vec3 | null {
  const lo = Math.min(node.y, nextY);
  const hi = Math.max(node.y, nextY) + 1;
  const dug = new Set(toBreak.map((b) => `${b.x},${b.y},${b.z}`));
  for (const [sx, sz] of [
    [dir.x, 0],
    [0, dir.z]
  ]) {
    for (let y = lo; y <= hi; y++) {
      const c = new Vec3(node.x + sx, y, node.z + sz);
      if (dug.has(`${c.x},${c.y},${c.z}`)) continue;
      if (isWeb(c)) return c;
    }
  }
  return null;
}

/**
 * 20e: the cobweb cells the box overlaps (pure; the game's rule, as bodyInWeb), the one the eyes are in first (the ray of a
 * player's crosshair starts in it and meets it there), then by the distance of their middle from the eyes: the order a
 * player cuts them in. `eyeHeight` above the feet.
 */
export function webCellsOfBox(isWeb: (p: Vec3) => boolean, pos: Point, width = 0.6, height = 1.8, eyeHeight = 1.62): Vec3[] {
  const h = width / 2;
  const e = 1e-3;
  const out: Vec3[] = [];
  for (let x = Math.floor(pos.x - h + e); x <= Math.floor(pos.x + h - e); x++) {
    for (let y = Math.floor(pos.y + e); y <= Math.floor(pos.y + height - e); y++) {
      for (let z = Math.floor(pos.z - h + e); z <= Math.floor(pos.z + h - e); z++) {
        const c = new Vec3(x, y, z);
        if (isWeb(c)) out.push(c);
      }
    }
  }
  const eye = new Vec3(pos.x, pos.y + eyeHeight, pos.z);
  const inEyes = (c: Vec3): boolean => Math.floor(eye.x) === c.x && Math.floor(eye.y) === c.y && Math.floor(eye.z) === c.z;
  const away = (c: Vec3): number => (inEyes(c) ? -1 : eye.distanceTo(c.offset(0.5, 0.5, 0.5)));
  return out.sort((a, b) => away(a) - away(b));
}

/** 20e: the plugin's bar on a dig (mineflayer-pathfinder safeToBreak: a block whose break rules sum to this or more is not dug). */
export const NO_WEB_DIG = 100;

/**
 * 20e (cobwebKnobs.swordOnly; nav.ts, a rule of the walks' exclusionAreasBreak; pure): a cobweb in the way of a walk that may
 * dig is cut only with a sword carried (`sword`, asked only for a web; 20e2: or shears, carriesWebCutter); with none it is not
 * dug at all, the way goes round or is none. Any other block: 0.
 */
export function webDigCost(name: string, sword: () => boolean): number {
  return name === "cobweb" && !sword() ? NO_WEB_DIG : 0;
}

/**
 * 20e (cobwebKnobs.cutOut; reflexes.ts cut_web; pure): whether the bot cuts itself out of a web now: its box in `webs` web
 * cells, a sword carried, and no dig under way of one of those cells already (the walk's own cut of the web it was pushed
 * into goes on to its end), and no mob that strikes at hand (`atHand`, counted with cobwebKnobs.handFirst only: the fight
 * first).
 */
export function cutOutWanted(s: { webs: number; sword: boolean; diggingWeb: boolean; atHand?: number }): boolean {
  return s.webs > 0 && s.sword && !s.diggingWeb && (s.atHand ?? 0) === 0;
}

type Carrier = { inventory: { items(): Array<{ name: string }>; slots: Array<{ name: string } | null> } };

/** 20e: a sword in the inventory or the off hand (the cut of a web: cutOutWanted, webDigCost). */
export function carriesSword(bot: Carrier): boolean {
  return bot.inventory.items().some((i) => i.name.endsWith("_sword")) || (bot.inventory.slots[45]?.name.endsWith("_sword") ?? false);
}

/** 20e2: shears in the inventory or the off hand. */
export function carriesShears(bot: Carrier): boolean {
  return bot.inventory.items().some((i) => i.name === "shears") || bot.inventory.slots[45]?.name === "shears";
}

/**
 * 20e2: what a web is cut with that is carried: a sword (20e), else shears (cobwebKnobs.shears), else null. The walks' digs
 * (nav.ts webDigCost), the drop's cut and the cut out of a web (webCut.ts) ask it.
 */
export function webCutterOf(bot: Carrier): "sword" | "shears" | null {
  if (carriesSword(bot)) return "sword";
  return cobwebKnobs.shears && carriesShears(bot) ? "shears" : null;
}

/** 20e2: a sword or (cobwebKnobs.shears) shears carried: the web may be cut (webCutterOf). */
export function carriesWebCutter(bot: Carrier): boolean {
  return webCutterOf(bot) !== null;
}

/** 20e2: a walk under way in a web is watched this long before it counts as stuck (webLeaveWanted, webCut.ts). */
export const LEAVE_STUCK_MS = 2000;
/**
 * 20e2: and is stuck when it moved less than this in that time. A web lets a quarter of the speed across on the ground (about
 * 0.5 a second walking: a walk out of it moves 1 in 2 s and is left alone) and about 0.1 a second in the air (8y's measure).
 */
export const LEAVE_STUCK_MOVE = 0.3;

/**
 * 20e2 (cobwebKnobs.walkOut; reflexes.ts leave_web; pure): whether a box in `webs` web cells with no cutter carried walks out of
 * it now: no dig of one of its cells under way, no mob that strikes at hand (`atHand`, cobwebKnobs.handFirst: the fight first),
 * and either no walk under way (a wait, a dig, a fall, nothing) or one that is stuck: watched `watchedMs` (about LEAVE_STUCK_MS)
 * and moved less than LEAVE_STUCK_MOVE (a walk that carries the box out of the web goes on).
 */
export function leaveWebWanted(s: { webs: number; cutter: boolean; diggingWeb: boolean; atHand?: number; walking: boolean; watchedMs: number; moved: number }): boolean {
  if (s.webs === 0 || s.cutter || s.diggingWeb || (s.atHand ?? 0) > 0) return false;
  return !s.walking || (s.watchedMs >= LEAVE_STUCK_MS * 0.8 && s.moved < LEAVE_STUCK_MOVE);
}

/**
 * 20e2 (webCut.ts leave_web; pure): the hotbar slot the hand digs a web from: the one held when its item wears nothing (no
 * durability), else an empty one, else one with an item that wears nothing; null: none (the held item digs). A web dug with a
 * pickaxe or an axe goes no faster than by hand, and costs the tool a use.
 */
export function bareHandSlot(hotbar: ReadonlyArray<{ maxDurability?: number } | null | undefined>, held: number): number | null {
  const wears = (i: { maxDurability?: number } | null | undefined): boolean => !!i && (i.maxDurability ?? 0) > 0;
  if (!wears(hotbar[held])) return held;
  for (let i = 0; i < 9; i++) if (!hotbar[i]) return i;
  for (let i = 0; i < 9; i++) if (!wears(hotbar[i])) return i;
  return null;
}

/** 20e2: the words of the refusals of a web's dig with neither a sword nor shears (cobwebKnobs.mineCutter). */
export const WEB_CUTTER_ONLY = "a cobweb is mined only with a sword or shears";

/**
 * 20e2 (cobwebKnobs.mineCutter; api.ts, the model's own mc.mine; pure): the refusal of a dig of the block `name` at `at` when it
 * is a cobweb and neither a sword nor shears is among `carried` (the inventory's and the off hand's names; shears are taken
 * whatever cobwebKnobs.shears says: tools.ts chooseTool cuts with them), else null. allowNoDrop does not dig it either.
 */
export function webMineRefusal(name: string | null | undefined, carried: ReadonlyArray<string>, at: Point, on = cobwebKnobs.mineCutter): string | null {
  if (!on || name !== "cobweb") return null;
  if (carried.some((n) => n.endsWith("_sword") || n === "shears")) return null;
  return `cobweb at (${at.x}, ${at.y}, ${at.z}): ${WEB_CUTTER_ONLY}, and neither is carried`;
}

/** 20e3: the names carried, the inventory's and the off hand's (webMineRefusal's `carried`). */
export function carriedNames(bot: Carrier): string[] {
  return [...bot.inventory.items().map((i) => i.name), bot.inventory.slots[45]?.name ?? ""];
}

/**
 * 20e3 (cobwebKnobs.bodyDigs): the body's own dig of the block `name` at `at` refused when it is a cobweb and neither a sword nor
 * shears is carried (webMineRefusal's words), else null.
 */
export function bodyWebRefusal(bot: Carrier, name: string | null | undefined, at: Point): string | null {
  if (!cobwebKnobs.bodyDigs || name !== "cobweb") return null;
  return webMineRefusal(name, carriedNames(bot), at, true);
}

/** 20e3: the line from the eyes is walked in steps this long for the cells it crosses (a web's corner too). */
const LINE_STEP = 0.05;

/**
 * 20e3 (cobwebKnobs.bodyDigs; blocks.ts clearLineTo; pure on `nameAt`): the first cobweb cell (nearest the eyes) the line from
 * `from` to `to` passes through, `target`'s own cell not counted, else null. The game's ray passes a web (no collision box), but
 * a player's crosshair meets its outline (a full block's): the block behind it cannot be clicked through it.
 */
export function webOnLine(nameAt: (x: number, y: number, z: number) => string | null | undefined, from: Point, to: Point, target: Point): Point | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.hypot(dx, dy, dz);
  const steps = Math.max(1, Math.ceil(length / LINE_STEP));
  let last = "";
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = { x: Math.floor(from.x + dx * t), y: Math.floor(from.y + dy * t), z: Math.floor(from.z + dz * t) };
    const key = `${c.x},${c.y},${c.z}`;
    if (key === last) continue;
    last = key;
    if (c.x === target.x && c.y === target.y && c.z === target.z) continue;
    if (nameAt(c.x, c.y, c.z) === "cobweb") return c;
  }
  return null;
}

/** 20e4: a cell's box is touched by a line that comes this near (a corner grazed counts: the crosshair meets the outline). */
const TOUCH = 1e-4;

/**
 * 20e4 (pure, exact): the cells the line from `from` to `to` passes through, in the order it enters them (the segment against
 * each cell's box, an edge or a corner grazed counted). A cobweb's outline is a full block, so a line through any part of its
 * cell meets it; webOnLine's steps of LINE_STEP can pass a corner by (on z20a-s1's place a line from the rail corridor to the
 * spawner's south face grazed the web over it for 0.004 of its length).
 */
export function lineCells(from: Point, to: Point): Point[] {
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const lo = { x: Math.floor(Math.min(from.x, to.x) - TOUCH), y: Math.floor(Math.min(from.y, to.y) - TOUCH), z: Math.floor(Math.min(from.z, to.z) - TOUCH) };
  const hi = { x: Math.floor(Math.max(from.x, to.x) + TOUCH), y: Math.floor(Math.max(from.y, to.y) + TOUCH), z: Math.floor(Math.max(from.z, to.z) + TOUCH) };
  const hits: Array<{ c: Point; t: number }> = [];
  for (let x = lo.x; x <= hi.x; x++) {
    for (let y = lo.y; y <= hi.y; y++) {
      for (let z = lo.z; z <= hi.z; z++) {
        let t0 = 0;
        let t1 = 1;
        let inside = true;
        for (const [o, v, a] of [
          [from.x, d.x, x],
          [from.y, d.y, y],
          [from.z, d.z, z]
        ] as Array<[number, number, number]>) {
          const min = a - TOUCH;
          const max = a + 1 + TOUCH;
          if (Math.abs(v) < 1e-12) {
            if (o < min || o > max) inside = false;
            continue;
          }
          let ta = (min - o) / v;
          let tb = (max - o) / v;
          if (ta > tb) [ta, tb] = [tb, ta];
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) inside = false;
        }
        if (inside) hits.push({ c: { x, y, z }, t: t0 });
      }
    }
  }
  return hits.sort((a, b) => a.t - b.t).map((h) => h.c);
}

/**
 * 20e4 (cobwebKnobs.sightRound; pure on `nameAt`): whether the line from `from` to `to` passes a cobweb's cell (lineCells, exact),
 * `target`'s own cell not counted.
 */
export function webCrossed(nameAt: (x: number, y: number, z: number) => string | null | undefined, from: Point, to: Point, target: Point): boolean {
  return firstWebCrossed(nameAt, from, to, target) !== null;
}

/** 20e6 (pure, exact): the first cobweb's cell (nearest `from`) the line from `from` to `to` passes (webCrossed's), else null. */
export function firstWebCrossed(nameAt: (x: number, y: number, z: number) => string | null | undefined, from: Point, to: Point, target: Point): Point | null {
  return lineCells(from, to).find((c) => !(c.x === target.x && c.y === target.y && c.z === target.z) && nameAt(c.x, c.y, c.z) === "cobweb") ?? null;
}

/**
 * 20e (cobwebKnobs.dropClear; nav.ts, the plugin's drop down a ledge; pure): the cobwebs in the cell beyond the drop's landing
 * column (node + 2 dir), at the heights the box falls past (the landing's feet to the node's head), not among the cells the
 * drop digs. Measured on z20a-s1's place (webSpawner20e fix, 3 of 3 reps): the walk ran off a ledge 2 high at a sprint, its box
 * 0.25 past the landing's cell edge as it fell, and hung in the web of the next cell (no blow in it). So such a drop cuts them
 * first, from the ledge (a dig of the move, with a sword: webDigCost), or is no step (no sword, a walk that digs nothing).
 */
export function websPastDrop(isWeb: (p: Vec3) => boolean, node: Point, dir: { x: number; z: number }, landingY: number, toBreak: ReadonlyArray<Point> = []): Vec3[] {
  if (landingY >= node.y) return [];
  const dug = new Set(toBreak.map((b) => `${b.x},${b.y},${b.z}`));
  const out: Vec3[] = [];
  for (let y = node.y + 1; y >= landingY; y--) {
    const c = new Vec3(node.x + 2 * dir.x, y, node.z + 2 * dir.z);
    if (!dug.has(`${c.x},${c.y},${c.z}`) && isWeb(c)) out.push(c);
  }
  return out;
}
