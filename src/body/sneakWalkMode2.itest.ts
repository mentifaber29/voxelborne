// Round mode2 (docs/phases/mode2.md): what a sculk sensor and a sculk shrieker hear of a survival player, measured in the
// test arena, and mc.sneakTo against the same way walked. One sculk sensor and, 4 blocks from it, one sculk shrieker that
// can call a warden (as an ancient city's can; a shrieker a player sets cannot). Each probe is one MEASURE line with the
// sensor's clicks and the shrieker's shrieks heard as sounds and the server's own count of the player's warnings before and
// after it. Read the lines, not the green: the probes assert little.
//  - "walk":  the line. mc.sneakTo with the sneak knob off (the same way, walked) past the sensor, 4 blocks from it.
//  - "sneak": the same way back with mc.sneakTo.
//  - "step":  mc.sneakTo over a step up and a step down (a wall across the whole arena), 4 blocks from the sensor.
//  - "end":   mc.sneakTo that ends 2 blocks from the sensor and nothing after it (the walk's stop: the plugin lets every key
//             go there). With the packets the client sent in the walk's last second.
//  - "twice": two mc.sneakTo calls one after the other, the first ending 3 blocks from the sensor (a real city's run was
//             warned at such a change of walks), with the packets round the change.
//  - "snapWalk": the body at rest 3 blocks from the sensor (the shrieker taken away), its place moved 0.7 blocks eight
//             times with no sneak key: the line of the two probes after it.
//  - "snap":  the same with the sneak key pressed in the tick of each move (what a walk's start does to a body over an
//             edge: nav.ts ontoItsBlock sets it onto its block). Is the key's press the server's at once?
//  - "snapLate": the same with the key pressed 300 ms before each move.
//  - "snapUp": the key held for a second, then each move, and the key let go right after the move's packet (what the
//             plugin does at a walk's stop: it sets the body onto its block's middle and lets every key go in one tick).
//  - "snapUpLater": the same with the key let go 150 ms after the move.
//  - "lid":   mc.sneakTo to a chest, 12 s of nothing, then the chest looked into: the clicks by their time.
//  - "corner": mc.sneakTo along a walkway one block over the floor that turns across a corner, a wall in one cell beside
//             the diagonal and the floor one lower in the other (a place of the round's first walks in a real city).
//  - "cornerLine": the same with sneakKnobs.corners off: the plugin's diagonal, at which the sneak holds the body.
//  - "wool":  the walked way again with a block of wool in the straight line between the way and the sensor (does wool
//             shut a step off from a sensor as it shuts off other sounds?). Not the same as walking on wool.
//  - "carpet": walked (not sneaked) on a floor of wool, 4 blocks from the sensor.
//  - "chest": sneaked to a chest 3 blocks from the sensor, the chest looked into (its lid opens and shuts).
//  - "chestWool": the same with wool in the straight line between the chest and the sensor.
//  - "setStone": a block of cobblestone set 3 blocks from the sensor, the bot standing still.
//  - "setWool": a block of wool set at the same place (is wool set without a sound?).
//  - "wrapped": the sensor with wool on its four sides and its top, the way past it walked, and a chest by it looked into.
//  - "round": mc.sneakTo to a place beyond the shrieker, the straight way over it: where the feet went.
//  - "relFlat", "relRest", "relLook", "relNudge", "relWalkOff": the keys pressed by the test. Sneaked on the flat (relFlat)
//             or three sneaking jumps forward (the others), then the key let go: with a look (relFlat, relLook), at rest
//             with nothing sent (relRest), with a move of 0.01 blocks (relNudge), walking off (relWalkOff). What the game
//             does with the way a sneaking body made through the air once the key is up.
//  - "stepCarried", "stepSpent", "stepRefresh": six sneaking jumps out of the sensor's reach, a sneaking walk to 4 blocks
//             from it, the key let go with a look (stepCarried); the same with the key up for one tick right after the
//             jumps, out of reach (stepSpent); the jumps within reach and the key let go at rest (stepRefresh).
//  - "saved": mc.sneakTo over two walls (four jumps under the key) to 4 blocks from a sensor, the body left crouched, then
//             stood up by hand: the walk and the crouch draw nothing, the step the game saved up sounds at the stand-up.
//  - "spentOnWay": the same with the walls far from the sensor: the walk spends the step out of the sensor's reach.
//  - "carriedLine": that with sneakKnobs.spend off: the step is carried to the sensor.
//  - "chestCrouched": mc.sneakTo over two walls to a chest whose lid is out of the sensor's reach, the chest looked into
//             from the crouch (the key up for the click alone), then the body stood up by hand.
//  - "chestStoodLine": the same with sneakKnobs.click off: the storage call stands the body up, and the saved step sounds.
//  - "onSensor": sneaked onto the sensor itself, the keys pressed by the test (the walk's way leads onto no such block).
//  - "onShrieker": sneaked onto the shrieker itself, the same way.
// A warning counts once in ten seconds for a player, so each probe waits out the one before; the fourth would call a
// warden, so a probe that finds the count at 3 is not run (a new test server is a new world: the count is 0 again).
// Env: MODE2 (a comma list of the probes; default all in the order above).
// Run: npm run test:file -- src/body/sneakWalkMode2.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { soundName } from "./hearing";
import { crouched, sneakKnobs, standUp } from "./sneakWalk";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

