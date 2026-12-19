// Server tests of phase 4k: the dragon sitting on the exit portal, held there with the game's own
// phase (as 4b's tests in setup.itest.ts): that the bot knows it sits for the whole of it, that
// attack gets under its head from low ground, and that the bot does not stay in its reach.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { attack } from "./combat";
import { shoot } from "./archery";
import { Vec3 } from "vec3";
import { dragonHead, dragonHeadStand, dragonPhase, headStandFeet, highestSafeFeet, outOfDragonReach, perchedDragonNear } from "./dragon";
import { WAIT_RADIUS, comingBreath, lastBreathSteps } from "./dragonFight";
import { breathCloudAround } from "./breath";
import { entityInReach } from "./vanilla";
import { ActionError } from "./errors";
import { nearbyEntities } from "./observe";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const data = async (path: string): Promise<number> => Number((await inEnd(`data get entity @e[type=minecraft:ender_dragon,limit=1] ${path}`)).replace(/^.*entity data: /, "").replace(/[fd]$/, ""));
const SITTING = new Set([5, 6, 7]);
const dragon = (): ReturnType<typeof nearbyEntities>[number] | undefined => nearbyEntities(bot, { name: "ender_dragon", maxDistance: 300 })[0];

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "DragonTestBot" });
  bot.on("error", () => undefined);
});

after(async () => {
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

/**
 * The dragon held sitting: its phase merged every 300 ms, and its own AI off (old5b, docs/phases/old5b.md). With the merges
 * alone its AI took off between them now and then (4n's note below): in old5's dr3 the body read no sitting dragon in 55 of the
 * bump walk's 70 samples, and in old5's review the attack from 7 below stood at 66 beside a dragon read at 69.7 (the round's
 * point 8). `NoAI` keeps it where it sat; a hit's take-off (a quarter of its health while it sits) is merged back by the
 * interval. The stop clears the interval and gives the dragon its AI again (a breath needs it: the sitting phases run on it).
 * Without its AI it no longer turns its head to the bot (the scanning phase did, before old5b): it is turned toward `face`, the
 * place the case puts the bot (old5b's dw2: held facing west, its head over the island's own ground at 66 and not over the case's
 * pit east of the portal, the attack stood at 67 out of the head's reach across, 22d, and the case's rule of the pit failed).
 * It is turned with its AI on, kept turned so for a second (the game moves its parts from its heading of the last ticks), and
 * held then: without its AI the game does not move its parts after a turn (dw3 and dw4: turned while held, the bot under the
 * head the client reckons from its heading, in reach and swinging, and no hit taken in 20 s and 60 s).
 */
async function holdSitting(face: { x: number; z: number }): Promise<() => Promise<void>> {
  const at = dragon()?.position ?? { x: 0, z: 0 };
  // The head is at (sin yaw, -cos yaw) * 6.5 from the dragon's middle, the game's yaw in degrees (dragon.ts dragonHead).
  const yaw = (Math.atan2(face.x - at.x, -(face.z - at.z)) * 180) / Math.PI;
  const turn = `Rotation:[${yaw.toFixed(1)}f,0f]`;
  await inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:0b,DragonPhase:6,${turn}}`).catch(() => undefined);
  for (let i = 0; i < 10; i++) {
    await sleep(100);
    await inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:6,${turn}}`).catch(() => undefined);
  }
  await inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:1b,DragonPhase:6,${turn}}`).catch(() => undefined);
  const hold = setInterval(() => void inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:6}").catch(() => undefined), 300);
  let stopped = false;
  return async () => {
    clearInterval(hold);
    if (stopped) return;
    stopped = true;
    await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {NoAI:0b}").catch(() => undefined);
  };
}

/** old5b: the dragon read sitting at the client (its phase's flag), within 5 s; asserted, else the case is not there. */
async function readSitting(what: string): Promise<void> {
  const by = Date.now() + 5000;
  while (Date.now() < by && dragon()?.perched !== true) await sleep(100);
  assert.ok(dragon()?.perched === true, `the dragon read sitting at the client ${what}: ${dragon() ? `phase flag off at ${dragon()!.position}` : "no dragon seen"}`);
}

/** The End with no crystals, the bot kept alive, the dragon brought down onto the portal and held sitting. Returns the hold's stop. */
async function dragonSitting(give: Array<{ item: string; count: number }>, face: { x: number; z: number }): Promise<() => Promise<void>> {
  await prepareBot(bot, rcon, { end: { crystals: false }, give }, undefined, trace);
  for (const e of ["resistance 300 4", "fire_resistance 300 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
  const deadline = Date.now() + 90000;
  while (Date.now() < deadline && !SITTING.has(await data("DragonPhase"))) await sleep(500);
  assert.ok(SITTING.has(await data("DragonPhase")), `the dragon sat down: phase ${await data("DragonPhase")}`);
  // Every 300 ms (1500 before 4n): between merges its own AI took off now and then, the attack
  // followed it in flight up the island's end stone, and it sat down again beside the bot (4n: feet
  // at 66 once in 10 runs of the climbing test, the dragon read not sitting just before). old5b: and without its AI, its head
  // turned toward where the case puts the bot.
  return await holdSitting(face);
}

/**
 * A floor of end stone at 64 round the portal out to 15 (the portal and its pillar kept), air over it
 * to 72: the ground in front of the sitting dragon's head at 64 wherever it faces, so its breath's
 * cloud is at 65, the height of the stand under the head (feet up to 65.3 under a dragon at 69.1), as
 * on the island's ground beside the portal (4p).
 */
async function floorAt64(): Promise<void> {
  // old5b: solid down to the island's ground, not a lid over air (old5b's dw1: the dragon's wings threw the bot off the floor at
  // 15, and its way back to the head went in under the floor, in the 2-high gap over the island's ground at 61, to feet 62 under
  // the head: "out of reach ... the bot builds nothing to get to it", never back at the head).
  await inEnd("fill -15 56 -15 15 63 15 minecraft:end_stone replace minecraft:air");
  await inEnd("fill -15 64 -15 15 64 15 minecraft:end_stone replace minecraft:air");
  for (const block of ["end_stone", "cobblestone"]) await inEnd(`fill -15 65 -15 15 72 15 minecraft:air replace minecraft:${block}`);
}

/** What the pathfinder and the hand did, in time (4n): paths and resets, the hand, the swings. */
function watchTimeline(): { stop: () => string[] } {
  const start = Date.now();
  const events: string[] = [];
  let lastWhat = "";
  let repeats = 0;
  const note = (what: string): void => {
    // The same event again (a dynamic goal's path every tick, the hand's two updates after a swing): counted.
    if (what === lastWhat) {
      repeats++;
      return;
    }
    if (repeats > 0) events.push(`x${repeats + 1}`);
    lastWhat = what;
    repeats = 0;
    const p = bot.entity.position;
    if (events.length < 240) events.push(`${((Date.now() - start) / 1000).toFixed(1)} ${what}@${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}${bot.entity.onGround ? "g" : "a"}`);
  };
  const onUpdate = (r: { status: string }): void => note(`path ${r.status}`);
  const onReset = (reason: string): void => note(`reset ${reason}`);
  const onReached = (): void => note("reached");
  const onHeld = (): void => note(`hand ${(bot.heldItem?.name ?? "none").slice(0, 6)}`);
  bot.on("path_update", onUpdate);
  bot.on("path_reset", onReset);
  bot.on("goal_reached", onReached);
  bot.on("heldItemChanged", onHeld);
  const attackBefore = bot.attack;
  bot.attack = ((target: never) => {
    note("swing");
    return attackBefore.call(bot, target);
  }) as typeof bot.attack;
  return {
    stop: () => {
      bot.attack = attackBefore;
      bot.off("path_update", onUpdate);
      bot.off("path_reset", onReset);
      bot.off("goal_reached", onReached);
      bot.off("heldItemChanged", onHeld);
      return events;
    }
  };
}

test("the dragon sitting on the exit portal of itself (not held) reads as perched while the game has it sitting, and shoot refuses it", async () => {
  await prepareBot(bot, rcon, { end: { crystals: false }, give: [{ item: "minecraft:bow", count: 1 }, { item: "minecraft:arrow", count: 16 }] }, undefined, trace);
  for (const e of ["resistance 300 4", "fire_resistance 300 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const body = new Body(bot, { reflexes: false });
  try {
    await inEnd(`tp ${bot.username} 16.5 75 0.5`);
    await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
    const deadline = Date.now() + 90000;
    while (Date.now() < deadline && !SITTING.has(await data("DragonPhase"))) await sleep(300);
    // Then as the game has it, for 8 s: each sample the server's phase beside the client's flag.
    const samples: string[] = [];
    let refused = false;
    for (let i = 0; i < 32; i++) {
      const sitting = SITTING.has(await data("DragonPhase"));
      let perched = dragon()?.perched === true;
      // At a change of phase the client hears of it a tick or two after the server answers RCON
      // (the shards of 4l: one "S_" at the first sample after it sat): the flag a moment later.
      if (perched !== sitting) {
        await sleep(200);
        perched = dragon()?.perched === true;
      }
      samples.push(`${sitting ? "S" : "-"}${perched ? "p" : "_"}`);
      if (sitting && perched && !refused) {
        const d = bot.entities[dragon()!.id];
        await assert.rejects(shoot(body.context(), d, { shots: 1, waitForLineMs: 500 }), (e: unknown) => e instanceof ActionError && /sits on the exit portal/.test(e.message));
        refused = true;
      }
      await sleep(250);
    }
    // Before 4k: from where it was and the client's last speed of it, which stays at the last one sent.
    const sat = samples.filter((x) => x.startsWith("S"));
    assert.ok(sat.length >= 8, `it sat for 2 s of the 8 at least: ${samples.join(" ")}`);
    assert.ok(sat.every((x) => x === "Sp") && samples.every((x) => x.startsWith("S") || x.endsWith("_")), `the flag as the game's phase (S sitting, p perched): ${samples.join(" ")}`);
    assert.ok(refused, "shoot refused it while it sat");
  } finally {
    await rcon.send(`effect clear ${bot.username}`);
  }
});

