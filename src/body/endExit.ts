// 14m, the owner's word (2026-11-29, translated): "in a default End run, after killing the dragon, the agent should
// always step into the portal in the middle so that it comes back to the overworld. That is the standard, and in
// Minecraft speedruns it is when the time stops, so it should always be done by default, unless the bot has a further
// task, e.g. going into an End city. For the eval runs this should be the end condition too: that it steps into the
// portal in the middle, so that when it is over it is straight back in the overworld." (docs/phases/14m.md)
//
// So, narrowly:
// - When: the End run (bowLock.ts isEndRun), in the End, the exit portal lit and no living dragon in the client's view,
//   with the dragon seen in this visit to the End (alive or dying: its death is one the bot was there for; an End whose
//   dragon died before the bot came is no kill of its own, and a later visit for an End city is not cut short). The game
//   lights the portal in the fountain round (0, 0) only once the dragon is dead (at the end of its death, about 10 s
//   after the killing blow; a respawned dragon takes the portal's blocks away again), so the lit portal after the dragon
//   is its death; a player knows where it is and sees it light. Not when the task's ask names more to do in the End
//   (setEndStay, from the goal's words: brain/endRun.ts endStayGoal: an End city, elytra, shulkers, the egg, a gateway,
//   chorus, purpur, the dragon's breath, the outer islands): then mc.enterPortal() at the fountain is the way home.
//   END_EXIT=off for the line.
// - Where: at the end of the portal fight (combat.ts attack with { atPortal: true }: its result says home), and between
//   programs or cutting a program's walk or wait (the reflexes' end_exit: a kill by another call or between programs, a
//   second visit, the agent idle after its task). The next program and a finish wait for a way home under way (body.ts
//   settled, the brain's finish), so neither cuts it off in the middle.
// - How: as a player does it: a walk to the fountain (goTo), then mc.enterPortal's way onto the bedrock rim and the step
//   in towards the middle (portal.ts enterEndPortal; no End kit there: endKitAtPortal is the way in's only). No command.
// - The credits (watchWinGame): the 1.21.11 server, at a player's first exit (the credits not seen yet), takes the player
//   out of the End and sends win_game with the value 0 (a constant 0 since the portal rework; the old servers sent 1 for
//   "credits not seen"). The 1.21.11 client shows the credits for any value and asks for the respawn when they end.
//   Mineflayer asks for it only at the value 1, so with 0 the bot stayed between the worlds for ever, out of the End's
//   level and in no other. A later exit of the same name (seenCredits kept in its player data) is a plain change of world,
//   no win_game. So the body asks for the respawn at once for every win_game Mineflayer leaves unanswered. WIN_RESPAWN=off
//   for the line.
//
// 21f, the owner's word after z21a (2026-12-06, docs/phases/21f.md): the model called finish 4.9 s after its plain mc.attack
// killed the dragon, before the portal lit, and the run ended in the End (false_claim). "But see to it that in such a case he
// still always, in any case, steps into the portal and waits there". finish is the model's general tool that ends any task;
// so, narrowly, only in the End after the dragon's death, three switches (homeKnobs, all off: the line):
// - atFinish: a finish in the End run with the dragon's death known in this visit (seen dying, the bot's own kill, or the
//   portal lit with no dragon in view) and nothing more named to do in the End asks the reflexes for the way home at once
//   (judgeEndExit's `asked`: the portal need not be lit yet) and waits until the bot is out of the End (homeAtFinish; the
//   brain's finish, loop.ts). A way home that failed is told to the model and the finish held (twice at most).
// - plainKill: a plain mc.attack that kills the dragon goes home in the same call, as the portal fight's does (combat.ts).
// - inPortal: the portal not lit yet and every dragon in view dead (its health gone; the dying flight's dragon at 1 health
//   still hurts what it touches), the way home walks into the fountain's basin, onto its bedrock floor, and stands there
//   until the portal lights under it and takes it, as a speedrunner waits (waitInBasin); lit, the line's step in from the
//   rim. A basin with no free cell out of the breath: the line's wait where it stands.
import type { Bot } from "mineflayer";
import { goals } from "mineflayer-pathfinder";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { isEndRun } from "./bowLock";
import { breathClouds, clearOf, STAY_SECONDS } from "./breath";
import { eyesInWater } from "./breathing";
import { callsInFlight } from "./calls";
import { throwIfAborted, waitFor, type ActionContext } from "./context";
import { dragonPhase, isDragon } from "./dragon";
import { ActionError } from "./errors";
import { choreCut } from "./gearDanger";
import { defaultNavTimeout, goTo, roundPos, runGoal, stopNavigation, walkHome } from "./nav";
import { enterPortal } from "./portal";
import { isDead } from "./threats";
import { safetyOf } from "./tidy";

