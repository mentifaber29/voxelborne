// The fortress search (5p, fortressSearch.ts) on the server, in the vanilla profile.
// 1. A built cavern: a netherrack cave 140 long, a wall across most of it 21 high with a way round
//    at its south end, a lava pit 12 deep by the way, and a nether brick bridge at the far end, 118
//    blocks from the start (beyond the Nether's 80 of sight) and behind the wall. The search walks
//    round the wall on the cavern's floor, never into the pit, and stops at the first bricks in sight.
// 2. The real fortress of the shared seed (the bisect fortress of 5j at 10728, 14536, its pieces
//    from 10605 to 10786 in x and 14440 to 14620 in z): from four starts 150 from its middle, each
//    one where a portal from the overworld's surface would bring a player (the scenario n4's own
//    arrival, setup.ts), a search of at most 570 s each (one call's most). Its terrain is the
//    world's as generated and as earlier runs left it (their tunnels and cobblestone too; the
//    fixture of fortressWay.itest covers only the fortress and 20 round).
// Measured with each: the seconds, the blocks walked, the lowest the feet came, the longest hold of
// the event loop (a long hold gets the bot kicked, 5m's finding 1); printed: the search's trail with
// a profile of each walk (walkProfile: where its time went).
// Needs a running server (npm run server:up); servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { arriveAsByPortal } from "../eval/setup";
import { findFortress, forgetSearch, type FindFortressResult } from "./fortressSearch";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { holdWhile, walkProfile } from "./testing/walkProfile";

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

before(async () => {
  // At most 16 characters: a longer name is refused at the login ("Failed to decode packet hello").
  arena = await openArena("FortSearchBot");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  if (arena) setPerception(arena.bot, OPEN);
  await nether("forceload remove all").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

async function intoNether(x: number, y: number, z: number): Promise<void> {
  await nether(`tp {bot} ${x + 0.5} ${y} ${z + 0.5}`);
  const bot = arena.bot;
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.hypot(bot.entity.position.x - x - 0.5, bot.entity.position.z - z - 0.5) < 1.5 && bot.entity.onGround, `in the Nether at ${x},${y},${z}`, 30000);
}

async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 900 4 true");
  await arena.cmd("effect give {bot} minecraft:saturation 900 0 true");
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => inventoryCount(arena.bot, "cobblestone") === 64, "the kit", 10000);
}

const line = (r: FindFortressResult, worstMs: number): string =>
  `${r.found ? `found ${r.block} at ${r.at?.x},${r.at?.y},${r.at?.z} (${r.distance} off, ${r.direction}) from ${r.seenFrom?.x},${r.seenFrom?.y},${r.seenFrom?.z}` : `not found (${r.stoppedBecause})`}; ${r.seconds} s, walked ${r.walked}, ${r.vantages} vantages, leg ${r.leg} ${r.heading}, lowest y ${r.lowestY}; signs: ${r.signs.join("; ") || "none"}; loop held ${worstMs} ms at most`;

/**
 * The built cavern's west end, where the bot starts on the floor (y 50; the floor block at 49). 5q:
 * moved from (30016, -30016), where a real fortress (its start at 29856, -30064, the seed's own on
 * every server) stands 34 west of the cavern: its chests in the pie chart, the search went straight
 * toward them since 5p's lead change and found its bricks, not the cavern's. Here the nearest is 611
 * off (locate), to the west, away from the cavern's way east.
 */
const SITE = { x: -30016, y: 50, z: -30016 };

/** One fill is at most 32768 blocks: in slices along x. */
async function fillSliced(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    const out = await nether(`fill ${x} ${y0} ${z0} ${Math.min(x1, x + per - 1)} ${y1} ${z1} minecraft:${block}`);
    if (!/^Successfully filled|^No blocks were filled/.test(out)) throw new Error(`fill answered "${out}"`);
  }
}

async function buildCavern(): Promise<void> {
  const s = SITE;
  await nether(`forceload add ${s.x - 8} ${s.z - 10} ${s.x + 150} ${s.z + 50}`);
  await sleep(4000);
  // The rock, then the cave: 141 long (x), 45 wide (z), 31 high (y 50 to 80).
  await fillSliced(s.x - 4, 40, s.z - 6, s.x + 144, 90, s.z + 46, "netherrack");
  await fillSliced(s.x, 50, s.z - 2, s.x + 140, 80, s.z + 42, "air");
  // The wall across at 60 to 64 east, from the north side to 34 south: the way round at its south end.
  await fillSliced(s.x + 60, 50, s.z - 2, s.x + 64, 70, s.z + 34, "netherrack");
  // The pit by the way: 12 deep, lava at its foot.
  await fillSliced(s.x + 20, 38, s.z - 2, s.x + 40, 49, s.z + 10, "air");
  await fillSliced(s.x + 20, 37, s.z - 2, s.x + 40, 37, s.z + 10, "lava");
  // The fortress's bridge at the far end: a deck 3 thick at y 58 to 60 on two piers.
  await fillSliced(s.x + 120, 58, s.z + 14, s.x + 136, 60, s.z + 24, "nether_bricks");
  await fillSliced(s.x + 120, 50, s.z + 17, s.x + 122, 57, s.z + 21, "nether_bricks");
  await fillSliced(s.x + 134, 50, s.z + 17, s.x + 136, 57, s.z + 21, "nether_bricks");
  await nether(`kill @e[type=!minecraft:player,x=${s.x - 4},y=40,z=${s.z - 6},dx=148,dy=50,dz=52]`);
}

