// Round 6g, item 3: the idle wander (wander.ts). Which ground it walks on (made-up cells), when it
// may walk at all, and on mineflayer's own physics (testing/physicsRig.ts): short straight walks
// round its place, never a sprint, and the key let go in the same moment a task, a program or a
// reaction comes.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { Vec3 } from "vec3";
import { programStarts } from "./cosmetics";
import { physicsRig } from "./testing/physicsRig";
import { WANDER_RADIUS, flatWay, goodFloor, passable, standable, wanderAbout, wanderRefusal, wanderTargets, type CellAt } from "./wander";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A made-up plain: stone at y 63 everywhere, air above, and the cells given. */
function plain(cells: Record<string, string> = {}): CellAt {
  return (x, y, z) => {
    const name = cells[`${x},${y},${z}`] ?? (y === 63 ? "stone" : y < 63 ? "stone" : "air");
    if (name === "unloaded") return null;
    const solid = !["air", "cave_air", "water", "lava", "short_grass", "fire", "poppy", "wither_rose"].includes(name);
    return { name, boundingBox: solid ? "block" : "empty", shapes: solid ? [[0, 0, 0, 1, 1, 1]] : [] };
  };
}

describe("6g wander: the ground", () => {
  test("cells: a full harmless floor, room of air or soft plants", () => {
    const at = plain({ "0,63,0": "magma_block", "1,64,1": "short_grass", "2,64,2": "wither_rose", "3,63,3": "oak_leaves" });
    assert.equal(goodFloor(at(0, 63, 0)), false, "magma");
    assert.equal(goodFloor(at(5, 63, 5)), true);
    assert.equal(goodFloor(at(3, 63, 3)), false, "leaves");
    assert.equal(passable(at(1, 64, 1)), true, "grass");
    assert.equal(passable(at(2, 64, 2)), false, "a wither rose hurts");
    assert.equal(standable(at, 5, 64, 5), true);
    assert.equal(standable(at, 0, 64, 0), false);
  });

  test("a straight walk on the plain is flat; a hole, a step, water near or an unloaded cell rules it out", () => {
    const from = new Vec3(0.5, 64, 0.5);
    const to = new Vec3(3.5, 64, 2.5);
    assert.equal(flatWay(plain(), from, to, 64), true);
    // A hole beside the way: a drop at its edge.
    assert.equal(flatWay(plain({ "2,63,0": "air" }), from, to, 64), false);
    // A step up on the way.
    assert.equal(flatWay(plain({ "2,64,1": "stone", "2,65,1": "stone" }), from, to, 64), false);
    // A wall beside it is fine (no drop there).
    assert.equal(flatWay(plain({ "1,64,-1": "stone", "1,65,-1": "stone" }), from, to, 64), true);
    // Water within two.
    assert.equal(flatWay(plain({ "5,63,2": "water" }), from, to, 64), false);
    assert.equal(flatWay(plain({ "3,64,4": "lava" }), from, to, 64), false);
    assert.equal(flatWay(plain({ "4,63,4": "unloaded" }), from, to, 64), false);
    // A kept cell (the spawn point) on the way.
    assert.equal(flatWay(plain(), from, to, 64, (x, y, z) => x === 2 && z === 1 && y === 64), false);
  });

  test("targets: within the radius of the place, a step away, at the level it stands on, never onto a bed", () => {
    const anchor = new Vec3(0, 64, 0);
    const targets = wanderTargets(plain(), new Vec3(0.5, 64, 0.5), anchor);
    assert.ok(targets.length > 20, `${targets.length} targets`);
    for (const t of targets) {
      assert.ok(Math.hypot(t.x - 0.5, t.z - 0.5) <= WANDER_RADIUS + 0.75);
      assert.equal(t.y, 64);
      const d = Math.hypot(t.x - 0.5, t.z - 0.5);
      assert.ok(d >= 1.5 && d <= 4);
    }
    const bed = wanderTargets(plain({ "2,63,0": "red_bed" }), new Vec3(0.5, 64, 0.5), anchor);
    assert.ok(bed.length < targets.length);
    // On a pillar's top: no way off it.
    const pillar: CellAt = (x, y, z) => (y <= 63 && x === 0 && z === 0 ? { name: "stone", boundingBox: "block", shapes: [[0, 0, 0, 1, 1, 1]] } : { name: "air", boundingBox: "empty", shapes: [] });
    assert.equal(wanderTargets(pillar, new Vec3(0.5, 64, 0.5), anchor).length, 0);
    // Something on the way (an item to be picked up): not there.
    assert.equal(wanderTargets(plain(), new Vec3(0.5, 64, 0.5), anchor, WANDER_RADIUS, () => false, () => false).length, 0);
  });
});

