// 9c, the owner's word (2026-11-24, translated): "the portal cast does not need a fixed stand for every lava block. The
// lava lake was in a cave, long and thin, but had absolutely enough lava; the bot can also get lava from a distance,
// or dig away stone at the same height that blocks its way; if there is only a small opening it simply makes itself
// room to get at the lava. That should have worked long ago. Make sure of it with more tests with small narrow caves
// that have enough lava: there always dig out, cast the portal." In z7d-s3 (line 055c1fa) a cast at a small cave lake
// failed at step 9 (57.7 min: "no still lava of the lake in reach from a dry stand ... the 6 nearest not to be walked
// to; no stand to dig out at the back one over the lava's level either"), another at step 10 (100.0 min: "no face to
// pour against at (1,0,2) in sight"). Here small narrow caves in deepslate, each with lava enough, the bot with the
// run's kit (one water bucket, one empty bucket), the vanilla profile:
//  1. a long thin lake two wide in a cave four wide (a ledge each side), two high;
//  2. a lava channel one wide, thirty long, in a cave three wide, two high;
//  3. a lake filling a chamber's floor wall to wall, seen through a one-block window at the end of the bot's tunnel;
//  4. a narrow lake (3 by 20) a few blocks off behind the stone at the bot's level, one cell of air over it (heard);
//  5. a small cave lake (3 by 6, 18 still lava: no edge, a room beside it), two of air over it under a roof;
// The owner's fourth word (2026-11-24, translated: "even when only one block of the lava lake is visible and the rest is
// walled in, the agent should dig the lava free and cast the portal beside it as before, into a free room, dug by
// itself if need be; and remember a lava lake the first time it sees one"), the coordinator's cases:
//  6. a lake of 4 by 6 still lava all under the rock, one block of it in sight: in the floor at the end of the tunnel;
//  7. the same lake one lower, its one block in sight through a hole beyond the tunnel's end: diagonal, below the feet;
//  8. the lake of 6 first seen on a goTo leg and a mine by it (no buckets carried then), then mc.castPortal from the end
//     of a side tunnel 54 off, with the buckets: back to the lava remembered, dug free, cast there;
// and two more of the round's own:
//  9. a lake two wide filling a cave sixteen long, one cell of air over it, no ledge, the bot's tunnel at its end;
//  10. a lava channel one wide, twenty-four long, one cell of air over it, met from the side by the bot's tunnel.
// Every case ends with a portal cast. Fire resistance is worn (a touch of lava shows in the count, not as a death);
// the world is peaceful while the file runs. CAVE9C=1,3 runs only those; CAVE9C_REPS=n repeats each. 12a: the kit's buckets
// are one water bucket (the owner's word: it does the whole cast); CAST_KIT=line gives the line's (testing/castBuckets.ts).
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { castPortal } from "./castPortal";
import { mine } from "./blocks";
import { goTo } from "./nav";
import { OPEN, setPerception, VANILLA } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { bucketsLeft, castBucketGives } from "./testing/castBuckets";

let arena: Arena;
let difficulty = "easy";
const only = (process.env.CAVE9C ?? "").split(",").filter(Boolean);
const which = (n: number): boolean => only.length === 0 || only.includes(String(n));
const REPS = Math.max(1, Number(process.env.CAVE9C_REPS ?? 1));

/** The lakes' top at S.y (the scheme's y 1), the bot's feet one over it. */
const S = { x: 11800, y: 120, z: 11400 };
const BOX = { x0: S.x - 56, x1: S.x + 28, y0: S.y - 4, y1: S.y + 9, z0: S.z - 24, z1: S.z + 34 };
const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Cave9cBot");
  const said = await arena.cmd("difficulty");
  difficulty = /is (\w+)/.exec(said)?.[1]?.toLowerCase() ?? "easy";
  await arena.cmd("difficulty peaceful");
  await run(`forceload add ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`);
});

