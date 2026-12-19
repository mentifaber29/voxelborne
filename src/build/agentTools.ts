import { buildToolsSetting, type BuildToolsSetting } from "./buildSwitch";
import type { Bot } from "mineflayer";
import { setDynamicCondition, type Condition } from "../core/conditions";
import type { Vec3Like } from "../core/worldState";
import { buildHands, worldOf } from "../body/buildHands";
import { sleep, waitFor, type ActionContext } from "../body/context";
import { goals } from "mineflayer-pathfinder";
import { defaultNavTimeout, runGoal } from "../body/nav";
import { Vec3 } from "vec3";
import { inventoryCount } from "../body/items";
import { perceivedBlockAt } from "../body/perception";
import { Waker, type ToolHandler } from "../brain/toolHandler";
import type { ToolDefinition } from "../brain/llm/types";
import { blockDataFor, type BlockData } from "./blockData";
import { UNSEEN, blockState, isAir, isLiquid, isReplaceable, isUnseen, sameGround } from "./blockState";
import { diffStructure } from "./diff";
import { InferenceClient } from "./inference";
import { describeBuild, executeBuild, type BuildProgress, type BuildReport } from "./execute";
import { horizontalOf } from "./faces";
import { isBuildingGoal } from "./goals";
import { routed, type TaskRoute } from "../brain/router";
import { holdIdle } from "../body/holds";
import { packBeforeLeaving } from "../body/cook";
import { takeHelpersDown } from "../body/tidy";
import { keepClear, keptBy, type KeptSite } from "../body/keepClear";

/** The idle routines' hold while a build runs. */
const BUILD_HOLD = "a build runs";
/** ct35: how long a build's end may take its helper blocks down (the walk's towers and bridges near the site). */
const HELPERS_DOWN_MS = 90_000;
import { Designer, type Design } from "./design";
import { commandChannelFor, commandStateSetter, setStateSetting, type StateSetter } from "./stateSetter";
import { VANILLA_ENV, buildAssistAllowed, ignoredAids, vanillaMode, type AssistScope } from "../core/vanilla";
import { placeSetting, remoteHands, type PlaceSetting } from "./remoteHands";
import { BuiltGuard } from "./passThrough";
import { Supply, supplySetting, type SupplyResult } from "./supply";
import type { BuildHands } from "./execute";
import type { Region } from "./geometry";
import { StructureLibrary, blocksOf, sizeText } from "./library";
import { materialBill, materialsLevel } from "./materials";
import { eachCell, stateAt, structureFrom, type Structure } from "./schematic";
import { dropPlan, plansOf, savePlan } from "./ownPlans";

/**
 * The agent's build tools (round w3): a structure from the library built at a place, by the body's
 * hands (src/body/buildHands.ts) and w2's executor, in the background. The model starts it, looks
 * at its progress or waits for it, and stops it; a stop takes the helper blocks down and brings the
 * bot down, and the same structure at the same place started again goes on from what stands
 * (that is "resume"). No model in the building: placing, helpers and the order are code.
 *
 * A tool handler of the loop (src/brain/toolHandler.ts), not an `mc` action: the system prompt is
 * full, and a build takes minutes, longer than a program may run. Programs the model runs while a
 * build is going pause it (the hands wait while the body runs a program), so it can eat or answer
 * a player and the build goes on afterwards from where the bot then is.
 */

/** What the tools need of the body (src/body/body.ts's Body has it). */
export interface BuildBody {
  readonly bot: Bot;
  context(signal?: AbortSignal): ActionContext;
  /** Resolves once no reflex steers the bot and no death is being recovered from. */
  settled(): Promise<void>;
  /** True while a program of the model runs. */
  readonly busy: boolean;
}

export interface BuildToolsOptions {
  body: BuildBody;
  data: BlockData;
  library: StructureLibrary;
  /** The hands' and the tools' events (a trace). */
  log?: (event: Record<string, unknown>) => void;
  /** How long a stop may take to clean up. Default 5 minutes. */
  cleanupMs?: number;
  /** The build pipeline (w4): with it, design_structure asks for a design of a place. */
  designer?: Designer;
  /** A placed block set to the structure's exact state by command (src/build/stateSetter.ts); without it, by look and click. */
  setState?: StateSetter;
  /**
   * Placing from afar (BUILD_PLACE=remote, src/build/remoteHands.ts): every cell within the radius
   * by command, without walking to it; with the command channel to send it on. Absent: the body's hands.
   */
  place?: PlaceSetting & { send: (command: string) => Promise<string> };
  /** Server commands on the bot's own server (commandChannelFor): what puts back a built block the pathfinder dug through. */
  commands?: (command: string) => Promise<string>;
  /**
   * The owner's budget (w9, src/control/wire.ts UsageSink): a design through /v1 is refused when it
   * is spent, and what it used is counted, under the design's name as a building.
   */
  usage?: {
    spent(): string | null;
    record(model: string, usage: { inputTokens: number; cachedInputTokens: number; outputTokens: number }, source: { kind: "design"; who: string; building?: string; label?: string }): void;
  };
  /**
   * The build's materials from the chests near it and near the bot, by code (src/build/supply.ts,
   * w6): taken before it builds and again whenever it stops for want of them, spoils put away
   * first and after. Default on; false: the model fetches; "given" (BUILD_SUPPLY=given, tests of
   * building): what no chest near holds is given by command on `commands`.
   */
  supply?: boolean | "given";
  /**
   * Called once when a build ends, however it ends (w5: the planner's packages report their end
   * from it): the structure's name and place, the executor's report (null when the build failed
   * before it had one) and the error.
   */
  onEnded?: (ended: BuildEnded) => void;
}

/** A build's end, as `onEnded` gets it. */
export interface BuildEnded {
  name: string;
  origin: Vec3Like;
  report: BuildReport | null;
  error: string | null;
}

interface DesignJob {
  description: string;
  draft: Region;
  started: number;
  ended: number | null;
  phase: string | null;
  controller: AbortController;
  name: string | null;
  design: Design | null;
  error: string | null;
  done: Promise<void>;
  announced: boolean;
}

interface Job {
  name: string;
  structure: Structure;
  origin: Vec3Like;
  started: number;
  ended: number | null;
  /** Cells to place (or replace) when it started. */
  toPlace: number;
  controller: AbortController;
  progress: BuildProgress | null;
  report: BuildReport | null;
  error: string | null;
  done: Promise<void>;
  announced: boolean;
  heldFinish: boolean;
  /** What the supply took, put away and could not find over the build's rounds. */
  /** spoil1: `noRoom`, what the command would have given and the inventory had no room for (supply.ts SupplyResult.noRoom). */
  supplied: { took: Record<string, number>; stored: Record<string, number>; lacking: Record<string, number>; given: Record<string, number>; noRoom: Record<string, number>; rounds: number; chests: number };
  /**
   * site5: the job takes a build down (build_take_down): `structure` is its take-down (takeDownStructure), `built` the build's
   * own; site5c: `before` what the bot carried when it began, so that only what the take-down brought in is put away.
   */
  takeDown?: { built: Structure; before: Record<string, number> };
}

/** site5c: what the bot carries, item by item. */
function carried(bot: Bot | BuildBody["bot"]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const i of (bot as Bot).inventory.items()) out[i.name] = (out[i.name] ?? 0) + i.count;
  return out;
}

/**
 * site5: what a build taken down leaves standing of its cells: the ground it was set on or shaped with (a design's ring of
 * earth, a garden's path) and water. Everything else it set is dug.
 */
const LEFT_STANDING: ReadonlySet<string> = new Set(["dirt", "grass_block", "coarse_dirt", "podzol", "rooted_dirt", "mud", "sand", "red_sand", "gravel", "clay", "snow", "snow_block", "farmland", "dirt_path", "moss_block"]);

/** site5: a build's take-down: air in every cell the build set (but its ground and water), and every other cell left as it is. */
export function takeDownStructure(built: Structure): Structure {
  return structureFrom(built.size, built.dataVersion, (x, y, z) => {
    const s = stateAt(built, x, y, z);
    return isAir(s) || isUnseen(s) || isLiquid(s) || LEFT_STANDING.has(s.name.replace(/^minecraft:/, "")) ? UNSEEN : blockState("air");
  });
}