/** The way home after the dragon (END_EXIT=off: the line, the bot stays in the End). */
export const endExitOn = (): boolean => (process.env.END_EXIT ?? "on").trim().toLowerCase() !== "off";
/** The respawn asked for at a win_game Mineflayer leaves unanswered (WIN_RESPAWN=off: the line, the bot stays between the worlds). */
export const winRespawnOn = (): boolean => (process.env.WIN_RESPAWN ?? "on").trim().toLowerCase() !== "off";

/**
 * 21f, the owner's word after z21a (the header): after the dragon's death always into the exit portal and wait there, a
 * finish too. atFinish: a finish in the End after the death takes the bot home first (homeAtFinish); plainKill: a plain
 * mc.attack's kill goes home in the call (combat.ts); inPortal: the portal not lit yet, into its basin to wait (goHome).
 */
export const homeKnobs = { atFinish: true, plainKill: true, inPortal: true };

/** The portal waited for this long (the dying dragon's flight to the portal and its 10 s). */
export const PORTAL_WAIT_MS = 60_000;
/** The reflexes' way home at most this long (the walk across the island, the step in, the trip). */
export const EXIT_REACTION_MS = 180_000;
/** Farther than this across from the portal's middle, a walk to the fountain first (goTo's way); nearer, enterPortal's own. */
export const FOUNTAIN_NEAR = 12;
/** The walk to the fountain ends within this of its middle (out of the portal's blocks: they are within 2.3). */
const FOUNTAIN_RANGE = 6;
/** A failed way home is not tried again by the reflexes for this long. */
export const FAIL_AGAIN_MS = 30_000;
/** A program cut for the way home not again within this. */
export const CUT_AGAIN_MS = 60_000;
/** The portal looked for at most this often by the reflexes. */
const LOOK_MS = 1000;
/** The calls the way home may cut into (a walk or a wait). */
const CUT_CALLS: ReadonlySet<string> = new Set(["goTo", "wait"]);
/** The dragon's phase while it dies (dragon.ts dragonPhase). */
const DYING_PHASE = 9;
/** 21f: a finish asks the reflexes for the way home for this long (started again within it after a failure or a cut). */
export const FINISH_HOME_MS = 180_000;
/** 21f: the portal lit with the bot in its basin and not taken within this: the step in from the rim instead. */
const TAKEN_MS = 3000;
/** 21f: after the trip, the ground under the feet in the new world waited for at most this long. */
const ARRIVAL_MS = 10_000;
/**
 * 21f (homeKnobs.atFinish): a way home cut from outside (a reflex took the body, the program's abort) is not a failed one: tried
 * again after this, not after FAIL_AGAIN_MS (the drill's plain attack, cut on its walk into the basin, held the finish's ask 29 s).
 */
const CUT_HOME_AGAIN_MS = 2000;

/**
 * The fountain's portal cells round its pillar at (0, 0), as the game lays them (every cell within 2.5
 * of the middle on the portal's level, the middle the pillar's): 20 cells, all at one height.
 */
export const FOUNTAIN_CELLS: ReadonlyArray<{ dx: number; dz: number }> = (() => {
  const cells: Array<{ dx: number; dz: number }> = [];
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) if ((dx !== 0 || dz !== 0) && dx * dx + dz * dz < 6.25) cells.push({ dx, dz });
  return cells;
})();
/** Where the portal's level is looked for: the End's island lays it at the ground of (0, 0). */
const PORTAL_LOWEST_Y = 0;
const PORTAL_HIGHEST_Y = 200;

/** The lit cells of the exit portal from a block lookup (pure): end_portal in the fountain's cells at the level (1, y, 0) has one; `hint` is tried first. */
export function litFountain(nameAt: (x: number, y: number, z: number) => string | null, hint: number | null = null): { y: number; cells: Vec3Like[] } | null {
  const level = (y: number): { y: number; cells: Vec3Like[] } | null => {
    const cells = FOUNTAIN_CELLS.filter((c) => nameAt(c.dx, y, c.dz) === "end_portal").map((c) => ({ x: c.dx, y, z: c.dz }));
    return cells.length > 0 ? { y, cells } : null;
  };
  if (hint !== null) {
    const at = level(hint);
    if (at) return at;
  }
  for (let y = PORTAL_HIGHEST_Y; y >= PORTAL_LOWEST_Y; y--) if (nameAt(1, y, 0) === "end_portal" || nameAt(0, y, 1) === "end_portal") return level(y);
  return null;
}