test("attack at the sitting dragon from ground 7 below its head: up to under the head, no higher than its reach allows, and hits the head", async (t) => {
  const release = await dragonSitting([
    { item: "minecraft:iron_sword", count: 1 },
    { item: "minecraft:cobblestone", count: 32 },
    { item: "minecraft:diamond_pickaxe", count: 1 }
  ], { x: 11.5, z: 0.5 });
  const body = new Body(bot, { reflexes: false });
  try {
    const dragonY = await data("Pos[1]");
    // A pit east of the portal, its floor at 61 (feet 62): from there the head (about 68) is out of a
    // player's reach, and the way up to it is built.
    await inEnd("fill 4 62 -6 14 70 6 minecraft:air");
    await inEnd("fill 4 61 -6 14 61 6 minecraft:end_stone");
    await inEnd(`tp ${bot.username} 11.5 62 0.5`);
    await sleep(3000);
    await readSitting("before the attack");
    let highest = Number.NEGATIVE_INFINITY;
    const above: string[] = [];
    const states = new Map<string, number>();
    let notSitting = 0;
    const drops: number[] = [];
    let watching = true;
    const watch = (async () => {
      let last = await data("Health");
      while (watching) {
        await sleep(300);
        // The rule is for while it sits: a sample while it reads as flying is the hold's gap, not the attack's.
        if (dragon()?.perched) highest = Math.max(highest, bot.entity.onGround ? bot.entity.position.y : Number.NEGATIVE_INFINITY);
        else notSitting++;
        // What the bot was doing, every 300 ms (4n): in reach of the head, on the ground, walking, holding.
        const d = dragon();
        if (d) {
          const r = entityInReach(bot, { id: d.id + 1 } as never);
          const key = `${r.ok ? "R" : "-"}${bot.entity.onGround ? "g" : "a"}${bot.pathfinder.isMoving() ? "m" : "."}${(bot.heldItem?.name ?? "none").slice(0, 4)}@${bot.entity.position.y.toFixed(1)}`;
          states.set(key, (states.get(key) ?? 0) + 1);
        }
        // Above the reach's limit: how it got there (4n: feet at 66 beside a dragon at 69.2 once).
        if (bot.entity.onGround && bot.entity.position.y > highestSafeFeet(dragonY) + 0.05 && above.length < 8) {
          const p = bot.entity.position;
          above.push(`${p.x.toFixed(1)},${p.y.toFixed(2)},${p.z.toFixed(1)} ${bot.heldItem?.name ?? "nothing"}${bot.pathfinder.isMoving() ? " moving" : ""} under ${bot.blockAt(p.offset(0, -0.5, 0))?.name}`);
        }
        const now = await data("Health");
        if (now < last) drops.push(Math.round((last - now) * 100) / 100);
        last = now;
      }
    })();
    // What the pathfinder and the hand did, in time (4n: 1 run in 10 got no hit, the bot on the
    // ground at 63 out of reach with the pathfinder not moving).
    const timeline = watchTimeline();
    let outcome = "";
    try {
      outcome = await attack(body.context(), dragon()!.id, { timeoutMs: 20000, heal: false }).then(
        (r) => JSON.stringify(r),
        (e) => (e instanceof Error ? e.message : String(e))
      );
    } finally {
      watching = false;
      await watch;
    }
    const events = timeline.stop();
    t.diagnostic(`the dragon lost ${JSON.stringify(drops)}; feet up to ${highest.toFixed(2)}; ${outcome}${above.length > 0 ? `; above the limit at ${above.join(" | ")}` : ""}; ${notSitting} samples while it read as not sitting; states (R in reach, g on the ground, m walking, the hand @ feet) ${[...states].map(([k, v]) => `${k} x${v}`).join(" ")}`);
    t.diagnostic(`events (s, what, @ x,feet,z, g on the ground) ${events.join(" | ")}`);
    // Before 4k: "stayed out of reach (... the bot builds nothing to get to it)", no hit.
    assert.ok(drops.some((x) => x >= 3.5), `hits on the head: the dragon lost ${JSON.stringify(drops)}; ${outcome}; the bot at ${bot.entity.position}`);
    assert.ok(highest <= highestSafeFeet(dragonY) + 0.05, `feet up to ${highest.toFixed(2)} beside a dragon at ${dragonY.toFixed(1)} (at most ${highestSafeFeet(dragonY).toFixed(2)})`);
  } finally {
    await release();
    await rcon.send(`effect clear ${bot.username}`);
  }
});