const STRUCTURE_ARGS = {
  structure: { type: "string", description: "The structure's name, as build_structure's description lists them." },
  x: { type: ["integer", "null"], description: "West edge of the structure (its lowest x), or null with y and z null: right in front of you." },
  y: { type: ["integer", "null"], description: "The height of its lowest layer: the y of your feet when you stand on the ground there." },
  z: { type: ["integer", "null"], description: "North edge of the structure (its lowest z)." }
};

/** site5: build_take_down's: a building of the agent's own, by the name and place it was built with. */
const TAKE_DOWN_ARGS = {
  structure: { type: "string", description: "The building's name, as you built it with build_structure (\"hut\", \"design-2\")." },
  x: { type: ["integer", "null"], description: "Its west edge (lowest x), as you built it; null with y and z null when you built only one of that name." },
  y: { type: ["integer", "null"], description: "The height of its lowest layer." },
  z: { type: ["integer", "null"], description: "Its north edge (lowest z)." }
};

const DESIGN_TOOL: ToolDefinition = {
  name: "design_structure",
  description:
    "Asks the build pipeline to design a building for a place you choose: a box of width (east), depth (south) and height, with the world round it as you see it (what you have not seen goes as unseen). The pipeline's designer knows the game's blocks and fits the building to the ground. It runs in the background and takes a few minutes; wait_build or build_status say when it is ready. The design then is in the library as design-1, design-2, ... with its place (the box and a ring of 2 round it for the ground); build it with build_structure(its name, null, null, null), and it goes where it was designed for. Its bill says what to carry. One design at a time; 3 to 24 a side.",
  parameters: {
    type: "object",
    properties: {
      description: { type: "string", description: "What to build, as you would tell a builder: \"a small oak cabin with a door to the south and two windows\"." },
      x: { type: ["integer", "null"], description: "West edge of the box, or null with y and z null: right in front of you." },
      y: { type: ["integer", "null"], description: "The ground's height there: the y of your feet when you stand on it." },
      z: { type: ["integer", "null"], description: "North edge of the box." },
      width: { type: "integer", description: "Blocks east, 3 to 24." },
      depth: { type: "integer", description: "Blocks south, 3 to 24." },
      height: { type: "integer", description: "Blocks up, 3 to 24." }
    },
    required: ["description", "x", "y", "z", "width", "depth", "height"],
    additionalProperties: false
  }
};

const SUPPLY_TOOL: ToolDefinition = {
  name: "use_chests_at",
  description:
    "Builds take their materials by themselves from the chests and barrels within 24 blocks of the build and of you: before they start and again whenever they run short, putting away first what they do not need so that the inventory has room, and afterwards what the digs gave. Use this only to name another store as well (the owner says the blocks are in a store elsewhere): the chests within 24 blocks of that place count too from now on.",
  parameters: {
    type: "object",
    properties: { x: { type: "integer" }, y: { type: "integer" }, z: { type: "integer" } },
    required: ["x", "y", "z"],
    additionalProperties: false
  }
};

export function buildToolDefinitions(library: StructureLibrary, design = false, supply = false): ToolDefinition[] {
  return [
    ...(design ? [DESIGN_TOOL] : []),
    ...(supply ? [SUPPLY_TOOL] : []),
    {
      name: "build_structure",
      description:
        "Builds a structure from the library, block for block as a survival player does, with what you carry: it walks, looks and clicks by itself, builds columns of dirt (or other plain blocks you carry) to reach high parts and takes every one down again, and comes down safely at the end (carry a water bucket for drops off high walls, a pickaxe and a shovel for wrong blocks and helpers). It runs in the background: this returns at once with the size, the box, what is to place and what of it you do not carry; then use wait_build or build_status. Blocks in the box that are not the structure's are dug. A program you run meanwhile pauses the build while it runs. Missing materials: it places what it has and says what is left; get the rest and call it again with the same structure and place, and it goes on from what stands. The library:\n" +
        library.describe(),
      parameters: { type: "object", properties: STRUCTURE_ARGS, required: ["structure", "x", "y", "z"], additionalProperties: false }
    },
    {
      name: "build_status",
      description: "How the running (or last) build stands: running or ended, how long, what is placed and what is still to do, materials missing, problems, and where you are.",
      parameters: { type: "object", properties: {}, required: [], additionalProperties: false }
    },
    {
      name: "wait_build",
      description: "Waits, without acting, until the build ends or the seconds are up; returns its status. Use it while a build runs and you have nothing else to do.",
      parameters: {
        type: "object",
        properties: { seconds: { type: ["integer", "null"], description: "How long at most, 10 to 600; null for 120." } },
        required: ["seconds"],
        additionalProperties: false
      }
    },
    {
      name: "build_stop",
      description: "Stops the running build: what stands stays, every helper block is taken down and you come down to the ground. To go on later, call build_structure again with the same structure and place.",
      parameters: {
        type: "object",
        properties: { reason: { type: ["string", "null"], description: "Why, in a few words (night, a player asked, ...), or null." } },
        required: ["reason"],
        additionalProperties: false
      }
    },
    {
      name: "build_take_down",
      description:
        "Takes down a building you built with build_structure, begun or finished: it digs what the build set, from the top down, as a survival player does (helper columns, every one taken down again), and puts away what it gives in a chest near when one stands; once nothing of it stands its box and ground are free again. A building of yours is closed to mc.mine, mc.collect and walks until then. It runs in the background like a build: wait_build or build_status to follow it, build_stop to stop it (call it again to go on). Name the building as you built it; x, y and z its north-west bottom corner, or all three null when you built only one of that name. Only on your owner's word: a building is not a store of blocks.",
      parameters: { type: "object", properties: TAKE_DOWN_ARGS, required: ["structure", "x", "y", "z"], additionalProperties: false }
    }
  ];
}

export class BuildTools implements ToolHandler {
  readonly tools: readonly ToolDefinition[];
  private job: Job | null = null;
  private designJob: DesignJob | null = null;
  private designs = 0;
  /** chat5: wait_build can be woken (an owner's line that needs the agent's turn, a stop); the build goes on. */
  private readonly waker = new Waker();

  wake(reason: string): boolean {
    return this.waker.wake(reason);
  }
  /** The build's materials, fetched by code (src/build/supply.ts). */
  private supply: Supply | null = null;

  /** Whether builds take their materials from the chests near by themselves. */
  get fetches(): boolean {
    return this.supply !== null;
  }

  /** Whether builds are placed from afar (BUILD_PLACE=remote). */
  get remote(): boolean {
    return this.options.place?.mode === "remote";
  }

  /** The non-vanilla aids these tools have (MC_VANILLA=build-assist, src/core/vanilla.ts); all false in a vanilla set. */
  get aids(): { remote: boolean; setState: boolean; commands: boolean; given: boolean } {
    return { remote: this.remote, setState: !!this.options.setState, commands: !!(this.options.commands ?? this.options.place?.send), given: this.options.supply === "given" };
  }
  /** The blocks of finished builds: the pathfinder digs them only when it must, and puts them back behind the bot (src/build/passThrough.ts). */
  private guard: BuiltGuard | null = null;

  constructor(private readonly options: BuildToolsOptions) {
    this.tools = buildToolDefinitions(options.library, !!options.designer, options.supply !== false);
    if (options.supply !== false) {
      const bot = options.body.bot as Bot;
      const send = options.supply === "given" ? (options.commands ?? options.place?.send) : undefined;
      if (options.supply === "given" && !send) options.log?.({ type: "supply_not_given", why: "BUILD_SUPPLY=given needs the command channel (RCON_PASSWORD)" });
      const give = send && /^[A-Za-z0-9_]{1,16}$/.test(bot.username)
        ? async (item: string, n: number): Promise<void> => {
            const out = await send(`give ${bot.username} minecraft:${item} ${n}`);
            if (!/^Gave/i.test(out)) options.log?.({ type: "supply_give_failed", item, n, out: out.slice(0, 160) });
          }
        : undefined;
      // Built as a player, the builder's kit comes too (a sub-agent joins with nothing); from afar it needs none.
      const kit = give && options.place?.mode !== "remote" ? { kit: { diamond_pickaxe: 1, diamond_shovel: 1, diamond_axe: 1, dirt: 64 } } : {};
      this.supply = new Supply(bot, { ...(options.log ? { log: options.log } : {}), ...(give ? { give } : {}), ...kit });
    }
  }

