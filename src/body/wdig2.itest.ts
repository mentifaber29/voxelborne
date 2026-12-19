// Round wdig2 on the server (docs/phases/wdig2.md): mc.digDown refused at its start for water beside the stair walks to the
// nearest dry spot in sight within 32 blocks and digs from there (drySpot.ts). stone1b's run 3 (0.9 and 1.4 min): two digs
// refused "every direction is blocked here: north: water at ...", no block carried to fill with; then stone taken at a shore.
// The arena's floor made 14 deep of stone (its barrier floor under the arena replaced), a pond 2 deep over its west part with
// an island of one block the bot stands on, no block carried; the vanilla profile. Cases (WDIG2_CASES, all by default), each on
// both arms (WDIG2_ARMS, default "line,fix": drySpotKnobs.on off and on):
//  - "pond": the pond from x -12 to 2: dry stone from x 3 east. Line: refused. Fix: walked to (6, 0, 0) and dug 10 down there.
//  - "sea": water over the whole floor but the island: refused on both; the fix's words: no dry ground in sight.
// Run with: npm run test:file -- src/body/wdig2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { digDown } from "./descend";
import { ActionError } from "./errors";
import { drySpotKnobs } from "./drySpot";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually } from "./testing/helpers";

const CASES = (process.env.WDIG2_CASES ?? "pond,sea").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.WDIG2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const cell = (dx: number, dy: number, dz: number): string => {
  const p = arena.at(dx, dy, dz);
  return `${p.x} ${p.y} ${p.z}`;
};
const vec = (dx: number, dy: number, dz: number): Vec3 => {
  const p = arena.at(dx, dy, dz);
  return new Vec3(p.x, p.y, p.z);
};

before(async () => {
  arena = await openArena("Wdig2Bot");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set day");
});

after(async () => {
  drySpotKnobs.on = true;
  setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

async function build(pondTo: number): Promise<void> {
  await ow(`fill ${cell(-12, -14, -12)} ${cell(12, -1, 12)} minecraft:stone`);
  await ow(`fill ${cell(-12, -2, -12)} ${cell(pondTo, -1, 12)} minecraft:water`);
  await ow(`setblock ${cell(0, -1, 0)} minecraft:stone`);
  await ow(`setblock ${cell(0, -2, 0)} minecraft:stone`);
  await eventually(() => arena.bot.blockAt(vec(1, -1, 0))?.name === "water" && arena.bot.blockAt(vec(0, -1, 0))?.name === "stone", "the pond", 8000);
  const o = arena.at(0, 0, 0);
  await ow(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} -90 20`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(o.x + 0.5, o.y, o.z + 0.5)) < 0.3 && arena.bot.entity.onGround, "the bot on its island", 8000);
}

async function dig(t: { diagnostic: (s: string) => void }, arm: string) {
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:stone_pickaxe");
  await eventually(() => arena.bot.inventory.slots[36]?.name === "stone_pickaxe", "the pickaxe", 8000);
  arena.bot.setQuickBarSlot(0);
  setPerception(arena.bot, VANILLA);
  const target = arena.at(0, -10, 0).y;
  const t0 = Date.now();
  let seen: Record<string, unknown>;
  try {
    const r = await digDown(arena.body.context(new AbortController().signal), target, { maxSteps: 30 });
    const p = r.position;
    seen = { arm, seconds: (Date.now() - t0) / 1000, reached: r.reached, steps: r.steps, at: { x: p.x - arena.at(0, 0, 0).x, y: p.y - arena.at(0, 0, 0).y, z: p.z - arena.at(0, 0, 0).z }, dry: r.dry, stopped: r.stoppedBecause };
  } catch (error) {
    seen = { arm, error: error instanceof ActionError ? `${error.code}: ${error.message}` : String(error) };
  }
  t.diagnostic(JSON.stringify(seen));
  setPerception(arena.bot, OPEN);
  return seen;
}

for (const arm of ARMS) {
  describe(`wdig2: digDown walks to dry ground (${arm} arm)`, () => {
    const fix = arm === "fix";
    beforeEach(() => {
      drySpotKnobs.on = fix;
    });
    if (CASES.includes("pond")) {
      test(`pond: on an island, dry stone 3 east of the shore (${arm})`, { timeout: 180_000 }, async (t) => {
        await build(2);
        const seen = await dig(t, arm);
        if (fix) {
          assert.equal(seen.reached, true, JSON.stringify(seen));
          assert.match(String(seen.dry), /^water beside the stair at .*: walked 6 blocks to dry ground at .* \(no water within 3 blocks\) and dug from there$/);
        } else {
          assert.equal(seen.steps, 0);
          assert.match(String(seen.stopped), /^every direction is blocked here: .*water at/);
        }
      });
    }
    if (CASES.includes("sea")) {
      test(`sea: water over the whole floor but the island (${arm})`, { timeout: 120_000 }, async (t) => {
        await build(12);
        const seen = await dig(t, arm);
        assert.equal(seen.steps, 0);
        assert.match(String(seen.stopped), /^every direction is blocked here/);
        if (fix) assert.match(String(seen.stopped), /no dry ground in sight within 64 blocks/);
      });
    }
  });
}
