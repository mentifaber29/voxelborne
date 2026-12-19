// Server tests of round 6y (findBlocks.ts): the block search over the whole sphere of maxDistance. Until 6y it walked
// the chunk sections by mineflayer's octahedron, which leaves out the sections diagonal to the bot's: a respawn
// anchor 1.7 off across a chunk corner was not found within 4 (6u). The arena's centre (8200, 200, 8200) lies 8 from
// the chunk corner (8192, 8192); mineflayer's own search, kept beside the body's as bot.mineflayerFindBlocks, shows
// that each test's block is one it misses.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 6y -- npx tsx --test --test-concurrency=1 src/body/findBlocks.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const mc = () => arena.body.api();
const id = (name: string): number => arena.bot.registry.blocksByName[name].id;
const key = (p: Vec3Like | null | undefined): string | null => (p ? `${p.x},${p.y},${p.z}` : null);
const mineflayers = (options: object): Vec3[] => (arena.bot as unknown as { mineflayerFindBlocks: (o: object) => Vec3[] }).mineflayerFindBlocks(options);

/** The chunk corner west and north of the arena's centre: x and z 8192. */
const CORNER = { x: 8192, z: 8192 };

/** The bot's feet in the cell (8191, 200, 8191), in chunk (511, 511), one step from the corner. */
async function standAtTheCorner(): Promise<void> {
  const y = arena.origin.y;
  await h.run(`tp {bot} ${CORNER.x - 0.5} ${y} ${CORNER.z - 0.5}`);
  await eventually(() => {
    const p = arena.bot.entity.position;
    return Math.abs(p.x - (CORNER.x - 0.5)) < 0.05 && Math.abs(p.z - (CORNER.z - 0.5)) < 0.05 && arena.bot.entity.onGround;
  }, "the bot at the corner", 8000);
  await sleep(300);
}

before(async () => {
  arena = await openArena("SearchTestBot");
});

after(async () => {
  setPerception(arena.bot, OPEN);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  setPerception(arena.bot, OPEN);
  await arena.reset();
});

describe("the block search over the sphere (6y)", () => {
  test("a respawn anchor 1.7 off and a gold block 3.2 off across a chunk corner: found within 2, 3 and 4 by bot.findBlock, bot.findBlocks and mc.findBlocks (open and vanilla)", { timeout: 60000 }, async () => {
    await standAtTheCorner();
    const y = arena.origin.y;
    const anchor = { x: CORNER.x, y: y + 1, z: CORNER.z }; // chunk (512, 512), one up: 6u's case
    const gold = { x: CORNER.x + 2, y, z: CORNER.z }; // chunk (512, 512), at the feet's height, not behind the anchor
    await h.setBlock(anchor, "respawn_anchor");
    await h.setBlock(gold, "gold_block");
    const feet = arena.bot.entity.position.floored();
    assert.deepEqual(key(feet), `${CORNER.x - 1},${y},${CORNER.z - 1}`);

    // Mineflayer's own walk does not see them (the reason for 6y).
    assert.deepEqual(mineflayers({ matching: id("respawn_anchor"), maxDistance: 4 }), [], "mineflayer's octahedron: the anchor missed");
    assert.deepEqual(mineflayers({ matching: id("gold_block"), maxDistance: 4 }), [], "mineflayer's octahedron: the gold missed");

    for (const range of [2, 3, 4]) {
      assert.equal(key(arena.bot.findBlock({ matching: id("respawn_anchor"), maxDistance: range })?.position), key(anchor), `bot.findBlock within ${range}`);
    }
    assert.equal(arena.bot.findBlock({ matching: id("gold_block"), maxDistance: 3 }), null, "the gold 3.2 off: beyond 3");
    assert.equal(key(arena.bot.findBlock({ matching: id("gold_block"), maxDistance: 4 })?.position), key(gold));
    assert.deepEqual(
      arena.bot.findBlocks({ matching: [id("gold_block"), id("respawn_anchor")], maxDistance: 4, count: 5 }).map(key),
      [key(anchor), key(gold)],
      "both, the nearer first"
    );

    for (const profile of [OPEN, VANILLA]) {
      setPerception(arena.bot, profile);
      const found = mc().findBlocks("respawn_anchor", { maxDistance: 4 });
      assert.deepEqual(found.map((b) => key(b.position)), [key(anchor)], `mc.findBlocks, ${profile.mode}`);
      const both = mc().findBlocks("*_block", { maxDistance: 4 });
      assert.deepEqual(both.map((b) => key(b.position)), [key(gold)], `mc.findBlocks("*_block"), ${profile.mode}`);
    }
  });

  test("a block 29 off down the diagonal (across sections in x, y and z), outside the arena: found within 32, as mineflayer's walk does not", { timeout: 60000 }, async () => {
    const y = arena.origin.y;
    // The feet at (8192, 200, 8192) in section (512, 12, 512); the block in section (510, 11, 510).
    await h.run(`tp {bot} ${CORNER.x + 0.5} ${y} ${CORNER.z + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (CORNER.x + 0.5)) < 0.05 && arena.bot.entity.onGround, "the bot at (8192, 200, 8192)", 8000);
    const far = { x: CORNER.x - 18, y: y - 14, z: CORNER.z - 18 };
    try {
      await h.setBlock(far, "emerald_block");
      assert.deepEqual(mineflayers({ matching: id("emerald_block"), maxDistance: 32 }), [], "mineflayer's octahedron: missed");
      assert.equal(key(arena.bot.findBlock({ matching: id("emerald_block"), maxDistance: 32 })?.position), key(far));
      assert.equal(arena.bot.findBlock({ matching: id("emerald_block"), maxDistance: 29 }), null, "29.05 off: beyond 29");
      setPerception(arena.bot, OPEN);
      assert.deepEqual(mc().findBlocks("emerald_block", { maxDistance: 32 }).map((b) => key(b.position)), [key(far)], "mc.findBlocks, open");
    } finally {
      await h.run(`setblock ${far.x} ${far.y} ${far.z} minecraft:air`);
    }
  });
});
