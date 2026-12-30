// Round mode11 (docs/phases/mode11.md): a chest shielded with wool and opened unheard (chestShield.ts), and what mc.sneakTo
// does at a ladder, at steps and where only wool makes a way (sneakWalk.ts), on a test server. The deep dark's mode is on
// for the bot. Each probe is one MEASURE line: the sculk sensors' clicks, the shriekers' shrieks, the server's own count of
// the player's warnings before and after.
//  - "ladder":     mc.sneakTo down a ladder of six and 3 on, nothing that hears it with a shrieker behind (one sensor, no
//                  shrieker); "ladderLine" with the knob off: the body hangs on it.
//  - "ladderHeard": the same with the shrieker: the only way, taken and said, one warning (at three warnings refused:
//                  "ladderLast", run last).
//  - "ladderRound": the same with a stair on the far side: the way goes round by it, no warning.
//  - "ladderUp":   up the same ladder and onto its platform.
//  - "steps":      mc.sneakTo over a stair of three up and three down, 4 blocks from the sensor.
//  - "wool":       a gap of three in the only walkway, wool carried; "woolLine" with the knob off (no way).
//  - "keys":       the same gap, forward pressed once by hand while the body goes back to the edge to set a block (the two keys
//                  hold it still: city B's hang); "keysLine" with the knob off: the ticks both are down.
//  - "noWool":     a chest in a sensor's hearing, none carried: refused, nothing opened.
//  - "chest":      the same with wool: opened, the item taken, no shriek; "chestLine" with the knob off.
//  - "double":     a double chest between two sensors, a shrieker behind each.
//  - "beside":     a sensor side by side with the chest: its shrieker is shut off from it instead.
//  - "under":      a sensor under the floor, in no line wool can stand in: opened, and said to be heard.
//  - "underLast":  the same at three warnings: refused.
// The probes run in the order they are declared below, "under" first (while no warning is counted) and "ladderHeard" fifth:
// each of the loud ones (under, ladderHeard, chestLine) is a warning, and the probes after them run with those counted.
//  - "digWool":    a block of wool dug up 3 blocks from the sensor, crouched (is it unheard as its setting is?).
// Env: PROBES (a comma list that selects; default all). Lines are read, not only the green.
// Run: npm run test:file -- src/body/chestShieldMode11.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { soundName } from "./hearing";
import { sneakKnobs, standUp } from "./sneakWalk";
import { setTaskModes, taskModeKnobs } from "./taskMode";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

const ASKED = (process.env.PROBES ?? "ladderLine,ladder,ladderUp,ladderRound,steps,woolLine,wool,keysLine,keys,noWool,chest,double,beside,digWool,ladderHeard,under,chestLine,underLast,ladderLast").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean; timeout: number } => ({ skip: !ASKED.includes(probe), timeout: 150000 });
/** The game counts no second warning of a player within this time. */
const WARN_COOLDOWN_MS = 11000;
let arena: Arena;
let lastWarningAt = 0;

