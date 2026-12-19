// Round 13o (z12g-s7 on snap-09d23ace, 104.0 min, "tried to swim in lava"): the fortress search's walk to (448, 43, 1699)
// towered the bot from y 37 to 41 at the lava sea's rim (416.5, 1686.5) and bridged south from the tower's top, one block
// wide, 10 over the sea: the pathfinder's bridge step, sneaking back to the edge and looking down to place the next block
// (0.1 a tick). A ghast 50 off to the north-north-east had been heard there for 100 s; its fireball came the 2.2 s the tower
// and the step took and struck the bot at the bridge's end (416.5, 41, 1687.8), the shield down, no reaction: the burst threw
// it 4.2 south (2.2 up) off the end into the sea, 13.3 down; the sea 3 deep there, its shores cliffs of 3 and more over it,
// the nearest shore a player climbs out on 15 off: escape_lava's wall found no face, its shore walk got 2.5 blocks in the
// 4.4 s the health lasted.
//
// Why no reaction: 8w's rule (ghastDodge.ts, the owner's word) leaves a ghast's shot to the walk beside a program walking (the
// walk gets the bot out of the ball's way, the shield down for it), and 10v's answer to a shot whose burst's push carries the
// bot over a deadly edge (shotPushesOffEdge: ghast_away, the step aside, the hit back with no way out) is only beside a program
// that stands. The bridge step and the tower walk, but they hold the bot where it is: a bridge step sneaks 0.1 a tick to the
// edge of the block it stands on, a tower jumps in place; neither gets it out of the ball's way, and both are at the edge of a
// drop. Here (edgeStepNow) such a step counts as the stand it is for 10v's answer: beside it too, a shot whose push carries the
// bot over a deadly edge is answered as beside a program that stands (reflexes.ts, the ghast's gate). A walk that moves on
// (no sneak, a direction key held) stays the walk's, as 8w has it.
//
// Round 13o2 (docs/phases/13o2.md; ghastBow13o.itest's bridge, z12g-s7's place, on main): since 20c4 (shotSight.ts
// shotSightKnobs.ghasts) the vanilla profile reads a ghast's fireball only once seen, and its shot heard turns the body toward
// it (reflexes.ts turnToBigShot) where no walk goes on (8w). The tower looks down at the block under the feet and the bridge
// step down at the edge (the plugin's pitch of -81): the fireball is not in the view, and the turn waited for the walk to stop.
// It stopped only where the staged walk planned its next stage (nav.ts stagedGoto): in the reps whose stage ended in the
// tower the shot was turned to and stepped aside from (step_aside, "the program's look round held"); in the rest it came
// unseen, the walk climbed on to the bridge at y 42, and a later ball struck it there and threw it 13.3 into the lava sea.
// `edgeStepKnobs.turn` (EDGE_STEP_TURN, default on): beside the walk's edge step (edgeStepNow) inside a program, the turn
// toward a ghast's or the dragon's shot heard is made as beside a program standing (20c5's turn inside the program, its look
// round held), so the fireball comes into the view and 13o's edge step reading answers it. A walk that moves on stays 8w's.
// Off: 20c4's gate as merged (the walk holds every turn back).
//
// Round 30f (docs/phases/30f.md; z30f on snap-22754d68, 117.9 min, "tried to swim in lava"): mc.findFortress's straight run
// hopped on west "through" from (-911, 41, -442) toward (-930, 49, -442): the walk towered the bot 7 up on the west rim of a
// promontory over a lava lake and bridged three west from the tower's top at y 48, 17 over the lake. At the bridge's end the
// plugin held its path and no key, the bot still on the ground for about 3 s (its own simulation finds the next move cannot be
// walked or jumped: nav.ts's watchdog planned it again "to the middle" once, wedged_replan, and it wedged again). A ghast 60 off
// to the east, behind the bot (it faced west), fired; its shot was heard (level event 1016) and nothing turned to it: the walk
// "moved on" for 8w's gate (walkingNow: the pathfinder's path held), and it was no edge step (no sneak, no jump). Its fireball
// came unseen and burst at the bot: the push threw it 3.5 west off the bridge's end, 21.9 down into the lake; escape_lava found
// no footing (the lake runs on under the promontory), dead 6 s on. The wedged walk moves on no more than the tower does: it holds
// the bot at the edge of a drop. `edgeStepKnobs.wedged` (WEDGED_STAND, default on): the walk under way that nav.ts's watchdog
// reads wedged (noteWalkWedged), the bot still so now (walkWedgedNow), counts as a stand as 13o's edge step does: the turn toward
// a ghast's or the dragon's shot heard is made inside the program (13o2), and the ghast's gate answers its fireball as beside a
// program that stands (10v's answer where the push carries the bot over a deadly edge, else 16q's hit back; 24b2's lava shots).
// Beside the wedged walk the plugin looks at its next node every tick and takes the head back after the turn: the turn keeps its
// last look WEDGE_TURN_KEEP_TICKS ticks (aim.ts keep; the physics' ticks caught up on come two at once, and the sight reads the
// last one's look), and the shot is turned to again while it is still answered once that turn is over (reflexes.ts
// turnToBigShot). With one plain turn the drill on the place lost the fireball in 3 of 6 shots. A walk that moves on stays 8w's.
// Off: the line's (22754d68: a wedged walk holds the turn back and leaves the fireball to the walk).
import type { Bot } from "mineflayer";