  /**
   * Every block a build stands for, from now on dug by the pathfinder only when there is no other
   * way, and put back right behind the bot when it is (w2c: in settlement run 7 the model's walk
   * back to the chests dug eight cobblestone out of a house's corner; the owner then asked for
   * costly rather than forbidden, and each block put back once the bot is one block on).
   */
  /** The guard of built blocks off the bot (a test's tools; the guard stays for the agent's own). */
  dispose(): void {
    this.guard?.dispose();
    this.guard = null;
  }

  /**
   * site1 (src/body/siteRules.ts, the owner's rule): the ground of this agent's own designs and builds, told to
   * keepClear.ts as a planner's plots are, so that nothing is gathered at it and no chest is set on it; a build that
   * is complete stands (only the gathering keeps away from then on).
   * site3 (the owner's word of 2026-12-10: "yes, lock own builds too"): and a build's own box, floor to roof, is
   * closed from its start as a settlement's building is from its package's (w17, w21): no program mines or places in
   * it and no walk digs through it; build_structure changes it (the build hands' clicks do not ask). A design that is
   * not built closes nothing.
   */
  private readonly ownSites = new Map<string, KeptSite>();
  private ownSitesRead = false;
  private get owner(): string {
    return `build:${this.options.body.bot.username}`;
  }

  /** site2: the builds of before (the world's sites.json, put back when the process entered the world) beside the new ones. */
  private ownSitesNow(): KeptSite[] {
    if (!this.ownSitesRead) {
      this.ownSitesRead = true;
      for (const site of keptBy(this.owner)) this.ownSites.set(`kept:${site.min.x},${site.min.z},${site.max.x},${site.max.z}${site.guard ? ":box" : ""}`, site);
    }
    return [...this.ownSites.values()];
  }

  private keepSite(name: string, origin: Vec3Like, size: Vec3Like, state: "design" | "building" | "stands"): void {
    const owner = this.owner;
    // site2: the owner's list is named whole, and a process started anew knew only its own.
    this.ownSitesNow();
    const max = { x: origin.x + size.x - 1, z: origin.z + size.z - 1 };
    // The design's box lies in its build's (the ring round it): one site for the two.
    for (const [key, site] of this.ownSites) if (site.min.x >= origin.x && site.min.z >= origin.z && site.max.x <= max.x && site.max.z <= max.z) this.ownSites.delete(key);
    this.ownSites.set(`${origin.x},${origin.y},${origin.z}`, { name, min: { x: origin.x, z: origin.z }, max, ...(state === "stands" ? { stands: true } : {}) });
    if (state !== "design") this.ownSites.set(`${origin.x},${origin.y},${origin.z}:box`, { name, min: { x: origin.x, z: origin.z }, max, guard: { minY: origin.y, maxY: origin.y + size.y - 1 }, own: true });
    this.tellOwnSites();
  }

  /** site5: a build taken down, or one of before freed: its ground and its box let go (every own site `match` names). */
  private freeSite(match: (site: KeptSite) => boolean): number {
    this.ownSitesNow();
    let freed = 0;
    for (const [key, site] of this.ownSites) {
      if (!match(site)) continue;
      this.ownSites.delete(key);
      freed += 1;
    }
    if (freed > 0) this.tellOwnSites();
    return freed;
  }

  private tellOwnSites(): void {
    try {
      keepClear(this.owner, [...this.ownSites.values()]);
    } catch {
      // the site is the registry's to lose, not the build's
    }
  }

  private guardBuilt(structure: Structure, origin: Vec3Like): void {
    this.guard ??= new BuiltGuard(this.options.body.bot as Bot, this.options.data, this.options.commands ?? this.options.place?.send ?? null, this.options.log, () => this.running);
    this.guard.add(structure, origin);
  }

  /** A design asked for and not back yet. */
  get designing(): boolean {
    return !!this.designJob && this.designJob.ended === null;
  }

  /** The build running now, if any. */
  get running(): boolean {
    return !!this.job && this.job.ended === null;
  }

  async execute(name: string, args: unknown): Promise<string> {
    const a = (args ?? {}) as Record<string, unknown>;
    switch (name) {
      case "build_structure":
        return this.start(a);
      case "build_status":
        return this.status();
      case "wait_build":
        return this.wait(typeof a.seconds === "number" ? a.seconds : 120);
      case "build_stop":
        return this.stop(typeof a.reason === "string" && a.reason.trim() ? a.reason.trim() : "stopped by the agent");
      case "build_take_down":
        return this.takeDown(a);
      case "design_structure":
        return this.startDesign(a);
      case "use_chests_at": {
        if (!this.supply) return "Error: builds do not fetch their materials here.";
        if (![a.x, a.y, a.z].every((v) => typeof v === "number" && Number.isInteger(v))) return "Error: x, y and z must be whole numbers.";
        this.supply.addPlace({ x: a.x as number, y: a.y as number, z: a.z as number });
        return `Builds also take from the chests within 24 blocks of (${a.x}, ${a.y}, ${a.z}) from now on.`;
      }
      default:
        return `Error: no build tool ${name}.`;
    }
  }

  pending(): string | null {
    const d = this.designJob;
    if (d && d.ended !== null && !d.announced) {
      d.announced = true;
      return this.describeDesign(d);
    }
    const job = this.job;
    if (!job || job.ended === null || job.announced) return null;
    job.announced = true;
    return `The build ended. ${this.describe(job)}`;
  }

  context(): string {
    const job = this.job;
    if (!job || job.ended !== null) return "";
    if (job.takeDown) return `Taking down ${job.name} at ${at(job.origin)} is running (${this.placed(job)} of ${job.toPlace} dug): wait_build or build_status to follow it, build_stop to end it; programs you run pause it.`;
    return `A build of ${job.name} at ${at(job.origin)} is running (${this.placed(job)} of ${job.toPlace} placed): wait_build or build_status to follow it, build_stop to end it; programs you run pause it.`;
  }

  holdFinish(): string | null {
    const job = this.job;
    if (!job || job.ended !== null || job.heldFinish) return null;
    job.heldFinish = true;
    return `A build is still running (${job.takeDown ? "taking down " : ""}${job.name} at ${at(job.origin)}, ${this.placed(job)} of ${job.toPlace} ${job.takeDown ? "dug" : "placed"}). Wait for it with wait_build, or build_stop it, before you finish.`;
  }

  /** Ends a running build (the task ended, the agent stops), waiting for its cleanup. */
  async close(reason = "the task ended"): Promise<void> {
    if (this.running) await this.stop(reason);
  }

