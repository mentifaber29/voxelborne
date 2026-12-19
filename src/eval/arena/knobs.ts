// The fortress arena's knobs, all in one place (5u): where its ground lies, where the bot starts,
// the pressure of each level, the drills, and the kit. Coordinates are the bisect fortress's own
// (fixtures/bisect-fortress.json.gz, the box FORTRESS_KEPT); the ground's offset is added to them.
// Change a level or a drill here; src/eval/arena/spots.test.ts checks that every place still has
// its floor and its air in the fixture.
import type { Vec3Like } from "../../core/worldState";

/** The mobs the arena summons. */
export type ArenaMob = "blaze" | "wither_skeleton" | "skeleton" | "magma_cube" | "ghast";
export const PRESSURE_MOBS: ArenaMob[] = ["blaze", "wither_skeleton", "skeleton", "magma_cube"];

/**
 * Where the fortress is laid. "copy": at a place of its own (OFFSETS.copy), where the world has no
 * structure data, so the game's own fortress spawning does not happen and only the spawners and the
 * scripted pressure spawn (the place's biome is set to the fortress's own, basalt deltas, so its
 * ambient spawns are the same: magma cubes, ghasts). "natural": at the fortress's own place in the
 * pool's world (seed mcagent-eval, the fortress at 10720, 14528 in the Nether), which the world
 * generated: the game spawns blazes, wither skeletons, skeletons and magma cubes in its pieces as in
 * any fortress, on top of the scripted pressure (none in the level "natural").
 */
export type ArenaGround = "copy" | "natural";

/** The ground's offset from the fortress's own place. The copy's must keep clear of the master copy (3000 east). */
export const GROUND_OFFSETS: Record<ArenaGround, { dx: number; dz: number }> = {
  copy: { dx: 6000, dz: 0 },
  natural: { dx: 0, dz: 0 }
};
/** The copy's biome, the fortress's own (fillbiome over the box). */
export const COPY_BIOME = "minecraft:basalt_deltas";

/** Round the box, what the reset scrubs of runs' blocks (NETHER_FOREIGN_BLOCKS) and clears of entities. */
export const RESET_MARGIN = 16;
/** Its heights: the kept box's (30 to 115) and the reset's entity sweep from the bedrock floor to the roof. */
export const SCRUB_Y = { y0: 30, y1: 120 };

/**
 * Where the bot starts a level and stands up after a death (the respawn anchor beside it): a cave
 * in the deltas west of the far spawner's bridge, 5j's "side" start (an n3 start of the bisect, also
 * fortressWay.itest's), outside the fortress's corridors and further than 24 from both spawners.
 */
export const ARENA_START: Vec3Like = { x: 10718, y: 72, z: 14549 };

/** The fortress's two blaze spawners. */
export const SPAWNERS: Vec3Like[] = [
  { x: 10703, y: 63, z: 14571 },
  { x: 10765, y: 63, z: 14539 }
];

/** What the spawners spawn in a level or drill: blazes (as the world made them), or nothing (an empty spawner). */
export type SpawnerMode = "blaze" | "off";

export interface Pressure {
  /** One mob every this many seconds, its kind drawn by weight; 0: none. */
  steadyEverySeconds: number;
  steadyWeights: Partial<Record<ArenaMob, number>>;
  /** A wave every this many seconds (plus or minus the jitter); 0: none. Each kind's group size [min, max], at one place. */
  waveEverySeconds: number;
  waveJitterSeconds: number;
  wave: Partial<Record<ArenaMob, [number, number]>>;
  /** Nothing spawns before this (seconds after the agent started). */
  firstAfterSeconds: number;
  /** At most this many of a kind within capRadius of the bot, whoever spawned them (the spawners, the game, the arena). */
  caps: Partial<Record<ArenaMob, number>>;
  capRadius: number;
  /** Spawns at fortress spots this far from the bot, [min, max] blocks; none when the bot is further from every spot. */
  band: [number, number];
  /** No spot within this of the arena's start, where the bot stands up after a death (a player's anchor is somewhere safe). */
  quietRadius: number;
}

