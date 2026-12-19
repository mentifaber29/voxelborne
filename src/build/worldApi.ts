import { createHash } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import type { Bot } from "mineflayer";
import type { Vec3Like } from "../core/worldState";
import type { BlockData } from "./blockData";
import { AIR, LIQUIDS, REPLACEABLE, blockState, type BlockState } from "./blockState";
import { structureFrom, writeSchematic, type Structure } from "./schematic";

/**
 * The build planner's world API (round w5), for a vanilla server: what the pipeline's Fabric mod
 * serves on 1.20.1 (`settlement_planner/world_client.py`), here read from a bot's view of the world.
 * The planner surveys the ground (`/world/terrain`), asks which blocks exist (`/world/blocks`) and
 * reads the box round a plot (`/world/capture`). Served for agents (an agent's own bot, or an
 * observer for the planner in agents mode) it places nothing: that world is built by agents in
 * survival, so `/world/apply` and `/world/undo` are refused as the mod refuses them with placement
 * disabled, and the planner runs with PIPELINE_PLANNER_PLACEMENT=agents, handing each result to
 * agents as a work package (src/build/packageTools.ts). Round w8's admin backend gives it a
 * `placement` (src/build/adminWorld.ts: placement by server command, with an undo) and a `view`
 * (the observer moved over what the planner asks about); only that backend has one.
 *
 * The reader is the planner's eyes, not the agent's: a bot's loaded chunks, as the mod reads its
 * server's. The planner is the engine that decides what goes where (the owner's rule); the agent
 * that builds still sees through its perception profile. A column whose chunk the bot has not
 * loaded is unknown, as the mod reports an unloaded chunk, never guessed.
 *
 * The survey follows the mod's TerrainSurvey rule for rule: the highest block that blocks motion,
 * then down through vegetation, plants, liquids and air to the first block a building stands on;
 * water where a liquid stands above that; the ground editable when it is natural terrain.
 */

/** A world as the planner reads it. */
export interface WorldReader {
  readonly dataVersion: number;
  /** The lowest and highest block y of the dimension (inclusive). */
  readonly minY: number;
  readonly maxY: number;
  /** "minecraft:overworld", ... */
  readonly dimension: string;
  /** Whether the chunk holding column (x, z) is loaded. */
  loaded(x: number, z: number): boolean;
  /** The block there, or null where its chunk is not loaded. */
  blockAt(x: number, y: number, z: number): BlockState | null;
}

/** The mod's sentinel for a column it cannot answer (Integer.MIN_VALUE). */
export const UNKNOWN_SURFACE = -2147483648;
/** The context round a "model" capture: the mod's halo (its 32/48 snapping was the old voxel model's). */
export const MODEL_HALO = 8;
/** A survey whose answer would not fit a response is refused: 2048 by 2048 columns (w14; the mod's limit of 512 by 512 before). */
export const MAX_SURVEY_COLUMNS = 4_194_304;
export const MAX_CAPTURE_CELLS = 4_000_000;
/** How far below the canopy the ground is looked for (the mod's MAX_CANOPY_DESCENT). */
const MAX_CANOPY_DESCENT = 48;

const FLUID_BLOCKS = new Set(["water", "lava", "bubble_column", "kelp", "kelp_plant", "seagrass", "tall_seagrass"]);
/** Blocks with a collision box that still do not block motion (the game's own exceptions). */
const NO_MOTION_BLOCK = new Set(["cobweb", "bamboo_sapling"]);

/** Solid vegetation and natural obstacles whose names carry no usable suffix (the mod's VEGETATION_BLOCKS). */
const VEGETATION_BLOCKS = new Set([
  "azalea", "bamboo", "bee_nest", "beehive", "big_dripleaf", "brown_mushroom_block", "cactus", "cocoa", "flowering_azalea", "hay_block", "large_fern", "lilac",
  "mangrove_roots", "melon", "moss_block", "moss_carpet", "muddy_mangrove_roots", "peony", "pitcher_plant", "pumpkin", "red_mushroom_block", "rose_bush", "snow",
  "sugar_cane", "sunflower", "sweet_berry_bush", "tall_grass", "vine"
]);
/** What the mod's block tags add: flowers and crops (logs, leaves and saplings go by their suffixes). */
const TAGGED_VEGETATION = new Set([
  "dandelion", "poppy", "blue_orchid", "allium", "azure_bluet", "red_tulip", "orange_tulip", "white_tulip", "pink_tulip", "oxeye_daisy", "cornflower",
  "lily_of_the_valley", "wither_rose", "torchflower", "pink_petals", "spore_blossom", "mangrove_propagule", "cherry_leaves", "flowering_azalea_leaves",
  "wheat", "carrots", "potatoes", "beetroots", "melon_stem", "pumpkin_stem", "torchflower_crop", "pitcher_crop", "open_eyeblossom", "closed_eyeblossom",
  "wildflowers", "cactus_flower"
]);
const VEGETATION_SUFFIXES = ["_leaves", "_log", "_wood", "_hyphae", "_stem", "_sapling", "_mushroom"];
/** Ground a road may cut or fill (the mod's NATURAL_SURFACE_BLOCKS); ores, infested blocks and terracotta by name. */
const NATURAL_SURFACE = new Set([
  "bedrock", "stone", "granite", "diorite", "andesite", "deepslate", "tuff", "calcite", "dirt", "coarse_dirt", "rooted_dirt", "grass_block", "podzol",
  "mycelium", "mud", "packed_mud", "clay", "sand", "red_sand", "gravel", "sandstone", "red_sandstone", "netherrack", "crimson_nylium", "warped_nylium",
  "soul_sand", "soul_soil", "end_stone", "dripstone_block", "magma_block", "snow_block", "ice", "packed_ice", "blue_ice", "moss_block"
]);

