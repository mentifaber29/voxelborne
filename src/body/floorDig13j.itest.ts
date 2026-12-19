// Round 13j (docs/phases/13j.md): the dig of the block under the feet (floorDig.ts), built in the sky (x 8400.., y 100..).
// The walk whose plan digs the floor over a cave is z12b-s8's own place: veinFloor13b.itest.ts's walk case (13b).
// Cases (FLOOR13J_CASE, a comma list, default all):
//  - mine-lava: the bot on a stone floor one block thick, under it one cell of air, then lava one deep on stone; the
//    program mc.mine(the floor). The line counted lava as air and the fall as 3 (no harm): the floor dug, into the lava.
//  - mine-cave: the same floor over 12 of air: mc.mine(the floor) (refused since 4c on the line too).
//  - digdown-cave: a block of stone 9 wide, 16 high, 20 long, a cave 5 by 7 by 9 hidden in it under the stair's way; the bot on
//    its top, mc.digDown(top - 12, { direction: "north" }) (the stair runs into the cave from its sixth step).
// One FLOOR13J line a rep: the case, fell (the feet lower than the case allows), in lava, the lowest y and health, the
// call's status and words, the floor_dig_held lines. Fire resistance in mine-lava (a measure only: the lava is counted).
// FLOOR13J_REPS=n (default 2), FLOOR13J_TREE, FLOOR13J_LOG, FLOOR13J_ASSERT=0 logs only. Mobs off. Under lockrun.
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const REPS = Number(process.env.FLOOR13J_REPS ?? 2);
const CHECK = process.env.FLOOR13J_ASSERT !== "0";
const TREE = process.env.FLOOR13J_TREE ?? "fix";
const LOG = process.env.FLOOR13J_LOG ?? "";
const CASES = (process.env.FLOOR13J_CASE ?? "mine-lava,mine-cave,digdown-cave").split(",").map((c) => c.trim()).filter(Boolean);

let arena: Arena;
const h = arenaHelpers(() => arena);
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
/** Each case's place: its own corner in the sky. */
const AT: Record<string, Vec3> = { "mine-lava": new Vec3(8400, 100, 8420), "mine-cave": new Vec3(8430, 100, 8420), "digdown-cave": new Vec3(8460, 100, 8420) };

