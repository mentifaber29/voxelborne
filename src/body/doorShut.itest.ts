// door3: a door the walk opened stays open until the bot is through (doorWalk.ts, docs/phases/door3.md). A corridor of stone
// bricks with one oak door in it, as a stronghold's; the walk from several places before it to the far side, and one that ends
// short of it. Counted on the server's own block updates: how often the door opened and shut, and how often it shut before the
// bot had been in its doorway (the flicker). The line (doorWalkKnobs.shutThrough off) against the fix.
// DOOR3_ARMS: line,fix (fix when unset, the suite's). DOOR3_REPS (1). DOOR3_STEPS: each walk's whole timeline.
// Run with: npm run test:file -- src/body/doorShut.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { doorWalkKnobs } from "./doorWalk";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const ARMS = (process.env.DOOR3_ARMS ?? "fix").split(",") as Array<"line" | "fix">;
const REPS = Number(process.env.DOOR3_REPS ?? 1);

let arena: Arena;
const h = arenaHelpers(() => arena);
const DOOR_Z = 4;

before(async () => {
  arena = await openArena("Door3Bot");
});
after(async () => {
  doorWalkKnobs.shutThrough = true;
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});
beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/** A wall of stone bricks from side to side with the door at (0, DOOR_Z), its upper half over it; free floor before and behind. */
async function doorway(facing: string, hinge: string): Promise<void> {
  await h.fill(arena.at(-8, 0, DOOR_Z), arena.at(8, 5, DOOR_Z), "stone_bricks");
  const at = arena.at(0, 0, DOOR_Z);
  await h.run(`setblock ${at.x} ${at.y} ${at.z} minecraft:oak_door[half=lower,facing=${facing},hinge=${hinge},open=false]`);
  await h.run(`setblock ${at.x} ${at.y + 1} ${at.z} minecraft:oak_door[half=upper,facing=${facing},hinge=${hinge},open=false]`);
  await sleep(500);
}

interface Seen {
  opened: number;
  shut: number;
  /** Shut with the bot not in the doorway since it was opened. */
  early: number;
  clicks: number;
  throughMs: number | null;
  lines: string[];
}

/** `walk` with the door watched: the server's updates of both halves, the bot's clicks, when it was in the doorway. */
async function watched(walk: () => Promise<unknown>, afterMs = 1500, onClick?: () => void): Promise<Seen> {
  const bot = arena.bot;
  const door = arena.at(0, 0, DOOR_Z);
  const out: Seen = { opened: 0, shut: 0, early: 0, clicks: 0, throughMs: null, lines: [] };
  const t0 = Date.now();
  let been = false;
  const at = (): string => `z ${(bot.entity.position.z - door.z - 0.5).toFixed(2)} x ${(bot.entity.position.x - door.x - 0.5).toFixed(2)}`;
  const note = (s: string): void => void out.lines.push(`${Date.now() - t0} ${s} (${at()})`);
  const inIt = (): void => {
    const p = bot.entity.position;
    if (Math.floor(p.x) !== door.x || Math.floor(p.z) !== door.z) return;
    if (out.throughMs === null) {
      out.throughMs = Date.now() - t0;
      note("in the doorway");
    }
    been = true;
  };
  const onUpdate = (old: { name?: string; position?: Vec3; getProperties?: () => Record<string, unknown> } | null, now: { name?: string; getProperties?: () => Record<string, unknown> } | null): void => {
    if (old?.name !== "oak_door" || now?.name !== "oak_door") return;
    const was = String(old.getProperties?.().open);
    const is = String(now.getProperties?.().open);
    if (was === is) return;
    const half = now.getProperties?.().half;
    note(`${half} ${is === "true" ? "opened" : "shut"}`);
    if (half !== "lower") return;
    if (is === "true") {
      out.opened++;
      been = false;
    } else {
      out.shut++;
      if (!been) out.early++;
    }
  };
  const click = bot.activateBlock;
  bot.activateBlock = ((block: { name: string; position: Vec3 }, ...rest: unknown[]) => {
    if (block.name === "oak_door") {
      out.clicks++;
      note(`click on the ${block.position.y === door.y ? "lower" : "upper"} half`);
      onClick?.();
    }
    return (click as (...a: unknown[]) => Promise<void>).call(bot, block, ...rest);
  }) as typeof bot.activateBlock;
  bot.on("physicsTick", inIt);
  bot.on("blockUpdate", onUpdate as never);
  try {
    await walk();
    await sleep(afterMs);
  } finally {
    bot.activateBlock = click;
    bot.removeListener("physicsTick", inIt);
    bot.removeListener("blockUpdate", onUpdate as never);
  }
  return out;
}

async function stand(x: number, z: number): Promise<void> {
  const p = arena.at(x, 0, z);
  await h.run(`tp ${arena.bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 0 0`);
  await eventually(() => Math.hypot(arena.bot.entity.position.x - p.x - 0.5, arena.bot.entity.position.z - p.z - 0.5) < 0.3, "at its start", 5_000);
  // The watcher forgets the door of the walk before.
  await sleep(500);
}

