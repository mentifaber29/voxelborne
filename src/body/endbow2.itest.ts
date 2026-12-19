// Round endbow2 (docs/phases/endbow2.md) on the server, line against fix: the owner's five decisions of 2026-12-14 about the
// bow, the arrows, the flint and the string on the way into the End. The End run on (bowLock.ts setEndRun) in every case.
// The cases (ENDBOW2, a comma list, default all; ENDBOW2_REPS each, default 3; ENDBOW2_ARM "line", "fix" or "both"):
//   flint    decision 2. mc.enterPortal() at a portal built in the arena as endbow1's, the reflexes off, the gate's kit by
//            the blocks' way and z29c's kit on top (a bow, 2 arrows, 19 feathers, 16 gravel, 2 sticks, 3 planks, 2 logs). The
//            line (endBowKnobs.flintToGate off): endbow1's, 5 minutes at most toward a stack (ENDBOW2_LINE_REPS, default 2:
//            endbow1.itest.ts measured it 4 times). The fix: 8 flint with no limit of time, 34 arrows, in the End.
//   wood     decision 2's other stop: the same with 3 sticks and no wood: 3 flint, 14 arrows, then in (both arms the same).
//   nobow    decision 1 (the owner's second word): no bow and no string, 9 arrows, 19 feathers, 16 gravel: no flint made, no
//            second spent on it, in by the blocks' way with the gravel untouched (both arms).
//   string3  decision 1: no bow, 3 string and wood: the bow, then the flint, then the arrows (the fix arm only: the line's
//            arm is the flint case's line again).
//   spider   decision 3, in the arena with the reflexes on, the stronghold's place marked reckoned (bowLock.ts
//            noteStrongholdOn), iron armour and an iron sword. The line (spiderKnobs.on off): a spider 8 blocks off (NoAI, so
//            that nothing else of the body answers it) lives. The fix: a real spider killed by the reaction "spiders", its
//            string picked up; and once each: left alone with a bow carried, left alone before the stronghold is reckoned,
//            and spider after spider until 3 string are carried or the bow is made, the next one then left alone.
//   gravel   decision 4, on a strip in the sky open to the sky (the arena's roof reads as below ground), the reflexes on:
//            12 gravel blocks in the floor beside a walk of 40 blocks, 1 flint and 2 gravel carried. The line
//            (legGravelKnobs.on off): the walk arrives, nothing taken. The fix: flint and gravel together 8, not more, 7
//            blocks left; once each: with 8 carried none taken, and the search's leg's own hook (legGravelOnTheWay).
//   deposit  decision 5: mc.deposit into a chest in the arena with one bow and with two; the line (bowKitKnobs.deposit off):
//            the one bow goes.
// Every rep is printed as ENDBOW2 {...}.
//   npm run test:file -- --keep src/body/endbow2.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { bowKitKnobs } from "./bowKit";
import { forgetStrongholdOn, noteStrongholdOn, setEndRun } from "./bowLock";
import { endBowKnobs } from "./endBow";
import { legGravelKnobs } from "./gravelKit";
import { forgetLegGravel, legGravelOnTheWay } from "./legGravel";
import { nearbyEntities } from "./observe";
import { spiderKnobs } from "./spiders";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const CASES = (process.env.ENDBOW2 ?? "flint,wood,nobow,string3,spider,gravel,deposit").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.ENDBOW2_REPS ?? 3);
const LINE_REPS = Number(process.env.ENDBOW2_LINE_REPS ?? 2);
const ARM = (process.env.ENDBOW2_ARM ?? "both").trim().toLowerCase();
const ARMS = ARM === "both" ? ["line", "fix"] : [ARM];
const has = (name: string): boolean => CASES.includes(name);

let arena: Arena;
const h = arenaHelpers(() => arena);
const say = (data: Record<string, unknown>): void => console.log(`ENDBOW2 ${JSON.stringify(data)}`);
const dimension = (): string => normalizeDimension(arena.bot.game?.dimension);
const reflexEvents = (cursor: number): Array<{ name: string; detail: string }> => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));

function knobs(fix: boolean): void {
  endBowKnobs.flintToGate = fix;
  endBowKnobs.bowToMake = fix;
  spiderKnobs.on = fix;
  legGravelKnobs.on = fix;
  legGravelKnobs.room = fix;
  bowKitKnobs.deposit = fix;
}