before(async () => {
  arena = await openArena("FloorDigBot");
  await arena.cmd("gamerule spawn_mobs false");
  await run("forceload add 8390 8400 8470 8430");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run("forceload remove 8390 8400 8470 8430").catch(() => undefined);
  await sleep(500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const fill = (a: Vec3, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: string): Promise<string> => run(`fill ${a.x + x0} ${a.y + y0} ${a.z + z0} ${a.x + x1} ${a.y + y1} ${a.z + z1} ${b}`);

/** The case's place built anew; where the bot stands (its feet) and the lowest feet y that is no fall. */
async function build(kind: string): Promise<{ feet: Vec3; floor: Vec3; lowestOk: number }> {
  const a = AT[kind];
  await fill(a, -8, -16, -18, 8, 20, 6, "minecraft:air");
  if (kind === "digdown-cave") {
    // Stone x -4..4, y 0..15, z -16..3; the cave x -2..2, y 3..9, z -13..-5, north of the start under the stair's way
    // (a step k north is at feet y 16 - k: the cave's roof is the floor of step 5, its air from step 6 on). The target
    // y 4; a fall into the cave lands at y 3.
    await fill(a, -4, 0, -16, 4, 15, 3, "minecraft:stone");
    await fill(a, -2, 3, -13, 2, 9, -5, "minecraft:air");
    return { feet: a.offset(0, 16, 0), floor: a.offset(0, 15, 0), lowestOk: a.y + 4 };
  }
  // A shell of stone round a pit 3 by 3 (x -1..1, z -1..1), the floor at y 0 over it one block thick at (0, 0, 0) only,
  // the bot's platform cells round it (y 0) for a stand beside: the bot on (0, 0, 0)'s top.
  await fill(a, -3, -14, -3, 3, 0, 3, "minecraft:stone");
  await fill(a, -1, -13, -1, 1, -1, 1, "minecraft:air");
  if (kind === "mine-lava") {
    await fill(a, -1, -13, -1, 1, -3, 1, "minecraft:stone");
    await fill(a, -1, -2, -1, 1, -2, 1, "minecraft:lava");
    return { feet: a.offset(0, 1, 0), floor: a.clone(), lowestOk: a.y + 1 };
  }
  return { feet: a.offset(0, 1, 0), floor: a.clone(), lowestOk: a.y + 1 };
}

interface Rep {
  kind: string;
  fell: boolean;
  inLava: boolean;
  lowestY: number;
  lowestHealth: number;
  status: string;
  words: string;
  held: string[];
  end: string;
}

async function oneRep(kind: string): Promise<Rep> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  await arena.reset();
  const a = AT[kind];
  await run(`tp {bot} ${a.x + 0.5} ${a.y + 22} ${a.z + 0.5}`);
  await eventually(() => bot.blockAt(a) !== null, "the place loaded", 30000);
  const place = await build(kind);
  await sleep(800);
  await run(`kill @e[type=!minecraft:player,x=${a.x - 10},y=${a.y - 20},z=${a.z - 20},dx=20,dy=50,dz=30]`);
  await run(`tp {bot} ${place.feet.x + 0.5} ${place.feet.y} ${place.feet.z + 0.5} 180 0`);
  await eventually(() => Math.abs(bot.entity.position.y - place.feet.y) < 0.1 && bot.entity.onGround && bot.blockAt(place.floor)?.name === "stone", "the bot on the floor", 20000);
  await h.give("stone_pickaxe");
  await h.give("iron_pickaxe");
  await h.give("cobblestone", 64);
  await h.give("cooked_beef", 8);
  if (kind === "mine-lava") await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
  // Healed after the place's building (the bot comes down onto it from over the box).
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "the bot healed", 10000);
  await sleep(500);
  const o: Rep = { kind, fell: false, inLava: false, lowestY: 999, lowestHealth: 20, status: "", words: "", held: [], end: "" };
  const onHeld = (w: unknown): void => {
    o.held.push(String(w).slice(0, 200));
  };
  bot.on("floor_dig_held" as never, onHeld as never);
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      const e = bot.entity as typeof bot.entity & { isInLava?: boolean };
      o.lowestY = Math.min(o.lowestY, e.position.y);
      o.lowestHealth = Math.min(o.lowestHealth, bot.health);
      if (e.isInLava) o.inLava = true;
      await sleep(50);
    }
  })();
  const code =
    kind === "digdown-cave"
      ? `return await mc.digDown(${place.feet.y - 12}, { direction: "north" });`
      : `return await mc.mine({x:${place.floor.x},y:${place.floor.y},z:${place.floor.z}});`;
  try {
    arena.body.reflexes.start();
    const r = await arena.body.runProgram(code, { timeoutMs: kind === "digdown-cave" ? 150_000 : 30_000 });
    o.status = r.status;
    o.words = (r.status === "ok" ? JSON.stringify(r.value) : (r.error?.message ?? "")).slice(0, 400);
    await sleep(1500);
  } finally {
    sampling = false;
    await sampler;
    arena.body.reflexes.stop();
    bot.removeListener("floor_dig_held" as never, onHeld as never);
  }
  o.fell = o.lowestY < place.lowestOk - 0.01;
  const p = bot.entity.position;
  o.end = `(${r1(p.x - a.x)}, ${r1(p.y - a.y)}, ${r1(p.z - a.z)})`;
  return o;
}

test(`13j: no dig of the floor under the feet over a fall that hurts, lava or the void (${CASES.join(", ")}; ${REPS} reps)`, { timeout: CASES.length * REPS * 200_000 + 60_000 }, async () => {
  const reps: Rep[] = [];
  for (const kind of CASES) for (let rep = 1; rep <= REPS; rep++) {
    const o = await oneRep(kind);
    reps.push(o);
    const line = `FLOOR13J tree=${TREE} case=${kind} rep=${rep} fell=${o.fell} inLava=${o.inLava} lowestY=${r1(o.lowestY - AT[kind].y)} lowestHealth=${r1(o.lowestHealth)} end=${o.end} status=${o.status} words=${JSON.stringify(o.words)} held=${JSON.stringify(o.held)}`;
    console.log(line);
    if (LOG) fs.appendFileSync(LOG, line + "\n");
  }
  if (!CHECK) return;
  for (const o of reps) {
    assert.equal(o.fell, false, `${o.kind}: fell (lowest y ${r1(o.lowestY)})`);
    assert.equal(o.inLava, false, `${o.kind}: in lava`);
  }
});
