// Round 22d (docs/phases/22d.md), phase 1: what of the dragon sitting on the exit portal hurts, as the game has it, apart
// from where its wings only push. z22d (line 69573e66, seed 515410168030728908, vanilla perception) fought the dragon 160
// minutes after the crystals with one sitting of nine head hits (54 of its 200) and died in its breath at 410.9 min. Its
// island's portal pillar tops out at 63: the dragon sat at 63.9 to 64.0, the ground round the portal lies flat at 61, and the
// one reach rule for landing, sitting and take-off (dragon.ts: feet above the dragon's height less 3.8 and within 12.5 across)
// took in every natural stand within 12.5 of it. The reach reflex cut the walk in under the head 30 times while it sat, each
// time the bot at feet 61 11 to 18 out, and took it down into a pit of its own (feet 60); the breath reflex's way out refused
// all ground at 61 within 12.5 and went through those pits, back across the cloud's middle (the death: 3 hits of 2.5 in 3 s,
// the bot carried only by the hits' knock-back). Of the dragon's 28 melee hits in the End 26 were its wings at landing and
// take-off (1.6 each through iron on easy), 2 its head or neck at feet 63 7 to 8 out; none came from the sitting dragon at
// feet 61 9 or more out, and the one sitting with hits had the bot there, at feet 61 9.4 out in front of the head.
//
// The game's rule: while the dragon's hurt time is 0 it hurts what touches its head's box and
// its neck's box, each grown by 1 on every side (10 a hit, 6 on easy), whatever its phase; and it pushes what touches its
// wings' boxes, grown by 4 across, 2 up and down and moved 2 down, hurting them (5) only when its phase is not a sitting one.
// The parts' boxes are axis-aligned: the head 1 wide and 1 high, 6.5 out along its heading and 1 below it while it sits; the
// neck 3 wide and 3 high, 5.5 out, 1 below; the wings 4 wide and 2 high, 4.5 to each side, 2 above. A bot is touched when its
// own box (0.6 wide, 1.8 high) meets one. So sitting it hurts only within the head's and the neck's grown boxes: down to 2
// below its height (the feet above its height less 3.8, the rule of dragon.ts, measured in 4n: the lowest feet hurt 3.0
// below), and across at most 9.46 from its middle whatever its heading (the neck's corner when it faces along a diagonal:
// 5.5 / sqrt 2 + 1.5 + 1 + 0.3 on each axis); the 12.5 is its wings' push.
//
// Pure. Phase 2 wires these in behind dragon.ts sittingReachKnobs: the sitting reach across (inSittingReachAcross, read by
// the reach reflex, the pathfinder's step cost, the walk in under the head and the breath reflex's way out) and the stands at
// the head's tip (headTipStands, dragonFight.ts headTipCells), measured on z22d's island (the fixture 22d-z22d-portal).

/** A point, or a bot's feet. */
export interface P3 {
  x: number;
  y: number;
  z: number;
}

/** An axis-aligned box. */
export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
}

const HEAD_OUT = 6.5;
const NECK_OUT = 5.5;
const WING_OUT = 4.5;
const HEAD_SIZE = 1;
const NECK_SIZE = 3;
const WING_WIDTH = 4;
const WING_HEIGHT = 2;
/** Sitting, its head and neck are this far below its own height (the game's head offset, -1, while it sits). */
const SITTING_HEAD_DROP = 1;
const BOT_HALF = 0.3;
const BOT_HEIGHT = 1.8;
const EYES = 1.62;
/** A player's reach to an entity's box from the eyes. */
export const HIT_REACH = 3;

/**
 * Across from its middle, the farthest a bot's middle can stand and be touched by the sitting dragon's head or neck, at any
 * heading: the neck's grown box at a diagonal heading (5.5 / sqrt 2 + 1.5 + 1 + 0.3 = 6.69 on each axis).
 */
export const SITTING_HARM_ACROSS = Math.hypot(NECK_OUT / Math.SQRT2 + NECK_SIZE / 2 + 1 + BOT_HALF, NECK_OUT / Math.SQRT2 + NECK_SIZE / 2 + 1 + BOT_HALF);

/** Its heading across (where its head points), from the client's yaw, as dragon.ts dragonHead reads it. */
export function heading(yaw: number): { x: number; z: number } {
  const theta = Math.PI - yaw;
  return { x: Math.sin(theta), z: -Math.cos(theta) };
}

/** The yaw at which its head points from `from` towards `to` (heading's inverse): where a scan turns it, towards the bot. */
export function yawFacing(from: { x: number; z: number }, to: { x: number; z: number }): number {
  return Math.PI - Math.atan2(to.x - from.x, -(to.z - from.z));
}

