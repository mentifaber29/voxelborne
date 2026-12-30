// Round mode5 (docs/phases/mode5.md): the sand trap where the warden comes out beside its shrieker, and the skill's own
// retreat after a try that failed. Each probe is one MEASURE line; they assert only that their warden was there. Read the
// lines, not the green.
// The game's facts, the blocks set by command:
//  - "ringShrieker": a warden called as in mode3's probes (a sensor, the bot's jumps); as it appears a sculk shrieker is
//    set in the cell east of it with one wool on it, and wool 2 high on its three other sides; the bot in creative mode
//    and far. Whether it stays in that ring for 32 s, and for 20 s more with three sand let fall in.
//  - "emerge": a warden summoned by command with the memory of coming out of the ground: its pose, anger and place for
//    20 s (whether such a warden stands in its cell as a called one does: the next probe's warden).
// The skill (sandTrap.ts mc.buryWarden), the body's own hands, the reflexes on:
//  - "skillBeside": the bot beside a shrieker with 16 wool and 6 sand, one call of mc.buryWarden; when the body stands on
//    the shrieker a warden is summoned in the cell west of it (SUMMON=emerge: coming out of the ground as far as the
//    probe "emerge" shows it does; SUMMON=noai: one that does nothing). When the ring was closed (the wool over the
//    shrieker among it) and the sand in, the call's result. "skillBesideLine": the same with trapPlanKnobs.shriekerSide off.
//  - "retreat": in a corridor 100 long and 5 wide, a carpet on every second cell of the floor round the shrieker (no
//    ring fits anywhere a warden can come out), one call of mc.buryWarden({ anyRoom: true }): the call's error, the
//    events, the reactions, the bot's distance from the warden and its pose and anger every 2 s until the call is over
//    and 20 s more. "retreatLine": the same with bury.retreat off (the error at once, the body's own reactions after it).
// Env: MODE5TRAP (a comma list of the probes; default ringShrieker,skillBeside), SUMMON (emerge or noai).
// Run: MODE5TRAP=ringShrieker,skillBeside npm run test:file -- src/body/sandTrapMode5.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { POSE, boxAway, readWarden } from "./deepDark";
import { bury, forgetTrap } from "./sandTrap";
import { trapPlanKnobs } from "./sandTrapPlan";
import { standUp } from "./sneakWalk";
import { openArena, type Arena } from "./testing/arena";
import { sleep } from "./testing/helpers";

const ASKED = (process.env.MODE5TRAP ?? "ringShrieker,skillBeside").split(",").map((p) => p.trim());
const skip = (probe: string): { skip: boolean } => ({ skip: !ASKED.includes(probe) });
const SUMMON = (process.env.SUMMON ?? "emerge").trim();
let arena: Arena;
// The corridor of the retreat's probes, in the sky beside the arena.
const LONG = 100;
const X0 = 8200 - 50;
const Z0 = 8200 - 60;
const Y = 200;
const ZMID = Z0 + 2;

before(async () => {
  arena = await openArena("Mode5TrapBot");
});
after(async () => {
  await arena?.cmd("execute in minecraft:overworld run kill @e[type=minecraft:warden]").catch(() => undefined);
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.close();
});

const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const poseName = (pose: number | undefined): string => (pose === POSE.EMERGING ? "emerging" : pose === POSE.SNIFFING ? "sniffing" : pose === POSE.ROARING ? "roaring" : pose === POSE.DIGGING ? "digging" : String(pose ?? "?"));
const wardenOf = (): Entity | undefined => Object.values(arena.bot.entities).find((e) => e.name === "warden" && e.isValid);
const SHRIEKER = (): Vec3Like => arena.at(0, 0, 0);
const SENSOR = (): Vec3Like => arena.at(0, 0, 2);
const EMERGING = `{PersistenceRequired:1b,Brain:{memories:{"minecraft:is_emerging":{value:{},ttl:134L},"minecraft:dig_cooldown":{value:{},ttl:1200L}}}}`;