const goTo = async (x: number, z: number, range: number): Promise<string> => {
  const g = arena.at(x, 0, z);
  const out = await arena.body.runProgram(`return await mc.goTo({ x: ${g.x}, y: ${g.y}, z: ${g.z} }, { range: ${range}, timeoutMs: 20000 });`, { timeoutMs: 25_000 });
  return out.status;
};

const shutNow = (): boolean => String((arena.bot.blockAt(new Vec3(arena.at(0, 0, DOOR_Z).x, arena.at(0, 0, DOOR_Z).y, arena.at(0, 0, DOOR_Z).z))?.getProperties() as { open?: unknown })?.open) === "false";

/** Where a walk starts (x, z) and the door's facing and hinge: straight on, from the side along the wall, close by. */
const STARTS: Array<[string, number, number, string, string]> = [
  ["straight on from 4", 0, 0, "south", "left"],
  ["straight on from 3", 0, 1, "north", "right"],
  ["straight on from 2", 0, 2, "south", "right"],
  ["aslant from 4 and 3", 3, 0, "south", "left"],
  ["along the wall from 3", 3, 3, "north", "left"],
  ["along the wall from 5", -5, 3, "south", "right"]
];

describe("door3: a door the walk opened is shut behind the bot, not before it", { timeout: 60 * 60 * 1000 }, () => {
  const sums = new Map<string, { walks: number; early: number; opened: number; clicks: number; ms: number[] }>();
  after(() => {
    for (const [arm, s] of sums) console.log(`DOOR3 ${arm}: ${s.walks} walks, the door opened ${s.opened} times, shut before the bot was through ${s.early} times, ${s.clicks} clicks; in the doorway after ${Math.round(s.ms.reduce((a, b) => a + b, 0) / Math.max(1, s.ms.length))} ms on average`);
  });
  for (const [name, x, z, facing, hinge] of STARTS) {
    test(`${name} (the door facing ${facing}, its hinge ${hinge})`, async () => {
      await doorway(facing, hinge);
      for (let rep = 1; rep <= REPS; rep++) {
        for (const arm of ARMS) {
          doorWalkKnobs.shutThrough = arm === "fix";
          await stand(x, z);
          assert.ok(shutNow(), "shut before the walk");
          let status = "";
          const r = await watched(async () => {
            status = await goTo(0, DOOR_Z + 4, 0.5);
          });
          const s = sums.get(arm) ?? { walks: 0, early: 0, opened: 0, clicks: 0, ms: [] };
          sums.set(arm, s);
          s.walks++;
          s.early += r.early;
          s.opened += r.opened;
          s.clicks += r.clicks;
          if (r.throughMs !== null) s.ms.push(r.throughMs);
          console.log(`DOOR3 ${name} ${arm} ${rep}: ${status}, opened ${r.opened}, shut ${r.shut}, early ${r.early}, clicks ${r.clicks}, in the doorway after ${r.throughMs} ms`);
          if (process.env.DOOR3_STEPS || (arm === "fix" && r.early)) for (const l of r.lines) console.log(`DOOR3     ${l}`);
          if (!shutNow()) await h.run(`setblock ${arena.at(0, 0, DOOR_Z).x} ${arena.at(0, 0, DOOR_Z).y} ${arena.at(0, 0, DOOR_Z).z} minecraft:oak_door[half=lower,facing=${facing},hinge=${hinge},open=false]`);
          if (arm !== "fix") continue;
          assert.equal(status, "ok");
          assert.equal(r.early, 0, `not shut before the bot: ${r.lines.join("; ")}`);
          assert.equal(r.opened, 1, "opened once");
          assert.equal(r.shut, 1, "shut behind the bot");
        }
      }
    });
  }

  test("a walk that ends before the door it opened: the door is shut again when the bot stays or goes elsewhere", async () => {
    await doorway("south", "left");
    doorWalkKnobs.shutThrough = true;
    await stand(0, 1);
    // Toward it by the keys, let go at the click: 1.9 before the door and no farther.
    const bot = arena.bot;
    const stays = await watched(
      async () => {
        await bot.look(Math.PI, 0, true);
        bot.setControlState("sneak", true);
        bot.setControlState("forward", true);
        await sleep(2500);
        bot.clearControlStates();
      },
      3000,
      () => bot.clearControlStates()
    );
    console.log(`DOOR3 stays: opened ${stays.opened}, shut ${stays.shut}`);
    for (const l of stays.lines) console.log(`DOOR3     ${l}`);
    assert.deepEqual([stays.opened, stays.shut], [1, 1], stays.lines.join("; "));
    assert.ok(shutNow(), "shut again");
    const leaves = await watched(async () => {
      await goTo(0, DOOR_Z - 1, 0.3);
      await goTo(-5, 0, 0.5);
    }, 1500);
    console.log(`DOOR3 leaves: opened ${leaves.opened}, shut ${leaves.shut}`);
    assert.ok(leaves.opened >= 1 && leaves.shut === leaves.opened, leaves.lines.join("; "));
    assert.ok(shutNow(), "shut again");
  });
});
