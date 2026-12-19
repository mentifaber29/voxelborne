// Round 10f: the look round on entering the Nether and the gaze toward a fortress recognised (netherLook.ts, the
// presenter's cosmetics.ts), and the fortress watcher's look again once chunks came (fortressSight.ts). The decisions
// pure; the presenter on mineflayer's own physics (testing/physicsRig.ts); the watcher's look on a world in memory.
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { GAZE_HOLD_MS, SURVEY_DEG_PER_S, cosmeticsRotations, gazeLook, gazeToward, lookRoundOnce, presenterLooks, rotationGap, rotationToward, surveyPitch, surveyStep, type GazeEnd, type LookRoundEnd, type Rotation } from "./cosmetics";
import { chunkWithin, forgetFortressSightings, lookDue, lookForFortress } from "./fortressSight";
import { GAZE_SAME, forgetNetherLooks, gazeWanted, lookDangerOf, netherArrival, netherLookStats, watchNetherLooks } from "./netherLook";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { physicsRig, type Packet, type Rig } from "./testing/physicsRig";
import { siteBot, siteWorld } from "./testing/siteWorld";
import { resetWarpedForest } from "./warpedForest";

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const LOOKS = new Set(["look", "position_look"]);
const rot = (p: Packet): Rotation => ({ yaw: p.params.yaw as number, pitch: p.params.pitch as number });
const P = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x, y, z });

describe("10f: the decisions", () => {
  test("an arrival in the Nether: into it from elsewhere, or a respawn there after a death; not a move inside it", () => {
    assert.equal(netherArrival("overworld", "the_nether", false), true);
    assert.equal(netherArrival("the_end", "the_nether", false), true);
    assert.equal(netherArrival("the_nether", "the_nether", false), false, "a teleport inside the Nether");
    assert.equal(netherArrival("the_nether", "the_nether", true), true, "a respawn there (an anchor)");
    assert.equal(netherArrival("the_nether", "overworld", true), false);
    assert.equal(netherArrival("overworld", "overworld", false), false);
  });

  test("the gaze once a fortress: none asked within GAZE_SAME of it", () => {
    assert.equal(gazeWanted([], P(0, 70, 0)), true);
    assert.equal(gazeWanted([P(0, 70, 0)], P(40, 60, 90)), false, "the same fortress, another part of it");
    assert.equal(gazeWanted([P(0, 70, 0)], P(GAZE_SAME + 1, 70, 0)), true, "another fortress");
  });

  test("a danger at hand holds the look round and the gaze: lava, fire, hurt, a hostile near", () => {
    const calm = { hostileNear: null, msSinceHurt: Infinity, burning: false, inLava: false };
    assert.equal(lookDangerOf(calm), null);
    assert.equal(lookDangerOf({ ...calm, inLava: true }), "in lava");
    assert.equal(lookDangerOf({ ...calm, burning: true }), "on fire");
    assert.equal(lookDangerOf({ ...calm, msSinceHurt: 1200 }), "hurt a moment ago");
    assert.equal(lookDangerOf({ ...calm, msSinceHurt: 5000 }), null);
    assert.equal(lookDangerOf({ ...calm, hostileNear: { name: "skeleton", distance: 11.4 } }), "a skeleton 11 off");
  });

  test("the look round: a full circle at SURVEY_DEG_PER_S, a run-up, no tick over 3 degrees, the pitch a little up and down", () => {
    let look: Rotation = { yaw: 30, pitch: 0 };
    let turned = 0;
    let ticks = 0;
    let fastest = 0;
    let pitchMin = Infinity;
    let pitchMax = -Infinity;
    while (turned < 360 && ticks < 1000) {
      const next = surveyStep(look, turned, 50, ticks * 50);
      fastest = Math.max(fastest, next.look.yaw - look.yaw);
      look = next.look;
      turned = next.turned;
      pitchMin = Math.min(pitchMin, look.pitch);
      pitchMax = Math.max(pitchMax, look.pitch);
      ticks += 1;
    }
    assert.equal(turned, 360);
    assert.ok(Math.abs(look.yaw - 390) < 1e-6, `round to where it began: ${look.yaw}`);
    const seconds = (ticks * 50) / 1000;
    assert.ok(seconds >= 360 / SURVEY_DEG_PER_S && seconds <= 360 / SURVEY_DEG_PER_S + 1.5, `${seconds} s`);
    assert.ok(fastest <= 3.01, `${fastest} degrees a tick`);
    assert.ok(pitchMin >= -12.01 && pitchMax <= 4.01 && pitchMin < -8 && pitchMax > 0, `pitch ${pitchMin}..${pitchMax}`);
    assert.equal(surveyPitch(0), -4);
    // The run-up: slow at first.
    assert.ok(surveyStep({ yaw: 0, pitch: -4 }, 0, 50, 0).look.yaw < 0.5);
  });

  test("the gaze's turn: eased from where it began to the point, then held there", () => {
    const from = { yaw: 0, pitch: 0 };
    const to = { yaw: 170, pitch: -20 };
    assert.deepEqual(gazeLook(from, to, 1000, 800, 1000), from);
    const mid = gazeLook(from, to, 1000, 800, 1400);
    assert.ok(mid.yaw > 40 && mid.yaw < 130);
    assert.ok(rotationGap(gazeLook(from, to, 1000, 800, 1800), to) < 1e-9);
    assert.ok(rotationGap(gazeLook(from, to, 1000, 800, 5000), to) < 1e-9);
    // The short way round.
    assert.ok(gazeLook({ yaw: 170, pitch: 0 }, { yaw: -170, pitch: 0 }, 0, 100, 100).yaw > 170);
  });

  test("the watcher looks again in the same cell once chunks came within its reach (z10a-s5's entry: the far chunks after the first look)", () => {
    const base = { eye: "1,2,3", lastEye: "1,2,3", now: 5000, lastLook: 3000, chunks: 7, lookChunks: 7 };
    assert.equal(lookDue(base), false, "the same cell, nothing new: not again within 10 s");
    assert.equal(lookDue({ ...base, chunks: 9 }), true, "chunks came");
    assert.equal(lookDue({ ...base, eye: "1,2,4" }), true, "another cell");
    assert.equal(lookDue({ ...base, now: 13_000 }), true, "10 s on");
    assert.equal(chunkWithin(P(96, 0, 0), P(0.5, 64, 8), 96), true, "96 off across");
    assert.equal(chunkWithin(P(112, 0, 0), P(0.5, 64, 8), 96), false);
    assert.equal(chunkWithin(P(-16, 0, -16), P(0.5, 64, 0.5), 96), true, "the bot's own corner");
    assert.equal(chunkWithin(P(80, 0, 80), P(8, 64, 8), 96), false, "diagonal: 72 and 72 is 102");
  });
});

