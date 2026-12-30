// Round creep1 on the server (docs/phases/creep1.md): mc.findStronghold beside a creeper, in the stronghold of the tests' seed at
// (-12880, -6528) (stronghold14x.itest.ts's, its copy kept and laid again before each arm: strongholdCopy.ts). The bot stands in a doorway
// where one of its runs stood stuck, a creeper that does not move 4.2 off behind the wall, the reflexes off: 30 s of the search.
//   line: creeperWayKnobs.stepCost 40 (12e's): no move within 7 blocks of it.  fix: 10.
// Counted: the walks that "found no move", and how far the bot came. CREEP1_ARMS (line,fix), CREEP1_REPS (1), CREEP1_S (30).
// CREEP1_CASES (beside): three more measure what 12e's rule was for (an arm that went back to one creeper 77 times), the reflexes on: the
// reactions begun, the lowest health, the deaths; nothing asserted there but no death. "lurk": a live creeper behind the next door on the
// way. "meet": a live one in the crossing before the doorway, in sight. "still": the same, one that does not move (it never comes, so it
// is there at every walk).
// Run with: npm run test:file -- src/body/creep1.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { OPEN, VANILLA, setPerception } from "./perception";
import { creeperWayKnobs, forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";
import { forgetStrongholdSightings } from "./strongholdSight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { STORE_SHIFT, keep, restore, stored, type StrongholdCopy } from "./testing/strongholdCopy";

const ARMS = (process.env.CREEP1_ARMS ?? "line,fix").split(",");
const REPS = Number(process.env.CREEP1_REPS ?? 1);
type CaseName = "beside" | "lurk" | "meet" | "still";
const CASES = (process.env.CREEP1_CASES ?? "beside").split(",") as CaseName[];
const SECONDS = Number(process.env.CREEP1_S ?? 30);
const CORNER = { x: -12880, z: -6528 };
/** stronghold14x.itest.ts's box and column (the store is one for both). */
const COPY: StrongholdCopy = {
  corner: CORNER,
  box: { x0: -12990, x1: -12817, y0: 18, y1: 52, z0: -6582, z1: -6454 },
  column: { x0: -12896, x1: -12856, y0: -64, y1: 66, z0: -6546, z1: -6494 },
  shift: STORE_SHIFT
};
/** The doorway's middle (its door gone, as the run had dug it), and the creeper behind the wall. */
const DOORWAY = { x: -12891.5, y: 36, z: -6531.5 };
const CREEPER = { x: -12890.2, y: 36, z: -6535.5 };
/** In the corridor behind the next wooden door west, at (-12898, 36, -6532). */
const LURKING = { x: -12901.5, y: 36, z: -6531.5 };
/** The crossing west of the doorway, 4 off it and in sight. */
const CROSSING = { x: -12895.5, y: 36, z: -6531.5 };
/** With a creeper in the crossing the bot begins farther back, in the little corridor east of the doorway. */
const BACK = { x: -12888.5, y: 36, z: -6531.5 };

let arena: Arena;
const h = arenaHelpers(() => arena);
const send = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Creep1Bot");
  await arena.cmd("gamemode spectator {bot}");
  await send(`tp {bot} ${DOORWAY.x} 60 ${DOORWAY.z}`);
  await sleep(8000);
  if (!(await stored(send, COPY))) await keep(send, COPY);
});