export interface Box {
  min: Vec3Like;
  max: Vec3Like;
}

export interface Survey {
  origin: [number, number];
  size: [number, number];
  /** [x][z]: the y of the block a building stands on, or UNKNOWN_SURFACE. */
  surface: number[][];
  waterSurface: number[][];
  water: boolean[][];
  editable: boolean[][];
  unknownColumns: number;
}

const hasFluid = (s: BlockState): boolean => FLUID_BLOCKS.has(s.name) || s.properties.waterlogged === "true";
const isVegetation = (s: BlockState): boolean => VEGETATION_BLOCKS.has(s.name) || TAGGED_VEGETATION.has(s.name) || VEGETATION_SUFFIXES.some((x) => s.name.endsWith(x));
/** Above the ground a building stands on: air, what a block replaces, a liquid, a plant or a tree. */
const aboveGroundCover = (s: BlockState): boolean => AIR.has(s.name) || REPLACEABLE.has(s.name) || LIQUIDS.has(s.name) || hasFluid(s) || isVegetation(s);
export const isNaturalSurface = (name: string): boolean => name.endsWith("_ore") || name.startsWith("infested_") || name.endsWith("_terracotta") || NATURAL_SURFACE.has(name);

/** The survey of a rectangle of columns, by the mod's rules. */
export function survey(reader: WorldReader, data: BlockData, origin: [number, number], size: [number, number]): Survey {
  const columns = surveyByColumn(reader, data, origin, size);
  for (;;) {
    const step = columns.next();
    if (step.done) return step.value;
  }
}

/**
 * The same survey in slices of the thread (ct4): a column costs some 250 block reads from the
 * build limit down, so the ground round a town's place (288 by 288 columns) held the thread for 5 s
 * with one bot and 11.5 s with three (run ct4-1, 2026-11-30). Every bot of the process stood still
 * meanwhile, and the planner had closed its idle connections by the end, so the answer was lost.
 * Here the work stops every `sliceMs` for one turn of the event loop.
 */
export async function surveySliced(reader: WorldReader, data: BlockData, origin: [number, number], size: [number, number], sliceMs = 12): Promise<Survey> {
  const columns = surveyByColumn(reader, data, origin, size);
  let since = performance.now();
  for (;;) {
    const step = columns.next();
    if (step.done) return step.value;
    if (performance.now() - since < sliceMs) continue;
    await new Promise<void>((resolve) => setImmediate(resolve));
    since = performance.now();
  }
}

/** The survey, a column a step. */
function* surveyByColumn(reader: WorldReader, data: BlockData, origin: [number, number], size: [number, number]): Generator<void, Survey, void> {
  const blocksMotion = (s: BlockState): boolean => !AIR.has(s.name) && !NO_MOTION_BLOCK.has(s.name) && data.isSolid(s.name);
  const [sx, sz] = size;
  const surface: number[][] = [];
  const waterSurface: number[][] = [];
  const water: boolean[][] = [];
  const editable: boolean[][] = [];
  let unknownColumns = 0;
  for (let ix = 0; ix < sx; ix++) {
    surface.push(new Array<number>(sz).fill(UNKNOWN_SURFACE));
    waterSurface.push(new Array<number>(sz).fill(UNKNOWN_SURFACE));
    water.push(new Array<boolean>(sz).fill(false));
    editable.push(new Array<boolean>(sz).fill(false));
    for (let iz = 0; iz < sz; iz++) {
      yield;
      const x = origin[0] + ix;
      const z = origin[1] + iz;
      if (!reader.loaded(x, z)) {
        unknownColumns++;
        continue;
      }
      // OCEAN_FLOOR (blocks motion) and MOTION_BLOCKING (that, or a fluid), top down.
      let canopy: number | null = null;
      let blocking: number | null = null;
      for (let y = reader.maxY; y >= reader.minY && canopy === null; y--) {
        const s = reader.blockAt(x, y, z);
        if (!s) break;
        const motion = blocksMotion(s);
        if (blocking === null && (motion || hasFluid(s))) blocking = y;
        if (motion) canopy = y;
      }
      if (canopy === null || blocking === null) {
        // Nothing to stand on in the whole column (the void round a site in the sky).
        unknownColumns++;
        continue;
      }
      let ground = canopy;
      const top = reader.blockAt(x, canopy, z);
      if (top && aboveGroundCover(top)) {
        const floor = Math.max(reader.minY, canopy - MAX_CANOPY_DESCENT);
        for (let y = canopy - 1; y >= floor; y--) {
          const s = reader.blockAt(x, y, z);
          if (!s) break;
          if (aboveGroundCover(s)) continue;
          ground = y;
          break;
        }
      }
      surface[ix][iz] = ground;
      editable[ix][iz] = isNaturalSurface(reader.blockAt(x, ground, z)?.name ?? "");
      water[ix][iz] = blocking > canopy;
      waterSurface[ix][iz] = blocking > canopy ? blocking : ground;
    }
  }
  return { origin, size, surface, waterSurface, water, editable, unknownColumns };
}