test("measured: the sitting dragon's breath, its cloud against the head and the stand under it, when it comes, first hurts and goes", async (t) => {
  // 4p: p2-g2's 7 hits at the head were radius-5 clouds while it sat breathing (phase 5).
  const release = await dragonSitting([{ item: "minecraft:iron_sword", count: 1 }], { x: 14.5, z: 0.5 });
  await rcon.send(`effect clear ${bot.username}`);
  try {
    await floorAt64();
    await inEnd(`tp ${bot.username} 14.5 65 0.5`);
    await sleep(3000);
    await readSitting("before its breath is measured");
    const d = dragon()!;
    const entity = bot.entities[d.id];
    // Where the breath will be (2.5 out in front of the head, radius 5), at its far edge: 13 out from
    // the dragon's middle along its head, out of its reach (12.5) but in the cloud from its start.
    // (Under the head the stand is in the reach of a dragon that turns: a first try there killed the bot.)
    const stand = dragonHeadStand(entity);
    const h = dragonHead(entity);
    const out = new Vec3(h.x - entity.position.x, 0, h.z - entity.position.z).normalize();
    const spot = entity.position.offset(out.x * 13, 0, out.z * 13);
    let ground = 62;
    for (let y = 75; y > 55; y--) {
      const below = bot.blockAt(new Vec3(Math.floor(spot.x), y - 1, Math.floor(spot.z)));
      const feet = bot.blockAt(new Vec3(Math.floor(spot.x), y, Math.floor(spot.z)));
      const top = bot.blockAt(new Vec3(Math.floor(spot.x), y + 1, Math.floor(spot.z)));
      if (below?.boundingBox === "block" && feet?.boundingBox === "empty" && top?.boundingBox === "empty") {
        ground = y;
        break;
      }
    }
    await inEnd(`tp ${bot.username} ${spot.x.toFixed(2)} ${ground} ${spot.z.toFixed(2)}`);
    await sleep(1500);
    await release();
    const head0 = dragonHead(entity);
    const hurts: number[] = [];
    const before: number[] = [];
    let last = bot.health;
    const onHealth = (): void => {
      // A hurt while the cloud is there (the dragon's own hits at the head are counted apart).
      if (bot.health < last - 0.1) (Object.values(bot.entities).some((e) => e.name === "area_effect_cloud") ? hurts : before).push(Date.now());
      last = bot.health;
    };
    bot.on("health", onHealth);
    await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:5}");
    const t0 = Date.now();
    const lines: string[] = [];
    let cloudSeen: number | null = null;
    let cloudGone: number | null = null;
    let cloudAt: Vec3 | null = null;
    let radius: unknown = null;
    let tookOut = false;
    let phases = "";
    let lastPhase = -1;
    while (Date.now() - t0 < 16000) {
      const cloud = Object.values(bot.entities).find((e) => e.name === "area_effect_cloud");
      if (cloud && cloudSeen === null) {
        cloudSeen = Date.now() - t0;
        cloudAt = cloud.position.clone();
        radius = (cloud.metadata as unknown[])[8];
      }
      if (!cloud && cloudSeen !== null && cloudGone === null) cloudGone = Date.now() - t0;
      // Out of it after two hurts, to see the rest of its life from outside.
      if (hurts.length >= 2 && !tookOut) {
        tookOut = true;
        await inEnd(`tp ${bot.username} 13.5 62 5.5`);
      }
      const phase = await data("DragonPhase");
      if (phase !== lastPhase) phases += ` ${phase}@${((Date.now() - t0) / 1000).toFixed(1)}`;
      lastPhase = phase;
      await sleep(100);
    }
    bot.removeListener("health", onHealth);
    const head = dragonHead(entity);
    const rel = (p: Vec3 | null): string => (p ? `(${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})` : "none");
    const along = cloudAt ? Math.round(Math.hypot(cloudAt.x - head0.x, cloudAt.z - head0.z) * 10) / 10 : null;
    const fromStand = cloudAt ? Math.round(Math.hypot(cloudAt.x - stand.x, cloudAt.z - stand.z) * 10) / 10 : null;
    lines.push(`the dragon at ${rel(entity.position)}, its head (the client's) ${rel(head0)} then ${rel(head)}; the stand ${rel(stand)} (feet up to ${headStandFeet(entity.position.y).toFixed(2)})`);
    lines.push(`phases${phases}; the cloud at the client after ${cloudSeen} ms, at ${rel(cloudAt)}, radius ${String(radius)}, ${along} across from the head, ${fromStand} from the stand; gone after ${cloudGone} ms`);
    const fromBot = cloudAt ? Math.round(Math.hypot(cloudAt.x - spot.x, cloudAt.z - spot.z) * 10) / 10 : null;
    lines.push(`the bot's feet at ${ground}, ${fromBot} from the cloud's middle; hurts with the cloud there at ${hurts.map((h) => h - t0).join(", ")} ms after the phase was set (${hurts.map((h) => h - t0 - (cloudSeen ?? 0)).join(", ")} after the cloud came); without it at ${before.map((h) => h - t0).join(", ")}`);
    t.diagnostic(lines.join(" | "));
    assert.ok(cloudSeen !== null, "a cloud came");
  } finally {
    await release();
    await inEnd("kill @e[type=minecraft:area_effect_cloud]");
    await rcon.send(`effect clear ${bot.username}`);
  }
});