async function placeOf(near: Vec3Like): Promise<Vec3 | null> {
  const m = /entity data: \[(-?[\d.]+)d?, (-?[\d.]+)d?, (-?[\d.]+)d?\]/.exec(await world(`execute positioned ${xyz(near)} run data get entity @e[type=minecraft:warden,limit=1,sort=nearest] Pos`).catch(() => ""));
  return m ? new Vec3(Number(m[1]), Number(m[2]), Number(m[3])) : null;
}

/** Jumps on the spot by a sensor until a warden comes out (mode3's callWarden). */
async function callWarden(): Promise<{ entity: Entity; at: number }> {
  const { bot } = arena;
  for (let jumps = 1; jumps <= 6; jumps++) {
    bot.setControlState("jump", true);
    await sleep(120);
    bot.setControlState("jump", false);
    const until = Date.now() + 10_600;
    while (Date.now() < until) {
      const entity = wardenOf();
      if (entity) return { entity, at: Date.now() };
      await sleep(50);
    }
  }
  throw new Error("no warden came after six jumps");
}

test("mode5 ringShrieker: a called warden in a ring whose east side is a sculk shrieker with one wool on it", skip("ringShrieker"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  const { bot } = arena;
  await world(`setblock ${xyz(SHRIEKER())} minecraft:sculk_shrieker[can_summon=true]`);
  await world(`setblock ${xyz(SENSOR())} minecraft:sculk_sensor`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd(`tp {bot} ${arena.at(-4, 0, 0).x + 0.5} ${arena.at(-4, 0, 0).y} ${arena.at(-4, 0, 0).z + 0.5}`);
  await sleep(1500);
  const called = await callWarden();
  const at = called.entity.position.clone();
  const cell = { x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) };
  // The ring: a shrieker with one wool on it to the east, wool 2 high on the other three sides.
  const set = [
    await world(`setblock ${cell.x + 1} ${cell.y} ${cell.z} minecraft:sculk_shrieker[can_summon=false]`),
    await world(`setblock ${cell.x + 1} ${cell.y + 1} ${cell.z} minecraft:white_wool`),
    await world(`fill ${cell.x - 1} ${cell.y} ${cell.z} ${cell.x - 1} ${cell.y + 1} ${cell.z} minecraft:white_wool`),
    await world(`fill ${cell.x} ${cell.y} ${cell.z + 1} ${cell.x} ${cell.y + 1} ${cell.z + 1} minecraft:white_wool`),
    await world(`fill ${cell.x} ${cell.y} ${cell.z - 1} ${cell.x} ${cell.y + 1} ${cell.z - 1} minecraft:white_wool`)
  ];
  const ringMs = Date.now() - called.at;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("gamemode creative {bot}");
  await arena.cmd(`tp {bot} ${arena.at(-11, 0, -11).x + 0.5} ${arena.at(-11, 0, -11).y} ${arena.at(-11, 0, -11).z + 0.5}`);
  const sec = (): number => r1((Date.now() - called.at) / 1000);
  const track: string[] = [];
  const note = async (what: string): Promise<boolean> => {
    const p = await placeOf(cell);
    const entity = wardenOf();
    const read = entity ? readWarden(bot, entity) : null;
    track.push(`${sec()} ${what}: ${p ? `(${r1(p.x - cell.x)}, ${r1(p.y - cell.y)}, ${r1(p.z - cell.z)})` : "none"} ${read ? `${poseName(read.pose)} ${read.anger ?? 0}` : ""}`);
    return !!p && Math.floor(p.x) === cell.x && Math.floor(p.z) === cell.z;
  };
  let stayed = true;
  while (Date.now() - called.at < 32_000) {
    await sleep(4000);
    stayed = (await note("ringed")) && stayed;
  }
  for (let i = 0; i < 3; i++) {
    await world(`setblock ${cell.x} ${cell.y + 6} ${cell.z} minecraft:sand`);
    await sleep(2000);
  }
  let stayedBuried = true;
  for (let i = 0; i < 5; i++) {
    await sleep(4000);
    stayedBuried = (await note("buried")) && stayedBuried;
  }
  const shriekerStill = /Test passed/.test(await world(`execute if block ${cell.x + 1} ${cell.y} ${cell.z} minecraft:sculk_shrieker`));
  console.log(`MEASURE mode5trap ringShrieker ${JSON.stringify({ gameMode: bot.game.gameMode, cellFromShrieker: [cell.x - SHRIEKER().x, cell.y - SHRIEKER().y, cell.z - SHRIEKER().z], ringSetAfterMs: ringMs, set: set.map((s) => s.slice(0, 28)), stayedInRing32s: stayed, stayedBuried20s: stayedBuried, shriekerStill, track })}`);
  await world("kill @e[type=minecraft:warden]");
  await arena.cmd("gamemode survival {bot}");
});