const ASKED = (process.env.MODE2 ?? "walk,sneak,step,end,twice,snapWalk,snap,snapLate,snapUp,snapUpLater,relRest,relFlat,relLook,relNudge,relWalkOff,stepCarried,stepSpent,stepRefresh,saved,spentOnWay,carriedLine,chestCrouched,chestStoodLine,lid,corner,cornerLine,wool,carpet,chest,chestWool,setStone,setWool,wrapped,round,onSensor,onShrieker").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
/** The game counts no second warning of a player within this time. */
const WARN_COOLDOWN_MS = 11000;
let arena: Arena;
let lastWarningAt = 0;

before(async () => {
  arena = await openArena("Mode2Bot");
});
after(async () => {
  sneakKnobs.sneak = true;
  sneakKnobs.offSculk = true;
  sneakKnobs.corners = true;
  sneakKnobs.spend = true;
  sneakKnobs.click = true;
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;

/** The sensor and the shrieker of every probe, in the arena's cells. */
const SENSOR = (): Vec3Like => arena.at(0, 0, 4);
const SHRIEKER = (): Vec3Like => arena.at(0, 0, 8);

async function warnings(): Promise<number> {
  const said = await arena.cmd("data get entity {bot} warden_spawn_tracker.warning_level");
  const m = /(-?\d+)\s*$/.exec(said.trim());
  return m ? Number(m[1]) : -1;
}

/** The arena anew with the sensor and the shrieker; the bot in survival mode at `from`. */
async function lay(from: Vec3Like, extra: string[] = []): Promise<void> {
  // A walk before this probe left the body crouched: upright, and the step it may have saved up taken, before the site.
  standUp(arena.bot);
  await sleep(600);
  await arena.reset();
  await world(`setblock ${xyz(SENSOR())} minecraft:sculk_sensor`);
  await world(`setblock ${xyz(SHRIEKER())} minecraft:sculk_shrieker[can_summon=true]`);
  for (const command of extra) await world(command);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd(`tp {bot} ${from.x + 0.5} ${from.y} ${from.z + 0.5}`);
  await sleep(1500);
}

interface Heard {
  /** When the probe's program began, and the clicks' times after it, in ms. */
  startedAt: number;
  clickAt: number[];
  clicks: number;
  shrieks: number;
  before: number;
  after: number;
  program: string;
  said: unknown;
}

/** Runs `code` with the sounds counted and the warnings read before and after; waits out the last warning first. */
async function probe(code: string, timeoutMs = 60000): Promise<Heard> {
  const wait = lastWarningAt + WARN_COOLDOWN_MS - Date.now();
  if (wait > 0) await sleep(wait);
  const { bot } = arena;
  let clicks = 0;
  let shrieks = 0;
  let startedAt = Date.now();
  const clickAt: number[] = [];
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    const name = soundName(bot, packet.sound as never, packet.soundId) ?? "";
    if (name === "block.sculk_sensor.clicking") {
      clicks += 1;
      clickAt.push(Date.now() - startedAt);
    }
    if (name === "block.sculk_shrieker.shriek") shrieks += 1;
  };
  const before = await warnings();
  bot._client.on("sound_effect", onSound);
  try {
    startedAt = Date.now();
    const result = await arena.body.runProgram(code, { timeoutMs });
    await sleep(4000);
    const now = await warnings();
    if (now > before) lastWarningAt = Date.now();
    return { startedAt, clickAt, clicks, shrieks, before, after: now, program: result.status, said: result.value ?? result.error };
  } finally {
    bot._client.removeListener("sound_effect", onSound);
  }
}

const sneakTo = (to: Vec3Like, range = 0): string => `return await mc.sneakTo(${JSON.stringify(to)}, { range: ${range}, timeoutMs: 45000 });`;
const say = (name: string, heard: Heard, more: Record<string, unknown> = {}): void => console.log(`MEASURE mode2 ${name} ${JSON.stringify({ gameMode: arena.bot.game.gameMode, ...heard, ...more })}`);
/** A probe is not run with the count at 3: the fourth warning calls a warden. */
const room = async (): Promise<boolean> => (await warnings()) < 3;

test("mode2 walk: the line, the way past the sensor walked", skip("walk"), async () => {
  await lay(arena.at(-8, 0, 0));
  sneakKnobs.sneak = false;
  try {
    const heard = await probe(sneakTo(arena.at(8, 0, 0)));
    say("walk", heard);
    assert.equal(heard.program, "ok");
  } finally {
    sneakKnobs.sneak = true;
  }
});

test("mode2 sneak: the same way with mc.sneakTo", skip("sneak"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(8, 0, 0));
  const heard = await probe(sneakTo(arena.at(-8, 0, 0)));
  say("sneak", heard);
  assert.equal(heard.program, "ok");
});

