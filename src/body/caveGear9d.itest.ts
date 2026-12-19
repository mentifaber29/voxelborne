// Round 9d on the server: caves only in full gear, preferred when looking for ore or lava, and the cue said reliably.
// The owner (2026-11-24, translated): "The model decides; when it looks for something (resources such as gold, or lava),
// exploring the cave is to be preferred, but only when it has full gear; otherwise it must not, and it is refused hard."
// z7d-s3 (the line 055c1fa): four cues in 122.7 minutes, none from 51.4 to 110.7 while 15 of its digDown and goTo calls
// ended below ground cut by a reflex or in an error (the cue ran only after a call that ended well); it looked for lava.
//
// The place is 7k's (bareCaves7k.itest.ts): a body of stone (81 by 33 by 81 at y 0 to 32 at 12000, 12000; the world's
// own caves filled; dark), a closed room at the top (its floor's top at y 25, round x 20, z 40) and a corridor 5 wide
// and 4 high (y 18 to 21) on the square 8 to 12 out from the room's middle: mc.digDown north from the room breaks into
// the corridor's side after 8 steps and steps in. Two gold ores in the corridor's south wall (x 20, y 19 and 20, z 53).
// The kit: an iron pickaxe, a stone sword, 8 cooked beef, 8 torches, a shield in the off hand, and by the case
//   part: an iron chestplate and boots (7p's 8 points, 13 with the shield): out of full gear since 9d;
//   full: an iron chestplate, leggings and boots (18 with the shield).
// Cases (CAVE9D names them, a comma list; default all; CAVE9D_REPS repeats each):
//  1. "part": the digDown into the corridor, then mc.exploreCave({ want: { gold: 2 } }) and a goTo to the corridor's far
//     side. The fix: the cue says the cave is left alone and what is missing, the call refused (missing_kit, "13 of 18",
//     the leggings), the goTo refused (missing_kit, "ends in the open cave you are in"). The line: the call named, the
//     gold taken, the walk into the corridor. 13n2 (the owner's word, 2026-11-29: "stop digDown before a cave"): out of full
//     gear the digDown no longer steps into the corridor: its stair stops before the step that opens into it, in the
//     cave rule's words ("13 of 18 points"), and no cue comes (nothing opened); the call and the goTo refused as before.
//  2. "full": the same in full gear: the cue names the cave first for what is looked for (the fix's words), the call
//     takes the gold, the goTo walks (as the line).
//  3. "lava": full gear, a pool of still lava (5 by 9) sunk into the corridor's west leg, the bot in its north leg:
//     mc.exploreCave({ want: { lava: true } }) stops at the lake fit for the cast; part gear: refused (the fix).
//  4. "cut": full gear, mc.digDown(8, north) from the room cut by the test (as a reflex cuts it: the program
//     interrupted) once the bot has stepped into the corridor (the stair goes on down through its floor otherwise): the
//     cue in that result's events (the fix; the line says none). "cutpart": the same out of full gear: the cue says the
//     cave is left alone; 13n2: out of full gear the stair stops before the corridor (no step in, no cut, no cue). (Cut one step earlier, in the stair's last cell, the look sees too little of the corridor
//     through the one-wide opening for a cue: under 200 free cells beyond 6, as after a call that ended well there.)
//  5. "zombie": full gear, a zombie standing (no AI) in the corridor 3.3 north of where the stair steps in, the
//     reflexes on: the defend reflex (3.5) cuts the digDown as the bot steps in; the cue in the events since the start.
// Natural spawning off (spawn_mobs false, set back after). Needs a running server (MC_SERVER, under lockrun).
// Run with: npx tsx tools/coordinator/lockrun.ts N "9d cavegear" --limit 60 -- npx tsx --test --test-concurrency=1 src/body/caveGear9d.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { airTrailOf } from "./airPocket";
import { caveMapOf, forgetCave, forgetCaveCues, type ExploreCaveResult } from "./caves";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const ONLY = (process.env.CAVE9D ?? "part,full,lava,cut,cutpart,zombie").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.CAVE9D_REPS ?? 1);
const LOG = process.env.CAVE9D_LOG ?? "";

let arena: Arena;
/** The box's corner: relative (0, 0, 0). 7k's (and caves.itest's) place. */
const B = { x: 12000, y: 0, z: 12000 };
const SIZE = { x: 80, y: 32, z: 80 };