  private start(a: Record<string, unknown>): string {
    const { body, data, library } = this.options;
    if (this.running) return `Error: a build is running already. ${this.describe(this.job!)} Wait for it or build_stop it first.`;
    const name = typeof a.structure === "string" ? a.structure.trim() : "";
    const entry = library.get(name);
    if (!entry) return `Error: no structure "${name}" in the library. It has:\n${library.describe()}`;
    const coords = [a.x, a.y, a.z];
    if (coords.some((c) => c !== null && c !== undefined && !Number.isInteger(c))) return "Error: x, y and z are whole numbers (block positions), or all three null.";
    const given = coords.filter((c) => typeof c === "number").length;
    if (given !== 0 && given !== 3) return "Error: give x, y and z, or all three null for right in front of you.";
    const structure = entry.structure;
    // A design goes where it was designed for, unless told otherwise.
    const origin = given === 3 ? { x: a.x as number, y: a.y as number, z: a.z as number } : (entry.origin ?? inFront(body.bot, structure.size));
    const diff = diffStructure(structure, origin, worldOf(body.bot), data);
    const toPlace = diff.counts.place + diff.counts.replace;
    const lines = [
      `Started building ${entry.name} (${sizeText(structure.size)}) with its north-west bottom corner at ${at(origin)}; its box goes to ${at({ x: origin.x + structure.size.x - 1, y: origin.y + structure.size.y - 1, z: origin.z + structure.size.z - 1 })}.`,
      `To do: place ${toPlace}${diff.counts.dig + diff.counts.drain > 0 ? `, dig ${diff.counts.dig + diff.counts.drain} (what stands in the box and is not the structure's)` : ""}${diff.unknown.length > 0 ? `; ${diff.unknown.length} cells your world does not hold yet (too far off): the build goes there to see them first` : ""}.`,
      this.missingText(structure, origin) ?? "You carry all it needs.",
      "It runs by itself now: wait_build or build_status to follow it."
    ];
    const job: Job = { name: entry.name, structure, origin, started: Date.now(), ended: null, toPlace, controller: new AbortController(), progress: null, report: null, error: null, done: Promise.resolve(), announced: false, heldFinish: false, supplied: { took: {}, stored: {}, lacking: {}, given: {}, noRoom: {}, rounds: 0, chests: 0 } };
    this.job = job;
    // The idle routines (6g's wander, the night shelter) leave the body alone while it runs (src/body/holds.ts).
    holdIdle(this.options.body.bot as Bot, BUILD_HOLD, true);
    this.options.log?.({ type: "build_started", structure: entry.name, origin: at(origin), toPlace });
    // site5: a planner's work package is the plan's (its sites, its undo): only an own build keeps a site and a plan here.
    if (!entry.planned) {
      this.keepSite(entry.name, origin, structure.size, "building");
      savePlan(this.owner, { name: entry.name, origin, structure });
    }
    job.done = this.run(job).finally(() => holdIdle(this.options.body.bot as Bot, BUILD_HOLD, false));
    return lines.join("\n");
  }

  /**
   * site5 (the owner: "one that was started should be able to be torn down too"): an own build taken down by its plan (ownPlans.ts),
   * as a build whose every cell the build set is to be air; its ground and box are freed when nothing of it stands. A build of
   * before its plan was kept is freed at once: its box open again, the rest the model's hands' work.
   */
  private takeDown(a: Record<string, unknown>): string {
    const { body, data } = this.options;
    if (this.running) return `Error: a build is running already. ${this.describe(this.job!)} Wait for it or build_stop it first.`;
    const name = typeof a.structure === "string" ? a.structure.trim() : "";
    const coords = [a.x, a.y, a.z];
    if (coords.some((c) => c !== null && c !== undefined && !Number.isInteger(c))) return "Error: x, y and z are whole numbers (block positions), or all three null.";
    const given = coords.filter((c) => typeof c === "number").length;
    if (given !== 0 && given !== 3) return "Error: give x, y and z, or all three null for the one building of that name.";
    const place = given === 3 ? { x: a.x as number, y: a.y as number, z: a.z as number } : null;
    const same = (n: string): boolean => n.toLowerCase() === name.toLowerCase();
    const plans = plansOf(this.owner).filter((p) => same(p.name) && (!place || (p.origin.x === place.x && p.origin.y === place.y && p.origin.z === place.z)));
    if (plans.length > 1) return `Error: you built ${name} at ${plans.map((p) => at(p.origin)).join(", ")}: name its place with x, y and z.`;
    const plan = plans[0];
    if (!plan) {
      const boxes = this.ownSitesNow().filter((s) => s.guard && same(s.name) && (!place || (s.min.x === place.x && s.min.z === place.z && s.guard.minY === place.y)));
      if (boxes.length > 1) return `Error: you built ${name} at ${boxes.map((s) => at({ x: s.min.x, y: s.guard!.minY, z: s.min.z })).join(", ")}: name its place with x, y and z.`;
      const box = boxes[0];
      if (!box) return `Error: no building of yours named "${name}"${place ? ` at ${at(place)}` : ""}. Yours: ${this.ownBuildsText()}.`;
      this.freeSite((s) => same(s.name) && s.min.x === box.min.x && s.min.z === box.min.z && s.max.x === box.max.x && s.max.z === box.max.z);
      this.options.log?.({ type: "build_freed", structure: box.name, origin: at({ x: box.min.x, y: box.guard!.minY, z: box.min.z }), why: "no plan kept" });
      return `${box.name} was built before its plan was kept, so it cannot be taken down by its plan: its box, ${at({ x: box.min.x, y: box.guard!.minY, z: box.min.z })} to ${at({ x: box.max.x, y: box.guard!.maxY, z: box.max.z })}, is open again and its ground free. Take it down with mc.mine, block by block.`;
    }
    const structure = takeDownStructure(plan.structure);
    const diff = diffStructure(structure, plan.origin, worldOf(body.bot), data);
    const toDig = diff.counts.dig + diff.counts.drain + diff.counts.replace;
    if (toDig === 0 && diff.unknown.length === 0) {
      this.freeTakenDown(plan.name, plan.origin, plan.structure);
      return `Nothing of ${plan.name} at ${at(plan.origin)} stands any more: its box and ground are free again.`;
    }
    const job: Job = { name: plan.name, structure, origin: plan.origin, started: Date.now(), ended: null, toPlace: toDig, controller: new AbortController(), progress: null, report: null, error: null, done: Promise.resolve(), announced: false, heldFinish: false, supplied: { took: {}, stored: {}, lacking: {}, given: {}, noRoom: {}, rounds: 0, chests: 0 }, takeDown: { built: plan.structure, before: carried(body.bot) } };
    this.job = job;
    holdIdle(body.bot as Bot, BUILD_HOLD, true);
    this.options.log?.({ type: "build_take_down_started", structure: plan.name, origin: at(plan.origin), toDig });
    job.done = this.run(job).finally(() => holdIdle(body.bot as Bot, BUILD_HOLD, false));
    const s = plan.structure.size;
    return [
      `Started taking down ${plan.name} (${sizeText(s)}) at ${at(plan.origin)}; its box goes to ${at({ x: plan.origin.x + s.x - 1, y: plan.origin.y + s.y - 1, z: plan.origin.z + s.z - 1 })}.`,
      `To do: dig ${toDig}${diff.unknown.length > 0 ? `; ${diff.unknown.length} cells your world does not hold yet (too far off): it goes there to see them first` : ""}. Its ground and box are freed once nothing of it stands.`,
      "It runs by itself now: wait_build or build_status to follow it."
    ].join("\n");
  }

  /**
   * site5c (Toby's wall, 2026-12-11: the take-down put away 26 birch logs, the crafting table and three doors beside the wall's
   * 27 cobblestone): what a take-down may put away, what the bot carries now beyond what it carried at the start. Undefined
   * for a build.
   */
  private dugIn(job: Job): Record<string, number> | undefined {
    if (!job.takeDown) return undefined;
    const now = carried(this.options.body.bot);
    const gained: Record<string, number> = {};
    for (const [item, n] of Object.entries(now)) if (n > (job.takeDown.before[item] ?? 0)) gained[item] = n - (job.takeDown.before[item] ?? 0);
    return gained;
  }

  /** site5: what is left once a build is down: its sites, its plan, its guard over dug blocks. */
  private freeTakenDown(name: string, origin: Vec3Like, built: Structure): void {
    const max = { x: origin.x + built.size.x - 1, z: origin.z + built.size.z - 1 };
    this.freeSite((s) => s.min.x === origin.x && s.min.z === origin.z && s.max.x === max.x && s.max.z === max.z);
    dropPlan(this.owner, origin);
    this.guard?.forget(built, origin);
    this.options.log?.({ type: "build_taken_down", structure: name, origin: at(origin) });
  }

  /** site5: the agent's own buildings, by name and place, for a take-down that names none of them. */
  private ownBuildsText(): string {
    const seen = new Map<string, string>();
    for (const p of plansOf(this.owner)) seen.set(`${p.origin.x},${p.origin.z}`, `${p.name} at ${at(p.origin)}`);
    for (const s of this.ownSitesNow()) if (s.guard && !seen.has(`${s.min.x},${s.min.z}`)) seen.set(`${s.min.x},${s.min.z}`, `${s.name} at ${at({ x: s.min.x, y: s.guard.minY, z: s.min.z })}`);
    return seen.size > 0 ? [...seen.values()].join(", ") : "none";
  }

  private async run(job: Job): Promise<void> {
    const { body, data } = this.options;
    const signal = job.controller.signal;
    const region = { min: job.origin, max: { x: job.origin.x + job.structure.size.x - 1, y: job.origin.y + job.structure.size.y - 1, z: job.origin.z + job.structure.size.z - 1 } };
    let hands: (BuildHands & { release(): void }) | null = null;
    try {
      // The reflexes first (a fight, a fall), and the model's own programs: the build waits for both.
      const settled = async (): Promise<void> => {
        await body.settled();
        while (body.busy && !signal.aborted) {
          await sleep(body.context(signal), 250).catch(() => undefined);
          await body.settled();
        }
      };
      // Where the supply looks for chests (the build's corners), and the context it works in: the
      // hands' put-away mid-build uses them too.
      const near = [job.origin, region.max];
      const ctx = (): ActionContext => body.context(signal);
      // Inside the try: a body that cannot give a context (the bot gone) ends the job as failed,
      // rather than leaving it running for ever (w5's finding).
      const place = this.options.place;
      hands =
        place?.mode === "remote"
          ? remoteHands(body.context(signal), {
              data,
              send: place.send,
              radius: place.radius,
              settled,
              ...(this.options.log ? { log: this.options.log } : {}),
              ...(this.supply
                ? {
                    stash: async () => {
                      const stored = await this.supply!.storeSpoils(ctx(), this.billLeft(job), near, 3, this.dugIn(job));
                      for (const [item, n] of Object.entries(stored)) job.supplied.stored[item] = (job.supplied.stored[item] ?? 0) + n;
                    }
                  }
                : {})
            })
          : buildHands(body.context(signal), {
              data,
              region,
              settled,
              cleanup: () => body.context(AbortSignal.timeout(this.options.cleanupMs ?? 5 * 60_000)),
              log: this.options.log,
              ...(this.options.setState ? { setState: this.options.setState } : {}),
              // The body's hands put away what the build does not need before a dig when fewer than
              // 3 slots are free, and at a pass's end (w2d): a long undo would fill the inventory.
              ...(this.supply
                ? {
                    stash: async () => {
                      const stored = await this.supply!.storeSpoils(ctx(), this.billLeft(job), near, 3, this.dugIn(job));
                      for (const [item, n] of Object.entries(stored)) job.supplied.stored[item] = (job.supplied.stored[item] ?? 0) + n;
                    }
                  }
                : {})
            });
      // 6l: a build takes the bot away, as a program's goTo does: the body's cooking under way is
      // packed up first (cook.ts packBeforeLeaving; nothing when it cooks nothing).
      await settled();
      await packBeforeLeaving(ctx(), "build_structure", job.origin);
      // Rounds: the materials taken from the chests near, the build, and again while it stopped for
      // want of them and a chest still holds more (what did not fit before; the bot carries less
      // now). Spoils put away when it is done.
      await this.comeInSight(job, ctx());
      for (let round = 1; round <= 8; round++) {
        if (this.supply) {
          const s = await this.supply.ensure(ctx(), this.billLeft(job), near);
          this.addSupplied(job, s, round);
          // Again only with something new to build with: else the round would place nothing more.
          if (round > 1 && Object.keys(s.took).length + Object.keys(s.given).length === 0) break;
        }
        job.report = await executeBuild(job.structure, job.origin, hands, data, { signal, onProgress: (p) => (job.progress = p) });
        const left = job.report.remaining.place + job.report.remaining.replace;
        if (!this.supply || left === 0 || job.report.stopped) break;
        // Nothing missing: what is left is left for another reason, which another round does not change.
        const bill = this.billLeft(job);
        if (!Object.keys(bill).some((item) => bill[item]! > inventoryCount(body.bot, item))) break;
      }
      if (this.supply) {
        const stored = await this.supply.storeSpoils(ctx(), this.billLeft(job), near, Infinity, this.dugIn(job));
        for (const [item, n] of Object.entries(stored)) job.supplied.stored[item] = (job.supplied.stored[item] ?? 0) + n;
      }
    } catch (error) {
      job.error = error instanceof Error ? error.message : String(error);
    } finally {
      hands?.release();
      // ct35: a build takes its helper blocks with it, however it ends: done, stopped, or failed
      // and handed back. The hands take down what they set themselves (a support, their column);
      // what the walk set on the way (the pathfinder's tower or bridge, from afar too) was left to
      // the clean-up between programs, which a builder that takes package after package does not
      // reach. With a context of its own: the job's is cut when it was stopped.
      try {
        const tidied = await takeHelpersDown(body.context(AbortSignal.timeout(Math.min(this.options.cleanupMs ?? 5 * 60_000, HELPERS_DOWN_MS))));
        if (tidied) this.options.log?.({ type: "build_helpers_down", structure: job.name, did: tidied });
      } catch (error) {
        this.options.log?.({ type: "build_helpers_left", structure: job.name, why: error instanceof Error ? error.message : String(error) });
      }
      if (job.takeDown) {
        // site5: down when nothing of it is left to dig and every cell was seen; else its box stays closed and a call again goes on.
        const r = job.report;
        if (!job.error && r && !r.stopped && r.remaining.dig + r.remaining.drain + r.remaining.replace + r.unknown === 0) this.freeTakenDown(job.name, job.origin, job.takeDown.built);
      } else {
        try {
          this.guardBuilt(job.structure, job.origin);
        } catch (error) {
          this.options.log?.({ type: "built_guard_failed", why: error instanceof Error ? error.message : String(error) });
        }
        const left = job.report && !job.report.stopped ? job.report.remaining.place + job.report.remaining.replace : 1;
        if (left === 0 && !this.options.library.get(job.name)?.planned) this.keepSite(job.name, job.origin, job.structure.size, "stands");
      }
      job.ended = Date.now();
      this.options.log?.({ type: "build_ended", structure: job.name, report: job.report ? describeBuild(job.report) : null, error: job.error });
      try {
        this.options.onEnded?.({ name: job.name, origin: job.origin, report: job.report, error: job.error });
      } catch {
        // a listener's error is not the build's
      }
    }
  }

  private async wait(seconds: number): Promise<string> {
    const job = this.job;
    const d = this.designJob;
    if (!job && !d) return "No build was started.";
    const ms = Math.max(10, Math.min(600, Math.round(seconds))) * 1000;
    // Whatever runs: the build, the design, or both; until the first of them ends.
    const running = [job && job.ended === null ? job.done : null, d && d.ended === null ? d.done : null].filter((p): p is Promise<void> => p !== null);
    const woken = running.length > 0 ? await this.waker.wait(ms, ...running) : null;
    return woken ? `The wait ended early: ${woken}. What you waited for goes on by itself.\n${this.status()}` : this.status();
  }

  private startDesign(a: Record<string, unknown>): string {
    const { body, designer } = this.options;
    if (!designer) return "Error: no build pipeline is set up for designs (PIPELINE_V1_URL).";
    if (this.designing) return `Error: a design is under way already. ${this.describeDesign(this.designJob!)}`;
    const description = typeof a.description === "string" ? a.description.trim() : "";
    if (!description) return "Error: say what to build.";
    const size = { x: a.width, y: a.height, z: a.depth };
    if (![size.x, size.y, size.z].every((n) => Number.isInteger(n))) return "Error: width, depth and height are whole numbers.";
    const coords = [a.x, a.y, a.z];
    if (coords.some((c) => c !== null && c !== undefined && !Number.isInteger(c))) return "Error: x, y and z are whole numbers (block positions), or all three null.";
    const given = coords.filter((c) => typeof c === "number").length;
    if (given !== 0 && given !== 3) return "Error: give x, y and z, or all three null for right in front of you.";
    const s = size as Vec3Like;
    // The box and the ring the pipeline blends into the ground: in front, the ring too is ahead.
    const ringed = inFront(body.bot, { x: s.x + 4, y: s.y, z: s.z + 4 });
    const origin = given === 3 ? { x: a.x as number, y: a.y as number, z: a.z as number } : { x: ringed.x + 2, y: ringed.y, z: ringed.z + 2 };
    const draft = { origin, size: s };
    const why = Designer.refuse(draft);
    if (why) return `Error: ${why}.`;
    const spent = this.options.usage?.spent();
    if (spent) return `Error: no design: ${spent}.`;
    const d: DesignJob = { description, draft, started: Date.now(), ended: null, phase: null, controller: new AbortController(), name: null, design: null, error: null, done: Promise.resolve(), announced: false };
    this.designJob = d;
    this.options.log?.({ type: "design_started", description, origin: at(origin), size: at(s) });
    this.keepSite(`the design for "${description.slice(0, 60)}"`, origin, s, "design");
    d.done = this.runDesign(d);
    return `Asked the build pipeline for "${description}" in the box from ${at(origin)} to ${at({ x: origin.x + s.x - 1, y: origin.y + s.y - 1, z: origin.z + s.z - 1 })}, with the world round it as you see it. It takes a few minutes: wait_build or build_status say when it is ready.`;
  }

  private async runDesign(d: DesignJob): Promise<void> {
    try {
      d.design = await this.options.designer!.design({ description: d.description, draft: d.draft }, d.controller.signal, (phase) => (d.phase = phase));
      d.name = `design-${++this.designs}`;
      this.options.library.add({ name: d.name, description: `designed by the pipeline for "${d.description}"`, structure: d.design.structure, origin: d.design.origin });
      // An eval can check it: the design built, cell for cell (a scenario's "dynamic" success).
      const design = d.design;
      setDynamicCondition(designBuiltKey(this.options.body.bot.username), () => builtCondition(design.structure, design.origin));
    } catch (error) {
      d.error = error instanceof Error ? error.message : String(error);
    } finally {
      d.ended = Date.now();
      this.options.log?.({ type: "design_ended", description: d.description, name: d.name, error: d.error, seconds: (d.ended - d.started) / 1000, usage: d.design?.usage ?? null });
      const u = d.design?.usage;
      if (u && this.options.usage) {
        const read = u.cache_read_tokens ?? 0;
        this.options.usage.record(u.model, { inputTokens: (u.input_tokens ?? 0) + read + (u.cache_write_tokens ?? 0), cachedInputTokens: read, outputTokens: u.output_tokens ?? 0 }, {
          kind: "design",
          who: this.options.body.bot.username,
          building: `design/${d.name ?? "unnamed"}`,
          label: `${d.name ?? "a design"}: ${d.description.slice(0, 60)}`
        });
      }
    }
  }

  private describeDesign(d: DesignJob): string {
    const seconds = Math.round(((d.ended ?? Date.now()) - d.started) / 1000);
    if (d.ended === null) return `The design for "${d.description}" is under way (${seconds} s${d.phase ? `, ${d.phase}` : ""}).`;
    if (d.error || !d.design || !d.name) return `The design for "${d.description}" failed after ${seconds} s: ${d.error ?? "no result"}.`;
    const s = d.design.structure;
    const bill = this.missingText(s, d.design.origin);
    return `The design for "${d.description}" is ready after ${seconds} s: ${d.name}, ${sizeText(s.size)}, ${blocksOf(s)} blocks, at ${at(d.design.origin)} (the box you asked for and a ring of ground round it). Build it with build_structure("${d.name}", null, null, null). ${bill ?? "You carry all it needs."}`;
  }

  private async stop(reason: string): Promise<string> {
    const job = this.job;
    if (!job || job.ended !== null) return job ? `No build is running. ${this.describe(job)}` : "No build was started.";
    job.controller.abort(reason);
    await job.done;
    job.announced = true;
    return `Stopped: what stands stays, the helper blocks are down. ${this.describe(job)} To go on, ${job.takeDown ? "build_take_down" : "build_structure"} again with ${job.name} at x=${job.origin.x}, y=${job.origin.y}, z=${job.origin.z}.`;
  }

  private status(): string {
    const d = this.designJob;
    if (d && d.ended !== null) d.announced = true;
    if (this.job && this.job.ended !== null) this.job.announced = true;
    const parts = [this.job ? this.describe(this.job) : null, d ? this.describeDesign(d) : null].filter(Boolean);
    return parts.length > 0 ? parts.join("\n") : "No build was started.";
  }

  /** The items the cells still to place need (a double slab two slabs). */
  private billLeft(job: Job): Record<string, number> {
    const diff = diffStructure(job.structure, job.origin, worldOf(this.options.body.bot), this.options.data);
    return materialBill(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => c.target), this.options.data).items;
  }

