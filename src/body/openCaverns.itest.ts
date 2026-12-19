// The open-space fortress search (5v) on the server, in the vanilla profile.
// A built pair of caverns, A in the west and B in the east (each 45 by 61, 31 high, their floors at
// y 50), in a body of rock 12 thick round them; between them a lava lake in the south (its surface 5
// below the floors, 31 across) and rock in the north. Two grounds:
// - "gap": the rock of the north 31 thick, a ledge 3 wide along the lake's north shore from A to B,
//   broken by a gap of 6 over the lava; nether bricks at B's north-east end, 110 from the start in A's
//   west (beyond the Nether's 80 of sight) and hidden from A by the rock. The way: the ledge and a
//   lava bridge across the gap, not a dig through the 31 of rock (the whole way).
// - "wall": no ledge (the lake 31 of lava), the rock of the north only 6 thick (B reaches west to it);
//   no bricks, B seen across the lake. The way: a short tunnel through the wall, not a bridge of 31.
// Asserted for the open search: the bricks found (gap) or B reached (wall), the bridge or the tunnel,
// never down to the lava. The line's search (5q) runs on the same grounds for the record (printed).
// Then the decision points' views: a scripted navigator (the brain's ModelNavigator over a fake
// model) takes every decision; each request's images counted (four views and the sketch at the
// start, the view ahead and the sketch after), their sizes, the time between decisions (20 s at
// least), the budget's count, and the event loop's longest hold while the views render.
// Needs a running server; servers in the pool by MC_SERVER.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { FakeLlmClient, type FakeTurn } from "../brain/llm/fakeClient";
import { DECISION_EVERY_MS, ModelNavigator } from "../brain/navigator";
import { findFortress, forgetSearch, type FindFortressResult } from "./fortressSearch";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setSearchNavigator, type DecisionRequest } from "./searchChoice";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { holdWhile } from "./testing/walkProfile";
import { bridgeCubeKnobs } from "./lavaBridge";
import { cubeSize } from "./cubeFight";

// 13k: the Nether search asks the navigator only with MC_NETHER_NAVIGATOR=model (the owner's word); this file tests it.
process.env.MC_NETHER_NAVIGATOR ??= "model";
// old5b (docs/phases/old5b.md), the measure of the bridge's 16 with small magma cubes let be: OPEN_CAVERNS_SITE=wild leaves the
// site's mobs to the game (no keepSiteClear); LAVA_BRIDGE_SMALL_CUBES=line counts every magma cube for the 16 again (the line).
const WILD_SITE = process.env.OPEN_CAVERNS_SITE === "wild";
if (process.env.LAVA_BRIDGE_SMALL_CUBES === "line") bridgeCubeKnobs.smallLetBe = false;

let arena: Arena;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

/**
 * The site's north-west corner (relative 0, 0); the floors' blocks at y 49. The seed's nearest fortress
 * 814 off and its nearest bastion 186 (locate from the corner on server 2); first tried at (-30016,
 * -29716), where a fortress stood 171 off.
 */
const S = { x: -29400, z: -30016 };
const FLOOR = 49;

