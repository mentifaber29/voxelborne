import { matchesName } from "../core/conditions";

/**
 * Block states as schematics and the game write them: "minecraft:oak_stairs[facing=east,half=bottom]".
 * The name drops the "minecraft:" namespace, as names do everywhere in this project
 * (mc.findBlocks("oak_log")); a block of another namespace keeps it ("mcagent:unseen").
 */
export interface BlockState {
  readonly name: string;
  readonly properties: Readonly<Record<string, string>>;
}

const STATE = /^(?:([a-z0-9_.-]+):)?([a-z0-9_./-]+)(?:\[([^\]]*)\])?$/;
const WORD = /^[a-z0-9_]+$/;

export class BlockStateError extends Error {}

export function blockState(name: string, properties: Record<string, string> = {}): BlockState {
  const bare = name.startsWith("minecraft:") ? name.slice("minecraft:".length) : name;
  return { name: bare, properties: { ...properties } };
}

/** "minecraft:oak_stairs[facing=east]", "oak_log" or "mcagent:unseen"; throws on anything else. */
export function parseBlockState(text: string): BlockState {
  const m = STATE.exec(text.trim());
  if (!m) throw new BlockStateError(`not a block state: ${JSON.stringify(text)}`);
  const [, namespace, path, props] = m;
  const properties: Record<string, string> = {};
  if (props !== undefined && props.trim() !== "") {
    for (const pair of props.split(",")) {
      const [key, value, extra] = pair.split("=").map((s) => s.trim());
      if (extra !== undefined || !key || !value || !WORD.test(key) || !WORD.test(value)) throw new BlockStateError(`bad property ${JSON.stringify(pair)} in ${JSON.stringify(text)}`);
      if (key in properties) throw new BlockStateError(`property ${key} twice in ${JSON.stringify(text)}`);
      properties[key] = value;
    }
  }
  return { name: namespace && namespace !== "minecraft" ? `${namespace}:${path}` : path, properties };
}

/** The canonical text: namespaced, properties sorted (as the game writes them). */
export function formatBlockState(state: BlockState, options: { namespaced?: boolean } = {}): string {
  const name = (options.namespaced ?? true) && !state.name.includes(":") ? `minecraft:${state.name}` : state.name;
  const keys = Object.keys(state.properties).sort();
  return keys.length === 0 ? name : `${name}[${keys.map((k) => `${k}=${state.properties[k]}`).join(",")}]`;
}

export const AIR = new Set(["air", "cave_air", "void_air"]);
export const LIQUIDS = new Set(["water", "lava", "bubble_column"]);
/**
 * Blocks a new block simply replaces, as src/body/blocks.ts has them for mc.place (kept in step by
 * hand: the body's set is not exported, and src/body is the other session's while w1 runs).
 */
export const REPLACEABLE = new Set([
  ...AIR,
  ...LIQUIDS,
  "short_grass", "grass", "tall_grass", "fern", "large_fern", "dead_bush", "snow", "vine", "seagrass", "tall_seagrass",
  "fire", "soul_fire", "leaf_litter", "short_dry_grass", "tall_dry_grass", "bush", "glow_lichen", "hanging_roots",
  "crimson_roots", "warped_roots", "nether_sprouts"
]);
/** Blocks that fall when nothing holds them up (src/body/blocks.ts's FALLS). */
export const FALLS = ["sand", "red_sand", "gravel", "suspicious_sand", "suspicious_gravel", "*_concrete_powder", "anvil", "chipped_anvil", "damaged_anvil", "dragon_egg"];

/**
 * A cell that was not seen when the context was captured (the vanilla perception profile sees no
 * further than a player). It travels to the pipeline as this namespaced id, which the service passes
 * through unchanged (pipeline/AGENTS.md, rule 11), and a result cell still holding it is one the
 * draft did not write: a build leaves it alone.
 */
export const UNSEEN: BlockState = { name: "mcagent:unseen", properties: {} };

export const isAir = (s: BlockState): boolean => AIR.has(s.name);
export const isLiquid = (s: BlockState): boolean => LIQUIDS.has(s.name);
export const isUnseen = (s: BlockState): boolean => s.name === UNSEEN.name;
export const isReplaceable = (s: BlockState): boolean => REPLACEABLE.has(s.name);
export const falls = (s: BlockState): boolean => FALLS.some((p) => matchesName(p, s.name));
/** Water or lava that flows (level 1 to 15): it comes by itself from a source and is never placed. */
export const isFlowing = (s: BlockState): boolean => (s.name === "water" || s.name === "lava") && Number(s.properties.level ?? 0) > 0;

/**
 * Properties the game sets by itself, from the neighbours or over time, whatever a player placed:
 * a build neither sets nor compares them. A leaf a player places is persistent whatever the
 * schematic says; a fence's connections and a stair's shape follow what stands beside it.
 */