after(async () => {
  setPerception(arena.bot, OPEN);
  await fill(BOX.x0, BOX.y0, BOX.z0, BOX.x1, BOX.y1, BOX.z1, "minecraft:air").catch(() => undefined);
  await run(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd(`difficulty ${difficulty}`).catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
  const forgetCasts = await import("./castMemory").then((m) => (m as { forgetCasts?: (bot: typeof arena.bot) => void }).forgetCasts, () => undefined);
  forgetCasts?.(arena.bot);
  const forgetLakes = await import("./lavaLakes").then((m) => (m as { forgetLavaLakes?: (bot: typeof arena.bot) => void }).forgetLavaLakes, () => undefined);
  forgetLakes?.(arena.bot);
  setPerception(arena.bot, VANILLA);
});

/** Fills in slabs of y (a fill takes 32768 blocks at most). */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y += 2) {
    const top = Math.min(Math.max(y0, y1), y + 1);
    let reply = "";
    for (let attempt = 0; attempt < 40; attempt++) {
      reply = await run(`fill ${x0} ${y} ${z0} ${x1} ${top} ${z1} ${block}`);
      if (!/not loaded|position is not loaded/i.test(reply)) break;
      await sleep(250);
    }
  }
}

/** The box all deepslate, bedrock under it: rock round everything, nothing flows out. */
async function rock(): Promise<void> {
  await run(`kill @e[type=!minecraft:player,x=${BOX.x0},y=${BOX.y0},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0},dz=${BOX.z1 - BOX.z0}]`);
  await fill(BOX.x0, BOX.y0, BOX.z0, BOX.x1, BOX.y1, BOX.z1, "minecraft:deepslate");
  await fill(BOX.x0, BOX.y0, BOX.z0, BOX.x1, BOX.y0, BOX.z1, "minecraft:bedrock");
}

/** The run's kit: one water bucket, one empty bucket, blocks, pickaxes, flint and steel, food; without the buckets when `buckets` is false. */
async function kit(buckets = true): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [item, n] of [["cobblestone", 64], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["flint_and_steel", 1], ["cooked_beef", 16]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  if (buckets) for (const [item, n] of castBucketGives([["water_bucket", 1], ["bucket", 1]])) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await sleep(800);
}

/** The lake all under the rock (4 by 6 at level y, x S.x+dx..+3, z S.z-2..+3): rock over every cell of it. */
async function hiddenLake(dx: number, y: number): Promise<void> {
  await fill(S.x + dx, y, S.z - 2, S.x + dx + 3, y, S.z + 3, "minecraft:lava");
}

async function place(feet: { x: number; y: number; z: number }, probe: Vec3, name: string): Promise<void> {
  await run(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(feet.x + 0.5, feet.y, feet.z + 0.5)) < 1 && arena.bot.blockAt(probe)?.name === name, "at the start, the place loaded", 30000);
  await eventually(() => arena.bot.entity.onGround, "on the ground", 10000);
  await arena.cmd("effect give {bot} minecraft:fire_resistance 900 0 true");
  await arena.cmd("effect give {bot} minecraft:night_vision 900 0 true");
  await sleep(1200);
}

async function cast(t: { diagnostic: (s: string) => void }, label: string): Promise<{ lit: boolean; outcome: string; inLava: number }> {
  const bot = arena.bot;
  let inLava = 0;
  const where: string[] = [];
  const started = Date.now();
  // The digging's trace: each block dug, relative to S, and when.
  const digs: string[] = [];
  const onDig = (b: { position: Vec3; name: string }): void => {
    digs.push(`${((Date.now() - started) / 1000).toFixed(0)}s ${b.name}@${b.position.x - S.x},${b.position.y - S.y},${b.position.z - S.z}`);
  };
  bot.on("diggingCompleted" as never, onDig as never);
  const watch = setInterval(() => {
    if ((bot.entity as unknown as { isInLava?: boolean }).isInLava) {
      inLava++;
      const q = bot.entity.position;
      if (where.length < 6) where.push(`${((Date.now() - started) / 1000).toFixed(1)}s (${q.x.toFixed(1)}, ${q.y.toFixed(1)}, ${q.z.toFixed(1)})`);
    }
  }, 50);
  const outcome = await castPortal(arena.body.context(), { maxSeconds: 540 })
    .then(
      (r) => `lit; found: ${r.found.join(" | ")}; ${r.seconds} s; dug ${r.dug}; fetches ${JSON.stringify(r.fetches)}${r.room ? `; room ${JSON.stringify(r.room)}` : ""}`,
      (e: unknown) => {
        const data = ((e as { data?: Record<string, unknown> }).data ?? {}) as Record<string, unknown>;
        if (data.trail) t.diagnostic(`${label} trail: ${(data.trail as string[]).join(" | ")}`);
        if (data.layout) t.diagnostic(`${label} layout: ${JSON.stringify(data.layout)}`);
        const { layout, trail, ...rest } = data;
        void layout;
        void trail;
        return `error: ${e instanceof Error ? e.message : String(e)} ${JSON.stringify(rest).slice(0, 1200)}`;
      }
    )
    .finally(() => {
      clearInterval(watch);
      bot.removeListener("diggingCompleted" as never, onDig as never);
    });
  const portal = bot.findBlocks({ matching: bot.registry.blocksByName.nether_portal.id, maxDistance: 32, count: 20 }).length;
  t.diagnostic(`${label}: ${outcome.slice(0, 2500)}`);
  t.diagnostic(`${label}: ${Math.round((Date.now() - started) / 1000)} s; in lava ${inLava} samples${where.length ? ` (${where.join(", ")})` : ""}; ${portal} portal blocks; ${digs.length} blocks dug; ${bucketsLeft(bot)}`);
  t.diagnostic(`${label} digs (x,y,z from S): ${digs.slice(0, 80).join(" ")}${digs.length > 80 ? ` ... (${digs.length - 80} more)` : ""}`);
  return { lit: outcome.startsWith("lit") && portal >= 6, outcome, inLava };
}