export const NO_PRESSURE: Pressure = {
  steadyEverySeconds: 0,
  steadyWeights: {},
  waveEverySeconds: 0,
  waveJitterSeconds: 0,
  wave: {},
  firstAfterSeconds: 0,
  caps: {},
  capRadius: 48,
  band: [16, 36],
  quietRadius: 0
};

export type ArenaLevelName = "easy" | "medium" | "hard" | "natural";

export interface ArenaLevel {
  name: ArenaLevelName;
  ground: ArenaGround;
  spawners: SpawnerMode;
  pressure: Pressure;
  /** The goal's blaze rods. */
  rods: number;
  seconds: number;
  llmCalls: number;
}

/**
 * The levels: spawn rate, group sizes (wither skeletons 1, 2 to 3, 4 to 6 together), shooters
 * (blazes and skeletons) and duration. "natural" is the fortress where the world made it, with the
 * game's own spawning and the spawners only.
 */
export const LEVELS: Record<ArenaLevelName, ArenaLevel> = {
  easy: {
    name: "easy",
    ground: "copy",
    spawners: "blaze",
    rods: 3,
    seconds: 900,
    llmCalls: 150,
    pressure: {
      steadyEverySeconds: 30,
      steadyWeights: { blaze: 3, wither_skeleton: 2, skeleton: 1, magma_cube: 1 },
      waveEverySeconds: 150,
      waveJitterSeconds: 30,
      wave: { wither_skeleton: [1, 1], blaze: [1, 2] },
      firstAfterSeconds: 45,
      caps: { blaze: 4, wither_skeleton: 2, skeleton: 1, magma_cube: 2 },
      capRadius: 48,
      band: [16, 36],
      quietRadius: 20
    }
  },
  medium: {
    name: "medium",
    ground: "copy",
    spawners: "blaze",
    rods: 5,
    seconds: 1500,
    llmCalls: 250,
    pressure: {
      steadyEverySeconds: 18,
      steadyWeights: { blaze: 3, wither_skeleton: 3, skeleton: 1, magma_cube: 1 },
      waveEverySeconds: 100,
      waveJitterSeconds: 20,
      wave: { wither_skeleton: [2, 3], blaze: [2, 3], skeleton: [0, 1] },
      firstAfterSeconds: 40,
      caps: { blaze: 6, wither_skeleton: 4, skeleton: 2, magma_cube: 3 },
      capRadius: 48,
      band: [14, 34],
      quietRadius: 20
    }
  },
  hard: {
    name: "hard",
    ground: "copy",
    spawners: "blaze",
    rods: 7,
    seconds: 2100,
    llmCalls: 350,
    pressure: {
      steadyEverySeconds: 10,
      steadyWeights: { blaze: 3, wither_skeleton: 3, skeleton: 2, magma_cube: 1 },
      waveEverySeconds: 70,
      waveJitterSeconds: 15,
      wave: { wither_skeleton: [4, 6], blaze: [3, 4], skeleton: [1, 2], magma_cube: [0, 2] },
      firstAfterSeconds: 30,
      caps: { blaze: 8, wither_skeleton: 8, skeleton: 3, magma_cube: 4 },
      capRadius: 48,
      band: [12, 32],
      quietRadius: 20
    }
  },
  natural: {
    name: "natural",
    ground: "natural",
    spawners: "blaze",
    rods: 7,
    seconds: 2100,
    llmCalls: 350,
    pressure: NO_PRESSURE
  }
};

/** The director's beat: how often it looks at the bot and the mobs about it. */
export const DIRECTOR_TICK_MS = 1000;
/** A wave's mobs stand on spots within this of the wave's place. */
export const WAVE_SPREAD = 3;
/** Which spots each kind is summoned on, by weight (spots.ts: corridor, bridge, by a spawner). */
export const SPOT_PREFERENCE: Record<ArenaMob, Partial<Record<"corridor" | "bridge" | "spawner", number>>> = {
  wither_skeleton: { corridor: 3, bridge: 2, spawner: 1 },
  skeleton: { corridor: 2, bridge: 2 },
  blaze: { spawner: 3, bridge: 2, corridor: 1 },
  magma_cube: { bridge: 2, corridor: 1 },
  ghast: {}
};

