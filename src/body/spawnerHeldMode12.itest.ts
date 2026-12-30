// Round mode12 (docs/phases/mode12.md) on the server: a fight beside a spawner that the body may not put out now. The case, a run
// with a model at the fourth ancient city (docs/phases/mode11.md, section 3): a dungeon's zombie spawner near the city, a zombie at
// hand, no program running. The tick cut the defend for the spawner (8g) and did not begin to break it, the chore being held there
// (pass1, pass2): the defend was begun and cut seven times in five seconds.
// The site in the test arena: a zombie spawner that spawns nothing 4 blocks from the bot, a zombie of 60 health let loose at it, a
// sculk sensor 11 blocks off, which holds the chore, or none. Each probe is one MEASURE line.
//  - "line": spawnerKnobs.heldAsked off, the sensor there: the defend cut for the spawner again and again, the spawner left.
//  - "fix":  the round's rule: no such cut, the zombie fought to its end, the spawner left (a dig there is heard).
//  - "free": the rule on, no sensor: the spawner is broken first, as since 8g.
// Run: npm run test:file -- src/body/spawnerHeldMode12.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { cityPassKnobs } from "./cityPass";
import { spawnerKnobs } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

let arena: Arena;
const xyz = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const world = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);
const SPAWNER = (): Vec3Like => arena.at(4, 0, 0);
const SENSOR = (): Vec3Like => arena.at(-8, 0, -8);
const CUT = /a spawner to put out/;

interface Probe {
  cuts: number;
  defends: number;
  broke: number;
  spawnerLeft: boolean;
  zombieLeft: boolean;
  killedAfter: number | null;
  lowest: number;
  reactions: string[];
}

async function probe(name: string, opts: { asked: boolean; sensor: boolean }): Promise<Probe> {
  spawnerKnobs.heldAsked = opts.asked;
  await arena.reset();
  await arena.cmd("gamemode survival {bot}");
  const { bot, body } = arena;
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const item of ["iron_sword", "iron_pickaxe", "iron_axe"]) await arena.cmd(`give {bot} minecraft:${item} 1`);
  await arena.cmd("give {bot} minecraft:cooked_beef 32");
  // A spawner of zombies that never spawns: no player is in its range of 0.
  await world(`setblock ${xyz(SPAWNER())} minecraft:spawner{SpawnData:{entity:{id:"minecraft:zombie"}},Delay:32000s,RequiredPlayerRange:0s}`);
  await world(`setblock ${xyz(SENSOR())} minecraft:${opts.sensor ? "sculk_sensor" : "air"}`);
  const at = (p: Vec3Like): string | undefined => bot.blockAt(bot.entity.position.clone().set(p.x, p.y, p.z))?.name;
  await eventually(() => at(SPAWNER()) === "spawner" && at(SENSOR()) === (opts.sensor ? "sculk_sensor" : "air") && bot.inventory.items().some((i) => i.name === "cooked_beef"), "the site and the kit seen", 10_000);
  // What a sensor was read to be is kept for a second (sensorHearsWork).
  await sleep(1500);
  const foe = arena.at(2, 0, 3);
  await world(`summon minecraft:zombie ${foe.x + 0.5} ${foe.y} ${foe.z + 0.5} {PersistenceRequired:1b,Tags:["mode12"],attributes:[{id:"minecraft:max_health",base:60.0d}],Health:60f,active_effects:[{id:"minecraft:fire_resistance",duration:4000,amplifier:0}]}`);
  const zombie = (): boolean => Object.values(bot.entities).some((e) => e.name === "zombie");
  await eventually(zombie, "the zombie seen", 10_000);
  const cursor = body.events.cursor();
  const t0 = Date.now();
  let lowest = bot.health;
  let killedAfter: number | null = null;
  body.reflexes.start();
  try {
    while (Date.now() - t0 < 25_000) {
      await sleep(100);
      lowest = Math.min(lowest, bot.health);
      if (killedAfter === null && !zombie()) killedAfter = Math.round((Date.now() - t0) / 100) / 10;
      if (killedAfter !== null && (opts.sensor || at(SPAWNER()) !== "spawner")) break;
    }
  } finally {
    body.reflexes.stop();
    await body.reflexes.settled();
  }
  const reactions = body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${String(e.detail).slice(0, 170)}`] : []));
  const p: Probe = {
    cuts: reactions.filter((r) => /^defend/.test(r) && CUT.test(r)).length,
    defends: reactions.filter((r) => /^defend/.test(r)).length,
    broke: reactions.filter((r) => /^break_spawner/.test(r)).length,
    spawnerLeft: at(SPAWNER()) === "spawner",
    zombieLeft: zombie(),
    killedAfter,
    lowest: Math.round(lowest * 10) / 10,
    reactions
  };
  console.log(`MEASURE mode12 ${name} ${JSON.stringify({ gameMode: bot.game.gameMode, heldAsked: spawnerKnobs.heldAsked, sensors: cityPassKnobs.sensors, ...p })}`);
  return p;
}

before(async () => {
  arena = await openArena("Mode12Bot");
  await arena.cmd("gamerule spawn_mobs false").catch(() => undefined);
});

after(async () => {
  spawnerKnobs.heldAsked = true;
  await arena?.close();
});

test("mode12 line: the defend is cut for a spawner the body does not begin to break", { timeout: 90_000 }, async () => {
  const p = await probe("line", { asked: false, sensor: true });
  assert.ok(p.cuts >= 2, `cut ${p.cuts} times`);
  assert.equal(p.broke, 0);
  assert.equal(p.spawnerLeft, true);
});

test("mode12 fix: with the chore held the zombie is fought to its end", { timeout: 90_000 }, async () => {
  const p = await probe("fix", { asked: true, sensor: true });
  assert.equal(p.cuts, 0, p.reactions.join(" | "));
  assert.equal(p.zombieLeft, false, "killed");
  assert.equal(p.broke, 0, "the chore still waits: a dig is heard");
  assert.equal(p.spawnerLeft, true);
});

test("mode12 free: with nothing that holds the chore the spawner is broken first, as since 8g", { timeout: 90_000 }, async () => {
  const p = await probe("free", { asked: true, sensor: false });
  assert.ok(p.broke >= 1, p.reactions.join(" | "));
  assert.equal(p.spawnerLeft, false);
});