test("mode2 step: mc.sneakTo over a step up and a step down", skip("step"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  // A wall across the whole arena (no way round it), one block high and two thick, 4 blocks from the sensor: up onto
  // it and down again.
  await lay(arena.at(-8, 0, 1), [`fill ${xyz(arena.at(-3, 0, -12))} ${xyz(arena.at(-2, 0, 12))} minecraft:stone`]);
  const heard = await probe(sneakTo(arena.at(8, 0, 1)));
  say("step", heard);
  assert.equal(heard.program, "ok");
});

/** The packets the client writes from now on that tell the server of the sneak key and of the body's place, in order. */
function packets(): { stop(): string[] } {
  const client = arena.bot._client as unknown as { write(name: string, params: unknown): void };
  const write = client.write;
  const log: string[] = [];
  let shift = "?";
  let last = "";
  client.write = function (this: unknown, name: string, params: unknown): void {
    const p = params as { inputs?: { shift?: boolean }; x?: number; y?: number; z?: number };
    if (name === "player_input") {
      shift = String(p.inputs?.shift);
      log.push(`${Date.now() % 1000000} input shift=${shift}`);
    } else if ((name === "position" || name === "position_look") && typeof p.x === "number") {
      const at = `${p.x.toFixed(3)},${p.y!.toFixed(2)},${p.z!.toFixed(3)}`;
      if (at !== last) log.push(`${Date.now() % 1000000} at ${at} shift=${shift}`);
      else log.push(`${Date.now() % 1000000} same ${name} shift=${shift}`);
      last = at;
    } else if (name === "look") {
      log.push(`${Date.now() % 1000000} look shift=${shift}`);
    }
    write.call(this, name, params);
  };
  return {
    stop: () => {
      client.write = write;
      return log;
    }
  };
}

test("mode2 end: mc.sneakTo that ends 2 blocks from the sensor, and nothing after it", skip("end"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-10, 0, 4));
  const sent = packets();
  const heard = await probe(`const walk = await mc.sneakTo(${JSON.stringify(arena.at(-2, 0, 4))}, { range: 0, timeoutMs: 45000 }); const ended = Date.now(); await mc.wait(6000); return { walk, ended };`);
  const log = sent.stop();
  const ended = (heard.said as { ended?: number } | null)?.ended ?? 0;
  say("end", heard, { endedAfter: ended - heard.startedAt });
  // The second round the walk's end: every change of the key, and the places sent with the key up.
  const near = log.filter((line) => Math.abs(Number(line.split(" ")[0]) - (ended % 1000000)) < 1500);
  console.log(`MEASURE mode2 end packets ${JSON.stringify(near.filter((line, i) => line.includes("input") || line.includes("shift=false") || i >= near.length - 6))}`);
  assert.equal(heard.program, "ok");
});

test("mode2 twice: two mc.sneakTo calls one after the other, the change 3 blocks from the sensor", skip("twice"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-10, 0, 1));
  const sent = packets();
  const heard = await probe(
    `const first = await mc.sneakTo(${JSON.stringify(arena.at(0, 0, 1))}, { range: 0, timeoutMs: 45000 }); const changed = Date.now(); const second = await mc.sneakTo(${JSON.stringify(arena.at(6, 0, -3))}, { range: 0, timeoutMs: 45000 }); const ended = Date.now(); await mc.wait(3000); return { first, second, changed, ended };`,
    90000
  );
  const log = sent.stop();
  const said = heard.said as { changed?: number; ended?: number } | null;
  say("twice", heard, { changedAfter: (said?.changed ?? 0) - heard.startedAt, endedAfter: (said?.ended ?? 0) - heard.startedAt });
  const near = log.filter((line) => Math.abs(Number(line.split(" ")[0]) - ((said?.changed ?? 0) % 1000000)) < 700);
  console.log(`MEASURE mode2 twice packets ${JSON.stringify(near)}`);
  assert.equal(heard.program, "ok");
});

/** How often a snap probe moves the body. */
const SNAPS = 8;

/**
 * The body sneaked to 2 blocks from the sensor and at rest, the shrieker taken away (only the sensor's clicks count);
 * then SNAPS moves of 0.7 blocks there and back, 3.5 s apart. `key`: "none" (no sneak key: the line), "same" (the key
 * pressed in the tick of the move) or "before" (pressed 300 ms before it). The key is let go a second after each move.
 */