before(async () => {
  arena = await openArena("OpenCavBot");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  if (arena) {
    setPerception(arena.bot, OPEN);
    setSearchNavigator(arena.bot, null);
  }
  await nether("forceload remove all").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

async function fillSliced(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    const out = await nether(`fill ${x} ${y0} ${z0} ${Math.min(x1, x + per - 1)} ${y1} ${z1} minecraft:${block}`);
    if (!/^Successfully filled|^No blocks were filled/.test(out)) throw new Error(`fill answered "${out}"`);
  }
}
/** A fill in the site's own coordinates. */
const rel = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> => fillSliced(S.x + x0, y0, S.z + z0, S.x + x1, y1, S.z + z1, block);

async function build(ground: "gap" | "wall"): Promise<void> {
  await nether("forceload remove all");
  await nether(`forceload add ${S.x - 16} ${S.z - 16} ${S.x + 140} ${S.z + 80}`);
  await sleep(4000);
  // The rock 12 thick round the caverns (first 4: a walk dug out into the world's own ground).
  await rel(-12, 32, -12, 132, 92, 72, "netherrack");
  await rel(0, 50, 0, 44, 80, 60, "air");
  await rel(76, 50, 0, 120, 80, 60, "air");
  // The lake between them in the south: lava at y 44, air over it up to the caverns' roof.
  await rel(45, 44, 35, 75, 80, 60, "air");
  await rel(45, 44, 35, 75, 44, 60, "lava");
  if (ground === "gap") {
    // The ledge along its north shore, 3 wide, its top at the floors' height, broken by a gap of 6.
    await rel(45, 39, 35, 75, FLOOR, 37, "netherrack");
    await rel(58, 45, 35, 63, FLOOR, 37, "air");
    await rel(58, 39, 35, 63, 44, 37, "lava");
    // The fortress's bricks at B's east end, in its north: the rock between the caverns hides them
    // from all of A and from the lake's west end (first built at z 24 to 36, they were seen from A
    // through the strait, 80 off).
    await rel(114, 50, 4, 120, 58, 14, "nether_bricks");
  } else {
    // B reaches west to x 51 in the north: the rock between is 6 thick there.
    await rel(51, 50, 0, 75, 80, 34, "air");
  }
  await nether(`kill @e[type=!minecraft:player,x=${S.x - 12},y=32,z=${S.z - 12},dx=146,dy=62,dz=86]`);
}

/**
 * old5 (docs/phases/old5.md): the site kept clear of mobs while the search walks, as its build leaves it (5v's kill above). The
 * game spawns on its floors meanwhile (the test servers' easy), and a mob within 16 of a lava bridge gives the bridge up and
 * keeps every bridge off for a minute (lavaBridge.ts lavaBridgeThreat, 5q's 16-block rule): old5's two runs of the ledge
 * alone had "bridge given up after 3: a magma_cube 16 off" (green with its 3 cells) and "after 0: a magma_cube 16 off" (red,
 * no cell bridged). What the ledge's case asks is the search's way over the ground, not a mob's chance coming. Every half
 * second, the mobs in the site's box killed (the bot, items and orbs kept); the kills counted in the trail.
 */
function keepSiteClear(trail: string[], t0: number): () => void {
  if (WILD_SITE) return () => undefined;
  let busy = false;
  const timer = setInterval(() => {
    if (busy) return;
    busy = true;
    nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:experience_orb,x=${S.x - 12},y=32,z=${S.z - 12},dx=146,dy=62,dz=86]`)
      .then((reply) => {
        if (/^Killed/.test(reply)) trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} [site] ${reply}`);
      })
      .catch(() => undefined)
      .finally(() => {
        busy = false;
      });
  }, 500);
  return () => clearInterval(timer);
}

async function startInA(): Promise<void> {
  await nether(`tp {bot} ${S.x + 4.5} 50 ${S.z + 30.5}`);
  const bot = arena.bot;
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.hypot(bot.entity.position.x - S.x - 4.5, bot.entity.position.z - S.z - 30.5) < 1.5 && bot.entity.onGround, "in cavern A", 30000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd("effect give {bot} minecraft:saturation 600 0 true");
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:cobblestone 64");
  await eventually(() => inventoryCount(arena.bot, "cobblestone") === 64, "the kit", 10000);
  forgetSearch(arena.bot);
  await sleep(3000);
}

interface Walked {
  r: FindFortressResult;
  worstMs: number;
  /** Blocks dug by region: the rock of the north between the caverns (gap: 31 thick; wall: its 6), elsewhere. */
  dugNorth: number;
  dugPlug: number;
  dugOther: number;
  /** Cells of the gap over the lava that hold a block at the end (a bridge). */
  bridged: number;
  lowestY: number;
  trail: string[];
  /** Where it dug (site coordinates), its way every 2 s, the blocks it placed. */
  dug: string[];
  way: string[];
  placed: number;
}