test("mode5 emerge: a warden summoned with the memory of coming out of the ground", skip("emerge"), async () => {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  const { bot } = arena;
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await arena.cmd(`tp {bot} ${arena.at(-6, 0, 0).x + 0.5} ${arena.at(-6, 0, 0).y} ${arena.at(-6, 0, 0).z + 0.5}`);
  await sleep(1500);
  const cell = arena.at(3, 0, 0);
  const reply = await world(`summon minecraft:warden ${cell.x + 0.5} ${cell.y} ${cell.z + 0.5} ${EMERGING}`);
  const from = Date.now();
  const series: string[] = [];
  let last = "";
  let seen = false;
  while (Date.now() - from < 20_000) {
    const entity = wardenOf();
    if (entity) {
      seen = true;
      const read = readWarden(bot, entity);
      const now = `${poseName(read.pose)} ${read.anger ?? 0} (${r1(entity.position.x - cell.x - 0.5)}, ${r1(entity.position.z - cell.z - 0.5)})`;
      if (now !== last) series.push(`${r1((Date.now() - from) / 1000)} ${now}`);
      last = now;
    }
    await sleep(100);
  }
  console.log(`MEASURE mode5trap emerge ${JSON.stringify({ gameMode: bot.game.gameMode, reply: reply.slice(0, 40), series })}`);
  await world("kill @e[type=minecraft:warden]");
  assert.ok(seen, "the warden was there");
});

