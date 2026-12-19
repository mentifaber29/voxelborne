import { worldOf } from "../body/buildHands";
import { keepClear, type KeptSite } from "../body/keepClear";
import { SITE_RULES_SAID } from "../body/siteRules";
import { inventoryCount } from "../body/items";
import type { ToolDefinition } from "../brain/llm/types";
import { Waker, combineHandlers, type ToolHandler } from "../brain/toolHandler";
import { routed, type TaskRoute } from "../brain/router";
import { setDynamicCondition, type Condition } from "../core/conditions";
import type { Vec3Like } from "../core/worldState";
import { isBuildingGoal, isTownGoal } from "./goals";
import { BuildTools, buildAidsFor, buildTaskTools, buildToolsSetting, designerFromEnv, taskToolsOf, vanillaBuild, type BuildAidScope, type BuildBody, type BuildToolsOptions, type BuildToolsSetting } from "./agentTools";
import { buildAssistAllowed } from "../core/vanilla";
import { blockDataFor, type BlockData } from "./blockData";
import { isAir, isLiquid, isReplaceable, isUnseen, sameGround, type BlockState } from "./blockState";
import { diffStructure, type DiffCell } from "./diff";
import { describeBuild, type BuildFailure, type BuildReport } from "./execute";
import { StructureLibrary, sizeText } from "./library";
import { materialBill } from "./materials";
import { PlannerClient, PlannerError, originOf, type PackageReport, type PlanView, type PlotEntrance, type WallChoice, type WallFacts, type WorkPackage } from "./planner";
import { eachCell, type Structure } from "./schematic";
import { TownTools, type TownToolsOptions } from "./townTools";
import { botWorldReader, startWorldApi, teamWorldReader, worldApiAnswerer, type WorldApiServer, type WorldReader } from "./worldApi";
import { agentChannel, lentEyes, startWorldEyes, worldOfChannel, type WorldEyes } from "./worldEyes";
import { processWorldKey, worldSeenOf } from "../core/worldSeen";

/**
 * The planner's work packages as the agent's tools (round w5). The pipeline's planner decides what
 * goes where (a building's foundation, the building, the roads); in survival it hands each target
 * box to agents as a package (src/build/planner.ts). The model only picks a package and follows
 * it: `work_packages` lists what is open, `take_package` claims one and starts building it with
 * w3's build tools, which it carries on with (wait_build, build_status, build_stop). The building
 * is code (w2's executor and the body's hands), and so is the report back: while a package's
 * build runs its progress goes to the planner every few seconds, and when it ends, whether it is
 * built, handed back unfinished (what is left, what is missing) or cannot be built.
 *
 * A handler over BuildTools rather than tools inside it: agentTools.ts is w3's and w4's. The
 * build's end and its report come through the build tools' `onEnded`, the progress from a diff of
 * the package's box against the world, as build_status reckons it.
 */

export interface PackageToolsOptions {
  body: BuildBody;
  data: BlockData;
  library: StructureLibrary;
  planner: PlannerClient;
  /** The agent's name at the planner (the bot's). */
  agent: string;
  /** The tools' and the hands' events (a trace); package records are `build_*` records for w7's dashboard. */
  log?: (event: Record<string, unknown>) => void;
  /** How often a running package's progress goes to the planner. Default 15 s. */
  reportEveryMs?: number;
  /** Passed on to the build tools. */
  cleanupMs?: number;
  designer?: BuildToolsOptions["designer"];
  /** The build's state setter (src/build/stateSetter.ts). */
  setState?: BuildToolsOptions["setState"];
  /** Placing from afar (BUILD_PLACE=remote). */
  place?: BuildToolsOptions["place"];
  /** Server commands on the bot's server (BuildToolsOptions.commands). */
  commands?: BuildToolsOptions["commands"];
  /**
   * A sub-agent's tools (w6): with no settlement of its own and none another agent of the process
   * asked for yet, work_packages still waits (its parent asks the planner soon).
   */
  followsOthers?: boolean;
  /** Where a build's materials come from (BuildToolsOptions.supply; BUILD_SUPPLY=given for tests of building). */
  supply?: BuildToolsOptions["supply"];
  /** The owner's budget for designs (BuildToolsOptions.usage, w9). */
  usage?: BuildToolsOptions["usage"];
  /** How the build tools are made (a test's fake build); default w3's BuildTools. */
  makeBuildTools?: (options: BuildToolsOptions) => BuildTools;
  /**
   * Serve the planner's world API from this agent's bot on this port, from the first
   * plan_settlement on (AGENT_WORLD_API_PORT): the planner's one world API, which it reads
   * what has no channel through. Since eyes1 that is a settlement of before and one made on the
   * planner's own page; the agent's own settlements are read through its eyes (below). Without
   * it a world API is served elsewhere (npm run world-api).
   */
  worldApiPort?: number;
  /**
   * eyes1: false for no eyes (the settlement is then asked for with no channel and read through the
   * planner's one world API, as before the round). Default: this agent fetches the planner's
   * questions about its settlement's ground and answers them from its own bots.
   */
  eyes?: boolean;
  /** eyes1: the readers a settlement's ground is read through; default this agent's own bot and the bots of its process that lend theirs. */
  readers?: () => readonly WorldReader[];
  /**
   * eyes1: the world this agent is in. Default (eyes1b): the name the process's memory has for it (processWorldKey),
   * and where the process keeps no memory by world, the hashed seed its client was told at the join.
   */
  world?: () => string | null;
  /** The most buildings a plan_settlement asks for (BUILD_SETTLEMENT_PLOTS); none unless set. */
  maxPlots?: number;
  /** How often a settlement's plan is looked at while it is not finished. Default 10 s. */
  planPollMs?: number;
}

const NO_PLANS: ReadonlySet<string> = new Set();
/** eyes1: how long the plans of other worlds' settlements are kept before the planner is asked again. */
const OTHER_WORLDS_MS = 15_000;

/** eyes1: a settlement of before at the planner that is not finished: its plan, and the channel its ground is read under (null: the planner's one world API). */
interface Held {
  plan: PlanView;
  channel: string | null;
}

/** A settlement this agent asked the planner for. */
/**
 * The settlements the agents of this process asked their planner for, by its URL (w6): a
 * sub-agent that builds its parent's packages has none of its own, and its work_packages waits
 * while one of these is still at work, as the parent's does for its own.
 */
const SETTLEMENTS_IN_PROCESS = new Map<string, Set<Settlement>>();

/**
 * An open package held for the agent of this process that listed it first, for a while (w6: four
 * agents waiting for the next package woke at once, and three lost the claim, a model call each).
 * The others do not see it while it is held, and their waits go on.
 */
const HELD = new Map<string, { agent: string; until: number }>();
const HOLD_MS = 30_000;

function heldByOther(id: string, agent: string): string | null {
  const h = HELD.get(id);
  return h && h.until > Date.now() && h.agent.toLowerCase() !== agent.toLowerCase() ? h.agent : null;
}

function release(agent: string, told = false): void {
  for (const [id, h] of HELD) if (h.agent.toLowerCase() === agent.toLowerCase()) HELD.delete(id);
  if (!told) tellTeam({ kind: "release", agent });
}

/**
 * mp1: a team may run in several processes (src/brain/spawn/workers.ts), and the holds and the
 * settlements above are each process's own. What changes here is therefore also told to the team's
 * other processes (shareWithTeam, set by the process's own start), and what they tell comes in
 * through fromTeam: a hold of an agent elsewhere, a settlement another process's agent asked for
 * (kept here as what a sub-agent reads of it: its plots' states, ended, done).
 */
export type TeamNews =
  | { kind: "hold"; id: string; agent: string; until: number }
  | { kind: "release"; agent: string }
  | { kind: "settlement"; url: string; planId: string; description: string; started: number; view: PlanView | null; done: boolean; ended: boolean; town?: string }
  | { kind: "settlement_gone"; url: string; planId: string };

let teamRelay: ((news: TeamNews) => void) | null = null;

function tellTeam(news: TeamNews): void {
  try {
    teamRelay?.(news);
  } catch {
    // the other processes hear the next change
  }
}

/** mp1: where this process's holds and settlements are told besides; null ends it. */
export function shareWithTeam(to: ((news: TeamNews) => void) | null): void {
  teamRelay = to;
}

/** mp1: what another process of the team told: taken, not passed on again. */
export function fromTeam(news: TeamNews): void {
  if (news.kind === "hold") {
    for (const [id, h] of HELD) if (h.agent.toLowerCase() === news.agent.toLowerCase()) HELD.delete(id);
    HELD.set(news.id, { agent: news.agent, until: news.until });
  } else if (news.kind === "release") release(news.agent, true);
  else {
    const all = SETTLEMENTS_IN_PROCESS.get(news.url) ?? new Set<Settlement>();
    for (const s of all) if (s.planId === news.planId && s.elsewhere) all.delete(s);
    // Never over this process's own (the same plan cannot be two processes', but a late echo could say so).
    if (news.kind === "settlement" && ![...all].some((s) => s.planId === news.planId)) {
      all.add({ planId: news.planId, description: news.description, started: news.started, view: news.view, done: news.done, ended: news.ended, condition: null, announced: true, timer: null, elsewhere: true, ...(news.town ? { town: news.town } : {}) });
    }
    if (all.size > 0) SETTLEMENTS_IN_PROCESS.set(news.url, all);
    else SETTLEMENTS_IN_PROCESS.delete(news.url);
  }
}

/** mp1: the settlements and holds of this process now: what a process that joins the team is told first. */
export function teamNewsNow(): TeamNews[] {
  const out: TeamNews[] = [];
  for (const [url, all] of SETTLEMENTS_IN_PROCESS) for (const s of all) out.push(settlementNews(url, s));
  for (const [id, h] of HELD) if (h.until > Date.now()) out.push({ kind: "hold", id, agent: h.agent, until: h.until });
  return out;
}

function settlementNews(url: string, s: Settlement): TeamNews {
  return { kind: "settlement", url, planId: s.planId, description: s.description, started: s.started, view: s.view, done: s.done, ended: s.ended, ...(s.town ? { town: s.town } : {}) };
}

/** ct21: a plan's density in an answer: said when it is not the normal one. */
export function densitySaid(density: unknown): string {
  if (density !== "dense" && density !== "loose") return "";
  return `, ${density} (${densityOf(density).clearance} blocks kept free round a building)`;
}

/**
 * ct48 (the owner, 2026-12-03): a package that is short of single blocks its build could not set
 * counts as built, the cells said. town4-s7: a smithy came back one cell short five times (a water
 * cauldron, ct47), its package stayed open, and the district's five streets waited for it for good.
 * "Single blocks": at most this share of the package's cells (one in a hundred: 7 of that smithy's
 * 611), one cell at least, and never the whole package.
 */
export const SHORT_SHARE = 0.01;

/**
 * The failures of the cells a build left, when the package counts as built all the same: the build
 * ended by itself (not stopped from outside), the builder lacks no item for what is left, the cells
 * are few (SHORT_SHARE), and each of them failed with an error of its own: not for lack of its block,
 * not held back for another cell that lacks one, not waiting for somebody to step out of it (ct41).
 * Null when the package is to be handed back.
 */
