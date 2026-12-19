// Round 24d (docs/phases/24d.md) on the server: mc.gatherFood toward the Nether's 40 on z24a's hunting ground, a cold world's
// peninsula among the sea. In the run (snap-0fa94fb2, 85 to 241 min) its legs ended on the sea's floor seen through the water
// (16 cuts of the air reflex) and went back and forth along the coast drawn by the sea's chunks never looked over, and once
// the ground near was looked over the way out pointed into the sea: calls of 59 to 72 legs and some 2,000 blocks with 0 or 1
// kill, the stock falling from some 35 meals to 5.
// The place (fixtures/sites/24d-z24a-hunt): z24a's saved world at its end, read offline from a copy of its region files: x 576
// to 911, z 320 to 703, y 40 to 110 (the peninsula, the sea south, east and west of it, the snowy plain north); the ground more
// than 3 under each column's top laid as stone, the sea's plants as water, leaf litter as air, the leaves of one state (fewer
// commands, nothing the drill weighs). Laid where it lies on this server's world (outside the box the test server's own world
// lies), once: a kept server keeps it (looked for by a sample of its cells).
// Each rep: the prey the world held at the run's end (6 cows, 5 sheep, 2 pigs, a chicken, 11 rabbits) summoned where they
// were, every other mob and item in the box killed; the book of looked-over chunks as the run's calls left it at 222.3 min
// (setLookedOver, below: BOOK); the run's kit (full iron worn, a shield in the off hand and 2 more, an iron sword, 2 iron
// pickaxes, a water bucket, a furnace, 22 coal, a crafting table, 12 logs) and 28 meals (14 cooked beef, 14 cooked porkchops);
// by day (1000), mobs off, the vanilla profile, the reflexes on; at the 222.4 call's start (746.5, 70, 510.5). Then
// mc.gatherFood({ meals: 40 }) called again and again (as the run's model did: after a cut, after any stop) for HUNT24D_SECONDS
// (360), or until a call ends at the target. The arms (HUNT24D_ARMS, default "line,fix", taken in turn each rep): line, huntedOutKnobs all off; fix, all on;
// "fix-<knob>" all on but that one.
// Measured (one HUNT24D line a rep): the meals at the start and the end (cooked, countMeals) and the raw carried, the meals
// eaten (the body's: the bar up, the food down), the kills and the prey left, the air reflex's cuts (surface), the seconds in
// the water and under it, the walk, the calls with their legs, new chunks and stops, the far band's legs, the lowest feet.
// Needs a test server: npm run test:file -- --keep src/body/huntedOut24d.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { countMeals, mealValue } from "../core/meals";
import { countInventory } from "../core/worldState";
import { holdsWater } from "./breathing";
import { huntedOutKnobs, lookedOver, setLookedOver } from "./gatherFood";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { boxInWater } from "./swim";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, siteLookup } from "./testing/siteFixture";

const ARMS = (process.env.HUNT24D_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.HUNT24D_REPS ?? 6);
const SECONDS = Number(process.env.HUNT24D_SECONDS ?? 360);