after(async () => {
  creeperWayKnobs.stepCost = 10;
  if (arena) {
    setPerception(arena.bot, OPEN);
    await restore(send, COPY).catch(() => undefined);
  }
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function run(name: CaseName, arm: string): Promise<{ noMove: number; farthest: number; steps: number; off: number; reactions: string; lowest: number; deaths: number }> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  creeperWayKnobs.stepCost = arm === "line" ? 40 : 10;
  await arena.cmd("gamemode spectator {bot}");
  await restore(send, COPY);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const item of ["iron_pickaxe", "iron_sword", "cobblestone 64", "cooked_beef 32", "ender_eye 10", "oak_log 4"]) await arena.cmd(`give {bot} minecraft:${item}`);
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const y of [36, 37]) await send(`setblock -12892 ${y} -6532 minecraft:air`);
  const start = name === "meet" || name === "still" ? BACK : DOORWAY;
  await send(`tp {bot} ${start.x} ${start.y} ${start.z}`);
  await arena.cmd("gamemode survival {bot}");
  const place = name === "lurk" ? LURKING : name === "beside" ? CREEPER : CROSSING;
  await send(`summon minecraft:creeper ${place.x} ${place.y} ${place.z} {${name === "lurk" || name === "meet" ? "" : "NoAI:1b,"}PersistenceRequired:1b}`);
  const creeper = (): number => Math.min(Infinity, ...Object.values(bot.entities).filter((e) => e.name === "creeper").map((e) => e.position.distanceTo(bot.entity.position)));
  await eventually(() => creeper() < (name === "beside" ? 5 : 14) && Math.hypot(bot.entity.position.x - start.x, bot.entity.position.z - start.z) < 0.5, "the creeper in its place", 10_000);
  assert.equal(bot.game.gameMode, "survival");
  await sleep(1500);
  const off = creeper();
  setPerception(bot, VANILLA);
  forgetStronghold(bot);
  forgetStrongholdSightings(bot);
  presetStrongholdPoint(bot, CORNER, "the lines", 4);
  const from = bot.entity.position.clone();
  let farthest = 0;
  let noMove = 0;
  let steps = 0;
  let lowest = 20;
  let deaths = 0;
  const timer = setInterval(() => {
    farthest = Math.max(farthest, bot.entity.position.distanceTo(from));
    lowest = Math.min(lowest, bot.health);
  }, 100);
  const begun = new Map<string, number>();
  const onStart = (e: { name: string }): void => void begun.set(e.name, (begun.get(e.name) ?? 0) + 1);
  const onDeath = (): void => void deaths++;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("death", onDeath);
  const onStep = (line: string): void => {
    steps++;
    if (/found no move/.test(line)) noMove++;
  };
  bot.on("stronghold_search" as never, onStep as never);
  if (name !== "beside") arena.body.reflexes.start();
  const until = Date.now() + SECONDS * 1000;
  try {
    // A reaction cuts the program: the search again, as the model's next call.
    while (Date.now() < until - 5000 && deaths === 0) {
      const left = Math.round((until - Date.now()) / 1000);
      const r = await arena.body.runProgram(`return await mc.findStronghold({ maxSeconds: ${left} });`, { timeoutMs: (left + 40) * 1000 });
      if (r.status === "ok") break;
    }
  } finally {
    clearInterval(timer);
    bot.removeListener("stronghold_search" as never, onStep as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    setPerception(bot, OPEN);
  }
  return { noMove, farthest, steps, off, reactions: [...begun].map(([k, n]) => `${k} ${n}`).join(", ") || "none", lowest, deaths };
}

describe("creep1: the stronghold search beside a creeper", { timeout: 30 * 60 * 1000 }, () => {
  for (const name of CASES) {
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of ARMS) {
        test(`${name}, ${arm}, rep ${rep}`, { timeout: 5 * 60 * 1000 }, async () => {
          const r = await run(name, arm);
          console.log(`CREEP1 ${name} ${arm} ${rep}: a creeper ${r.off.toFixed(1)} off; ${r.noMove} walks found no move, ${r.steps} steps, the farthest ${r.farthest.toFixed(1)} off in ${SECONDS} s; reactions ${r.reactions}; lowest health ${r.lowest.toFixed(1)}, deaths ${r.deaths}`);
          if (arm === "line") return;
          assert.equal(r.deaths, 0, "alive");
          if (name !== "beside") return;
          assert.equal(r.noMove, 0, "every walk has a move");
          assert.ok(r.farthest > 12, `out of the creeper's reach: ${r.farthest.toFixed(1)}`);
        });
      }
    }
  }
});