test("on a pillar beside the portal as the dragon sits there: the reflexes take the bot down out of its reach", async () => {
  const release = await dragonSitting([{ item: "minecraft:diamond_pickaxe", count: 1 }, { item: "minecraft:cobblestone", count: 16 }], { x: 6.5, z: 6.5 });
  const body = new Body(bot, { reflexes: false });
  try {
    const dragonY = await data("Pos[1]");
    // A one-wide pillar 9 out from the portal's middle, its top 3 above the head and neck's reach.
    await inEnd("fill 6 60 6 6 66 6 minecraft:cobblestone");
    await inEnd("fill 6 67 6 6 70 6 minecraft:air");
    await inEnd(`tp ${bot.username} 6.5 67 6.5`);
    const settle = Date.now() + 8000;
    while (Date.now() < settle && !(bot.entity.onGround && Math.abs(bot.entity.position.y - 67) < 0.1)) await sleep(100);
    assert.ok(Math.abs(bot.entity.position.y - 67) < 0.1, `on the pillar: ${bot.entity.position}`);
    await readSitting("before the reflexes start");
    const cursor = body.events.cursor();
    body.reflexes.start();
    const until = Date.now() + 15000;
    const safe = highestSafeFeet(dragonY);
    while (Date.now() < until && !(bot.entity.onGround && bot.entity.position.y <= safe + 0.05)) await sleep(100);
    await body.reflexes.settled();
    const lines = body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    // Before 4k: nothing, the bot stays on the pillar in its reach.
    assert.ok(bot.entity.position.y <= safe + 0.05, `down to ${bot.entity.position.y.toFixed(2)} (at most ${safe.toFixed(2)}); ${JSON.stringify(lines)}`);
    assert.match(lines.join(" | "), /out_of_dragon_reach: .*out of its reach at/);
  } finally {
    body.reflexes.stop();
    await release();
    await inEnd("fill 6 60 6 6 70 6 minecraft:air replace minecraft:cobblestone");
    await rcon.send(`effect clear ${bot.username}`);
  }
});

