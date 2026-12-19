// w16: a door is a way (doorWalk.ts), on a server: a wall of planks across the arena with one door in it. A walk to
// the far side goes through the door: no plank dug, the door still there and shut again behind the bot (before
// w16 the same walk dug two planks). Needs a running server (npm run server:up); MC_SERVER picks one.
//   npx tsx tools/coordinator/lockrun.ts <server> doors -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/doorWalk.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, sleep } from "./testing/helpers";
import { doorNodeKnobs } from "./doorWalk";

let arena: Arena;
const h = arenaHelpers(() => arena);
const WALL_Z = 3;

before(async () => {
  arena = await openArena("DoorBot");
});
after(async () => {
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/** A wall of planks from side to side and floor to roof, 3 south of the bot, with `opening` in it at x = 2. */
async function wall(opening: "door" | "gate"): Promise<void> {
  const lo = arena.at(-12, 0, WALL_Z);
  const hi = arena.at(12, 8, WALL_Z);
  await h.fill(lo, hi, "oak_planks");
  const at = arena.at(2, 0, WALL_Z);
  if (opening === "door") {
    await h.run(`setblock ${at.x} ${at.y} ${at.z} minecraft:birch_door[half=lower,facing=south,hinge=left,open=false]`);
    await h.run(`setblock ${at.x} ${at.y + 1} ${at.z} minecraft:birch_door[half=upper,facing=south,hinge=left,open=false]`);
  } else {
    await h.run(`setblock ${at.x} ${at.y} ${at.z} minecraft:birch_fence_gate[facing=south,open=false]`);
    await h.run(`setblock ${at.x} ${at.y + 1} ${at.z} minecraft:air`);
  }
  await sleep(600);
}

function planksLeft(): number {
  let n = 0;
  for (let dx = -12; dx <= 12; dx++) for (let dy = 0; dy <= 8; dy++) if (h.nameAt(arena.at(dx, dy, WALL_Z)) === "oak_planks") n += 1;
  return n;
}

const propsAt = (dx: number, dy: number): Record<string, unknown> => {
  const p = arena.at(dx, dy, WALL_Z);
  const b = arena.bot.blockAt(new (arena.bot.entity.position.constructor as new (x: number, y: number, z: number) => never)(p.x, p.y, p.z));
  return (b?.getProperties() as Record<string, unknown>) ?? {};
};

for (const opening of ["door", "gate"] as const) {
  test(`a walk to the far side of a wall goes through its ${opening}: nothing dug, the ${opening} opened and shut again`, async (t) => {
    await wall(opening);
    const before = planksLeft();
    const goal = arena.at(-4, 0, WALL_Z + 5);
    const out = await arena.body.runProgram(`return await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 1, timeoutMs: 40000 });`, { timeoutMs: 45_000 });
    await sleep(1500);
    const p = arena.bot.entity.position;
    t.diagnostic(`${JSON.stringify(out).slice(0, 200)}; planks ${before} -> ${planksLeft()}; ${opening} now ${h.nameAt(arena.at(2, 0, WALL_Z))} ${JSON.stringify(propsAt(2, 0))}; at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
    assert.equal(out.status, "ok");
    assert.ok(p.z > arena.at(0, 0, WALL_Z).z + 1, "on the far side");
    assert.equal(planksLeft(), before, "no plank of the wall was dug");
    assert.match(h.nameAt(arena.at(2, 0, WALL_Z)) ?? "", opening === "door" ? /^birch_door$/ : /^birch_fence_gate$/, `the ${opening} stands`);
    assert.equal(String(propsAt(2, 0).open), "false", `the ${opening} is shut again behind the bot`);
  });
}

// w24 (the owner, 2026-11-30: "he doesn't know trapdoors ... wants to jump onto it and is stuck in a loop"): an
// open trapdoor before a step up. The plan took it for a block to jump onto; it is a plate at the side of its cell.
test("a step up with an open trapdoor standing before it: the walk goes up beside it, and the trapdoor stands as it stood", async (t) => {
  // A ledge one high across the arena, 4 south of the bot; the trapdoor on the floor right before it, open, its plate against the ledge.
  await h.fill(arena.at(-12, 0, 4), arena.at(12, 0, 8), "stone");
  const at = arena.at(0, 0, 3);
  await h.run(`setblock ${at.x} ${at.y} ${at.z} minecraft:birch_trapdoor[facing=north,half=bottom,open=true]`);
  await sleep(600);
  const goal = arena.at(0, 1, 6);
  const began = Date.now();
  const out = await arena.body.runProgram(`try { return await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 0, timeoutMs: 30000 }); } catch (e) { return "error: " + e.message; }`, { timeoutMs: 40_000 });
  const ms = Date.now() - began;
  const p = arena.bot.entity.position;
  t.diagnostic(`${ms} ms: ${JSON.stringify(out.value).slice(0, 140)}; at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}); the trapdoor ${h.nameAt(at)}`);
  assert.ok(Math.abs(p.x - (goal.x + 0.5)) < 1 && Math.abs(p.z - (goal.z + 0.5)) < 1 && Math.abs(p.y - goal.y) < 0.2, "on the ledge at its goal");
  assert.ok(ms < 12_000, `no jumping at the trapdoor (${ms} ms)`);
  assert.equal(h.nameAt(at), "birch_trapdoor");
});

// The net mender's hut of the village, 2026-11-30: its door one step above the ground before it. MrBob stood before
// it, a block below the threshold, every walk into the hut "no progress for 12 s".
for (const open of [false, true]) {
  test(`a door one step above the ground before it, ${open ? "standing open" : "shut"}: the walk steps up through it`, async (t) => {
    // The floor behind the wall is one higher than the ground before it; the door stands on that floor.
    await h.fill(arena.at(-12, 0, WALL_Z), arena.at(12, 0, 8), "oak_planks");
    await h.fill(arena.at(-12, 1, WALL_Z), arena.at(12, 8, WALL_Z), "oak_planks");
    const at = arena.at(2, 1, WALL_Z);
    await h.run(`setblock ${at.x} ${at.y} ${at.z} minecraft:birch_door[half=lower,facing=south,hinge=left,open=${open}]`);
    await h.run(`setblock ${at.x} ${at.y + 1} ${at.z} minecraft:birch_door[half=upper,facing=south,hinge=left,open=${open}]`);
    await sleep(600);
    const goal = arena.at(2, 1, WALL_Z + 3);
    const began = Date.now();
    const out = await arena.body.runProgram(`try { return await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 1, timeoutMs: 30000 }); } catch (e) { return "error: " + e.message; }`, { timeoutMs: 40_000 });
    const p = arena.bot.entity.position;
    let planks = 0;
    for (let dx = -12; dx <= 12; dx++) for (let dy = 1; dy <= 8; dy++) if (h.nameAt(arena.at(dx, dy, WALL_Z)) === "oak_planks") planks += 1;
    t.diagnostic(`${Date.now() - began} ms: ${JSON.stringify(out.value).slice(0, 160)}; at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}); planks of the wall ${planks} of ${25 * 8 - 2}; the door ${h.nameAt(at)}`);
    assert.ok(p.z > arena.at(0, 0, WALL_Z).z + 1, "through the door, on the floor behind it");
    assert.equal(planks, 25 * 8 - 2, "no plank dug");
    assert.equal(h.nameAt(at), "birch_door");
  });
}

// merge-build (docs/phases/merge-build.md): the same door, standing open when the plan is made. The test above did not
// hold that: the bot still remembered the door of the test before it as opened by itself and shut it before the walk.
// Here the door is set open again until the bot leaves it open. The line (doorNodeKnobs.plain off: the plugin's node on
// the door's plate) is measured and printed, the fix must walk through. The same for an open door on the ground's own
// level (step 0), whose node the fix moves too.
for (const [step, plain] of [[1, false], [1, true], [1, true], [0, false], [0, true]] as const) {
  const where = step === 1 ? "one step above the ground before it" : "on the ground's level";
  test(`merge-build: a door ${where}, open when the plan is made, ${plain ? "its node in the middle of its cell: the walk goes through it" : "the plugin's node on its plate (the line): measured"}`, async (t) => {
    if (step === 1) await h.fill(arena.at(-12, 0, WALL_Z), arena.at(12, 0, 8), "oak_planks");
    await h.fill(arena.at(-12, step, WALL_Z), arena.at(12, 8, WALL_Z), "oak_planks");
    const at = arena.at(2, step, WALL_Z);
    const setOpen = async (): Promise<void> => {
      await h.run(`setblock ${at.x} ${at.y} ${at.z} minecraft:birch_door[half=lower,facing=south,hinge=left,open=true]`);
      await h.run(`setblock ${at.x} ${at.y + 1} ${at.z} minecraft:birch_door[half=upper,facing=south,hinge=left,open=true]`);
    };
    await setOpen();
    // Open for a second on end, as the bot's world has it: a click of the bot's own on it is over by then.
    let openFor = 0;
    for (let i = 0; i < 40 && openFor < 5; i++) {
      await sleep(200);
      if (propsAt(2, step).open === true) openFor += 1;
      else {
        openFor = 0;
        await setOpen();
      }
    }
    assert.ok(openFor >= 5, "the door stands open before the walk");
    const goal = arena.at(2, step, WALL_Z + 3);
    const began = Date.now();
    const was = doorNodeKnobs.plain;
    doorNodeKnobs.plain = plain;
    let out;
    try {
      out = await arena.body.runProgram(`try { return await mc.goTo({ x: ${goal.x}, y: ${goal.y}, z: ${goal.z} }, { range: 1, timeoutMs: 30000 }); } catch (e) { return "error: " + e.message; }`, { timeoutMs: 40_000 });
    } finally {
      doorNodeKnobs.plain = was;
    }
    const p = arena.bot.entity.position;
    const wallPlanks = 25 * (9 - step) - 2;
    let planks = 0;
    for (let dx = -12; dx <= 12; dx++) for (let dy = step; dy <= 8; dy++) if (h.nameAt(arena.at(dx, dy, WALL_Z)) === "oak_planks") planks += 1;
    const through = p.z > arena.at(0, 0, WALL_Z).z + 1;
    t.diagnostic(`${plain ? "fix" : "line"}, step ${step}: ${through ? "through" : "not through"} after ${Date.now() - began} ms: ${JSON.stringify(out.value).slice(0, 160)}; at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}); planks of the wall ${planks} of ${wallPlanks}; the door ${h.nameAt(at)}, open ${String(propsAt(2, step).open)}`);
    assert.equal(planks, wallPlanks, "no plank dug");
    assert.equal(h.nameAt(at), "birch_door");
    if (!plain) return;
    assert.ok(through, "through the door, on the floor behind it");
    assert.equal(propsAt(2, step).open, true, "a door found open stays open");
  });
}