/** What a cell of the basin may hold for the bot to stand in it: nothing solid (lit, the portal's own blocks). */
const OPEN_CELL: ReadonlySet<string> = new Set(["air", "cave_air", "end_portal"]);

/**
 * 21f: the fountain's basin as the game lays it, lit or not (pure, from a block lookup; `hint` tried first): its level (the
 * portal's cells' level) and the cells of it free to stand in (bedrock under, the feet's and the head's cell open). The level:
 * the pillar's bedrock at (0, y, 0) over the floor's at (0, y - 1, 0), the rim's bedrock 3 out on an axis, and an axis cell
 * beside the pillar open over bedrock. A cell holding a block (z21a: end stone at (-2, 62, 0) and (2, 62, 0)) is not free.
 */
export function basinOf(nameAt: (x: number, y: number, z: number) => string | null, hint: number | null = null): { y: number; cells: Vec3Like[] } | null {
  const open = (x: number, y: number, z: number): boolean => OPEN_CELL.has(nameAt(x, y, z) ?? "");
  const isLevel = (y: number): boolean =>
    nameAt(0, y, 0) === "bedrock" &&
    nameAt(0, y - 1, 0) === "bedrock" &&
    [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([x, z]) => nameAt(x, y, z) === "bedrock") &&
    [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([x, z]) => open(x, y, z) && nameAt(x, y - 1, z) === "bedrock");
  const at = (y: number): { y: number; cells: Vec3Like[] } => ({
    y,
    cells: FOUNTAIN_CELLS.filter((c) => nameAt(c.dx, y - 1, c.dz) === "bedrock" && open(c.dx, y, c.dz) && open(c.dx, y + 1, c.dz)).map((c) => ({ x: c.dx, y, z: c.dz }))
  });
  if (hint !== null && isLevel(hint)) return at(hint);
  for (let y = PORTAL_HIGHEST_Y; y > PORTAL_LOWEST_Y; y--) if (isLevel(y)) return at(y);
  return null;
}

/** 21f: the fountain's basin as the client has it (basinOf), or null (not loaded); its level kept as the portal's. */
export function fountainBasin(bot: Bot): { y: number; cells: Vec3Like[] } | null {
  const book = bookOf(bot);
  const p = new Vec3(0, 0, 0);
  const found = basinOf((x, y, z) => {
    p.x = x;
    p.y = y;
    p.z = z;
    return bot.blockAt(p)?.name ?? null;
  }, book.portalY);
  if (found) book.portalY = found.y;
  return found;
}

/** The dragon as the client has it: alive, dying (its phase 9, or its health gone), or none in view. */
export type DragonState = "alive" | "dying" | "none";

/** The dragon's state from what the client knows of it (pure: each dragon's phase and whether it is dead). */
export function dragonStateOf(dragons: ReadonlyArray<{ phase: number | null; dead: boolean }>): DragonState {
  if (dragons.some((d) => !d.dead && d.phase !== DYING_PHASE)) return "alive";
  return dragons.length > 0 ? "dying" : "none";
}

/** 21f: whether every dragon in view is dead, its health gone (pure; none in view: true). The dying flight (phase 9) keeps it at 1: its head and wings still hurt. */
export function harmlessOf(dragons: ReadonlyArray<{ dead: boolean }>): boolean {
  return dragons.every((d) => d.dead);
}

/**
 * 21f: the dragon's death known in this visit to the End (pure): seen dying (its flight to the portal, its health gone), the
 * bot's own kill, or, seen in this visit, gone now with the exit portal lit.
 */
export function deathKnownOf(s: { deathSeen: boolean; seen: boolean; dragon: DragonState; portalLit: boolean }): boolean {
  return s.deathSeen || s.dragon === "dying" || (s.dragon === "none" && s.seen && s.portalLit);
}