/** A strip in the sky, open to the sky: x X0-4..X0+48, z Z0-8..Z0+8, a stone floor at Y-1, barrier walls 6 high. */
const X0 = 16600;
const Y = 200;
const Z0 = 16600;
const STRIP = { lo: { x: X0 - 5, y: Y - 2, z: Z0 - 9 }, hi: { x: X0 + 49, y: Y + 6, z: Z0 + 9 } };

async function buildStrip(): Promise<void> {
  await h.run(`forceload add ${STRIP.lo.x} ${STRIP.lo.z} ${STRIP.hi.x} ${STRIP.hi.z}`);
  for (let attempt = 0; attempt < 50; attempt++) {
    const r = await h.run(`fill ${STRIP.lo.x} ${STRIP.lo.y} ${STRIP.lo.z} ${STRIP.hi.x} ${STRIP.hi.y} ${STRIP.hi.z} minecraft:barrier outline`);
    if (/^Successfully filled|^No blocks were filled/.test(r)) break;
    await sleep(200);
  }
  // No roof: under one the bot reads as below ground (gatherFood.ts undergroundAt), where no gravel is taken.
  await h.fill({ x: STRIP.lo.x + 1, y: Y, z: STRIP.lo.z + 1 }, { x: STRIP.hi.x - 1, y: STRIP.hi.y, z: STRIP.hi.z - 1 }, "air");
  await h.fill({ x: STRIP.lo.x + 1, y: Y - 1, z: STRIP.lo.z + 1 }, { x: STRIP.hi.x - 1, y: Y - 1, z: STRIP.hi.z - 1 }, "stone");
}

/** The 12 gravel blocks in the floor 3 south of the walk's line, 20 to 31 along it (out of the 12 blocks' sight from the start). */
const PATCH = { lo: { x: X0 + 20, y: Y - 1, z: Z0 + 3 }, hi: { x: X0 + 31, y: Y - 1, z: Z0 + 3 } };

async function toStrip(): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,x=${STRIP.lo.x},y=${STRIP.lo.y},z=${STRIP.lo.z},dx=${STRIP.hi.x - STRIP.lo.x},dy=20,dz=${STRIP.hi.z - STRIP.lo.z}]`);
  await h.fill({ x: STRIP.lo.x + 1, y: Y - 1, z: STRIP.lo.z + 1 }, { x: STRIP.hi.x - 1, y: Y - 1, z: STRIP.hi.z - 1 }, "stone");
  await h.fill({ x: STRIP.lo.x + 1, y: Y, z: STRIP.lo.z + 1 }, { x: STRIP.hi.x - 1, y: STRIP.hi.y, z: STRIP.hi.z - 1 }, "air");
  await h.fill(PATCH.lo, PATCH.hi, "gravel");
  await h.run(`tp ${arena.bot.username} ${X0 + 0.5} ${Y} ${Z0 + 0.5} -90 0`);
  await eventually(() => arena.bot.entity.position.distanceTo(new Vec3(X0 + 0.5, Y, Z0 + 0.5)) < 0.5 && arena.bot.entity.onGround, "the bot at the strip", 10000);
  await eventually(() => arena.bot.blockAt(new Vec3(PATCH.hi.x, PATCH.hi.y, PATCH.hi.z))?.name === "gravel", "the gravel at the client", 10000);
  await sleep(500);
}

const gravelInFloor = (): number => {
  let n = 0;
  for (let x = PATCH.lo.x; x <= PATCH.hi.x; x++) if (arena.bot.blockAt(new Vec3(x, PATCH.lo.y, PATCH.lo.z))?.name === "gravel") n += 1;
  return n;
};

before(async () => {
  arena = await openArena("EndBow2");
  await arena.cmd("difficulty easy");
  if (has("gravel")) await buildStrip();
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) {
    setEndRun(arena.bot, false);
    forgetStrongholdOn(arena.bot);
  }
  knobs(true);
  if (has("gravel")) await h.run(`forceload remove ${STRIP.lo.x} ${STRIP.lo.z} ${STRIP.hi.x} ${STRIP.hi.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  knobs(true);
  setEndRun(arena.bot, false);
  forgetStrongholdOn(arena.bot);
  await arena.reset();
  await eventually(() => dimension() === "overworld", "back in the overworld", 10000);
  // Noon: a spider is neutral in the light, and nothing spawns angry.
  await arena.cmd("time set 6000");
});

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