  /**
   * The site in the bot's world first: cells it does not hold (a chunk not loaded: the bot far off,
   * or just joined) are no work to the diff, and a build of them "ends" at once with nothing placed
   * (w6: a sub-agent that joined at the world spawn took a house 7,000 blocks off and handed it back
   * three times). It walks towards the site until its world holds every cell, then counts again.
   */
  private async comeInSight(job: Job, ctx: ActionContext): Promise<void> {
    const { body, data } = this.options;
    const bot = body.bot as Bot;
    const unknown = (): number => diffStructure(job.structure, job.origin, worldOf(bot), data).unknown.length;
    const before = unknown();
    if (before === 0) return;
    const centre = { x: job.origin.x + Math.floor(job.structure.size.x / 2), y: job.origin.y, z: job.origin.z + Math.floor(job.structure.size.z / 2) };
    this.options.log?.({ type: "build_site_unseen", structure: job.name, unknown: before, from: at(bot.entity.position.floored()) });
    // A short wait first: the chunks of a bot that just joined or teleported come within seconds.
    if (await waitFor(ctx, () => unknown() === 0, 5000, 250)) return this.recount(job);
    const distance = bot.entity.position.distanceTo(new Vec3(centre.x, centre.y, centre.z));
    await runGoal(ctx, new goals.GoalNear(centre.x, centre.y, centre.z, 12), defaultNavTimeout(distance), `get to the site at ${at(centre)} to see it`);
    await waitFor(ctx, () => unknown() === 0, 10_000, 250);
    this.recount(job);
  }