/** A world in memory of netherrack under y 64 and air above, the bot at (5.5, 64, 0.5) in the Nether. */
function netherBot(): Bot & EventEmitter {
  const fixture: SiteFixture = { name: "t", dim: "the_nether", kept: { x0: -2, x1: 2, y0: 60, y1: 63, z0: -2, z1: 2 }, from: "test", palette: ["minecraft:netherrack"], rows: [] };
  for (let y = 60; y <= 63; y++) for (let z = -2; z <= 2; z++) fixture.rows.push([y, z, [[0, 5, 0]]]);
  const world = siteWorld(fixture, (_x, y) => (y <= 63 ? "minecraft:netherrack" : "minecraft:air"), 6);
  const bot = siteBot(world, new Vec3(5.5, 64, 0.5)) as Bot & EventEmitter;
  delete (bot as unknown as { on?: unknown }).on;
  Object.setPrototypeOf(bot, EventEmitter.prototype);
  EventEmitter.call(bot);
  (bot.game as { dimension: string }).dimension = "minecraft:the_nether";
  return bot;
}

describe("10f: the watcher's look after chunks came", () => {
  test("a tower of bricks whose chunk comes after a look from the same eyes is seen by the next look, not the kept one", () => {
    const bot = netherBot();
    resetWarpedForest(bot);
    forgetFortressSightings(bot);
    assert.equal(lookForFortress(bot, { mode: "vanilla" }), null, "nothing there yet");
    // The chunk 48 off comes with a tower in it (the bricks with their chunk, no block update).
    const brick = bot.registry.blocksByName.nether_bricks.defaultState as number;
    for (let y = 64; y <= 70; y++) for (let z = -1; z <= 1; z++) (bot.world as unknown as { setBlockStateId(p: Vec3, s: number): void }).setBlockStateId(new Vec3(53, y, z), brick);
    // sight.ts keeps a look round 3 s for the same eyes: without the chunk named the next look is the kept one.
    assert.equal(lookForFortress(bot, { mode: "vanilla" }), null, "no chunk told: the look kept");
    bot.emit("chunkColumnLoad", new Vec3(48, 0, -16));
    const seen = lookForFortress(bot, { mode: "vanilla" });
    assert.ok(seen, "seen after the chunk came");
    assert.equal(seen!.at.x, 53);
  });
});