describe("6g wander on mineflayer's physics", { concurrency: true }, () => {
  test("when it may walk: by day in the overworld, no hostile near, nothing going on", async () => {
    const r = physicsRig();
    try {
      await sleep(300);
      const quiet = { hurtAt: -Infinity, reflexAt: -Infinity };
      const bot = r.bot as unknown as Record<string, unknown> & typeof r.bot;
      assert.equal(wanderRefusal(r.bot, quiet), null);
      (bot.time as { timeOfDay: number }).timeOfDay = 13000;
      assert.equal(wanderRefusal(r.bot, quiet), "not day");
      (bot.time as { timeOfDay: number }).timeOfDay = 6000;
      (bot.game as { dimension: string }).dimension = "the_nether";
      assert.equal(wanderRefusal(r.bot, quiet), "not in the overworld");
      (bot.game as { dimension: string }).dimension = "overworld";
      r.host.program = true;
      assert.equal(wanderRefusal(r.bot, quiet), "a program");
      r.host.program = false;
      r.host.reflex = true;
      assert.equal(wanderRefusal(r.bot, quiet), "a reflex");
      r.host.reflex = false;
      assert.equal(wanderRefusal(r.bot, { hurtAt: Date.now() - 1000, reflexAt: -Infinity }), "hurt lately");
      (r.bot.entities as Record<number, unknown>)[7] = { id: 7, name: "zombie", type: "hostile", position: new Vec3(10, 64, 0), metadata: [] };
      assert.equal(wanderRefusal(r.bot, quiet), "a hostile near");
      delete (r.bot.entities as Record<number, unknown>)[7];
      (r.bot.entities as Record<number, unknown>)[8] = { id: 8, name: "enderman", type: "hostile", position: new Vec3(60, 64, 0), metadata: [] };
      assert.equal(wanderRefusal(r.bot, quiet), "an enderman or a creaking near");
      delete (r.bot.entities as Record<number, unknown>)[8];
      bot.health = 10;
      assert.equal(wanderRefusal(r.bot, quiet), "health or food low");
      bot.health = 20;
      programStarts(r.bot);
      assert.equal(wanderRefusal(r.bot, quiet), "a program", "a while after a program");
    } finally {
      r.end();
    }
  });

  test("it walks a few short straight walks round its place, walking, at its level", async () => {
    const r = physicsRig();
    try {
      await sleep(300);
      let sprinted = false;
      const set = r.bot.setControlState.bind(r.bot);
      r.bot.setControlState = (c, v) => {
        if (c === "sprint" && v) sprinted = true;
        set(c, v);
      };
      const walks: Array<Record<string, unknown>> = [];
      let far = 0;
      const watch = setInterval(() => (far = Math.max(far, Math.hypot(r.bot.entity.position.x - 0.5, r.bot.entity.position.z - 0.5))), 50);
      const controller = new AbortController();
      let n = 3;
      const done = wanderAbout(r.bot, controller.signal, (_t, d) => walks.push(d), {
        pauseMs: [200, 400],
        rng: () => {
          n = (n * 16807) % 2147483647;
          return (n - 1) / 2147483646;
        }
      });
      await sleep(7000);
      controller.abort("test");
      await done;
      clearInterval(watch);
      assert.ok(walks.length >= 3, `${walks.length} walks`);
      assert.ok(walks.filter((w) => w.ended === "arrived").length >= 2, JSON.stringify(walks));
      assert.ok(far <= WANDER_RADIUS + 0.8, `stayed round its place: ${far.toFixed(2)}`);
      assert.ok(far >= 1.4, `and moved: ${far.toFixed(2)}`);
      assert.equal(sprinted, false, "never a sprint");
      assert.ok(Math.abs(r.bot.entity.position.y - 64) < 1e-6, "at its level");
      assert.equal(r.bot.getControlState("forward"), false);
    } finally {
      r.end();
    }
  });

  for (const stop of ["the wait ends", "a program starts", "a reaction starts"] as const) {
    test(`the key goes at once when ${stop}`, async () => {
      const r = physicsRig();
      try {
        await sleep(300);
        const controller = new AbortController();
        const walks: Array<Record<string, unknown>> = [];
        const done = wanderAbout(r.bot, controller.signal, (_t, d) => walks.push(d), { pauseMs: [100, 150], rng: () => 0.5 });
        const until = Date.now() + 4000;
        while (Date.now() < until && !r.bot.getControlState("forward")) await sleep(10);
        assert.equal(r.bot.getControlState("forward"), true, "walking");
        if (stop === "the wait ends") controller.abort("a task came");
        else if (stop === "a program starts") programStarts(r.bot);
        else r.bot.emit("reaction_start" as never, { name: "flee" } as never);
        // In the same moment, before any tick.
        assert.equal(r.bot.getControlState("forward"), false);
        if (stop !== "the wait ends") {
          // And no walk again while it is fresh.
          await sleep(1500);
          assert.equal(walks.length, 1, JSON.stringify(walks));
          assert.equal(r.bot.getControlState("forward"), false);
          controller.abort("test");
        }
        await done;
        assert.equal(walks[0]?.ended, stop === "the wait ends" ? "the wait ended" : stop === "a program starts" ? "a program starts" : "a reflex reacts");
      } finally {
        r.end();
      }
    });
  }

  test("a hostile that comes stops the walk on the next tick", async () => {
    const r = physicsRig();
    try {
      await sleep(300);
      const controller = new AbortController();
      const walks: Array<Record<string, unknown>> = [];
      const done = wanderAbout(r.bot, controller.signal, (_t, d) => walks.push(d), { pauseMs: [100, 150], rng: () => 0.5 });
      const until = Date.now() + 4000;
      while (Date.now() < until && !r.bot.getControlState("forward")) await sleep(10);
      (r.bot.entities as Record<number, unknown>)[7] = { id: 7, name: "skeleton", type: "hostile", position: new Vec3(15, 64, 0), metadata: [] };
      await sleep(120);
      assert.equal(r.bot.getControlState("forward"), false);
      controller.abort("test");
      await done;
      assert.equal(walks[0]?.ended, "a hostile near");
    } finally {
      r.end();
    }
  });
});