  private recount(job: Job): void {
    const now = diffStructure(job.structure, job.origin, worldOf(this.options.body.bot), this.options.data).counts;
    // site5: a take-down's work is digs.
    job.toPlace = Math.max(job.toPlace, job.takeDown ? now.dig + now.drain + now.replace : now.place + now.replace);
  }

  private addSupplied(job: Job, s: SupplyResult, round: number): void {
    for (const [item, n] of Object.entries(s.took)) job.supplied.took[item] = (job.supplied.took[item] ?? 0) + n;
    for (const [item, n] of Object.entries(s.stored)) job.supplied.stored[item] = (job.supplied.stored[item] ?? 0) + n;
    for (const [item, n] of Object.entries(s.given)) job.supplied.given[item] = (job.supplied.given[item] ?? 0) + n;
    job.supplied.lacking = s.lacking;
    job.supplied.noRoom = s.noRoom;
    job.supplied.rounds = round;
    job.supplied.chests = Math.max(job.supplied.chests, s.chests);
  }

  private placed(job: Job): number {
    const now = diffStructure(job.structure, job.origin, worldOf(this.options.body.bot), this.options.data).counts;
    // site5: a take-down's work is digs.
    if (job.takeDown) return Math.max(0, job.toPlace - (now.dig + now.drain + now.replace));
    return Math.max(0, job.toPlace - (now.place + now.replace));
  }