export class WorldApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export interface CapturePlan {
  mode: "model" | "exact";
  apply: Box;
  capture: Box;
  draft: Box | null;
}

/** The capture's geometry, as the mod's CapturePlan derives it. */
export function planCapture(reader: WorldReader, apply: Box, draft: Box | null, mode: "model" | "exact"): CapturePlan {
  checkInWorld(reader, apply, "applyBox");
  if (draft && !(["x", "y", "z"] as const).every((a) => draft.min[a] >= apply.min[a] && draft.max[a] <= apply.max[a])) {
    throw new WorldApiRequestError(400, "bad_request", "draftBox must lie inside applyBox");
  }
  const halo = mode === "exact" ? 0 : MODEL_HALO;
  const capture: Box = {
    min: { x: apply.min.x - halo, y: Math.max(reader.minY, apply.min.y - halo), z: apply.min.z - halo },
    max: { x: apply.max.x + halo, y: Math.min(reader.maxY, apply.max.y + halo), z: apply.max.z + halo }
  };
  const cells = (capture.max.x - capture.min.x + 1) * (capture.max.y - capture.min.y + 1) * (capture.max.z - capture.min.z + 1);
  if (cells > MAX_CAPTURE_CELLS) throw new WorldApiRequestError(400, "bad_request", `a capture of ${cells} blocks is more than ${MAX_CAPTURE_CELLS}`);
  return { mode, apply, capture, draft };
}

/** The box as it stands, as a structure (written as a Sponge schematic, properties sorted as the game prints them). */
export function captureBox(reader: WorldReader, box: Box): Structure {
  for (let cx = Math.floor(box.min.x / 16); cx <= Math.floor(box.max.x / 16); cx++) {
    for (let cz = Math.floor(box.min.z / 16); cz <= Math.floor(box.max.z / 16); cz++) {
      if (!reader.loaded(cx * 16, cz * 16)) throw new WorldApiRequestError(409, "not_loaded", `the chunk at (${cx * 16}, ${cz * 16}) is not loaded where the planner looks: have a bot (or a player) near it`);
    }
  }
  const size = { x: box.max.x - box.min.x + 1, y: box.max.y - box.min.y + 1, z: box.max.z - box.min.z + 1 };
  return structureFrom(size, reader.dataVersion, (x, y, z) => {
    const s = reader.blockAt(box.min.x + x, box.min.y + y, box.min.z + z);
    if (!s) throw new WorldApiRequestError(409, "not_loaded", `(${box.min.x + x}, ${box.min.y + y}, ${box.min.z + z}) is not loaded`);
    return s;
  });
}

/** The ground of a request's columns, for a view to bring in. */
export interface ViewArea {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
  /** A height to look from when the observer has to change dimension. */
  y?: number;
}

/** Brings columns into the reader's view (round w8: the observer moved there). */
export interface WorldView {
  /** The widest square of columns one `ensure` brings in; a survey goes in tiles of it. */
  readonly reach: number;
  /** Resolves once the area is loaded in that dimension, or once it gave up (what is not loaded stays unknown). */
  ensure(area: ViewArea, dimension: string | null): Promise<void>;
}

export interface ArmState {
  placementEnabled: boolean;
  armed: boolean;
  secondsRemaining: number;
  maxArmSeconds: number;
}

export interface ApplyRequest {
  box: Box;
  /** The schematic, base64 (the request's own). */
  schematic: unknown;
  keeps: Box[];
  placementId: string | null;
  dimension: string | null;
}

export interface UndoRequest {
  box: Box;
  snapshot: unknown;
  dimension: string | null;
}

/** The write side of the mod's world API (round w8, src/build/adminWorld.ts). */
export interface WorldPlacement {
  state(): ArmState;
  disarm(): ArmState;
  apply(request: ApplyRequest): Promise<Record<string, unknown>>;
  undo(request: UndoRequest): Promise<Record<string, unknown>>;
}

