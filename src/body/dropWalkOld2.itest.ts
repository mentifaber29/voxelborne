// Round old2 (docs/phases/old2.md, dropWalk.ts): the walk to a drop of the body's own from the cell beside the drop's. cook.itest's
// walk case under the load of 11 test servers (the line 7f651a3b): the furnace's drop lay 1.49 off the bot, in the cell beside its
// own, mine() had missed it, and the walk to it (GoalNear(the drop's cell, 1)) ended where it began: left lying.
// The drill, the real code path of a drop left lying (cook.ts pickUpDropped, 6l): a furnace's drop laid still 1.49 west of the
// bot standing in its cell's middle (out of the game's pickup reach, in the cell beside), noted as the body's own (noteDropped),
// the reflexes on and no program: picked up within 20 s or not. Both arms in one run, DROP_OLD2_REPS reps each (default 3): the
// line (dropWalkKnobs.into off) and the fix (on). Each rep one MEASURE line.
// Run with: npm run test:file -- --keep src/body/dropWalkOld2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCooking, noteDropped } from "./cook";
import { dropWalkKnobs } from "./dropWalk";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const REPS = Math.max(1, Number(process.env.DROP_OLD2_REPS ?? 3) || 3);
const knobWas = dropWalkKnobs.into;

before(async () => {
  arena = await openArena("DropWalkBot");
});

after(async () => {
  dropWalkKnobs.into = knobWas;
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  forgetCooking(arena.bot);
  await arena.reset();
});

const furnaces = (): Array<{ id: number; position: Vec3 }> =>
  Object.values(arena.bot.entities)
    .filter((e) => e.name === "item" && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === "furnace")
    .map((e) => ({ id: e.id, position: e.position.clone() }));

async function rep(arm: "line" | "fix", n: number): Promise<{ picked: boolean; seconds: number | null; off: number; moved: number }> {
  dropWalkKnobs.into = arm === "fix";
  const o = arena.origin;
  const start = new Vec3(o.x + 0.5, o.y, o.z + 0.5);
  await eventually(() => arena.bot.entity.position.distanceTo(start) < 0.05 && arena.bot.entity.onGround, "the bot in its cell's middle", 10000);
  const at = { x: o.x + 0.5 - 1.49, y: o.y, z: o.z + 0.5 };
  await h.run(`summon minecraft:item ${at.x} ${at.y} ${at.z} {Item:{id:"minecraft:furnace",count:1},PickupDelay:0s,Motion:[0.0d,0.0d,0.0d]}`);
  await eventually(() => furnaces().length === 1, "the furnace's drop at the client", 10000);
  await sleep(1000);
  const drop = furnaces()[0];
  const off = Math.round(Math.abs(drop.position.x - arena.bot.entity.position.x) * 100) / 100;
  assert.equal(inventoryCount(arena.bot, "furnace"), 0, `not taken where it lies (${off} off)`);
  noteDropped(arena.bot, "furnace", drop.position);
  const t0 = Date.now();
  arena.body.reflexes.start();
  const picked = await eventually(() => inventoryCount(arena.bot, "furnace") === 1, "picked up", 20000).then(() => true, () => false);
  const seconds = picked ? Math.round((Date.now() - t0) / 100) / 10 : null;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  const moved = Math.round(arena.bot.entity.position.distanceTo(start) * 100) / 100;
  const r = { picked, seconds, off, moved };
  console.log(`MEASURE dropWalk ${arm} ${n} ${JSON.stringify(r)}`);
  return r;
}

for (const arm of ["line", "fix"] as const) {
  for (let n = 1; n <= REPS; n++) {
    test(`${arm} ${n}: a drop of the body's own 1.49 off in the cell beside: ${arm === "fix" ? "walked into its cell and picked up" : "the line's walk ends where it began"}`, { timeout: 60000 }, async () => {
      const r = await rep(arm, n);
      if (arm === "fix") assert.ok(r.picked, JSON.stringify(r));
    });
  }
}