async function give(item: string, n: number): Promise<void> {
  const had = carried()[item] ?? 0;
  await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => (carried()[item] ?? 0) >= had + n, `${n} ${item}`, 5000);
}

/** The portal 4 to 6 south of the bot (x -1 to 1), its frames round it facing in, their eyes in (19k's, endbow1's). */
async function buildPortal(): Promise<void> {
  const a = arena.at.bind(arena);
  const set = async (dx: number, dz: number, block: string): Promise<void> => {
    const p = a(dx, 0, dz);
    await arena.cmd(`setblock ${p.x} ${p.y} ${p.z} ${block}`);
  };
  for (const dx of [-1, 0, 1]) {
    await set(dx, 3, "minecraft:end_portal_frame[facing=south,eye=true]");
    await set(dx, 7, "minecraft:end_portal_frame[facing=north,eye=true]");
  }
  for (const dz of [4, 5, 6]) {
    await set(-2, dz, "minecraft:end_portal_frame[facing=east,eye=true]");
    await set(2, dz, "minecraft:end_portal_frame[facing=west,eye=true]");
  }
  const lo = a(-1, 0, 4);
  const hi = a(1, 0, 6);
  await arena.cmd(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:end_portal`);
  const portal = arena.bot.registry.blocksByName.end_portal.id;
  await eventually(() => arena.bot.findBlocks({ matching: portal, maxDistance: 16, count: 9 }).length === 9, "the 9 end_portal blocks seen", 5000);
}

const WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
async function wear(): Promise<void> {
  for (const [slot, item] of WORN) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour worn", 5000);
}
/** The gate's kit by the blocks' way: nothing of it is the round's. */
const GATE: Array<[string, number]> = [["stone_pickaxe", 1], ["stone_pickaxe", 1], ["cobblestone", 192], ["stone_sword", 1], ["water_bucket", 1], ["cooked_beef", 12], ["crafting_table", 1]];
const KITS: Record<string, Array<[string, number]>> = {
  flint: [["bow", 1], ["arrow", 2], ["feather", 19], ["gravel", 16], ["stick", 2], ["oak_planks", 3], ["oak_log", 2], ["string", 1]],
  wood: [["bow", 1], ["arrow", 2], ["feather", 19], ["gravel", 16], ["stick", 3]],
  nobow: [["arrow", 9], ["feather", 19], ["gravel", 16], ["stick", 2], ["oak_log", 4]],
  string3: [["string", 3], ["arrow", 2], ["feather", 19], ["gravel", 16], ["stick", 2], ["oak_planks", 3], ["oak_log", 2]]
};

// ---- decisions 1 and 2: the flint at the portal -------------------------------------------------------------------------

for (const name of ["flint", "wood", "nobow", "string3"].filter(has)) {
  for (const arm of name === "string3" ? ARMS.filter((a) => a === "fix") : ARMS) {
    const reps = name === "flint" ? (arm === "line" ? LINE_REPS : REPS) : Math.min(REPS, 2);
    for (let rep = 1; rep <= reps; rep++) {
      test(`endbow2 the flint at the End's portal, ${name}, ${arm} rep ${rep}`, async () => {
        knobs(arm === "fix");
        setEndRun(arena.bot, true);
        try {
          await buildPortal();
          await wear();
          for (const [item, n] of [...GATE, ...KITS[name]]) await give(item, n);
          const had = carried();
          const feet = arena.bot.entity.position.floored();
          const t0 = Date.now();
          const r = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 600_000, standstill: true });
          const seconds = Math.round((Date.now() - t0) / 100) / 10;
          await sleep(500);
          const c = carried();
          const err = r.error as { code?: string; message?: string } | undefined;
          const kit = r.events.filter((e) => e.type === "reflex" && (e as { name?: string }).name === "end_kit").map((e) => String((e as { detail?: string }).detail ?? ""));
          const startLine = kit.find((l) => /making \d+ flint of the gravel carried/.test(l)) ?? null;
          const madeLine = kit.find((l) => /flint made of the gravel carried/.test(l)) ?? null;
          const rounds = Number(/in (\d+) rounds?/.exec(madeLine ?? "")?.[1] ?? 0);
          const flintMade = Number(/(\d+) of \d+ flint made/.exec(madeLine ?? "")?.[1] ?? 0);
          const flintWanted = Number(/\d+ of (\d+) flint made/.exec(madeLine ?? "")?.[1] ?? 0);
          const flintSeconds = Number(/\(([\d.]+) s,/.exec(madeLine ?? "")?.[1] ?? 0);
          const left = await arena.cmd(`fill ${feet.x - 5} ${feet.y - 1} ${feet.z - 5} ${feet.x + 5} ${feet.y + 3} ${feet.z + 5} minecraft:air replace minecraft:gravel`).catch(() => "");
          say({
            case: name, arm, rep, status: r.status, dimension: dimension(), error: err ? `${err.code}: ${String(err.message ?? "").slice(0, 200)}` : null, seconds, standstill: r.standstill ? true : false,
            bow: c.bow ?? 0, arrowsBefore: had.arrow ?? 0, arrows: c.arrow ?? 0, flint: c.flint ?? 0, gravel: c.gravel ?? 0, feather: c.feather ?? 0, stick: c.stick ?? 0, string: c.string ?? 0,
            flintWanted, flintMade, rounds, flintSeconds, startLine: startLine?.slice(0, 400) ?? null, endKit: kit.map((l) => l.slice(0, 260)), left: left.slice(0, 80)
          });
          assert.equal(r.status, "ok", JSON.stringify(err));
          assert.equal(dimension(), "the_end");
          assert.doesNotMatch(left, /Successfully filled/, "no gravel block left standing");
          // A dig's drop that the round did not pick up stays behind (endbow1's loop, unchanged; seen once in about 2,000
          // rounds, with the crafting table standing beside the stand): at most one of the kit's gravel.
          const lost = (had.gravel ?? 0) - (c.gravel ?? 0) - flintMade;
          assert.ok(lost === 0 || lost === 1, `gravel lost: ${lost}`);
          if (name === "nobow") {
            // Decision 1: no bow and none to make: no flint made, no time spent, the arrows carried as they were.
            assert.equal(startLine, null, "no flint's making begun");
            assert.equal(madeLine, null);
            assert.equal(c.gravel ?? 0, 16);
            assert.equal(c.arrow ?? 0, 9);
            assert.equal(c.bow ?? 0, 0);
            assert.ok(seconds < 60, `${seconds} s`);
            return;
          }
          assert.equal(c.bow ?? 0, 1);
          assert.equal(c.flint ?? 0, 0, "no flint left over");
          assert.equal(c.arrow ?? 0, (had.arrow ?? 0) + 4 * flintMade, `the arrows of ${flintMade} flint made`);
          if (name === "wood") {
            // The sticks' wood ends it: 3 sticks, 3 crafts, in both arms.
            assert.equal(flintWanted, 3);
            assert.equal(flintMade, 3, String(madeLine));
            assert.equal(c.arrow ?? 0, 14);
            assert.equal(c.stick ?? 0, 0);
            return;
          }
          if (arm === "line") {
            // endbow1's: toward a stack (16 flint wanted), cut by its 5 minutes.
            assert.equal(flintWanted, 16);
            assert.match(startLine ?? "", /at most 5 min a call/);
            assert.ok(flintSeconds <= 320, `${flintSeconds} s`);
            return;
          }
          // The fix: the 8 flint to the gate's 32, however long it takes; the words name no minutes.
          assert.equal(flintWanted, 8);
          assert.equal(flintMade, 8, String(madeLine));
          assert.equal(c.arrow ?? 0, 34);
          assert.ok((c.arrow ?? 0) >= 32);
          assert.ok((c.gravel ?? 0) >= 7, "half the gravel left");
          assert.doesNotMatch(startLine ?? "", /min a call/);
          assert.match(startLine ?? "", /until they are made or the gravel is used up/);
          assert.doesNotMatch(madeLine ?? "", /min over/);
          if (name === "string3") assert.ok(kit.some((l) => /bow/.test(l)), "the bow made first");
        } finally {
          setEndRun(arena.bot, false);
        }
      });
    }
  }
}