  /** site5: how a take-down stands, in the words of a build's status. */
  private describeTakeDown(job: Job): string {
    const { body, data } = this.options;
    const now = diffStructure(job.structure, job.origin, worldOf(body.bot), data);
    const left = now.counts.dig + now.counts.drain + now.counts.replace;
    const seconds = Math.round(((job.ended ?? Date.now()) - job.started) / 1000);
    const p = body.bot.entity?.position;
    const where = p ? ` You are at ${at({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) })}.` : "";
    const head = `Taking down ${job.name} at ${at(job.origin)}`;
    const dug = Math.max(0, job.toPlace - left);
    if (job.ended === null) {
      const step = job.progress ? `, pass ${job.progress.pass}, step ${job.progress.step} of ${job.progress.steps}` : "";
      return `${head}: running for ${seconds} s${step}; dug ${dug} of ${job.toPlace}, still to dig ${left}.${where}`;
    }
    const again = `build_take_down again with ${job.name} at x=${job.origin.x}, y=${job.origin.y}, z=${job.origin.z} goes on; its box stays closed until nothing of it stands.`;
    if (job.error) return `${head}: it failed after ${seconds} s: ${job.error}. Still to dig ${left}; ${again}${where}`;
    const r = job.report!;
    const stored = Object.entries(job.supplied.stored).map(([item, n]) => `${item} ${n}`).join(", ");
    const put = stored ? ` Put away in a chest near: ${stored}.` : "";
    if (left + now.unknown.length === 0) return `${job.name} at ${at(job.origin)}: taken down in ${seconds} s (${dug} dug, ${r.helpers.placed} helper blocks, all taken down); its box and ground are free again.${put}${where}`;
    const problems = r.failures.slice(0, 3).map((f) => `${f.kind} at ${at(f.pos)}: ${f.why}`);
    return `${head}: ${r.stopped ? `stopped (${r.stopped})` : "not finished"} after ${seconds} s: ${dug} dug, still to dig ${left}${now.unknown.length > 0 ? `, ${now.unknown.length} cells your world does not hold` : ""}.${problems.length > 0 ? ` Problems: ${problems.join("; ")}.` : ""}${put} ${again}${where}`;
  }

  /** The cells still to place that you have no item for, as "item n" (null when you carry all). */
  private missingText(structure: Structure, origin: Vec3Like): string | null {
    const { body, data } = this.options;
    const diff = diffStructure(structure, origin, worldOf(body.bot), data);
    const bill = materialBill(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => c.target), data);
    const missing = Object.entries(bill.items)
      .map(([item, n]) => [item, n - inventoryCount(body.bot, item)] as const)
      .filter(([, n]) => n > 0)
      .map(([item, n]) => `${item} ${n}`);
    const special = bill.special.length > 0 ? ` (${bill.special.map((s) => `${s.item} takes ${s.obtain === "silk_touch" ? "silk touch" : "shears"} to get`).join(", ")})` : "";
    const cannot = Object.keys(bill.unobtainable).length + Object.keys(bill.unknown).length > 0 ? ` Not built at all: ${[...Object.keys(bill.unobtainable), ...Object.keys(bill.unknown)].join(", ")}.` : "";
    const fetch = this.supply ? "; the build takes it from the chests near the build and near you by itself (use_chests_at names another store), and says at the end what no chest held" : "; it places what you have and says what is left";
    return missing.length > 0 ? `Missing: ${missing.join(", ")}${special}${fetch}.${cannot}` : cannot ? cannot.trim() : null;
  }

  /**
   * spoil1: the words for blocks the command would have given and the inventory had no room for: what it is full of (the
   * spoils the build does not need, the most first), and the way on.
   */
  private noRoomText(job: Job, noRoom: Record<string, number>): string {
    const list = (o: Array<[string, number]>): string => o.map(([item, n]) => `${item} ${n}`).join(", ");
    const spoils = Object.entries(this.supply?.spoils(this.billLeft(job)) ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const full = spoils.length > 0 ? ` It is full of what the build does not need: ${list(spoils)}.` : "";
    return `No room in the inventory for the rest of the build (${list(Object.entries(noRoom))}; ${this.options.body.bot.inventory.emptySlotCount()} slots free), and no store near took what it carries besides.${full} Put that into a chest beside the site (mc.deposit; a site has one store, on dry open ground off what is planned), then call build_structure again.`;
  }

  private describe(job: Job): string {
    if (job.takeDown) return this.describeTakeDown(job);
    const { body, data } = this.options;
    const now = diffStructure(job.structure, job.origin, worldOf(body.bot), data).counts;
    const left = now.place + now.replace;
    const seconds = Math.round(((job.ended ?? Date.now()) - job.started) / 1000);
    const p = body.bot.entity?.position;
    const where = p ? ` You are at ${at({ x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) })}.` : "";
    const head = `${job.name} at ${at(job.origin)}`;
    if (job.ended === null) {
      const step = job.progress ? `, pass ${job.progress.pass}, step ${job.progress.step} of ${job.progress.steps}` : "";
      return `${head}: running for ${seconds} s${step}; placed ${Math.max(0, job.toPlace - left)} of ${job.toPlace}, still to do: place ${left}${now.dig + now.drain > 0 ? `, dig ${now.dig + now.drain}` : ""}.${where}`;
    }
    if (job.error) return `${head}: it failed after ${seconds} s: ${job.error}. Still to do: place ${left}.${where}`;
    const r = job.report!;
    const unseen = diffStructure(job.structure, job.origin, worldOf(body.bot), data).unknown.length;
    const done = left + now.dig + now.drain + now.adjust + unseen === 0;
    const missing = this.missingText(job.structure, job.origin);
    const problems = r.failures.filter((f) => !/carried/.test(f.why)).slice(0, 3).map((f) => `${f.kind} at ${at(f.pos)}: ${f.why}`);
    const sup = job.supplied;
    const list = (o: Record<string, number>): string => Object.entries(o).map(([item, n]) => `${item} ${n}`).join(", ");
    const supplied = this.supply && (Object.keys(sup.took).length + Object.keys(sup.stored).length > 0)
      ? `From the chests: took ${list(sup.took) || "nothing"}${Object.keys(sup.stored).length > 0 ? `; put away ${list(sup.stored)}` : ""}.`
      : "";
    const given = Object.keys(sup.given).length > 0 ? `Given for the build, as no chest near held it: ${list(sup.given)}.` : "";
    const lacking = this.supply && !done && Object.keys(sup.lacking).length > 0 ? `No chest near held: ${list(sup.lacking)}; get it, or name the store with use_chests_at, and call build_structure again.` : "";
    // spoil1 (supply.ts setStore): the blocks were the command's to give, the room was missing (Toby's market hall, 2026-12-15).
    const noRoom = this.supply && !done && Object.keys(sup.noRoom).length > 0 ? this.noRoomText(job, sup.noRoom) : "";
    const parts = [
      done ? `${head}: built, every block as wanted, in ${seconds} s (${job.toPlace} placed, ${r.helpers.placed} helper blocks, all taken down).` : `${head}: ${r.stopped ? `stopped (${r.stopped})` : "not finished"} after ${seconds} s: ${r.placed} placed, still to do: place ${left}${now.dig + now.drain > 0 ? `, dig ${now.dig + now.drain}` : ""}.`.replace(`: ${r.placed} placed,`, `: ${Math.max(0, job.toPlace - left)} placed,`),
      supplied,
      given,
      noRoom,
      lacking || (!done && missing && !noRoom ? missing : ""),
      !done && problems.length > 0 ? `Problems: ${problems.join("; ")}.` : "",
      r.helpers.left.length > 0 ? `Helper blocks it could not take down: ${r.helpers.left.map(at).join(", ")}.` : "",
      unseen > 0 ? `${unseen} cells of it your world does not hold (too far off): go nearer and build_structure again.` : ""
    ];
    return parts.filter(Boolean).join(" ") + where;
  }
}

export { AGENT_BUILD_DEFAULT, BUILD_OFF_JOIN_LINE, BUILD_SWITCH_HOW, buildClosed, buildToolsSetting, type BuildToolsSetting } from "./buildSwitch";

/** Where an agent's builds run, for MC_VANILLA (src/core/vanilla.ts), and the harness's command channel in an eval. */
export interface BuildAidScope {
  /** An eval run (its scenario a building one or not) or `npm run agent`; absent: an eval run that is no building one (no aids). */
  scope?: AssistScope;
  /**
   * The command channel the aids use: in an eval run the harness's own RCON (one connection, so the
   * replies never mix with its tick samples); absent: a connection of the build's own (npm run agent).
   */
  commands?: (command: string) => Promise<string>;
}