/** A box inside the dimension's build height, min below max (the mod's requireInBuildHeight). */
export function checkInWorld(reader: WorldReader, box: Box, name: string): void {
  for (const axis of ["x", "y", "z"] as const) {
    if (box.min[axis] > box.max[axis]) throw new WorldApiRequestError(400, "bad_request", `${name} min.${axis} is above max.${axis}`);
  }
  if (box.min.y < reader.minY || box.max.y > reader.maxY) {
    throw new WorldApiRequestError(400, "bad_request", `${name} spans y=${box.min.y}..${box.max.y}, outside the dimension build height ${reader.minY}..${reader.maxY}`);
  }
}

export interface WorldApiOptions {
  reader: WorldReader;
  data: BlockData;
  /** Placement by command (admin mode only); without it every write is refused. */
  placement?: WorldPlacement;
  /** Moves the reader's eyes over what is asked about; without it only what is loaded is read. */
  view?: WorldView;
  /** 127.0.0.1 by default; the planner runs on this machine. */
  host?: string;
  /** 0 picks a free port. */
  port?: number;
  /** When set, every request needs "Authorization: Bearer <token>" (PIPELINE_PLANNER_WORLD_API_TOKEN on the planner's side). */
  token?: string;
  log?: (event: Record<string, unknown>) => void;
}

export interface WorldApiServer {
  readonly url: string;
  close(): Promise<void>;
}

const NO_PLACEMENT: ArmState = { placementEnabled: false, armed: false, secondsRemaining: 0, maxArmSeconds: 0 };
/** An apply's body carries the schematic: the planner's own bound (max_schematic_bytes). */
const MAX_WRITE_BODY = 96 * 1024 * 1024;

const PLACEMENT_REFUSED =
  "this world is built by agents in survival: nothing is placed by command. Run the planner with PIPELINE_PLANNER_PLACEMENT=agents, and its results become work packages for agents.";

/** What the world API answers a request with: the HTTP status and the JSON body. */
export interface WorldApiAnswer {
  status: number;
  body: unknown;
}

/** The world API's answers without a server (ct2): the same requests, however they come in. */
export interface WorldApiAnswerer {
  /**
   * The answer to one request: `method` and `path` as over HTTP ("GET", "/world/terrain"); `payload`
   * the query's values for a GET, the JSON body for a POST. Never throws for a request that is
   * wrong: that is an answer with its status, as over HTTP.
   */
  answer(method: string, path: string, payload: Record<string, unknown>): Promise<WorldApiAnswer>;
}

/**
 * The world API over a reader, as a function (ct2). A town's district has its ground read by the
 * agents that stand in it, and they open no port for it: they fetch the planner's requests and
 * answer them with this (src/build/worldEyes.ts). startWorldApi serves the same answers over HTTP.
 */
export function worldApiAnswerer(options: Pick<WorldApiOptions, "reader" | "data" | "placement" | "view" | "log">): WorldApiAnswerer {
  const raw = worldApiCore(options);
  return {
    answer: async (method, path, payload) => {
      try {
        return await raw(`${method.toUpperCase()} ${path}`, (key) => (payload[key] === undefined || payload[key] === null ? null : String(payload[key])), async () => payload);
      } catch (error) {
        return { status: 500, body: { error: "internal", detail: error instanceof Error ? error.message : String(error) } };
      }
    }
  };
}

/** A request as HTTP has it: the route, the query's values, the body read on demand (within a size limit). */
type RawAnswer = (route: string, query: (key: string) => string | null, readBody: (limit?: number) => Promise<Record<string, unknown>>) => Promise<WorldApiAnswer>;