/** 21f (homeKnobs.atFinish): whether a finish takes the bot home first (pure): the way home due (homeDue), the death known, no dragon alive in view. */
export function finishHomeWanted(s: { on: boolean; due: boolean; deathKnown: boolean; dragon: DragonState }): boolean {
  return s.on && s.due && s.deathKnown && s.dragon !== "alive";
}

interface Book {
  /** The level the portal was last found at. */
  portalY: number | null;
  lookAt: number;
  quietUntil: number;
  cutQuietUntil: number;
  /** The way home under way, and when its limit is up. */
  underWay: { promise: Promise<string>; until: number } | null;
  /** 14m: what the task names to do in the End beyond the dragon (the brain's, from the goal), or null. */
  stay: string | null;
  /**
   * This visit to the End (since the last change of world): the dragon seen in it, and when it was last looked for; 21f: its
   * death seen in it (dying, or the bot's own kill).
   */
  visit: { dragonSeen: boolean; deathSeen: boolean; lookAt: number };
  /** 21f: a finish asks for the way home until this time (homeAtFinish), 0 when none asks. */
  askedUntil: number;
  /** 21f: what the last way home came to, and when. */
  lastWay: { text: string; at: number } | null;
}
const books = new WeakMap<object, Book>();
function bookOf(bot: object): Book {
  let b = books.get(bot);
  if (!b) books.set(bot, (b = { portalY: null, lookAt: 0, quietUntil: 0, cutQuietUntil: 0, underWay: null, stay: null, visit: { dragonSeen: false, deathSeen: false, lookAt: 0 }, askedUntil: 0, lastWay: null }));
  return b;
}

/**
 * 14m: what the task names to do in the End beyond the dragon (brain/endRun.ts endStayGoal: "end_city", "elytra", ...), so
 * the bot stays after the kill; null for the default, the way home. Set by the brain at a task's start, and by tests.
 */
export function setEndStay(bot: object, why: string | null): void {
  bookOf(bot).stay = why;
}

export function endStayOf(bot: object): string | null {
  return bookOf(bot).stay;
}

/** The exit portal's lit cells as the client has them, or null (not lit, or the fountain not loaded). */
export function exitPortal(bot: Bot): { y: number; cells: Vec3Like[] } | null {
  const book = bookOf(bot);
  const p = new Vec3(0, 0, 0);
  const found = litFountain((x, y, z) => {
    p.x = x;
    p.y = y;
    p.z = z;
    return bot.blockAt(p)?.name ?? null;
  }, book.portalY);
  if (found) book.portalY = found.y;
  return found;
}

/** The dragon as the client has it now (dragonStateOf). */
export function dragonNow(bot: Bot): DragonState {
  const dragons = Object.values(bot.entities)
    .filter((e): e is Entity => isDragon(e) && !!e.position)
    .map((e) => ({ phase: dragonPhase(bot, e), dead: isDead(bot, e) }));
  return dragonStateOf(dragons);
}

/** 21f: every dragon in view dead, its health gone, or none in view (harmlessOf). */
export function dragonHarmless(bot: Bot): boolean {
  return harmlessOf(
    Object.values(bot.entities)
      .filter((e): e is Entity => isDragon(e) && !!e.position)
      .map((e) => ({ dead: isDead(bot, e) }))
  );
}

/**
 * The dragon looked for in this visit to the End (at most once a LOOK_MS, until seen): whether it has been seen, alive or
 * dying. Out of the End nothing is seen; a change of world begins a new visit (watchEndVisits). 21f: looked for until its
 * death is seen too (the visit's deathSeen).
 */
export function dragonSeenHere(bot: Bot, now = Date.now()): boolean {
  const visit = bookOf(bot).visit;
  if (normalizeDimension(bot.game?.dimension) !== "the_end") return false;
  if ((!visit.dragonSeen || !visit.deathSeen) && now >= visit.lookAt) {
    visit.lookAt = now + LOOK_MS;
    const state = dragonNow(bot);
    if (state !== "none") visit.dragonSeen = true;
    if (state === "dying") visit.deathSeen = true;
  }
  return visit.dragonSeen;
}

/** 21f: the dragon's death known in this visit to the End (deathKnownOf); out of the End, none. */
export function dragonDeathKnown(bot: Bot): boolean {
  if (normalizeDimension(bot.game?.dimension) !== "the_end") return false;
  const visit = bookOf(bot).visit;
  const seen = dragonSeenHere(bot);
  const dragon = dragonNow(bot);
  if (dragon === "dying") visit.deathSeen = true;
  return deathKnownOf({ deathSeen: visit.deathSeen, seen, dragon, portalLit: dragon === "none" && seen && exitPortal(bot) !== null });
}