before(async () => {
  arena = await openArena(process.env.PROBE_BOT ?? "Mode11Bot");
  setTaskModes(arena.bot, ["deep_dark"]);
});
after(async () => {
  setTaskModes(arena.bot, []);
  sneakKnobs.ladders = true;
  sneakKnobs.wool = true;
  taskModeKnobs.quietChests = true;
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const J = JSON.stringify;
const SHARD = `{Items:[{Slot:13b,id:"minecraft:echo_shard",count:1}]}`;

async function warnings(): Promise<number> {
  const said = await arena.cmd("data get entity {bot} warden_spawn_tracker.warning_level");
  const m = /(-?\d+)\s*$/.exec(said.trim());
  return m ? Number(m[1]) : -1;
}

/** The arena anew with the site; the bot in survival mode at `from` with `wool` blocks of white wool and a sword in its hand. */
async function lay(from: Vec3Like, site: string[], wool = 0): Promise<void> {
  // The probe before is taken away first, then the body stands up: a step the game saved up, a slide off a ladder it hung on,
  // are over before the next site's sensor is there (else a warning between two probes: seen four times in two runs).
  await arena.reset();
  standUp(arena.bot);
  await sleep(700);
  for (const command of site) await world(command);
  await arena.cmd("clear {bot}");
  await arena.cmd("give {bot} minecraft:iron_sword 1");
  if (wool > 0) await arena.cmd(`give {bot} minecraft:white_wool ${wool}`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd(`tp {bot} ${from.x + 0.5} ${from.y} ${from.z + 0.5}`);
  await sleep(1200);
}

async function probe(name: string, code: string, timeoutMs = 60000) {
  const wait = lastWarningAt + WARN_COOLDOWN_MS - Date.now();
  if (wait > 0) await sleep(wait);
  const { bot } = arena;
  let clicks = 0;
  let shrieks = 0;
  const steps: string[] = [];
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    const sound = soundName(bot, packet.sound as never, packet.soundId) ?? "";
    if (sound === "block.sculk_sensor.clicking") clicks += 1;
    if (sound === "block.sculk_shrieker.shriek") shrieks += 1;
  };
  const onStep = (line: string): void => void steps.push(line);
  const before = await warnings();
  bot._client.on("sound_effect", onSound);
  bot.on("chest_shield" as never, onStep as never);
  const t0 = Date.now();
  try {
    const result = await arena.body.runProgram(code, { timeoutMs });
    const ms = Date.now() - t0;
    await sleep(2500);
    const after = await warnings();
    if (after > before) lastWarningAt = Date.now();
    const p = bot.entity.position;
    const heard = { clicks, shrieks, before, after, program: result.status, ms, at: `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`, health: bot.health, said: (result.value ?? result.error) as any };
    console.log(`MEASURE mode11 ${name} ${J(heard)}`);
    for (const s of steps) console.log(`MEASURE mode11 ${name} step ${s}`);
    return heard;
  } finally {
    bot._client.removeListener("sound_effect", onSound);
    bot.removeListener("chest_shield" as never, onStep as never);
  }
}

const sneakTo = (to: Vec3Like, ms = 40000): string => `return await mc.sneakTo(${J(to)}, { range: 0, timeoutMs: ${ms} });`;
const take = (chest: Vec3Like): string => `const r = await mc.withdraw({ echo_shard: 1 }, { position: ${J(chest)} }); return { withdrew: r.withdrew, quiet: r.chest.quiet };`;

/** A platform six over the floor with a ladder down its side at (0, 0..5, 0), a sensor 4 from its foot, a shrieker by it. */
const ladderSite = (shrieker = true): string[] => [
  `fill ${xyz(arena.at(-4, 0, -1))} ${xyz(arena.at(-1, 5, 1))} minecraft:stone`,
  `fill ${xyz(arena.at(0, 0, 0))} ${xyz(arena.at(0, 5, 0))} minecraft:ladder[facing=east]`,
  `setblock ${xyz(arena.at(0, 0, 4))} minecraft:sculk_sensor`,
  ...(shrieker ? [`setblock ${xyz(arena.at(3, 0, 6))} minecraft:sculk_shrieker[can_summon=true]`] : [])
];

// First, while no warning is counted: at three it is refused (underLast).
test("mode11 under: a sensor in no line wool can stand in, heard and said", skip("under"), async () => {
  await lay(arena.at(-6, 0, -3), underSite(), 32);
  const heard = await probe("under", take(CHEST()));
  assert.equal(heard.program, "ok");
  assert.equal(heard.said.quiet.heardBy, 1);
});

test("mode11 ladderLine: with the knob off the sneak key holds the body on the ladder", skip("ladderLine"), async () => {
  await lay(arena.at(-3, 6, 0), ladderSite());
  sneakKnobs.ladders = false;
  try {
    const heard = await probe("ladderLine", sneakTo(arena.at(3, 0, 0), 16000), 20000);
    assert.notEqual(heard.program, "ok");
  } finally {
    sneakKnobs.ladders = true;
  }
});

test("mode11 ladder: down a ladder", skip("ladder"), async () => {
  await lay(arena.at(-3, 6, 0), ladderSite(false));
  const heard = await probe("ladder", sneakTo(arena.at(3, 0, 0)));
  assert.equal(heard.program, "ok");
  assert.equal(heard.said.ladderHeard, undefined);
});

test("mode11 ladderRound: a stair on the far side is taken before a ladder that is heard", skip("ladderRound"), async () => {
  const stair = [1, 2, 3, 4, 5].map((i) => `fill ${xyz(arena.at(-4 - i, 0, -1))} ${xyz(arena.at(-4 - i, 5 - i, 1))} minecraft:stone`);
  await lay(arena.at(-3, 6, 0), [...ladderSite(), ...stair]);
  const heard = await probe("ladderRound", sneakTo(arena.at(3, 0, 0)));
  assert.equal(heard.program, "ok");
  assert.equal(heard.said.ladderHeard, undefined);
  assert.equal(heard.after, heard.before, "no warning");
});

test("mode11 ladderHeard: the only way, heard and said", skip("ladderHeard"), async () => {
  await lay(arena.at(-3, 6, 0), ladderSite());
  const heard = await probe("ladderHeard", sneakTo(arena.at(3, 0, 0)));
  assert.equal(heard.program, "ok");
  assert.equal(heard.said.ladderHeard, true);
});

test("mode11 ladderUp: up the same ladder", skip("ladderUp"), async () => {
  await lay(arena.at(3, 0, 0), ladderSite());
  const heard = await probe("ladderUp", sneakTo(arena.at(-3, 6, 0)));
  assert.equal(heard.program, "ok");
  assert.equal(heard.after, heard.before, "no warning");
});

test("mode11 steps: a stair of three up and three down", skip("steps"), async () => {
  const stair: string[] = [];
  for (const [i, h] of [0, 1, 2, 2, 1, 0].entries()) stair.push(`fill ${xyz(arena.at(i - 3, 0, -12))} ${xyz(arena.at(i - 3, h, 12))} minecraft:stone`);
  await lay(arena.at(-7, 0, 1), [...stair, `setblock ${xyz(arena.at(-1, 3, 5))} minecraft:sculk_sensor`, `setblock ${xyz(arena.at(0, 3, 8))} minecraft:sculk_shrieker[can_summon=true]`]);
  const heard = await probe("steps", sneakTo(arena.at(7, 0, 1)));
  assert.equal(heard.program, "ok");
  assert.equal(heard.after, heard.before, "no warning");
});

/** Two platforms four over the floor with a gap of three between them; the sensor under the gap. */
const gapSite = (): string[] => [
  `fill ${xyz(arena.at(-6, 3, -1))} ${xyz(arena.at(-2, 3, 1))} minecraft:stone`,
  `fill ${xyz(arena.at(2, 3, -1))} ${xyz(arena.at(6, 3, 1))} minecraft:stone`,
  `setblock ${xyz(arena.at(0, 0, 0))} minecraft:sculk_sensor`,
  `setblock ${xyz(arena.at(0, 0, 3))} minecraft:sculk_shrieker[can_summon=true]`
];

test("mode11 woolLine: with the knob off there is no way", skip("woolLine"), async () => {
  await lay(arena.at(-5, 4, 0), gapSite(), 32);
  sneakKnobs.wool = false;
  try {
    const heard = await probe("woolLine", sneakTo(arena.at(5, 4, 0), 25000), 30000);
    assert.notEqual(heard.program, "ok");
  } finally {
    sneakKnobs.wool = true;
  }
});

test("mode11 wool: the gap bridged with wool, unheard", skip("wool"), async () => {
  await lay(arena.at(-5, 4, 0), gapSite(), 32);
  const heard = await probe("wool", sneakTo(arena.at(5, 4, 0)));
  assert.equal(heard.program, "ok");
  assert.equal(heard.after, heard.before, "no warning");
});

for (const on of [false, true]) {
  const name = on ? "keys" : "keysLine";
  test(`mode11 ${name}: the gap, and forward pressed once as the body goes back to the edge${on ? "" : ", the knob off"}`, skip(name), async () => {
    const { bot } = arena;
    await lay(arena.at(-5, 4, 0), gapSite(), 32);
    sneakKnobs.letGo = on;
    // The state city B's walk was found in, made by hand: once, on the ground, with the plugin's back key down.
    let pressed = 0;
    let both = 0;
    const press = (): void => {
      if (bot.getControlState("forward") && bot.getControlState("back")) both += 1;
      if (pressed > 0 || !bot.pathfinder.isBuilding() || !bot.getControlState("back") || !bot.entity.onGround) return;
      pressed += 1;
      bot.setControlState("forward", true);
    };
    bot.on("physicsTick", press);
    try {
      const heard = await probe(name, sneakTo(arena.at(5, 4, 0)));
      console.log(`MEASURE mode11 ${name} pressed ${pressed}, both keys down for ${both} ticks`);
      assert.equal(pressed, 1, "the plugin went back to an edge, and forward was pressed there");
      // Here the plugin plans anew after some three seconds and lets the keys go with it; at city B nothing did for fifteen.
      if (on) assert.equal(both, 0, "never held still by the two keys");
      else assert.ok(both >= 20, `the two keys held the body still (${both} ticks)`);
      assert.equal(heard.program, "ok");
      assert.equal(heard.after, heard.before, "no warning");
    } finally {
      bot.off("physicsTick", press);
      sneakKnobs.letGo = true;
    }
  });
}

const CHEST = (): Vec3Like => arena.at(0, 0, 0);
/** A chest, a sensor 4 off with a shrieker behind it, a second sensor on a pillar. */
const chestSite = (): string[] => [
  `setblock ${xyz(CHEST())} minecraft:chest[facing=north]${SHARD}`,
  `setblock ${xyz(arena.at(0, 0, 4))} minecraft:sculk_sensor`,
  `setblock ${xyz(arena.at(0, 0, 8))} minecraft:sculk_shrieker[can_summon=true]`,
  `fill ${xyz(arena.at(5, 0, 2))} ${xyz(arena.at(5, 2, 2))} minecraft:stone`,
  `setblock ${xyz(arena.at(5, 3, 2))} minecraft:sculk_sensor`
];

test("mode11 noWool: with no wool the chest is not opened", skip("noWool"), async () => {
  await lay(arena.at(-7, 0, -2), chestSite());
  const heard = await probe("noWool", take(CHEST()));
  assert.equal(heard.program, "error");
  assert.equal(heard.clicks, 0);
  assert.match(J(heard.said), /missing_item/);
});

test("mode11 chest: with wool it is shielded and opened unheard", skip("chest"), async () => {
  await lay(arena.at(-7, 0, -2), chestSite(), 32);
  const heard = await probe("chest", take(CHEST()));
  assert.equal(heard.program, "ok");
  assert.equal(heard.said.withdrew.echo_shard, 1);
  assert.equal(heard.after, heard.before, "no warning");
  assert.equal(heard.shrieks, 0);
});

test("mode11 double: a double chest between two sensors", skip("double"), async () => {
  await lay(arena.at(0, 0, -7), [
    `setblock ${xyz(arena.at(0, 0, 0))} minecraft:chest[facing=north,type=left]${SHARD}`,
    `setblock ${xyz(arena.at(1, 0, 0))} minecraft:chest[facing=north,type=right]`,
    `setblock ${xyz(arena.at(-4, 0, 2))} minecraft:sculk_sensor`,
    `setblock ${xyz(arena.at(-7, 0, 4))} minecraft:sculk_shrieker[can_summon=true]`,
    `setblock ${xyz(arena.at(5, 0, 1))} minecraft:sculk_sensor`,
    `setblock ${xyz(arena.at(8, 0, 3))} minecraft:sculk_shrieker[can_summon=true]`
  ], 32);
  const heard = await probe("double", take(arena.at(0, 0, 0)), 90000);
  assert.equal(heard.program, "ok");
  assert.equal(heard.after, heard.before, "no warning");
});

test("mode11 beside: a sensor side by side with the chest", skip("beside"), async () => {
  await lay(arena.at(-6, 0, -3), [
    `setblock ${xyz(CHEST())} minecraft:chest[facing=north]${SHARD}`,
    `setblock ${xyz(arena.at(1, 0, 0))} minecraft:sculk_sensor`,
    `setblock ${xyz(arena.at(5, 0, 1))} minecraft:sculk_shrieker[can_summon=true]`
  ], 32);
  const heard = await probe("beside", take(CHEST()));
  assert.equal(heard.program, "ok");
  assert.equal(heard.shrieks, 0, "the sensor clicks, its shrieker hears nothing");
  assert.equal(heard.after, heard.before, "no warning");
});

test("mode11 digWool: wool dug up beside a sensor, the body crouched and still", skip("digWool"), async () => {
  await lay(arena.at(0, 0, -1), [
    `setblock ${xyz(arena.at(0, 0, 1))} minecraft:white_wool`,
    `setblock ${xyz(arena.at(0, 0, 4))} minecraft:sculk_sensor`,
    `setblock ${xyz(arena.at(0, 0, 8))} minecraft:sculk_shrieker[can_summon=true]`
  ]);
  const { bot } = arena;
  bot.setControlState("sneak", true);
  await sleep(600);
  const heard = await probe("digWool", `await mc.wait(100); return 1;`);
  const block = bot.blockAt(new Vec3(arena.at(0, 0, 1).x, arena.at(0, 0, 1).y, arena.at(0, 0, 1).z));
  let clicks = 0;
  const onSound = (packet: { sound?: unknown; soundId?: number }): void => {
    if (soundName(bot, packet.sound as never, packet.soundId) === "block.sculk_sensor.clicking") clicks += 1;
  };
  bot._client.on("sound_effect", onSound);
  bot.setControlState("sneak", true);
  await sleep(300);
  await bot.dig(block!);
  await sleep(2500);
  bot._client.removeListener("sound_effect", onSound);
  bot.setControlState("sneak", false);
  console.log(`MEASURE mode11 digWool dug: now ${bot.blockAt(block!.position)?.name}, clicks ${clicks}, warnings ${heard.after} then ${await warnings()}`);
});

/** A sensor under the chest, its shrieker two on in the floor: a stone between them, no cell for wool. */
const underSite = (): string[] => [
  `setblock ${xyz(CHEST())} minecraft:chest[facing=north]${SHARD}`,
  `setblock ${xyz(arena.at(0, -1, 0))} minecraft:sculk_sensor`,
  `setblock ${xyz(arena.at(2, -1, 0))} minecraft:sculk_shrieker[can_summon=true]`
];


test("mode11 chestLine: with the knob off the lid is heard", skip("chestLine"), async () => {
  await lay(arena.at(-7, 0, -2), chestSite(), 32);
  taskModeKnobs.quietChests = false;
  try {
    const heard = await probe("chestLine", take(CHEST()));
    assert.equal(heard.after, heard.before + 1);
  } finally {
    taskModeKnobs.quietChests = true;
  }
});

test("mode11 underLast: the same at three warnings is not opened", skip("underLast"), async (t) => {
  if ((await warnings()) !== 3) return t.skip("the count is not at three");
  await lay(arena.at(-6, 0, -3), underSite(), 32);
  const heard = await probe("underLast", take(CHEST()));
  assert.equal(heard.program, "error");
  assert.match(J(heard.said), /cannot_place/);
  assert.equal(heard.after, 3);
});

test("mode11 ladderLast: a ladder that is heard is not taken at three warnings", skip("ladderLast"), async (t) => {
  if ((await warnings()) !== 3) return t.skip("the count is not at three");
  await lay(arena.at(-3, 6, 0), ladderSite());
  const heard = await probe("ladderLast", sneakTo(arena.at(3, 0, 0)));
  assert.equal(heard.program, "error");
  assert.match(J(heard.said), /unreachable/);
  assert.equal(heard.after, 3);
});
