// Round ladder1 on the server (docs/phases/ladder1.md): walks at the foot of a ladder, in the stronghold of the tests' seed at
// (-12880, -6528) (stronghold14x.itest.ts's, its copy kept and laid again before each walk: strongholdCopy.ts): the two ladders where its
// runs stood with no key held until "no progress for 12 s", and a third the walk goes past.
//   corner   from the ladder's lowest cell, where the bot stood, through the doorway beside it: the first step round the wall's corner.
//   corner2  the same at the second ladder.    past  along the wall past the third ladder's foot.
//   up, down the first ladder to its loft and back down (what went before and has to go on).
//   line: vineKnobs.ladderCorner and ladderFoot off.  fix: both on.
// LADDER1_ARMS (line,fix), LADDER1_CASES, LADDER1_REPS (1).
// Run with: npm run test:file -- src/body/ladder1.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, sleep } from "./testing/helpers";
import { STORE_SHIFT, keep, restore, stored, type StrongholdCopy } from "./testing/strongholdCopy";
import { vineKnobs } from "./vines";

const ARMS = (process.env.LADDER1_ARMS ?? "line,fix").split(",");
const REPS = Number(process.env.LADDER1_REPS ?? 1);
/** stronghold14x.itest.ts's box and column (the store is one for both). */
const COPY: StrongholdCopy = {
  corner: { x: -12880, z: -6528 },
  box: { x0: -12990, x1: -12817, y0: 18, y1: 52, z0: -6582, z1: -6454 },
  column: { x0: -12896, x1: -12856, y0: -64, y1: 66, z0: -6546, z1: -6494 },
  shift: STORE_SHIFT
};
type At = [number, number, number];
/** Where each walk begins and ends, and whether the line stands still there. */
const CASES: Record<string, { from: At; to: At; stands: boolean }> = {
  corner: { from: [-12944.4, 30, -6487.5], to: [-12942.5, 30, -6468.5], stands: true },
  corner2: { from: [-12955.4, 30, -6487.5], to: [-12959.5, 30, -6479.5], stands: true },
  past: { from: [-12942.7, 30, -6465.4], to: [-12940.5, 30, -6465.5], stands: true },
  up: { from: [-12943.5, 30, -6489.5], to: [-12941.5, 33, -6488.5], stands: false },
  down: { from: [-12941.5, 33, -6488.5], to: [-12946.5, 30, -6490.5], stands: false }
};
const NAMES = (process.env.LADDER1_CASES ?? Object.keys(CASES).join(",")).split(",");

let arena: Arena;
const h = arenaHelpers(() => arena);
const send = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Ladder1Bot");
  await arena.cmd("gamemode spectator {bot}");
  await send("tp {bot} -12944 60 -6487");
  await sleep(8000);
  if (!(await stored(send, COPY))) await keep(send, COPY);
});

after(async () => {
  vineKnobs.ladderCorner = vineKnobs.ladderFoot = true;
  if (arena) {
    setPerception(arena.bot, OPEN);
    await restore(send, COPY).catch(() => undefined);
  }
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function walk(name: string, arm: string): Promise<{ ok: boolean; s: number; said: string; off: number; health: number; mode: string }> {
  const bot = arena.bot;
  const { from, to } = CASES[name];
  vineKnobs.ladderCorner = vineKnobs.ladderFoot = arm !== "line";
  await arena.cmd("gamemode spectator {bot}");
  await restore(send, COPY);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const item of ["iron_pickaxe", "iron_sword", "cobblestone 64", "cooked_beef 32"]) await arena.cmd(`give {bot} minecraft:${item}`);
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await send(`tp {bot} ${from.join(" ")}`);
  await arena.cmd("gamemode survival {bot}");
  await sleep(1500);
  const mode = bot.game.gameMode;
  setPerception(bot, VANILLA);
  const t0 = Date.now();
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${to[0]}, y: ${to[1]}, z: ${to[2]} }, { range: 1 });`, { timeoutMs: 25_000 });
  const s = (Date.now() - t0) / 1000;
  setPerception(bot, OPEN);
  const p = bot.entity.position;
  const said = (r as { error?: { message?: string } }).error?.message ?? r.status;
  console.log(`LADDER1 ${name.padEnd(7)} ${arm.padEnd(4)} ${r.status} ${s.toFixed(1)} s, at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), health ${bot.health}${r.status === "ok" ? "" : `: ${said.slice(0, 160)}`}`);
  return { ok: r.status === "ok", s, said, off: Math.hypot(p.x - to[0], p.y - to[1], p.z - to[2]), health: bot.health, mode };
}

describe("ladder1: a walk at a ladder's foot", { concurrency: false }, () => {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const name of NAMES) {
      for (const arm of ARMS) {
        test(`${name}, ${arm}, rep ${rep}`, { timeout: 120_000 }, async () => {
          const r = await walk(name, arm);
          assert.equal(r.mode, "survival");
          if (arm === "line" && CASES[name].stands) {
            assert.match(r.said, /no progress for 12 s/);
            return;
          }
          if (arm === "line") return;
          assert.ok(r.ok, r.said);
          assert.ok(r.off < 2.5, `${r.off.toFixed(1)} off its goal`);
          assert.ok(r.s < 10, `${r.s} s`);
          assert.equal(r.health, 20);
        });
      }
    }
  }
});