/** 14m: each change of world (mineflayer's respawn: a portal, a death's respawn, a teleport) begins a new visit. Once per bot (Body). */
export function watchEndVisits(bot: Bot): void {
  bot.on("respawn", () => {
    bookOf(bot).visit = { dragonSeen: false, deathSeen: false, lookAt: 0 };
  });
}

/**
 * Whether this task goes home after the dragon: the End run, in the End, alive, nothing more named to do in the End, the
 * dragon seen in this visit (`killed`: the portal fight's kill, seen there).
 */
export function homeDue(bot: Bot, killed = false): boolean {
  if (!bot.entity || bot.health <= 0 || normalizeDimension(bot.game?.dimension) !== "the_end") return false;
  // 21f: the kill seen is its death known too (homeAtFinish, waitInBasin).
  if (killed) {
    bookOf(bot).visit.dragonSeen = true;
    bookOf(bot).visit.deathSeen = true;
  }
  // Looked for whatever the task and the knob say (the server test's stay: a stay taken off after the kill goes home).
  const seen = dragonSeenHere(bot);
  if (!endExitOn() || !isEndRun(bot) || endStayOf(bot) !== null) return false;
  return seen;
}

/** 14m: the way home under way (the reflexes' or the fight's end), for a finish to wait for; null when none. */
export function homeUnderWay(bot: object): Promise<void> | null {
  const under = bookOf(bot).underWay;
  return under ? under.promise.then(
    () => undefined,
    () => undefined
  ) : null;
}

/** 14m: how long a way home under way may still take (its limit), 0 when none: the next program waits that long (body.ts settled). */
export function homeHoldLeftMs(bot: object, now = Date.now()): number {
  const under = bookOf(bot).underWay;
  return under ? Math.max(0, under.until - now) : 0;
}

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

/**
 * The way home: waits for the exit portal to light (the dragon's death, up to PORTAL_WAIT_MS), walks to the fountain when
 * it is far (goTo), and steps into the portal towards its middle (portal.ts enterPortal: onto the rim, then in); the
 * credits are the win_game watcher's. Throws as enterPortal and goTo do; one at a time per bot (a second call waits for
 * the first and says what it said). 21f (homeKnobs.inPortal): the dragon dead before the portal lights, into the
 * fountain's basin to wait there for it (waitInBasin).
 */
