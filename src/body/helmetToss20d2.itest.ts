// Round 20d2 on the server (docs/phases/20d2.md): the owner's Q3, the old golden helmet thrown out after the swap
// (helmetAhead.ts throwOldHelmet), from a nook: the ore in a wall leaves the bot in a pocket of the rock with no way of 3 open
// cells to throw along (junk.ts throwYaw null), and a throw there hits the wall and is picked up again (20d's drill on the fix
// at the site's own cluster: the old helmet carried at the end). A sealed box in the Nether's sky: the bot in a pocket of the
// rock facing its back wall, the way out beside it (2 cells, then a bend), so that neither a way of 3 open cells nor the throw
// behind it is open; a golden helmet at 77 uses worn and the old one at 12 carried; throwOldHelmet(12, from) with `from` the
// open floor 5.5 blocks off the way it came in. (A first pocket with its way out behind the bot: the line's throw behind went
// out along it and stayed out, 2 of 2.) Arms (TOSS20D2_ARMS, default "line,fix", turned every other rep): line
// helmetAheadKnobs.tossRoom off (the throw where it stands, again another way when it comes back), fix on (the walk back out
// first). TOSS20D2_REPS (default 2).
// Run: npx tsx tools/coordinator/lockrun.ts 9 "20d2 toss" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/helmetToss20d2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { Mutex, type ActionContext } from "./context";
import { helmetAheadKnobs, throwOldHelmet } from "./helmetAhead";
import { throwYaw } from "./junk";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const ARMS = (process.env.TOSS20D2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.TOSS20D2_REPS ?? 2));
/** The box in the Nether's sky; the pocket at NB, its way out +x then +z; the open floor at FROM. */
const NB = { x: 8280, y: 100, z: 8280 };
const FROM = { x: NB.x + 2.5, y: NB.y, z: NB.z + 5.5 };
const knobWas = helmetAheadKnobs.tossRoom;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const results: string[] = [];

before(async () => {
  arena = await openArena("Toss20d2");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  helmetAheadKnobs.tossRoom = knobWas;
  for (const r of results) console.log(`TOSS20D2 ${r}`);
  arena?.body.reflexes.stop();
  await nether(`forceload remove ${NB.x - 8} ${NB.z - 8} ${NB.x + 8} ${NB.z + 8}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
});

const helmets = (): number[] =>
  arena.bot.inventory.items().filter((i) => i.name === "golden_helmet").map((i) => {
    const it = i as unknown as { maxDurability?: number; durabilityUsed?: number };
    return (it.maxDurability ?? 77) - (it.durabilityUsed ?? 0);
  });

/** The box, the pocket and the kit, the bot in the pocket facing its back wall. */
async function intoPocket(): Promise<void> {
  const bot = arena.bot;
  await nether(`forceload add ${NB.x - 8} ${NB.z - 8} ${NB.x + 8} ${NB.z + 8}`);
  for (let i = 0; i < 50; i++) {
    const r = await nether(`fill ${NB.x - 6} ${NB.y - 2} ${NB.z - 6} ${NB.x + 6} ${NB.y + 6} ${NB.z + 6} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) break;
    await sleep(200);
  }
  await nether(`fill ${NB.x - 5} ${NB.y} ${NB.z - 5} ${NB.x + 5} ${NB.y + 5} ${NB.z + 5} minecraft:air`);
  await nether(`fill ${NB.x - 5} ${NB.y - 1} ${NB.z - 5} ${NB.x + 5} ${NB.y - 1} ${NB.z + 5} minecraft:netherrack`);
  // The rock: x -2..+3, z -2..+3, 3 high; carved: the pocket (NB), the way out +x to x+2, then +z out of the rock.
  await nether(`fill ${NB.x - 2} ${NB.y} ${NB.z - 2} ${NB.x + 3} ${NB.y + 2} ${NB.z + 3} minecraft:netherrack`);
  for (const [x, z] of [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [2, 3]]) await nether(`fill ${NB.x + x} ${NB.y} ${NB.z + z} ${NB.x + x} ${NB.y + 1} ${NB.z + z} minecraft:air`);
  await nether(`kill @e[type=!minecraft:player,x=${NB.x - 6},y=${NB.y - 3},z=${NB.z - 6},dx=12,dy=10,dz=12]`);
  await nether(`tp {bot} ${NB.x + 0.5} ${NB.y} ${NB.z + 0.5} 180 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(NB.x + 0.5, NB.y, NB.z + 0.5)) < 0.6 && bot.entity.onGround, "in the pocket", 30000);
  await arena.cmd("clear {bot}");
  await arena.cmd("item replace entity {bot} armor.head with minecraft:golden_helmet");
  await arena.cmd("give {bot} minecraft:golden_helmet[minecraft:damage=65] 1");
  await arena.cmd("give {bot} minecraft:netherrack 32");
  await eventually(() => helmets().length === 1 && bot.inventory.slots[5]?.name === "golden_helmet", "the kit", 5000);
  await sleep(600);
}

for (let rep = 1; rep <= REPS; rep++) {
  const arms = rep % 2 === 1 ? ARMS : [...ARMS].reverse();
  for (const arm of arms) {
    test(`20d2 toss ${arm} #${rep}: the old golden helmet thrown out from a nook in the rock`, async (t) => {
      const bot = arena.bot;
      helmetAheadKnobs.tossRoom = arm === "fix" ? "on" : "off";
      await intoPocket();
      const room = throwYaw(bot);
      const ac = new AbortController();
      const ctx: ActionContext = { bot, signal: ac.signal, hand: new Mutex(), activity: { fighting: false } };
      const t0 = Date.now();
      let words: string;
      try {
        words = await throwOldHelmet(ctx, 12, FROM);
      } catch (error) {
        words = `threw: ${error instanceof Error ? error.message : String(error)}`;
      }
      const secs = (Date.now() - t0) / 1000;
      // Past the thrown item's 2 s once more where the bot stands now.
      await sleep(3000);
      const p = bot.entity.position;
      const line = `${arm} #${rep}: a way with room in the pocket ${room === null ? "none" : "yes"}; "${words}" in ${secs.toFixed(1)} s; golden helmets carried after 3 s more: ${helmets().length} (${helmets().join(",") || "-"}); bot at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}); worn ${bot.inventory.slots[5]?.name ?? "-"}`;
      results.push(line);
      t.diagnostic(line);
      if (arm === "fix") assert.equal(helmets().length, 0, line);
    });
  }
}