describe("the fortress search (5p)", () => {
  test("a built cavern: round the wall on the floor, not into the pit, stopped at the first bricks in sight", async () => {
    await arena.reset();
    await buildCavern();
    await intoNether(SITE.x + 2, SITE.y, SITE.z + 20);
    await kit();
    forgetSearch(arena.bot);
    await sleep(3000);
    const netherrack = inventoryCount(arena.bot, "netherrack");
    const { value: r, worstMs } = await holdWhile(() => findFortress(arena.body.context(), { direction: "east", maxSeconds: 180 }));
    console.log(`CAVERN ${line(r, worstMs)}; netherrack dug ${inventoryCount(arena.bot, "netherrack") - netherrack}`);
    assert.equal(r.found, true, line(r, worstMs));
    assert.ok(r.at!.x >= SITE.x + 120 && r.at!.x <= SITE.x + 136, `the bridge's bricks: ${JSON.stringify(r.at)}`);
    assert.ok(r.lowestY >= SITE.y - 1, `never into the pit: lowest ${r.lowestY}`);
    assert.ok(r.seconds <= 150, `${r.seconds} s`);
    assert.ok(worstMs < 1000, `the event loop held ${worstMs} ms`);
    // Seen from where it stood, within the fog's 80.
    assert.ok(r.distance! <= 82, `${r.distance} off`);
  });

  describe("the bisect fortress of the shared seed, from four arrivals 150 off", () => {
    const FORTRESS = { x: 10728, z: 14536 };
    /** Each start's bound: one call's most (570 s, a program of 600), as the pack has the model call it; FORTRESS_SECONDS for a diagnostic run. */
    const SEARCH_SECONDS = Number(process.env.FORTRESS_SECONDS ?? 570);
    const results: string[] = [];
    after(() => {
      for (const r of results) console.log(r);
    });
    for (const [name, dx, dz] of [
      ["north", 0, -150],
      ["east", 150, 0],
      ["south", 0, 150],
      ["west", -150, 0]
    ] as const) {
      test(`from ${name}: found within ${SEARCH_SECONDS} s, never down to the lava sea`, async () => {
        await arena.reset();
        const column = { x: FORTRESS.x + dx, z: FORTRESS.z + dz };
        await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
        await arena.cmd("effect give {bot} minecraft:fire_resistance 60 0 true");
        const why = await arriveAsByPortal(arena.bot, (c) => arena.cmd(c), column);
        assert.equal(why, null, `the arrival by ${column.x},${column.z}`);
        await kit();
        const start = arena.bot.entity.position.clone();
        await nether(`kill @e[type=!minecraft:player,distance=..48,x=${Math.floor(start.x)},y=${Math.floor(start.y)},z=${Math.floor(start.z)}]`);
        forgetSearch(arena.bot);
        await sleep(3000);
        const trailLines: string[] = [];
        const t0 = Date.now();
        const profile = walkProfile(arena.bot);
        const onTrail = (...a: unknown[]): void => {
          const text = String(a[0]);
          // The time of each walk: from its picks (or "any way") to its end.
          if (text.startsWith("picks") || text.startsWith("any way")) profile.cut();
          trailLines.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${text}`);
          if (text.startsWith("walk to")) {
            // Where the walk left the body: the blocks at the feet, the head and under the feet.
            const f = arena.bot.entity.position.floored();
            const name = (dy: number): string => arena.bot.blockAt(f.offset(0, dy, 0))?.name ?? "?";
            trailLines.push(`${profile.cut().slice(0, -1)}; feet ${name(0)}, head ${name(1)}, under ${name(-1)}]`);
          }
        };
        arena.bot.on("fortress_search" as never, onTrail as never);
        const { value: r, worstMs } = await holdWhile(() => findFortress(arena.body.context(), { maxSeconds: SEARCH_SECONDS })).finally(() => {
          arena.bot.removeListener("fortress_search" as never, onTrail as never);
          profile.stop();
        });
        console.log(`TRAIL from ${name}:\n  ${trailLines.join("\n  ")}`);
        const from = `${Math.floor(start.x)},${Math.floor(start.y)},${Math.floor(start.z)}`;
        const off = Math.round(new Vec3(start.x, 0, start.z).distanceTo(new Vec3(FORTRESS.x, 0, FORTRESS.z)));
        results.push(`BISECT from ${name} (${from}, ${off} from the middle): ${line(r, worstMs)}`);
        assert.equal(r.found, true, line(r, worstMs));
        assert.ok(r.lowestY > 31, `down to y ${r.lowestY}`);
        assert.ok(worstMs < 1000, `the event loop held ${worstMs} ms`);
      });
    }
  });
});