interface Case {
  n: number;
  title: string;
  build: () => Promise<void>;
  start: { x: number; y: number; z: number };
  probe: Vec3;
  /** Before the cast (case 8: the other task, the buckets given after it). */
  before?: (t: { diagnostic: (s: string) => void }) => Promise<void>;
  buckets?: boolean;
}

const CASES: Case[] = [
  {
    n: 1,
    title: "a long thin lake two wide in a cave four wide, two high",
    build: async () => {
      await fill(S.x, S.y + 1, S.z - 6, S.x + 3, S.y + 2, S.z + 23, "minecraft:air");
      await fill(S.x + 1, S.y, S.z - 6, S.x + 2, S.y, S.z + 23, "minecraft:lava");
    },
    start: { x: S.x, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x + 1, S.y, S.z)
  },
  {
    n: 2,
    title: "a lava channel one wide, thirty long, in a cave three wide, two high",
    build: async () => {
      await fill(S.x, S.y + 1, S.z - 6, S.x + 2, S.y + 2, S.z + 23, "minecraft:air");
      await fill(S.x + 1, S.y, S.z - 6, S.x + 1, S.y, S.z + 23, "minecraft:lava");
    },
    start: { x: S.x, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x + 1, S.y, S.z)
  },
  {
    n: 3,
    title: "a lake filling a chamber's floor wall to wall, seen through a one-block window at the end of the bot's tunnel",
    build: async () => {
      await fill(S.x + 3, S.y, S.z - 5, S.x + 12, S.y, S.z + 6, "minecraft:lava");
      await fill(S.x + 3, S.y + 1, S.z - 5, S.x + 12, S.y + 3, S.z + 6, "minecraft:air");
      await fill(S.x - 6, S.y + 1, S.z, S.x + 1, S.y + 2, S.z, "minecraft:air");
      await run(`setblock ${S.x + 2} ${S.y + 2} ${S.z} minecraft:air`);
    },
    start: { x: S.x + 1, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x + 3, S.y, S.z)
  },
  {
    n: 4,
    title: "a narrow lake (3 by 20) a few blocks off behind the stone at the bot's level, one cell of air over it, heard",
    build: async () => {
      await fill(S.x + 4, S.y, S.z - 8, S.x + 6, S.y, S.z + 11, "minecraft:lava");
      await fill(S.x + 4, S.y + 1, S.z - 8, S.x + 6, S.y + 1, S.z + 11, "minecraft:air");
      await fill(S.x - 4, S.y + 1, S.z - 1, S.x, S.y + 2, S.z + 1, "minecraft:air");
    },
    start: { x: S.x, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x + 4, S.y, S.z)
  },
  {
    n: 5,
    title: "a small cave lake (3 by 6, 18 still lava), two of air over it under a roof, the bot's tunnel at its side",
    build: async () => {
      await fill(S.x + 1, S.y, S.z - 2, S.x + 3, S.y, S.z + 3, "minecraft:lava");
      await fill(S.x + 1, S.y + 1, S.z - 2, S.x + 3, S.y + 2, S.z + 3, "minecraft:air");
      await fill(S.x - 6, S.y + 1, S.z, S.x, S.y + 2, S.z, "minecraft:air");
    },
    start: { x: S.x, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x + 1, S.y, S.z)
  },
  {
    n: 6,
    title: "a lake of 4 by 6 all under the rock, one block of it in sight in the floor at the end of the tunnel",
    build: async () => {
      await hiddenLake(0, S.y);
      await fill(S.x - 8, S.y + 1, S.z, S.x, S.y + 2, S.z, "minecraft:air");
    },
    start: { x: S.x - 2, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x, S.y, S.z)
  },
  {
    n: 7,
    title: "the lake one lower, its one block in sight through a hole beyond the tunnel's end, diagonal and below the feet",
    build: async () => {
      await hiddenLake(1, S.y - 1);
      await fill(S.x - 8, S.y + 1, S.z, S.x + 1, S.y + 2, S.z, "minecraft:air");
      await run(`setblock ${S.x + 1} ${S.y} ${S.z} minecraft:air`);
    },
    start: { x: S.x - 1, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x + 1, S.y - 1, S.z)
  },
  {
    n: 8,
    title: "the lake of 6 first seen on a goTo leg and a mine by it (no buckets then), mc.castPortal 54 off at a side tunnel's end",
    build: async () => {
      await hiddenLake(0, S.y);
      await fill(S.x - 50, S.y + 1, S.z, S.x, S.y + 2, S.z, "minecraft:air");
      await fill(S.x - 50, S.y + 1, S.z - 20, S.x - 50, S.y + 2, S.z, "minecraft:air");
      await run(`setblock ${S.x - 2} ${S.y + 2} ${S.z + 1} minecraft:iron_ore`);
    },
    start: { x: S.x - 50, y: S.y + 1, z: S.z - 20 },
    probe: new Vec3(S.x - 50, S.y, S.z - 20),
    buckets: false,
    before: async (t) => {
      const ctx = arena.body.context();
      await goTo(ctx, { x: S.x - 2, y: S.y + 1, z: S.z }, { range: 0, timeoutMs: 90000 });
      await mine(ctx, { x: S.x - 2, y: S.y + 2, z: S.z + 1 });
      await sleep(1000);
      await goTo(ctx, { x: S.x - 50, y: S.y + 1, z: S.z - 20 }, { range: 0, timeoutMs: 90000 });
      for (const [item, n] of castBucketGives([["water_bucket", 1], ["bucket", 1]])) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
      await sleep(800);
      const o = await import("./perception").then((m) => m.observeAs(arena.bot));
      t.diagnostic(`8: back at the side tunnel's end ${arena.bot.entity.position}, the lava 54 off; the observation's line: ${(o as { castPlace?: string }).castPlace ?? "(none)"}`);
    }
  },
  {
    n: 9,
    title: "a lake two wide filling a cave sixteen long, one cell of air over it, no ledge, the bot's tunnel at its end",
    build: async () => {
      await fill(S.x + 1, S.y, S.z, S.x + 16, S.y, S.z + 1, "minecraft:lava");
      await fill(S.x + 1, S.y + 1, S.z, S.x + 16, S.y + 1, S.z + 1, "minecraft:air");
      await fill(S.x - 6, S.y + 1, S.z, S.x, S.y + 2, S.z, "minecraft:air");
    },
    start: { x: S.x, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x + 1, S.y, S.z)
  },
  {
    n: 10,
    title: "a lava channel one wide, twenty-four long, one cell of air over it, met from the side by the bot's tunnel",
    build: async () => {
      await fill(S.x + 1, S.y, S.z - 12, S.x + 1, S.y, S.z + 11, "minecraft:lava");
      await fill(S.x + 1, S.y + 1, S.z - 12, S.x + 1, S.y + 1, S.z + 11, "minecraft:air");
      await fill(S.x - 6, S.y + 1, S.z, S.x, S.y + 2, S.z, "minecraft:air");
    },
    start: { x: S.x, y: S.y + 1, z: S.z },
    probe: new Vec3(S.x + 1, S.y, S.z)
  }
];

for (const c of CASES) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`${c.n}${REPS > 1 ? `#${rep}` : ""}. ${c.title}: dug out, cast and lit`, { skip: !which(c.n) }, async (t) => {
      await rock();
      await c.build();
      await kit(c.buckets !== false);
      await place(c.start, c.probe, c.n === 8 ? "deepslate" : "lava");
      await c.before?.(t);
      const r = await cast(t, String(c.n));
      assert.ok(r.lit, r.outcome.slice(0, 800));
      assert.equal(r.inLava, 0, "never in the lava");
    });
  }
}
