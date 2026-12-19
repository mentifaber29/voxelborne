// Round xh1 (docs/phases/xh1.md): the outline shapes of the 1.21.11 client for every block whose collision shape is empty in a
// state while its outline is not: grass, flowers, saplings, crops, torches, rails, signs, vines and the like. A player's crosshair
// meets a block's outline (the game's ray for the crosshair: outlines, fluids not); mineflayer's world.raycast meets collision shapes
// only, and minecraft-data gives these blocks none, so the body hit and dug through them (crosshair.ts).
//
// The table (data only, no file of the game) holds each such state's outline as the 1.21.11 game has it, with states of one
// shape folded together. An entry is one box list (`boxes`), a table keyed by the fewest properties that decide the
// shape (`by`, `table`), or a base with one part per property value, unioned (`base`, `parts`; a `table` beside them holds the few
// states the union does not give). Boxes are [minX, minY, minZ, maxX, maxY, maxZ] in the cell, before the position's offset
// (SHIFTED_IN_CELL: the game's offset of such a block in its cell by its position, at most 0.25, in crosshair.ts offsetXZ).
// A new game version needs the table made anew; crosshair.test.ts holds a few of its shapes, copied by hand.

/** A box in a cell: [minX, minY, minZ, maxX, maxY, maxZ]. */
export type Box6 = readonly [number, number, number, number, number, number];

/** One block's outline by its state's properties (see the top). */
export interface OutlineEntry {
  readonly by?: readonly string[];
  readonly boxes?: readonly Box6[];
  readonly base?: readonly Box6[];
  readonly parts?: Readonly<Record<string, readonly Box6[]>>;
  readonly table?: Readonly<Record<string, readonly Box6[]>>;
}