test("at the sitting dragon's head, its breath comes: the attack steps out of it before it hurts, waits out of it, and is back at the head once it has gone", async (t) => {
  // 4p: p2-g2 took 7 hits of 2.5 from the sitting dragon's breath at its head (the breath reflex's
  // grace there, before 4p, let the attack hit on in it for 2.5 s). A player steps out of the breath
  // while it is there and back in between its puffs. Before 4p this test was the grace's: hits in the
  // breath before the reflex took the bot out.
  const release = await dragonSitting([
    { item: "minecraft:iron_sword", count: 1 },
    { item: "minecraft:cobblestone", count: 32 },
    { item: "minecraft:diamond_pickaxe", count: 1 }
  ], { x: 11.5, z: 0.5 });
  // No resistance: the breath's hurts are the test. Health from the start, and regeneration against
  // the dragon's own knocks at the head (counted apart: out of the cloud).
  await rcon.send(`effect clear ${bot.username}`);
  await rcon.send(`effect give ${bot.username} minecraft:instant_health 1 10 true`);
  await rcon.send(`effect give ${bot.username} minecraft:regeneration 300 2 true`);
  // Iron armour, as in the g2 runs (the dragon's knocks at the head took 6 a hit without it).
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
  const body = new Body(bot, { reflexes: false });
  let held: (() => Promise<void>) | null = release;
  try {
    await floorAt64();
    await inEnd(`tp ${bot.username} 11.5 65 0.5`);
    await sleep(3000);
    await readSitting("before the attack");
    const drops: Array<{ t: number; loss: number }> = [];
    let watching = true;
    const watch = (async () => {
      let last = await data("Health");
      while (watching) {
        await sleep(200);
        const now = await data("Health");
        if (now < last) drops.push({ t: Date.now(), loss: Math.round((last - now) * 100) / 100 });
        last = now;
      }
    })();
    const hurts: Array<{ t: number; inCloud: boolean }> = [];
    let lastHealth = bot.health;
    const onHealth = (): void => {
      if (bot.health < lastHealth - 0.1) hurts.push({ t: Date.now(), inCloud: breathCloudAround(bot) !== null });
      lastHealth = bot.health;
    };
    bot.on("health", onHealth);
    const cursor = body.events.cursor();
    body.reflexes.start();
    const program = body.runProgram(`const d = mc.nearbyEntities({ name: "ender_dragon", maxDistance: 64 })[0]; return await mc.attack(d.id, { timeoutMs: 80000 });`, { timeoutMs: 85000 });
    let cloudAt = 0;
    let goneAt = 0;
    let outAt = 0;
    let inMs = 0;
    let backAtHead = 0;
    let inAtStart = false;
    let foreseen = "";
    let atHeadAtPhase = false;
    const trail: string[] = [];
    let outcome = "";
    let fromMiddle: number | null = null;
    try {
      // At the head first, hitting. old5b: what the bot did meanwhile, every second (dw3: no hit in 60 s, nothing said).
      const until = Date.now() + 60000;
      const first: string[] = [];
      let firstAt = 0;
      while (Date.now() < until && !drops.some((h) => h.loss >= 5.5)) {
        if (Date.now() - firstAt >= 1000) {
          firstAt = Date.now();
          const d = dragon();
          const e = d ? bot.entities[d.id] : undefined;
          const q = bot.entity.position;
          const h = e ? dragonHead(e) : null;
          first.push(`${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)}${bot.entity.onGround ? "g" : "a"} hp${bot.health.toFixed(0)} ${d?.perched ? "p" : "-"}${h ? ` head ${h.x.toFixed(1)},${h.y.toFixed(1)},${h.z.toFixed(1)} ${q.distanceTo(h).toFixed(1)} off` : ""} ${bot.pathfinder.goal?.constructor.name ?? "-"}${bot.pathfinder.isMoving() ? " m" : ""}`);
        }
        await sleep(100);
      }
      if (!drops.some((h) => h.loss >= 5.5)) {
        const was = await Promise.race([program.then((r) => JSON.stringify(r).slice(0, 600), (e: unknown) => String(e).slice(0, 600)), sleep(25000).then(() => "still running")]);
        const reflexes = body.events.since(cursor).filter((e) => e.type === "reflex").map((e) => `${e.name}: ${e.detail}`);
        assert.fail(`a head hit first: ${JSON.stringify(drops)}; every second ${first.join(" | ")}; the attack: ${was}; reflexes ${reflexes.join(" | ").slice(0, 800)}`);
      }
      // Its breath: the hold let go, the game's breathing phase once; then held looking about again.
      await held();
      held = null;
      atHeadAtPhase = Date.now() - (body.activity.atDragonHead ?? 0) < 600;
      await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:5}");
      const phaseAt = Date.now();
      const end = Date.now() + 18000;
      let sampled = 0;
      while (Date.now() < end) {
        if (Date.now() - sampled >= 500) {
          sampled = Date.now();
          const d = dragon();
          const e = d ? bot.entities[d.id] : undefined;
          const q = bot.entity.position;
          trail.push(`${((Date.now() - phaseAt) / 1000).toFixed(1)} ${q.x.toFixed(1)},${q.y.toFixed(1)},${q.z.toFixed(1)} ph${e ? dragonPhase(bot, e) : "?"}${d?.perched ? "p" : ""} ${bot.pathfinder.goal?.constructor.name ?? "-"}${bot.pathfinder.isMoving() ? " m" : ""}${Date.now() - (body.activity.atDragonHead ?? 0) < 600 ? " H" : ""}`);
        }
        const cloud = Object.values(bot.entities).find((e) => e.name === "area_effect_cloud");
        if (!foreseen) {
          const d = dragon();
          const e = d ? bot.entities[d.id] : undefined;
          const c = e ? comingBreath(bot, e) : null;
          if (c) foreseen = `foreseen at ${((Date.now() - phaseAt) / 1000).toFixed(1)} s at (${c.position.x.toFixed(1)}, ${c.position.y}, ${c.position.z.toFixed(1)})`;
        }
        if (cloud && cloudAt === 0) {
          cloudAt = Date.now();
          foreseen += `; came at (${cloud.position.x.toFixed(1)}, ${cloud.position.y.toFixed(1)}, ${cloud.position.z.toFixed(1)})`;
          inAtStart = breathCloudAround(bot) !== null;
          fromMiddle = Math.round(Math.hypot(bot.entity.position.x - cloud.position.x, bot.entity.position.z - cloud.position.z) * 10) / 10;
        }
        if (!cloud && cloudAt > 0 && goneAt === 0) {
          goneAt = Date.now();
          // Held again as before its breath: its head toward the bot's start (east), where the case's floor is.
          held = await holdSitting({ x: 11.5, z: 0.5 });
        }
        if (cloud && goneAt === 0) {
          if (breathCloudAround(bot)) inMs += 50;
          else if (outAt === 0) outAt = Date.now();
        }
        if (goneAt > 0 && backAtHead === 0 && Date.now() - (body.activity.atDragonHead ?? 0) < 150) backAtHead = Date.now();
        if (goneAt > 0 && backAtHead > 0 && drops.some((h) => h.t > goneAt && h.loss >= 5.5)) break;
        await sleep(50);
      }
    } finally {
      body.reflexes.stop();
      bot.removeListener("health", onHealth);
      watching = false;
      await watch;
      outcome = await program.then((r) => JSON.stringify(r).slice(0, 300), (e: unknown) => String(e).slice(0, 300));
      await inEnd("kill @e[type=minecraft:area_effect_cloud]");
    }
    const inBreath = hurts.filter((h) => h.inCloud && cloudAt > 0 && h.t >= cloudAt && (goneAt === 0 || h.t <= goneAt)).length;
    const after = drops.filter((h) => goneAt > 0 && h.t > goneAt && h.loss >= 5.5).length;
    const ms = (x: number, from: number): string => (x > 0 && from > 0 ? `${x - from} ms` : "never");
    const reflexes = body.events.since(cursor).filter((e) => e.type === "reflex").map((e) => `${e.name}: ${e.detail}`);
    t.diagnostic(`the breath ${foreseen || "not foreseen"}, with the bot ${inAtStart ? "in it" : "out of it"}, ${fromMiddle} from its middle; the bot out of it after ${ms(outAt, cloudAt)}, in it ${inMs} ms in all while it lasted (${ms(goneAt, cloudAt)}); hurts in it ${inBreath}; back at the head ${ms(backAtHead, goneAt)} after it went, head hits after ${after}; the bot's hurts ${JSON.stringify(hurts.map((h) => `${h.t - cloudAt}${h.inCloud ? " in" : ""}`))}; reflexes ${reflexes.join(" | ").slice(0, 400)}; the attack: ${outcome}`);
    t.diagnostic(`every 0.5 s from the breath's start (s, feet, phase p perched, goal, m walking, H at the head): ${trail.join(" | ")}`);
    t.diagnostic(`the sprints out: ${lastBreathSteps(bot).join(" | ")}`);
    assert.ok(cloudAt > 0, "the breath came");
    assert.ok(inAtStart || atHeadAtPhase, `the breath came over the bot at the head (${fromMiddle} from its middle), or the bot was at the head when it began: else this tests nothing`);
    assert.ok(outAt > 0 && outAt - cloudAt < 1000, `out of the breath within its first second: after ${ms(outAt, cloudAt)}`);
    assert.equal(inBreath, 0, "not hurt by the breath");
    assert.ok(inMs < 1000, `in it ${inMs} ms in all: not back in while it lasted`);
    // Back under the head when the attack was still going: the breath reflex, when the bot was in
    // the breath all the same (once in 3: the dragon's knock at the head 0.2 s before moved it), ends the
    // program, which the model starts again.
    const interrupted = /"status":"interrupted"/.test(outcome) && reflexes.some((r) => r.startsWith("out_of_breath"));
    if (!interrupted) assert.ok(backAtHead > 0 && after >= 1, `back at the head after it went (${ms(backAtHead, goneAt)}) and hitting (${after})`);
  } finally {
    await held?.();
    await rcon.send(`effect clear ${bot.username}`);
  }
});

