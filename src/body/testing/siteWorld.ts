// A site fixture (fixtures/sites/*.json.gz) as the client's world in memory (7g): prismarine-world's WorldSync over
// prismarine-chunk columns, as mineflayer holds it, the fixture's box in its chunks and the rest of them filled by a
// rule; and a bot over it with what the perception and the searches read (no server, no physics).
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { SiteFixture } from "./fixtures/dumpSite";

/* eslint-disable @typescript-eslint/no-require-imports */
const registry = require("prismarine-registry")("1.21.11");
const ChunkFor = require("prismarine-chunk")(registry);
const WorldFor = require("prismarine-world")(registry);
const BlockFor = require("prismarine-block")(registry);
/* eslint-enable @typescript-eslint/no-require-imports */

export const siteRegistry = registry as Bot["registry"];

export type SiteWorld = Bot["world"] & {
  setColumn(x: number, z: number, column: unknown): void;
  setBlockStateId(p: Vec3, stateId: number): void;
};

const MIN_Y = -64;
const HEIGHT = 384;

/**
 * The chunks the fixture's box touches, `margin` chunks more round it; cells outside the box by `outside` (a state
 * string like the fixture's: "minecraft:water[level=0]"). Sections the box does not reach of a single state each,
 * as the server sends them, when `outside` gives every cell of the section the same state (it is asked at the
 * section's corners and middle; give a rule that depends on y alone).
 */
export function siteWorld(fixture: SiteFixture, outside: (x: number, y: number, z: number) => string, margin = 0): SiteWorld {
  const K = fixture.kept;
  const W = K.x1 - K.x0 + 1;
  const D = K.z1 - K.z0 + 1;
  const states = fixture.palette.map((s) => BlockFor.fromString(s, 0).stateId as number);
  const cells = new Int32Array(W * (K.y1 - K.y0 + 1) * D).fill(-1);
  for (const [y, z, runs] of fixture.rows) for (const [dx, length, i] of runs) for (let k = 0; k < length; k++) cells[((y - K.y0) * D + (z - K.z0)) * W + dx + k] = states[i];
  const stateOf = new Map<string, number>();
  const outsideState = (x: number, y: number, z: number): number => {
    const s = outside(x, y, z);
    let id = stateOf.get(s);
    if (id === undefined) {
      id = BlockFor.fromString(s, 0).stateId as number;
      stateOf.set(s, id);
    }
    return id;
  };
  const at = (x: number, y: number, z: number): number => {
    if (x >= K.x0 && x <= K.x1 && y >= K.y0 && y <= K.y1 && z >= K.z0 && z <= K.z1) {
      const s = cells[((y - K.y0) * D + (z - K.z0)) * W + (x - K.x0)];
      if (s >= 0) return s;
    }
    return outsideState(x, y, z);
  };
  const world = new WorldFor(null).sync as SiteWorld;
  const Section = ChunkFor.section;
  for (let cx = Math.floor(K.x0 / 16) - margin; cx <= Math.floor(K.x1 / 16) + margin; cx++) {
    for (let cz = Math.floor(K.z0 / 16) - margin; cz <= Math.floor(K.z1 / 16) + margin; cz++) {
      const column = new ChunkFor({ minY: MIN_Y, worldHeight: HEIGHT });
      for (let iy = 0; iy < HEIGHT >> 4; iy++) {
        const by = MIN_Y + iy * 16;
        const reached = by + 15 >= K.y0 && by <= K.y1 && cx * 16 + 15 >= K.x0 && cx * 16 <= K.x1 && cz * 16 + 15 >= K.z0 && cz * 16 <= K.z1;
        if (!reached) {
          const probe = [outsideState(cx * 16, by, cz * 16), outsideState(cx * 16 + 15, by + 15, cz * 16 + 15), outsideState(cx * 16 + 8, by + 8, cz * 16 + 8)];
          if (probe[0] === probe[1] && probe[1] === probe[2]) {
            column.sections[iy] = new Section({ singleValue: probe[0], noSizePrefix: true, maxBitsPerBlock: column.maxBitsPerBlock });
            continue;
          }
        }
        const p = new Vec3(0, 0, 0);
        for (let y = by; y < by + 16; y++) for (let z = cz * 16; z < cz * 16 + 16; z++) for (let x = cx * 16; x < cx * 16 + 16; x++) {
          const s = at(x, y, z);
          if (s !== 0) column.setBlockStateId(p.set(x & 15, y, z & 15), s);
        }
      }
      world.setColumn(cx, cz, column);
    }
  }
  return world;
}

/** A bot in the world, the feet at `at`: what perception, sight and the block search read of it. */
export function siteBot(world: SiteWorld, at: Vec3): Bot {
  return {
    world,
    registry,
    version: "1.21.11",
    entity: { position: at.clone(), eyeHeight: 1.62, yaw: 0, pitch: 0 },
    game: { dimension: "minecraft:overworld", serverViewDistance: 10, minY: MIN_Y, height: HEIGHT },
    settings: { viewDistance: "far" },
    blockAt: (p: Vec3) => world.getBlock(p),
    findBlocks: () => [],
    on: () => undefined,
    inventory: { slots: [], items: () => [] }
  } as unknown as Bot;
}