function worldApiCore(options: Pick<WorldApiOptions, "reader" | "data" | "placement" | "view" | "log">): RawAnswer {
  const { reader, data } = options;

  // One request at a time touches the world: the observer may move for one, and a capture must
  // not read a box while an apply writes it (the mod's server thread does the same).
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };
  const { placement, view } = options;

  async function answer(route: string, query: (key: string) => string | null, readBody: (limit?: number) => Promise<Record<string, unknown>>): Promise<WorldApiAnswer> {
    try {
      switch (route) {
        case "GET /world/blocks":
          return { status: 200, body: { authoritative: true, source: `minecraft-data ${data.version}`, blocks: allBlocks(data) } };
        case "GET /world/terrain": {
          const n = (key: string): number => {
            const v = Number(query(key));
            if (!Number.isInteger(v)) throw new WorldApiRequestError(400, "bad_request", `${key} must be an integer`);
            return v;
          };
          const origin: [number, number] = [n("x"), n("z")];
          const size: [number, number] = [n("sizeX"), n("sizeZ")];
          if (size[0] < 1 || size[1] < 1 || size[0] * size[1] > MAX_SURVEY_COLUMNS) throw new WorldApiRequestError(400, "bad_request", `a survey of ${size[0]} by ${size[1]} columns is out of range`);
          const dimension = query("dimension");
          const started = Date.now();
          const s = await serial(async () => {
            if (!view) {
              checkDimension(dimension);
              return surveySliced(reader, data, origin, size);
            }
            return surveyInTiles(reader, data, view, origin, size, dimension, checkDimension);
          });
          options.log?.({ type: "world_api_terrain", origin, size, unknownColumns: s.unknownColumns, ms: Date.now() - started });
          return { status: 200, body: { dimension: reader.dimension, origin: s.origin, size: s.size, unknownSurface: UNKNOWN_SURFACE, unknownColumns: s.unknownColumns, surface: s.surface, waterSurface: s.waterSurface, water: s.water, editable: s.editable } };
        }
        case "POST /world/capture": {
          const body = await readBody();
          const mode = String(body.captureMode ?? "model").trim().toLowerCase();
          if (mode !== "model" && mode !== "exact") throw new WorldApiRequestError(400, "bad_request", "captureMode must be model or exact");
          const dimension = typeof body.dimension === "string" ? body.dimension : null;
          const applyBox = parseBox(body.applyBox, "applyBox");
          const draftBox = body.draftBox ? parseBox(body.draftBox, "draftBox") : null;
          const started = Date.now();
          const { plan, bytes } = await serial(async () => {
            if (view) await view.ensure({ minX: applyBox.min.x - MODEL_HALO, minZ: applyBox.min.z - MODEL_HALO, maxX: applyBox.max.x + MODEL_HALO, maxZ: applyBox.max.z + MODEL_HALO, y: applyBox.max.y }, dimension);
            checkDimension(dimension);
            const plan = planCapture(reader, applyBox, draftBox, mode);
            return { plan, bytes: writeSchematic(captureBox(reader, plan.capture)) };
          });
          const sizeOf = (b: Box): number[] => [b.max.x - b.min.x + 1, b.max.y - b.min.y + 1, b.max.z - b.min.z + 1];
          options.log?.({ type: "world_api_capture", mode, applyBox: plan.apply, captureBox: plan.capture, bytes: bytes.length, ms: Date.now() - started });
          return { status: 200, body: {
            dimension: reader.dimension,
            captureMode: mode,
            applyBox: boxJson(plan.apply),
            captureBox: boxJson(plan.capture),
            targetOffset: [plan.apply.min.x - plan.capture.min.x, plan.apply.min.y - plan.capture.min.y, plan.apply.min.z - plan.capture.min.z],
            targetSize: sizeOf(plan.apply),
            contextSize: sizeOf(plan.capture),
            contextMargins: {
              west: plan.apply.min.x - plan.capture.min.x,
              east: plan.capture.max.x - plan.apply.max.x,
              down: plan.apply.min.y - plan.capture.min.y,
              up: plan.capture.max.y - plan.apply.max.y,
              north: plan.apply.min.z - plan.capture.min.z,
              south: plan.capture.max.z - plan.apply.max.z
            },
            ...(plan.draft ? { draftRegion: { offset: [plan.draft.min.x - plan.apply.min.x, plan.draft.min.y - plan.apply.min.y, plan.draft.min.z - plan.apply.min.z], size: sizeOf(plan.draft) } } : {}),
            schematic: bytes.toString("base64"),
            schematicSha256: createHash("sha256").update(bytes).digest("hex")
          } };
        }
        case "GET /world/arm":
          return { status: 200, body: placement ? placement.state() : NO_PLACEMENT };
        case "POST /world/arm": {
          const body = await readBody();
          if (body.enabled !== false) {
            if (typeof body.enabled !== "boolean") throw new WorldApiRequestError(400, "bad_request", "enabled must be true or false");
            // As the mod: over the connection the planner places by, the gate is only ever shut.
            return { status: 403, body: { error: "arming_is_in_game_only", detail: "a placement window is opened where the admin backend runs (arm <seconds> in its terminal); this endpoint can only disarm" } };
          }
          return { status: 200, body: placement ? placement.disarm() : NO_PLACEMENT };
        }
        case "POST /world/apply":
        case "POST /world/undo": {
          if (!placement) {
            options.log?.({ type: "world_api_refused", route });
            return { status: 403, body: { error: "placement_disabled", detail: PLACEMENT_REFUSED } };
          }
          // The gate before the parser, as the mod's: a disarmed backend reads no payload.
          if (!placement.state().armed) throw new WorldApiRequestError(409, "not_armed", "placement is disarmed; open a window where the admin backend runs (arm <seconds> in its terminal, or start it with --arm <seconds>)");
          const body = await readBody(MAX_WRITE_BODY);
          const dimension = typeof body.dimension === "string" ? body.dimension : null;
          if (route === "POST /world/apply") {
            const box = parseBox(body.applyBox, "applyBox");
            const keeps = parseKeeps(body.keeps, box);
            const placementId = body.placementId === undefined || body.placementId === null ? null : String(body.placementId);
            if (placementId !== null && !/^[A-Za-z0-9-]{1,64}$/.test(placementId)) throw new WorldApiRequestError(400, "bad_request", "placementId must be a UUID");
            return { status: 200, body: await serial(() => placement.apply({ box, schematic: body.schematic, keeps, placementId, dimension })) };
          }
          const box = parseBox(body.box, "box");
          return { status: 200, body: await serial(() => placement.undo({ box, snapshot: body.snapshot, dimension })) };
        }
        default:
          return { status: 404, body: { error: "not_found", detail: `no ${route}` } };
      }
    } catch (error) {
      if (error instanceof WorldApiRequestError) return { status: error.status, body: { error: error.code, detail: error.message } };
      throw error;
    }
  }


  function checkDimension(dimension: string | null): void {
    if (!dimension) return;
    const want = dimension.includes(":") ? dimension : `minecraft:${dimension}`;
    if (want !== reader.dimension) throw new WorldApiRequestError(400, "bad_request", `this world API sees ${reader.dimension}, not ${want}`);
  }

  return answer;
}