const run = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("CaveGearBot");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await run(`forceload add ${B.x - 8} ${B.z - 8} ${B.x + SIZE.x + 8} ${B.z + SIZE.z + 8}`);
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await run("forceload remove all").catch(() => undefined);
  if (arena) {
    arena.body.reflexes.stop();
    setPerception(arena.bot, OPEN);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`).catch(() => undefined);
    await sleep(1500);
    await arena.close();
  }
});

/** A fill in the box's frame, sliced to the command's limit. */
async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  const per = Math.max(1, Math.floor(32768 / ((y1 - y0 + 1) * (z1 - z0 + 1))));
  for (let x = x0; x <= x1; x += per) {
    for (let attempt = 0; ; attempt++) {
      const out = await run(`fill ${B.x + x} ${B.y + y0} ${B.z + z0} ${B.x + Math.min(x1, x + per - 1)} ${B.y + y1} ${B.z + z1} minecraft:${block}`);
      if (/^Successfully filled|^No blocks were filled/.test(out)) break;
      if (attempt > 40) throw new Error(`fill answered "${out}"`);
      await sleep(250);
    }
  }
}
const set = (x: number, y: number, z: number, block: string): Promise<string> => run(`setblock ${B.x + x} ${B.y + y} ${B.z + z} minecraft:${block}`);
const nameAt = (x: number, y: number, z: number): string | undefined => arena.bot.blockAt(new Vec3(B.x + x, B.y + y, B.z + z))?.name;

/** The body of stone (the entities in it killed), the room, the corridor, the gold in its south wall; `lava`: the pool in its west leg. */
async function theCave(lava = false): Promise<void> {
  await fill(0, 0, 0, SIZE.x, SIZE.y, SIZE.z, "stone");
  await run(`kill @e[type=!minecraft:player,x=${B.x - 4},y=${B.y - 4},z=${B.z - 4},dx=${SIZE.x + 8},dy=${SIZE.y + 8},dz=${SIZE.z + 8}]`);
  await fill(17, 26, 37, 23, 29, 43, "air");
  await fill(8, 18, 28, 32, 21, 52, "air");
  await fill(13, 18, 33, 27, 21, 47, "stone");
  await set(20, 19, 53, "gold_ore");
  await set(20, 20, 53, "gold_ore");
  if (lava) await fill(8, 17, 36, 12, 17, 44, "lava");
}

type Gear = "part" | "full";

/** In the room, the kit (see the file's head) by `gear`; no blocks carried (6q's kit: with one, mc.mine's walk to an ore in the corridor's wall dives from the surface here). */
async function inTheRoom(gear: Gear): Promise<void> {
  const bot = arena.bot;
  await run(`tp {bot} ${B.x + 20.5} ${B.y + 26} ${B.z + 40.5} 180 0`);
  await eventually(() => Math.abs(bot.entity.position.y - B.y - 26) < 0.2 && bot.entity.onGround, "in the room", 20000);
  await eventually(() => nameAt(20, 27, 40) === "air" && nameAt(20, 19, 30) === "air" && nameAt(20, 19, 40) === "stone" && nameAt(20, 19, 53) === "gold_ore", "the cave at the client", 20000);
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  for (const [item, n] of [["iron_pickaxe", 1], ["stone_sword", 1], ["cooked_beef", 8], ["torch", 8]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
  if (gear === "full") await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
  await eventually(
    () => inventoryCount(bot, "cooked_beef") >= 8 && bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate" && bot.inventory.slots[8]?.name === "iron_boots" && (gear !== "full" || bot.inventory.slots[7]?.name === "iron_leggings"),
    "the kit",
    10000
  );
  forgetCave(bot);
  forgetCaveCues(bot);
  airTrailOf(bot).length = 0;
  await sleep(2500);
}

/** Into the corridor's north leg directly. */
async function inTheCorridor(): Promise<void> {
  await run(`tp {bot} ${B.x + 20.5} ${B.y + 18} ${B.z + 30.5} 180 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.y - B.y - 18) < 0.2 && arena.bot.entity.onGround, "in the corridor", 20000);
  await sleep(1500);
}

