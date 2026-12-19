// Round 5x on the server: magma cubes fought in melee to the end, the splits too, out of their
// touch and off the lava (cubeFight.ts); 12o, the owner's word: the big and medium ones and their medium splits, the small
// splits let be (smallCubes.ts: the reflex's fight ends with none but small ones left; one that strikes is struck once); and two measurements the round chose by: a big cube's touch
// on a raised shield, and a close blaze's burst with the guard's timing (shield.ts burstDue).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { parseCount } from "../eval/gameFacts";
import { watchHits, stopHits } from "../eval/hits";
import { readyShield, shieldKnobs } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("CubeFightBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await clearCubes();
});

/** Every cube in the box gone: a killed cube splits at its death's end, so killed again until none is left (5r's leftover cubes). */
async function clearCubes(): Promise<void> {
  for (let i = 0; i < 6 && (await cubesLeft()) > 0; i++) {
    await arena.cmd(`execute in minecraft:overworld run kill @e[type=minecraft:magma_cube,${box()}]`);
    await sleep(1600);
  }
}

/** The full kit as the runs carry it: iron armour with a golden helmet, a sword, three shields (one in the off hand), blocks and food. */
async function kit(): Promise<void> {
  // A fire from the file before (a player's fire ticks outlast a reconnect) put out first.
  await arena.cmd("effect give {bot} minecraft:fire_resistance 2 0 true");
  await sleep(2100);
  await h.wearIron();
  await h.give("iron_sword");
  await h.give("shield", 3);
  await h.give("cobblestone", 40);
  await h.give("cooked_beef", 16);
  await readyShield(arena.bot);
}

/** The arena's box, for the server's count of what is in it. */
function box(): string {
  const lo = arena.at(-13, -2, -13);
  return `x=${lo.x},y=${lo.y},z=${lo.z},dx=26,dy=12,dz=26`;
}

/** None left but small ones (12o): the server's count 0 twice, 2.5 s apart (a dying cube is not counted, its splits come at its death's end). */
function noneLeft(): () => Promise<boolean> {
  let zeroSince = 0;
  return async () => {
    if ((await biggerLeft()) > 0) {
      zeroSince = 0;
      return false;
    }
    zeroSince ||= Date.now();
    return Date.now() - zeroSince >= 2500;
  };
}

/** Magma cubes alive in the box, by the server's count. */
async function cubesLeft(): Promise<number> {
  return parseCount(await arena.cmd(`execute in minecraft:overworld if entity @e[type=minecraft:magma_cube,${box()}]`));
}

/** 12o: the medium and big ones alive in the box (the game's Size 1 and 3), by the server's count. */
async function biggerLeft(): Promise<number> {
  let n = 0;
  for (const size of [1, 3]) n += parseCount(await arena.cmd(`execute in minecraft:overworld if entity @e[type=minecraft:magma_cube,${box()},nbt={Size:${size}}]`));
  return n;
}

/** A magma cube at `dx, dz` from the bot: `size` the game's (big 4, medium 2, small 1). */
async function cube(dx: number, dz: number, size: 1 | 2 | 4): Promise<void> {
  const at = arena.at(dx, 0, dz);
  await h.run(`summon minecraft:magma_cube ${at.x + 0.5} ${at.y} ${at.z + 0.5} {Size:${size - 1},PersistenceRequired:1b}`);
}

interface Hurt {
  damage: string;
  cause: string | undefined;
  shield: string;
  health: number[];
  at: number[];
}