// ---- decision 3: the spider watcher -------------------------------------------------------------------------------------

const spidersAlive = (): number => nearbyEntities(arena.bot, { name: "spider", maxDistance: 40 }).length;
async function spiderAt(dx: number, dz: number, still: boolean): Promise<void> {
  const p = arena.at(dx, 0, dz);
  // With NBT a summon runs no spawn dice (no jockey); NoAI: a spider nothing of the body answers.
  await h.run(`summon minecraft:spider ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b${still ? ",NoAI:1b" : ""}}`);
  await eventually(() => spidersAlive() >= 1, "the spider", 8000);
}
async function spiderKit(): Promise<void> {
  await wear();
  await give("iron_sword", 1);
}

if (has("spider")) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`endbow2 the spider watcher, a spider 8 blocks off, ${arm} rep ${rep}: ${arm === "line" ? "left alone" : "killed, its string picked up"}`, async () => {
        knobs(arm === "fix");
        setEndRun(arena.bot, true);
        noteStrongholdOn(arena.bot);
        await spiderKit();
        await spiderAt(8, 0, arm === "line");
        const cursor = arena.body.events.cursor();
        const t0 = Date.now();
        arena.body.reflexes.start();
        if (arm === "line") {
          await sleep(20000);
        } else {
          await eventually(() => spidersAlive() === 0, "the spider killed", 60000);
          await sleep(1500);
        }
        await arena.body.reflexes.settled();
        arena.body.reflexes.stop();
        const events = reflexEvents(cursor);
        const lying = nearbyEntities(arena.bot, { name: "item", maxDistance: 20 }).filter((e) => e.item?.name === "string").length;
        const said = { case: "spider", arm, rep, seconds: Math.round((Date.now() - t0) / 100) / 10, alive: spidersAlive(), string: carried().string ?? 0, lying, health: Math.round(arena.bot.health), events: events.map((e) => `${e.name}: ${e.detail.slice(0, 300)}`) };
        say(said);
        if (arm === "line") {
          assert.equal(said.alive, 1, "the line leaves it");
          assert.ok(!events.some((e) => e.name === "spiders"));
          return;
        }
        assert.equal(said.alive, 0);
        const hunt = events.find((e) => e.name === "spiders");
        assert.ok(hunt, JSON.stringify(said));
        assert.match(hunt.detail, /a spider in sight \d+ blocks away, alone; no bow and \d of the 3 string for one carried/);
        assert.match(hunt.detail, /killed a spider/);
        assert.equal(lying, 0, "no string left lying");
      });
    }
  }

  if (ARMS.includes("fix")) {
    test("endbow2 the spider watcher off: with a bow carried a spider is left alone; so it is before the stronghold's place is reckoned", async () => {
      setEndRun(arena.bot, true);
      noteStrongholdOn(arena.bot);
      await spiderKit();
      await give("bow", 1);
      await spiderAt(8, 0, true);
      let cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      await sleep(15000);
      await arena.body.reflexes.settled();
      arena.body.reflexes.stop();
      const withBow = { alive: spidersAlive(), events: reflexEvents(cursor).map((e) => e.name) };
      // No bow now, and the stronghold not reckoned.
      await arena.cmd("clear {bot} minecraft:bow");
      await eventually(() => (carried().bow ?? 0) === 0, "the bow gone", 5000);
      forgetStrongholdOn(arena.bot);
      cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      await sleep(15000);
      await arena.body.reflexes.settled();
      arena.body.reflexes.stop();
      const notReckoned = { alive: spidersAlive(), events: reflexEvents(cursor).map((e) => e.name) };
      // Reckoned, no bow: gone for (the same spider, standing).
      noteStrongholdOn(arena.bot);
      cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      await eventually(() => spidersAlive() === 0, "the spider killed once the watcher is on", 60000);
      await arena.body.reflexes.settled();
      arena.body.reflexes.stop();
      const on = { alive: spidersAlive(), events: reflexEvents(cursor).map((e) => e.name) };
      say({ case: "spider-off", withBow, notReckoned, on });
      assert.equal(withBow.alive, 1, "a bow carried: left alone");
      assert.ok(!withBow.events.includes("spiders"));
      assert.equal(notReckoned.alive, 1, "not reckoned: left alone");
      assert.ok(!notReckoned.events.includes("spiders"));
      assert.ok(on.events.includes("spiders"));
    });

    test("endbow2 the spider watcher until the bow: spider after spider until 3 string are carried or the bow is made of them, the next one left alone", async () => {
      setEndRun(arena.bot, true);
      noteStrongholdOn(arena.bot);
      await spiderKit();
      await give("stick", 3);
      await give("crafting_table", 1);
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      let killed = 0;
      const enough = (): boolean => (carried().string ?? 0) >= 3 || (carried().bow ?? 0) >= 1;
      for (let i = 0; i < 14 && !enough(); i++) {
        await spiderAt(i % 2 === 0 ? 8 : -8, i % 3 === 0 ? 3 : -3, false);
        await eventually(() => spidersAlive() === 0, `spider ${i + 1} killed`, 60000);
        killed += 1;
        await sleep(2500);
      }
      await sleep(4000);
      const at = { killed, string: carried().string ?? 0, bow: carried().bow ?? 0 };
      await spiderAt(8, 0, true);
      await sleep(15000);
      await arena.body.reflexes.settled();
      arena.body.reflexes.stop();
      const events = reflexEvents(cursor);
      say({ case: "spider-until-bow", ...at, after: { string: carried().string ?? 0, bow: carried().bow ?? 0, alive: spidersAlive() }, hunts: events.filter((e) => e.name === "spiders").length, gear: events.filter((e) => e.name === "early_gear").map((e) => e.detail.slice(0, 200)), health: Math.round(arena.bot.health) });
      assert.ok(enough(), JSON.stringify(at));
      assert.equal(spidersAlive(), 1, "with the string for the bow, or the bow, the next spider is left alone");
    });
  }
}