const DERIVED = new Set([
  "snowy", "distance", "persistent", "in_wall", "powered", "power", "triggered", "occupied", "extended", "enabled",
  "has_record", "has_book", "has_bottle_0", "has_bottle_1", "has_bottle_2", "bites", "instrument", "attached", "disarmed",
  "signal_fire", "bottom", "thickness", "tilt", "sculk_sensor_phase", "drag", "locked", "short", "berries", "age", "stage",
  "moisture", "hatch", "honey_level", "note", "delay", "mode", "inverted", "unstable", "charges", "cracked", "ominous",
  "trial_spawner_state", "vault_state", "creaking_heart_state", "natural", "shrieking", "can_summon", "shape",
  // A door's hinge follows where it is clicked and what stands beside it: w1 does not plan it.
  "hinge"
]);
/** Blocks that connect to their neighbours by themselves: north, south, east, west, up and down are theirs. */
const CONNECTING = ["*_fence", "*_wall", "*_pane", "iron_bars", "redstone_wire", "tripwire", "chorus_plant", "*_mushroom_block", "mushroom_stem", "fire"];
const SIDES = new Set(["north", "south", "east", "west", "up", "down"]);
/** Of those, the ones every build is full of, whose look is their sides: a pane in a window, bars, a fence, a wall. */
const JOINS = ["*_fence", "*_wall", "*_pane", "iron_bars"];

/**
 * ct15 (the owner, 2026-12-01, the modern town: panes and iron bars side by side, each a lone post):
 * the state to hand the game so that it works the block's sides out itself, or null when the block
 * is none that joins or the structure wrote its sides (then they are the structure's, w2b). The
 * block as it stands without its sides: given to a `setblock` that is not strict, the game sets
 * them from what stands round it, and the neighbours' with them.
 */
export function joinedByTheGame(want: BlockState, have: BlockState): BlockState | null {
  if (want.name !== have.name || !JOINS.some((p) => matchesName(p, have.name))) return null;
  if (Object.keys(want.properties).some((k) => SIDES.has(k))) return null;
  return { name: have.name, properties: Object.fromEntries(Object.entries(have.properties).filter(([k]) => !SIDES.has(k))) };
}
/** Properties a player sets by using the block once it stands (a door opened): no reason to dig it. */
export const SOFT = new Set(["open"]);

/**
 * Ground the game turns into each other by itself (round w2): grass and mycelium spread onto dirt
 * in the light, and die back to dirt under a block. A build takes either for the other, and places
 * dirt where it wants grass (w2, the house: 83 cells of the hill to dig and place again, which the
 * game would have turned back).
 */
const GROWS_ON_DIRT = new Set(["grass_block", "mycelium"]);
export function sameGround(a: string, b: string): boolean {
  return a === b || (a === "dirt" && GROWS_ON_DIRT.has(b)) || (b === "dirt" && GROWS_ON_DIRT.has(a));
}

function derived(name: string, key: string): boolean {
  if (DERIVED.has(key)) return true;
  if (SIDES.has(key) && CONNECTING.some((p) => matchesName(p, name))) return true;
  // A furnace or a lamp lights by itself; a candle is lit by the player.
  if (key === "lit" && !name.includes("candle")) return true;
  // Water and lava: level 0 is the source, the rest flows. A cauldron or a composter fills by use.
  if (key === "level" && name !== "water" && name !== "lava") return true;
  return false;
}

/** The properties placing the block has to get right, with the soft ones. */
export function placedProperties(state: BlockState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(state.properties)) if (!derived(state.name, k)) out[k] = v;
  return out;
}

/**
 * How a block in the world stands to the block a build wants there: the same, the same but for a
 * property set by use ("soft": a door to open), or different. Air of every kind is the same air.
 */
export function compareForBuild(want: BlockState, have: BlockState): "same" | "soft" | "different" {
  if (isAir(want) && isAir(have)) return "same";
  if (want.name !== have.name) return sameGround(want.name, have.name) ? "same" : "different";
  const a = placedProperties(want);
  const b = placedProperties(have);
  let soft = false;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (a[key] === b[key]) continue;
    // A property only one side names is the game's default on the other: not a difference to dig for.
    if (a[key] === undefined || b[key] === undefined) continue;
    if (SOFT.has(key)) soft = true;
    else return "different";
  }
  return soft ? "soft" : "same";
}


/** Blocks of two cells whose half or part a bare name leaves open: only their written properties are set. */
const TWO_CELLS = ["*_door", "*_bed", "tall_grass", "large_fern", "sunflower", "lilac", "rose_bush", "peony", "tall_seagrass", "pitcher_plant", "small_dripleaf"];

/**
 * The state to set a placed block to so that it is exactly what the schematic says (the owner's
 * rule, w2b), or null when it is so already. Every property the schematic writes counts, the ones
 * the game derives too (a stair's shape, a door's hinge, a pane's sides): those the game recomputes
 * whenever a neighbour changes, so a build sets them last. A bare name means the block's default
 * (`defaults`), for the properties a placement decides; what the schematic leaves to the game
 * keeps what the world has. Not for air, liquids or a block of another name.
 */
export function exactState(want: BlockState, have: BlockState, defaults: (name: string) => Record<string, string> | null): BlockState | null {
  if (isAir(want) || isUnseen(want) || isLiquid(want) || want.name !== have.name) return null;
  const written = { ...want.properties };
  let wanted: Record<string, string> = written;
  if (Object.keys(written).length === 0 && !TWO_CELLS.some((p) => matchesName(p, want.name))) {
    // The default of what a placement decides, and a stair's shape and a door's hinge with it (a
    // viewer draws a bare stair straight); a pane's sides, snow, a leaf's distance stay the game's.
    const d = defaults(want.name);
    if (d) wanted = { ...placedProperties({ name: want.name, properties: d }), ...(d.shape !== undefined ? { shape: d.shape } : {}), ...(d.hinge !== undefined ? { hinge: d.hinge } : {}) };
  }
  const props = { ...have.properties, ...wanted };
  const same = Object.keys(props).every((k) => have.properties[k] === props[k]);
  return same ? null : { name: have.name, properties: props };
}