/**
 * 13o2 (docs/phases/13o2.md): `turn` (EDGE_STEP_TURN, default on): the turn toward a ghast's or the dragon's shot heard is
 * made beside the walk's edge step (edgeStepNow) inside a program, not held back as beside a walk that moves on.
 * EDGE_STEP_TURN=off: the line's (20c4: every walk holds the turn back).
 */
export const edgeStepKnobs = {
  turn: (process.env.EDGE_STEP_TURN ?? "on").trim().toLowerCase() !== "off",
  /** 30f (docs/phases/30f.md): the walk wedged (walkWedgedNow) counts as a stand. WEDGED_STAND=off: the line's (22754d68). */
  wedged: (process.env.WEDGED_STAND ?? "on").trim().toLowerCase() !== "off"
};

/**
 * 13o: why the walk under way holds the bot at its stand (null: it moves on): the pathfinder (or nav.ts's edge hold) sneaking
 * (the bridge step backing to the edge to place the next block, or the edge held), or a jump with no direction key (the
 * tower's jump in place). Only while a walk is under way (the caller asks walkingNow first).
 */
export function edgeStepNow(bot: Pick<Bot, "controlState">): string | null {
  const c = bot.controlState;
  if (c.sneak) return c.back ? "the walk's bridge step (sneaking back to the edge to place a block)" : "the walk sneaking at an edge";
  if (c.jump && !c.forward && !c.back && !c.left && !c.right) return "the walk's tower (a jump in place)";
  return null;
}

/**
 * 13o2: whether the walk under way holds back the turn toward a ghast's or the dragon's shot heard (reflexes.ts
 * turnToBigShot): a walk that moves on does (8w: the walk goes on); the walk's edge step (`edgeStep`, edgeStepNow) inside a
 * program does not, with `turn` on. Pure.
 */
export function walkHoldsTurn(walking: boolean, busy: boolean, edgeStep: string | null, on = edgeStepKnobs.turn): boolean {
  return walking && !(on && busy && edgeStep !== null);
}

/**
 * 30f: since when nav.ts's watchdog of the walk under way has read it wedged (5q: the plugin follows its path, digs and places
 * nothing, holds no key, the bot on the ground and still), from its first look so until the walk moves on, is planned again or
 * ends; the watchdog says it (noteWalkWedged).
 */
const wedgedAt = new WeakMap<object, number>();

/**
 * 30f (docs/phases/30f.md): the ticks the turn toward a shot heard beside the walk wedged keeps its last look (aim.ts
 * AimOptions.keep): the plugin looks at its next node every tick of the wedge, and two ticks the physics caught up on come at once
 * (the drill's look trace: nearly every read after two), so a look of one tick was never read by the sight.
 */
export const WEDGE_TURN_KEEP_TICKS = 2;

/** 30f: the watchdog's word: the walk wedged since `since` (its first look so), or no longer (null). */
export function noteWalkWedged(bot: object, since: number | null): void {
  if (since === null) wedgedAt.delete(bot);
  else wedgedAt.set(bot, since);
}

/** 30f: the time nav.ts's watchdog first read the walk under way wedged, or null. */
export function walkWedgedSince(bot: object): number | null {
  return wedgedAt.get(bot) ?? null;
}

/** 30f: what wedgedStand reads of the walk under way (walkWedgedNow reads it off the bot). */
export interface WedgeReading {
  /** walkWedgedSince: the watchdog's first look that read the walk wedged, or null. */
  since: number | null;
  /** The pathfinder holds a path (isMoving). */
  moving: boolean;
  mining: boolean;
  building: boolean;
  /** A direction key or the jump held. */
  keys: boolean;
  onGround: boolean;
  /** The horizontal speed, blocks a tick. */
  speed: number;
}

/**
 * 30f (docs/phases/30f.md): whether the walk under way stands wedged: nav.ts's watchdog has read it so (`since`) and it is so
 * now: the plugin holds its path, digs and places nothing, holds no direction key nor the jump, the bot on the ground and still
 * (the watchdog's own reading, 5q). With `on` (edgeStepKnobs.wedged). Pure.
 */
export function wedgedStand(r: WedgeReading, on = edgeStepKnobs.wedged): boolean {
  return on && r.since !== null && r.moving && !r.mining && !r.building && !r.keys && r.onGround && r.speed < 0.01;
}

/** 30f: wedgedStand read off the bot. */
export function walkWedgedNow(bot: Bot): boolean {
  if (!edgeStepKnobs.wedged || !bot.entity) return false;
  const c = bot.controlState;
  const pf = bot.pathfinder as Partial<Pick<Bot["pathfinder"], "isMoving" | "isMining" | "isBuilding">> | undefined;
  const v = bot.entity.velocity;
  return wedgedStand({
    since: walkWedgedSince(bot),
    moving: !!pf?.isMoving?.(),
    mining: !!pf?.isMining?.(),
    building: !!pf?.isBuilding?.(),
    keys: !!c && (c.forward || c.back || c.left || c.right || c.jump),
    onGround: bot.entity.onGround,
    speed: v ? Math.hypot(v.x, v.z) : 0
  });
}