async function skillBeside(shriekerSide: boolean): Promise<void> {
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  const { bot } = arena;
  forgetTrap(bot);
  const shrieker = SHRIEKER();
  await world(`setblock ${xyz(shrieker)} minecraft:sculk_shrieker[can_summon=true]`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("give {bot} minecraft:white_wool 16");
  await arena.cmd("give {bot} minecraft:sand 6");
  await arena.cmd(`tp {bot} ${shrieker.x + 1.5} ${shrieker.y} ${shrieker.z + 0.5}`);
  await sleep(1500);
  trapPlanKnobs.shriekerSide = shriekerSide;
  const cell = new Vec3(shrieker.x - 1, shrieker.y, shrieker.z);
  const began = Date.now();
  let from = 0;
  let ringAt: number | null = null;
  let overShriekerAt: number | null = null;
  let sandAt: number | null = null;
  let summoned = "";
  const name = (x: number, y: number, z: number): string => bot.blockAt(new Vec3(x, y, z))?.name ?? "?";
  const poses: string[] = [];
  let lastPose = "";
  const blocks = setInterval(() => {
    // The warden, as the body stands on the shrieker.
    const p = bot.entity.position;
    if (!summoned && Math.floor(p.x) === shrieker.x && Math.floor(p.z) === shrieker.z && bot.entity.onGround) {
      summoned = "asked";
      from = Date.now();
      void world(`summon minecraft:warden ${cell.x + 0.5} ${cell.y} ${cell.z + 0.5} ${SUMMON === "noai" ? "{NoAI:1b,PersistenceRequired:1b}" : EMERGING}`).then((reply) => (summoned = reply.slice(0, 30)));
    }
    if (!from) return;
    const entity = wardenOf();
    if (entity) {
      const now = poseName(readWarden(bot, entity).pose);
      if (now !== lastPose) poses.push(`${r1((Date.now() - from) / 1000)} ${now}`);
      lastPose = now;
    }
    const wool = (x: number, y: number, z: number): boolean => name(x, y, z).endsWith("_wool");
    const over = wool(shrieker.x, shrieker.y + 1, shrieker.z);
    if (over && overShriekerAt === null) overShriekerAt = Date.now() - from;
    const ringed = over && [[-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => wool(cell.x + dx, cell.y, cell.z + dz) && wool(cell.x + dx, cell.y + 1, cell.z + dz));
    if (ringed && ringAt === null) ringAt = Date.now() - from;
    const sand = [0, 1, 2].every((dy) => name(cell.x, cell.y + dy, cell.z) === "sand");
    if (sand && sandAt === null) sandAt = Date.now() - from;
  }, 100);
  arena.body.reflexes.start();
  let result: unknown;
  let reactions: string[] = [];
  // The whole hold is mode3's measure: here the call is cut 25 s after the sand (or after 90 s).
  const stop = setInterval(() => {
    if ((sandAt !== null && Date.now() - from - sandAt > 25_000) || Date.now() - began > 90_000) arena.body.interrupt("the probe's time");
  }, 250);
  try {
    const r = await arena.body.runProgram("return await mc.buryWarden();", { timeoutMs: 120_000 });
    result = r.status === "ok" ? r.value : { status: r.status, error: r.error };
    reactions = r.events.filter((e) => e.type === "reflex").map((e) => `${(e as { name: string }).name}: ${String((e as { detail: string }).detail).slice(0, 160)}`);
  } finally {
    clearInterval(blocks);
    clearInterval(stop);
    arena.body.reflexes.stop();
    trapPlanKnobs.shriekerSide = true;
    forgetTrap(bot);
    standUp(bot);
  }
  const entity = wardenOf();
  const inCell = !!entity && Math.floor(entity.position.x) === cell.x && Math.floor(entity.position.z) === cell.z;
  const shriekerStill = name(shrieker.x, shrieker.y, shrieker.z) === "sculk_shrieker";
  console.log(
    `MEASURE mode5trap ${shriekerSide ? "skillBeside" : "skillBesideLine"} ${JSON.stringify({ gameMode: bot.game.gameMode, shriekerSide, summon: SUMMON, summoned, wardenAppearedAtS: from ? r1((from - began) / 1000) : null, poses, woolOverShriekerAtS: overShriekerAt === null ? null : r1(overShriekerAt / 1000), ringClosedAtS: ringAt === null ? null : r1(ringAt / 1000), sandInAtS: sandAt === null ? null : r1(sandAt / 1000), wardenInCell: inCell, shriekerStill, health: r1(bot.health), result: JSON.stringify(result).slice(0, 700), reactions })}`
  );
  await world("kill @e[type=minecraft:warden]");
  assert.ok(from > 0, "the warden was summoned");
}

test("mode5 skillBeside: mc.buryWarden with the warden in the cell beside its shrieker", skip("skillBeside"), () => skillBeside(true));
test("mode5 skillBesideLine: the same with the shrieker no side of the ring", skip("skillBesideLine"), () => skillBeside(false));

async function retreat(on: boolean): Promise<void> {
  const { bot } = arena;
  await world("kill @e[type=minecraft:warden]");
  await arena.reset();
  forgetTrap(bot);
  await world(`forceload add ${X0 - 2} ${Z0 - 2} ${X0 + LONG + 2} ${Z0 + 6}`);
  for (let i = 0; i < 40; i++) {
    const reply = await world(`fill ${X0 - 1} ${Y - 2} ${Z0 - 1} ${X0 + LONG + 1} ${Y + 6} ${Z0 + 5} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) break;
    await sleep(250);
  }
  await world(`fill ${X0} ${Y} ${Z0} ${X0 + LONG} ${Y + 5} ${Z0 + 4} minecraft:air`);
  await world(`fill ${X0} ${Y - 1} ${Z0} ${X0 + LONG} ${Y - 1} ${Z0 + 4} minecraft:stone`);
  const shrieker = new Vec3(X0 + 8, Y, ZMID);
  // A carpet on every second cell of the floor a warden can come out on: no ring is free of one.
  for (let x = X0; x <= X0 + 16; x++) for (let z = Z0; z <= Z0 + 4; z++) if ((x + z) % 2 === 0 && !(x === shrieker.x && z === shrieker.z)) await world(`setblock ${x} ${Y} ${z} minecraft:gray_carpet`);
  await world(`setblock ${xyz(shrieker)} minecraft:sculk_shrieker[can_summon=true]`);
  await arena.cmd("gamemode survival {bot}");
  await arena.cmd("give {bot} minecraft:white_wool 16");
  await arena.cmd("give {bot} minecraft:sand 6");
  await world(`tp {bot} ${shrieker.x + 1.5} ${Y} ${shrieker.z + 0.5}`);
  await sleep(2500);
  bury.retreat = on;
  const began = Date.now();
  const sec = (): number => r1((Date.now() - began) / 1000);
  const reactions: string[] = [];
  const onStart = (d: { name: string; why: string }): void => void reactions.push(`${sec()} START ${d.name}: ${d.why.slice(0, 100)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void reactions.push(`${sec()} END ${d.name}: ${String(d.outcome).slice(0, 200)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  const track: string[] = [];
  let appeared: number | null = null;
  let goneAt: number | null = null;
  let digging = false;
  let nearestAfter = Infinity;
  let lowest = bot.health;
  let cell: Vec3 | null = null;
  const timer = setInterval(() => {
    lowest = Math.min(lowest, bot.health);
    const w = wardenOf();
    if (w && appeared === null) {
      appeared = sec();
      cell = w.position.floored();
    }
    if (!w && appeared !== null && goneAt === null) goneAt = sec();
    if (w && readWarden(bot, w).pose === POSE.DIGGING) digging = true;
  }, 100);
  const tracker = setInterval(() => {
    const w = wardenOf();
    if (!w) return void (appeared !== null && track.length < 80 && track.push(`${sec()}: warden gone, bot at ${r1(bot.entity.position.x - shrieker.x)}`));
    const read = readWarden(bot, w);
    const d = w.position.distanceTo(bot.entity.position);
    if (appeared !== null && sec() - appeared > 12) nearestAfter = Math.min(nearestAfter, d);
    track.push(`${sec()}: bot ${r1(bot.entity.position.x - shrieker.x)} warden ${r1(w.position.x - shrieker.x)} off ${r1(d)} every way ${r1(boxAway(w.position, bot.entity.position))} ${poseName(read.pose)} ${read.anger ?? 0}${bot.getControlState("sneak") ? " sneaking" : ""}`);
  }, 2000);
  arena.body.reflexes.start();
  let result: unknown;
  let events: string[] = [];
  let callS = 0;
  try {
    const r = await arena.body.runProgram("return await mc.buryWarden({ anyRoom: true });", { timeoutMs: 400_000 });
    callS = sec();
    result = r.status === "ok" ? r.value : { status: r.status, error: r.error };
    events = r.events.filter((e) => e.type === "reflex").map((e) => `${(e as { name: string }).name}: ${String((e as { detail: string }).detail).slice(0, 300)}`);
    // What the body does by itself after the call.
    const until = Date.now() + 20_000;
    while (Date.now() < until && bot.health > 0) await sleep(250);
  } finally {
    clearInterval(timer);
    clearInterval(tracker);
    arena.body.reflexes.stop();
    bury.retreat = true;
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    forgetTrap(bot);
    standUp(bot);
    bot.clearControlStates();
  }
  const c = cell as Vec3 | null;
  console.log(
    `MEASURE mode5trap ${on ? "retreat" : "retreatLine"} ${JSON.stringify({ gameMode: bot.game.gameMode, retreat: on, wardenAppearedAtS: appeared, wardenCellFromShrieker: c ? [c.x - shrieker.x, c.y - shrieker.y, c.z - shrieker.z] : null, callEndedAtS: callS, wardenGoneAtS: goneAt, wentIntoTheGround: digging, nearestAfter12s: Number.isFinite(nearestAfter) ? r1(nearestAfter) : null, botFromShrieker: r1(bot.entity.position.x - shrieker.x), health: r1(bot.health), lowest: r1(lowest), result: JSON.stringify(result).slice(0, 1100), events, reactions, track })}`
  );
  await world("kill @e[type=minecraft:warden]");
  await world(`forceload remove ${X0 - 2} ${Z0 - 2} ${X0 + LONG + 2} ${Z0 + 6}`).catch(() => undefined);
  assert.ok(appeared !== null, "the warden was there");
}

test("mode5 retreat: a try that fails, the retreat the skill's own", skip("retreat"), () => retreat(true));
test("mode5 retreatLine: the same with the error at once and the body's own reactions", skip("retreatLine"), () => retreat(false));