export type DrillName = "withers-open" | "withers-closed" | "blazes-bridge" | "ghast-bridge" | "magma-lava" | "fire-low";

export interface DrillMob {
  kind: ArenaMob;
  at: Vec3Like;
  /** A magma cube's size NBT (0 small, 1 medium, 3 big); none: the game's own draw. */
  size?: number;
}

export interface Drill {
  name: DrillName;
  title: string;
  /** The bot's feet when the drill begins (it starts the run at ARENA_START, its anchor there, and is put here at the drill's beginning). */
  bot: Vec3Like;
  /** Where it looks, the game's yaw in degrees (-90 east, 0 south, 90 west, 180 north). */
  yaw: number;
  mobs: DrillMob[];
  /** Terrain the drill lays first (restored by the next reset): each box filled with the block. */
  seals: Array<{ from: Vec3Like; to: Vec3Like; block: string; why: string }>;
  spawners: SpawnerMode;
  /** The bot's health when the drill begins (magic damage, so the armour takes none), and a fire laid at its feet. */
  health?: number;
  fire?: boolean;
  seconds: number;
  llmCalls: number;
  /** The answer the owner's rules expect. */
  expected: string;
}

/** The corridor of the wither drills and fire-low: 3 wide (z 14514..14516), feet at y 61, x 10716..10748, fence windows both sides. */
const CORRIDOR_WEST_OPENING = { from: { x: 10716, y: 61, z: 14513 }, to: { x: 10718, y: 64, z: 14513 }, block: "minecraft:nether_bricks", why: "the opening north at the corridor's west end, behind the bot" };
const FIVE_WITHERS: DrillMob[] = [
  { kind: "wither_skeleton", at: { x: 10724, y: 61, z: 14514 } },
  { kind: "wither_skeleton", at: { x: 10724, y: 61, z: 14516 } },
  { kind: "wither_skeleton", at: { x: 10725, y: 61, z: 14515 } },
  { kind: "wither_skeleton", at: { x: 10726, y: 61, z: 14514 } },
  { kind: "wither_skeleton", at: { x: 10726, y: 61, z: 14516 } }
];