type Result = Awaited<ReturnType<Arena["body"]["runProgram"]>>;
const caveLine = (events: ReadonlyArray<{ type: string; name?: string; detail?: string }>): string | undefined => events.find((e) => e.type === "reflex" && e.name === "cave")?.detail;
const rel = (): string => {
  const p = arena.bot.entity.position;
  return `(${(p.x - B.x).toFixed(1)}, ${(p.y - B.y).toFixed(1)}, ${(p.z - B.z).toFixed(1)})`;
};
const code = (r: Result): string => (r.error as { code?: string } | undefined)?.code ?? "";
const message = (r: Result): string => (r.error as { message?: string } | undefined)?.message ?? "";

/** One measured line per case and rep (the counts of line vs fix are read off these), to the console and CAVE9D_LOG. */
function measure(label: string, fields: Record<string, unknown>): void {
  const lineOut = `MEASURE ${label} ${JSON.stringify(fields)}`;
  console.log(lineOut);
  if (LOG) fs.appendFileSync(LOG, `${lineOut}\n`);
}

/** A program's mc.exploreCave with the call's trail. */
async function explore(src: string): Promise<{ out: Result; v: ExploreCaveResult | undefined; trail: string[] }> {
  const trail: string[] = [];
  const t0 = Date.now();
  const onTrail = (l: unknown): void => {
    trail.push(`${((Date.now() - t0) / 1000).toFixed(0)} ${String(l).slice(0, 200)}`);
  };
  arena.bot.on("cave_explore" as never, onTrail as never);
  try {
    const out = await arena.body.runProgram(src, { timeoutMs: 200000 });
    return { out, v: out.status === "ok" ? (out.value as ExploreCaveResult | undefined) : undefined, trail };
  } finally {
    arena.bot.removeListener("cave_explore" as never, onTrail as never);
  }
}

const digNorth = (): Promise<Result> => arena.body.runProgram(`return await mc.digDown(${B.y + 18}, { direction: "north" });`, { timeoutMs: 120000 });
const reps = Array.from({ length: REPS }, (_, i) => i + 1);