/** The reflexes on for up to `ms` or until `done`: each hurt (eval/hits.ts), the reactions started, the reflex lines, the lowest y. */
async function withReflexes(ms: number, done: () => Promise<boolean>): Promise<{ hurts: Hurt[]; started: string[]; lines: string[]; lowest: number; inLava: boolean; sizes: string[] }> {
  const bot = arena.bot;
  const hurts: Hurt[] = [];
  watchHits(bot, (type, data) => {
    if (type === "hurt" && data) hurts.push({ damage: String(data.damage), cause: (data.cause as { name?: string } | null)?.name, shield: String(data.shield), health: data.health as number[], at: data.at as number[] });
  });
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${data.name}: ${data.why}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  const cursor = arena.body.events.cursor();
  let lowest = bot.entity.position.y;
  let inLava = false;
  const sizes: string[] = [];
  try {
    arena.body.reflexes.start();
    const until = Date.now() + ms;
    let lastCheck = 0;
    while (Date.now() < until && bot.health > 0) {
      lowest = Math.min(lowest, bot.entity.position.y);
      if ((bot.entity as unknown as { isInLava?: boolean }).isInLava || bot.blockAt(bot.entity.position)?.name === "lava") inLava = true;
      if (Date.now() - lastCheck > 1000) {
        lastCheck = Date.now();
        // What the client knows of each cube's size (its metadata 16), for the record.
        if (sizes.length < 12) sizes.push(Object.values(bot.entities).filter((e) => e.name === "magma_cube").map((e) => `${e.id}:${String((e.metadata as unknown[] | undefined)?.[16])}@${e.position.distanceTo(bot.entity.position).toFixed(1)}`).join(" "));
        if (await done()) break;
      }
      await sleep(100);
    }
    await eventually(() => arena.body.reflexes.reacting === null || bot.health <= 0, "the reaction over", 45000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    stopHits(bot);
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  return { hurts, started, lines, lowest, inLava, sizes };
}

const cubeHits = (hurts: Hurt[]): Hurt[] => hurts.filter((x) => x.cause === "magma_cube");
const report = (label: string, r: Awaited<ReturnType<typeof withReflexes>>, left: number): string =>
  `${label}: cubes left ${left}; health ${Math.round(arena.bot.health)}; cube hits ${cubeHits(r.hurts).length} (shield ${JSON.stringify(cubeHits(r.hurts).map((x) => x.shield))}); all hurts ${r.hurts.map((x) => x.damage).join(",")}; lava ${r.inLava}; started ${JSON.stringify(r.started)}; ${r.lines.map((l) => l.slice(0, 260)).join(" | ")} || sizes ${r.sizes.join(" ; ")}`;

describe("magma cubes fought in melee to the end (5x; 12o: the small splits let be)", () => {
  test("one big cube 4 off: killed with its medium splits, out of its touch; no death, a few hits at most", async () => {
    await kit();
    await cube(0, 4, 4);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "magma_cube"), "the cube");
    const r = await withReflexes(60000, noneLeft());
    const left = await cubesLeft();
    console.log(report("ONE BIG", r, left));
    assert.equal(await biggerLeft(), 0, "the big one and its medium splits dead (12o: the small ones let be)");
    assert.ok(arena.bot.health > 0, "alive");
    assert.ok(cubeHits(r.hurts).length <= 4, `${cubeHits(r.hurts).length} cube hits`);
    assert.ok(r.started.some((s) => s.startsWith("fight_cubes")), JSON.stringify(r.started));
  });

  test("a big cube with two mediums: all killed with their medium splits; no flight, no death, a few hits at most", async () => {
    await kit();
    await cube(0, 4, 4);
    await cube(-3, 3, 2);
    await cube(3, 3, 2);
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "magma_cube").length >= 3, "the cubes");
    const r = await withReflexes(70000, noneLeft());
    const left = await cubesLeft();
    console.log(report("BIG AND TWO", r, left));
    assert.equal(await biggerLeft(), 0, "every big and medium one dead, the medium splits too (12o: the small ones let be)");
    assert.ok(arena.bot.health > 0, "alive");
    assert.ok(cubeHits(r.hurts).length <= 6, `${cubeHits(r.hurts).length} cube hits`);
  });

  test("cubes beside a lava edge (the floor lava from 3 west of the bot, the cubes east): killed, never into the lava", async () => {
    await kit();
    // The floor west of x -2 is lava (as the drill's shelf by the lava sea); the bot 2 from its edge.
    const lo = arena.at(-12, -1, -12);
    const hi = arena.at(-3, -1, 12);
    await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:lava`);
    await eventually(() => arena.bot.blockAt(arena.bot.entity.position.offset(-3, -1, 0).floored())?.name === "lava", "the lava at the client", 8000);
    // The cubes east of the bot, so a hit throws it towards the lava.
    await cube(3, 0, 4);
    await cube(3, 3, 2);
    await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "magma_cube").length >= 2, "the cubes");
    const r = await withReflexes(70000, noneLeft());
    const left = await cubesLeft();
    console.log(report("LAVA EDGE", r, left));
    assert.equal(r.inLava, false, "never in the lava");
    assert.ok(!r.hurts.some((x) => x.damage === "lava"), "no lava hurt");
    assert.equal(await biggerLeft(), 0, "every big and medium one dead (12o: the small ones let be)");
    assert.ok(arena.bot.health > 0, "alive");
    assert.ok(cubeHits(r.hurts).length <= 6, `${cubeHits(r.hurts).length} cube hits`);
  });
});

describe("measurements the round chose by (5x)", () => {
  test("a big cube's touch on a raised shield, against the shield down (15 s each, the bot standing, facing it)", async () => {
    await kit();
    const bot = arena.bot;
    const run = async (raised: boolean): Promise<{ hurts: number; blocked: number; lost: number }> => {
      await cube(0, 2, 4);
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "magma_cube"), "the cube");
      let blocked = 0;
      const onStatus = (p: { entityId: number; entityStatus: number }): void => {
        if (p.entityId === bot.entity.id && p.entityStatus === 29) blocked += 1;
      };
      bot._client.on("entity_status", onStatus);
      const hurts: Hurt[] = [];
      watchHits(bot, (type, data) => {
        if (type === "hurt" && data) hurts.push({ damage: String(data.damage), cause: (data.cause as { name?: string } | null)?.name, shield: String(data.shield), health: data.health as number[], at: data.at as number[] });
      });
      const from = bot.health;
      const until = Date.now() + 15000;
      try {
        while (Date.now() < until && bot.health > 0) {
          const c = Object.values(bot.entities).find((e) => e.name === "magma_cube");
          if (c) await bot.lookAt(c.position.offset(0, 1, 0), true);
          if (raised && !bot.usingHeldItem) bot.activateItem(true);
          if (bot.health < 8) await arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
          await sleep(50);
        }
      } finally {
        if (bot.usingHeldItem) bot.deactivateItem();
        bot._client.removeListener("entity_status", onStatus);
        stopHits(bot);
      }
      await clearCubes();
      return { hurts: hurts.filter((x) => x.cause === "magma_cube").length, blocked, lost: Math.round((from - bot.health) * 10) / 10 };
    };
    const up = await run(true);
    await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    const down = await run(false);
    console.log(`CUBE SHIELD up: ${JSON.stringify(up)}; down: ${JSON.stringify(down)}`);
    assert.ok(down.hurts > 0, "the cube touched the bot with the shield down");
  });

  test("a blaze 4 off, the bot idle with a shield, the reflexes on: hurts with the burst's timing against the guard before (20 s each, three times each, in turn)", { timeout: 10 * 60000 }, async () => {
    await kit();
    const bot = arena.bot;
    const run = async (burst: boolean): Promise<{ fireballs: number; fireballsUp: number; burning: number; reactions: string }> => {
      shieldKnobs.burst = burst;
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      const spot = arena.at(0, 1, 4);
      await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b}`);
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "blaze"), "the blaze");
      const timer = setInterval(() => {
        if (bot.health < 9) void arena.cmd("effect give {bot} minecraft:instant_health 1 3 true");
      }, 200);
      let r: Awaited<ReturnType<typeof withReflexes>>;
      try {
        r = await withReflexes(20000, async () => false);
      } finally {
        clearInterval(timer);
        shieldKnobs.burst = true;
      }
      await arena.cmd(`kill @e[type=minecraft:blaze,${box()}]`);
      // The fire out before the next: fire resistance a moment.
      await arena.cmd("effect give {bot} minecraft:fire_resistance 3 0 true");
      await sleep(3500);
      const fb = r.hurts.filter((x) => x.damage === "fireball");
      const names = new Map<string, number>();
      for (const st of r.started) names.set(st.split(":")[0], (names.get(st.split(":")[0]) ?? 0) + 1);
      return { fireballs: fb.length, fireballsUp: fb.filter((x) => x.shield === "up").length, burning: r.hurts.filter((x) => x.damage === "on_fire").length, reactions: [...names].map(([k, v]) => `${k} ${v}`).join(", ") };
    };
    const rows: string[] = [];
    const sum = { before: { fireballs: 0, burning: 0 }, timed: { fireballs: 0, burning: 0 } };
    for (let i = 0; i < 3; i++) {
      for (const burst of [false, true]) {
        const r = await run(burst);
        const k = burst ? "timed" : "before";
        sum[k].fireballs += r.fireballs;
        sum[k].burning += r.burning;
        rows.push(`${k} #${i + 1} ${JSON.stringify(r)}`);
      }
    }
    console.log(`BURST ${JSON.stringify(sum)} | ${rows.join(" | ")}`);
    assert.ok(rows.length === 6);
  });
});
