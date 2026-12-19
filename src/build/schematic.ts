import type { Vec3Like } from "../core/worldState";
import { formatBlockState, parseBlockState, type BlockState } from "./blockState";
import { NbtError, readGzipNbt, tag, writeGzipNbt, type Nbt, type NbtCompound } from "./nbt";

/**
 * A structure as a Sponge schematic holds it: a box of block states, each cell an index into the
 * palette, x fastest, then z, then y (Sponge's order, and the pipeline's). `.schem` is the boundary to
 * the build pipeline (pipeline/AGENTS.md, rule 2): what it returns is read here, what it is sent
 * (the world around a build) is written here.
 */
export interface Structure {
  /** Width (x), height (y) and length (z) in blocks. */
  size: Vec3Like;
  /** The Minecraft data version its names are from: 1.20.1 is 3465, 1.21.11 is 4671. */
  dataVersion: number;
  palette: BlockState[];
  /** The palette index of every cell, in `cellIndex` order. */
  cells: Uint32Array;
  /** Sponge's Offset (WorldEdit's paste offset); the pipeline writes 0, 0, 0. Not used for placing. */
  offset: Vec3Like;
}

export const cellIndex = (size: Vec3Like, x: number, y: number, z: number): number => x + size.x * (z + size.z * y);

export const volumeOf = (size: Vec3Like): number => size.x * size.y * size.z;

export function stateAt(s: Structure, x: number, y: number, z: number): BlockState {
  if (x < 0 || y < 0 || z < 0 || x >= s.size.x || y >= s.size.y || z >= s.size.z) throw new RangeError(`(${x}, ${y}, ${z}) is outside the ${s.size.x}x${s.size.y}x${s.size.z} structure`);
  return s.palette[s.cells[cellIndex(s.size, x, y, z)]];
}

/** Every cell with its local position, y from the bottom up. */
export function* eachCell(s: Structure): Generator<{ x: number; y: number; z: number; state: BlockState }> {
  let i = 0;
  for (let y = 0; y < s.size.y; y++) for (let z = 0; z < s.size.z; z++) for (let x = 0; x < s.size.x; x++) yield { x, y, z, state: s.palette[s.cells[i++]] };
}

/** A structure made cell by cell; the same state, however its properties were ordered, is one palette entry. */
export function structureFrom(size: Vec3Like, dataVersion: number, at: (x: number, y: number, z: number) => BlockState): Structure {
  checkSize(size, MAX_DIMENSION);
  const palette: BlockState[] = [];
  const index = new Map<string, number>();
  const cells = new Uint32Array(volumeOf(size));
  let i = 0;
  for (let y = 0; y < size.y; y++) {
    for (let z = 0; z < size.z; z++) {
      for (let x = 0; x < size.x; x++) {
        const state = at(x, y, z);
        const key = formatBlockState(state);
        let id = index.get(key);
        if (id === undefined) {
          id = palette.length;
          palette.push(state);
          index.set(key, id);
        }
        cells[i++] = id;
      }
    }
  }
  return { size: { ...size }, dataVersion, palette, cells, offset: { x: 0, y: 0, z: 0 } };
}

export interface SchematicLimits {
  maxCompressedBytes: number;
  maxUncompressedBytes: number;
  /** Cells in all. */
  maxVolume: number;
}

/** the pipeline's own defaults (pipeline/src/building_inference/config.py): 64 MiB a file, 256 MiB unpacked, 4 million cells. */
export const SCHEMATIC_LIMITS: SchematicLimits = { maxCompressedBytes: 67_108_864, maxUncompressedBytes: 268_435_456, maxVolume: 4_000_000 };

/** The pipeline reads the sizes as signed shorts: a larger one would come back negative. */
const MAX_DIMENSION = 32_767;

export class SchematicError extends Error {}

function checkSize(size: Vec3Like, max: number): void {
  for (const [axis, v] of Object.entries(size)) {
    if (!Number.isInteger(v) || v < 1 || v > max) throw new SchematicError(`schematic ${axis} size ${v} is not a whole number from 1 to ${max}`);
  }
}

function num(n: Nbt | undefined, what: string): number {
  if (n && (n.type === "byte" || n.type === "short" || n.type === "int")) return n.value;
  throw new SchematicError(`schematic ${what} is missing or not a number`);
}

/** Sponge writes Width, Height and Length as unsigned shorts in a signed tag. */
const dimension = (n: Nbt | undefined, what: string): number => num(n, what) & 0xffff;

function compound(n: Nbt | undefined, what: string): NbtCompound {
  if (n?.type === "compound") return n.value;
  throw new SchematicError(`schematic ${what} is missing`);
}

/**
 * Reads a Sponge schematic, version 2 (what the pipeline and the mod write) or 3 (what WorldEdit
 * writes since 7.3), within the limits. Block entities and entities are not read: the pipeline never
 * sends them (rule 12), and a survival build places blocks, not their contents.
 */