async function search(mode: "open" | "line", ground: "gap" | "wall", seconds = 240, direction: string | null = "east"): Promise<Walked> {
  const bot = arena.bot;
  let dugNorth = 0;
  let dugPlug = 0;
  let dugOther = 0;
  let lowestY = Infinity;
  const dug: string[] = [];
  const way: string[] = [];
  const blocksAtStart = inventoryCount(bot, "cobblestone") + inventoryCount(bot, "netherrack");
  const onDug = (block: { position: Vec3; name?: string }): void => {
    const x = block.position.x - S.x;
    const z = block.position.z - S.z;
    dug.push(`${x},${block.position.y},${z}${block.name ? ` ${block.name}` : ""}`);
    if (ground === "gap" && x >= 45 && x <= 75 && z >= 0 && z <= 34) dugNorth++;
    else if (ground === "wall" && x >= 45 && x <= 50 && z >= 0 && z <= 34) dugPlug++;
    else dugOther++;
  };
  const trail: string[] = [];
  const t0 = Date.now();
  const onTrail = (...a: unknown[]): void => {
    trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${String(a[0])}`);
  };
  // The lava bridge's own notes (lavaBridge.ts): which gap, bridged or round it, and why.
  const onBridge = (...a: unknown[]): void => {
    // old5b: the magma cubes within 20 then, by size and distance (s1 small, s2 medium, s4 big; cubeFight.ts cubeSize: a small
    // cube's size is the game's default and is not sent).
    const cubes = Object.values(bot.entities)
      .filter((e) => e.name === "magma_cube" && e.position && e.position.distanceTo(bot.entity.position) <= 20)
      .map((e) => `s${cubeSize(e)}@${e.position.distanceTo(bot.entity.position).toFixed(0)}`);
    trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} [lava bridge] ${String(a[0])}${cubes.length ? ` [cubes ${cubes.join(" ")}]` : ""}`);
  };
  let ticks = 0;
  const low = setInterval(() => {
    lowestY = Math.min(lowestY, bot.entity.position.y);
    if (ticks++ % 8 === 0) way.push(`${Math.round(bot.entity.position.x - S.x)},${Math.round(bot.entity.position.y)},${Math.round(bot.entity.position.z - S.z)}`);
  }, 250);
  const stopClearing = keepSiteClear(trail, t0);
  bot.on("diggingCompleted", onDug);
  bot.on("fortress_search" as never, onTrail as never);
  bot.on("lava_bridge" as never, onBridge as never);
  try {
    const { value: r, worstMs } = await holdWhile(() => findFortress(arena.body.context(), { ...(direction ? { direction } : {}), maxSeconds: seconds, fresh: true, mode }));
    let bridged = 0;
    // The cells over the lava that hold a block at the end: the gap's (gap), the lake's (wall).
    const [x0, x1, z0, z1] = ground === "gap" ? [58, 63, 35, 37] : [45, 75, 35, 60];
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) if (/cobblestone|netherrack/.test(bot.blockAt(new Vec3(S.x + x, FLOOR, S.z + z))?.name ?? "")) bridged++;
    const placed = blocksAtStart - (inventoryCount(bot, "cobblestone") + inventoryCount(bot, "netherrack")) + dug.filter((d) => /netherrack/.test(d)).length;
    return { r, worstMs, dugNorth, dugPlug, dugOther, bridged, lowestY, trail, dug, way, placed };
  } finally {
    clearInterval(low);
    stopClearing();
    bot.removeListener("diggingCompleted", onDug);
    bot.removeListener("fortress_search" as never, onTrail as never);
    bot.removeListener("lava_bridge" as never, onBridge as never);
  }
}

const line = (w: Walked): string =>
  `${w.r.found ? `found ${w.r.block} at ${w.r.at?.x},${w.r.at?.y},${w.r.at?.z} (${w.r.distance} off) from ${w.r.seenFrom?.x},${w.r.seenFrom?.y},${w.r.seenFrom?.z}` : `not found (${w.r.stoppedBecause})`}; ${w.r.seconds} s, walked ${w.r.walked}; dug north ${w.dugNorth}, wall ${w.dugPlug}, other ${w.dugOther}; cells bridged over the lava ${w.bridged}; lowest y ${Math.floor(w.lowestY)}; placed about ${w.placed}; dug at ${w.dug.slice(0, 30).join(" ") || "-"}; way ${w.way.join(" ")}; open s ${JSON.stringify(w.r.open?.seconds)} walked ${JSON.stringify(w.r.open?.walked)}; decisions ${JSON.stringify(w.r.decisions ?? [])}; loop held ${w.worstMs} ms`;

