// The way to a stronghold under the ocean, measured (phase 4o): the shore tunnel against the dive
// and dig down (with the seal over the hole), in an arena of a sea 30 deep over a sea bed (3 of sand
// on stone), a "portal room" of end_portal_frame blocks 15 under the sea bed, its middle D blocks out
// from a shore. Each way from the same start on the shore's top, the arena rebuilt between: the
// seconds to the first frame within 16 (r3's success), the air stops, the doors, the harm.
// Not a server test (about 20 minutes): run it on one server of the pool with
//   UNDERWATER_SERIES=20,60,120,170 npx tsx --test src/body/underwater.series.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

let arena: Arena;
const O = { x: 9000, y: 40, z: 8200 };
/** The sea bed's top at y 80 (stone 40 to 76, sand 77 to 79... its top block 80 sand), water 81 to 110. */
const BED = 80;
const SURFACE = 110;
const HALF_W = 6;
const LONG = 200;
const at = (dx: number, dy: number, dz: number): Vec3Like => ({ x: O.x + dx, y: O.y + dy, z: O.z + dz });

async function fill(lo: Vec3Like, hi: Vec3Like, block: string): Promise<void> {
  // In slabs of x, under the fill's 32768.
  const step = Math.max(1, Math.floor(32000 / ((hi.y - lo.y + 1) * (hi.z - lo.z + 1))));
  for (let x = lo.x; x <= hi.x; x += step) {
    const out = await arena.cmd(`execute in minecraft:overworld run fill ${x} ${lo.y} ${lo.z} ${Math.min(hi.x, x + step - 1)} ${hi.y} ${hi.z} minecraft:${block}`);
    if (!/Successfully|No blocks/.test(out)) throw new Error(`fill: ${out}`);
  }
}

/** The sea, the sea bed, the shore at x LONG-10 to LONG, the room's frames at shore - D. */
async function build(d: number): Promise<{ frame: Vec3Like; start: Vec3Like }> {
  await arena.cmd(`execute in minecraft:overworld run forceload add ${O.x - 2} ${O.z - HALF_W - 2} ${O.x + LONG + 2} ${O.z + HALF_W + 2}`);
  await fill(at(-1, -1, -HALF_W - 1), at(LONG + 1, 75, HALF_W + 1), "barrier outline");
  await fill(at(0, 0, -HALF_W), at(LONG, BED - O.y - 4, HALF_W), "stone");
  await fill(at(0, BED - O.y - 3, -HALF_W), at(LONG, BED - O.y, HALF_W), "sand");
  await fill(at(0, BED - O.y + 1, -HALF_W), at(LONG - 11, SURFACE - O.y, HALF_W), "water");
  // The shore: stone up to the surface's height, its top at 110 (stand at 111).
  await fill(at(LONG - 10, BED - O.y + 1, -HALF_W), at(LONG, SURFACE - O.y, HALF_W), "stone");
  await fill(at(0, SURFACE - O.y + 1, -HALF_W), at(LONG, 74, HALF_W), "air");
  await arena.cmd(`execute in minecraft:overworld run kill @e[type=!minecraft:player,x=${O.x},y=${O.y},z=${O.z - HALF_W},dx=${LONG},dy=80,dz=${2 * HALF_W}]`);
  // The room: a ring of frames around air, 15 under the sea bed, its middle d out from the shore.
  const cx = LONG - 11 - d;
  const fy = BED - 15 - O.y;
  await fill(at(cx - 3, fy, -3), at(cx + 3, fy + 4, 3), "stone_bricks");
  await fill(at(cx - 2, fy + 1, -2), at(cx + 2, fy + 3, 2), "air");
  for (const [dx, dz] of [[-1, -2], [0, -2], [1, -2], [-1, 2], [0, 2], [1, 2], [-2, -1], [-2, 0], [-2, 1], [2, -1], [2, 0], [2, 1]]) {
    await arena.cmd(`execute in minecraft:overworld run setblock ${O.x + cx + dx} ${O.y + fy + 1} ${O.z + dz} minecraft:end_portal_frame`);
  }
  return { frame: at(cx, fy + 1, -2), start: { x: O.x + LONG - 3 + 0.5, y: SURFACE + 1, z: O.z + 0.5 } };
}

before(async () => {
  arena = await openArena("SeaBedBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.close();
});

const distances = (process.env.UNDERWATER_SERIES ?? "20,60,120,170").split(",").map(Number);
const ways = (process.env.UNDERWATER_WAYS ?? "dive,tunnel").split(",");

for (const d of distances) {
  for (const way of ways) {
    test(`the room ${d} out from the shore, 15 under a sea bed 30 under water: ${way}`, async (t) => {
      const bot = arena.bot;
      await arena.reset();
      const { frame, start } = await build(d);
      for (const [item, n] of [["iron_pickaxe", 1], ["stone_pickaxe", 2], ["iron_axe", 1], ["oak_door", 3], ["cooked_beef", 32], ["cobblestone", 64]] as const) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
      for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
      await arena.cmd(`execute in minecraft:overworld run tp {bot} ${start.x} ${start.y} ${start.z}`);
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline && !(Math.abs(bot.entity.position.x - start.x) < 0.5 && bot.entity.onGround)) await sleep(100);
      await sleep(1500);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const t0 = Date.now();
      let within16 = 0;
      let leastAir = 20;
      const healthBefore = bot.health;
      let leastHealth = bot.health;
      let watching = true;
      const target = new Vec3(frame.x, frame.y, frame.z);
      const watch = (async () => {
        while (watching) {
          leastAir = Math.min(leastAir, bot.oxygenLevel ?? 20);
          leastHealth = Math.min(leastHealth, bot.health);
          if (!within16 && bot.entity.position.distanceTo(target) <= 16) within16 = Date.now() - t0;
          await sleep(250);
        }
      })();
      const code = `return await mc.goTo(${JSON.stringify({ x: frame.x + 0.5, y: frame.y + 1, z: frame.z + 2.5 })}, { underWater: ${JSON.stringify(way)}, range: 3, timeoutMs: 1200000 });`;
      const results: string[] = [];
      for (let attempt = 0; attempt < 6 && !within16; attempt++) {
        await arena.body.reflexes.settled();
        const r = (await arena.body.runProgram(code, { timeoutMs: 1300000 })) as unknown as { status: string; value?: unknown; error?: unknown };
        results.push(`${r.status} ${JSON.stringify(r.value ?? r.error).slice(0, 400)}`);
        if (r.status === "error" && !/interrupted/.test(JSON.stringify(r.error))) {
          if (attempt >= 2) break;
        }
        await sleep(500);
      }
      watching = false;
      await watch;
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const reflexes = arena.body.events.since(cursor).filter((e) => e.type === "reflex").map((e) => `${e.name}: ${e.detail.slice(0, 80)}`);
      const all = results.join(" ");
      const line = {
        d,
        way,
        reached: within16 > 0,
        seconds: within16 > 0 ? Math.round(within16 / 1000) : null,
        doorBreaths: (all.match(/air from a door/g)?.length ?? 0) + reflexes.filter((r) => /air from a door/.test(r)).length,
        surfacings: reflexes.filter((r) => /swam up/.test(r)).length,
        leastAir,
        healthLost: Math.round((healthBefore - leastHealth) * 10) / 10,
        died: arena.body.events.since(cursor).some((e) => e.type === "death"),
        results: results.map((r) => r.slice(0, 240)),
        reflexes: reflexes.slice(0, 6)
      };
      t.diagnostic(`SEABED ${JSON.stringify(line)}`);
      assert.ok(line.results.length > 0);
    });
  }
}