async function snap(key: "none" | "same" | "before" | "upAtOnce" | "upLater"): Promise<Heard> {
  await lay(arena.at(-10, 0, 4), [`setblock ${xyz(SHRIEKER())} minecraft:air`]);
  const { bot } = arena;
  const walked = await arena.body.runProgram(sneakTo(arena.at(-3, 0, 4)), { timeoutMs: 60000 });
  await sleep(3000);
  // The keys are this probe's own from here.
  standUp(bot);
  await sleep(600);
  let clicks = 0;
  const clickAt: number[] = [];
  const startedAt = Date.now();
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if ((soundName(bot, packet.sound as never, packet.soundId) ?? "") !== "block.sculk_sensor.clicking") return;
    clicks += 1;
    clickAt.push(Date.now() - startedAt);
  };
  const before = await warnings();
  const movedAt: number[] = [];
  bot._client.on("sound_effect", onSound);
  try {
    for (let i = 0; i < SNAPS; i++) {
      const move = (): void => {
        bot.entity.position.x += i % 2 === 0 ? 0.7 : -0.7;
        movedAt.push(Date.now() - startedAt);
      };
      if (key === "before") {
        bot.setControlState("sneak", true);
        await sleep(300);
      }
      if (key === "upAtOnce" || key === "upLater") {
        bot.setControlState("sneak", true);
        await sleep(1000);
      }
      await new Promise<void>((resolve) =>
        bot.once("physicsTick", () => {
          if (key === "same") bot.setControlState("sneak", true);
          move();
          // After this tick's position packet (written when the event's listeners are done), at once.
          if (key === "upAtOnce") queueMicrotask(() => bot.setControlState("sneak", false));
          resolve();
        })
      );
      if (key === "upLater") {
        await sleep(150);
        bot.setControlState("sneak", false);
      }
      await sleep(1000);
      bot.setControlState("sneak", false);
      await sleep(2500);
    }
    return { startedAt, clickAt, clicks, shrieks: 0, before, after: await warnings(), program: `walked ${walked.status}`, said: { movedAt } };
  } finally {
    bot.setControlState("sneak", false);
    bot._client.removeListener("sound_effect", onSound);
  }
}

test("mode2 snapWalk: the line, the body moved 0.7 blocks eight times with no sneak key", skip("snapWalk"), async () => {
  say("snapWalk", await snap("none"));
});

test("mode2 snap: the sneak key pressed in the tick of each move", skip("snap"), async () => {
  say("snap", await snap("same"));
});

test("mode2 snapLate: the key pressed 300 ms before each move", skip("snapLate"), async () => {
  say("snapLate", await snap("before"));
});

test("mode2 snapUp: the key held a second, then each move and the key let go right after its packet", skip("snapUp"), async () => {
  say("snapUp", await snap("upAtOnce"));
});

test("mode2 snapUpLater: the same with the key let go 150 ms after the move", skip("snapUpLater"), async () => {
  say("snapUpLater", await snap("upLater"));
});

/**
 * The sneak key let go at rest after sneaking jumps. `how`: "rest" nothing with it; "flat" the same after a sneaking
 * walk with no jump; "look" the head turned in the tick of the release (a look packet right after the key's);
 * "nudge" the body moved 0.01 in that tick (a position packet right after the key's); "walkOff" the key let go with
 * forward pressed for three ticks from that tick on.
 */
async function release(how: "rest" | "flat" | "look" | "nudge" | "walkOff"): Promise<Heard> {
  await lay(arena.at(-10, 0, 4), [`setblock ${xyz(SHRIEKER())} minecraft:air`]);
  const { bot } = arena;
  let clicks = 0;
  const clickAt: number[] = [];
  const startedAt = Date.now();
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if ((soundName(bot, packet.sound as never, packet.soundId) ?? "") !== "block.sculk_sensor.clicking") return;
    clicks += 1;
    clickAt.push(Date.now() - startedAt);
  };
  const before = await warnings();
  bot._client.on("sound_effect", onSound);
  const sent = packets();
  try {
    bot.setControlState("sneak", true);
    await sleep(500);
    const eye = bot.entity.position.offset(6, 1.27, 0);
    await bot.lookAt(new Vec3(eye.x, eye.y, eye.z), true);
    await sleep(300);
    if (how === "flat") {
      bot.setControlState("forward", true);
      await sleep(2500);
      bot.setControlState("forward", false);
    } else {
      for (let i = 0; i < 3; i++) {
        bot.setControlState("forward", true);
        bot.setControlState("jump", true);
        await sleep(120);
        bot.setControlState("jump", false);
        await sleep(650);
        bot.setControlState("forward", false);
        await sleep(450);
      }
    }
    await sleep(1500);
    const restAt = Date.now() - startedAt;
    const at = bot.entity.position.clone();
    await new Promise<void>((resolve) =>
      bot.once("physicsTick", () => {
        bot.setControlState("sneak", false);
        if (how === "look") bot.entity.yaw += 0.05;
        if (how === "nudge") bot.entity.position.x += 0.01;
        if (how === "walkOff") bot.setControlState("forward", true);
        resolve();
      })
    );
    const releasedAt = Date.now() - startedAt;
    if (how === "walkOff") {
      await sleep(150);
      bot.setControlState("forward", false);
    }
    await sleep(3500);
    const log = sent.stop();
    const mark = (startedAt + releasedAt) % 1000000;
    const near = log.filter((line) => Math.abs(Number(line.split(" ")[0]) - mark) < 400);
    return { startedAt, clickAt, clicks, shrieks: 0, before, after: await warnings(), program: "by hand", said: { restAt, releasedAt, at: { x: +at.x.toFixed(2), y: at.y, z: +at.z.toFixed(2) }, onGround: bot.entity.onGround, near } };
  } finally {
    sent.stop();
    bot.clearControlStates();
    bot._client.removeListener("sound_effect", onSound);
  }
}

