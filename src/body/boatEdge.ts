// Round 16g, the owner's word (2026-12-01), to "next step for the boat?": "The boat on the way too" (when
// a walk reaches a long stretch of water mid-way, it sets the carried boat there and rows; measured on z15d-s4's real
// sea). The standing rule (13f): never bridge over open water; swim; long stretches by boat; the boat picked up again after
// every ride.
//
// z15d-s4 (line 20e3637f, server 4, 181.3 min) and 15e's drill on its own sea (docs/phases/15e.md, section 5, open point 1):
// the stronghold search's leg began on land at (13346, 67, -11871), 50 blocks inland and 5 over the sea. goTo asks for the
// crossing once, at its start, with water within 4 (nav.ts rowAcross, boatWater.ts boatAcrossHelps on swim.ts waterRun, the
// line read at the feet's height): it saw none there, the walk went to the shore and the pathfinder swam on into the sea,
// boat or not (15e crafted one at the leg's start and carried it): 82 to 96 s swum in every arm, about 110 of the 918 blocks
// the run swam (the legs after it began in the sea, where the crossing rowed 160 in 27 to 40 s).
//
// So, narrowly, the crossing asked again where goTo's walk is about to step into the water (docs/phases/16g.md):
// - Where: the pathfinder's way (its live path, path_update) has a node in water among its next ones within EDGE_NEAR of
//   the bot, the bot on dry ground (on the ground, no water in the feet's cell or the one under them): the water's edge.
// - Long: the stretch of water that begins at that node on the straight line to the walk's target, its columns read as 15e's
//   seaRun reads them (boatCraft.ts wetColumn, from the node's height down to SEA_BELOW), BOAT_ACROSS_FROM or more
//   (boatAcrossHelps' measure): a shorter one stays a swim, as before.
// - Not riding, not while a reflex steers (the flight from drowned takes its own boat), a boat carried, the knob on, and at
//   most EDGE_TRIES a goTo, never again within EDGE_AGAIN_OFF of an edge where the boat could not be set or rowed.
// - Then: the walk stopped there (stopNavigation), the crossing as at goTo's start (boatWater.ts rowTo, 15e's way: from the
//   edge, a step to it, or afloat; the landing and the take-back, the fetch at once), and the walk on from where it got out.
// boatEdgeKnobs.edge off: the line (no look at the edge: the pathfinder swims the stretch).
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { SEA_BELOW, SEA_READ, wetColumn } from "./boatCraft";
import { carriedBoat } from "./boatDrop";
import { BOAT_ACROSS_FROM, noteBoatWater } from "./boatWater";
import { holdsWater } from "./breathing";
import type { ActionContext } from "./context";
import { stopNavigation } from "./nav";
import { reactingOf } from "./reacting";

/** `edge`: the walk stopped at the water's edge for a carried boat before a long stretch (off: the line). */
export const boatEdgeKnobs = { edge: true };
/** The first node in water this near the bot (across, to its cell's middle) is the edge: a step or two on. */
export const EDGE_NEAR = 2.5;
/** The path's next nodes looked at for water (the plugin's path, shifted as it walks). */
export const EDGE_LOOK_NODES = 4;
/** Stops at an edge one goTo makes at most. */
export const EDGE_TRIES = 3;
/** No stop again within this of an edge where the boat was not set or rowed (the walk swims on from there, as before). */
export const EDGE_AGAIN_OFF = 8;

type At = Parameters<typeof wetColumn>[0];

/**
 * The stretch of water on the straight line from `node` (a node in the water: the walk's first) toward `to` that begins at
 * the node's own column (pure): its columns read as seaRun's (wetColumn from the node's height down to `below`), one after
 * another until the first that is not water, up to `read`. `open`: still water where the read stopped short of `to`.
 */
export function stretchAhead(at: At, node: Vec3Like, to: { x: number; z: number }, below = SEA_BELOW, read = SEA_READ): { run: number; open: boolean } {
  const fx = Math.floor(node.x) + 0.5;
  const fz = Math.floor(node.z) + 0.5;
  const dx = to.x - fx;
  const dz = to.z - fz;
  const len = Math.hypot(dx, dz);
  const n = Math.min(read, Math.floor(len));
  const y0 = Math.floor(node.y);
  let run = 0;
  for (let k = 0; k <= n; k++) {
    const x = k === 0 ? Math.floor(node.x) : Math.floor(fx + (dx * k) / len);
    const z = k === 0 ? Math.floor(node.z) : Math.floor(fz + (dz * k) / len);
    if (!wetColumn(at, x, z, y0, below)) return { run, open: false };
    run++;
  }
  return { run, open: n < len };
}

/** What the watch weighs at a tick (pure, for the tests). */
export interface EdgeLook {
  on: boolean;
  boatCarried: boolean;
  reacting: boolean;
  riding: boolean;
  /** On the ground, no water in the feet's cell or the one under them. */
  dry: boolean;
  feet: Vec3Like;
  /** The plugin's way ahead, its next node first. */
  path: ReadonlyArray<Vec3Like>;
  /** Whether a node's cell holds water. */
  wet: (node: Vec3Like) => boolean;
  tries: number;
  /** Where a stop at an edge set or rowed no boat. */
  failedAt: ReadonlyArray<Vec3Like>;
  /** The stretch that begins at a node (stretchAhead). */
  stretch: (node: Vec3Like) => { run: number; open: boolean };
}