const E: readonly OutlineEntry[] = [
  /* 0 */ { boxes: [[0.125, 0, 0.125, 0.875, 0.75, 0.875]] },
  /* 1 */ { by: ["age", "hanging"], base: [[0.4375, 0.8125, 0.4375, 0.5625, 1, 0.5625]], parts: { "age=1": [[0.4375, 0.625, 0.4375, 0.5625, 0.8125, 0.5625]], "age=2": [[0.4375, 0.4375, 0.4375, 0.5625, 0.8125, 0.5625]], "age=3": [[0.4375, 0.1875, 0.4375, 0.5625, 0.8125, 0.5625]], "age=4": [[0.4375, 0, 0.4375, 0.5625, 0.8125, 0.5625]], "hanging=false": [[0.4375, 0, 0.4375, 0.5625, 0.8125, 0.5625]] } },
  /* 2 */ { by: ["shape"], table: { "shape=north_south": [[0, 0, 0, 1, 0.125, 1]], "shape=east_west": [[0, 0, 0, 1, 0.125, 1]], "shape=ascending_east": [[0, 0, 0, 1, 0.5, 1]], "shape=ascending_west": [[0, 0, 0, 1, 0.5, 1]], "shape=ascending_north": [[0, 0, 0, 1, 0.5, 1]], "shape=ascending_south": [[0, 0, 0, 1, 0.5, 1]] } },
  /* 3 */ { boxes: [[0, 0, 0, 1, 1, 1]] },
  /* 4 */ { boxes: [[0.125, 0, 0.125, 0.875, 0.8125, 0.875]] },
  /* 5 */ { boxes: [[0, 0, 0, 1, 0.8125, 1]] },
  /* 6 */ { boxes: [[0.125, 0, 0.125, 0.875, 0.625, 0.875]] },
  /* 7 */ { boxes: [[0.0625, 0, 0.0625, 0.9375, 1, 0.9375]] },
  /* 8 */ { boxes: [[0.125, 0, 0.125, 0.875, 1, 0.875]] },
  /* 9 */ { boxes: [[0.3125, 0, 0.3125, 0.6875, 0.625, 0.6875]] },
  /* 10 */ { boxes: [[0.3125, 0, 0.3125, 0.6875, 0.375, 0.6875]] },
  /* 11 */ { boxes: [[0.375, 0, 0.375, 0.625, 0.625, 0.625]] },
  /* 12 */ { by: ["facing"], table: { "facing=north": [[0.34375, 0.1875, 0.6875, 0.65625, 0.8125, 1]], "facing=south": [[0.34375, 0.1875, 0, 0.65625, 0.8125, 0.3125]], "facing=west": [[0.6875, 0.1875, 0.34375, 1, 0.8125, 0.65625]], "facing=east": [[0, 0.1875, 0.34375, 0.3125, 0.8125, 0.65625]] } },
  /* 13 */ { by: ["east", "north", "south", "up", "west"], base: [], parts: { "east=true": [[0.9375, 0, 0, 1, 1, 1]], "north=true": [[0, 0, 0, 1, 1, 0.0625]], "south=true": [[0, 0, 0.9375, 1, 1, 1]], "up=true": [[0, 0.9375, 0, 1, 1, 1]], "west=true": [[0, 0, 0, 0.0625, 1, 1]] }, table: { "east=false,north=false,south=false,up=false,west=false": [[0, 0, 0, 1, 0.0625, 1]] } },
  /* 14 */ { boxes: [[0, 0, 0, 1, 0.0625, 1]] },
  /* 15 */ { by: ["east", "north", "south", "west"], base: [[0.1875, 0, 0.1875, 0.8125, 0.0625, 0.8125]], parts: { "east=up": [[0.8125, 0, 0.1875, 1, 0.0625, 0.8125], [0.9375, 0.0625, 0.1875, 1, 1, 0.8125]], "east=side": [[0.8125, 0, 0.1875, 1, 0.0625, 0.8125]], "north=up": [[0.1875, 0, 0, 0.8125, 0.0625, 0.1875], [0.1875, 0.0625, 0, 0.8125, 1, 0.0625]], "north=side": [[0.1875, 0, 0, 0.8125, 0.0625, 0.1875]], "south=up": [[0.1875, 0, 0.8125, 0.8125, 0.0625, 1], [0.1875, 0.0625, 0.9375, 0.8125, 1, 1]], "south=side": [[0.1875, 0, 0.8125, 0.8125, 0.0625, 1]], "west=up": [[0, 0, 0.1875, 0.0625, 1, 0.8125], [0.0625, 0, 0.1875, 0.1875, 0.0625, 0.8125]], "west=side": [[0, 0, 0.1875, 0.1875, 0.0625, 0.8125]] } },
  /* 16 */ { by: ["age"], table: { "age=0": [[0, 0, 0, 1, 0.125, 1]], "age=1": [[0, 0, 0, 1, 0.25, 1]], "age=2": [[0, 0, 0, 1, 0.375, 1]], "age=3": [[0, 0, 0, 1, 0.5, 1]], "age=4": [[0, 0, 0, 1, 0.625, 1]], "age=5": [[0, 0, 0, 1, 0.75, 1]], "age=6": [[0, 0, 0, 1, 0.875, 1]], "age=7": [[0, 0, 0, 1, 1, 1]] } },
  /* 17 */ { boxes: [[0.25, 0, 0.25, 0.75, 1, 0.75]] },
  /* 18 */ { by: ["shape"], base: [[0, 0, 0, 1, 0.125, 1]], parts: { "shape=ascending_east": [[0, 0.125, 0, 1, 0.5, 1]], "shape=ascending_west": [[0, 0.125, 0, 1, 0.5, 1]], "shape=ascending_north": [[0, 0.125, 0, 1, 0.5, 1]], "shape=ascending_south": [[0, 0.125, 0, 1, 0.5, 1]] } },
  /* 19 */ { by: ["facing"], table: { "facing=north": [[0, 0.28125, 0.875, 1, 0.78125, 1]], "facing=south": [[0, 0.28125, 0, 1, 0.78125, 0.125]], "facing=west": [[0.875, 0.28125, 0, 1, 0.78125, 1]], "facing=east": [[0, 0.28125, 0, 0.125, 0.78125, 1]] } },
  /* 20 */ { by: ["rotation"], base: [[0.4375, 0, 0.4375, 0.5625, 0.625, 0.5625]], parts: { "rotation=0": [[0.0625, 0, 0.4375, 0.4375, 0.625, 0.5625], [0.5625, 0, 0.4375, 0.9375, 0.625, 0.5625]], "rotation=8": [[0.0625, 0, 0.4375, 0.4375, 0.625, 0.5625], [0.5625, 0, 0.4375, 0.9375, 0.625, 0.5625]], "rotation=1": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=2": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=3": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=5": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=6": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=7": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=9": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=10": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=11": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=13": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=14": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=15": [[0.1875, 0, 0.1875, 0.4375, 1, 0.8125], [0.4375, 0, 0.1875, 0.8125, 1, 0.4375], [0.4375, 0, 0.5625, 0.8125, 1, 0.8125], [0.4375, 0.625, 0.4375, 0.8125, 1, 0.5625], [0.5625, 0, 0.4375, 0.8125, 0.625, 0.5625]], "rotation=4": [[0.4375, 0, 0.0625, 0.5625, 0.625, 0.4375], [0.4375, 0, 0.5625, 0.5625, 0.625, 0.9375]], "rotation=12": [[0.4375, 0, 0.0625, 0.5625, 0.625, 0.4375], [0.4375, 0, 0.5625, 0.5625, 0.625, 0.9375]] } },
  /* 21 */ { by: ["face", "facing"], table: { "face=floor,facing=north": [[0.3125, 0, 0.25, 0.6875, 0.375, 0.75]], "face=floor,facing=south": [[0.3125, 0, 0.25, 0.6875, 0.375, 0.75]], "face=floor,facing=west": [[0.25, 0, 0.3125, 0.75, 0.375, 0.6875]], "face=floor,facing=east": [[0.25, 0, 0.3125, 0.75, 0.375, 0.6875]], "face=wall,facing=north": [[0.3125, 0.25, 0.625, 0.6875, 0.75, 1]], "face=wall,facing=south": [[0.3125, 0.25, 0, 0.6875, 0.75, 0.375]], "face=wall,facing=west": [[0.625, 0.25, 0.3125, 1, 0.75, 0.6875]], "face=wall,facing=east": [[0, 0.25, 0.3125, 0.375, 0.75, 0.6875]], "face=ceiling,facing=north": [[0.3125, 0.625, 0.25, 0.6875, 1, 0.75]], "face=ceiling,facing=south": [[0.3125, 0.625, 0.25, 0.6875, 1, 0.75]], "face=ceiling,facing=west": [[0.25, 0.625, 0.3125, 0.75, 1, 0.6875]], "face=ceiling,facing=east": [[0.25, 0.625, 0.3125, 0.75, 1, 0.6875]] } },
  /* 22 */ { by: ["powered"], table: { "powered=true": [[0.0625, 0, 0.0625, 0.9375, 0.03125, 0.9375]], "powered=false": [[0.0625, 0, 0.0625, 0.9375, 0.0625, 0.9375]] } },
  /* 23 */ { by: ["face", "facing", "powered"], table: { "face=floor,facing=north,powered=true": [[0.3125, 0, 0.375, 0.6875, 0.0625, 0.625]], "face=floor,facing=south,powered=true": [[0.3125, 0, 0.375, 0.6875, 0.0625, 0.625]], "face=floor,facing=north,powered=false": [[0.3125, 0, 0.375, 0.6875, 0.125, 0.625]], "face=floor,facing=south,powered=false": [[0.3125, 0, 0.375, 0.6875, 0.125, 0.625]], "face=floor,facing=west,powered=true": [[0.375, 0, 0.3125, 0.625, 0.0625, 0.6875]], "face=floor,facing=east,powered=true": [[0.375, 0, 0.3125, 0.625, 0.0625, 0.6875]], "face=floor,facing=west,powered=false": [[0.375, 0, 0.3125, 0.625, 0.125, 0.6875]], "face=floor,facing=east,powered=false": [[0.375, 0, 0.3125, 0.625, 0.125, 0.6875]], "face=wall,facing=north,powered=true": [[0.3125, 0.375, 0.9375, 0.6875, 0.625, 1]], "face=wall,facing=north,powered=false": [[0.3125, 0.375, 0.875, 0.6875, 0.625, 1]], "face=wall,facing=south,powered=true": [[0.3125, 0.375, 0, 0.6875, 0.625, 0.0625]], "face=wall,facing=south,powered=false": [[0.3125, 0.375, 0, 0.6875, 0.625, 0.125]], "face=wall,facing=west,powered=true": [[0.9375, 0.375, 0.3125, 1, 0.625, 0.6875]], "face=wall,facing=west,powered=false": [[0.875, 0.375, 0.3125, 1, 0.625, 0.6875]], "face=wall,facing=east,powered=true": [[0, 0.375, 0.3125, 0.0625, 0.625, 0.6875]], "face=wall,facing=east,powered=false": [[0, 0.375, 0.3125, 0.125, 0.625, 0.6875]], "face=ceiling,facing=north,powered=true": [[0.3125, 0.9375, 0.375, 0.6875, 1, 0.625]], "face=ceiling,facing=south,powered=true": [[0.3125, 0.9375, 0.375, 0.6875, 1, 0.625]], "face=ceiling,facing=north,powered=false": [[0.3125, 0.875, 0.375, 0.6875, 1, 0.625]], "face=ceiling,facing=south,powered=false": [[0.3125, 0.875, 0.375, 0.6875, 1, 0.625]], "face=ceiling,facing=west,powered=true": [[0.375, 0.9375, 0.3125, 0.625, 1, 0.6875]], "face=ceiling,facing=east,powered=true": [[0.375, 0.9375, 0.3125, 0.625, 1, 0.6875]], "face=ceiling,facing=west,powered=false": [[0.375, 0.875, 0.3125, 0.625, 1, 0.6875]], "face=ceiling,facing=east,powered=false": [[0.375, 0.875, 0.3125, 0.625, 1, 0.6875]] } },
  /* 24 */ { boxes: [[0, 0, 0, 1, 0.125, 1]] },
  /* 25 */ { boxes: [[0.0625, 0, 0.0625, 0.9375, 0.75, 0.9375]] },
  /* 26 */ { by: ["axis"], table: { "axis=x": [[0, 0, 0.375, 1, 1, 0.625]], "axis=z": [[0.375, 0, 0, 0.625, 1, 1]] } },
  /* 27 */ { by: ["facing"], table: { "facing=north": [[0.375, 0, 0, 0.625, 0.625, 0.625]], "facing=south": [[0.375, 0, 0.375, 0.625, 0.625, 1]], "facing=west": [[0, 0, 0.375, 0.625, 0.625, 0.625]], "facing=east": [[0.375, 0, 0.375, 1, 0.625, 0.625]] } },
  /* 28 */ { by: ["age"], table: { "age=0": [[0.4375, 0, 0.4375, 0.5625, 0.125, 0.5625]], "age=1": [[0.4375, 0, 0.4375, 0.5625, 0.25, 0.5625]], "age=2": [[0.4375, 0, 0.4375, 0.5625, 0.375, 0.5625]], "age=3": [[0.4375, 0, 0.4375, 0.5625, 0.5, 0.5625]], "age=4": [[0.4375, 0, 0.4375, 0.5625, 0.625, 0.5625]], "age=5": [[0.4375, 0, 0.4375, 0.5625, 0.75, 0.5625]], "age=6": [[0.4375, 0, 0.4375, 0.5625, 0.875, 0.5625]], "age=7": [[0.4375, 0, 0.4375, 0.5625, 1, 0.5625]] } },
  /* 29 */ { by: ["east", "north", "south", "up", "west"], base: [], parts: { "east=true": [[0.9375, 0, 0, 1, 1, 1]], "north=true": [[0, 0, 0, 1, 1, 0.0625]], "south=true": [[0, 0, 0.9375, 1, 1, 1]], "up=true": [[0, 0.9375, 0, 1, 1, 1]], "west=true": [[0, 0, 0, 0.0625, 1, 1]] }, table: { "east=false,north=false,south=false,up=false,west=false": [[0, 0, 0, 1, 1, 1]] } },
  /* 30 */ { by: ["down", "east", "north", "south", "up", "west"], base: [], parts: { "down=true": [[0, 0, 0, 1, 0.0625, 1]], "east=true": [[0.9375, 0, 0, 1, 1, 1]], "north=true": [[0, 0, 0, 1, 1, 0.0625]], "south=true": [[0, 0, 0.9375, 1, 1, 1]], "up=true": [[0, 0.9375, 0, 1, 1, 1]], "west=true": [[0, 0, 0, 0.0625, 1, 1]] }, table: { "down=false,east=false,north=false,south=false,up=false,west=false": [[0, 0, 0, 1, 1, 1]] } },
  /* 31 */ { by: ["facing", "in_wall"], table: { "facing=north,in_wall=true": [[0, 0, 0.375, 1, 0.8125, 0.625]], "facing=south,in_wall=true": [[0, 0, 0.375, 1, 0.8125, 0.625]], "facing=north,in_wall=false": [[0, 0, 0.375, 1, 1, 0.625]], "facing=south,in_wall=false": [[0, 0, 0.375, 1, 1, 0.625]], "facing=west,in_wall=true": [[0.375, 0, 0, 0.625, 0.8125, 1]], "facing=east,in_wall=true": [[0.375, 0, 0, 0.625, 0.8125, 1]], "facing=west,in_wall=false": [[0.375, 0, 0, 0.625, 1, 1]], "facing=east,in_wall=false": [[0.375, 0, 0, 0.625, 1, 1]] } },
  /* 32 */ { by: ["age"], table: { "age=0": [[0, 0, 0, 1, 0.3125, 1]], "age=1": [[0, 0, 0, 1, 0.5, 1]], "age=2": [[0, 0, 0, 1, 0.6875, 1]], "age=3": [[0, 0, 0, 1, 0.875, 1]] } },
  /* 33 */ { boxes: [[0, 0.375, 0, 1, 0.75, 1]] },
  /* 34 */ { by: ["facing"], table: { "facing=north": [[0.3125, 0, 0.625, 0.6875, 0.625, 1]], "facing=south": [[0.3125, 0, 0, 0.6875, 0.625, 0.375]], "facing=west": [[0.625, 0, 0.3125, 1, 0.625, 0.6875]], "facing=east": [[0, 0, 0.3125, 0.375, 0.625, 0.6875]] } },
  /* 35 */ { by: ["attached"], table: { "attached=true": [[0, 0.0625, 0, 1, 0.15625, 1]], "attached=false": [[0, 0, 0, 1, 0.5, 1]] } },
  /* 36 */ { by: ["age"], table: { "age=0": [[0, 0, 0, 1, 0.125, 1]], "age=1": [[0, 0, 0, 1, 0.1875, 1]], "age=2": [[0, 0, 0, 1, 0.25, 1]], "age=3": [[0, 0, 0, 1, 0.3125, 1]], "age=4": [[0, 0, 0, 1, 0.375, 1]], "age=5": [[0, 0, 0, 1, 0.4375, 1]], "age=6": [[0, 0, 0, 1, 0.5, 1]], "age=7": [[0, 0, 0, 1, 0.5625, 1]] } },
  /* 37 */ { by: ["power"], base: [[0.0625, 0, 0.0625, 0.9375, 0.03125, 0.9375]], parts: { "power=0": [[0.0625, 0.03125, 0.0625, 0.9375, 0.0625, 0.9375]] } },
  /* 38 */ { by: ["facing"], table: { "facing=north": [[0, 0, 0.875, 1, 0.78125, 1]], "facing=south": [[0, 0, 0, 1, 0.78125, 0.125]], "facing=west": [[0.875, 0, 0, 1, 0.78125, 1]], "facing=east": [[0, 0, 0, 0.125, 0.78125, 1]] } },
  /* 39 */ { by: ["age"], table: { "age=0": [[0.3125, 0, 0.3125, 0.6875, 0.375, 0.6875]], "age=1": [[0.3125, 0, 0.3125, 0.6875, 0.625, 0.6875]] } },
  /* 40 */ { by: ["age"], table: { "age=3": [[0.1875, 0, 0.1875, 0.8125, 0.6875, 0.8125]], "age=4": [[0.1875, 0, 0.1875, 0.8125, 0.9375, 0.8125]] } },
  /* 41 */ { by: ["age"], table: { "age=0": [[0, 0, 0, 1, 0.125, 1]], "age=1": [[0, 0, 0, 1, 0.25, 1]], "age=2": [[0, 0, 0, 1, 0.375, 1]], "age=3": [[0, 0, 0, 1, 0.5, 1]] } },
  /* 42 */ { boxes: [[0.3125, 0.3125, 0.3125, 0.6875, 0.6875, 0.6875]] },
  /* 43 */ { boxes: [[0, 0, 0, 1, 0.5625, 1]] },
  /* 44 */ { boxes: [[0.125, 0, 0.125, 0.875, 0.9375, 0.875]] },
  /* 45 */ { boxes: [[0.125, 0, 0.125, 0.875, 0.25, 0.875]] },
  /* 46 */ { by: ["facing"], table: { "facing=north": [[0, 0.25, 0.3125, 1, 0.75, 1]], "facing=south": [[0, 0.25, 0, 1, 0.75, 0.6875]], "facing=west": [[0.3125, 0.25, 0, 1, 0.75, 1]], "facing=east": [[0, 0.25, 0, 0.6875, 0.75, 1]] } },
  /* 47 */ { boxes: [[0.25, 0, 0.25, 0.75, 0.75, 0.75]] },
  /* 48 */ { by: ["age"], table: { "age=0": [[0.1875, 0, 0.1875, 0.8125, 0.5, 0.8125]], "age=1": [[0.0625, 0, 0.0625, 0.9375, 1, 0.9375]], "age=2": [[0.0625, 0, 0.0625, 0.9375, 1, 0.9375]], "age=3": [[0, 0, 0, 1, 1, 1]] } },
  /* 49 */ { boxes: [[0.25, 0, 0.25, 0.75, 0.5625, 0.75]] },
  /* 50 */ { boxes: [[0.125, 0, 0.125, 0.875, 0.1875, 0.875]] },
  /* 51 */ { boxes: [[0.25, 0.5625, 0.25, 0.75, 1, 0.75]] },
  /* 52 */ { boxes: [[0.25, 0, 0.25, 0.75, 0.9375, 0.75]] },
  /* 53 */ { boxes: [[0.125, 0.8125, 0.125, 0.875, 1, 0.875]] },
  /* 54 */ { by: ["facing", "flower_amount"], base: [], parts: { "facing=north": [[0, 0, 0, 0.5, 0.1875, 0.5]], "facing=south": [[0.5, 0, 0.5, 1, 0.1875, 1]], "facing=west": [[0, 0, 0.5, 0.5, 0.1875, 1]], "facing=east": [[0.5, 0, 0, 1, 0.1875, 0.5]], "flower_amount=3": [[0, 0, 0, 1, 0.1875, 1]], "flower_amount=4": [[0, 0, 0, 1, 0.1875, 1]] }, table: { "facing=north,flower_amount=2": [[0, 0, 0, 0.5, 0.1875, 1]], "facing=south,flower_amount=2": [[0.5, 0, 0, 1, 0.1875, 1]], "facing=west,flower_amount=2": [[0, 0, 0.5, 1, 0.1875, 1]], "facing=east,flower_amount=2": [[0, 0, 0, 1, 0.1875, 0.5]] } },
  /* 55 */ { by: ["facing", "segment_amount"], base: [], parts: { "facing=north": [[0, 0, 0, 0.5, 0.0625, 0.5]], "facing=south": [[0.5, 0, 0.5, 1, 0.0625, 1]], "facing=west": [[0, 0, 0.5, 0.5, 0.0625, 1]], "facing=east": [[0.5, 0, 0, 1, 0.0625, 0.5]], "segment_amount=3": [[0, 0, 0, 1, 0.0625, 1]], "segment_amount=4": [[0, 0, 0, 1, 0.0625, 1]] }, table: { "facing=north,segment_amount=2": [[0, 0, 0, 0.5, 0.0625, 1]], "facing=south,segment_amount=2": [[0.5, 0, 0, 1, 0.0625, 1]], "facing=west,segment_amount=2": [[0, 0, 0.5, 1, 0.0625, 1]], "facing=east,segment_amount=2": [[0, 0, 0, 1, 0.0625, 0.5]] } },
  /* 56 */ { by: ["facing"], table: { "facing=north": [[0.3125, 0, 0.5625, 0.6875, 0.8125, 0.9375]], "facing=south": [[0.3125, 0, 0.0625, 0.6875, 0.8125, 0.4375]], "facing=west": [[0.5625, 0, 0.3125, 0.9375, 0.8125, 0.6875]], "facing=east": [[0.0625, 0, 0.3125, 0.4375, 0.8125, 0.6875]] } },
  /* 57 */ { by: ["facing"], table: { "facing=north": [[0.3125, 0, 0.5625, 0.6875, 1, 0.9375]], "facing=south": [[0.3125, 0, 0.0625, 0.6875, 1, 0.4375]], "facing=west": [[0.5625, 0, 0.3125, 0.9375, 1, 0.6875]], "facing=east": [[0.0625, 0, 0.3125, 0.4375, 1, 0.6875]] } },
  /* 58 */ { boxes: [[0.125, 0.625, 0.125, 0.875, 1, 0.875]] },
  /* 59 */ { boxes: [[0, 0, 0, 1, 0.09375, 1]] },
  /* 60 */ { by: ["east", "north", "south", "west"], base: [], parts: { "east=low": [[0.9375, 0, 0, 1, 0.625, 1]], "east=tall": [[0.9375, 0, 0, 1, 1, 1]], "north=low": [[0, 0, 0, 1, 0.625, 0.0625]], "north=tall": [[0, 0, 0, 1, 1, 0.0625]], "south=low": [[0, 0, 0.9375, 1, 0.625, 1]], "south=tall": [[0, 0, 0.9375, 1, 1, 1]], "west=low": [[0, 0, 0, 0.0625, 0.625, 1]], "west=tall": [[0, 0, 0, 0.0625, 1, 1]] }, table: { "east=none,north=none,south=none,west=none": [[0, 0, 0, 1, 1, 1]] } },
  /* 61 */ { by: ["tip"], table: { "tip=true": [[0.0625, 0.125, 0.0625, 0.9375, 1, 0.9375]], "tip=false": [[0.0625, 0, 0.0625, 0.9375, 1, 0.9375]] } },
];

/** Every block whose collision shape is empty in some state and whose outline is not, with its entry in E. */
export const OUTLINE_SHAPES: Readonly<Record<string, OutlineEntry>> = {
  oak_sapling: E[0], spruce_sapling: E[0], birch_sapling: E[0], jungle_sapling: E[0], acacia_sapling: E[0],
  cherry_sapling: E[0], dark_oak_sapling: E[0], pale_oak_sapling: E[0], mangrove_propagule: E[1], powered_rail: E[2],
  detector_rail: E[2], cobweb: E[3], short_grass: E[4], fern: E[4], dead_bush: E[4], bush: E[5], short_dry_grass: E[6],
  tall_dry_grass: E[7], seagrass: E[0], tall_seagrass: E[8], dandelion: E[9], torchflower: E[9], poppy: E[9],
  blue_orchid: E[9], allium: E[9], azure_bluet: E[9], red_tulip: E[9], orange_tulip: E[9], white_tulip: E[9], pink_tulip: E[9],
  oxeye_daisy: E[9], cornflower: E[9], wither_rose: E[9], lily_of_the_valley: E[9], brown_mushroom: E[10], red_mushroom: E[10],
  torch: E[11], wall_torch: E[12], fire: E[13], soul_fire: E[14], redstone_wire: E[15], wheat: E[16], oak_sign: E[17],
  spruce_sign: E[17], birch_sign: E[17], acacia_sign: E[17], cherry_sign: E[17], jungle_sign: E[17], dark_oak_sign: E[17],
  pale_oak_sign: E[17], mangrove_sign: E[17], bamboo_sign: E[17], rail: E[18], oak_wall_sign: E[19], spruce_wall_sign: E[19],
  birch_wall_sign: E[19], acacia_wall_sign: E[19], cherry_wall_sign: E[19], jungle_wall_sign: E[19], dark_oak_wall_sign: E[19],
  pale_oak_wall_sign: E[19], mangrove_wall_sign: E[19], bamboo_wall_sign: E[19], oak_hanging_sign: E[20],
  spruce_hanging_sign: E[20], birch_hanging_sign: E[20], acacia_hanging_sign: E[20], cherry_hanging_sign: E[20],
  jungle_hanging_sign: E[20], dark_oak_hanging_sign: E[20], pale_oak_hanging_sign: E[20], crimson_hanging_sign: E[20],
  warped_hanging_sign: E[20], mangrove_hanging_sign: E[20], bamboo_hanging_sign: E[20], lever: E[21],
  stone_pressure_plate: E[22], oak_pressure_plate: E[22], spruce_pressure_plate: E[22], birch_pressure_plate: E[22],
  jungle_pressure_plate: E[22], acacia_pressure_plate: E[22], cherry_pressure_plate: E[22], dark_oak_pressure_plate: E[22],
  pale_oak_pressure_plate: E[22], mangrove_pressure_plate: E[22], bamboo_pressure_plate: E[22], redstone_torch: E[11],
  redstone_wall_torch: E[12], stone_button: E[23], snow: E[24], cactus_flower: E[25], sugar_cane: E[8], soul_torch: E[11],
  soul_wall_torch: E[12], copper_torch: E[11], copper_wall_torch: E[12], nether_portal: E[26], attached_pumpkin_stem: E[27],
  attached_melon_stem: E[27], pumpkin_stem: E[28], melon_stem: E[28], vine: E[29], glow_lichen: E[30], resin_clump: E[30],
  oak_fence_gate: E[31], nether_wart: E[32], end_portal: E[33], tripwire_hook: E[34], tripwire: E[35], carrots: E[36],
  potatoes: E[36], oak_button: E[23], spruce_button: E[23], birch_button: E[23], jungle_button: E[23], acacia_button: E[23],
  cherry_button: E[23], dark_oak_button: E[23], pale_oak_button: E[23], mangrove_button: E[23], bamboo_button: E[23],
  light_weighted_pressure_plate: E[37], heavy_weighted_pressure_plate: E[37], activator_rail: E[2], sunflower: E[3],
  lilac: E[3], rose_bush: E[3], peony: E[3], tall_grass: E[3], large_fern: E[3], white_banner: E[17], orange_banner: E[17],
  magenta_banner: E[17], light_blue_banner: E[17], yellow_banner: E[17], lime_banner: E[17], pink_banner: E[17],
  gray_banner: E[17], light_gray_banner: E[17], cyan_banner: E[17], purple_banner: E[17], blue_banner: E[17],
  brown_banner: E[17], green_banner: E[17], red_banner: E[17], black_banner: E[17], white_wall_banner: E[38],
  orange_wall_banner: E[38], magenta_wall_banner: E[38], light_blue_wall_banner: E[38], yellow_wall_banner: E[38],
  lime_wall_banner: E[38], pink_wall_banner: E[38], gray_wall_banner: E[38], light_gray_wall_banner: E[38],
  cyan_wall_banner: E[38], purple_wall_banner: E[38], blue_wall_banner: E[38], brown_wall_banner: E[38],
  green_wall_banner: E[38], red_wall_banner: E[38], black_wall_banner: E[38], spruce_fence_gate: E[31],
  birch_fence_gate: E[31], jungle_fence_gate: E[31], acacia_fence_gate: E[31], cherry_fence_gate: E[31],
  dark_oak_fence_gate: E[31], pale_oak_fence_gate: E[31], mangrove_fence_gate: E[31], bamboo_fence_gate: E[31],
  torchflower_crop: E[39], pitcher_crop: E[40], pitcher_plant: E[3], beetroots: E[41], end_gateway: E[3],
  structure_void: E[42], kelp: E[43], kelp_plant: E[3], dead_tube_coral: E[44], dead_brain_coral: E[44],
  dead_bubble_coral: E[44], dead_fire_coral: E[44], dead_horn_coral: E[44], tube_coral: E[44], brain_coral: E[44],
  bubble_coral: E[44], fire_coral: E[44], horn_coral: E[44], dead_tube_coral_fan: E[45], dead_brain_coral_fan: E[45],
  dead_bubble_coral_fan: E[45], dead_fire_coral_fan: E[45], dead_horn_coral_fan: E[45], tube_coral_fan: E[45],
  brain_coral_fan: E[45], bubble_coral_fan: E[45], fire_coral_fan: E[45], horn_coral_fan: E[45],
  dead_tube_coral_wall_fan: E[46], dead_brain_coral_wall_fan: E[46], dead_bubble_coral_wall_fan: E[46],
  dead_fire_coral_wall_fan: E[46], dead_horn_coral_wall_fan: E[46], tube_coral_wall_fan: E[46], brain_coral_wall_fan: E[46],
  bubble_coral_wall_fan: E[46], fire_coral_wall_fan: E[46], horn_coral_wall_fan: E[46], bamboo_sapling: E[47],
  sweet_berry_bush: E[48], warped_fungus: E[49], warped_roots: E[4], nether_sprouts: E[50], crimson_fungus: E[49],
  weeping_vines: E[51], weeping_vines_plant: E[7], twisting_vines: E[52], twisting_vines_plant: E[17], crimson_roots: E[4],
  crimson_pressure_plate: E[22], warped_pressure_plate: E[22], crimson_fence_gate: E[31], warped_fence_gate: E[31],
  crimson_button: E[23], warped_button: E[23], crimson_sign: E[17], warped_sign: E[17], crimson_wall_sign: E[19],
  warped_wall_sign: E[19], polished_blackstone_pressure_plate: E[22], polished_blackstone_button: E[23], powder_snow: E[3],
  sculk_vein: E[30], cave_vines: E[7], cave_vines_plant: E[7], spore_blossom: E[53], pink_petals: E[54], wildflowers: E[54],
  leaf_litter: E[55], big_dripleaf: E[56], big_dripleaf_stem: E[57], small_dripleaf: E[4], hanging_roots: E[58],
  frogspawn: E[59], pale_moss_carpet: E[60], pale_hanging_moss: E[61], open_eyeblossom: E[9], closed_eyeblossom: E[9],
  firefly_bush: E[3]
};

/** The blocks set off in their cell by the client by a hash of the position (at most 0.25 across). */
export const SHIFTED_IN_CELL: ReadonlySet<string> = new Set(["mangrove_propagule", "dandelion", "torchflower", "poppy", "blue_orchid", "allium", "azure_bluet", "red_tulip", "orange_tulip", "white_tulip", "pink_tulip", "oxeye_daisy", "cornflower", "wither_rose", "lily_of_the_valley", "bamboo_sapling", "open_eyeblossom", "closed_eyeblossom"]);