for (const how of ["rest", "flat", "look", "nudge", "walkOff"] as const) {
  const name = `rel${how[0]!.toUpperCase()}${how.slice(1)}`;
  test(`mode2 ${name}: the sneak key let go at rest after sneaking jumps (${how})`, skip(name), async () => {
    say(name, await release(how));
  });
}

/**
 * The step the game saves up: six sneaking jumps out of the sensor's reach, then a sneaking walk on level ground to 4
 * blocks from it, a rest, and the key let go with the head turned in that tick. `how`: "carried" as said; "spent" with
 * the key let go and pressed again, the head turned, right after the jumps, still out of the sensor's reach;
 * "refresh" the jumps within the sensor's reach and the key let go at rest with nothing else (the client's own
 * packets of a body at rest follow).
 */
async function savedStep(how: "carried" | "spent" | "refresh"): Promise<Heard> {
  await lay(how === "refresh" ? arena.at(-10, 0, 4) : arena.at(-10, 0, -5), [`setblock ${xyz(SHRIEKER())} minecraft:air`]);
  const { bot } = arena;
  let clicks = 0;
  const clickAt: number[] = [];
  const startedAt = Date.now();
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if ((soundName(bot, packet.sound as never, packet.soundId) ?? "") !== "block.sculk_sensor.clicking") return;
    clicks += 1;
    clickAt.push(Date.now() - startedAt);
  };
  const before = await warnings();
  bot._client.on("sound_effect", onSound);
  const inTick = (f: () => void): Promise<void> => new Promise<void>((resolve) => bot.once("physicsTick", () => (f(), resolve())));
  const off = (): number => +bot.entity.position.distanceTo(new Vec3(SENSOR().x + 0.5, SENSOR().y + 0.5, SENSOR().z + 0.5)).toFixed(1);
  try {
    bot.setControlState("sneak", true);
    await sleep(500);
    const ahead = bot.entity.position.offset(8, 1.27, 0);
    await bot.lookAt(new Vec3(ahead.x, ahead.y, ahead.z), true);
    await sleep(300);
    for (let i = 0; i < 6; i++) {
      bot.setControlState("forward", true);
      bot.setControlState("jump", true);
      await sleep(120);
      bot.setControlState("jump", false);
      await sleep(650);
      bot.setControlState("forward", false);
      await sleep(450);
    }
    await sleep(800);
    const jumpedTo = off();
    const marks: Record<string, number> = { jumped: Date.now() - startedAt };
    if (how === "spent") {
      await inTick(() => {
        bot.setControlState("sneak", false);
        bot.entity.yaw += 0.05;
      });
      await inTick(() => {
        bot.setControlState("sneak", true);
      });
      marks.spent = Date.now() - startedAt;
      await sleep(1000);
    }
    if (how !== "refresh") {
      const to = new Vec3(SENSOR().x - 3.5, bot.entity.position.y + 1.27, SENSOR().z - 0.5);
      await bot.lookAt(to, true);
      await sleep(300);
      bot.setControlState("forward", true);
      const until = Date.now() + 12000;
      while (Date.now() < until && Math.hypot(bot.entity.position.x - to.x, bot.entity.position.z - to.z) > 0.4) await sleep(50);
      bot.setControlState("forward", false);
      await sleep(1500);
    }
    marks.rest = Date.now() - startedAt;
    await inTick(() => {
      bot.setControlState("sneak", false);
      if (how !== "refresh") bot.entity.yaw += 0.05;
    });
    marks.released = Date.now() - startedAt;
    await sleep(4500);
    return { startedAt, clickAt, clicks, shrieks: 0, before, after: await warnings(), program: "by hand", said: { jumpedTo, endedAt: off(), marks } };
  } finally {
    bot.clearControlStates();
    bot._client.removeListener("sound_effect", onSound);
  }
}

for (const how of ["carried", "spent", "refresh"] as const) {
  const name = `step${how[0]!.toUpperCase()}${how.slice(1)}`;
  test(`mode2 ${name}: the step saved up by sneaking jumps (${how})`, skip(name), async () => {
    say(name, await savedStep(how));
  });
}

/**
 * mc.sneakTo over two walls, each a step up and a step down (four jumps of the walk's own: more than a step's worth of
 * way through the air, so the game has one saved up for sure), then the body stood up by hand 4 s after the walk.
 * `wallAt`: the first wall's first column; the sensor stands at (10, 0, 0), the walk ends at (6, 0, 0).
 */