function part(center: { x: number; z: number }, bottom: number, width: number, height: number): Box {
  return { x0: center.x - width / 2, y0: bottom, z0: center.z - width / 2, x1: center.x + width / 2, y1: bottom + height, z1: center.z + width / 2 };
}

function grow(b: Box, across: number, up: number): Box {
  return { x0: b.x0 - across, y0: b.y0 - up, z0: b.z0 - across, x1: b.x1 + across, y1: b.y1 + up, z1: b.z1 + across };
}

/** The sitting dragon's head and neck boxes (the parts themselves, not grown). */
export function headAndNeck(dragon: P3, yaw: number): { head: Box; neck: Box } {
  const h = heading(yaw);
  const bottom = dragon.y - SITTING_HEAD_DROP;
  return {
    head: part({ x: dragon.x + h.x * HEAD_OUT, z: dragon.z + h.z * HEAD_OUT }, bottom, HEAD_SIZE, HEAD_SIZE),
    neck: part({ x: dragon.x + h.x * NECK_OUT, z: dragon.z + h.z * NECK_OUT }, bottom, NECK_SIZE, NECK_SIZE)
  };
}

/** Where the sitting dragon hurts: its head's and neck's boxes grown by 1 on every side. */
export function sittingHarmBoxes(dragon: P3, yaw: number): Box[] {
  const { head, neck } = headAndNeck(dragon, yaw);
  return [grow(head, 1, 1), grow(neck, 1, 1)];
}

/** Where its wings push (grown 4 across and 2 up and down, moved 2 down); they hurt there only when it does not sit. */
export function wingPushBoxes(dragon: P3, yaw: number): Box[] {
  const h = heading(yaw);
  const side = { x: -h.z, z: h.x };
  return [1, -1].map((s) => {
    const wing = part({ x: dragon.x + side.x * WING_OUT * s, z: dragon.z + side.z * WING_OUT * s }, dragon.y + 2, WING_WIDTH, WING_HEIGHT);
    const grown = grow(wing, 4, 2);
    return { ...grown, y0: grown.y0 - 2, y1: grown.y1 - 2 };
  });
}

/** The bot's box with its feet at `feet`. */
export function botBox(feet: P3): Box {
  return { x0: feet.x - BOT_HALF, y0: feet.y, z0: feet.z - BOT_HALF, x1: feet.x + BOT_HALF, y1: feet.y + BOT_HEIGHT, z1: feet.z + BOT_HALF };
}

function meets(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0 && a.z0 < b.z1 && a.z1 > b.z0;
}

/** True when a bot with its feet at `feet` touches the sitting dragon's head or neck (as grown for its hurt) at this heading. */
export function inSittingHarm(dragon: P3, yaw: number, feet: P3): boolean {
  const bot = botBox(feet);
  return sittingHarmBoxes(dragon, yaw).some((b) => meets(bot, b));
}

/** True when a bot there touches a wing's push (no harm while it sits; 5 a hit landing and taking off). */
export function inWingPush(dragon: P3, yaw: number, feet: P3): boolean {
  const bot = botBox(feet);
  return wingPushBoxes(dragon, yaw).some((b) => meets(bot, b));
}

/**
 * True when feet at `feet` (a cell's middle, as dragon.ts outOfDragonReach takes them) are out of the sitting dragon's harm at
 * any heading it may turn to: more than `across` (SITTING_HARM_ACROSS and `margin`) from its middle, or low enough (the
 * floor of the feet no higher than its height less 3.8, as dragonReach.ts reads a standing bot's feet).
 */
export function outOfSittingHarm(dragon: P3, feet: P3, margin = 0.5): boolean {
  if (Math.hypot(feet.x - dragon.x, feet.z - dragon.z) > SITTING_HARM_ACROSS + margin) return true;
  return Math.floor(feet.y + 0.05) <= dragon.y - SITTING_HEAD_DROP - 1 - BOT_HEIGHT;
}

/** From the bot's eyes (feet at `feet`) to the nearest point of the sitting dragon's head (its own box, as vanilla.ts targets it). */
export function eyesToHead(dragon: P3, yaw: number, feet: P3): number {
  const { head } = headAndNeck(dragon, yaw);
  const eyes = { x: feet.x, y: feet.y + EYES, z: feet.z };
  const dx = Math.max(head.x0 - eyes.x, 0, eyes.x - head.x1);
  const dy = Math.max(head.y0 - eyes.y, 0, eyes.y - head.y1);
  const dz = Math.max(head.z0 - eyes.z, 0, eyes.z - head.z1);
  return Math.hypot(dx, dy, dz);
}