describe("9d: caves only in full gear, the cave first when looking for ore or lava, the cue said reliably", { timeout: 3_600_000 }, () => {
  for (const rep of reps) {
    test(`part (rep ${rep}): an iron chestplate and boots and a shield (13): the cue leaves the cave alone, exploreCave and a goTo into it refused`, { skip: !want("part") }, async () => {
      await theCave();
      await inTheRoom("part");
      const dug = await digNorth();
      const cue = caveLine(dug.events) ?? "";
      await arena.cmd("clear {bot} minecraft:cobblestone");
      const ex = await explore("return await mc.exploreCave({ want: { gold: 2 }, maxSeconds: 150 });");
      const gold = inventoryCount(arena.bot, "raw_gold");
      const at = rel();
      const walk = await arena.body.runProgram(`return await mc.goTo({ x: ${B.x + 20}, y: ${B.y + 18}, z: ${B.z + 50} }, { timeoutMs: 60000 });`, { timeoutMs: 90000 });
      const south = arena.bot.entity.position.z - B.z > 45;
      const stop = ((dug.value as { stoppedBecause?: string } | undefined)?.stoppedBecause ?? "").slice(0, 300);
      measure("part", { rep, dig: dug.status, stop, cue: cue.slice(0, 260), leftAlone: /Caves only in full gear: the cave is left alone/.test(cue), exploreCode: ex.out.status === "ok" ? "ok" : code(ex.out), exploreMsg: message(ex.out).slice(0, 260), gold, at, walk: walk.status === "ok" ? "ok" : code(walk), walkMsg: message(walk).slice(0, 200), walkedIn: south, end: rel() });
      assert.equal(dug.status, "ok", JSON.stringify(dug.error));
      // 13n2: out of full gear the stair stops before the corridor (not into it, so no cue: nothing opened).
      assert.match(stop, /^the stair stopped at y \d+ before an open cave (under|beside|over) its next step north, at \(-?\d+, -?\d+, -?\d+\) \(that step not dug\): not into a cave out of full gear: 13 of 18 points/);
      assert.ok(arena.bot.entity.position.z - B.z > 33, `not in the corridor (its north leg at z 28 to 32): ${rel()}`);
      assert.doesNotMatch(cue, /mc\.exploreCave\(\{ want/, "the call not offered");
      assert.equal(code(ex.out), "missing_kit", `${ex.out.status} ${message(ex.out)}`);
      assert.match(message(ex.out), /^not into a cave without full gear .*13 of 18 points .*iron leggings \(7 iron\)/);
      assert.equal(gold, 0, "no gold taken");
      assert.ok(!caveMapOf(arena.bot), "no exploreCave memory: the cave was not explored");
      assert.equal(code(walk), "missing_kit", `${walk.status} ${message(walk)} (ends at ${rel()})`);
      assert.match(message(walk), /refused, its way (ends in the open cave you are in|goes into an open cave).*out of full gear: 13 of 18 points/);
      assert.ok(!south, `not walked into the corridor's south: ${rel()}`);
    });

    test(`full (rep ${rep}): an iron chestplate, leggings and boots and a shield (18): the cue names the cave first, exploreCave takes the gold, the goTo walks`, { skip: !want("full") }, async () => {
      await theCave();
      await inTheRoom("full");
      const dug = await digNorth();
      const cue = caveLine(dug.events) ?? "";
      await arena.cmd("clear {bot} minecraft:cobblestone");
      const ex = await explore("return await mc.exploreCave({ want: { gold: 2 }, maxSeconds: 150 });");
      const gold = inventoryCount(arena.bot, "raw_gold");
      const walk = await arena.body.runProgram(`return await mc.goTo({ x: ${B.x + 20}, y: ${B.y + 18}, z: ${B.z + 50} }, { timeoutMs: 60000 });`, { timeoutMs: 90000 });
      measure("full", { rep, dig: dug.status, cue: cue.slice(0, 300), first: /explore this one first: mc\.exploreCave\(\{ want: \{ lava: true \} \}\)/.test(cue), explore: ex.out.status === "ok" ? ex.v?.stoppedBecause : `${code(ex.out)} ${message(ex.out).slice(0, 200)}`, seconds: ex.v?.seconds, gold, hurt: ex.v?.hurt, walk: walk.status === "ok" ? "ok" : `${code(walk)} ${message(walk).slice(0, 160)}`, end: rel(), trail: ex.trail.slice(-6) });
      assert.equal(dug.status, "ok", JSON.stringify(dug.error));
      assert.match(cue, /^a cave opened here \(in sight: \d+ free cells[^)]*\)\. In full gear a cave is the better way to ore and lava than digging on .*explore this one first: mc\.exploreCave\(\{ want: \{ lava: true \} \}\) for a lava lake for the cast portal, mc\.exploreCave\(\{ want: \{ iron: 20 \} \}\) for iron/);
      assert.equal(ex.out.status, "ok", `${code(ex.out)} ${message(ex.out)}`);
      assert.deepEqual(ex.v?.short, [], ex.v?.stoppedBecause);
      assert.ok(gold >= 2, `the gold carried: ${gold}`);
      assert.equal(walk.status, "ok", `${code(walk)} ${message(walk)}`);
    });

    test(`lava (rep ${rep}): full gear, a lake of still lava in the corridor's west leg: exploreCave stops at it; out of full gear refused`, { skip: !want("lava") }, async () => {
      await theCave(true);
      await inTheRoom("part");
      await inTheCorridor();
      const refused = await explore("return await mc.exploreCave({ want: { lava: true }, maxSeconds: 150 });");
      await inTheRoom("full");
      await inTheCorridor();
      const ex = await explore("return await mc.exploreCave({ want: { lava: true }, maxSeconds: 150 });");
      measure("lava", { rep, part: refused.out.status === "ok" ? `ok ${refused.v?.stoppedBecause}` : `${code(refused.out)} ${message(refused.out).slice(0, 160)}`, full: ex.out.status === "ok" ? ex.v?.stoppedBecause : `${code(ex.out)} ${message(ex.out).slice(0, 200)}`, seconds: ex.v?.seconds, lava: ex.v?.lava ?? null, hurt: ex.v?.hurt, end: rel(), trail: ex.trail.slice(-6) });
      assert.equal(code(refused.out), "missing_kit", `${refused.out.status} ${message(refused.out)}`);
      assert.equal(ex.out.status, "ok", `${code(ex.out)} ${message(ex.out)}`);
      assert.match(ex.v?.stoppedBecause ?? "", /^found: a lava lake/, ex.trail.join("\n"));
    });

    for (const gear of ["full", "part"] as Gear[]) {
      const name = gear === "full" ? "cut" : "cutpart";
      test(`${name} (rep ${rep}): ${gear} gear, the digDown cut mid-way as it breaks into the corridor: the cue in the cut call's events`, { skip: !want(name) }, async () => {
        await theCave();
        await inTheRoom(gear);
        const bot = arena.bot;
        let cutAt = "";
        let cutMs = 0;
        const watch = (async () => {
          const until = Date.now() + 90000;
          while (Date.now() < until && !cutAt) {
            const p = bot.entity.position;
            if (arena.body.busy && p.z < B.z + 33 && p.y < B.y + 19.5) {
              cutAt = rel();
              cutMs = Date.now();
              arena.body.interrupt("reflex flee: creeper 5.7 blocks away (the test's cut)");
            }
            await sleep(50);
          }
        })();
        const trail: string[] = [];
        const onTrail = (l: unknown): void => {
          trail.push(String(l).slice(0, 160));
        };
        bot.on("cave_explore" as never, onTrail as never);
        let out: Result;
        try {
          out = await arena.body.runProgram(`return await mc.digDown(${B.y + 8}, { direction: "north" });`, { timeoutMs: 120000 });
        } finally {
          bot.removeListener("cave_explore" as never, onTrail as never);
        }
        const resultMs = cutMs ? Date.now() - cutMs : null;
        await watch;
        const cue = caveLine(out.events) ?? "";
        measure(name, { rep, status: out.status, cutAt, resultMs, cue: cue.slice(0, 260), events: out.events.filter((e) => e.type === "reflex").map((e) => `${(e as { name?: string }).name}`), trail, end: rel() });
        if (gear === "part") {
          // 13n2: out of full gear the stair stops before the corridor: no step into it, so no cut and no cue.
          assert.equal(out.status, "ok", `${out.status} ${JSON.stringify(out.error)}`);
          assert.equal(cutAt, "", "never in the corridor, never cut");
          assert.match((out.value as { stoppedBecause?: string } | undefined)?.stoppedBecause ?? "", /^the stair stopped at y \d+ before an open cave .*: not into a cave out of full gear: 13 of 18 points/);
          return;
        }
        assert.equal(out.status, "interrupted", `${out.status} ${JSON.stringify(out.error)} (cut at ${cutAt || "never"})`);
        assert.ok(cue, "a cave line in the cut call's events");
        assert.match(cue, /\. In full gear a cave is the better way to ore and lava than digging on/);
      });
    }

    test(`zombie (rep ${rep}): full gear, a zombie in the corridor, the reflexes on: the defend reflex cuts the digDown, the cue is said`, { skip: !want("zombie") }, async () => {
      await theCave();
      await inTheRoom("full");
      // No AI: where it stands the defend reflex (3.5) cuts the digDown as the bot steps into the corridor (with AI it came too
      // early, the bot still in its stair's last cell, or too late, the bot below the corridor's floor: too little in sight there).
      await run(`summon minecraft:zombie ${B.x + 20.5} ${B.y + 18} ${B.z + 29.2} {PersistenceRequired:1b,NoAI:1b}`);
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie"), "the zombie", 8000);
      const started: string[] = [];
      const onStart = (data: { name: string; why: string }): void => {
        started.push(`${data.name}: ${data.why.slice(0, 100)}`);
      };
      let died = false;
      const onDeath = (): void => {
        died = true;
      };
      arena.bot.on("reaction_start" as never, onStart as never);
      arena.bot.on("death", onDeath);
      arena.body.reflexes.start();
      let out: Result | null = null;
      // A cue said after the result (while the reflex had the bot) reaches the model with the next result (loop.ts
      // takeEvents): the events from the program's start on are read.
      const cursor = arena.body.events.cursor();
      try {
        out = await arena.body.runProgram(`return await mc.digDown(${B.y + 8}, { direction: "north" });`, { timeoutMs: 120000 });
        await eventually(() => arena.body.reflexes.reacting === null || died, "the reaction over", 60000).catch(() => undefined);
      } finally {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        arena.bot.removeListener("reaction_start" as never, onStart as never);
        arena.bot.removeListener("death", onDeath);
      }
      const all = arena.body.events.since(cursor);
      const cue = caveLine(all) ?? "";
      measure("zombie", { rep, status: out?.status, error: message(out!).slice(0, 160), inResult: !!caveLine(out?.events ?? []), after: !caveLine(out?.events ?? []) && !!cue, cue: cue.slice(0, 200), reactions: started, died, health: Math.round(arena.bot.health), end: rel() });
      assert.ok(!died, "alive");
      if (out?.status !== "interrupted") return void console.log(`ZOMBIE: no cut (${out?.status}): not counted`);
      assert.ok(cue, "a cave line after the cut call");
    });
  }
});