async function savedByWalk(wallAt: number): Promise<Heard & { crouchedAfter: boolean; stoodAt: number }> {
  const sensor = arena.at(10, 0, 0);
  const wall = (x: number): string => `fill ${xyz(arena.at(x, 0, -12))} ${xyz(arena.at(x + 1, 0, 12))} minecraft:stone`;
  await lay(arena.at(-11, 0, 0), [`setblock ${xyz(SENSOR())} minecraft:air`, `setblock ${xyz(SHRIEKER())} minecraft:air`, `setblock ${xyz(sensor)} minecraft:sculk_sensor`, wall(wallAt), wall(wallAt + 3)]);
  const heard = await probe(sneakTo(arena.at(6, 0, 0)), 90000);
  const crouchedAfter = crouched(arena.bot);
  let late = 0;
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if ((soundName(arena.bot, packet.sound as never, packet.soundId) ?? "") === "block.sculk_sensor.clicking") late += 1;
  };
  arena.bot._client.on("sound_effect", onSound);
  try {
    standUp(arena.bot);
    await sleep(3000);
  } finally {
    arena.bot._client.removeListener("sound_effect", onSound);
  }
  return { ...heard, crouchedAfter, stoodAt: late };
}

test("mode2 saved: a step saved up by the walk's jumps within the sensor's reach sounds when the body stands up", skip("saved"), async () => {
  const heard = await savedByWalk(0);
  say("saved", heard);
  assert.equal(heard.program, "ok");
  assert.equal(heard.clicks, 0, "the walk and the crouch after it are not heard");
});

test("mode2 spentOnWay: the same step saved up out of the sensor's reach is spent on the way", skip("spentOnWay"), async () => {
  const heard = await savedByWalk(-9);
  say("spentOnWay", heard);
  assert.equal(heard.program, "ok");
  assert.equal(heard.clicks, 0);
  if (sneakKnobs.spend) assert.equal(heard.stoodAt, 0, "nothing left to sound");
});

test("mode2 carriedLine: with the knob off the step saved up out of reach is carried to the sensor", skip("carriedLine"), async () => {
  sneakKnobs.spend = false;
  try {
    say("carriedLine", await savedByWalk(-9));
  } finally {
    sneakKnobs.spend = true;
  }
});

test("mode2 lid: mc.sneakTo to a chest, 12 s of nothing, then the chest looked into", skip("lid"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-10, 0, -1), [`setblock ${xyz(arena.at(0, 0, 1))} minecraft:chest[facing=north]{Items:[{Slot:13b,id:"minecraft:echo_shard",count:1}]}`]);
  const heard = await probe(
    `const walk = await mc.sneakTo(${JSON.stringify(arena.at(0, 0, -1))}, { range: 0, timeoutMs: 45000 }); const ended = Date.now(); await mc.wait(12000); const opened = Date.now(); const holds = await mc.chestContents(${JSON.stringify(arena.at(0, 0, 1))}); const shut = Date.now(); await mc.wait(3000); return { ended, opened, shut, holds: holds.items };`,
    90000
  );
  const said = heard.said as { ended?: number; opened?: number; shut?: number } | null;
  say("lid", heard, { endedAfter: (said?.ended ?? 0) - heard.startedAt, openedAfter: (said?.opened ?? 0) - heard.startedAt, shutAfter: (said?.shut ?? 0) - heard.startedAt });
  assert.equal(heard.program, "ok");
});

/** A walkway one over the floor along z -8, on across a corner along z -9: a wall north of the turn, the floor one lower east of it. */
const cornerSite = (): string[] => [
  `fill ${xyz(arena.at(-5, 0, -8))} ${xyz(arena.at(0, 0, -8))} minecraft:gray_wool`,
  `fill ${xyz(arena.at(1, 0, -9))} ${xyz(arena.at(6, 0, -9))} minecraft:gray_wool`,
  `fill ${xyz(arena.at(0, 0, -9))} ${xyz(arena.at(0, 3, -9))} minecraft:polished_deepslate`
];

test("mode2 corner: mc.sneakTo past a corner with a wall on one side and a hole on the other", skip("corner"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-5, 1, -8), cornerSite());
  const heard = await probe(sneakTo(arena.at(6, 1, -9)));
  say("corner", heard);
  assert.equal(heard.program, "ok");
});

test("mode2 cornerLine: the same with the plugin's diagonals", skip("cornerLine"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-5, 1, -8), cornerSite());
  sneakKnobs.corners = false;
  try {
    const heard = await probe(sneakTo(arena.at(6, 1, -9)));
    say("cornerLine", heard);
  } finally {
    sneakKnobs.corners = true;
  }
});

test("mode2 wool: the walked way with wool between it and the sensor", skip("wool"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  // A wall of wool three high along the way's side, between every step of it and the sensor.
  await lay(arena.at(-8, 0, 0), [`fill ${xyz(arena.at(-9, 0, 2))} ${xyz(arena.at(9, 2, 2))} minecraft:white_wool`]);
  sneakKnobs.sneak = false;
  try {
    const heard = await probe(sneakTo(arena.at(8, 0, 0)));
    say("wool", heard);
    assert.equal(heard.program, "ok");
  } finally {
    sneakKnobs.sneak = true;
  }
});