export async function goHome(ctx: ActionContext): Promise<string> {
  const { bot } = ctx;
  const book = bookOf(bot);
  if (book.underWay) return book.underWay.promise;
  const promise = (async (): Promise<string> => {
    const from = roundPos(bot.entity.position);
    const left = (): boolean => normalizeDimension(bot.game?.dimension) !== "the_end";
    // Out of the End already (the portal lit under the bot standing in the fountain): that was the way home.
    const gone = (): string => `went home through the exit portal: from ${fmt(from)} in the End to ${fmt(roundPos(bot.entity.position))} in the ${normalizeDimension(bot.game?.dimension)}`;
    // 21f: the death known and every dragon in view dead (its health gone): the basin's wait need not wait for the light.
    const basinWait = (): boolean => homeKnobs.inPortal && dragonDeathKnown(bot) && dragonHarmless(bot);
    const lit = await waitFor(ctx, () => (left() || (exitPortal(bot) && dragonNow(bot) === "none") || basinWait() ? true : null), PORTAL_WAIT_MS, 250);
    if (left()) return gone();
    if (!lit) throw new ActionError("not_found", `the exit portal in the middle of the island did not light within ${PORTAL_WAIT_MS / 1000} s (the dragon ${dragonNow(bot)})`);
    if (!exitPortal(bot)) {
      const waited = await waitInBasin(ctx, from);
      if (waited !== null) return waited;
      // Not taken there (no free cell out of the breath, or the bot off its cell as it lit): the line's wait, then its step in.
      const litNow = await waitFor(ctx, () => (left() || exitPortal(bot) ? true : null), PORTAL_WAIT_MS, 250);
      if (left()) return gone();
      if (!litNow) throw new ActionError("not_found", `the exit portal in the middle of the island did not light within ${PORTAL_WAIT_MS / 1000} s (the dragon ${dragonNow(bot)})`);
    }
    const portal = exitPortal(bot);
    if (!portal) throw new ActionError("not_found", "the exit portal's blocks are gone from the fountain");
    const p = bot.entity.position;
    if (Math.hypot(p.x - 0.5, p.z - 0.5) > FOUNTAIN_NEAR) {
      // The pillar's foot at the portal's level: the walk ends within FOUNTAIN_RANGE of it, at the fountain's edge.
      try {
        // Without the fountain's step cost (nav.ts walkHome): its 40 a step is for the dragon's landings.
        await walkHome(bot, () => goTo(ctx, { x: 0, y: portal.y + 1, z: 0 }, { range: FOUNTAIN_RANGE }));
      } catch (error) {
        // A walk that went into the portal ends with an error from the switched world.
        if (left()) return gone();
        throw error;
      }
      throwIfAborted(ctx);
    }
    if (left()) return gone();
    const here = bot.entity.position;
    const cell = [...portal.cells].sort((a, b) => Math.hypot(a.x + 0.5 - here.x, a.z + 0.5 - here.z) - Math.hypot(b.x + 0.5 - here.x, b.z + 0.5 - here.z))[0];
    const trip = await enterPortal(ctx, cell);
    return `went home through the exit portal: from ${fmt(from)} in the End, in at ${fmt(trip.from.position)}, to ${fmt(trip.position)} in the ${trip.to.dimension}`;
  })();
  book.underWay = { promise, until: Date.now() + EXIT_REACTION_MS };
  try {
    const text = await promise;
    book.lastWay = { text, at: Date.now() };
    return text;
  } catch (error) {
    const cut = ctx.signal.aborted || (error instanceof ActionError && error.code === "aborted");
    book.quietUntil = Date.now() + (cut && homeKnobs.atFinish ? CUT_HOME_AGAIN_MS : FAIL_AGAIN_MS);
    book.lastWay = { text: error instanceof Error ? error.message.slice(0, 300) : String(error), at: Date.now() };
    throw error;
  } finally {
    if (book.underWay?.promise === promise) book.underWay = null;
  }
}

/**
 * 21f (homeKnobs.inPortal): the exit portal not lit yet, the dragon dead: a walk to the fountain when it is far, into the
 * basin (the nearest free cell clear of every breath cloud for STAY_SECONDS) onto its bedrock floor, and a stand there until
 * the portal lights under the feet and takes the bot (a speedrunner's wait). The words of the way home when it went; null
 * when no cell is free, or the portal lit and the bot was not taken (the line's wait and step in from the rim follow).
 */
async function waitInBasin(ctx: ActionContext, from: Vec3Like): Promise<string | null> {
  const { bot } = ctx;
  const left = (): boolean => normalizeDimension(bot.game?.dimension) !== "the_end";
  const home = async (inAt: Vec3Like | null): Promise<string> => {
    // The ground under the feet in the new world (the credits' respawn, then its position), as enterPortal waits for it.
    await waitFor(ctx, () => (bot.blockAt(bot.entity.position.floored().offset(0, -1, 0)) !== null ? true : null), ARRIVAL_MS, 100);
    return `went home through the exit portal: from ${fmt(from)} in the End, ${inAt ? `stood in its basin at ${fmt(inAt)} until it lit` : "it lit as the bot came to it"}, to ${fmt(roundPos(bot.entity.position))} in the ${normalizeDimension(bot.game?.dimension)}`;
  };
  const basin = fountainBasin(bot);
  if (!basin) throw new ActionError("not_found", "the exit portal's fountain round (0, 0) is not in view (its chunks not loaded)");
  const p = bot.entity.position;
  if (Math.hypot(p.x - 0.5, p.z - 0.5) > FOUNTAIN_NEAR) {
    try {
      // Without the fountain's step cost (nav.ts walkHome), as the line's walk.
      await walkHome(bot, () => goTo(ctx, { x: 0, y: basin.y + 1, z: 0 }, { range: FOUNTAIN_RANGE }));
    } catch (error) {
      if (left()) return home(null);
      throw error;
    }
    throwIfAborted(ctx);
  }
  if (left()) return home(null);
  if (exitPortal(bot)) return null;
  const clouds = breathClouds(bot);
  const here = bot.entity.position;
  const cell = (fountainBasin(bot) ?? basin).cells
    .filter((c) => clouds.every((cloud) => clearOf(cloud, c, STAY_SECONDS)))
    .sort((a, b) => Math.hypot(a.x + 0.5 - here.x, a.z + 0.5 - here.z) - Math.hypot(b.x + 0.5 - here.x, b.z + 0.5 - here.z))[0];
  if (!cell) return null;
  try {
    const to = new Vec3(cell.x + 0.5, cell.y, cell.z + 0.5);
    await walkHome(bot, () => runGoal(ctx, new goals.GoalBlock(cell.x, cell.y, cell.z), defaultNavTimeout(bot.entity.position.distanceTo(to)), `walk into the exit portal's basin at ${fmt(cell)}`));
  } catch (error) {
    if (left()) return home(null);
    throw error;
  } finally {
    stopNavigation(bot);
  }
  if (left()) return home(null);
  const inAt = roundPos(bot.entity.position);
  let litAt = 0;
  await waitFor(
    ctx,
    () => {
      if (left()) return true;
      if (exitPortal(bot)) {
        litAt ||= Date.now();
        if (Date.now() - litAt > TAKEN_MS) return true;
      }
      return null;
    },
    PORTAL_WAIT_MS,
    100
  );
  if (left()) return home(inAt);
  if (exitPortal(bot)) return null;
  throw new ActionError("not_found", `stood in the exit portal's basin at ${fmt(inAt)} for ${PORTAL_WAIT_MS / 1000} s and it did not light (the dragon ${dragonNow(bot)})`);
}