/** Whether to stop the walk at the water's edge for the boat: the first node in water and the stretch from it, or null (pure). */
export function judgeEdge(s: EdgeLook): { node: Vec3Like; run: number; open: boolean } | null {
  if (!s.on || !s.boatCarried || s.reacting || s.riding || !s.dry || s.tries >= EDGE_TRIES) return null;
  const node = s.path.slice(0, EDGE_LOOK_NODES).find((p) => s.wet(p));
  if (!node) return null;
  if (Math.hypot(Math.floor(node.x) + 0.5 - s.feet.x, Math.floor(node.z) + 0.5 - s.feet.z) > EDGE_NEAR) return null;
  if (s.failedAt.some((p) => Math.hypot(p.x - s.feet.x, p.z - s.feet.z) <= EDGE_AGAIN_OFF)) return null;
  const sea = s.stretch(node);
  return sea.run >= BOAT_ACROSS_FROM ? { node, ...sea } : null;
}

/** One goTo's stops at the water's edge: how many, where one rowed nothing, and the one the watch just made. */
export interface EdgeState {
  tries: number;
  failedAt: Vec3Like[];
  fired: { at: Vec3Like; node: Vec3Like; run: number; open: boolean } | null;
}

export function edgeState(): EdgeState {
  return { tries: 0, failedAt: [], fired: null };
}

const fmt = (p: Vec3Like): string => `(${Math.round(p.x * 10) / 10}, ${Math.round(p.y * 10) / 10}, ${Math.round(p.z * 10) / 10})`;

/**
 * Watches a walk of goTo's toward `target` (each physics tick, the plugin's live path from path_update) and stops it at the
 * water's edge when judgeEdge says so: `state.fired` set, said in the trace, the navigation stopped (the walk then throws;
 * the caller rows). `stop` takes the watch off.
 */
export function watchTheEdge(ctx: ActionContext, target: { x: number; z: number }, state: EdgeState): { stop: () => void } {
  const { bot } = ctx;
  const at: At = (p) => bot.blockAt(p, false);
  let path: ReadonlyArray<Vec3Like> = [];
  /** The node last judged with a stretch too short: not read again while it stays the first in water. */
  let short = "";
  const onPath = (results: { path?: ReadonlyArray<Vec3Like> } | undefined): void => {
    path = results?.path ?? [];
  };
  const onReset = (): void => {
    path = [];
  };
  const onTick = (): void => {
    // Stopped: the walk kept standing until it ends (a leg's walk goes on past a stopped way to its next, walkLegs.ts).
    if (state.fired) {
      if (bot.pathfinder.goal) stopNavigation(bot);
      return;
    }
    if (ctx.signal.aborted || !boatEdgeKnobs.edge || path.length === 0 || !bot.entity) return;
    if (!(bot.pathfinder as unknown as { isMoving(): boolean }).isMoving()) return;
    const feet = bot.entity.position;
    const dry = bot.entity.onGround && !holdsWater(bot.blockAt(feet.floored())) && !holdsWater(bot.blockAt(feet.offset(0, -1, 0).floored()));
    const judged = judgeEdge({
      on: boatEdgeKnobs.edge,
      boatCarried: carriedBoat(bot) !== null,
      reacting: reactingOf(bot) !== null,
      riding: !!(bot as unknown as { vehicle?: unknown }).vehicle,
      dry,
      feet,
      path,
      wet: (p) => holdsWater(bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)))),
      tries: state.tries,
      failedAt: state.failedAt,
      stretch: (node) => {
        const key = `${node.x},${node.y},${node.z}`;
        if (key === short) return { run: 0, open: false };
        const sea = stretchAhead(at, node, target);
        if (sea.run < BOAT_ACROSS_FROM) short = key;
        return sea;
      }
    });
    if (!judged) return;
    state.fired = { at: { x: feet.x, y: feet.y, z: feet.z }, node: judged.node, run: judged.run, open: judged.open };
    noteBoatWater(bot, `at the water's edge at ${fmt(feet)} on the way to (${Math.round(target.x)}, ${Math.round(target.z)}): ${judged.run}${judged.open ? "+" : ""} blocks of open water from (${judged.node.x}, ${judged.node.y}, ${judged.node.z}): the walk stopped for the boat`);
    stopNavigation(bot);
  };
  bot.on("path_update" as never, onPath as never);
  bot.on("path_reset" as never, onReset as never);
  bot.on("goal_reached" as never, onReset as never);
  bot.on("physicsTick", onTick);
  return {
    stop: () => {
      bot.removeListener("path_update" as never, onPath as never);
      bot.removeListener("path_reset" as never, onReset as never);
      bot.removeListener("goal_reached" as never, onReset as never);
      bot.removeListener("physicsTick", onTick);
    }
  };
}