/** Waits for `check`, polling. */
async function until(check: () => boolean, what: string, ms = 10_000): Promise<void> {
  const t = Date.now() + ms;
  while (!check()) {
    if (Date.now() > t) assert.fail(`timed out: ${what}`);
    await sleep(25);
  }
}

/** The sent looks from `from` on. */
const sentLooks = (r: Rig, from: number): Rotation[] => r.sent.slice(from).filter((p) => LOOKS.has(p.name)).map(rot);

/** Degrees of yaw turned one way over the looks. */
function yawTurned(looks: Rotation[]): number {
  let sum = 0;
  for (let i = 1; i < looks.length; i++) sum += looks[i].yaw - looks[i - 1].yaw;
  return sum;
}

describe("10f: the presenter's look round and gaze on mineflayer's physics", { concurrency: true }, () => {
  test("the look round: a full circle while the bot stands, a program's too, then over; the body's own look untouched", async () => {
    const r = physicsRig();
    try {
      r.host.program = true;
      await sleep(300);
      let end: LookRoundEnd | null = null;
      const from = r.sent.length;
      assert.equal(lookRoundOnce(r.bot, (e) => (end = e)), true);
      await until(() => end !== null, "the look round's end", 10_000);
      const e = end as unknown as LookRoundEnd;
      assert.equal(e.completed, true);
      assert.equal(e.turned, 360);
      assert.ok(e.ms >= 5500 && e.ms <= 8000, `${e.ms} ms`);
      const looks = sentLooks(r, from);
      const turned = yawTurned(looks);
      assert.ok(Math.abs(turned) >= 355, `the sent yaw turned ${turned.toFixed(0)} degrees`);
      let fastest = 0;
      for (let i = 1; i < looks.length; i++) fastest = Math.max(fastest, rotationGap(looks[i], looks[i - 1]));
      assert.ok(fastest <= 9, `${fastest} degrees a packet`);
      assert.equal(r.bot.entity.yaw, Math.PI, "the body's own look");
      assert.equal(r.bot.entity.pitch, 0);
      // Over: back to the asked look (a program runs: no look round of the waiting kind).
      await sleep(800);
      const s = cosmeticsRotations(r.bot);
      assert.equal(presenterLooks(r.bot)?.survey, null);
      assert.ok(s?.server && s.intended && rotationGap(s.server, s.intended) < 1e-3, JSON.stringify(s));
    } finally {
      r.end();
    }
  });

  test("the look round waits while a danger is at hand, and in a reflex; then goes on", async () => {
    const r = physicsRig();
    try {
      r.host.program = true;
      await sleep(300);
      r.host.hazard = "a skeleton 9 off";
      let end: LookRoundEnd | null = null;
      lookRoundOnce(r.bot, (e) => (end = e));
      await sleep(1200);
      assert.notEqual(cosmeticsRotations(r.bot)?.mode, "survey");
      assert.equal(presenterLooks(r.bot)?.survey?.turned, 0, "not begun");
      r.host.hazard = null;
      await until(() => (presenterLooks(r.bot)?.survey?.turned ?? 0) > 60, "turning");
      r.host.reflex = true;
      await sleep(300);
      const held = presenterLooks(r.bot)?.survey?.turned ?? 0;
      assert.equal(cosmeticsRotations(r.bot)?.mode, "exact");
      await sleep(600);
      assert.equal(presenterLooks(r.bot)?.survey?.turned, held, "held in the reflex");
      r.host.reflex = false;
      await until(() => end !== null, "the end", 10_000);
      assert.equal((end as unknown as LookRoundEnd).completed, true);
    } finally {
      r.end();
    }
  });

  test("a walk pauses the look round (the walk's look); once the bot stands it turns back to where it stopped and goes on: the whole circle", async () => {
    const r = physicsRig();
    try {
      await sleep(300);
      let end: LookRoundEnd | null = null;
      // The sectors of 10 degrees the look the server has pointed into while presenting the look round.
      const sectors = new Set<number>();
      const tick = (): void => {
        const s = cosmeticsRotations(r.bot);
        if (s?.mode === "survey" && s.server) sectors.add(Math.floor((((s.server.yaw % 360) + 360) % 360) / 10));
      };
      r.bot.on("physicsTick", tick);
      lookRoundOnce(r.bot, (e) => (end = e));
      await until(() => (presenterLooks(r.bot)?.survey?.turned ?? 0) > 100, "begun");
      // A walk west, the look round having turned past it.
      r.walk([1, 2, 3, 4, 5, 6].map((i) => new Vec3(0.5 - i, 64, 0.5)));
      await sleep(300);
      const during = presenterLooks(r.bot)?.survey?.turned ?? 0;
      assert.equal(cosmeticsRotations(r.bot)?.mode, "walk");
      await sleep(300);
      assert.equal(presenterLooks(r.bot)?.survey?.turned, during, "paused on the walk");
      await until(() => end !== null, "the end after the walk", 15_000);
      r.bot.removeListener("physicsTick", tick);
      assert.equal((end as unknown as LookRoundEnd).completed, true);
      assert.ok(sectors.size >= 35, `the round's own looks covered ${sectors.size} of 36 sectors`);
    } finally {
      r.end();
    }
  });

  test("the gaze: the sent look turns to the point and holds; over a walk's look too; the body's own look untouched", async () => {
    const r = physicsRig();
    try {
      await sleep(300);
      const point = new Vec3(-40, 80, -60);
      let end: GazeEnd | null = null;
      assert.equal(gazeToward(r.bot, point, "fortress", (e) => (end = e)), true);
      await until(() => cosmeticsRotations(r.bot)?.mode === "gaze", "gazing", 2000);
      const aim = (): Rotation => rotationToward(r.bot.entity.position.offset(0, 1.62, 0), point, cosmeticsRotations(r.bot)?.server?.yaw ?? 0);
      await sleep(1700);
      const on = cosmeticsRotations(r.bot)?.server as Rotation;
      assert.ok(rotationGap(on, aim()) < 1, `on the point: ${JSON.stringify(on)} against ${JSON.stringify(aim())}`);
      await until(() => end !== null, "the gaze's end", 6000);
      const e = end as unknown as GazeEnd;
      assert.equal(e.presented, true);
      assert.ok(e.heldMs >= GAZE_HOLD_MS - 100, `${e.heldMs}`);
      assert.equal(r.bot.entity.yaw, Math.PI, "the body's own look");
      // Over a walk.
      let walkEnd: GazeEnd | null = null;
      r.walk([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((i) => new Vec3(0.5 + i, 64, 0.5)));
      await until(() => cosmeticsRotations(r.bot)?.mode === "walk", "walking", 2000);
      gazeToward(r.bot, new Vec3(-30, 64, 0.5), "behind", (x) => (walkEnd = x));
      await until(() => cosmeticsRotations(r.bot)?.mode === "gaze", "gazing on the walk", 2000);
      assert.ok(r.bot.pathfinder.isMoving(), "still walking");
      await until(() => walkEnd !== null, "its end", 6000);
      assert.equal((walkEnd as unknown as GazeEnd).presented, true);
    } finally {
      r.end();
    }
  });

  test("the gaze waits while a danger is at hand, and with an enderman near; made once they are gone", async () => {
    const r = physicsRig();
    try {
      await sleep(300);
      r.host.hazard = "on fire";
      let end: GazeEnd | null = null;
      gazeToward(r.bot, new Vec3(30, 70, 30), "fortress", (e) => (end = e));
      await sleep(1000);
      assert.notEqual(cosmeticsRotations(r.bot)?.mode, "gaze");
      r.host.hazard = null;
      (r.bot.entities as Record<number, unknown>)[9] = { id: 9, name: "enderman", position: new Vec3(40, 64, 0), type: "hostile" };
      await sleep(1000);
      assert.equal(cosmeticsRotations(r.bot)?.mode, "exact", "an enderman near: exact");
      assert.equal(end, null);
      delete r.bot.entities[9];
      await until(() => end !== null, "made", 8000);
      const e = end as unknown as GazeEnd;
      assert.equal(e.presented, true);
      assert.ok(e.waitedMs >= 1900, `${e.waitedMs}`);
    } finally {
      r.end();
    }
  });

  test("an action in the look round: the server gets the asked look first", async () => {
    const r = physicsRig();
    try {
      await sleep(300);
      lookRoundOnce(r.bot);
      await until(() => (presenterLooks(r.bot)?.survey?.turned ?? 0) > 90, "turned a quarter");
      const askedAt = r.asked.length;
      const sentAt = r.sent.length;
      r.bot._client.write("block_dig", { status: 0, location: new Vec3(1, 63, 1), face: 1, sequence: 1 });
      const at = r.sent.findIndex((p, i) => i >= sentAt && p.name === "block_dig");
      let server: Rotation | null = null;
      for (let i = at - 1; i >= 0 && !server; i--) if (LOOKS.has(r.sent[i].name)) server = rot(r.sent[i]);
      let asked: Rotation | null = null;
      for (let i = askedAt - 1; i >= 0 && !asked; i--) if (LOOKS.has(r.asked[i].name)) asked = rot(r.asked[i]);
      assert.ok(server && asked && rotationGap(server, asked) < 1e-3, `${JSON.stringify(server)} against ${JSON.stringify(asked)}`);
    } finally {
      r.end();
    }
  });
});

describe("10f: netherLook on the presenter", () => {
  /** The rig as an arrival sees it: a respawn packet, then the first position. */
  const arrive = (r: Rig, dimension: string): void => {
    r.bot.emit("respawn");
    (r.bot.game as { dimension: string }).dimension = dimension;
    r.bot.emit("forcedMove");
  };

  test("a look round on entering the Nether, none on a move inside it; one after a death there; ended when the Nether is left", async () => {
    const r = physicsRig();
    try {
      watchNetherLooks(r.bot);
      const told: Array<Record<string, unknown>> = [];
      r.bot.on("nether_look" as never, ((d: Record<string, unknown>) => told.push(d)) as never);
      arrive(r, "the_nether");
      assert.equal(netherLookStats(r.bot).lookRounds, 1);
      assert.ok(presenterLooks(r.bot)?.survey, "asked");
      assert.equal(told[0]?.phase, "asked");
      arrive(r, "the_nether");
      assert.equal(netherLookStats(r.bot).lookRounds, 1, "a move inside the Nether: none");
      r.bot.emit("death");
      arrive(r, "the_nether");
      assert.equal(netherLookStats(r.bot).lookRounds, 2, "a respawn there after a death");
      arrive(r, "overworld");
      assert.equal(presenterLooks(r.bot)?.survey, null, "the Nether left: over");
      const ended = told.filter((d) => d.phase === "end");
      assert.equal(ended.at(-1)?.why, "left the Nether");
      assert.equal(ended.at(-1)?.completed, false);
    } finally {
      r.end();
    }
  });

  test("a fortress recognised: one gaze for it, none for another part of it, one for another fortress; again on a new arrival", async () => {
    const r = physicsRig();
    try {
      watchNetherLooks(r.bot);
      (r.bot.game as { dimension: string }).dimension = "the_nether";
      forgetNetherLooks(r.bot);
      const seen = (x: number, z: number): boolean => r.bot.emit("fortress_seen" as never, { at: P(x, 70, z), from: P(0, 64, 0), distance: Math.hypot(x, z) } as never);
      seen(60, 40);
      assert.equal(netherLookStats(r.bot).gazes, 1);
      assert.equal(presenterLooks(r.bot)?.gazes.length, 1);
      seen(120, 90);
      assert.equal(netherLookStats(r.bot).gazes, 1, "the same fortress");
      seen(400, -300);
      assert.equal(netherLookStats(r.bot).gazes, 2, "another fortress");
      arrive(r, "overworld");
      arrive(r, "the_nether");
      seen(60, 40);
      assert.equal(netherLookStats(r.bot).gazes, 3, "a new arrival: looked at again");
      // Not in the overworld.
      arrive(r, "overworld");
      seen(900, 900);
      assert.equal(netherLookStats(r.bot).gazes, 3);
    } finally {
      r.end();
    }
  });
});