/** 21f: what a finish's way home came to (homeAtFinish): out of the End (`home`), and its words. */
export interface FinishHome {
  home: boolean;
  text: string;
}

/**
 * 21f (homeKnobs.atFinish), the owner's word after z21a: a finish in the End after the dragon's death (finishHomeWanted)
 * asks the reflexes for the way home at once (judgeEndExit's `asked`, the portal not lit yet allowed) for FINISH_HOME_MS,
 * and waits until the bot is out of the End, a way home under way to its end. Null when none is due (the knob off, out of
 * the End, no death known, a further task there, a dragon alive) and after a death on the way (the brain's then, as on the
 * line). `windowMs`: the ask's time (FINISH_HOME_MS; the unit tests' shorter).
 */
export async function homeAtFinish(bot: Bot, windowMs = FINISH_HOME_MS): Promise<FinishHome | null> {
  if (!homeKnobs.atFinish || !bot.entity) return null;
  const due = homeDue(bot);
  if (!finishHomeWanted({ on: homeKnobs.atFinish, due, deathKnown: due && dragonDeathKnown(bot), dragon: due ? dragonNow(bot) : "none" })) return null;
  const book = bookOf(bot);
  const from = roundPos(bot.entity.position);
  const t0 = Date.now();
  const inEnd = (): boolean => normalizeDimension(bot.game?.dimension) === "the_end";
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.on("death", onDeath);
  book.askedUntil = t0 + windowMs;
  book.lookAt = 0;
  try {
    while (!died && inEnd()) {
      const under = book.underWay;
      if (under) {
        await under.promise.then(
          () => undefined,
          () => undefined
        );
        continue;
      }
      if (Date.now() >= book.askedUntil) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  } finally {
    book.askedUntil = 0;
    bot.removeListener("death", onDeath);
  }
  if (died) return null;
  const last = book.lastWay && book.lastWay.at >= t0 ? book.lastWay.text : null;
  if (!inEnd()) return { home: true, text: last ?? `went home through the exit portal from ${fmt(from)} in the End` };
  return { home: false, text: last ?? `no way home began within ${windowMs / 1000} s (a danger at hand, a fight, the bot off the ground or its hand busy)` };
}

/**
 * 14m: at the end of the portal fight (combat.ts), the dragon killed: the way home when it is due (homeDue), else null.
 * Never throws for a failed way (its words instead, with the way to finish it); an abort goes on up.
 */
export async function homeAfterKill(ctx: ActionContext): Promise<string | null> {
  if (!homeDue(ctx.bot, true)) return null;
  try {
    return await goHome(ctx);
  } catch (error) {
    if (error instanceof ActionError && error.code === "aborted") throw error;
    return `the way home through the exit portal failed: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}; the body tries again between programs (or mc.enterPortal() within 16 of the fountain)`;
  }
}

/** What the reflexes weigh (pure, for the tests); the costly reads last. */
export interface EndExitWatch {
  stay: string | null;
  busy: boolean;
  calls: readonly string[];
  fighting: boolean;
  /** On the ground, the hand free, no dig or build under way, not in water or on a mount. */
  free: boolean;
  underWay: boolean;
  now: number;
  quietUntil: number;
  cutQuietUntil: number;
  unsafe: () => string | null;
  portal: () => { y: number; cells: number } | null;
  dragon: () => DragonState;
  /** 21f: a finish asks for the way home (homeAtFinish): the portal need not be lit, a dying dragon allowed. */
  asked?: boolean;
}

export interface EndExitCall {
  why: string;
  cut: boolean;
}

/** Whether the reflexes take the bot home now; null when not (pure). */
export function judgeEndExit(s: EndExitWatch): EndExitCall | null {
  if (s.stay !== null || s.underWay || s.now < s.quietUntil) return null;
  if (s.fighting || !s.free) return null;
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => CUT_CALLS.has(c))) return null;
    cut = true;
  }
  const portal = s.portal();
  if (!portal && !s.asked) return null;
  const dragon = s.dragon();
  if (s.asked ? dragon === "alive" : dragon !== "none") return null;
  if (s.unsafe()) return null;
  const cutWords = cut ? `, cutting into the program's ${s.calls.join(", ")}` : "";
  return {
    why: portal
      ? `the dragon dead, the exit portal in the middle lit (${portal.cells} blocks at y ${portal.y}): home through it, as a speedrun ends${cutWords}`
      : `the dragon dead and the task finished: home through the exit portal in the middle, into its basin to wait there until it lights, as a speedrun ends${cutWords}`,
    cut
  };
}

