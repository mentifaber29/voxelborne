// Round 6p on the server, the owner's word (2026-11-21): no idle nights; at the surface more care the less
// armour is worn; a bed crafted from 3 wool and 3 planks and slept in at night as a standard skill.
// - The night's care by gear (caution.ts): three zombies at night are a group run from with no armour,
//   fought in full iron with a shield (as by day); an unarmed bot runs from further off at night, and
//   arms up from what it carries before a mob comes.
// - The bed (nightBed.ts): crafted, set down, slept in, the night skipped, then taken up or left standing
//   (BED_CARRY, the world spawn's distance); none with a monster within 8, the sleep once it is gone.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> 6p -- npx tsx --test --test-concurrency=1 src/body/night.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCaution } from "./caution";
import { forgetBeds } from "./nightBed";
import { readyShield } from "./shield";
import { setSpawnPoint, spawnPointOf } from "./spawnCell";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("NightTestBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  delete process.env.BED_CARRY;
  // A thunderstorm is night for the monsters and the bed (caution.ts, nightBed.ts): clear weather, so that day is day.
  await arena.cmd("weather clear");
  await arena.reset();
  forgetCaution(arena.bot);
  forgetBeds(arena.bot);
  setSpawnPoint(arena.bot, null);
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
/** The mobs of a kind alive in the arena's box (the client tracks the ground's far below too: 136 down, within 80 across). */
const living = (name: string): number =>
  Object.values(arena.bot.entities).filter(
    (e) => e.name === name && (e as { health?: number }).health !== 0 && e.position && Math.abs(e.position.y - arena.origin.y) <= 12 && Math.abs(e.position.x - arena.origin.x) <= 14 && Math.abs(e.position.z - arena.origin.z) <= 14
  ).length;
const timeOfDay = (): number => arena.bot.time.timeOfDay;
/** The events' cursor where the reflexes were last started (withReflexes). */
let since = 0;
/** A sleep reaction ended since the reflexes were started, it is morning, and nothing runs. */
const sleptToMorning = (): boolean => timeOfDay() < 12000 && arena.body.reflexes.reacting === null && reflexLines(since).some((l) => l.startsWith("sleep: "));

async function night(ticks = 14000): Promise<void> {
  await arena.cmd(`time set ${ticks}`);
  await eventually(() => Math.abs(timeOfDay() - ticks) < 200, `time ${ticks} at the client`, 5000);
  forgetCaution(arena.bot);
}

/** Runs the reflexes for up to `ms` or until `done`, the reactions they start recorded. */
async function withReflexes(ms: number, done: () => boolean): Promise<{ started: string[]; lines: string[] }> {
  const bot = arena.bot;
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${data.name}: ${data.why}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  const cursor = arena.body.events.cursor();
  since = cursor;
  try {
    arena.body.reflexes.start();
    const until = Date.now() + ms;
    while (Date.now() < until && !done() && bot.health > 0) await sleep(250);
    await eventually(() => arena.body.reflexes.reacting === null || bot.health <= 0, "the reaction over", 80000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return { started, lines: reflexLines(cursor) };
}

/** Three zombies 7 east of the bot, a block apart, after the player (fire resistance: by day too). */
async function threeZombies(): Promise<void> {
  const o = arena.at(0, 0, 0);
  for (const dz of [-1, 0, 1]) {
    await h.run(`summon minecraft:zombie ${o.x + 7.5} ${o.y} ${o.z + dz + 0.5} {PersistenceRequired:1b,active_effects:[{id:"minecraft:fire_resistance",duration:4000,amplifier:0}]}`);
  }
  await eventually(() => living("zombie") === 3, "three zombies");
}

async function fullGear(): Promise<void> {
  await h.wearIron();
  await h.give("iron_sword");
  await h.give("shield");
  await h.give("cooked_beef", 8);
  await readyShield(arena.bot);
  forgetCaution(arena.bot);
}

describe("the night's care by gear (6p)", () => {
  test("three zombies at night with a stone sword and no armour: a group, run from", async () => {
    await h.give("stone_sword");
    await h.give("cooked_beef", 8);
    await night();
    await threeZombies();
    const { started, lines } = await withReflexes(15000, () => false);
    console.log(`NIGHT NO ARMOUR health ${Math.round(arena.bot.health)}; zombies ${living("zombie")}; started ${JSON.stringify(started.map((s) => s.slice(0, 160)))}`);
    assert.ok(started.some((s) => s.startsWith("flee_group: ") && /zombie/.test(s)), JSON.stringify(started));
    assert.ok(lines.some((l) => /a plain mob weighs 1/.test(l)), lines.join(" | "));
    assert.ok(arena.bot.health > 0, "alive");
  });

  test("three zombies at night in full iron, an iron sword and a shield: fought one by one, as by day", async () => {
    await fullGear();
    await night();
    await threeZombies();
    const { started } = await withReflexes(45000, () => living("zombie") === 0);
    console.log(`NIGHT FULL GEAR health ${Math.round(arena.bot.health)}; zombies ${living("zombie")}; started ${JSON.stringify(started.map((s) => s.slice(0, 120)))}`);
    assert.ok(started.some((s) => s.startsWith("defend: ")), JSON.stringify(started));
    assert.ok(!started.some((s) => s.startsWith("flee")), JSON.stringify(started));
    assert.equal(living("zombie"), 0, "all three killed");
    assert.ok(arena.bot.health > 0, "alive");
  });

  // 7z (plainCrowd.ts): by day the night's weights stay off, but with no armour three at hand are a crowd run from
  // (fought one by one on the line before 7z, this case went from 20 to 10 in its 12 s).
  test("three zombies by day with a stone sword and no armour: fought as they come, run from once the three are at hand (7z)", async () => {
    await h.give("stone_sword");
    await h.give("cooked_beef", 8);
    await threeZombies();
    const { started } = await withReflexes(12000, () => false);
    console.log(`DAY NO ARMOUR health ${Math.round(arena.bot.health)}; zombies ${living("zombie")}; started ${JSON.stringify(started.map((s) => s.slice(0, 120)))}`);
    assert.ok(started.some((s) => s.startsWith("defend: ")), JSON.stringify(started));
    assert.ok(!started.some((s) => s.startsWith("flee_group") && !/a crowd: \d plain mobs at hand/.test(s)), JSON.stringify(started));
    assert.ok(started.some((s) => s.startsWith("flee_group") && /a crowd: \d plain mobs at hand/.test(s)), JSON.stringify(started));
    assert.ok(arena.bot.health > 0, "alive");
  });

  test("unarmed: at night a zombie 9 off is run from; by day it is not (until 6)", async () => {
    const o = arena.at(0, 0, 0);
    await h.run(`summon minecraft:zombie ${o.x + 9.5} ${o.y} ${o.z + 0.5} {NoAI:1b,PersistenceRequired:1b,active_effects:[{id:"minecraft:fire_resistance",duration:4000,amplifier:0}]}`);
    await eventually(() => living("zombie") === 1, "the zombie");
    const day = await withReflexes(3000, () => false);
    await night();
    const atNight = await withReflexes(4000, () => false);
    console.log(`UNARMED day ${JSON.stringify(day.started)}; night ${JSON.stringify(atNight.started.map((s) => s.slice(0, 160)))}`);
    assert.ok(!day.started.some((s) => s.startsWith("flee")), JSON.stringify(day.started));
    assert.ok(atNight.started.some((s) => s.startsWith("flee: no weapon") && /night at the surface/.test(s)), JSON.stringify(atNight.started));
  });

  test("unarmed at night with planks: a sword made between programs before any mob comes", async () => {
    await h.give("oak_planks", 8);
    await night();
    const { started } = await withReflexes(20000, () => arena.bot.inventory.items().some((i) => i.name === "wooden_sword"));
    console.log(`ARM UP ${JSON.stringify(started.map((s) => s.slice(0, 160)))}`);
    assert.ok(started.some((s) => s.startsWith("arm_up: no weapon, night at the surface")), JSON.stringify(started));
    assert.ok(arena.bot.inventory.items().some((i) => i.name === "wooden_sword"), "a wooden sword");
  });
});

describe("the bed as a standard skill (6p)", () => {
  const bedBlocks = (): Vec3[] => {
    const out: Vec3[] = [];
    for (let dx = -4; dx <= 4; dx++) for (let dz = -4; dz <= 4; dz++) {
      const p = new Vec3(arena.origin.x + dx, arena.origin.y, arena.origin.z + dz);
      if (/_bed$/.test(arena.bot.blockAt(p)?.name ?? "")) out.push(p);
    }
    return out;
  };
  const worldSpawnOff = (): number => {
    const w = (arena.bot as unknown as { spawnPoint?: Vec3 }).spawnPoint;
    return w ? Math.hypot(w.x - arena.origin.x, w.z - arena.origin.z) : Infinity;
  };

  test("3 white wool and 7 oak planks at night: the bed crafted (a table made and dug back), set down, slept in, the night skipped; BED_CARRY=always: taken up", async () => {
    process.env.BED_CARRY = "always";
    await h.give("white_wool", 3);
    await h.give("oak_planks", 7);
    await night();
    const { started, lines } = await withReflexes(60000, sleptToMorning);
    const sleepLine = lines.find((l) => l.startsWith("sleep: ")) ?? "";
    console.log(`BED CRAFTED time ${timeOfDay()}; started ${JSON.stringify(started.map((s) => s.slice(0, 160)))}; ${sleepLine.slice(0, 400)}`);
    assert.ok(started.some((s) => s.startsWith("sleep: ") && /makings of a bed/.test(s)), JSON.stringify(started));
    assert.match(sleepLine, /made a crafting table, a white_bed; the table dug back/);
    assert.match(sleepLine, /the night skipped/);
    assert.ok(timeOfDay() < 12000, `morning: ${timeOfDay()}`);
    assert.ok(arena.bot.inventory.items().some((i) => i.name === "white_bed"), "the bed carried on");
    assert.equal(bedBlocks().length, 0, "no bed left standing");
    assert.equal(spawnPointOf(arena.bot), null, "no bed, no spawn point: the world spawn's");
  });

  test("a bed carried, the world spawn far off (auto): left standing as the respawn point, and slept in again the next night", async () => {
    await h.give("white_bed");
    await night();
    const first = await withReflexes(45000, sleptToMorning);
    const line = first.lines.find((l) => l.startsWith("sleep: ")) ?? "";
    const far = worldSpawnOff();
    console.log(`BED AUTO world spawn ${Math.round(far)} off; time ${timeOfDay()}; ${line.slice(0, 400)}`);
    assert.match(line, /the night skipped/);
    if (far > 128) {
      assert.match(line, /left standing .* as the respawn point/);
      assert.equal(bedBlocks().length, 2, "the bed's two halves stand");
      assert.equal(spawnPointOf(arena.bot)?.kind, "bed");
      // The next night: back to it.
      await night();
      const second = await withReflexes(45000, sleptToMorning);
      const again = second.lines.find((l) => l.startsWith("sleep: ")) ?? "";
      console.log(`BED AGAIN ${again.slice(0, 300)}`);
      assert.match(again, /back to the bed left standing/);
      assert.match(again, /the night skipped/);
    } else {
      assert.match(line, /taken up and carried on/);
    }
  });

  test("no sleep with a monster within 8; the sleep once it is gone", async () => {
    await h.give("white_bed");
    await h.give("stone_sword");
    const o = arena.at(0, 0, 0);
    await h.run(`summon minecraft:zombie ${o.x + 5.5} ${o.y} ${o.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => living("zombie") === 1, "the zombie");
    await night();
    const held = await withReflexes(8000, () => false);
    console.log(`MONSTER NEAR started ${JSON.stringify(held.started.map((s) => s.slice(0, 120)))}; time ${timeOfDay()}`);
    assert.ok(!held.started.some((s) => s.startsWith("sleep")), JSON.stringify(held.started));
    assert.ok(timeOfDay() >= 12542, "still night");
    await h.run(`kill @e[type=minecraft:zombie,x=${o.x - 12},y=${o.y - 2},z=${o.z - 12},dx=24,dy=10,dz=24]`);
    await eventually(() => living("zombie") === 0, "the zombie gone");
    const slept = await withReflexes(40000, sleptToMorning);
    console.log(`MONSTER GONE started ${JSON.stringify(slept.started.map((s) => s.slice(0, 120)))}; time ${timeOfDay()}`);
    assert.ok(slept.started.some((s) => s.startsWith("sleep: ")), JSON.stringify(slept.started));
    assert.ok(timeOfDay() < 12000, "morning");
  });
});