export function builtButFor(left: readonly DiffCell[], report: BuildReport | null, total: number, missing: Record<string, number>): BuildFailure[] | null {
  if (!report || report.stopped !== undefined || left.length === 0 || Object.keys(missing).length > 0) return null;
  if (left.length >= total || left.length > Math.max(1, Math.ceil(total * SHORT_SHARE))) return null;
  const out: BuildFailure[] = [];
  for (const cell of left) {
    const failed = report.failures.filter((f) => f.pos.x === cell.pos.x && f.pos.y === cell.pos.y && f.pos.z === cell.pos.z);
    const own = failed.filter((f) => !/carried|kept open as the way in|stands in \(/.test(f.why));
    if (own.length === 0) return null;
    out.push(own.at(-1)!);
  }
  return out;
}

/** How far round a planned building its ground is kept clear of an agent's own chest: the seam the planner grades. */
const SITE_MARGIN = 2;

/** w11: the ground a plan builds on, for keepClear.ts: every building with its seam, every road cell. */
export function sitesOf(view: PlanView, packages?: readonly Pick<WorkPackage, "kind" | "plotKey" | "box" | "status">[]): KeptSite[] {
  const out: KeptSite[] = [];
  // w21: a building's closed box is the box its package builds, not its plot's: the plot's origin is the ground it
  // was planned on, and the building begins below it (the town hall's plot at y 64, its foundation at 62 and its
  // floor at 63: a walk dug in under the floor, (159, 62, 82), and came up through a plank that was missing).
  const built = new Map<string, WorkPackage["box"]>();
  for (const p of packages ?? []) if (p.kind === "building" && p.status !== "cancelled" && Array.isArray(p.box) && p.box.length === 2) built.set(p.plotKey, p.box);
  for (const p of view.plots) {
    if (p.kind === "building" && p.origin && p.size.length === 3) {
      out.push({ name: p.key, min: { x: p.origin[0] - SITE_MARGIN, z: p.origin[2] - SITE_MARGIN }, max: { x: p.origin[0] + p.size[0] - 1 + SITE_MARGIN, z: p.origin[2] + p.size[2] - 1 + SITE_MARGIN } });
      // w17: and its own box, floor to roof, is nobody's to dig in or build in but its work packages' (keepClear.ts guardedAt).
      const box = built.get(p.key);
      if (box) out.push({ name: p.key, min: { x: box[0][0], z: box[0][2] }, max: { x: box[1][0], z: box[1][2] }, guard: { minY: box[0][1], maxY: box[1][1] } });
      // Told no packages (an older caller): the plot's rectangle, from its ground's height down to where a building begins.
      else if (!packages) out.push({ name: p.key, min: { x: p.origin[0], z: p.origin[2] }, max: { x: p.origin[0] + p.size[0] - 1, z: p.origin[2] + p.size[2] - 1 }, guard: { minY: p.origin[1] - GRADE_BELOW, maxY: p.origin[1] + p.size[1] - 1 } });
    }
    if (p.kind === "wall") {
      out.push(...wallSites(p));
      continue;
    }
    for (const c of p.roadCells ?? []) if (c.length === 2) out.push({ name: p.key, min: { x: c[0], z: c[1] }, max: { x: c[0], z: c[1] } });
    // w23: a road's cells are the road's: no program digs or sets a block there and no walk digs through them
    // (keepClear.ts guardedSite). Each cell of its line with its width round it, from under its bed to its lamps.
    for (const c of p.roadProfile ?? []) {
      const half = Math.max(0, Math.floor(((c.width ?? 1) - 1) / 2));
      out.push({ name: p.key, min: { x: c.x - half, z: c.z - half }, max: { x: c.x + half, z: c.z + half }, guard: { minY: c.y - ROAD_BELOW, maxY: c.y + ROAD_ABOVE }, road: true });
    }
  }
  return out;
}

/** A road's own cells below and above its surface: its bed, and a lamp on a post beside it. */
const ROAD_BELOW = 1;
const ROAD_ABOVE = 3;

/**
 * ct19: a piece of a town's wall (a tower, a stretch): its columns are kept clear as a road's are, and closed from
 * its foot to its top, so that no program takes its stones and no walk digs a way through it (the wall has gates).
 * A piece is hundreds of columns; they are told as rows, each row of neighbouring columns one site, closed up to the
 * row's highest column (a merlon stands one above the parapet beside it).
 */
function wallSites(p: PlanView["plots"][number]): KeptSite[] {
  const columns = p.roadProfile ?? [];
  if (columns.length === 0) return [];
  const foot = p.origin?.[1] ?? Math.min(...columns.map((c) => c.y)) - WALL_DOWN;
  const alongX = (p.size[0] ?? 0) >= (p.size[2] ?? 0);
  const rows = new Map<number, Array<{ at: number; y: number }>>();
  for (const c of columns) {
    const [row, at] = alongX ? [c.z, c.x] : [c.x, c.z];
    rows.set(row, [...(rows.get(row) ?? []), { at, y: c.y }]);
  }
  const out: KeptSite[] = [];
  for (const [row, cells] of [...rows.entries()].sort((a, b) => a[0] - b[0])) {
    cells.sort((a, b) => a.at - b.at);
    let from = 0;
    for (let i = 1; i <= cells.length; i++) {
      if (i < cells.length && cells[i]!.at === cells[i - 1]!.at + 1) continue;
      const run = cells.slice(from, i);
      const [low, high] = [run[0]!.at, run[run.length - 1]!.at];
      const min = alongX ? { x: low, z: row } : { x: row, z: low };
      const max = alongX ? { x: high, z: row } : { x: row, z: high };
      out.push({ name: p.key, min, max });
      out.push({ name: p.key, min, max, guard: { minY: foot, maxY: Math.max(...run.map((c) => c.y)) }, wall: true });
      from = i;
    }
  }
  return out;
}

/** How far under its lowest top a wall's piece is closed when the planner names no foot for it. */
const WALL_DOWN = 16;

/** How far below its plot's height a building's lowest layer lies at the most (its foundation under the ground it was planned on). */
const GRADE_BELOW = 2;

/**
 * What an ended settlement left unbuilt, for an agent (ct42): the plots the planner gave up after its
 * tries, with why, and that nothing is left to wait for. Exported for its test.
 */
export function endedWithout(view: PlanView | null): string {
  const gone = (view?.plots ?? []).filter((p) => p.status === "failed");
  if (gone.length === 0) return "Every plot is built.";
  const said = gone.map((p) => `${p.key} (${p.statusDetail || "failed"})`).join("; ");
  return `Every plot is built but ${gone.length === 1 ? "one" : gone.length}, which the planner tried and gave up: ${said}. It does not try ${gone.length === 1 ? "it" : "them"} again by itself, so there is nothing left to wait for: finish your task and say what was given up.`;
}

function settlementsOf(planner: PlannerClient): Settlement[] {
  const url = (planner as { url?: unknown }).url;
  return typeof url === "string" ? [...(SETTLEMENTS_IN_PROCESS.get(url) ?? [])] : [];
}

interface Settlement {
  planId: string;
  description: string;
  started: number;
  view: PlanView | null;
  /** Every plot applied. */
  done: boolean;
  /** Every plot ended (applied or failed), and no building waits for its acceptance any more. */
  ended: boolean;
  /** w17: buildings whose acceptance package is still out, and whether the agent was told of the round. */
  accepting?: number;
  acceptanceSaid?: boolean;
  /** The settlement built cell for cell, once done (an eval's success). */
  condition: Condition | null;
  announced: boolean;
  timer: NodeJS.Timeout | null;
  /** mp1: asked for by an agent of another process of the team; here only what that process told of it. */
  elsewhere?: boolean;
  /** ct2: the town this settlement is a district of (its id at the planner); absent for a settlement of its own. */
  town?: string;
}

/** The key under which a bot's settlement is registered as a condition (w5, for evals). */
export function settlementBuiltKey(botName: string): string {
  return `settlement-built:${botName}`;
}

const NOT_YET: Condition = { type: "any", of: [] };

interface Current {
  pkg: WorkPackage;
  structure: Structure;
  origin: Vec3Like;
  /** Cells to do when it was taken (all actions of the diff). */
  startLeft: number;
  /** Of them, blocks to place (or replace): what "placed" counts against. */
  startPlace: number;
  started: number;
  /** How the build of this package ended (the build tools' `onEnded`), once it has. */
  ended: { report: BuildReport | null; error: string | null } | null;
  /** The report loop; resolves after the final report. */
  done: Promise<void>;
  /** The planner called it back. */
  recalled: boolean;
  /** Takes the guard over what stands off the pathfinder again. */
  unguard: () => void;
}

/** A settlement's area is never under this many blocks a side; it has no upper limit (w14). */
export const SETTLEMENT_SIDE_MIN = 16;
/**
 * The first guess of the ground a building takes, its ways and the gaps between included: 21 by 21
 * blocks, a little more than the planner's own reckoning of an ordinary building (17 by 17,
 * the pipeline's site_summary). w13: an agent had asked for five buildings in 32 by 32, and the planner
 * made them four to seven blocks a side.
 */
export const GROUND_PER_BUILDING = 21 * 21;
/** What a planned building takes besides its own footprint, on each ground axis: the clearance round it and a way past. */
export const PLOT_GAP = 6;
/** The share of an area that is ways, shore and ground nobody builds on. */
export const AREA_SLACK = 1.3;
/** How often the area is set anew before the plan is taken as it is. */
export const FIT_ATTEMPTS = 4;

/**
 * ct21 (the owner, 2026-12-01: the buildings of the towns stood far apart): how close a settlement's buildings
 * stand, in three levels that the planner's composition chooses from what was asked for. The planner's own table
 * (the pipeline's `settlement_planner/density.py`, which says why these numbers); a test on each side holds them.
 * `ground`: the side of the ground a building is given for the first guess; `clearance`: the free blocks round a
 * plot that names none; `gap`: what a planned building takes besides its footprint when the area is set anew.
 */
export const DENSITIES = {
  dense: { ground: 16, clearance: 3, gap: 4 },
  normal: { ground: 21, clearance: 5, gap: PLOT_GAP },
  loose: { ground: 27, clearance: 8, gap: 9 }
} as const;
export type DensityName = keyof typeof DENSITIES;

/** The level by name; normal for none and for a name nobody knows (an older planner's plan says none). */
export function densityOf(name: unknown): (typeof DENSITIES)[DensityName] {
  return typeof name === "string" && name in DENSITIES ? DENSITIES[name as DensityName] : DENSITIES.normal;
}

/** The first guess of a square area for `buildings`, a side in whole blocks (47 for five at the normal density). */
export function squareFor(buildings: number, density?: unknown): number {
  const ground = densityOf(density).ground;
  return Math.max(SETTLEMENT_SIDE_MIN, Math.ceil(Math.sqrt(buildings * ground * ground)));
}

/**
 * The side of the square that the planned buildings need: their footprints with their gaps, and the slack; and
 * (ct23) the longest of them with a gap at both ends: a warehouse 34 long needs a square that long, however
 * little ground it and two huts take.
 */
export function sideFor(sizes: number[][], density?: unknown): number {
  const gap = densityOf(density).gap;
  const ground = sizes.reduce((sum, size) => sum + ((size[0] ?? 0) + gap) * ((size[2] ?? 0) + gap), 0);
  const longest = sizes.reduce((most, size) => Math.max(most, size[0] ?? 0, size[2] ?? 0), 0);
  return Math.max(SETTLEMENT_SIDE_MIN, Math.ceil(Math.sqrt(ground * AREA_SLACK)), longest > 0 ? longest + 2 * gap : 0);
}

/**
 * swall1 (the owner, 2026-12-15: "the wall shouldn't be bound to anything like a town, it should be chosen
 * freely"): a wall is a choice of any settlement. The planner's numbers for it (the
 * pipeline's `settlement_planner/town_wall.py` and `service/settlement_wall.py`; a test on each side holds
 * them): `border`: the blocks of every edge that the wall, its towers and the way along its inside take, which
 * no building stands on; `sideMin`: the least side of ground with a wall; and the wall walk's height.
 */
export const WALL = { border: 6, sideMin: 34, heightMin: 4, heightMax: 12 } as const;
const WALL_SIDES = ["north", "east", "south", "west"] as const;

/** plan_settlement's `wall` as the planner is asked for it: null for none, a sentence for one that is wrong. */
export function wallAsked(raw: unknown): WallChoice | null | string {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return "Error: wall is null, or the wall's material, height and gates.";
  const w = raw as Record<string, unknown>;
  const material = typeof w.material === "string" ? w.material.trim().replace(/^minecraft:/, "") : "";
  if (!material) return "Error: wall.material is the block the wall is built of (\"cobblestone\", \"stone_bricks\").";
  if (!Number.isInteger(w.height) || (w.height as number) < WALL.heightMin || (w.height as number) > WALL.heightMax) return `Error: wall.height is the blocks from the ground to the wall walk, a whole number from ${WALL.heightMin} to ${WALL.heightMax}.`;
  const named = Array.isArray(w.gates) ? w.gates : [];
  const wrong = named.find((side) => !(WALL_SIDES as readonly unknown[]).includes(side));
  if (wrong !== undefined) return `Error: wall.gates names sides (${WALL_SIDES.join(", ")}), not ${JSON.stringify(wrong)}.`;
  const gates = WALL_SIDES.filter((side) => named.includes(side));
  return { material, height: w.height as number, ...(gates.length > 0 ? { gates } : {}) };
}

/** What plan_settlement's answer says of the wall the planner laid. */
export function wallSaid(wall: WallFacts): string {
  const block = wall.material.replace(/^minecraft:/, "").replace(/_/g, " ");
  if (wall.pieces === 0) return `No wall was laid (${block}, ${wall.height} blocks to its wall walk, was asked for).`;
  const sides = wall.gates.map((gate) => gate.side);
  const gates = sides.length === 0 ? "no gate with a street through it" : `a gate with a street through it on the ${sides.length === 1 ? `${sides[0]} side` : `${sides.slice(0, -1).join(", ")} and ${sides[sides.length - 1]} sides`}`;
  return `The wall round it is the planner's (${block}, ${wall.height} blocks to its wall walk, ${wall.cells} blocks long, a tower at each corner, ${gates}): its ${wall.pieces} pieces come as work packages after the buildings. Build no wall, tower or gate of your own.`;
}

/**
 * w14 (the owner, 2026-11-30: "the settlement size adapts to the number of buildings rather, not the
 * building size to the settlement size"): after a plan on `side` whose buildings need `needed` and of
 * which `unplaced` found no place, the side to plan on next, or null when the plan stands. Something
 * unplaced: larger, at least what the buildings need. The first guess far too wide for what was
 * planned (many small huts): once, down to what they need.
 */
export function nextSide(side: number, needed: number, unplaced: number, attempt: number): number | null {
  if (unplaced > 0) return Math.max(needed, Math.ceil(side * 1.35));
  if (attempt === 0 && side > needed * 1.5) return Math.max(SETTLEMENT_SIDE_MIN, Math.ceil(needed * 1.1));
  return null;
}

/**
 * BUILD_SETTLEMENT_PLOTS: the most buildings one plan_settlement asks the planner for, for an owner
 * who wants a ceiling; none unless set (w14, the owner: a town of a thousand buildings is the
 * owner's to ask for, and takes the days it takes). It was 4 unless set and 16 at most, a
 * settlement being hours of work for one agent.
 */
export function settlementPlots(env: NodeJS.ProcessEnv = process.env): number | null {
  const raw = (env.BUILD_SETTLEMENT_PLOTS ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(`BUILD_SETTLEMENT_PLOTS is a whole number from 1, not ${JSON.stringify(env.BUILD_SETTLEMENT_PLOTS)}`);
  return n;
}

/** plan_settlement, with the owner's ceiling on its buildings said when there is one. */
function planTool(maxPlots: number | null): ToolDefinition {
  return maxPlots === null ? PLAN_TOOL : { ...PLAN_TOOL, description: `${PLAN_TOOL.description} At most ${maxPlots} buildings in one settlement here.` };
}

const PLAN_TOOL: ToolDefinition = {
  name: "plan_settlement",
  description:
    "Asks the build planner for a settlement, which you then build yourself. Describe it in your own words, as you would to an architect: how many buildings and what they are, their style and the materials (name blocks you can get, for example those in a chest near you), a road between them; and say how many buildings that is. Give the place. With width and depth null, x and z are the middle of the place, and the planner sets the area to fit the buildings it plans, larger for more or larger buildings; its answer names the area. With a width and a depth (an area its owner named), x and z are its north-west corner and the buildings have to fit it. No size is too large to ask for; the ground is read through your eyes, so stand in the place, and beyond about 150 blocks from you it stays unplanned until an agent stands there. The planner surveys the ground, places the buildings and the road, has each building designed, and cuts the work into packages: a building's foundation, the building, the road. The first packages come after a few minutes; build them with work_packages, take_package and wait_build until the planner has none left. A wall round the settlement is the planner's too, and not the architect's: when the task asks for one, give `wall` and leave the wall, its towers and its gates out of the description.",
  parameters: {
    type: "object",
    properties: {
      description: { type: "string", description: "The settlement in your words: \"three cottages of oak planks and cobblestone with a gravel road between them\". Houses at the size a player lives in (a cottage about 8 by 9 blocks, a hall larger); call one small or tiny only when its owner did." },
      buildings: { type: "integer", description: "How many buildings the description asks for." },
      x: { type: "integer", description: "The middle of the place (width and depth null), or the west edge of the area." },
      z: { type: "integer", description: "The middle of the place (width and depth null), or the north edge of the area." },
      width: { type: ["integer", "null"], description: "Blocks east, 16 or more, when the owner named an area; null: the planner sets the area to fit the buildings." },
      depth: { type: ["integer", "null"], description: "Blocks south, 16 or more; null with width." },
      blocks: {
        type: ["array", "null"],
        items: { type: "string" },
        description: "The blocks the buildings may be made of: those you can take (a chest's). Every building's design is told to use only these; a design with another block cannot be finished. null: the designer is free."
      },
      wall: {
        type: ["object", "null"],
        description: `A wall round the whole settlement, when the task asks for one (a wall, ramparts, a palisade round it): the planner lays it along the edge of the area, two blocks thick with a parapet, a tower at each corner and a gate where a street leaves, and hands it out as work packages after the buildings. The area is set ${2 * WALL.border} blocks wider for it. null: no wall.`,
        properties: {
          material: { type: "string", description: "The full block it is built of: \"cobblestone\", \"stone_bricks\", \"spruce_planks\". A wall round a village takes a few thousand blocks: name one you can get that many of." },
          height: { type: "integer", description: `Blocks from the ground to the wall walk, ${WALL.heightMin} to ${WALL.heightMax}.` },
          gates: { type: "array", items: { type: "string", enum: [...WALL_SIDES] }, description: "The sides with a gate (north, east, south, west), as the task says or the place wants them (toward a road, a harbour); empty: a gate on every side." }
        },
        required: ["material", "height", "gates"],
        additionalProperties: false
      }
    },
    required: ["description", "buildings", "x", "z", "width", "depth", "blocks", "wall"],
    additionalProperties: false
  }
};

const PACKAGE_TOOLS: ToolDefinition[] = [
  {
    name: "work_packages",
    description:
      "The build planner's work for you: a settlement it planned, cut into packages (a building's foundation, the building, a road), each a structure with its place that you build as you would with build_structure. Lists the open packages in the planner's order (build them in that order): id, what, where, how many blocks are still to do, and what of it you do not carry. Take one with take_package. While the planner still drafts and nothing is open, wait_seconds waits for the next package.",
    parameters: {
      type: "object",
      properties: { wait_seconds: { type: ["integer", "null"], description: "When nothing is open yet but the planner is still at work: wait up to this many seconds (10 to 600) for the next package. null: answer at once." } },
      required: ["wait_seconds"],
      additionalProperties: false
    }
  },
  {
    name: "take_package",
    description:
      "Claims a package at the planner and starts building it where the planner put it, as build_structure does (in the background: follow it with wait_build or build_status, stop it with build_stop). Its progress goes back to the planner by itself, and when the build ends the planner learns whether it is built, or what is left and missing (then the package is open again, for you or another agent). One package at a time.",
    parameters: {
      type: "object",
      properties: { id: { type: "string", description: "The package's id, as work_packages lists it (pkg_...)." } },
      required: ["id"],
      additionalProperties: false
    }
  }
];

/** fin1: the way out of a held finish, for a task that asked for the plan and not for the building. Model-facing text: measured (docs/phases/fin1.md). */
export const PLAN_ALONE = "If your task asks for the plan only and not for building it, call finish again and the task ends.";

export class PackageTools implements ToolHandler {
  readonly tools: readonly ToolDefinition[];
  readonly build: BuildTools;
  private current: Current | null = null;
  private readonly targets = new Map<string, Structure>();
  private news: string[] = [];
  private openCount: number | null = null;
  private heldFinish = false;
  /** chat5: the wait of work_packages can be woken, and wait_build through it. */
  private readonly waker = new Waker();
  private settlement: Settlement | null = null;
  private worldApi: WorldApiServer | null = null;
  /** eyes1: the planner's questions about the ground, fetched and answered here: by channel (its own, and a settlement's it went on with). */
  private readonly eyes = new Map<string, WorldEyes>();
  /** The plans of settlements asked for in this agent's world, as last read from the planner (thisWorld). */
  private elsewhere: { at: number; plans: ReadonlySet<string> } | null = null;
  /** eyes1: whether the bot's leaving is listened for (it ends the eyes), once for these tools. */
  private endWatched = false;
  private settlementHolds = 0;
  /** fin1: the last finish was held for the settlement that is not built, and none of these tools was called since. */
  private heldLast = false;
  /** w11: whether this agent has looked for a settlement of before (goOn), once. */
  private lookedBefore = false;
  /**
   * ct2: asked once, at the first work_packages of a task taken up again, before a settlement of
   * before is looked for: the town tools (townTools.ts) follow their district again. News for the model.
   */
  onFirstList: (() => Promise<string | null>) | null = null;
  /**
   * Per package this agent took: the cells it had to change at its first take ("x,y,z"): to place,
   * and to dig or drain too (w6: a later road's box held an earlier road's torch and dug it; the
   * check still wanted the torch).
   */
  private readonly toBuild = new Map<string, Set<string>>();

  constructor(private readonly options: PackageToolsOptions) {
    const make = options.makeBuildTools ?? ((o: BuildToolsOptions) => new BuildTools(o));
    this.build = make({
      body: options.body,
      data: options.data,
      library: options.library,
      onEnded: (ended) => {
        const c = this.current;
        if (c && ended.name === c.pkg.id) c.ended = { report: ended.report, error: ended.error };
      },
      ...(options.log ? { log: options.log } : {}),
      ...(options.cleanupMs ? { cleanupMs: options.cleanupMs } : {}),
      ...(options.designer ? { designer: options.designer } : {}),
      ...(options.setState ? { setState: options.setState } : {}),
      ...(options.place ? { place: options.place } : {}),
      ...(options.commands ? { commands: options.commands } : {}),
      ...(options.supply !== undefined ? { supply: options.supply } : {}),
      ...(options.usage ? { usage: options.usage } : {})
    });
    this.tools = [planTool(this.options.maxPlots ?? null), ...PACKAGE_TOOLS, ...this.build.tools];
  }

  /** For the planning step (w6): a settlement's packages can be built by several agents at once. */
  splitHint(): string | null {
    const s = this.settlement ?? settlementsOf(this.options.planner).at(-1) ?? null;
    const speed = this.build.remote
      ? "Builds are placed from afar, seconds to a minute a package: the planner's drafts (a few minutes a house), not the building, take most of the time, so more builders save little unless the packages are many."
      : "Builds are placed as a player places them, 5 to 20 minutes a house: agents building different houses at the same time save most of that.";
    const now = s?.view
      ? `A settlement is planned (${s.view.plots.length} plots: ${s.view.plots.map((p) => `${p.key} ${p.status}`).join(", ")}).`
      : "No settlement is planned yet: the parent asks the planner first (plan_settlement); a sub-agent started before that waits in work_packages for its packages.";
    return [
      "Building the build planner's settlement: the planner hands out its work packages (a building's foundation, the building, a road) in its order, as its drafts are ready and the ground they need is built. Any agent takes the next open one (work_packages, take_package, wait_build); a package one agent took is not open to the others, so several agents build different packages at the same time.",
      `Each build takes its blocks from what its agent carries and from the chests near by itself${this.build.fetches ? "" : " (here it does not: the agent brings them)"}: where chests hold the materials a builder has no setup to pay and needs nothing handed over. A part for a sub-agent: "build the work packages of the settlement until the planner has none left".`,
      // w11: a settlement from nothing. The hint said a builder needs nothing, the planning step made nine
      // builders and no gatherer, and with no chest at the site the team gave up after three foundations.
      `Where no chest holds the materials (the task names no store and the parent found none), they have to be gathered first: then give about half of the sub-agents gathering parts, each one kind of material with its amounts and the chest at the site to put it into ("Put 128 cobblestone and 64 stone into the chest at (x, y, z)": tools first, then mine, chop, craft or smelt), and the rest the building part. A builder whose package lacks blocks gathers them or waits for the gatherers; it does not give up.`,
      // site1 (the owner's rules for a building site, src/body/siteRules.ts): where the gathering and the store go.
      SITE_RULES_SAID,
      speed,
      now
    ].join(" ");
  }

  /** The non-vanilla aids of its build tools (BuildTools.aids). */
  get aids(): BuildTools["aids"] {
    return this.build.aids;
  }

  /** Whether a build of these tools runs now (the factory keeps a running build's set for the next task). */
  get running(): boolean {
    return this.build.running;
  }

  /** A package's build running now. */
  get building(): WorkPackage | null {
    return this.current && !this.current.ended ? this.current.pkg : null;
  }

  async execute(name: string, args: unknown): Promise<string> {
    const a = (args ?? {}) as Record<string, unknown>;
    // fin1: a call of these tools is work on the settlement, or a look at it: a finish after it is held anew.
    this.heldLast = false;
    switch (name) {
      case "plan_settlement":
        return this.planSettlement(a);
      case "work_packages":
        return this.list(typeof a.wait_seconds === "number" ? a.wait_seconds : 0);
      case "take_package":
        return this.take(typeof a.id === "string" ? a.id.trim() : "");
      case "wait_build": {
        const text = await this.build.execute(name, args);
        // The build may have just ended: its report to the planner first, so the answer says it.
        if (this.current && !this.build.running) await this.current.done;
        return this.withNews(text);
      }
      default:
        return this.withNews(await this.build.execute(name, args));
    }
  }

  wake(reason: string): boolean {
    const own = this.waker.wake(reason);
    return this.build.wake(reason) || own;
  }

  pending(): string | null {
    const parts = [this.build.pending(), ...this.takeNews()].filter((p): p is string => !!p);
    return parts.length > 0 ? parts.join("\n") : null;
  }

  context(): string {
    const inner = this.build.context();
    const c = this.current;
    if (!c || c.ended) return inner;
    return `${inner} It is the planner's package ${c.pkg.id} (${c.pkg.kind} of ${c.pkg.plotKey}); its progress goes to the planner by itself.`.trim();
  }

  holdFinish(success: boolean): string | null {
    const inner = this.build.holdFinish();
    if (inner) return inner;
    const s = this.settlement;
    if (success && s && !s.ended && this.settlementHolds < 3) {
      // The planner still drafts or packages are out: the settlement is not built yet.
      const open = (s.view?.plots ?? []).filter((p) => p.status !== "applied" && p.status !== "failed").map((p) => `${p.key} ${p.status}`);
      if (open.length === 0 && (s.accepting ?? 0) > 0) {
        this.settlementHolds++;
        return `The settlement is built but not accepted yet: ${s.accepting} acceptance package${s.accepting === 1 ? " waits" : "s wait"} for the last round: work_packages lists them; build them, you and your builders, until none is left.`;
      }
      // fin1 (2026-12-15, eyes1's trial: a task that asked for the plan and for no building was held
      // three times, by words that named no way out and told it to build): a task may ask for the plan
      // alone, and whether it does is the model's to read, not this code's. The hold says so, and a
      // finish called again with none of these tools called between is let through. A finish after
      // more work on the settlement is held again, three times in all as before (w5b: the model
      // finished while the drafts were still being made).
      if (this.heldLast) {
        this.heldLast = false;
        return null;
      }
      this.settlementHolds++;
      this.heldLast = true;
      return `The settlement is not built yet: ${open.join(", ") || "the planner is still at work"}. work_packages with wait_seconds waits for its next package; build them until none is left. ${PLAN_ALONE}`;
    }
    if (!success || this.heldFinish || !this.openCount) return null;
    this.heldFinish = true;
    return `The planner still has ${this.openCount} open work package${this.openCount === 1 ? "" : "s"}: work_packages lists them, take_package takes the next. If you cannot build them (materials you do not have), finish and say so.`;
  }

  /** Stops a running package (the task ended) and waits for its report to the planner. */
  async close(reason = "the task ended"): Promise<void> {
    await this.build.close(reason);
    await this.current?.done;
    if (this.settlement?.timer) clearInterval(this.settlement.timer);
    if (this.settlement) {
      for (const [url, all] of SETTLEMENTS_IN_PROCESS) if (all.delete(this.settlement)) tellTeam({ kind: "settlement_gone", url, planId: this.settlement.planId });
    }
    release(this.options.agent);
    await this.worldApi?.close();
    this.worldApi = null;
    this.shut();
  }

  /** The settlement asked for: surveyed, planned and drafted by the planner, then handed out as packages. */
  private async planSettlement(a: Record<string, unknown>): Promise<string> {
    const { planner, body, data, agent } = this.options;
    const s = this.settlement;
    if (s && !s.ended) return `Error: the planner is still at work on the settlement you asked for ("${s.description}"); build its packages first (work_packages).`;
    const description = typeof a.description === "string" ? a.description.trim() : "";
    if (!description) return "Error: describe the settlement.";
    if (!Number.isInteger(a.x) || !Number.isInteger(a.z)) return "Error: x and z are whole numbers.";
    const named = a.width !== null && a.width !== undefined;
    if (named !== (a.depth !== null && a.depth !== undefined)) return "Error: width and depth come together, or both are null (the planner then sets the area).";
    if (named && (!Number.isInteger(a.width) || !Number.isInteger(a.depth) || (a.width as number) < SETTLEMENT_SIDE_MIN || (a.depth as number) < SETTLEMENT_SIDE_MIN)) return `Error: an area is ${SETTLEMENT_SIDE_MIN} blocks a side or more, in whole numbers.`;
    const limit = this.options.maxPlots ?? null;
    if (!Number.isInteger(a.buildings) || (a.buildings as number) < 1) return "Error: buildings is how many buildings the description asks for, a whole number from 1.";
    const asked = a.buildings as number;
    if (limit !== null && asked > limit) return `Error: at most ${limit} buildings in one settlement here (BUILD_SETTLEMENT_PLOTS); ask for ${limit} or fewer.`;
    const wall = wallAsked(a.wall);
    if (typeof wall === "string") return wall;
    // swall1: the wall, its towers and the way along its inside take the edge of the area: ground the buildings
    // do not get, on every side. An area its owner named is theirs, and has to hold the wall.
    const ring = wall ? 2 * WALL.border : 0;
    if (wall && named && Math.min(a.width as number, a.depth as number) < WALL.sideMin) return `Error: an area with a wall round it is ${WALL.sideMin} blocks a side or more (the wall takes ${WALL.border} blocks of every edge).`;
    const blocks = Array.isArray(a.blocks) ? [...new Set(a.blocks.filter((b): b is string => typeof b === "string").map((b) => b.trim().replace(/^minecraft:/, "")).filter(Boolean))] : [];
    // The draft stage reads a building's prompt, not /v1's palette (a hint it does not use): the
    // blocks at hand go into every building's prompt, so that its design can be finished (w5b: a
    // vine the chests did not have).
    const only = blocks.length > 0 ? ` Use only these blocks: ${blocks.join(", ")}.` : "";
    // The area: its owner's, or a square round the place, first as wide as that many ordinary
    // buildings want and then as the buildings the planner planned need (nextSide).
    const middle = { x: a.x as number, z: a.z as number };
    const square = (side: number): { x: number; z: number; width: number; depth: number } => ({ x: middle.x - Math.floor(side / 2), z: middle.z - Math.floor(side / 2), width: side, depth: side });
    let area = named ? { x: middle.x, z: middle.z, width: a.width as number, depth: a.depth as number } : square(squareFor(asked) + ring);
    // w11: a settlement surveyed here whose plan was not released (the fresh village run of
    // 2026-11-30: three releases refused for an unreachable entrance, one compose timed out, and
    // four dead drafts called "MrBob's settlement" stood in the dashboard beside the fifth).
    let unreleased: string | null = null;
    try {
      await this.openWorldApi();
      const before = await this.heldPlan(area);
      if (before) return await this.adopt(before, description);
      // eyes1: the planner reads this settlement's ground through this agent's own bots, from its
      // first survey on: the eyes fetch before the settlement is asked for.
      const channel = this.ownChannel();
      if (channel) this.lookOn(channel);
      type Composed = { plan: PlanView & { roadStyle?: { surface: string } | null }; notes: string[]; unplaced: string[] };
      let planId = "";
      let composed: Composed | null = null;
      const fitted: string[] = [];
      // ct21: how close the buildings stand is the composition's to choose, from the description. The first area
      // is guessed for the normal level; a plan that came back dense or loose is planned once more on the ground
      // of its level, and told that level so that it stays.
      let density: string | null = null;
      for (let attempt = 0; ; attempt++) {
        const created = await planner.callLong<{ settlement: { id: string }; plan: { id: string } }>("/settlements", "surveying the area", { name: `${agent}'s settlement`, origin: [area.x, area.z], size: [area.width, area.depth], source: "world", ...(channel ? { world_channel: channel } : {}), ...(wall ? { wall } : {}) });
        planId = created.plan.id;
        unreleased = created.settlement.id;
        composed = await planner.callLong<Composed>(`/plans/${planId}/compose`, "planning the settlement", { prompt: `${description}${only}`, replace: true, max_plots: asked, ...(named ? {} : { area_follows: true }), ...(density ? { density } : {}) });
        if (named) break;
        const planned = composed.plan.plots.filter((p) => p.kind === "building");
        const chosen: string = composed.plan.density ?? "normal";
        const relevel = density === null && chosen !== "normal" && attempt + 1 < FIT_ATTEMPTS;
        density = chosen;
        // The buildings' ground is the area without the wall's ring; the ring comes on top of what they need.
        const inner = relevel
          ? Math.max(squareFor(planned.length || asked, chosen), sideFor(planned.map((p) => p.size), chosen))
          : attempt + 1 < FIT_ATTEMPTS
            ? nextSide(area.width - ring, sideFor(planned.map((p) => p.size), chosen), (composed.unplaced ?? []).length, attempt)
            : null;
        const next = inner === null ? null : inner + ring;
        if (next === null || next === area.width) break;
        fitted.push(`${area.width} by ${area.depth} (${relevel ? `the first guess, for buildings at the normal distance; it is planned ${chosen}` : (composed.unplaced ?? []).length > 0 ? `${composed.unplaced.length} of ${planned.length} buildings found no place` : `wider than its ${planned.length} buildings need`})`);
        await planner.call("DELETE", `/settlements/${unreleased}`, "dropping the first plan").catch(() => undefined);
        unreleased = null;
        area = square(next);
      }
      const [x, z, width, depth] = [area.x, area.z, area.width, area.depth];
      const notes: string[] = [...(composed.notes ?? [])];
      if (fitted.length > 0) notes.push(`the area was set anew to fit the buildings (before: ${fitted.join(", then ")})`);
      if (only) {
        for (const p of composed.plan.plots) {
          if (p.kind !== "building" || !p.placed || p.prompt.includes(only.trim())) continue;
          const prompt = `${p.prompt.slice(0, Math.max(0, 1024 - only.length))}${only}`;
          await planner.call("PATCH", `/plans/${planId}/plots/${encodeURIComponent(p.key)}`, `telling ${p.key} its blocks`, { prompt });
          p.prompt = prompt;
        }
      }
      // What the planner could not place goes: a plan is released only with every plot placed.
      for (const key of composed.unplaced ?? []) {
        await planner.call("DELETE", `/plans/${planId}/plots/${encodeURIComponent(key)}`, `dropping ${key}`);
        notes.push(`${key} found no place and was left out (${named ? "the area named is too small or too wet for it" : "also on the widest area tried: the ground round here is too wet, too steep or beyond what could be read from where you stand"})`);
      }
      // door1 (2026-12-15, a fishing village of ten: three plans in a row were refused at their release,
      // each for one large building whose main entrance the composition had fixed to a side the ground
      // does not give: the step before a town hall's south door lay outside the surveyed area, a bank
      // rose four blocks over a market hall's and a church's. Each time the whole plan was dropped and
      // planned anew a few blocks on, eight compositions for nothing). A building placed with no main
      // entrance is given the choice of its side back, the planner's own "auto": a side a road reaches,
      // a dry one before one at water. One that no side of is reached is left out, as a building that
      // found no place is. The notes say which, so the model knows where the door is.
      for (const p of composed.plan.plots) {
        if (p.kind !== "building" || !p.placed || !p.entrance || p.entrance.resolvedSide) continue;
        const wanted = p.entrance.side;
        let side: string | null = null;
        if (wanted !== "auto") {
          const mended = await planner.call<{ plot: { entrance?: PlotEntrance | null } }>("PATCH", `/plans/${planId}/plots/${encodeURIComponent(p.key)}`, `finding ${p.key} an entrance`, { entrance: { side: "auto", alignment: p.entrance.alignment } });
          side = mended.plot?.entrance?.resolvedSide ?? null;
          if (side) p.entrance = { side: "auto", alignment: p.entrance.alignment, resolvedSide: side };
        }
        if (side) {
          notes.push(`${p.key} has its main entrance on its ${side} side, not on the ${wanted} side it was planned with: no road reaches that side on this ground`);
          continue;
        }
        await planner.call("DELETE", `/plans/${planId}/plots/${encodeURIComponent(p.key)}`, `dropping ${p.key}`);
        p.placed = false;
        notes.push(`${p.key} was left out: where the planner placed it, no side of it has ground a road reaches (water, or ground more than three blocks over or under its floor)`);
      }
      // A dirt path is a shovel's click on grass, which the hands do not do yet: gravel instead.
      const surface = composed.plan.roadStyle?.surface ?? "";
      if (/dirt_path|grass_path/.test(surface)) {
        await planner.call("PATCH", `/plans/${planId}`, "choosing the road's material", { road_style: { surface: "minecraft:gravel" } });
        notes.push("the road is gravel rather than a dirt path, which the hands do not make yet");
      }
      const buildings = composed.plan.plots.filter((p) => p.kind === "building" && p.placed);
      if (buildings.length >= 2) {
        try {
          await planner.callLong(`/plans/${planId}/roads`, "laying the roads");
        } catch (error) {
          notes.push(`no road: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      // swall1: the wall after the roads, which its gates' streets join. A planner that lays none (one of before
      // the round) is said, not passed over: the model was told the wall is the planner's.
      let walled: WallFacts | null = null;
      if (wall) {
        try {
          walled = (await planner.callLong<{ wall: WallFacts }>(`/plans/${planId}/wall`, "laying the wall")).wall;
          notes.push(...(walled.notes ?? []));
        } catch (error) {
          notes.push(`no wall: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      const released = await planner.callLong<{ plan: PlanView }>(`/plans/${planId}/release`, "releasing the plan");
      unreleased = null;
      this.hold(planId, description, released.plan);
      this.options.log?.({ type: "build_request", id: planId, name: `settlement: ${description}`.slice(0, 200), origin: { x, y: 0, z }, size: { x: width, y: 0, z: depth }, source: `planner ${planId}`, summary: released.plan.plots.map((p) => `${p.key} (${p.kind})`).join(", ") });
      // The wall's pieces are said in one line of their own, not one by one.
      const plots = released.plan.plots.filter((p) => p.kind !== "wall").map((p) => `${p.key}: ${p.kind}${p.kind === "building" ? ` ${p.size.join("x")}` : ""}${p.origin ? ` at (${p.origin[0]}, ${p.origin[2]})` : ""}${p.kind === "building" && p.prompt ? ` ("${p.prompt.slice(0, 120)}")` : ""}`);
      return [
        `The planner planned the settlement (plan ${planId}) on the area from (${x}, ${z}), ${width} blocks east and ${depth} south${densitySaid(released.plan.density)}, and is designing its buildings now:`,
        ...plots.map((p) => `- ${p}`),
        walled ? wallSaid(walled) : "",
        notes.length > 0 ? `Notes: ${notes.join("; ")}.` : "",
        `Its work packages come as they are ready, in the planner's order: work_packages lists them (with wait_seconds it waits for the next), take_package builds one, wait_build follows it. Each package says what of it you do not carry${this.build.fetches ? "; the build takes that from the chests near by itself" : ": take that from a chest before you take the package"}.`,
        SITE_RULES_SAID
      ].filter(Boolean).join("\n");
    } catch (error) {
      if (unreleased) await planner.call("DELETE", `/settlements/${unreleased}`, "dropping the draft").catch(() => undefined);
      return `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /** This agent's settlement from now on: followed until the planner has it ended, its ground kept clear. */
  private hold(planId: string, description: string, view: PlanView, town?: string): Settlement {
    const { planner, body } = this.options;
    const settlement: Settlement = { planId, description, started: Date.now(), view, done: false, ended: false, condition: null, announced: false, timer: null, ...(town ? { town } : {}) };
    // ct2: a site manager's next district: the one before is not looked at any more.
    if (this.settlement?.timer) clearInterval(this.settlement.timer);
    this.settlement = settlement;
    this.settlementHolds = 0;
    this.heldLast = false;
    const url = (planner as { url?: unknown }).url;
    if (typeof url === "string") {
      const all = SETTLEMENTS_IN_PROCESS.get(url) ?? new Set<Settlement>();
      all.add(settlement);
      SETTLEMENTS_IN_PROCESS.set(url, all);
      tellTeam(settlementNews(url, settlement));
    }
    keepClear(planId, sitesOf(view));
    // The buildings' own boxes as their packages have them, as soon as the planner says them (w21).
    void this.buildingPackages(planId).then((packages) => {
      if (packages && this.settlement?.planId === planId) keepClear(planId, sitesOf(view, packages));
    });
    setDynamicCondition(settlementBuiltKey(body.bot.username), () => this.settlement?.condition ?? NOT_YET);
    settlement.timer = setInterval(() => void this.refreshSettlement().catch(() => undefined), this.options.planPollMs ?? 10_000);
    settlement.timer.unref?.();
    return settlement;
  }

  /**
   * ct2: a plan of the planner this agent builds from now on as its settlement: a town's district,
   * planned for its site manager (townTools.ts). Followed until the planner has it ended, its ground
   * kept clear, its packages this agent's and its sub-agents' work, and theirs only (`scope`).
   */
  async followPlan(planId: string, description: string, town?: string): Promise<PlanView> {
    // ct19: a plan that had ended is read again: a town's wall is laid when the last district is planned, into the
    // plans of districts that may be built by then.
    if (this.settlement?.planId === planId && this.settlement.view && !this.settlement.ended) return this.settlement.view;
    const view = (await this.options.planner.call<{ plan: PlanView }>("GET", `/plans/${planId}`, "the district's plan")).plan;
    this.lookedBefore = true;
    this.hold(planId, description, view, town);
    return view;
  }

  /**
   * ct2: the plans whose packages this agent builds when it works in a town: its own district's, or
   * (a builder) those of its site manager's process. Each site manager has its builders, and a
   * district's packages are theirs; without this every team listed every district's. null: every
   * package of the planner, as before (a settlement that is no district).
   */
  private scope(): Set<string> | null {
    const districts = [this.settlement, ...settlementsOf(this.options.planner)].filter((s): s is Settlement => !!s && !!s.town);
    return districts.length > 0 ? new Set(districts.map((s) => s.planId)) : null;
  }

  /**
   * w11 (the village run of 2026-11-29): a released plan of the planner that is not built yet and
   * whose ground the asked area touches, the newest first, or null. The agent's process had been
   * stopped and started again; the task went on with a fresh context, asked for its settlement a
   * second time, and the planner planned a second village across the first: a net hut of the new
   * plan on the catch hut of the old one, both handed out to the same team. Two plans cannot share
   * ground, whoever asked for them, so an unfinished one there is the settlement.
   */
  private async heldPlan(area: { x: number; z: number; width: number; depth: number } | null): Promise<Held | null> {
    const { planner } = this.options;
    type Row = { origin?: number[]; size?: number[]; createdAt?: string; worldChannel?: string | null; plans?: Array<{ id: string; status: string; note?: string }> };
    const here = this.world();
    const list = await planner.call<{ settlements?: Row[] } | undefined>("GET", "/settlements", "the planner's settlements").catch(() => undefined);
    const rows = Array.isArray(list?.settlements) ? [...list.settlements] : [];
    rows.sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
    for (const row of rows) {
      const [o, s] = [row.origin, row.size];
      if (!Array.isArray(o) || !Array.isArray(s) || o.length < 2 || s.length < 2) continue;
      if (area && (o[0] >= area.x + area.width || area.x >= o[0] + s[0] || o[1] >= area.z + area.depth || area.z >= o[1] + s[1])) continue;
      // eyes1: a settlement asked for in another world is not on this ground, whatever its numbers say: two agents
      // of one planner on two servers (the Control page's launches) each had the other's settlement to go on with.
      const channel = typeof row.worldChannel === "string" && row.worldChannel ? row.worldChannel : null;
      const theirs = channel ? worldOfChannel(channel) : null;
      // own3: and one that names no world (of before eyes1, the planner's own page's) is no agent's to go on with
      // where the agent knows its world: the owner's fishing village of 2026-12-15 became the beach village of a
      // world of a week before, which the planner still held.
      if (here && this.options.eyes !== false ? theirs !== here : theirs && here && theirs !== here) continue;
      // own3: a task that asks for its packages with no settlement (goOn) goes on only with what this agent itself
      // asked for here; another agent's settlement is gone on with only by asking for one on its ground.
      if (!area && here && this.options.eyes !== false && channel !== this.ownChannel()) continue;
      const plan = [...(row.plans ?? [])].reverse().find((p) => p.status === "released");
      // ct2: a town's district is its site manager's (plan_district gives it out), never a settlement found lying about.
      if (!plan || (plan.note ?? "").startsWith("district ")) continue;
      const view = (await planner.call<{ plan: PlanView } | undefined>("GET", `/plans/${plan.id}`, "the settlement's plan").catch(() => undefined))?.plan;
      if (view && Array.isArray(view.plots) && view.plots.length > 0 && !view.plots.every((p) => p.status === "applied")) return { plan: view, channel };
      // w17: a settlement that stands: its buildings are closed boxes for this process too (a restart forgot them).
      if (view && Array.isArray(view.plots)) keepClear(view.id, sitesOf({ ...view, plots: view.plots.filter((p) => p.status === "applied") }, await this.buildingPackages(view.id)).filter((site) => site.guard));
    }
    return null;
  }

  /**
   * The planner's one world API served from this agent's bot (AGENT_WORLD_API_PORT), started once. Since eyes1 only
   * what has no channel is read through it (a settlement of before, one made on the planner's page), so a port that
   * another agent of this PC holds is nothing to fail for: before, the second agent's plan_settlement ended there.
   */
  private async openWorldApi(): Promise<void> {
    const { body, data } = this.options;
    const port = this.options.worldApiPort;
    if (!port || this.worldApi) return;
    const reader = botWorldReader(body.bot, data);
    try {
      this.worldApi = await startWorldApi({ reader, data, port, ...(this.options.log ? { log: this.options.log } : {}) });
    } catch (error) {
      // Only the port itself (taken, not to be had): anything else is a fault as before.
      const code = (error as NodeJS.ErrnoException | null)?.code ?? "";
      if (this.options.eyes === false || !["EADDRINUSE", "EADDRNOTAVAIL", "EACCES"].includes(code)) throw error;
      this.options.log?.({ type: "world_api_not_served", port, why: error instanceof Error ? error.message : String(error) });
    }
  }

  /**
   * eyes1: the world this agent is in, or null while nothing says. eyes1b: by the name the process's memory has for it,
   * which tells two worlds of one seed apart (the owner's pool servers are made from one seed); the login's hashed seed
   * where the process keeps no memory by world (an eval run).
   */
  private world(): string | null {
    return this.options.world ? this.options.world() : (processWorldKey() ?? worldSeenOf(this.options.body.bot).hashedSeed);
  }

  /**
   * The plans of the planner's settlements that were asked for in this agent's world (their channel names it), or null
   * where nothing can be told: the agent's world not known, or the eyes off. eyes1 had it the other way round, the
   * plans of another world left out, and a settlement with no channel was everyone's: own3 below. A list that cannot
   * be read is the last one read, and with none read nothing is of this world. Read again after 15 s.
   */
  private async thisWorld(): Promise<ReadonlySet<string> | null> {
    const here = this.world();
    if (!here || this.options.eyes === false) return null;
    if (this.elsewhere && Date.now() - this.elsewhere.at < OTHER_WORLDS_MS) return this.elsewhere.plans;
    type Row = { worldChannel?: string | null; plans?: Array<{ id: string }> };
    const list = await this.options.planner.call<{ settlements?: Row[] } | undefined>("GET", "/settlements", "the planner's settlements").catch(() => undefined);
    if (!Array.isArray(list?.settlements)) return this.elsewhere?.plans ?? NO_PLANS;
    const plans = new Set<string>();
    for (const row of list.settlements) {
      const theirs = typeof row.worldChannel === "string" ? worldOfChannel(row.worldChannel) : null;
      if (theirs === here) for (const plan of row.plans ?? []) plans.add(plan.id);
    }
    this.elsewhere = { at: Date.now(), plans };
    return plans;
  }

  /**
   * The packages an agent may be shown: those of the settlements this agent or another of its process asked for or
   * went on with, and those of settlements asked for in this world. eyes1 left out what another world's channel named.
   * own3 (the owner's word of 2026-12-15: an agent never takes up a plan of another world, or any plan lying about;
   * it does the task it was given): a settlement that names no world is left out too. Toby, asked for a fishing
   * village, was listed two packages of the beach village of 2026-12-08, which had no channel, took one and built a
   * beach restaurant 650 blocks off in a world that never had that village.
   */
  private async ofThisWorld(packages: WorkPackage[]): Promise<WorkPackage[]> {
    const known = new Set([this.settlement, ...settlementsOf(this.options.planner)].filter((s): s is Settlement => !!s).map((s) => s.planId));
    if (packages.every((p) => known.has(p.planId))) return packages;
    const here = await this.thisWorld();
    return here ? packages.filter((p) => known.has(p.planId) || here.has(p.planId)) : packages;
  }

  /** eyes1: the channel this agent's own settlements are read under; null with the eyes off. */
  private ownChannel(): string | null {
    return this.options.eyes === false ? null : agentChannel(this.options.agent, this.world());
  }

  /**
   * eyes1: the planner's questions on this channel are fetched and answered from here on, from this agent's bot and
   * the bots of its process that lend theirs (its sub-agents: src/brain/spawn/cliHive.ts), as a site manager's are
   * (townTools.ts). One loop a channel, until the tools close.
   */
  private lookOn(channel: string): void {
    if (this.options.eyes === false || this.eyes.has(channel)) return;
    const { body, data, planner, agent } = this.options;
    let own: WorldReader | null = null;
    const readers = this.options.readers ?? ((): readonly WorldReader[] => [(own ??= botWorldReader(body.bot, data)), ...lentEyes(data)]);
    const log = this.options.log ? { log: this.options.log } : {};
    // A bot that has left the game reads nothing: its eyes stop with it (a sub-agent that was closed; one of its
    // name that joins later has tools and eyes of its own, and the two would share the channel's questions).
    if (!this.endWatched) (body.bot as { once?: (event: "end", listener: () => void) => unknown }).once?.("end", () => this.shut());
    this.endWatched = true;
    this.eyes.set(channel, startWorldEyes({ planner, channel, agent, answerer: worldApiAnswerer({ reader: teamWorldReader(readers), data, ...log }), ...log }));
  }

  /** eyes1: no question is fetched any more (the tools closed, the bot gone); a later settlement starts the eyes anew. */
  private shut(): void {
    for (const eyes of this.eyes.values()) eyes.stop();
    this.eyes.clear();
  }

  /**
   * w11 (the village run's third start, 2026-11-30): a task taken up again that asks for its
   * packages without asking for its settlement first. The planner had the plan and went on with
   * it, but it reads the world through the bot of the agent that asked (the world API, started by
   * plan_settlement), so its plots stood "queued: world API /world/terrain is not answering" while
   * ten agents waited. The first work_packages of an agent that follows no other's settlement
   * looks once for an unfinished plan of the planner and goes on with it as plan_settlement would.
   */
  private async goOn(): Promise<void> {
    if (this.lookedBefore || this.settlement || this.options.followsOthers === true || settlementsOf(this.options.planner).length > 0) return;
    this.lookedBefore = true;
    try {
      const town = await this.onFirstList?.();
      if (town) this.news.push(town);
      if (this.settlement) return;
      const before = await this.heldPlan(null);
      if (!before) return;
      await this.openWorldApi();
      this.news.push(await this.adopt(before, "the settlement asked for before"));
    } catch {
      // Not found out: plan_settlement finds it when the agent asks.
    }
  }

  /** Goes on with a plan from before (heldPlan): its failed plots are tried again, its packages are this agent's work. */
  private async adopt(held: Held, description: string): Promise<string> {
    const { planner } = this.options;
    const before = held.plan;
    // eyes1: its ground is read under the channel it was asked for with, by whoever goes on with it: this agent
    // started again (the same channel as its own), or another agent of its world (the first one may be gone).
    if (held.channel) this.lookOn(held.channel);
    const failed = before.plots.filter((p) => p.status === "failed");
    for (const p of failed) await planner.call("POST", `/plans/${before.id}/plots/${encodeURIComponent(p.key)}/retry`, `trying ${p.key} again`).catch(() => undefined);
    const view = failed.length > 0 ? ((await planner.call<{ plan: PlanView } | undefined>("GET", `/plans/${before.id}`, "the settlement's plan").catch(() => undefined))?.plan ?? before) : before;
    this.hold(before.id, description, view);
    this.options.log?.({ type: "build_request", id: before.id, name: `settlement (from before): ${description}`.slice(0, 200), source: `planner ${before.id}`, summary: view.plots.map((p) => `${p.key} (${p.kind}, ${p.status})`).join(", ") });
    const plots = view.plots.map((p) => `${p.key}: ${p.kind}${p.kind === "building" ? ` ${p.size.join("x")}` : ""}${p.origin ? ` at (${p.origin[0]}, ${p.origin[2]})` : ""}, ${p.status === "applied" ? "built" : p.status}`);
    const again = failed.map((p) => `${p.key} (it had failed: ${p.statusDetail})`);
    return [
      `The planner already holds a settlement on this ground that is not finished (plan ${before.id}, asked for before this task was taken up again). It goes on with that one, and no second one is planned over it:`,
      ...plots.map((p) => `- ${p}`),
      again.length > 0 ? `Tried again now: ${again.join("; ")}.` : "",
      `What is built of it stays. Its work packages come as they are ready, in the planner's order: work_packages lists them (with wait_seconds it waits for the next), take_package builds one, wait_build follows it. Each package says what of it you do not carry${this.build.fetches ? "; the build takes that from the chests near by itself" : ": take that from a chest before you take the package"}.`
    ].filter(Boolean).join("\n");
  }

  /** The settlement's plan, again: finished when every plot is applied (or has failed). */
  /** w21: the plan's building packages, whose boxes are the buildings' closed boxes (sitesOf); undefined when the planner does not answer. */
  private async buildingPackages(planId: string): Promise<WorkPackage[] | undefined> {
    try {
      const all = await this.options.planner.packages({ status: ["open", "claimed", "built"], planId });
      return Array.isArray(all) ? all.filter((p) => p.kind === "building") : undefined;
    } catch {
      return undefined;
    }
  }

  private async refreshSettlement(): Promise<void> {
    const s = this.settlement;
    if (!s || s.ended) return;
    const view = (await this.options.planner.call<{ plan: PlanView }>("GET", `/plans/${s.planId}`, "the settlement's plan")).plan;
    s.view = view;
    const plotsEnded = view.plots.every((p) => p.status === "applied" || p.status === "failed");
    // w17: the last round. With every plot ended the planner hands out an acceptance package for each
    // building; the settlement is finished when those are built too (none at all: a planner without them).
    let accepting = 0;
    if (plotsEnded) {
      const acceptance = (await this.options.planner.packages({ status: ["open", "claimed"], planId: s.planId }).catch(() => [] as WorkPackage[])).filter((p) => p.kind === "acceptance");
      accepting = acceptance.length;
      if (accepting > 0 && !s.acceptanceSaid) {
        s.acceptanceSaid = true;
        this.news.push(
          `Every plot of the settlement is built. Its last round, for you and your builders: ${accepting} acceptance package${accepting === 1 ? "" : "s"}, one for each building and each road (work_packages, take_package, wait_build). Each checks a finished building or road against its plan: what is missing is set again (a block dug out, a road's gravel taken), what does not belong in a building (a helper block, a stray chest) is taken away. A building accepted is finished: nobody digs or builds in it any more.`
        );
      }
    }
    s.accepting = accepting;
    s.ended = plotsEnded && accepting === 0;
    s.done = view.plots.every((p) => p.status === "applied") && accepting === 0;
    // Built, the ground is the village's: a chest beside a finished house is in nobody's way. The
    // buildings' own boxes stay closed (w17).
    const sites = sitesOf(view, await this.buildingPackages(s.planId));
    keepClear(s.planId, s.done ? sites.filter((site) => site.guard) : sites);
    const plannerUrl = (this.options.planner as { url?: unknown }).url;
    if (typeof plannerUrl === "string") tellTeam(settlementNews(plannerUrl, s));
    if (!s.ended) return;
    if (s.timer) clearInterval(s.timer);
    s.timer = null;
    if (s.done) s.condition = await this.settlementCondition(s.planId);
    if (!s.announced) {
      s.announced = true;
      const failed = view.plots.filter((p) => p.status === "failed").map((p) => `${p.key} (${p.statusDetail})`);
      this.news.push(s.done ? `The planner has the settlement finished: every plot is built (${view.plots.length})${s.acceptanceSaid ? " and every building and road accepted" : ""}.` : `The planner has the settlement ended with plots that failed: ${failed.join("; ")}.`);
    }
  }

  /**
   * Every cell of the settlement's built packages that is something to build, the later over the
   * earlier: of a package this agent took, the cells it had to place (w5b's run 3 checked every
   * stone of the ground under the houses too, and printed them all); of another's, all of them.
   */
  private async settlementCondition(planId: string): Promise<Condition> {
    const built = (await this.options.planner.packages({ status: ["built"], planId })).filter((p) => p.kind !== "undo").sort((a, b) => String(a.finishedAt).localeCompare(String(b.finishedAt)));
    const want = new Map<string, { pos: Vec3Like; state: BlockState }>();
    for (const p of built) {
      const structure = await this.target(p);
      const o = originOf(p);
      const mine = this.toBuild.get(p.id);
      for (const c of eachCell(structure)) {
        const key = `${o.x + c.x},${o.y + c.y},${o.z + c.z}`;
        if (mine && !mine.has(key)) {
          // Not one of this package's cells to build: what an earlier package wanted there stands.
          continue;
        }
        want.set(key, { pos: { x: o.x + c.x, y: o.y + c.y, z: o.z + c.z }, state: c.state });
      }
    }
    const of: Condition[] = [];
    for (const { pos, state } of want.values()) {
      if (isAir(state) || isUnseen(state) || isLiquid(state) || isReplaceable(state) || sameGround(state.name, "dirt")) continue;
      of.push({ type: "blockAt", pos, block: state.name });
    }
    return { type: "all", of };
  }

  private withNewsText(): string {
    const news = this.takeNews();
    return news.length > 0 ? ` ${news.join(" ")}` : "";
  }

  private withNews(text: string): string {
    const news = this.takeNews();
    return news.length > 0 ? `${text}\n${news.join("\n")}` : text;
  }

  private takeNews(): string[] {
    const news = this.news;
    this.news = [];
    return news;
  }

  private async list(waitSeconds = 0): Promise<string> {
    let packages: WorkPackage[];
    const deadline = Date.now() + Math.max(0, Math.min(600, waitSeconds)) * 1000;
    await this.goOn();
    try {
      for (;;) {
        const me = this.options.agent;
        const scope = this.scope();
        // ct33: an acceptance is a package like any other, for the settlement's whole team. w17 had
        // kept it from sub-agents ("its settlement's own agent's round"); in the castle town of
        // 2026-12-01 a site manager took the 50 of its district one by one for eight minutes while
        // its three builders read "No open work package", and one of them ended its task as failed.
        packages = (await this.ofThisWorld(await this.options.planner.packages())).filter((p) => !scope || scope.has(p.planId) || p.agent === me);
        await this.refreshSettlement().catch(() => undefined);
        const anything = packages.some((p) => (p.status === "open" && !heldByOther(p.id, me)) || p.agent === me);
        // Wait only while the planner is at work on this agent's settlement, or (a sub-agent
        // building its parent's packages, w6) on one another agent of this process asked for.
        const others = settlementsOf(this.options.planner);
        const working = this.settlement ? !this.settlement.ended : others.length > 0 ? others.some((x) => !x.ended) : this.options.followsOthers === true;
        if (anything || Date.now() >= deadline || !working) break;
        // chat5: woken (an owner's line that needs the agent's turn, a stop): the list as it stands.
        if (await this.waker.wait(3_000)) break;
      }
    } catch (error) {
      return `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
    const mine = this.options.agent;
    const open = packages.filter((p) => (p.status === "open" && !heldByOther(p.id, mine)) || p.agent === mine);
    const heldForOthers = packages.filter((p) => p.status === "open" && heldByOther(p.id, mine));
    this.openCount = packages.filter((p) => p.status === "open").length;
    // The first open one is held for this agent a while: another agent of the process does not race it for it.
    const first = open.find((p) => p.status === "open");
    if (first) {
      release(mine, true);
      HELD.set(first.id, { agent: mine, until: Date.now() + HOLD_MS });
      tellTeam({ kind: "hold", id: first.id, agent: mine, until: Date.now() + HOLD_MS });
    }
    if (open.length === 0) {
      const others = [
        ...packages.filter((p) => p.status === "claimed").map((p) => `${p.id} (${p.kind} of ${p.plotKey}, ${p.agent})`),
        ...heldForOthers.map((p) => `${p.id} (${p.kind} of ${p.plotKey}, ${heldByOther(p.id, mine)} takes it now)`)
      ];
      // A sub-agent's view: the settlement its parent asked for (w6).
      const s = this.settlement ?? settlementsOf(this.options.planner).at(-1) ?? null;
      const state = s?.view ? ` The settlement: ${s.view.plots.map((p) => `${p.key} ${p.status}`).join(", ")}.` : "";
      if (s?.done) return `No open work package: the settlement is built.${state}${this.withNewsText()}`;
      // ct42: ended with plots the planner gave up after its tries. In the castle town of 2026-12-02
      // two builders read "main-street-west-gate failed ... look again later", waited twice 300 s for
      // a try that does not come, and one ended its task as given up: the district was finished.
      if (s?.ended && others.length === 0) return `No open work package, and none will come: the settlement is ended. ${endedWithout(s.view)}${this.withNewsText()}`;
      return `No open work package.${others.length > 0 ? ` Others are building: ${others.join(", ")}.` : ""}${state} The planner makes new ones as its drafts are ready and the ground they need is built; look again later (wait_seconds waits).`;
    }
    const lines: string[] = [];
    for (const p of open.slice(0, 10)) {
      const origin = originOf(p);
      let todo = `${p.left || p.toDo} cells to do`;
      let missing = "";
      try {
        const structure = await this.target(p);
        const diff = diffStructure(structure, origin, worldOf(this.options.body.bot), this.options.data);
        todo = `to do: place ${diff.counts.place + diff.counts.replace}${diff.counts.dig + diff.counts.drain > 0 ? `, dig ${diff.counts.dig + diff.counts.drain}` : ""}`;
        const lack = this.missing(structure, origin);
        missing = Object.keys(lack).length > 0 ? `; you lack ${Object.entries(lack).map(([item, n]) => `${item} ${n}`).join(", ")}${this.build.fetches ? " (the build takes it from the chests near)" : ""}` : "; you carry all it needs";
      } catch (error) {
        missing = `; its target could not be read (${error instanceof Error ? error.message : String(error)})`;
      }
      const who = p.status === "claimed" ? " (yours, being built)" : p === first ? ` (held for you for ${HOLD_MS / 1000} s: take it)` : p.placed > 0 ? ` (handed back: ${p.placed} placed${Object.keys(p.missing).length > 0 ? `, it lacked ${Object.entries(p.missing).map(([i, n]) => `${i} ${n}`).join(", ")}` : ""})` : "";
      lines.push(`${p.id}: ${p.kind} of ${p.plotKey}, ${sizeText({ x: p.size[0], y: p.size[1], z: p.size[2] })} from ${at(origin)}; ${todo}${missing}${who}.`);
    }
    const more = open.length > 10 ? `\n... and ${open.length - 10} more.` : "";
    // ct33: a builder is told once what an acceptance is; the settlement's own agent hears it as news.
    let accepts = "";
    if (this.options.followsOthers === true && !this.acceptanceExplained && open.some((p) => p.kind === "acceptance")) {
      this.acceptanceExplained = true;
      accepts = "\nAn acceptance is the settlement's last round: it checks a finished building or road against its plan. Take it as any other package: what is missing is set again, what does not belong (a helper block, a stray chest) is taken away.";
    }
    return `Open work packages, in the planner's order:\n${lines.join("\n")}${more}${accepts}`;
  }

  /** ct33: whether this builder was told what an acceptance package is. */
  private acceptanceExplained = false;

  private async target(p: WorkPackage): Promise<Structure> {
    const key = `${p.id}:${p.schematicSha256}`;
    let s = this.targets.get(key);
    if (!s) {
      s = await this.options.planner.target(p);
      this.targets.set(key, s);
    }
    return s;
  }

  private async take(id: string): Promise<string> {
    const { planner, agent, library } = this.options;
    if (!id) return "Error: say which package (its id from work_packages).";
    if (this.build.running) return `Error: a build is running already. ${await this.build.execute("build_status", {})} Wait for it or build_stop it first.`;
    let pkg: WorkPackage;
    let structure: Structure;
    try {
      release(agent);
      pkg = await planner.claim(id, agent);
      structure = await this.target(pkg);
    } catch (error) {
      // Another agent took it first (w6: three sub-agents asked for the package their parent had just
      // taken): what is open now comes with the answer, saving a call of work_packages.
      if (error instanceof PlannerError && error.conflict) return `Error: ${error.message}. ${await this.list(0)}`;
      return `Error: ${error instanceof Error ? error.message : String(error)}`;
    }
    const origin = originOf(pkg);
    library.add({ name: pkg.id, description: `the planner's work package: ${pkg.kind} of ${pkg.plotKey}`, structure, origin, planned: true });
    const startLeft = this.left(structure, origin);
    const startPlace = this.toPlace(structure, origin);
    if (!this.toBuild.has(pkg.id)) {
      const cells = diffStructure(structure, origin, worldOf(this.options.body.bot), this.options.data).cells.filter((c) => c.action !== "adjust");
      this.toBuild.set(pkg.id, new Set(cells.map((c) => `${c.pos.x},${c.pos.y},${c.pos.z}`)));
    }
    const unguard = await this.guardBuilt(pkg);
    const started = await this.build.execute("build_structure", { structure: pkg.id, x: null, y: null, z: null });
    if (started.startsWith("Error:")) {
      unguard();
      await this.send(pkg, { state: "stopped", placed: pkg.placed, left: startLeft, missing: this.missing(structure, origin), problems: [], detail: started.slice(0, 300) }).catch(() => undefined);
      return started;
    }
    const current: Current = { pkg, structure, origin, startLeft, startPlace, started: Date.now(), ended: null, done: Promise.resolve(), recalled: false, unguard };
    this.current = current;
    this.heldFinish = false;
    this.options.log?.({ type: "build_start", id: pkg.id, name: `${pkg.kind} of ${pkg.plotKey}`, origin, size: { x: pkg.size[0], y: pkg.size[1], z: pkg.size[2] }, source: `planner ${pkg.planId}`, progress: { done: 0, total: startLeft }, bill: this.missing(structure, origin) });
    current.done = this.follow(current);
    return `${started}\nThis is the planner's package ${pkg.id} (${pkg.kind} of ${pkg.plotKey}): its progress goes back to the planner by itself. When it ends, work_packages lists what is next.`;
  }

  /** Reports a package's build to the planner while it runs, and its end. */
  private async follow(c: Current): Promise<void> {
    const every = this.options.reportEveryMs ?? 15_000;
    let last = Date.now();
    while (this.build.running && !c.ended) {
      await new Promise((r) => setTimeout(r, 500));
      if (Date.now() - last < every || !this.build.running) continue;
      last = Date.now();
      const left = this.left(c.structure, c.origin);
      const missing = this.missing(c.structure, c.origin);
      try {
        await this.send(c.pkg, { state: "building", placed: c.pkg.placed + Math.max(0, c.startPlace - this.toPlace(c.structure, c.origin)), left, missing, problems: [], detail: "" });
        this.options.log?.({ type: "build_progress", id: c.pkg.id, progress: { done: Math.max(0, c.startLeft - left), total: c.startLeft } });
      } catch (error) {
        if (error instanceof PlannerError && error.conflict) {
          // Called back (cancelled at the planner): stop building it.
          c.recalled = true;
          await this.build.execute("build_stop", { reason: "the planner called the package back" });
          break;
        }
        // The planner not answering does not stop the building; the next report tries again.
      }
    }
    // Wait for the build tools' end record (the build may still be cleaning up after a stop).
    for (let i = 0; i < 200 && this.build.running; i++) await new Promise((r) => setTimeout(r, 100));
    await this.finish(c);
  }

  /**
   * What the planner's packages built stands in a settlement: its boxes are no ground for the
   * pathfinder to dig through. The hands keep the pathfinder from breaking in the build's own box;
   * outside it, it may dig, and on w5's first server run it dug two blocks out of the west house's
   * wall while the road beside it was built. So while a package is built, every box of a built
   * package is closed to its breaking as well (the same rule, cost 100: not at all). The hands'
   * own digs are clicks, not the pathfinder's, and are not touched by it.
   */
  private async guardBuilt(current: WorkPackage): Promise<() => void> {
    const movements = (this.options.body.bot as unknown as { pathfinder?: { movements?: { exclusionAreasBreak?: Array<(b: { position?: Vec3Like }) => number> } } }).pathfinder?.movements;
    const rules = movements?.exclusionAreasBreak;
    if (!rules) return () => undefined;
    let boxes: WorkPackage["box"][] = [];
    try {
      boxes = (await this.ofThisWorld(await this.options.planner.packages({ status: ["built"] }))).filter((p) => p.id !== current.id).map((p) => p.box);
    } catch {
      // the planner not answering: only the hands' own rule
    }
    if (boxes.length === 0) return () => undefined;
    const inside = (p: Vec3Like): boolean => boxes.some(([lo, hi]) => p.x >= lo[0] && p.x <= hi[0] && p.y >= lo[1] && p.y <= hi[1] && p.z >= lo[2] && p.z <= hi[2]);
    const rule = (b: { position?: Vec3Like }): number => (b.position && inside(b.position) ? 100 : 0);
    rules.push(rule);
    return () => {
      const i = rules.indexOf(rule);
      if (i >= 0) rules.splice(i, 1);
    };
  }

  private async finish(c: Current): Promise<void> {
    const { data, body } = this.options;
    c.unguard();
    c.ended ??= { report: null, error: null };
    const diff = diffStructure(c.structure, c.origin, worldOf(body.bot), data);
    const left = diff.cells.length;
    // Blocks placed, not cells dug: a foundation that only cuts places nothing.
    const placed = c.pkg.placed + Math.max(0, c.startPlace - (diff.counts.place + diff.counts.replace));
    const label = `${c.pkg.id} (${c.pkg.kind} of ${c.pkg.plotKey})`;
    let report: PackageReport;
    if (left === 0 && diff.unknown.length === 0) {
      report = { state: "built", placed, left: 0, missing: {}, problems: [], detail: c.ended.report ? describeBuild(c.ended.report) : "" };
    } else {
      const bill = materialBill(diff.cells.filter((x) => x.action === "place" || x.action === "replace").map((x) => x.target), data);
      const never = [...Object.keys(bill.unobtainable), ...Object.keys(bill.unknown)];
      const r = c.ended.report;
      const problems = [
        ...(c.ended.error ? [`the build failed: ${c.ended.error}`] : []),
        // Running out of an item is "missing", not a problem.
        ...(r?.failures ?? []).filter((f) => !/carried/.test(f.why)).slice(0, 10).map((f) => `${f.kind} at ${at(f.pos)}: ${f.why}`),
        ...(r && r.helpers.left.length > 0 ? [`helper blocks left standing: ${r.helpers.left.map(at).join(", ")}`] : [])
      ].map((p) => p.slice(0, 300));
      const told = r ? describeBuild(r) : (c.ended.error ?? "not finished");
      const missing = this.missing(c.structure, c.origin);
      // ct48: short of single blocks that failed with an error of their own: built, the cells said.
      const short = never.length > 0 || c.recalled || c.ended.error || diff.unknown.length > 0 ? null : builtButFor(diff.cells, r, diff.matching + left, missing);
      report = never.length > 0
        ? { state: "failed", placed, left, missing: {}, problems, detail: `it holds blocks no survival player can have: ${never.join(", ")}` }
        : short
          ? { state: "built", placed, left, missing: {}, problems, detail: `but for ${left} cell${left === 1 ? "" : "s"} that could not be set: ${short.map((f) => `${at(f.pos)}: ${f.why}`).join("; ")}`.slice(0, 500) }
          : { state: "stopped", placed, left, missing, problems, detail: c.recalled ? "called back by the planner" : told.slice(0, 300) };
    }
    let answer = "";
    if (!c.recalled) {
      try {
        await this.send(c.pkg, report);
      } catch (error) {
        answer = ` The planner did not take the report: ${error instanceof Error ? error.message : String(error)}.`;
      }
    }
    this.options.log?.({ type: "build_end", id: c.pkg.id, progress: { done: Math.max(0, c.startLeft - left), total: c.startLeft }, summary: `${report.state}: ${report.detail}`.slice(0, 300) });
    await this.refreshOpenCount();
    const open = this.openCount === null ? "" : ` ${this.openCount} package${this.openCount === 1 ? " is" : "s are"} open at the planner.`;
    if (c.recalled) this.news.push(`The planner called back package ${label}; it is stopped, the helpers are down.${open}`);
    else if (report.state === "built" && left > 0) this.news.push(`Package ${label} is built ${report.detail}. The planner has it as built with ${left === 1 ? "that cell" : "those cells"} left as ${left === 1 ? "it is" : "they are"}; do not try ${left === 1 ? "it" : "them"} again.${answer}${open}`);
    else if (report.state === "built") this.news.push(`Package ${label} is built, and the planner has it.${answer}${open}`);
    else if (report.state === "failed") this.news.push(`Package ${label} cannot be built: ${report.detail}. The planner has it as failed.${answer}${open}`);
    else {
      const lack = Object.entries(report.missing).map(([i, n]) => `${i} ${n}`).join(", ");
      this.news.push(`Package ${label} is handed back to the planner unfinished: ${left} cells left${lack ? `, you lack ${lack}` : ""}. It is open again; take it once you can finish it.${answer}${open}`);
    }
  }

  private async refreshOpenCount(): Promise<void> {
    try {
      const scope = this.scope();
      this.openCount = (await this.ofThisWorld(await this.options.planner.packages({ status: ["open"] }))).filter((p) => !scope || scope.has(p.planId)).length;
    } catch {
      // keep the last count
    }
  }

  private async send(pkg: WorkPackage, report: PackageReport): Promise<void> {
    const answer = await this.options.planner.report(pkg.id, this.options.agent, report);
    this.options.log?.({ type: "package_report", id: pkg.id, state: report.state, placed: report.placed, left: report.left, missing: report.missing, status: answer.status });
  }

  private toPlace(structure: Structure, origin: Vec3Like): number {
    const counts = diffStructure(structure, origin, worldOf(this.options.body.bot), this.options.data).counts;
    return counts.place + counts.replace;
  }

  private left(structure: Structure, origin: Vec3Like): number {
    return diffStructure(structure, origin, worldOf(this.options.body.bot), this.options.data).cells.length;
  }

  /** The items the cells still to place need beyond what the bot carries. */
  private missing(structure: Structure, origin: Vec3Like): Record<string, number> {
    const { body, data } = this.options;
    const diff = diffStructure(structure, origin, worldOf(body.bot), data);
    const bill = materialBill(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => c.target), data);
    const out: Record<string, number> = {};
    for (const [item, n] of Object.entries(bill.items)) {
      const lack = n - inventoryCount(body.bot, item);
      if (lack > 0) out[item] = lack;
    }
    return out;
  }
}


/**
 * The loop's `taskTools` (src/brain/agent.ts) with the planner's packages: when PIPELINE_PLANNER_URL
 * names a planner, one PackageTools for all of the agent's tasks (the build tools inside it), offered
 * as BRAIN_BUILD says (auto: a goal about a building or a settlement, src/build/goals.ts, or while
 * a build runs); without a planner, w3's build tools as before.
 */
export function plannerTaskTools(
  body: BuildBody,
  options: {
    data?: BlockData;
    library?: StructureLibrary;
    log?: (event: Record<string, unknown>) => void;
    setting?: BuildToolsSetting;
    env?: NodeJS.ProcessEnv;
    agent?: string;
    followsOthers?: boolean;
    usage?: BuildToolsOptions["usage"];
    /** ct3: starts a town's other site managers once this agent's town is planned (TownToolsOptions.onTown). */
    onTown?: TownToolsOptions["onTown"];
    /** ct2: the readers a district's ground is read through (TownToolsOptions.readers), and since eyes1 a settlement's of the agent's own; default the agent's own bot. */
    readers?: TownToolsOptions["readers"];
    /** ct3: how many site managers build at once unless the owner names a number (TownToolsOptions.managers). */
    managers?: number;
  } & BuildAidScope = {}
): (task: { goal: string }, route?: TaskRoute | null) => ToolHandler | null {
  const env = options.env ?? process.env;
  const planner = PlannerClient.fromEnv(env);
  if (!planner) return buildTaskTools(body, options);
  const setting = options.setting ?? buildToolsSetting(env);
  const make = (assisted: boolean): PackageTools => {
    const data = options.data ?? blockDataFor();
    const designer = designerFromEnv(body.bot, data, env);
    const aids = assisted ? buildAidsFor(body.bot, env, options, options.log) : vanillaBuild(env, options, options.log);
    return new PackageTools({
      body,
      data,
      library: options.library ?? StructureLibrary.standard(data),
      planner,
      agent: options.agent ?? body.bot.username,
      ...(options.log ? { log: options.log } : {}),
      ...(designer ? { designer } : {}),
      ...aids,
      ...(options.followsOthers ? { followsOthers: true } : {}),
      ...(options.usage ? { usage: options.usage } : {}),
      ...(options.readers ? { readers: options.readers } : {}),
      // The planner's one world API from this agent's own bot (the eval places the bot by chance). Since eyes1 only
      // what has no channel is read through it; the agent's own settlements through its eyes, with or without a port.
      ...(Number(env.AGENT_WORLD_API_PORT) > 0 ? { worldApiPort: Number(env.AGENT_WORLD_API_PORT) } : {}),
      ...(settlementPlots(env) !== null ? { maxPlots: settlementPlots(env) as number } : {})
    });
  };
  const base = taskToolsOf(setting, buildAssistAllowed(options.scope ?? { kind: "eval", buildingScenario: false }, env), make);
  // ct2: a town's task gets the town tools beside the package tools: the agent that plans a town,
  // and every site manager. Never a builder (a sub-agent builds its manager's packages and holds no
  // district), and no task without a town: its tools and their words stay as they were.
  const towns = new WeakMap<PackageTools, { both: ToolHandler; town: TownTools }>();
  return (task, route) => {
    const packages = base(task, route);
    if (!packages || options.followsOthers || !routed(route, "town", () => isTownGoal(task.goal))) return packages;
    let made = towns.get(packages);
    if (!made) {
      const town = new TownTools({ planner, body, data: options.data ?? blockDataFor(), agent: options.agent ?? body.bot.username, packages, ...(options.log ? { log: options.log } : {}), ...(options.onTown ? { onTown: options.onTown } : {}), ...(options.readers ? { readers: options.readers } : {}), ...(options.managers ? { managers: options.managers } : {}) });
      packages.onFirstList = () => town.resume();
      made = { both: combineHandlers(packages, town)!, town };
      towns.set(packages, made);
    }
    // ct12: the task's own words, which the town's other site managers are told once.
    made.town.setTask(task.goal);
    return made.both;
  };
}

function at(p: Vec3Like): string {
  return `(${p.x}, ${p.y}, ${p.z})`;
}