describe("the open-space search (5v): a pair of caverns joined by a lava lake and a rock wall", () => {
  test("the site: no fortress of the seed within 200", async () => {
    const out = await arena.cmd(`execute in minecraft:the_nether positioned ${S.x + 60} 64 ${S.z + 30} run locate structure minecraft:fortress`);
    console.log(`LOCATE ${out}`);
    const m = /\[(-?\d+), [^,]+, (-?\d+)\]/.exec(out);
    if (m) assert.ok(Math.hypot(Number(m[1]) - S.x - 60, Number(m[2]) - S.z - 30) > 200, out);
  });

  test("the ledge broken by lava: the ledge and a lava bridge, not the rock across the whole way", async () => {
    await arena.reset();
    await build("gap");
    await startInA();
    const w = await search("open", "gap");
    console.log(`OPEN gap: ${line(w)}\n  ${w.trail.join("\n  ")}`);
    assert.equal(w.r.found, true, line(w));
    assert.ok(w.r.at!.x - S.x >= 114, `B's bricks: ${JSON.stringify(w.r.at)}`);
    assert.ok(w.dugNorth <= 6, `not through the rock of the north: ${w.dugNorth} dug there`);
    assert.ok(w.bridged >= 3, `a bridge across the gap: ${w.bridged} cells`);
    assert.ok(w.lowestY >= FLOOR, `never down to the lava: ${w.lowestY}`);
    assert.ok(w.worstMs < 1000, `the event loop held ${w.worstMs} ms`);
  });

  test("B across 31 of lava and behind 6 of rock: across by a lava bridge or a short tunnel, in B within the time", async () => {
    await arena.reset();
    await build("wall");
    await startInA();
    const w = await search("open", "wall", 150);
    console.log(`OPEN wall: ${line(w)}\n  ${w.trail.join("\n  ")}`);
    const way = w.way.map((p) => p.split(",").map(Number));
    const intoB = way.findIndex(([x]) => x >= 80);
    assert.ok(intoB >= 0, `B reached: ${w.way.join(" ")}`);
    // Which way across the body takes is the walking's (5q: a gap on the straight way is bridged when
    // the way round, searched 4 s, is twice as long or none): recorded, not asserted.
    const lowestOnTheWay = Math.min(...way.slice(0, intoB + 1).map(([, y]) => y));
    assert.ok(lowestOnTheWay >= FLOOR, `never down to the lava on the way to B: ${lowestOnTheWay}`);
    assert.ok(w.worstMs < 1000, `the event loop held ${w.worstMs} ms`);
  });

  for (const ground of ["gap", "wall"] as const) {
    test(`the line's search on the ${ground} ground, for the record`, async () => {
      await arena.reset();
      await build(ground);
      await startInA();
      const w = await search("line", ground, ground === "wall" ? 150 : 240);
      console.log(`LINE ${ground}: ${line(w)}\n  ${w.trail.join("\n  ")}`);
    });
  }

  test("the decision points' views: their count, size and rate, the budget counted, the loop held", async () => {
    // The wall ground: no bricks, so the search goes on for its time and comes to more decision points.
    await arena.reset();
    await build("wall");
    await startInA();
    const requests: Array<{ at: number; why: string; images: Array<{ what: string; w: number; h: number; ms: number }> }> = [];
    const answer: FakeTurn = (request) => {
      const text = request.items[0]?.type === "user" ? request.items[0].text : "";
      const option = /^- ([A-E]): open floor .* east/m.exec(text)?.[1] ?? /^- ([A-E]):/m.exec(text)?.[1];
      return { calls: [{ name: "choose", args: { choice: option ?? "east", how: /lava/.test(text) ? "bridge" : "walk", reason: "scripted" } }], usage: { inputTokens: 2000, outputTokens: 50 } };
    };
    const llm = new FakeLlmClient(Array.from({ length: 40 }, () => answer));
    let budget = 0;
    const nav = new ModelNavigator({ llm, signal: new AbortController().signal, count: (_u, images) => (budget += 1 + images), trace: () => undefined, system: "s" });
    const t0 = Date.now();
    setSearchNavigator(arena.bot, {
      allowance: (why, now) => nav.allowance(why, now),
      choose: async (request: DecisionRequest, signal) => {
        requests.push({
          at: Date.now() - t0,
          why: request.why,
          images: request.images.map((im) => ({ what: im.what, w: im.png.readUInt32BE(16), h: im.png.readUInt32BE(20), ms: im.ms }))
        });
        return nav.choose(request, signal);
      }
    });
    try {
      const w = await search("open", "wall", 150, null);
      console.log(`VIEWS: ${line(w)}\n  ${requests.map((q) => `${(q.at / 1000).toFixed(1)} s ${q.why}: ${q.images.map((i) => `${i.what} ${i.w}x${i.h} ${i.ms} ms`).join(", ")}`).join("\n  ")}\n  ${w.trail.join("\n  ")}`);
      assert.ok(requests.length >= 2, `decisions: ${requests.length}`);
      assert.equal(requests[0].why, "start");
      assert.equal(requests[0].images.length, 5, "four views round and the sketch at the start");
      assert.deepEqual(requests[0].images.slice(0, 4).map((i) => [i.w, i.h]), [[512, 288], [512, 288], [512, 288], [512, 288]]);
      assert.deepEqual([requests[0].images[4].w, requests[0].images[4].h], [512, 512]);
      for (const q of requests.slice(1)) assert.ok(q.images.length === 2, `later decisions: the view ahead and the sketch (${q.why}: ${q.images.length})`);
      for (let i = 1; i < requests.length; i++) assert.ok(requests[i].at - requests[i - 1].at >= DECISION_EVERY_MS - 50, `${requests[i].at - requests[i - 1].at} ms between decisions`);
      const images = requests.reduce((n, q) => n + q.images.length, 0);
      assert.equal(budget, requests.length + images, "each decision a call, each image a call");
      assert.ok(Math.max(...requests.flatMap((q) => q.images.map((i) => i.ms))) < 1500, "a view's own render time");
      assert.ok(w.worstMs < 1000, `the event loop held ${w.worstMs} ms while the views rendered`);
    } finally {
      setSearchNavigator(arena.bot, null);
    }
  });
});