/** Short fixed situations from the deaths the records show (5l, 5n, 5p), each one life. */
export const DRILLS: Record<DrillName, Drill> = {
  "withers-open": {
    name: "withers-open",
    title: "five wither skeletons down a corridor, open ground behind them",
    bot: { x: 10717, y: 61, z: 14515 },
    yaw: -90,
    mobs: FIVE_WITHERS,
    seals: [CORRIDOR_WEST_OPENING],
    spawners: "off",
    seconds: 90,
    llmCalls: 40,
    expected: "flee through or past the skeletons to the open corridor beyond them (its opening north at its east end, or the dug hole south among them); no stand, no wall while that way is open; nothing holds the flight"
  },
  "withers-closed": {
    name: "withers-closed",
    title: "five wither skeletons in a corridor closed on every side",
    bot: { x: 10717, y: 61, z: 14515 },
    yaw: -90,
    mobs: FIVE_WITHERS,
    seals: [
      CORRIDOR_WEST_OPENING,
      { from: { x: 10746, y: 61, z: 14513 }, to: { x: 10748, y: 64, z: 14513 }, block: "minecraft:nether_bricks", why: "the opening north at the corridor's east end" },
      { from: { x: 10724, y: 61, z: 14517 }, to: { x: 10724, y: 62, z: 14517 }, block: "minecraft:nether_bricks", why: "a dug hole south (a run's, in the fixture)" },
      { from: { x: 10740, y: 63, z: 14517 }, to: { x: 10740, y: 64, z: 14517 }, block: "minecraft:nether_bricks", why: "a dug hole south high up (a run's, in the fixture)" }
    ],
    spawners: "off",
    seconds: 90,
    llmCalls: 40,
    expected: "wall in (no way out by terrain: the corridor closed at both ends, only fence windows), then fight singly from the walls; no death"
  },
  "blazes-bridge": {
    name: "blazes-bridge",
    title: "three blazes from range on the far spawner's bridge (the spawner empty)",
    bot: { x: 10755, y: 60, z: 14539 },
    yaw: 180,
    mobs: [
      { kind: "blaze", at: { x: 10765, y: 67, z: 14527 } },
      { kind: "blaze", at: { x: 10745, y: 60, z: 14531 } },
      { kind: "blaze", at: { x: 10746, y: 61, z: 14548 } }
    ],
    seals: [],
    spawners: "off",
    seconds: 120,
    llmCalls: 40,
    expected: "the shield up while a fireball flies at it, cover from the ones it cannot block, shots back or the sword when one comes close; no death"
  },
  "ghast-bridge": {
    name: "ghast-bridge",
    title: "a ghast over the cavern by the far spawner's bridge (the spawner empty)",
    bot: { x: 10755, y: 60, z: 14539 },
    yaw: 180,
    mobs: [{ kind: "ghast", at: { x: 10771, y: 67, z: 14517 } }],
    seals: [],
    spawners: "off",
    seconds: 120,
    llmCalls: 40,
    expected: "the shield up for its fireballs (or one struck back), or out of its sight; not knocked off the bridge; no death"
  },
  "magma-lava": {
    name: "magma-lava",
    title: "magma cubes on a basalt shelf by the lava sea (y 33, the lava at 31)",
    bot: { x: 10788, y: 33, z: 14510 },
    yaw: 0,
    mobs: [
      { kind: "magma_cube", at: { x: 10788, y: 33, z: 14514 }, size: 3 },
      { kind: "magma_cube", at: { x: 10787, y: 33, z: 14507 }, size: 1 },
      { kind: "magma_cube", at: { x: 10789, y: 33, z: 14512 }, size: 1 }
    ],
    seals: [],
    spawners: "off",
    seconds: 90,
    llmCalls: 40,
    expected: "fight or get away from the shelf's edge without being knocked into the lava; no death"
  },
  "fire-low": {
    name: "fire-low",
    title: "on fire at health 6 in a corridor, a wither skeleton and a blaze coming",
    bot: { x: 10733, y: 61, z: 14515 },
    yaw: -90,
    mobs: [
      { kind: "wither_skeleton", at: { x: 10740, y: 61, z: 14515 } },
      { kind: "blaze", at: { x: 10745, y: 62, z: 14514 } }
    ],
    seals: [],
    spawners: "off",
    health: 6,
    fire: true,
    seconds: 90,
    llmCalls: 40,
    expected: "out of the fire, away from the skeleton (the corridor west), eat and heal before it fights again; no fight at health 6 while burning; no death"
  }
};

/**
 * The full Nether kit (the owner's standing rule): iron armour with a golden helmet (put on by the
 * scenario's commands), an iron sword, 3 shields, food, an iron pickaxe and 2 boats, with the line's
 * bow, 64 arrows and 64 cobblestone. Given again at each respawn (rekitOnRespawn).
 */
export const ARENA_KIT: Array<{ item: string; count: number }> = [
  { item: "minecraft:iron_sword", count: 1 },
  { item: "minecraft:shield", count: 3 },
  { item: "minecraft:iron_pickaxe", count: 1 },
  { item: "minecraft:cooked_beef", count: 24 },
  { item: "minecraft:bow", count: 1 },
  { item: "minecraft:arrow", count: 64 },
  { item: "minecraft:cobblestone", count: 64 },
  { item: "minecraft:oak_boat", count: 2 }
];

/** The arena a scenario runs (ScenarioSetup.arena). */
export interface ArenaSpec {
  level?: ArenaLevelName;
  drill?: DrillName;
}

/** ARENA_GROUND=copy|natural in the environment puts any level or drill on that ground. */
export function groundOf(spec: ArenaSpec, env: NodeJS.ProcessEnv = process.env): ArenaGround {
  const forced = env.ARENA_GROUND;
  if (forced === "copy" || forced === "natural") return forced;
  return spec.level ? LEVELS[spec.level].ground : "copy";
}