let arena: Arena;
let deaths = 0;
const SITE = readSite("24d-z24a-hunt");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 40},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 80},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const say = (data: Record<string, unknown>): void => console.log(`HUNT24D ${JSON.stringify(data)}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

const START = { x: 746.5, y: 70, z: 510.5, yaw: 90 };

/** The chunks z24a's calls had looked over by 222.3 min (each start and leg's end, 32 round), as cx: cz runs. */
const BOOK =
  "1:-6..-5 2:-7..-4 3:-7..-4 4:-6..-3 5:-6..-4 7:-6..-4 8:-6..-3 9:-7..-3 10:-7..-4 11:-6..-4 13:-3..-1 14:-3..0 15:-3..-1 16:-3..-1 17:-2..0 18:-3..0 19:-2..0 20:-2..2 21:-2..2 22:-1..3 23:0..3 24:0..4 25:1..4 26:1..4 27:1..4 28:2..4 29:1..3 30:0..5 31:1..6 32:3..7 33:4..7 34:5..8 35:6..9,35..37,39..41 36:6..9,33..41 37:6..9,12,33..41 38:6..13,15..18,32..41 39:6..18,32..42 40:7..20,32..43 41:7..22,32..43 42:7..16,18..23,28..30,32..44 43:7..16,18..23,28..43 44:8..14,19..43 45:8..12,22..43 46:8..12,22..43 47:8..11,22..43 48:9..15,28..33,36..42 49:10..15,27..34 50:10..15,26..34 51:10..13,26..34 52:9..13,21..34 53:8..12,20..33 54:8..11,20..33 55:8..10,19..32 56:8..10,18..21,26..32 57:8..10,17..21,27..30 58:5..13,16..20 59:3..21 60:3..21 61:3..20 62:4..5,7..17,19 63:7..14 64:8..15 65:9..15 66:12..15 67:13..14";

function bookKeys(): string[] {
  const out: string[] = [];
  for (const part of BOOK.split(" ")) {
    const [cx, runs] = part.split(":");
    for (const run of runs.split(",")) {
      const [a, b] = run.split("..").map(Number);
      for (let cz = a; cz <= (b ?? a); cz++) out.push(`${cx},${cz}`);
    }
  }
  return out;
}

/** The prey in the box at the run's end (its entities file). */
const PREY: Array<[string, number, number, number, string?]> = [
  ["rabbit", 621.3, 71, 331.7, "{RabbitType:1}"], ["rabbit", 609.5, 71, 330.9, "{RabbitType:3}"], ["rabbit", 623.8, 71, 328.3, "{RabbitType:3}"],
  ["rabbit", 597.8, 72, 344.3, "{RabbitType:1}"], ["rabbit", 596.8, 72, 342.7, "{RabbitType:1}"], ["rabbit", 615.5, 74, 357.6, "{RabbitType:3}"],
  ["rabbit", 621.5, 73, 372.3, "{RabbitType:3}"], ["rabbit", 688.7, 72, 368.7, "{RabbitType:1}"], ["rabbit", 637.8, 72, 397.4, "{RabbitType:3}"],
  ["rabbit", 648.3, 71, 393.7, "{RabbitType:1}"], ["rabbit", 590.3, 73, 444.7],
  ["sheep", 594.7, 74, 454.5], ["sheep", 600.2, 73, 479.3], ["sheep", 596.1, 73, 482.5], ["sheep", 603.2, 72, 485.7], ["sheep", 675.5, 90, 511.7],
  ["cow", 594.8, 74, 473.6], ["cow", 607.5, 73, 479.8], ["cow", 607.2, 72, 490.5], ["cow", 597.1, 73, 481.7], ["cow", 797.5, 74, 476.2], ["cow", 794.9, 72, 467.3],
  ["pig", 791.8, 71, 451.8], ["pig", 794.5, 72, 457.5],
  ["chicken", 697.9, 77, 499.8]
];

const KIT: Array<[string, number]> = [
  ["iron_sword", 1], ["shield", 2], ["iron_pickaxe", 2], ["water_bucket", 1], ["furnace", 1], ["coal", 22], ["crafting_table", 1], ["oak_log", 12],
  ["cooked_beef", 14], ["cooked_porkchop", 14]
];

before(async () => {
  arena = await openArena("Hunt24dBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
  arena.body.reflexes.start();
});

after(async () => {
  for (const k of Object.keys(huntedOutKnobs) as Array<keyof typeof huntedOutKnobs>) huntedOutKnobs[k] = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  // The box stays laid in the kept server's world; its chunks are let go (the next session forceloads them again).
  await forceload("remove").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The chunks of the box, forceloaded in pieces of at most 256 (laySite's own forceload of the whole box is refused). */
async function forceload(how: "add" | "remove" = "add"): Promise<void> {
  const cz0 = Math.floor(K.z0 / 16);
  const cz1 = Math.floor(K.z1 / 16);
  const width = Math.floor(K.x1 / 16) - Math.floor(K.x0 / 16) + 1;
  const step = Math.max(1, Math.floor(256 / width));
  for (let cz = cz0; cz <= cz1; cz += step) await ow(`forceload ${how} ${K.x0} ${cz * 16} ${K.x1} ${Math.min(cz + step - 1, cz1) * 16 + 15}`);
}

/** Whether the box is laid already (a kept server): a sample of its cells round the start as the client sees them. */
function siteLaid(look: ReturnType<typeof siteLookup>): { laid: boolean; matched: number; of: number } {
  const bot = arena.bot;
  let matched = 0;
  let of = 0;
  for (let i = 0; of < 80 && i < 4000; i++) {
    const x = Math.floor(START.x + (Math.random() - 0.5) * 160);
    const z = Math.floor(START.z + (Math.random() - 0.5) * 160);
    const y = 50 + Math.floor(Math.random() * 40);
    const want = look(new Vec3(x, y, z));
    const seen = bot.blockAt(new Vec3(x, y, z));
    if (!want || !seen) continue;
    if (want.name === "air" && seen.name === "air") continue;
    of += 1;
    if (want.name === seen.name) matched += 1;
  }
  return { laid: of > 0 && matched / of >= 0.9, matched, of };
}

let ready = false;

async function placeBack(): Promise<void> {
  const bot = arena.bot;
  if (!ready) {
    await forceload();
    await arena.cmd("effect give {bot} minecraft:slow_falling 600 0 true");
    await ow(`tp {bot} ${START.x} ${K.y1 + 6} ${START.z} 0 0`);
    await eventually(() => bot.blockAt(new Vec3(START.x + 60, 60, START.z + 60)) !== null && bot.blockAt(new Vec3(START.x - 60, 60, START.z - 60)) !== null, "the box seen", 120000);
    await sleep(3000);
    const look = siteLookup(SITE);
    const was = siteLaid(look);
    say({ siteLaid: was });
    if (!was.laid) {
      const t0 = Date.now();
      const commands = await laySite(ow, SITE);
      say({ laidSite: { commands, seconds: r1((Date.now() - t0) / 1000) } });
      await sleep(5000);
    }
    // The test world's own ground over the box's top (its mountains here) cleared: z24a's sky over the place (the first try
    // stood under it, "below ground" at its start).
    for (let x = K.x0; x <= K.x1; x++) {
      await ow(`fill ${x} ${K.y1 + 1} ${K.z0} ${x} ${K.y1 + 80} ${K.z1} minecraft:air`);
      await ow(`fill ${x} ${K.y1 + 81} ${K.z0} ${x} ${K.y1 + 160} ${K.z1} minecraft:air`);
    }
    await sleep(3000);
    ready = true;
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  placedBlocks(bot).length = 0;
}

async function kitUp(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of KIT) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "cooked_porkchop") && bot.inventory.items().some((i) => i.name === "oak_log"), "the kit", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
}

async function placeAt(at: { x: number; y: number; z: number; yaw: number }): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; ; attempt++) {
    await ow(`tp {bot} ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.z.toFixed(2)} ${at.yaw} 0`);
    const there = await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.5 && Math.abs(bot.entity.position.z - at.z) < 0.5 && Math.abs(bot.entity.position.y - at.y) < 0.6, "at the start", 5000).then(() => true, () => false);
    if (there) return;
    if (attempt >= 3) throw new Error(`not at the start: at ${bot.entity.position}`);
    await sleep(500);
  }
}

async function preyLeft(): Promise<number> {
  const out = await ow(`execute if entity @e[tag=hunt24d,${AREA}]`).catch(() => "");
  const m = /count:\s*(\d+)/i.exec(out);
  return m ? Number(m[1]) : 0;
}

function setArm(arm: string): void {
  const all = arm !== "line";
  for (const k of Object.keys(huntedOutKnobs) as Array<keyof typeof huntedOutKnobs>) huntedOutKnobs[k] = all;
  const m = /^fix-(\w+)$/.exec(arm);
  if (m) {
    assert.ok(m[1] in huntedOutKnobs, `no knob ${m[1]}`);
    huntedOutKnobs[m[1] as keyof typeof huntedOutKnobs] = false;
  }
}

const foodOf = (inv: Record<string, number>): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [name, n] of Object.entries(inv)) if (mealValue(name) > 0 || /^(beef|porkchop|mutton|chicken|rabbit|cod|salmon|potato)$/.test(name)) out[name] = n;
  return out;
};
const RAW = /^(beef|porkchop|mutton|chicken|rabbit)$/;

test(`24d: mc.gatherFood toward 40 on z24a's hunting ground, ${ARMS.join(" against ")} (${REPS} reps of ${SECONDS} s each)`, { timeout: REPS * ARMS.length * (SECONDS + 240) * 1000 + 900_000 }, async () => {
  const bot = arena.bot;
  const failed: string[] = [];
  const sums: Record<string, Record<string, number>> = {};
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of ARMS) {
      setArm(arm);
      await quiet();
      await placeBack();
      await kitUp();
      await arena.cmd("time set 1000");
      await placeAt(START);
      for (const [kind, x, y, z, nbt] of PREY) {
        const tags = `Tags:["hunt24d"],PersistenceRequired:1b`;
        const data = nbt ? nbt.replace(/^\{/, `{${tags},`) : `{${tags}}`;
        await ow(`summon minecraft:${kind} ${x} ${y} ${z} ${data}`);
      }
      const summoned = await preyLeft();
      lookedOver(bot, true);
      setLookedOver(bot, bookKeys());
      await arena.cmd("effect clear {bot} minecraft:slow_falling");
      await sleep(1500);
      arena.body.reflexes.start();
      const deathsBefore = deaths;
      const inv0 = countInventory(bot.inventory.slots);
      const meals0 = countMeals(inv0);
      const t0 = Date.now();
      const s = (): number => r1((Date.now() - t0) / 1000);
      let lastFood = bot.food;
      let lastInv = foodOf(inv0);
      let eaten = 0;
      let walked = 0;
      let lastPos = bot.entity.position.clone();
      let inWaterMs = 0;
      let underMs = 0;
      let minY = Infinity;
      let leftBox: number | null = null;
      let last = Date.now();
      const track: Array<[number, number, number, number]> = [];
      let nextTrack = 0;
      const sampler = setInterval(() => {
        const now = Date.now();
        const dt = now - last;
        last = now;
        if (!bot.entity) return;
        const p = bot.entity.position;
        walked += Math.hypot(p.x - lastPos.x, p.z - lastPos.z);
        lastPos = p.clone();
        if (p.y < minY) minY = p.y;
        if (boxInWater((q) => bot.blockAt(q), p)) inWaterMs += dt;
        if (holdsWater(bot.blockAt(new Vec3(Math.floor(p.x), Math.floor(p.y + 1.62), Math.floor(p.z))))) underMs += dt;
        if (leftBox === null && (p.x < K.x0 || p.x > K.x1 + 1 || p.z < K.z0 || p.z > K.z1 + 1)) leftBox = s();
        if (now - t0 >= nextTrack) {
          nextTrack += 10_000;
          track.push([Math.round((now - t0) / 1000), Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)]);
        }
        const inv = foodOf(countInventory(bot.inventory.slots));
        if (bot.food > lastFood) for (const [name, n] of Object.entries(lastInv)) if ((inv[name] ?? 0) < n) eaten += mealValue(name, n - (inv[name] ?? 0));
        lastFood = bot.food;
        lastInv = inv;
      }, 100);
      const notes = { legs: 0, far: 0, failedLegs: 0, sea: 0 };
      const onNote = (data: Record<string, unknown>): void => {
        if ("far" in data) notes.far += 1;
        if ("leg" in data && "failed" in data && !("to" in data)) notes.failedLegs += 1;
        else if ("leg" in data) notes.legs += 1;
        if ("end" in data) notes.sea += Number((data.end as { sea?: number }).sea ?? 0);
      };
      bot.on("gather_food" as never, onNote as never);
      const cursor = arena.body.events.cursor();
      const calls: Array<Record<string, unknown>> = [];
      let targetAt: number | null = null;
      const killed: Record<string, number> = {};
      try {
        while (Date.now() - t0 < SECONDS * 1000) {
          const rem = Math.max(30, Math.round(SECONDS - (Date.now() - t0) / 1000));
          const r = await arena.body.runProgram(`return await mc.gatherFood({ meals: 40, maxSeconds: ${rem} });`, { timeoutMs: (rem + 120) * 1000 });
          const v = (r.value ?? {}) as { killed?: Record<string, number>; legs?: number; areas?: number; stoppedBecause?: string; meals?: number };
          for (const [k, n] of Object.entries(v.killed ?? {})) killed[k] = (killed[k] ?? 0) + n;
          calls.push({ s: s(), status: r.status, ...(v.stoppedBecause ? { stopped: String(v.stoppedBecause).slice(0, 70) } : {}), ...(r.error ? { error: String(r.error.message ?? r.error).slice(0, 90) } : {}), legs: v.legs, areas: v.areas });
          if (r.status !== "ok") await sleep(1000);
          if (deaths !== deathsBefore) break;
          // The 40 met: the model goes on (no more calls).
          if (v.stoppedBecause === "target") {
            targetAt = s();
            break;
          }
        }
      } finally {
        clearInterval(sampler);
        bot.removeListener("gather_food" as never, onNote as never);
      }
      const inv1 = countInventory(bot.inventory.slots);
      const meals1 = countMeals(inv1);
      const raw = Object.entries(inv1).filter(([n]) => RAW.test(n)).reduce((n, [, c]) => n + c, 0);
      const reflexes = arena.body.events.since(cursor).filter((e) => e.type === "reflex") as Array<{ t: number; name: string; detail: string }>;
      const surfaceCuts = reflexes.filter((e) => e.name === "surface").length;
      const left = await preyLeft();
      const line = {
        arm,
        rep,
        seconds: s(),
        meals: [r1(meals0), r1(meals1)],
        net: r1(meals1 - meals0),
        targetAt,
        raw,
        eaten: r1(eaten),
        killed,
        prey: [summoned, left],
        surfaceCuts,
        inWater: r1(inWaterMs / 1000),
        underWater: r1(underMs / 1000),
        walked: Math.round(walked),
        legs: notes.legs,
        failedLegs: notes.failedLegs,
        far: notes.far,
        sea: notes.sea,
        minY: r1(minY),
        leftBox,
        died: deaths > deathsBefore,
        calls: calls.slice(0, 14),
        reflexes: reflexes.slice(0, 12).map((e) => ({ s: r1((e.t - t0) / 1000), name: e.name, detail: String(e.detail).slice(0, 60) })),
        at: { x: r1(bot.entity.position.x), y: r1(bot.entity.position.y), z: r1(bot.entity.position.z) },
        track
      };
      say(line);
      const sum = (sums[arm] ??= { reps: 0, net: 0, raw: 0, eaten: 0, kills: 0, surfaceCuts: 0, inWater: 0, underWater: 0, walked: 0, legs: 0, deaths: 0 });
      sum.reps += 1;
      sum.net += line.net;
      sum.raw += raw;
      sum.eaten += line.eaten;
      sum.kills += Object.values(killed).reduce((a, b) => a + b, 0);
      sum.surfaceCuts += surfaceCuts;
      sum.inWater += line.inWater;
      sum.underWater += line.underWater;
      sum.walked += line.walked;
      sum.legs += line.legs;
      sum.deaths += line.died ? 1 : 0;
      if (arm === "fix" && line.died) failed.push(`rep ${rep}: a death`);
      await quiet();
    }
  }
  say({ sums });
  assert.deepEqual(failed, []);
});