/** What a request says of where it comes from: the three headers `worldApiRefusal` reads. */
export interface WorldApiCaller {
  /** The Host header: the name and port the client asked under. */
  host?: string | undefined;
  /** The Origin header: a browser names the page's site on every write and every cross-origin fetch. */
  origin?: string | undefined;
  /** Sec-Fetch-Site: a browser says on every request how the page that sent it stands to this API. */
  site?: string | undefined;
}

const LOOPBACK_NAMES: readonly string[] = ["127.0.0.1", "localhost", "[::1]"];

/**
 * The names this API is asked under (a Host header's, without the port): the machine's loopback
 * names, the address it was bound to when one was given, and every address of the machine where
 * it was bound to all of them. A name of the machine in the DNS is none of them: asked from
 * another machine, the API is asked by address.
 */
export function worldApiNames(bind?: string, addresses: () => string[] = ownAddresses): string[] {
  if (!bind) return [...LOOPBACK_NAMES];
  const given = bind === "0.0.0.0" || bind === "::" ? addresses() : [bind];
  return [...new Set([...LOOPBACK_NAMES, ...given.map((a) => (a.includes(":") && !a.startsWith("[") ? `[${a}]` : a).toLowerCase())])];
}

function ownAddresses(): string[] {
  return Object.values(os.networkInterfaces()).flatMap((list) => (list ?? []).map((a) => a.address));
}

/**
 * sec1 (the security check of 2026-12-11, docs/phases/sec1.md): why a request is not answered, or
 * null. The world API was the one service that asked a request neither for its Host nor for where
 * it came from, and its token is optional. It listens on 127.0.0.1, which keeps other machines out
 * and not the browser on this one: a page of any site can send requests to 127.0.0.1 (a survey may
 * be 2048 by 2048 columns, read through the bot in the agent's own process, and the planner's own
 * questions wait behind it), and a page whose name is pointed at 127.0.0.1 (DNS rebinding) reads
 * the answers too. So, as the dashboard and the supervisor do
 * (src/control/server.ts, src/supervisor/http.ts): a request is answered only under one of the
 * API's own names. And since this API serves no page, none that a browser marks as a page's is
 * answered: an Origin that is not the API's own, or a Sec-Fetch-Site other than "same-origin" and
 * "none" (an address typed into the browser). The planner's client (httpx) and Node's fetch send
 * neither mark.
 */
export function worldApiRefusal(caller: WorldApiCaller, port: number, names: readonly string[] = LOOPBACK_NAMES): { status: number; error: string; detail: string } | null {
  // A client leaves the port out of Host and Origin where it is HTTP's own.
  const at = names.flatMap((name) => (port === 80 ? [name, `${name}:80`] : [`${name}:${port}`]));
  const said = (value: string): string => JSON.stringify(value.slice(0, 120));
  const host = (caller.host ?? "").toLowerCase();
  if (!at.includes(host)) return { status: 421, error: "wrong_host", detail: `this world API answers to ${at.join(", ")} only, not to ${said(caller.host ?? "")}` };
  if (caller.origin !== undefined && !at.some((own) => caller.origin!.toLowerCase() === `http://${own}`)) return { status: 403, error: "from_a_web_page", detail: `the world API answers its planner, not a web page (Origin ${said(caller.origin)})` };
  const site = caller.site?.toLowerCase();
  if (site !== undefined && site !== "same-origin" && site !== "none") return { status: 403, error: "from_a_web_page", detail: `the world API answers its planner, not a web page (Sec-Fetch-Site ${said(caller.site ?? "")})` };
  return null;
}

/** How often a refused request is written to the log: a page that keeps asking fills no trace. */
const REFUSAL_SAID_EVERY_MS = 60_000;