// ---- decision 4: the gravel of the way ----------------------------------------------------------------------------------

async function walkTheStrip(): Promise<{ runs: Array<{ status: string; error?: string }>; arrived: boolean }> {
  const runs: Array<{ status: string; error?: string }> = [];
  let arrived = false;
  for (let i = 0; i < 8 && !arrived; i++) {
    const r = await arena.body.runProgram(`return await mc.goTo({ x: ${X0 + 40}, y: ${Y}, z: ${Z0} }, { range: 1, timeoutMs: 60000 });`, { timeoutMs: 70000 });
    runs.push({ status: r.status, ...(r.error ? { error: r.error.message.slice(0, 160) } : {}) });
    arrived = r.status === "ok";
    await arena.body.reflexes.settled();
  }
  return { runs, arrived };
}

if (has("gravel")) {
  for (const arm of ARMS) {
    for (let rep = 1; rep <= REPS; rep++) {
      test(`endbow2 the gravel of the way, 12 blocks beside a walk, 1 flint and 2 gravel carried, ${arm} rep ${rep}: ${arm === "line" ? "none taken" : "taken up to 8 together, not more"}`, async () => {
        knobs(arm === "fix");
        setEndRun(arena.bot, true);
        noteStrongholdOn(arena.bot);
        // The take cuts into a program at most once a minute (legLogs.ts LOGS_CUT_AGAIN_MS): each rep measures its own cut.
        forgetLegGravel(arena.bot);
        await give("flint", 1);
        await give("gravel", 2);
        await toStrip();
        const cursor = arena.body.events.cursor();
        const t0 = Date.now();
        arena.body.reflexes.start();
        const { runs, arrived } = await walkTheStrip();
        await sleep(3000);
        await arena.body.reflexes.settled();
        arena.body.reflexes.stop();
        const c = carried();
        const takes = reflexEvents(cursor).filter((e) => e.name === "leg_gravel").map((e) => e.detail.slice(0, 300));
        const said = { case: "gravel", arm, rep, seconds: Math.round((Date.now() - t0) / 100) / 10, arrived, runs, flint: c.flint ?? 0, gravel: c.gravel ?? 0, together: (c.flint ?? 0) + (c.gravel ?? 0), inFloor: gravelInFloor(), takes };
        say(said);
        assert.ok(arrived, JSON.stringify(said));
        if (arm === "line") {
          assert.equal(said.together, 3);
          assert.equal(said.inFloor, 12);
          assert.equal(takes.length, 0);
          return;
        }
        assert.equal(said.together, 8, "8 flint and gravel together, not more");
        assert.equal(said.inFloor, 12 - 5, "5 blocks taken, 7 left");
        assert.ok(takes.length >= 1, JSON.stringify(said));
        assert.match(takes[0], /gravel in sight \d+ blocks away at .*; 3 flint and gravel carried of the 8 for the End's arrows/);
        assert.ok(runs.some((r) => r.status === "interrupted" && /leg_gravel/.test(r.error ?? "")), "the walk cut for it");
      });
    }
  }

  if (ARMS.includes("fix")) {
    test("endbow2 the gravel of the way: with 8 flint and gravel carried none is taken; before the stronghold is reckoned none either", async () => {
      setEndRun(arena.bot, true);
      noteStrongholdOn(arena.bot);
      await give("flint", 3);
      await give("gravel", 5);
      await toStrip();
      let cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const full = await walkTheStrip();
      await arena.body.reflexes.settled();
      arena.body.reflexes.stop();
      const fullSaid = { arrived: full.arrived, runs: full.runs.length, inFloor: gravelInFloor(), takes: reflexEvents(cursor).filter((e) => e.name === "leg_gravel").length };
      await arena.cmd("clear {bot} minecraft:gravel");
      await eventually(() => (carried().gravel ?? 0) === 0, "the gravel gone", 5000);
      forgetStrongholdOn(arena.bot);
      await toStrip();
      cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      const early = await walkTheStrip();
      await arena.body.reflexes.settled();
      arena.body.reflexes.stop();
      const earlySaid = { arrived: early.arrived, runs: early.runs.length, inFloor: gravelInFloor(), takes: reflexEvents(cursor).filter((e) => e.name === "leg_gravel").length };
      say({ case: "gravel-off", full: fullSaid, notReckoned: earlySaid });
      assert.deepEqual(fullSaid, { arrived: true, runs: 1, inFloor: 12, takes: 0 });
      assert.deepEqual(earlySaid, { arrived: true, runs: 1, inFloor: 12, takes: 0 });
    });

    test("endbow2 the gravel of the way: the stronghold search's leg's own hook stops for gravel in sight and takes it up to the 8 (legGravelOnTheWay)", async () => {
      setEndRun(arena.bot, true);
      noteStrongholdOn(arena.bot);
      await give("gravel", 4);
      await toStrip();
      await h.run(`tp ${arena.bot.username} ${X0 + 14.5} ${Y} ${Z0 + 0.5} -90 0`);
      await eventually(() => Math.abs(arena.bot.entity.position.x - (X0 + 14.5)) < 0.5 && arena.bot.entity.onGround, "the bot beside the patch", 10000);
      await sleep(500);
      const hook = legGravelOnTheWay();
      const stopped = hook.stop(arena.bot);
      const steps: string[] = [];
      const took = await hook.take(arena.body.context(), (line) => steps.push(line));
      const c = carried();
      const again = hook.stop(arena.bot);
      say({ case: "gravel-leg", stopped, took, steps, flint: c.flint ?? 0, gravel: c.gravel ?? 0, inFloor: gravelInFloor(), again });
      assert.match(stopped ?? "", /^gravel: in sight at /);
      assert.equal(took, true);
      assert.equal((c.flint ?? 0) + (c.gravel ?? 0), 8);
      assert.equal(gravelInFloor(), 12 - 4);
      assert.match(steps[0] ?? "", /^on the way, gravel for the End's arrows' flint: took 4 gravel of 4 blocks in [\d.]+ s: 8 flint and gravel carried of the 8 for the End's arrows$/);
      assert.equal(again, null, "at 8 the leg stops for none");
    });

    // The owner's word of 2026-12-15 (translated): "why should the bank case be an error? he may well mine the lower block."
    // A block of the layer under the top, once the top over it is dug, may be taken too: what counts is the 4 taken.
    test("endbow2 the gravel of the way: a bank two blocks deep that rests on stone is taken, of either layer (gravelCellRefusal's column)", async () => {
      setEndRun(arena.bot, true);
      noteStrongholdOn(arena.bot);
      await give("gravel", 4);
      await toStrip();
      const under = (y: number): { lo: { x: number; y: number; z: number }; hi: { x: number; y: number; z: number } } => ({ lo: { ...PATCH.lo, y }, hi: { ...PATCH.hi, y } });
      const lowerGravel = (): number => {
        let n = 0;
        for (let x = PATCH.lo.x; x <= PATCH.hi.x; x++) if (arena.bot.blockAt(new Vec3(x, Y - 2, PATCH.lo.z))?.name === "gravel") n += 1;
        return n;
      };
      try {
        await h.fill(under(Y - 3).lo, under(Y - 3).hi, "stone");
        await h.fill(under(Y - 2).lo, under(Y - 2).hi, "gravel");
        await eventually(() => lowerGravel() === 12, "the lower gravel at the client", 10000);
        await h.run(`tp ${arena.bot.username} ${X0 + 14.5} ${Y} ${Z0 + 0.5} -90 0`);
        await eventually(() => Math.abs(arena.bot.entity.position.x - (X0 + 14.5)) < 0.5 && arena.bot.entity.onGround, "the bot beside the patch", 10000);
        await sleep(500);
        const hook = legGravelOnTheWay();
        const stopped = hook.stop(arena.bot);
        const steps: string[] = [];
        const took = await hook.take(arena.body.context(), (line) => steps.push(line));
        const c = carried();
        say({ case: "gravel-bank", stopped, took, steps, flint: c.flint ?? 0, gravel: c.gravel ?? 0, inFloor: gravelInFloor(), lower: lowerGravel() });
        assert.match(stopped ?? "", /^gravel: in sight at /);
        assert.equal(took, true);
        assert.equal((c.flint ?? 0) + (c.gravel ?? 0), 8);
        assert.equal(gravelInFloor() + lowerGravel(), 24 - 4, "4 of the bank taken, of either layer");
      } finally {
        await h.fill(under(Y - 2).lo, under(Y - 2).hi, "barrier");
        await h.fill(under(Y - 3).lo, under(Y - 3).hi, "air");
      }
    });
  }
}

// ---- decision 5: the last bow is not deposited ----------------------------------------------------------------------------

if (has("deposit")) {
  for (const arm of ARMS) {
    test(`endbow2 mc.deposit and the End run's bow, ${arm}: ${arm === "line" ? "the one bow goes into the chest" : "the one bow stays, nothing is moved; of two, one goes"}`, async () => {
      knobs(arm === "fix");
      setEndRun(arena.bot, true);
      const chest = arena.at(2, 0, 0);
      await h.setBlock(chest, "chest");
      await give("bow", 1);
      await give("cobblestone", 8);
      const at = `{ position: { x: ${chest.x}, y: ${chest.y}, z: ${chest.z} } }`;
      const one = await arena.body.runProgram(`return await mc.deposit({ cobblestone: 8, bow: "all" }, ${at});`, { timeoutMs: 30000 });
      const afterOne = carried();
      const oneSaid = { status: one.status, error: one.error ? `${one.error.code}: ${one.error.message}` : null, bow: afterOne.bow ?? 0, cobblestone: afterOne.cobblestone ?? 0 };
      if (arm === "line") {
        say({ case: "deposit", arm, one: oneSaid });
        assert.equal(one.status, "ok", JSON.stringify(oneSaid));
        assert.equal(oneSaid.bow, 0, "the line: the last bow in the chest");
        return;
      }
      // Two bows: one may go, both may not.
      await give("bow", 1);
      const both = await arena.body.runProgram(`return await mc.deposit({ bow: "all" }, ${at});`, { timeoutMs: 30000 });
      const bothSaid = { status: both.status, error: both.error ? `${both.error.code}: ${both.error.message}` : null, bow: carried().bow ?? 0 };
      const second = await arena.body.runProgram(`return await mc.deposit({ bow: 1, cobblestone: 8 }, ${at});`, { timeoutMs: 30000 });
      const afterSecond = carried();
      const secondSaid = { status: second.status, error: second.error ? `${second.error.code}: ${second.error.message}` : null, value: second.value, bow: afterSecond.bow ?? 0, cobblestone: afterSecond.cobblestone ?? 0 };
      // Outside a run for the dragon the bow is any item.
      setEndRun(arena.bot, false);
      const free = await arena.body.runProgram(`return await mc.deposit({ bow: "all" }, ${at});`, { timeoutMs: 30000 });
      const freeSaid = { status: free.status, bow: carried().bow ?? 0 };
      say({ case: "deposit", arm, one: oneSaid, both: bothSaid, second: secondSaid, noEndRun: freeSaid });
      assert.equal(one.status, "error", JSON.stringify(oneSaid));
      assert.equal(oneSaid.error, "invalid_argument: cannot deposit the last bow: one bow is the End run's basic kit and stays carried; nothing was moved");
      assert.deepEqual([oneSaid.bow, oneSaid.cobblestone], [1, 8], "nothing was moved");
      assert.equal(bothSaid.error, "invalid_argument: cannot deposit the last bow: one bow is the End run's basic kit and stays carried (1 of the 2 carried may go: { bow: 1 }); nothing was moved");
      assert.equal(bothSaid.bow, 2);
      assert.equal(second.status, "ok", JSON.stringify(secondSaid));
      assert.deepEqual([secondSaid.bow, secondSaid.cobblestone], [1, 0], "the second bow and the cobblestone went");
      assert.deepEqual(freeSaid, { status: "ok", bow: 0 });
    });
  }
}
