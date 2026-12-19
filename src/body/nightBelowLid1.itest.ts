// Round lid1 on the server (docs/phases/lid1.md): tobyclara1 run 12's shaft (2026-12-11, 278 min). go_below dug 3 down and the
// bot came to stand on mud (14/16 high): the roof, figured from the floored feet (the mud's own cell), went into the head's
// cell, was refused ("is where the bot's own body is"), and the open shaft let a zombie, a husk and a zombie down to the bot.
// Here the shaft as go_below makes it: a platform of stone 4 high in the arena, its column dirt 3 deep over the floor block,
// the bot on top; the body's own steps (nightBelow.ts toMiddle, pillar(-SHAFT_DEPTH), sealOverHead), no model, reflexes off.
// Floors (LID1_FLOORS "mud,soul_sand,stone"): mud (the run's), soul sand (also 14/16), stone (a full block: unchanged).
// Arms (LID1_ARMS "line,fix", rep by rep): `line` lidKnobs.head off (the floored feet, before the round), `fix` on.
// LID1_REPS reps of each floor and arm (2). One MEASURE line a rep: where the feet stood, the seal's words, the roof's cell and
// what is in it, and whether the shaft is still open over the head (air in every cell from the head's up to the platform's top).
//   npm run test:file -- src/body/nightBelowLid1.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { SEALED, SHAFT_DEPTH, lidKnobs, sealOverHead, toMiddle } from "./nightBelow";
import { pillar } from "./pillar";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const FLOORS = (process.env.LID1_FLOORS ?? "mud,soul_sand,stone").split(",").filter(Boolean);
const ARMS = (process.env.LID1_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const REPS = Number(process.env.LID1_REPS ?? 2);
/** The platform's height over the arena's floor: its top cell is origin.y + TOP - 1, the bot stands on it. */
const TOP = 4;

let arena: Arena;

before(async () => {
  arena = await openArena("Lid1");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  lidKnobs.head = true;
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const fill = (lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<string> =>
  arena.cmd(`execute in minecraft:overworld run fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);

interface Measured {
  feetY: number;
  words: string;
  sealed: boolean;
  roof: { y: number; block: string };
  open: boolean;
}

/** One rep: the platform with its column, the bot on top, the shaft dug and roofed as go_below does. */
async function rep(floor: string, which: "line" | "fix"): Promise<Measured> {
  const bot = arena.bot;
  lidKnobs.head = which === "fix";
  await arena.reset();
  const o = arena.origin;
  // The platform 5 by 5, TOP high on the arena's floor; the column at its middle dirt over the floor block.
  await fill(arena.at(-2, 0, -2), arena.at(2, TOP - 1, 2), "minecraft:stone");
  await fill(arena.at(0, 1, 0), arena.at(0, TOP - 1, 0), "minecraft:dirt");
  await fill(arena.at(0, 0, 0), arena.at(0, 0, 0), `minecraft:${floor}`);
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x + 0.5} ${o.y + TOP} ${o.z + 0.5}`);
  await eventually(() => Math.abs(bot.entity.position.y - (o.y + TOP)) < 0.05 && !!bot.entity.onGround, "the bot on the platform", 10000);
  await arena.cmd("give {bot} minecraft:iron_shovel 1");
  await arena.cmd("give {bot} minecraft:cobblestone 16");
  await eventually(() => inventoryCount(bot, "cobblestone") >= 16 && inventoryCount(bot, "iron_shovel") >= 1, "the kit", 8000);
  await sleep(300);
  const ctx = arena.body.context(new AbortController().signal);
  await toMiddle(ctx);
  await pillar(ctx, -SHAFT_DEPTH);
  await eventually(() => !!bot.entity.onGround, "on the shaft's floor", 5000);
  const words = await sealOverHead(ctx);
  await sleep(300);
  const p = bot.entity.position;
  const head = Math.floor(p.y + 1.8 - 1e-4);
  const roofY = head + 1;
  const roofBlock = bot.blockAt(new Vec3(o.x, roofY, o.z))?.name ?? "?";
  let open = true;
  for (let y = head + 1; y <= o.y + TOP - 1; y++) if (bot.blockAt(new Vec3(o.x, y, o.z))?.boundingBox === "block") open = false;
  return { feetY: Math.round(p.y * 1000) / 1000, words, sealed: SEALED.test(words), roof: { y: roofY, block: roofBlock }, open };
}

function say(t: TestContext, line: string): void {
  console.log(line);
  t.diagnostic(line);
}

for (const floor of FLOORS) {
  test(`lid1 ${floor}: go_below's shaft onto ${floor}, then its roof: line and fix`, { timeout: 60_000 * REPS * ARMS.length }, async (t) => {
    const got: Record<string, Measured[]> = { line: [], fix: [] };
    for (let r = 1; r <= REPS; r++) {
      for (const which of ARMS) {
        const m = await rep(floor, which);
        got[which].push(m);
        say(t, `MEASURE ${floor} ${which} ${r}: ${JSON.stringify(m)}`);
      }
    }
    const short = floor !== "stone";
    for (const m of got.fix) {
      assert.ok(m.sealed, `fix on ${floor}: sealed (${m.words})`);
      assert.equal(m.open, false, `fix on ${floor}: the shaft shut over the head`);
      assert.equal(m.roof.block, "cobblestone", `fix on ${floor}: the roof's block over the head`);
    }
    for (const m of got.line) {
      if (short) {
        assert.equal(m.sealed, false, `line on ${floor}: not sealed (${m.words})`);
        assert.match(m.words, /own body/, `line on ${floor}: refused for the body`);
        assert.ok(m.open, `line on ${floor}: the shaft open over the head`);
      } else {
        assert.ok(m.sealed, `line on stone: sealed as before (${m.words})`);
      }
    }
  });
}