/** Serves the mod's world API for the planner, over the reader. */
export async function startWorldApi(options: WorldApiOptions): Promise<WorldApiServer> {
  const core = worldApiCore(options);
  const server = http.createServer((req, res) => {
    void handle(req, res).catch((error: unknown) => send(res, 500, { error: "internal", detail: error instanceof Error ? error.message : String(error) }));
  });
  const names = worldApiNames(options.host);
  let saidAt = -Infinity;
  let unsaid = 0;

  async function handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://world");
    // sec1: before the token, the body and the reader: a page's request reads nothing of the world.
    const fetchSite = req.headers["sec-fetch-site"];
    const refused = worldApiRefusal({ host: req.headers.host, origin: req.headers.origin, site: Array.isArray(fetchSite) ? fetchSite[0] : fetchSite }, (server.address() as AddressInfo).port, names);
    if (refused) {
      if (Date.now() - saidAt >= REFUSAL_SAID_EVERY_MS) {
        options.log?.({ type: "world_api_refused", route: `${req.method} ${url.pathname.slice(0, 80)}`, reason: refused.error, detail: refused.detail, ...(unsaid > 0 ? { unsaidBefore: unsaid } : {}) });
        saidAt = Date.now();
        unsaid = 0;
      } else unsaid++;
      return send(res, refused.status, { error: refused.error, detail: refused.detail });
    }
    if (options.token && req.headers.authorization !== `Bearer ${options.token}`) return send(res, 401, { error: "unauthorized", detail: "a bearer token is required" });
    try {
      const got = await core(`${req.method} ${url.pathname}`, (key) => url.searchParams.get(key), (limit) => readJson(req, limit));
      return send(res, got.status, got.body);
    } catch (error) {
      if (error instanceof WorldApiRequestError) return send(res, error.status, { error: error.code, detail: error.message });
      throw error;
    }
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port ?? 0, options.host ?? "127.0.0.1", () => resolve());
  });
  // It serves while the process lives; it keeps no process alive on its own.
  server.unref();
  const address = server.address() as AddressInfo;
  return {
    url: `http://${options.host ?? "127.0.0.1"}:${address.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

/**
 * A survey through a view: the rectangle in tiles of the view's reach, each brought in before it is
 * read, the results put together (a settlement wider than what one bot has loaded).
 */
async function surveyInTiles(reader: WorldReader, data: BlockData, view: WorldView, origin: [number, number], size: [number, number], dimension: string | null, checkDimension: (d: string | null) => void): Promise<Survey> {
  const [sx, sz] = size;
  const full: Survey = { origin, size, surface: [], waterSurface: [], water: [], editable: [], unknownColumns: 0 };
  for (let ix = 0; ix < sx; ix++) {
    full.surface.push(new Array<number>(sz).fill(UNKNOWN_SURFACE));
    full.waterSurface.push(new Array<number>(sz).fill(UNKNOWN_SURFACE));
    full.water.push(new Array<boolean>(sz).fill(false));
    full.editable.push(new Array<boolean>(sz).fill(false));
  }
  const tile = Math.max(16, view.reach);
  for (let tx = 0; tx < sx; tx += tile) {
    for (let tz = 0; tz < sz; tz += tile) {
      const o: [number, number] = [origin[0] + tx, origin[1] + tz];
      const s: [number, number] = [Math.min(tile, sx - tx), Math.min(tile, sz - tz)];
      await view.ensure({ minX: o[0], minZ: o[1], maxX: o[0] + s[0] - 1, maxZ: o[1] + s[1] - 1 }, dimension);
      checkDimension(dimension);
      const part = survey(reader, data, o, s);
      full.unknownColumns += part.unknownColumns;
      for (let ix = 0; ix < s[0]; ix++) {
        for (let iz = 0; iz < s[1]; iz++) {
          full.surface[tx + ix]![tz + iz] = part.surface[ix]![iz]!;
          full.waterSurface[tx + ix]![tz + iz] = part.waterSurface[ix]![iz]!;
          full.water[tx + ix]![tz + iz] = part.water[ix]![iz]!;
          full.editable[tx + ix]![tz + iz] = part.editable[ix]![iz]!;
        }
      }
    }
  }
  return full;
}

/** The keep regions of an apply, cut to its box (the mod's intersect); a keep outside it is dropped. */
function parseKeeps(raw: unknown, box: Box): Box[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new WorldApiRequestError(400, "bad_request", "keeps must be an array of boxes");
  const out: Box[] = [];
  for (const k of raw) {
    const keep = parseBox(k, "keeps[]");
    const cut: Box = {
      min: { x: Math.max(keep.min.x, box.min.x), y: Math.max(keep.min.y, box.min.y), z: Math.max(keep.min.z, box.min.z) },
      max: { x: Math.min(keep.max.x, box.max.x), y: Math.min(keep.max.y, box.max.y), z: Math.min(keep.max.z, box.max.z) }
    };
    if (cut.min.x <= cut.max.x && cut.min.y <= cut.max.y && cut.min.z <= cut.max.z) out.push(cut);
  }
  return out;
}

function allBlocks(data: BlockData): string[] {
  // The registry the body plays: minecraft-data's blocks of the agent's version.
  const mc = require("minecraft-data")(data.version) as { blocksArray: Array<{ name: string }> };
  return mc.blocksArray.map((b) => `minecraft:${b.name}`).sort();
}

function parseBox(raw: unknown, name: string): Box {
  const box = raw as { min?: unknown; max?: unknown } | null;
  const vec = (v: unknown): Vec3Like => {
    if (!Array.isArray(v) || v.length !== 3 || !v.every((n) => Number.isInteger(n))) throw new WorldApiRequestError(400, "bad_request", `${name} needs min and max as three integers each`);
    return { x: v[0] as number, y: v[1] as number, z: v[2] as number };
  };
  if (!box || typeof box !== "object") throw new WorldApiRequestError(400, "bad_request", `${name} is missing`);
  return { min: vec(box.min), max: vec(box.max) };
}

const boxJson = (b: Box): { min: number[]; max: number[] } => ({ min: [b.min.x, b.min.y, b.min.z], max: [b.max.x, b.max.y, b.max.z] });

async function readJson(req: http.IncomingMessage, limit = 1_000_000): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new WorldApiRequestError(413, "too_large", `the request body is over ${Math.round(limit / 1_000_000)} MB`);
    chunks.push(chunk as Buffer);
  }
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
    if (!parsed || typeof parsed !== "object") throw new Error("not an object");
    return parsed as Record<string, unknown>;
  } catch {
    throw new WorldApiRequestError(400, "bad_request", "the body is not a JSON object");
  }
}

function send(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

/**
 * ct2: several readers as one: a column is read from the first that has its chunk loaded. A site
 * manager's eyes are its own bot and the builders of its process, so its district's ground is still
 * read while the manager itself has gone for something. The dimension and the heights are the
 * first reader's; a reader in another dimension is left out while it is there.
 */
export function teamWorldReader(readers: () => readonly WorldReader[]): WorldReader {
  const lead = (): WorldReader => {
    const first = readers()[0];
    if (!first) throw new WorldApiRequestError(409, "not_loaded", "no agent of this process is in the game");
    return first;
  };
  const here = (): WorldReader[] => {
    const dimension = lead().dimension;
    return readers().filter((r) => r.dimension === dimension);
  };
  return {
    get dataVersion() {
      return lead().dataVersion;
    },
    get minY() {
      return lead().minY;
    },
    get maxY() {
      return lead().maxY;
    },
    get dimension() {
      return lead().dimension;
    },
    loaded: (x, z) => here().some((r) => r.loaded(x, z)),
    blockAt: (x, y, z) => {
      for (const r of here()) {
        if (!r.loaded(x, z)) continue;
        const state = r.blockAt(x, y, z);
        if (state) return state;
      }
      return null;
    }
  };
}

/**
 * A bot's loaded chunks as the planner's world: block states by state id (cached, a survey reads
 * hundreds of thousands), the dimension's height from the login. Not the bot's perception profile:
 * this is the engine's view, as the mod reads its server.
 */
export function botWorldReader(bot: Bot, data: BlockData): WorldReader {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Block = require("prismarine-block")(bot.registry) as { fromStateId(id: number, biome: number): { name: string; getProperties(): Record<string, unknown> } };
  const states = new Map<number, BlockState>();
  const stateOf = (id: number): BlockState => {
    let s = states.get(id);
    if (!s) {
      const b = Block.fromStateId(id, 0);
      s = blockState(b.name, Object.fromEntries(Object.entries(b.getProperties()).map(([k, v]) => [k, String(v)])));
      states.set(id, s);
    }
    return s;
  };
  const world = bot.world as unknown as { getColumn(cx: number, cz: number): { getBlockStateId(p: Vec3Like): number } | null | undefined };
  // mineflayer sets minY and height from the login's (or a respawn's) dimension; its typings leave
  // them out. Read each time: an observer the backend moves may change dimension (round w8).
  const game = (): { minY?: number; height?: number; dimension?: unknown } => bot.game as unknown as { minY?: number; height?: number; dimension?: unknown };
  return {
    dataVersion: data.dataVersion,
    get minY() {
      return game().minY ?? -64;
    },
    get maxY() {
      return (game().minY ?? -64) + (game().height ?? 384) - 1;
    },
    get dimension() {
      const dimension = String(game().dimension ?? "overworld");
      return dimension.includes(":") ? dimension : `minecraft:${dimension}`;
    },
    loaded: (x, z) => !!world.getColumn(Math.floor(x / 16), Math.floor(z / 16)),
    blockAt: (x, y, z) => {
      const column = world.getColumn(Math.floor(x / 16), Math.floor(z / 16));
      if (!column) return null;
      return stateOf(column.getBlockStateId({ x: ((x % 16) + 16) % 16, y, z: ((z % 16) + 16) % 16 }));
    }
  };
}