/** The tick's look (Reflexes.tick, before the chores): the way home to take now, or null. */
export function endExitWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): EndExitCall | null {
  if (!homeDue(bot)) return null;
  const book = bookOf(bot);
  if (now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  const calls = host.busy ? callsInFlight(bot) : [];
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !eyesInWater(bot) && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !(bot as unknown as { vehicle?: unknown }).vehicle;
  const call = judgeEndExit({
    stay: book.stay,
    busy: host.busy,
    calls,
    fighting: host.fighting,
    free,
    underWay: book.underWay !== null,
    now,
    quietUntil: book.quietUntil,
    cutQuietUntil: book.cutQuietUntil,
    unsafe: () => choreCut(safetyOf(bot)),
    portal: () => {
      const lit = exitPortal(bot);
      return lit ? { y: lit.y, cells: lit.cells.length } : null;
    },
    dragon: () => dragonNow(bot),
    asked: now < book.askedUntil
  });
  if (call?.cut) book.cutQuietUntil = now + CUT_AGAIN_MS;
  return call;
}

/** How a win_game is answered (pure): Mineflayer's own at the value 1, the body's otherwise ("none" with WIN_RESPAWN=off); null for any other game event. */
export function winGameAnswer(reason: unknown, value: unknown, on: boolean): "mineflayer" | "body" | "none" | null {
  if (reason !== 4 && reason !== "win_game") return null;
  if (value === 1) return "mineflayer";
  return on ? "body" : "none";
}

/**
 * 14m: the credits after the exit portal answered as the client answers them: the respawn asked for (client_command
 * perform_respawn) for every win_game Mineflayer leaves unanswered (game.js asks only at the value 1; the 1.21.11 server
 * sends 0). Each told as a bot event "win_game" (the trace's). Once per bot (Body).
 */
export function watchWinGame(bot: Bot): void {
  const client = (bot as unknown as { _client?: { on(event: string, listener: (packet: { reason?: unknown; gameMode?: unknown }) => void): void; write(name: string, params: unknown): void } })._client;
  if (!client) return;
  client.on("game_state_change", (packet) => {
    const answer = winGameAnswer(packet.reason, packet.gameMode, winRespawnOn());
    if (answer === null) return;
    if (answer === "body") {
      try {
        client.write("client_command", bot.supportFeature("respawnIsPayload") ? { payload: 0 } : { actionId: 0 });
      } catch {
        // the connection is gone: nothing to answer
      }
    }
    try {
      bot.emit("win_game" as never, `win_game ${String(packet.gameMode)}: ${answer === "body" ? "the respawn asked for by the body" : answer === "mineflayer" ? "the respawn asked for by Mineflayer" : "left unanswered (WIN_RESPAWN=off)"}` as never);
    } catch {
      // the trace's trouble only
    }
  });
}