export function readSchematic(bytes: Uint8Array, limits: SchematicLimits = SCHEMATIC_LIMITS): Structure {
  let root: NbtCompound;
  try {
    root = readGzipNbt(bytes, limits).value;
  } catch (error) {
    if (error instanceof NbtError) throw new SchematicError(`not a readable schematic: ${error.message}`);
    throw error;
  }
  // Version 3 nests everything in a "Schematic" compound under an unnamed root; some writers of 2 do too.
  if (root.Schematic?.type === "compound") root = root.Schematic.value;
  const version = num(root.Version, "Version");
  if (version !== 2 && version !== 3) throw new SchematicError(`Sponge schematic version ${version} is not supported (2 and 3 are)`);
  const size = { x: dimension(root.Width, "Width"), y: dimension(root.Height, "Height"), z: dimension(root.Length, "Length") };
  checkSize(size, 0xffff);
  const volume = volumeOf(size);
  if (volume > limits.maxVolume) throw new SchematicError(`the schematic has ${volume} cells, more than the ${limits.maxVolume} allowed`);

  const blocks = version === 3 ? compound(root.Blocks, "Blocks") : root;
  const paletteTag = compound(blocks.Palette, "Palette");
  const names = Object.entries(paletteTag);
  if (names.length === 0) throw new SchematicError("schematic palette is empty");
  const palette: Array<BlockState | undefined> = new Array(names.length);
  for (const [text, id] of names) {
    const i = num(id, `palette id of ${text}`);
    if (i < 0 || i >= names.length) throw new SchematicError("schematic palette ids must be gapless and in range");
    if (palette[i] !== undefined) throw new SchematicError(`schematic palette id ${i} is used twice`);
    try {
      palette[i] = parseBlockState(text);
    } catch (error) {
      throw new SchematicError(`schematic palette: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const data = (version === 3 ? blocks.Data : blocks.BlockData) as Nbt | undefined;
  if (data?.type !== "byteArray") throw new SchematicError(`schematic ${version === 3 ? "Blocks.Data" : "BlockData"} is missing`);
  const cells = new Uint32Array(volume);
  let count = 0;
  let current = 0;
  let shift = 0;
  for (const byte of data.value) {
    // Arithmetic, not <<: a fifth byte shifted by 28 would turn the sign bit on.
    current += (byte & 0x7f) * 2 ** shift;
    if (byte & 0x80) {
      shift += 7;
      if (shift > 28) throw new SchematicError("schematic block data has a varint longer than 5 bytes");
      continue;
    }
    if (current >= palette.length) throw new SchematicError(`schematic block data index ${current} is outside the palette of ${palette.length}`);
    if (count >= volume) throw new SchematicError(`schematic block data holds more than the ${volume} cells`);
    cells[count++] = current;
    current = 0;
    shift = 0;
  }
  if (shift !== 0) throw new SchematicError("schematic block data ends inside a varint");
  if (count !== volume) throw new SchematicError(`schematic block data holds ${count} cells, expected ${volume}`);

  const offsetTag = root.Offset;
  const offset = offsetTag?.type === "intArray" && offsetTag.value.length === 3 ? { x: offsetTag.value[0], y: offsetTag.value[1], z: offsetTag.value[2] } : { x: 0, y: 0, z: 0 };
  const dataVersion = root.DataVersion ? num(root.DataVersion, "DataVersion") : 0;
  return { size, dataVersion, palette: palette as BlockState[], cells, offset };
}

function varints(cells: Uint32Array): Uint8Array {
  const out: number[] = [];
  for (let v of cells) {
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(v);
  }
  return Uint8Array.from(out);
}

/**
 * Writes a gzipped Sponge schematic, version 2, as the pipeline's own writer does (field for field):
 * what the build pipeline reads. Palette entries that are the same state are merged.
 */
export function writeSchematic(s: Structure): Buffer {
  checkSize(s.size, MAX_DIMENSION);
  if (s.cells.length !== volumeOf(s.size)) throw new SchematicError(`the structure has ${s.cells.length} cells for a size of ${volumeOf(s.size)}`);
  const ids = new Map<string, number>();
  const remap = s.palette.map((state) => {
    const key = formatBlockState(state);
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
    }
    return id;
  });
  const cells = s.cells.map((c) => {
    const id = remap[c];
    if (id === undefined) throw new SchematicError(`cell palette index ${c} is outside the palette of ${s.palette.length}`);
    return id;
  });
  const palette: NbtCompound = {};
  for (const [key, id] of ids) palette[key] = tag.int(id);
  return writeGzipNbt("Schematic", {
    Version: tag.int(2),
    DataVersion: tag.int(s.dataVersion),
    Width: tag.short(s.size.x),
    Height: tag.short(s.size.y),
    Length: tag.short(s.size.z),
    PaletteMax: tag.int(ids.size),
    Palette: tag.compound(palette),
    BlockData: tag.byteArray(varints(cells)),
    Offset: tag.intArray([s.offset.x, s.offset.y, s.offset.z]),
    Entities: tag.list("end"),
    BlockEntities: tag.list("end")
  });
}