test("mode2 carpet: walked on a floor of wool", skip("carpet"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-8, 0, 0), [`fill ${xyz(arena.at(-9, -1, -1))} ${xyz(arena.at(9, -1, 1))} minecraft:white_wool`]);
  sneakKnobs.sneak = false;
  try {
    const heard = await probe(sneakTo(arena.at(8, 0, 0)));
    say("carpet", heard);
    assert.equal(heard.program, "ok");
  } finally {
    sneakKnobs.sneak = true;
  }
});

const CHEST = (): Vec3Like => arena.at(0, 0, 1);
const chestCode = (): string =>
  `const walk = await mc.sneakTo(${JSON.stringify(arena.at(0, 0, -1))}, { range: 0, timeoutMs: 45000 }); const holds = await mc.chestContents(${JSON.stringify(CHEST())}); return { walk, holds };`;

test("mode2 chest: a chest 3 blocks from the sensor, sneaked to and looked into", skip("chest"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-8, 0, -1), [`setblock ${xyz(CHEST())} minecraft:chest[facing=north]{Items:[{Slot:13b,id:"minecraft:echo_shard",count:1}]}`]);
  const heard = await probe(chestCode());
  say("chest", heard);
  assert.equal(heard.program, "ok");
});

test("mode2 chestWool: the same with wool between the chest and the sensor", skip("chestWool"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-8, 0, -1), [
    `setblock ${xyz(CHEST())} minecraft:chest[facing=north]{Items:[{Slot:13b,id:"minecraft:echo_shard",count:1}]}`,
    `fill ${xyz(arena.at(-2, 0, 2))} ${xyz(arena.at(2, 2, 2))} minecraft:white_wool`
  ]);
  const heard = await probe(chestCode());
  say("chestWool", heard);
  assert.equal(heard.program, "ok");
});

const setCode = (item: string): string => `return await mc.place(${JSON.stringify(item)}, ${JSON.stringify(arena.at(0, 0, 1))});`;

test("mode2 setStone: a block of cobblestone set 3 blocks from the sensor", skip("setStone"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(0, 0, -1));
  await arena.cmd("give {bot} minecraft:cobblestone 8");
  await sleep(500);
  const heard = await probe(setCode("cobblestone"));
  say("setStone", heard);
  assert.equal(heard.program, "ok");
});

test("mode2 setWool: a block of wool set at the same place", skip("setWool"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(0, 0, -1));
  await arena.cmd("give {bot} minecraft:white_wool 8");
  await sleep(500);
  const heard = await probe(setCode("white_wool"));
  say("setWool", heard);
  assert.equal(heard.program, "ok");
});

test("mode2 wrapped: the sensor wrapped in wool, the way past it walked and a chest looked into", skip("wrapped"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  const sensor = SENSOR();
  const wrap = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 0, 1],
    [0, 0, -1],
    [0, 1, 0]
  ].map(([dx, dy, dz]) => `setblock ${sensor.x + dx!} ${sensor.y + dy!} ${sensor.z + dz!} minecraft:white_wool`);
  await lay(arena.at(-8, 0, 0), [...wrap, `setblock ${xyz(CHEST())} minecraft:chest[facing=north]{Items:[{Slot:13b,id:"minecraft:echo_shard",count:1}]}`]);
  sneakKnobs.sneak = false;
  try {
    const heard = await probe(`const walk = await mc.sneakTo(${JSON.stringify(arena.at(0, 0, -1))}, { range: 0, timeoutMs: 45000 }); const holds = await mc.chestContents(${JSON.stringify(CHEST())}); const on = await mc.sneakTo(${JSON.stringify(arena.at(8, 0, 0))}, { range: 0, timeoutMs: 45000 }); return { walk, holds: holds.items, on };`);
    say("wrapped", heard);
    assert.equal(heard.program, "ok");
  } finally {
    sneakKnobs.sneak = true;
  }
});

test("mode2 round: with the knob on, mc.sneakTo to a place beyond the shrieker goes round it", skip("round"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  // The straight way along z = 8 leads over the shrieker.
  await lay(arena.at(-6, 0, 8));
  const heard = await probe(sneakTo(arena.at(6, 0, 8)));
  say("round", heard, { feet: arena.bot.entity.position });
});

/**
 * Onto a block of half a height with the keys pressed by hand (the walk's own way leads onto no such block): sneaking,
 * straight at its middle, until the feet are over it or the time is up.
 */