/** The build aids' options for one agent's builds; none in strict mode or out of scope. */
export type BuildAids = Pick<BuildToolsOptions, "setState" | "place" | "commands" | "supply">;

/**
 * The non-vanilla build aids (src/core/vanilla.ts) for this agent's builds: with MC_VANILLA=build-assist
 * in scope, BUILD_SET_STATE, BUILD_PLACE=remote and BUILD_SUPPLY=given over one command channel;
 * none in strict mode, where a setting asking for one is said once in the trace and ignored.
 */
export function buildAidsFor(bot: BuildBody["bot"], env: NodeJS.ProcessEnv, aid: BuildAidScope, log?: (event: Record<string, unknown>) => void): BuildAids {
  if (!buildAssistAllowed(aid.scope ?? { kind: "eval", buildingScenario: false }, env)) return vanillaBuild(env, aid, log);
  const send = aid.commands ?? commandChannelFor(bot, env, log);
  const setState = send && setStateSetting(env) === "on" ? commandStateSetter(send) : null;
  const setting = placeSetting(env);
  if (setting.mode === "remote" && !send) log?.({ type: "build_place_vanilla", why: "BUILD_PLACE=remote needs RCON_PASSWORD for the bot's server" });
  const place = setting.mode === "remote" && send ? { ...setting, send } : null;
  return { ...(setState ? { setState } : {}), ...(place ? { place } : {}), ...(send ? { commands: send } : {}), ...supplyFromEnv(env) };
}

/** The set without the aids: none, and a setting that asks for one said once in the trace. */
export function vanillaBuild(env: NodeJS.ProcessEnv, aid: BuildAidScope, log?: (event: Record<string, unknown>) => void): BuildAids {
  const ignored = ignoredAids(env);
  if (ignored.length === 0) return {};
  const why = vanillaMode(env) === "strict" ? `${VANILLA_ENV}=strict: a build is placed as a player places` : buildAssistAllowed(aid.scope ?? { kind: "eval", buildingScenario: false }, env) ? "not a building or settlement task: its builds are vanilla" : "not a building scenario: its builds are vanilla";
  log?.({ type: "build_vanilla", mode: vanillaMode(env), ignored, why });
  return {};
}

/**
 * The loop's `taskTools` (src/brain/agent.ts) for one agent: one set of build tools for all its
 * tasks, so a build started in one task is still followed (and stopped) in the next. Tools cost
 * prompt tokens on every call, so with "auto" a task gets them only when its goal is about a
 * building or a settlement (src/build/goals.ts: not a Nether portal, a shelter or a blaze cage),
 * or while a build of an earlier task still runs.
 *
 * MC_VANILLA (src/core/vanilla.ts): the set with the build aids only for a building or settlement
 * task with build-assist in scope; any other task (BRAIN_BUILD=on) gets a set without them, and a
 * running build keeps the set it started in.
 */
export function buildTaskTools(body: BuildBody, options: { data?: BlockData; library?: StructureLibrary; log?: (event: Record<string, unknown>) => void; setting?: BuildToolsSetting; env?: NodeJS.ProcessEnv; usage?: BuildToolsOptions["usage"] } & BuildAidScope = {}): (task: { goal: string }) => ToolHandler | null {
  const env = options.env ?? process.env;
  const setting = options.setting ?? buildToolsSetting(env);
  const make = (assisted: boolean): BuildTools => {
    const data = options.data ?? blockDataFor();
    const designer = designerFromEnv(body.bot, data, env);
    const aids = assisted ? buildAidsFor(body.bot, env, options, options.log) : vanillaBuild(env, options, options.log);
    return new BuildTools({ body, data, library: options.library ?? StructureLibrary.standard(data), ...(options.log ? { log: options.log } : {}), ...(designer ? { designer } : {}), ...aids, ...(options.usage ? { usage: options.usage } : {}) });
  };
  return taskToolsOf(setting, buildAssistAllowed(options.scope ?? { kind: "eval", buildingScenario: false }, env), make);
}

/**
 * The per-task choice of both factories: none (off, or auto and no building task and no build
 * running), the running build's set, the set with the aids (a building task, aids allowed), or the
 * set without them.
 */
export function taskToolsOf<T extends { running: boolean }>(setting: BuildToolsSetting, aidsAllowed: boolean, make: (assisted: boolean) => T): (task: { goal: string }, route?: TaskRoute | null) => T | null {
  let assisted: T | null = null;
  let plain: T | null = null;
  return (task, route) => {
    if (setting === "off") return null;
    const running = assisted?.running ? assisted : plain?.running ? plain : null;
    if (running) return running;
    // w10: the router's word when there is one (the building group; a settlement brings it), else the goal's words.
    const building = routed(route, "building", () => isBuildingGoal(task.goal));
    if (setting === "auto" && !building) return null;
    if (aidsAllowed && building) return (assisted ??= make(true));
    return (plain ??= make(false));
  };
}

/** BUILD_SUPPLY=given as the build tools' option (tests of building: what no chest holds given by command); nothing for chests. */
export function supplyFromEnv(env: NodeJS.ProcessEnv = process.env): Pick<BuildToolsOptions, "supply"> {
  return supplySetting(env) === "given" ? { supply: "given" } : {};
}


/** Where a structure goes "right in front of you": its near edge two blocks ahead, centred on the bot. */
export function inFront(bot: Bot, size: Vec3Like): Vec3Like {
  const p = bot.entity.position;
  const feet = { x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) };
  const look = { x: -Math.sin(bot.entity.yaw), y: 0, z: -Math.cos(bot.entity.yaw) };
  const facing = horizontalOf(look, 1) ?? (Math.abs(look.x) > Math.abs(look.z) ? (look.x > 0 ? "east" : "west") : look.z > 0 ? "south" : "north");
  const cx = feet.x - Math.floor(size.x / 2);
  const cz = feet.z - Math.floor(size.z / 2);
  switch (facing) {
    case "south":
      return { x: cx, y: feet.y, z: feet.z + 2 };
    case "north":
      return { x: cx, y: feet.y, z: feet.z - 2 - (size.z - 1) };
    case "east":
      return { x: feet.x + 2, y: feet.y, z: cz };
    default:
      return { x: feet.x - 2 - (size.x - 1), y: feet.y, z: cz };
  }
}

function at(p: Vec3Like): string {
  return `(${p.x}, ${p.y}, ${p.z})`;
}

/**
 * The build pipeline for designs (w4), when PIPELINE_V1_URL names one (PIPELINE_V1_TOKEN for its
 * key, when it has one). The context is captured as the bot perceives it: under the vanilla
 * profile a cell out of sight goes as unseen, and the pipeline leaves it as it is.
 */
export function designerFromEnv(bot: Bot, data: BlockData, env: NodeJS.ProcessEnv = process.env): Designer | null {
  const baseUrl = (env.PIPELINE_V1_URL ?? "").trim();
  if (!baseUrl) return null;
  const token = (env.PIPELINE_V1_TOKEN ?? "").trim();
  const client = new InferenceClient({ baseUrl, ...(token ? { token } : {}) });
  const world = worldOf(bot);
  return new Designer({ client, data, materials: materialsLevel(env), world: (p) => {
    const seen = perceivedBlockAt(bot, p);
    if (!seen) return null;
    return seen.unseen ? UNSEEN : world(p);
  } });
}

/** The key under which the last design a bot got is registered as a condition (w4, for evals). */
export function designBuiltKey(botName: string): string {
  return `design-built:${botName}`;
}

/**
 * A structure built at its place, as conditions on the bot's view: every cell that is something to
 * build (not air, not ground the design keeps, not a plant of its ring, not a cell it did not see).
 */
export function builtCondition(structure: Structure, origin: Vec3Like): Condition {
  const of: Condition[] = [];
  for (const c of eachCell(structure)) {
    const s = c.state;
    if (isAir(s) || isUnseen(s) || isLiquid(s) || isReplaceable(s) || sameGround(s.name, "dirt")) continue;
    of.push({ type: "blockAt", pos: { x: origin.x + c.x, y: origin.y + c.y, z: origin.z + c.z }, block: s.name });
  }
  return { type: "all", of };
}