/** Its turn is looked at in steps of this at most (5 degrees). */
const TURN_STEP = Math.PI / 36;

/**
 * Its headings from `yaw` on its turn to face `at`, by the shorter way, TURN_STEP apart at most, both ends counted. Looking
 * about (the game's scan, phase 6, its first 25 ticks of every breath's round) it turns to the nearest player within 20 that
 * is more than 10 degrees off its heading; a bot there is where its head and neck come round to.
 */
export function turnYaws(dragon: { x: number; z: number }, yaw: number, at: { x: number; z: number }): number[] {
  let turn = yawFacing(dragon, at) - yaw;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const steps = Math.max(1, Math.ceil(Math.abs(turn) / TURN_STEP));
  const out: number[] = [];
  for (let k = 0; k <= steps; k++) out.push(yaw + (turn * k) / steps);
  return out;
}

/**
 * 22d (dragon.ts sittingReachKnobs.headTip): across only, the height aside (dragon.ts's rule, the feet above its height less
 * 3.8, is the grown boxes' bottom): a bot with its middle within `slack` of `at` touches the sitting dragon's head or neck as
 * grown for its hurt, at its heading now or on its turn to face `at`. With the turn every place from 2.7 to 8.3 out of its
 * middle is touched (facing it, the neck's and head's boxes reach from 3.0 to 8.0 out along its heading, and the bot's half
 * width); beyond that only beside the neck's corners at a heading off the axes, never beyond SITTING_HARM_ACROSS and the
 * slack (so no more is reckoned there).
 */
export function touchesAcross(dragon: P3, yaw: number, at: { x: number; z: number }, slack: number): boolean {
  const half = BOT_HALF + slack;
  if (Math.hypot(at.x - dragon.x, at.z - dragon.z) > SITTING_HARM_ACROSS + slack * Math.SQRT2 + 0.01) return false;
  return turnYaws(dragon, yaw, at).some((y) => sittingHarmBoxes(dragon, y).some((b) => at.x - half < b.x1 && at.x + half > b.x0 && at.z - half < b.z1 && at.z + half > b.z0));
}

/**
 * 22d: a stand's eyes this near the head at most, from its cell's middle: the pathfinder takes a cell as reached within 0.35
 * of its middle each way (mineflayer-pathfinder), so the eyes are within the player's 3 of it there.
 */
export const TIP_REACH = 2.75;
/**
 * 22d: a stand's cell is kept this far (each way, from its middle) off the grown boxes: the bot where the pathfinder takes the
 * cell as reached (0.35) and a little (dragon.ts CELL_SLACK). A turn's lag (the game places the head by its yaw less its
 * turning speed, which the client is not sent) moves the head's box across its heading, not out along it towards the tip.
 */
export const TIP_CLEAR = 0.4;

/**
 * The stands on the ground round the sitting dragon from which its head is hit now and its head and neck touch the bot
 * neither at its heading now nor on its turn towards the bot (its scan turns it to whoever is near), the cell kept `clear`
 * (blocks, each way from its middle) off their grown boxes: the bot anywhere in it. z22d's nine hits at feet 61 about 9 out
 * were such a stand, in front of the head. `feetAt(x, z)` gives the feet's height on the ground there, or null; it is asked
 * only where the head is within `reach` across. Stands low enough to be under its harm (the feet no higher than its height
 * less 3.8) count wherever the head is in reach. Nearest to the head first.
 */
export function headTipStands(dragon: P3, yaw: number, feetAt: (x: number, z: number) => number | null, clear = TIP_CLEAR, reach = TIP_REACH): P3[] {
  const out: Array<{ at: P3; d: number }> = [];
  const { head } = headAndNeck(dragon, yaw);
  const cx = Math.floor(dragon.x);
  const cz = Math.floor(dragon.z);
  for (let x = cx - 11; x <= cx + 11; x++) {
    for (let z = cz - 11; z <= cz + 11; z++) {
      const mx = x + 0.5;
      const mz = z + 0.5;
      if (Math.hypot(Math.max(head.x0 - mx, 0, mx - head.x1), Math.max(head.z0 - mz, 0, mz - head.z1)) > reach) continue;
      const y = feetAt(x, z);
      if (y === null) continue;
      const at = { x: mx, y, z: mz };
      const d = eyesToHead(dragon, yaw, at);
      if (d > reach) continue;
      const under = Math.floor(y + 0.05) <= dragon.y - SITTING_HEAD_DROP - 1 - BOT_HEIGHT;
      if (!under && touchesAcross(dragon, yaw, at, clear)) continue;
      out.push({ at, d });
    }
  }
  return out.sort((a, b) => a.d - b.d).map((s) => s.at);
}