async function sneakOnto(block: Vec3Like): Promise<Heard & { feet: Vec3Like; over: boolean }> {
  const wait = lastWarningAt + WARN_COOLDOWN_MS - Date.now();
  if (wait > 0) await sleep(wait);
  const { bot } = arena;
  let clicks = 0;
  let shrieks = 0;
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    const name = soundName(bot, packet.sound as never, packet.soundId) ?? "";
    if (name === "block.sculk_sensor.clicking") clicks += 1;
    if (name === "block.sculk_shrieker.shriek") shrieks += 1;
  };
  const before = await warnings();
  bot._client.on("sound_effect", onSound);
  const over = (): boolean => Math.hypot(block.x + 0.5 - bot.entity.position.x, block.z + 0.5 - bot.entity.position.z) < 0.25;
  try {
    bot.setControlState("sneak", true);
    await sleep(300);
    const until = Date.now() + 15000;
    while (!over() && Date.now() < until) {
      await bot.lookAt(new Vec3(block.x + 0.5, bot.entity.position.y + 1.5, block.z + 0.5), true);
      bot.setControlState("forward", true);
      await sleep(50);
    }
    bot.setControlState("forward", false);
    const reached = over();
    // On it, sneaking, for five seconds.
    await sleep(5000);
    const now = await warnings();
    if (now > before) lastWarningAt = Date.now();
    const p = bot.entity.position;
    return { startedAt: 0, clickAt: [], clicks, shrieks, before, after: now, program: "by hand", said: null, feet: { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, z: Math.round(p.z * 100) / 100 }, over: reached };
  } finally {
    bot.setControlState("forward", false);
    bot.setControlState("sneak", false);
    bot._client.removeListener("sound_effect", onSound);
  }
}

/**
 * mc.sneakTo over two walls, the second within the sensor's reach (a step saved up and carried), to a place 5 blocks
 * from the sensor, a chest 3.6 blocks from that place and 8.6 from the sensor (its lid is out of the sensor's reach: what
 * is heard is the body's step), the chest looked into, and 4 s later the body stood up by hand.
 */
async function chestAfterWalk(): Promise<Heard & { atChest: number; stoodAt: number; crouchedAfter: boolean }> {
  const { bot } = arena;
  const sensor = arena.at(10, 0, 0);
  const chest = arena.at(3, 0, -5);
  const wall = (x: number): string => `fill ${xyz(arena.at(x, 0, -12))} ${xyz(arena.at(x + 1, 0, 12))} minecraft:stone`;
  await lay(arena.at(-11, 0, -2), [
    `setblock ${xyz(SENSOR())} minecraft:air`,
    `setblock ${xyz(SHRIEKER())} minecraft:air`,
    `setblock ${xyz(sensor)} minecraft:sculk_sensor`,
    wall(-3),
    wall(1),
    `setblock ${xyz(chest)} minecraft:chest{Items:[{Slot:13b,id:"minecraft:echo_shard",count:1}]}`
  ]);
  let clicks = 0;
  const clickAt: number[] = [];
  let startedAt = Date.now();
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if ((soundName(bot, packet.sound as never, packet.soundId) ?? "") !== "block.sculk_sensor.clicking") return;
    clicks += 1;
    clickAt.push(Date.now() - startedAt);
  };
  const before = await warnings();
  bot._client.on("sound_effect", onSound);
  try {
    startedAt = Date.now();
    const walked = await arena.body.runProgram(sneakTo(arena.at(5, 0, -2)), { timeoutMs: 60000 });
    await sleep(3000);
    const walkClicks = clicks;
    const looked = await arena.body.runProgram(`const p = ${JSON.stringify(chest)}; const held = await mc.chestContents(p); const took = await mc.withdraw({ echo_shard: 1 }, { position: p }); return { held: held.items, took: took.withdrew, carried: mc.inventory().echo_shard ?? 0 };`, { timeoutMs: 30000 });
    await sleep(4000);
    const atChest = clicks - walkClicks;
    const crouchedAfter = crouched(bot);
    standUp(bot);
    await bot.look(bot.entity.yaw + 0.3, 0, true);
    await sleep(4000);
    const stoodAt = clicks - walkClicks - atChest;
    return { startedAt, clickAt, clicks: walkClicks, shrieks: 0, before, after: await warnings(), program: `${walked.status}, ${looked.status}`, said: { walk: walked.value ?? walked.error, chest: looked.value ?? looked.error }, atChest, stoodAt, crouchedAfter };
  } finally {
    bot._client.removeListener("sound_effect", onSound);
  }
}

test("mode2 chestCrouched: a chest in reach looked into from the crouch draws no step, and the body stays crouched", skip("chestCrouched"), async () => {
  const heard = await chestAfterWalk();
  say("chestCrouched", heard);
  assert.equal(heard.program, "ok, ok");
  assert.equal(heard.clicks + heard.atChest, 0, "nothing heard on the way or at the chest");
  assert.equal(heard.crouchedAfter, true);
});

test("mode2 chestStoodLine: the line, the storage call standing the body up first", skip("chestStoodLine"), async () => {
  sneakKnobs.click = false;
  try {
    say("chestStoodLine", await chestAfterWalk());
  } finally {
    sneakKnobs.click = true;
  }
});

test("mode2 onSensor: sneaked onto the sensor itself", skip("onSensor"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-4, 0, 4));
  const heard = await sneakOnto(SENSOR());
  say("onSensor", heard);
  assert.ok(heard.over, "the feet got onto the sensor");
});

test("mode2 onShrieker: sneaked onto the shrieker itself", skip("onShrieker"), async (t) => {
  if (!(await room())) return t.skip("three warnings already");
  await lay(arena.at(-4, 0, 8));
  const heard = await sneakOnto(SHRIEKER());
  say("onShrieker", heard);
  assert.ok(heard.over, "the feet got onto the shrieker");
});
