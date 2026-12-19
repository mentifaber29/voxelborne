import fs from "node:fs";
import path from "node:path";
import type { Vec3Like } from "../core/worldState";
import type { BlockData } from "./blockData";
import { blockState, isAir, parseBlockState, type BlockState } from "./blockState";
import { eachCell, readSchematic, structureFrom, type Structure } from "./schematic";

/**
 * The structures an agent can build by name (round w3): a few small ones written here, and every
 * Sponge schematic in a directory (`structures/` in the repository, or BUILD_STRUCTURES_DIR). From
 * w4 on the build pipeline adds its results. A structure is placed with its lowest north-west
 * corner at the place given: x grows east, z south, y up, as in its file.
 */

export interface LibraryEntry {
  name: string;
  description: string;
  structure: Structure;
  /** A design's place (w4): where the pipeline designed it for, its lowest north-west corner. */
  origin?: Vec3Like;
  /**
   * site5: a planner's work package (packageTools.ts), not a build of the agent's own: the plan's sites hold its ground
   * and box (keepClear.ts), and build_take_down never takes it down.
   */
  planned?: true;
}

/** A structure written as layers: one string per row (north to south), one character per cell (west to east). */
export interface LayeredDefinition {
  name: string;
  description: string;
  /** Character to block state; "." and " " are air. */
  legend: Record<string, string>;
  /** Bottom layer first. */
  layers: string[][];
}

export function structureFromLayers(def: LayeredDefinition, dataVersion: number): Structure {
  const size = { x: Math.max(...def.layers.flat().map((row) => row.length)), y: def.layers.length, z: Math.max(...def.layers.map((l) => l.length)) };
  const states = new Map<string, BlockState>();
  for (const [ch, text] of Object.entries(def.legend)) states.set(ch, parseBlockState(text));
  return structureFrom(size, dataVersion, (x, y, z) => {
    const ch = def.layers[y]?.[z]?.[x] ?? ".";
    if (ch === "." || ch === " ") return blockState("air");
    const state = states.get(ch);
    if (!state) throw new Error(`${def.name}: no block for "${ch}" (layer ${y}, row ${z}, column ${x})`);
    return state;
  });
}

const DOOR = (half: "lower" | "upper"): string => `oak_door[facing=north,half=${half},hinge=left,open=false,powered=false]`;