test("attack with atPortal: waits beside the portal, and when the dragon comes down and sits goes in under its head and hits it", async (t) => {
  await prepareBot(bot, rcon, { end: { crystals: false }, give: [{ item: "minecraft:iron_sword", count: 1 }, { item: "minecraft:cobblestone", count: 32 }, { item: "minecraft:diamond_pickaxe", count: 1 }] }, undefined, trace);
  for (const e of ["resistance 300 4", "fire_resistance 300 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const body = new Body(bot, { reflexes: false });
  const drops: number[] = [];
  let watching = true;
  const watch = (async () => {
    let last = await data("Health");
    while (watching) {
      await sleep(300);
      const now = await data("Health");
      if (now < last) drops.push(Math.round((last - now) * 100) / 100);
      last = now;
    }
  })();
  let outcome = "";
  let timeline: { stop: () => string[] } | null = null;
  try {
    // 20 out on the island, the dragon sent down to the portal; the fight goes from there.
    await inEnd(`tp ${bot.username} 20.5 75 0.5`);
    const settle = Date.now() + 8000;
    while (Date.now() < settle && !bot.entity.onGround) await sleep(100);
    // The fight starts while it flies; it is sent down 15 s later.
    const down = setTimeout(() => void inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}").catch(() => undefined), 15000);
    timeline = watchTimeline();
    // A busy machine, for the bot (4o: this test failed twice in the shards of five servers, 0 swings,
    // and passed alone): DRAGON_STARVE=ms holds the bot's event loop that long every 100 ms.
    const starveMs = Number(process.env.DRAGON_STARVE ?? 0);
    const starve = starveMs > 0 ? setInterval(() => {
      const until = Date.now() + starveMs;
      while (Date.now() < until);
    }, 100) : null;
    try {
      outcome = await attack(body.context(), dragon()!.id, { atPortal: true, timeoutMs: 75000, heal: false }).then(
        (r) => JSON.stringify(r),
        (e) => (e instanceof ActionError ? `${e.message} ${JSON.stringify(e.data)}` : String(e))
      );
    } finally {
      clearTimeout(down);
      if (starve) clearInterval(starve);
    }
  } finally {
    watching = false;
    await watch;
    await rcon.send(`effect clear ${bot.username}`);
  }
  t.diagnostic(`the dragon lost ${JSON.stringify(drops)}; ${outcome}`);
  t.diagnostic(`events (s, what, @ x,feet,z, g on the ground) ${(timeline?.stop() ?? []).join(" | ")}`);
  // Before 4k: no such fight; attack at the flying dragon follows it and, out of reach, gives up
  // after 8 s, before it comes down.
  assert.ok(drops.filter((x) => x >= 5.5).length >= 3, `head hits: ${JSON.stringify(drops)}; ${outcome}`);
});

test("a breath cloud at the feet beside the sitting dragon, the way away over a bump in its reach: the walk does not go over it", async () => {
  const release = await dragonSitting([{ item: "minecraft:diamond_pickaxe", count: 1 }, { item: "minecraft:cobblestone", count: 16 }], { x: 5.5, z: 0.5 });
  const body = new Body(bot, { reflexes: false });
  try {
    // old5 (docs/phases/old5.md): the dragon held sitting without its AI for the walk (holdSitting, every sitting case's since
    // old5b). With the merges every 300 ms alone its own AI took off between them now and then: in old5's dr3 the body read no
    // sitting dragon in 55 of the walk's 70 samples, so the case's reach was not there to keep to.
    const dragonY = await data("Pos[1]");
    const safe = highestSafeFeet(dragonY);
    const low = Math.floor(safe) - 1;
    // A corridor east from x 5, one wide, walled with barrier: its floor at feet `low`, but at x 7 a
    // step up to two above `low` (into the reach), then down again; the cloud at x 5.
    // old5 (docs/phases/old5.md): two blocks west of 4k's (bump at x 9, cloud at x 7). Since 22d (dragon.ts sittingReachKnobs,
    // the owner's answer to 22d's question 1) the sitting dragon's reach across is its head's and neck's boxes as the game has
    // them, 2.7 to 8.3 out of its middle along the way it faces (and the cell's slack), no more the 12.5 of every height above
    // its reach's top: 4k's bump at x 9 (its middle 9.1 out of a dragon at x 0.4) is out of that reach and the walk over it is
    // the game's safe way. At x 7 (7.1 out) it is in the middle of the band.
    await inEnd(`fill 4 ${low - 3} -2 26 ${low + 6} 2 minecraft:air`);
    await inEnd(`fill 4 ${low - 2} -1 26 ${low - 1} 1 minecraft:end_stone`);
    await inEnd(`fill 4 ${low} -1 26 ${low + 5} -1 minecraft:barrier`);
    await inEnd(`fill 4 ${low} 1 26 ${low + 5} 1 minecraft:barrier`);
    await inEnd(`fill 4 ${low} 0 4 ${low + 5} 0 minecraft:barrier`);
    await inEnd(`setblock 6 ${low} 0 minecraft:end_stone`);
    await inEnd(`fill 7 ${low} 0 7 ${low + 1} 0 minecraft:end_stone`);
    await inEnd(`setblock 8 ${low} 0 minecraft:end_stone`);
    await inEnd(`tp ${bot.username} 5.5 ${low} 0.5`);
    const settle = Date.now() + 8000;
    while (Date.now() < settle && !(bot.entity.onGround && Math.abs(bot.entity.position.y - low) < 0.1)) await sleep(100);
    await readSitting("before the cloud");
    let highest = Number.NEGATIVE_INFINITY;
    const cursor = body.events.cursor();
    body.reflexes.start();
    await inEnd(`summon minecraft:area_effect_cloud 5.5 ${low} 0.5 {Radius:3.0f,Duration:600,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
    const until = Date.now() + 12000;
    // old5: what the body saw of the dragon while it walked: samples with no sitting dragon read, the dragon's height at the
    // client, and the bump's top as the code's reach rule had it (outOfDragonReach).
    const seen = { samples: 0, notPerched: 0, yLow: Infinity, yHigh: -Infinity, bumpOut: 0 };
    while (Date.now() < until && !body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "out_of_breath" && /out of the breath at|still in|nowhere|stayed/.test(e.detail))) {
      if (bot.entity.onGround) highest = Math.max(highest, bot.entity.position.y);
      seen.samples++;
      const perched = perchedDragonNear(bot);
      if (!perched) seen.notPerched++;
      else {
        seen.yLow = Math.min(seen.yLow, perched.position.y);
        seen.yHigh = Math.max(seen.yHigh, perched.position.y);
        if (outOfDragonReach(perched, { x: 7.5, y: low + 2, z: 0.5 })) seen.bumpOut++;
      }
      await sleep(50);
    }
    body.reflexes.stop();
    await body.reflexes.settled();
    const lines = body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    // Before: the walk away along the corridor, over the bump at 2 above `low`, in the reach.
    console.log(`BUMP ${JSON.stringify({ highest, safe, dragonY, seen, lines })}`);
    assert.ok(highest <= safe + 0.05, `feet up to ${highest.toFixed(2)} (at most ${safe.toFixed(2)}, the dragon at ${dragonY}); seen ${JSON.stringify(seen)}; ${JSON.stringify(lines)}`);
  } finally {
    body.reflexes.stop();
    await release();
    await inEnd("kill @e[type=minecraft:area_effect_cloud]");
    await inEnd("fill 4 50 -2 26 75 2 minecraft:air replace minecraft:barrier");
    await rcon.send(`effect clear ${bot.username}`);
  }
});

test("on a tower beside the portal as the dragon comes in to land: the reach reflex takes the bot below it before it sits, no hit", async (t) => {
  // The 4l review's g3 death: the bot at feet 69 at (2.5, -5.5) on its own tower beside the portal,
  // the dragon landing; the reflex came, and the bot was still there 11 s later when it sat.
  await prepareBot(bot, rcon, { end: { crystals: false }, give: [{ item: "minecraft:diamond_pickaxe", count: 1 }, { item: "minecraft:end_stone", count: 32 }, { item: "minecraft:water_bucket", count: 1 }] }, undefined, trace);
  for (const e of ["resistance 300 2", "fire_resistance 300 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const body = new Body(bot, { reflexes: false });
  try {
    // An end stone tower from the ground to y 68 at (2, -6).
    const ground = Math.max(...[60, 61, 62, 63, 64, 65].filter((y) => bot.blockAt(new Vec3(2, y - 1, -6))?.name !== "air"), 60);
    await inEnd(`fill 2 ${ground} -6 2 68 -6 minecraft:end_stone`);
    await inEnd(`fill 2 69 -6 2 72 -6 minecraft:air`);
    await inEnd(`tp ${bot.username} 2.5 69 -5.5`);
    await sleep(3000);
    let hurt = 0;
    const onHurt = (e: { id?: number }): void => {
      if (e?.id === bot.entity.id) hurt++;
    };
    bot.on("entityHurt", onHurt as never);
    const cursor = body.events.cursor();
    body.reflexes.start();
    try {
      await inEnd("data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:2}");
      const deadline = Date.now() + 90000;
      let below: number | null = null;
      while (Date.now() < deadline && !SITTING.has(await data("DragonPhase"))) {
        if (below === null && bot.entity.onGround && bot.entity.position.y <= highestSafeFeet(68.9) - 1 + 0.05) below = Date.now();
        await sleep(200);
      }
      const sat = Date.now();
      await sleep(4000);
      const reflex = body.events.since(cursor).filter((e) => e.type === "reflex" && e.name === "out_of_dragon_reach").map((e) => (e as { detail: string }).detail);
      t.diagnostic(`below the landing reach ${below !== null ? `${((sat - below) / 1000).toFixed(1)} s before it sat` : "never"}; feet ${bot.entity.position.y.toFixed(2)} after; hurt ${hurt}; ${reflex.join(" | ")}`);
      assert.ok(below !== null && below <= sat, "below the reach before it sat");
      assert.equal(hurt, 0, "no hit");
    } finally {
      body.reflexes.stop();
      bot.removeListener("entityHurt", onHurt as never);
    }
  } finally {
    await rcon.send(`effect clear ${bot.username}`);
  }
});

test("waiting beside the portal in the fight, a fireball's cloud at the feet: the breath reflex takes the bot out of it", async (t) => {
  // 4n, E: g2 run 11 died at the fight's waiting spot, the dragon circling, "killed by Ender Dragon
  // using magic", 11.2 in 4 hits with no reflex in the run's events.
  await prepareBot(bot, rcon, { end: { crystals: false }, give: [{ item: "minecraft:iron_sword", count: 1 }, { item: "minecraft:cobblestone", count: 32 }, { item: "minecraft:bow", count: 1 }, { item: "minecraft:arrow", count: 64 }] }, undefined, trace);
  // Resistance keeps the health: the test is whether, and when, the reflex comes.
  for (const e of ["resistance 300 4", "fire_resistance 300 0"]) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
  const body = new Body(bot, { reflexes: false });
  let detail = "";
  try {
    await inEnd(`tp ${bot.username} 20.5 75 0.5`);
    const settle = Date.now() + 8000;
    while (Date.now() < settle && !bot.entity.onGround) await sleep(100);
    const cursor = body.events.cursor();
    body.reflexes.start();
    const program = body.runProgram(`const d = mc.nearbyEntities({ name: "ender_dragon", maxDistance: 200 })[0]; return await mc.attack(d.id, { atPortal: true, timeoutMs: 60000 });`, { timeoutMs: 65000 });
    try {
      // At the waiting spot, standing, for a second.
      const until = Date.now() + 20000;
      let still = 0;
      while (Date.now() < until && still < 1000) {
        const p = bot.entity.position;
        const atSpot = Math.abs(Math.hypot(p.x, p.z) - WAIT_RADIUS) <= 2.5;
        still = atSpot && bot.entity.onGround && !bot.pathfinder.isMoving() ? still + 100 : 0;
        await sleep(100);
      }
      assert.ok(still >= 1000, `at the waiting spot: the bot at ${bot.entity.position}`);
      const p = bot.entity.position;
      // As a dragon's fireball leaves it: radius 3, growing to 7 in 30 s, harming.
      await inEnd(`summon minecraft:area_effect_cloud ${p.x} ${Math.floor(p.y + 0.01)} ${p.z} {Radius:3.0f,Duration:600,RadiusPerTick:0.00667f,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
      const cloudAt = Date.now();
      let seen = 0;
      let reflexAt = 0;
      let outAt = 0;
      const end = Date.now() + 15000;
      // In and out across (4p): its radius then and the body's half width, as the game hurts; a jump
      // in the way out is not out of it.
      const across = (): number | null => {
        const cloud = Object.values(bot.entities).find((e) => e.name === "area_effect_cloud");
        return cloud ? Math.hypot(bot.entity.position.x - cloud.position.x, bot.entity.position.z - cloud.position.z) - (3 + ((Date.now() - cloudAt) / 1000) * (4 / 30) + 0.3) : null;
      };
      while (Date.now() < end && outAt === 0) {
        if (seen === 0 && breathCloudAround(bot)) seen = Date.now();
        if (reflexAt === 0 && body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "out_of_breath")) reflexAt = Date.now();
        const a = across();
        if (seen > 0 && a !== null && a > 0) outAt = Date.now();
        await sleep(50);
      }
      // A reflex's line comes when it is done: what took the bot out, the reflex or the fight's own walk.
      // For 12 s after, the fight waits out of the cloud: it does not walk the bot back in (4p, p2-g2:
      // the waiting spot was in a fireball's cloud, and the fight walked back into it, 3 hits).
      const after = Date.now() + 12000;
      let backIn = 0;
      while (Date.now() < after && outAt > 0) {
        if (reflexAt === 0 && body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "out_of_breath")) reflexAt = Date.now();
        const a = across();
        if (a !== null && a <= 0 && Math.abs(bot.entity.position.y - Math.floor(p.y + 0.01)) < 1.8) backIn += 100;
        await sleep(100);
      }
      const ms = (x: number): string => (x > 0 ? `${((x - cloudAt) / 1000).toFixed(1)} s` : "never");
      detail = `the cloud seen at the feet after ${ms(seen)}; the reflex's line after ${ms(reflexAt)}; out of it after ${ms(outAt)}; back in it ${backIn} ms of the 12 s after; the bot at ${bot.entity.position}; events ${body.events.since(cursor).filter((e) => e.type === "reflex").map((e) => `${e.name}: ${e.detail}`).join(" | ").slice(0, 600)}`;
      t.diagnostic(detail);
      assert.ok(seen > 0, `the cloud at the feet is seen: ${detail}`);
      assert.ok(outAt > 0 && outAt - cloudAt <= 10000, `out of the cloud within 10 s: ${detail}`);
      assert.equal(backIn, 0, `not back in it: ${detail}`);
    } finally {
      body.reflexes.stop();
      await program.catch(() => undefined);
    }
  } finally {
    await inEnd("kill @e[type=minecraft:area_effect_cloud]");
    await rcon.send(`effect clear ${bot.username}`);
  }
});