/** Small structures for the agent's first builds and the eval (w3). */
export const BUILTIN: LayeredDefinition[] = [
  {
    name: "hut",
    description: "a cobblestone hut, 5 by 5 and 4 high: an oak door in the south wall, a glass pane in the east and west walls, a torch inside, a roof of oak planks",
    legend: { c: "cobblestone", p: "oak_planks", D: DOOR("lower"), U: DOOR("upper"), g: "glass_pane[east=false,north=false,south=false,waterlogged=false,west=false]", t: "wall_torch[facing=south]" },
    layers: [
      ["ccccc", "c...c", "c...c", "c...c", "ccDcc"],
      ["ccccc", "c.t.c", "g...g", "c...c", "ccUcc"],
      ["ccccc", "c...c", "c...c", "c...c", "ccccc"],
      ["ppppp", "ppppp", "ppppp", "ppppp", "ppppp"]
    ]
  },
  {
    // w2d: the owner's vanilla test house, of the blocks a player gets early: logs and planks,
    // cobblestone, glass from sand, and stairs, a door, a fence and a gate crafted from wood.
    name: "cottage",
    description:
      "an oak cottage, 5 by 5 and 5 high with a fence 2 south of it: a cobblestone floor, walls of oak planks with oak log corners, an oak door in the south wall, a glass pane in the east and west walls, a torch inside, a gable roof of oak stairs with a ridge of planks, and in front an oak fence with an oak fence gate",
    legend: {
      c: "cobblestone",
      L: "oak_log[axis=y]",
      p: "oak_planks",
      D: DOOR("lower"),
      U: DOOR("upper"),
      g: "glass_pane[east=false,north=false,south=false,waterlogged=false,west=false]",
      t: "wall_torch[facing=south]",
      S: "oak_stairs[facing=south,half=bottom,shape=straight,waterlogged=false]",
      N: "oak_stairs[facing=north,half=bottom,shape=straight,waterlogged=false]",
      f: "oak_fence[east=false,north=false,south=false,waterlogged=false,west=false]",
      G: "oak_fence_gate[facing=south,in_wall=false,open=false,powered=false]"
    },
    layers: [
      ["ccccc", "ccccc", "ccccc", "ccccc", "ccccc", ".....", "ffGff"],
      ["LpppL", "p...p", "p...p", "p...p", "LpDpL", ".....", "....."],
      ["LpppL", "p.t.p", "g...g", "p...p", "LpUpL", ".....", "....."],
      ["SSSSS", "ppppp", "ppppp", "ppppp", "NNNNN", ".....", "....."],
      [".....", "SSSSS", "ppppp", "NNNNN", ".....", ".....", "....."]
    ]
  },
  {
    name: "tower",
    description: "a tower of stone bricks, 3 by 3 and 8 high, hollow, with a doorway in the south wall",
    legend: { s: "stone_bricks" },
    layers: Array.from({ length: 8 }, (_, y) => ["sss", "s.s", y < 2 ? "s.s" : "sss"])
  },
  {
    name: "wall",
    description: "a straight cobblestone wall, 9 long (west to east), 1 thick and 3 high",
    legend: { c: "cobblestone" },
    layers: [["ccccccccc"], ["ccccccccc"], ["ccccccccc"]]
  }
];

export class StructureLibrary {
  private readonly entries = new Map<string, LibraryEntry>();

  constructor(entries: LibraryEntry[] = []) {
    for (const e of entries) this.add(e);
  }

  /** The built-in structures and the schematics in `dir` (if it exists): `<name>.schem` is `<name>`. */
  static standard(data: BlockData, dir = process.env.BUILD_STRUCTURES_DIR ?? path.resolve(__dirname, "..", "..", "structures")): StructureLibrary {
    const lib = new StructureLibrary(BUILTIN.map((def) => ({ name: def.name, description: def.description, structure: structureFromLayers(def, data.dataVersion) })));
    if (fs.existsSync(dir)) {
      for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".schem")).sort()) {
        const name = file.slice(0, -".schem".length).toLowerCase();
        try {
          const structure = readSchematic(fs.readFileSync(path.join(dir, file)));
          lib.add({ name, description: `from ${file}`, structure });
        } catch (error) {
          // A broken file is left out and said, not guessed at.
          lib.add({ name, description: `unreadable: ${error instanceof Error ? error.message : String(error)}`, structure: structureFrom({ x: 1, y: 1, z: 1 }, data.dataVersion, () => blockState("air")) });
        }
      }
    }
    return lib;
  }

  add(entry: LibraryEntry): void {
    this.entries.set(entry.name.toLowerCase(), entry);
  }

  get(name: string): LibraryEntry | null {
    return this.entries.get(name.trim().toLowerCase()) ?? null;
  }

  names(): string[] {
    return [...this.entries.keys()].sort();
  }

  /** One line per structure: name, size, blocks, what it is. */
  describe(): string {
    return this.names()
      .map((n) => {
        const e = this.entries.get(n)!;
        return `${n}: ${sizeText(e.structure.size)}, ${blocksOf(e.structure)} blocks; ${e.description}`;
      })
      .join("\n");
  }
}

export function sizeText(size: Vec3Like): string {
  return `${size.x} east by ${size.z} south, ${size.y} high`;
}

/** The cells that hold a block (not air). */
export function blocksOf(s: Structure): number {
  let n = 0;
  for (const c of eachCell(s)) if (!isAir(c.state)) n++;
  return n;
}
