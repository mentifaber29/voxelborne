// Server tests of round 10g (the owner's words of 2026-11-25 on z10a-s5), in the arena:
//  1. pearl: an enderman killed by the defend reflex (the shield between its swings) while the model's next program, a
//     goTo away, waits for the reaction (86.7 min): is the pearl picked up before the walk?
//  2. rod: a blaze killed by the defend reflex, its rod falling a block or two off, another blaze (still) 10 off, the
//     model waiting with mc.wait (107 to 111 min): is the rod picked up without a program of the model's?
//  3. junk: spoil thrown out on a beam one block wide and 3 high, then three walks along the beam (119.7 to 121 min): does
//     it come back?
//  4. cook: the body's load started between programs with the model's goTo waiting at once (16.8 min): all cooked and
//     taken, the furnace included, before the walk? And one cut by a flight from a creeper: fetched back, all taken.
//  5. gatherFood with a load left in a furnace it cannot get to (129 to 137 min): does it stand there waiting?
// Each prints its numbers (t.diagnostic) for the record; the asserts are the fix's. TEST10G=pearl,rod,junk,cook,flight,
// gather picks cases (default all); REPS10G the repetitions of the stochastic ones (default 3).
// Run with: MC_SERVER=<n> tsx --test --test-timeout=900000 src/body/loot10g.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { cookLoad, forgetCooking, noteSmeltLeft } from "./cook";
import { forgetJunk, junkKeepKnobs } from "./junk";
import { forgetKillLoot } from "./killLoot";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

// room1b (junk.ts junkKeepKnobs): this file pins the junk reflex's 128 plain blocks outside the End's gate, so room1b's 192 is at
// its line here; room1.test.ts measures it.
junkKeepKnobs.room1b = false;

let arena: Arena;
const h = arenaHelpers(() => arena);
const count = (name: string): number => inventoryCount(arena.bot, name);
const reflexEvents = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));
const lying = (name: string, within = 24): Entity[] =>
  Object.values(arena.bot.entities).filter((e) => e.name === "item" && e.position && e.position.distanceTo(arena.bot.entity.position) <= within && (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name === name);
const want = (name: string): boolean => {
  const only = (process.env.TEST10G ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return only.length === 0 || only.includes(name);
};
const REPS = Math.max(1, Number(process.env.REPS10G ?? 3));
const r1 = (v: number): number => Math.round(v * 10) / 10;

/** The reactions started from now (name, why, when), until `stop`. */
function watchReactions(): { list: Array<{ name: string; why: string; t: number; end?: string }>; stop: () => void } {
  const list: Array<{ name: string; why: string; t: number; end?: string }> = [];
  const onStart = (d: { name: string; why: string }): void => void list.push({ name: d.name, why: d.why, t: Date.now() });
  const onEnd = (d: { name: string; outcome: string }): void => {
    const open = [...list].reverse().find((r) => r.name === d.name && r.end === undefined);
    if (open) open.end = d.outcome;
  };
  arena.bot.on("reaction_start" as never, onStart as never);
  arena.bot.on("reaction_end" as never, onEnd as never);
  return {
    list,
    stop: () => {
      arena.bot.removeListener("reaction_start" as never, onStart as never);
      arena.bot.removeListener("reaction_end" as never, onEnd as never);
    }
  };
}

async function armed(): Promise<void> {
  await arena.cmd("item replace entity {bot} weapon.mainhand with minecraft:diamond_sword");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await h.wearIron();
  await eventually(() => count("diamond_sword") === 1, "the sword in hand");
}

before(async () => {
  arena = await openArena("Loot10gBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  delete process.env.ENDERMAN_WATCH;
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  forgetCooking(arena.bot);
  forgetJunk(arena.bot);
  forgetKillLoot(arena.bot);
  await arena.reset();
});

describe("10g: the drops of a kill at hand", () => {
  test("pearl: an enderman killed by defend, the next program's goTo waiting: the pearl picked up before the walk", { skip: !want("pearl"), timeout: 900000 }, async (t) => {
    // The defend kill's pickup is every agent's: no End run here, so since 11l the watcher's hunt is off by the mode as
    // well; the knob kept for a line before 11l (the same file ran on both).
    process.env.ENDERMAN_WATCH = "off";
    const rows: Array<Record<string, unknown>> = [];
    try {
      for (let rep = 0; rep < REPS; rep++) {
        if (rep > 0) {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          forgetKillLoot(arena.bot);
          await arena.reset();
        }
        await arena.cmd("time set 18000");
        // An enderman in the rain teleports off (the arena's roof is barrier).
        await arena.cmd("weather clear");
        await armed();
        const e = arena.at(2, 0, 0);
        await h.run(`summon minecraft:enderman ${e.x + 0.5} ${e.y} ${e.z + 0.5} {PersistenceRequired:1b,Health:10f,equipment:{mainhand:{id:"minecraft:ender_pearl",count:1}},drop_chances:{mainhand:2.0f}}`);
        await eventually(() => Object.values(arena.bot.entities).some((x) => x.name === "enderman"), "the enderman seen", 5000);
        const enderman = Object.values(arena.bot.entities).find((x) => x.name === "enderman") as Entity;
        const reactions = watchReactions();
        const cursor = arena.body.events.cursor();
        arena.body.reflexes.start();
        // The bot strikes it once (it is angry now and strikes back): the defend reflex takes it on.
        await arena.bot.lookAt(enderman.position.offset(0, 2.4, 0), true);
        try {
          arena.bot.attack(enderman);
        } catch {
          // It teleported off before the strike (a player's reach refused): this rep has no fight of its own.
        }
        await eventually(() => reactions.list.some((r) => r.name === "defend" || r.name === "answer_hit" || r.name === "fight_close"), "a fight's reaction", 15000).catch(() => undefined);
        // The model's next program, sent while the reaction runs: a walk away, 10 blocks west.
        const away = arena.at(-10, 0, 0);
        const t0 = Date.now();
        const result = await arena.body.runProgram(`return await mc.goTo({ x: ${away.x}, y: ${away.y}, z: ${away.z} }, { range: 1 });`, { timeoutMs: 60000 });
        const atWalkEnd = { pearls: count("ender_pearl"), lying: lying("ender_pearl", 32).length };
        // And whether anything takes it up within 20 s after (the line's gathering between programs).
        await sleep(20000);
        reactions.stop();
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        const row = {
          rep,
          fight: reactions.list.filter((r) => r.name !== "pick_up").map((r) => `${r.name}: ${(r.end ?? "").slice(0, 90)}`),
          pickUp: reactions.list.filter((r) => r.name === "pick_up").map((r) => r.end ?? ""),
          program: result.status,
          programSeconds: r1((Date.now() - t0 - 20000) / 1000),
          atWalkEnd,
          after20s: { pearls: count("ender_pearl"), lying: lying("ender_pearl", 32).length },
          events: reflexEvents(cursor).map((x) => `${x.name}: ${x.detail.slice(0, 160)}`)
        };
        rows.push(row);
        t.diagnostic(JSON.stringify(row));
      }
    } finally {
      delete process.env.ENDERMAN_WATCH;
      await arena.cmd("time set day");
    }
    const dropped = rows.filter((r) => (r.atWalkEnd as { pearls: number; lying: number }).pearls + (r.atWalkEnd as { pearls: number; lying: number }).lying > 0);
    t.diagnostic(`pearl: ${dropped.length} of ${rows.length} reps dropped one; picked up by the walk's end in ${dropped.filter((r) => (r.atWalkEnd as { pearls: number }).pearls > 0).length}`);
    assert.ok(dropped.length > 0, "no pearl dropped in any rep");
    for (const r of dropped) assert.ok((r.atWalkEnd as { pearls: number }).pearls >= 1, `rep ${r.rep}: the pearl left (${JSON.stringify(r.atWalkEnd)})`);
  });

  test("rod: a blaze killed by defend, the rod falling a block or two off, another blaze 10 off: picked up while the model waits", { skip: !want("rod"), timeout: 900000 }, async (t) => {
    const rows: Array<Record<string, unknown>> = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        forgetKillLoot(arena.bot);
        await arena.reset();
      }
      await armed();
      // ROD10G_Y: the blaze's height over the floor (default 1; the review's failing rep killed one hovering higher: its rod
      // planned in the air).
      const b = arena.at(2, Number(process.env.ROD10G_Y ?? 1), 1);
      const still = arena.at(-8, 2, 6);
      await h.run(`summon minecraft:blaze ${still.x + 0.5} ${still.y} ${still.z + 0.5} {PersistenceRequired:1b,NoAI:1b,Silent:1b}`);
      await h.run(`summon minecraft:blaze ${b.x + 0.5} ${b.y} ${b.z + 0.5} {PersistenceRequired:1b,Health:1f,equipment:{mainhand:{id:"minecraft:blaze_rod",count:1}},drop_chances:{mainhand:2.0f}}`);
      await eventually(() => Object.values(arena.bot.entities).filter((x) => x.name === "blaze").length === 2, "the blazes seen", 5000);
      const reactions = watchReactions();
      const cursor = arena.body.events.cursor();
      // The model waits (z10a-s5's mc.wait beside the rods); the reflexes take the near blaze on.
      const first = arena.body.runProgram("await mc.wait(20000); return 'waited';", { timeoutMs: 40000 });
      arena.body.reflexes.start();
      const r1st = await first;
      // Its next wait, at once.
      const t0 = Date.now();
      const second = await arena.body.runProgram("await mc.wait(15000); return 'waited';", { timeoutMs: 40000 });
      reactions.stop();
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const row = {
        rep,
        first: r1st.status,
        second: second.status,
        secondSeconds: r1((Date.now() - t0) / 1000),
        rods: count("blaze_rod"),
        lying: lying("blaze_rod", 32).map((e) => r1(e.position.distanceTo(arena.bot.entity.position))),
        blazes: Object.values(arena.bot.entities).filter((x) => x.name === "blaze").length,
        reactions: reactions.list.map((r) => `${r.name}: ${(r.end ?? "").slice(0, 100)}`),
        events: reflexEvents(cursor).map((x) => `${x.name}: ${x.detail.slice(0, 160)}`)
      };
      rows.push(row);
      t.diagnostic(JSON.stringify(row));
    }
    const dropped = rows.filter((r) => (r.rods as number) + (r.lying as number[]).length > 0);
    t.diagnostic(`rod: ${dropped.length} of ${rows.length} reps dropped one; picked up in ${dropped.filter((r) => (r.rods as number) > 0).length}`);
    assert.ok(dropped.length > 0, "no rod dropped in any rep");
    for (const r of dropped) assert.ok((r.rods as number) >= 1, `rep ${r.rep}: the rod left (${JSON.stringify(r.lying)})`);
  });
});

describe("10g: the junk", () => {
  test("junk: spoil thrown out on a beam 1 wide and 3 high, three walks along it: none of it comes back", { skip: !want("junk"), timeout: 900000 }, async (t) => {
    const rows: Array<Record<string, unknown>> = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        forgetJunk(arena.bot);
        await arena.reset();
      }
      const o = arena.origin;
      // The beam along z (north-south), its top at the bot's feet 3 up; air all round it down to the floor.
      await h.fill({ x: o.x, y: o.y + 2, z: o.z - 5 }, { x: o.x, y: o.y + 2, z: o.z + 5 }, "stone");
      await h.run(`tp {bot} ${o.x + 0.5} ${o.y + 3} ${o.z + 0.5}`);
      await eventually(() => Math.abs(arena.bot.entity.position.y - (o.y + 3)) < 0.1 && arena.bot.entity.onGround, "the bot on the beam", 8000);
      // The inventory at 2 free slots: 128 cobblestone kept, 3 netherrack and 10 basalt of spoil (z10a-s5 at 119.7), 30 swords.
      await h.give("cobblestone", 128);
      await h.give("netherrack", 3);
      await h.give("basalt", 10);
      for (let i = 0; i < 30; i++) await arena.cmd("give {bot} minecraft:wooden_sword 1");
      await eventually(() => count("wooden_sword") === 30, "30 swords", 8000);
      const reactions = watchReactions();
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      await eventually(() => reactions.list.some((r) => r.name === "junk_out" && r.end !== undefined), "the junk thrown out", 30000);
      const thrownAt = { basalt: count("basalt"), netherrack: count("netherrack") };
      // Three walks along the beam, end to end.
      const walks: string[] = [];
      for (const dz of [-5, 5, -5]) {
        const r = await arena.body.runProgram(`return await mc.goTo({ x: ${o.x}, y: ${o.y + 3}, z: ${o.z + dz} }, { range: 0 });`, { timeoutMs: 40000 });
        walks.push(`${r.status}${r.error ? ` ${r.error.message.slice(0, 80)}` : ""} carrying ${count("basalt")} basalt, ${count("netherrack")} netherrack`);
      }
      await sleep(4000);
      reactions.stop();
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const o2 = arena.bot.entity.position;
      const items = Object.values(arena.bot.entities).filter((e) => e.name === "item" && e.position).map((e) => ({ name: (e as unknown as { getDroppedItem?: () => { name: string } | null }).getDroppedItem?.()?.name, y: r1(e.position.y - o.y), onBeam: Math.abs(e.position.x - (o.x + 0.5)) < 0.7 && e.position.y >= o.y + 2.9 }));
      const row = {
        rep,
        thrownAt,
        walks,
        end: { basalt: count("basalt"), netherrack: count("netherrack"), y: r1(o2.y - o.y) },
        junkOuts: reactions.list.filter((r) => r.name === "junk_out").map((r) => `${r.why.slice(0, 80)} -> ${(r.end ?? "").slice(0, 140)}`),
        items,
        events: reflexEvents(cursor).filter((x) => x.name !== "junk_out").map((x) => `${x.name}: ${x.detail.slice(0, 120)}`)
      };
      rows.push(row);
      t.diagnostic(JSON.stringify(row));
    }
    const back = rows.filter((r) => (r.end as { basalt: number }).basalt > 0 || (r.walks as string[]).some((w) => !/carrying 0 basalt, 0 netherrack/.test(w)));
    t.diagnostic(`junk: came back in ${back.length} of ${rows.length} reps; junk_out reactions ${rows.map((r) => (r.junkOuts as string[]).length).join(", ")}`);
    assert.equal(back.length, 0, "the junk came back");
  });
});

describe("10g: the cooking", () => {
  test("cook: the load started between programs, the model's goTo waiting at once: all cooked and taken, the furnace too, before the walk", { skip: !want("cook"), timeout: 900000 }, async (t) => {
    const rows: Array<Record<string, unknown>> = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        forgetCooking(arena.bot);
        await arena.reset();
      }
      for (const [item, n] of [["furnace", 1], ["coal", 2], ["beef", 5], ["stone_pickaxe", 1]] as const) await h.give(item, n);
      const reactions = watchReactions();
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      await eventually(() => reactions.list.some((r) => r.name === "cook"), "the cooking begun", 60000);
      await eventually(() => cookLoad(arena.bot) !== null || reactions.list.some((r) => r.name === "cook" && r.end !== undefined), "the load in", 30000);
      // The model's next program at once: a walk 10 blocks east.
      const away = arena.at(10, 0, 0);
      const t0 = Date.now();
      let startedAfter = -1;
      const onStart = (): void => void (startedAfter = r1((Date.now() - t0) / 1000));
      arena.bot.once("program_start" as never, onStart as never);
      const result = await arena.body.runProgram(`return await mc.goTo({ x: ${away.x}, y: ${away.y}, z: ${away.z} }, { range: 1 });`, { timeoutMs: 60000 });
      const atWalkEnd = { cooked: count("cooked_beef"), raw: count("beef"), furnace: count("furnace"), standing: arena.bot.findBlock({ matching: arena.bot.registry.blocksByName.furnace.id, maxDistance: 16 }) !== null };
      reactions.stop();
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      const row = {
        rep,
        programStartedAfter: startedAfter,
        program: result.status,
        atWalkEnd,
        cook: reactions.list.filter((r) => r.name === "cook").map((r) => (r.end ?? "").slice(0, 200)),
        events: reflexEvents(cursor).filter((x) => x.name === "cook").map((x) => x.detail.slice(0, 200))
      };
      rows.push(row);
      t.diagnostic(JSON.stringify(row));
    }
    for (const r of rows) {
      const w = r.atWalkEnd as { cooked: number; raw: number; furnace: number; standing: boolean };
      assert.equal(w.cooked, 5, `rep ${r.rep}: all cooked before the walk (${JSON.stringify(w)})`);
      assert.equal(w.furnace, 1, `rep ${r.rep}: the furnace taken`);
      assert.equal(w.standing, false, `rep ${r.rep}: no furnace left standing`);
    }
  });

  test("flight: a creeper during the cooking: the load left, then fetched back once it is gone: all cooked and taken, the furnace too", { skip: !want("flight"), timeout: 900000 }, async (t) => {
    const rows: Array<Record<string, unknown>> = [];
    for (let rep = 0; rep < REPS; rep++) {
      if (rep > 0) {
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        forgetCooking(arena.bot);
        await arena.reset();
      }
      for (const [item, n] of [["furnace", 1], ["coal", 2], ["beef", 5], ["stone_pickaxe", 1]] as const) await h.give(item, n);
      const reactions = watchReactions();
      const cursor = arena.body.events.cursor();
      arena.body.reflexes.start();
      await eventually(() => cookLoad(arena.bot) !== null, "the load in", 60000);
      await sleep(8000);
      const load = cookLoad(arena.bot);
      const c = arena.bot.entity.position;
      await h.run(`summon minecraft:creeper ${Math.floor(c.x) + 4.5} ${Math.floor(c.y)} ${Math.floor(c.z) + 0.5} {PersistenceRequired:1b,NoAI:1b}`);
      await eventually(() => reactions.list.some((r) => r.name === "flee" || r.name === "creeper_blast" || r.name === "step_aside"), "a flight", 15000).catch(() => undefined);
      await eventually(() => !reactions.list.some((r) => r.end === undefined), "the flight over", 30000).catch(() => undefined);
      const fled = reactions.list.map((r) => `${r.name}: ${(r.end ?? "").slice(0, 120)}`);
      await h.run(`kill @e[type=minecraft:creeper,x=${arena.origin.x - 14},y=${arena.origin.y - 2},z=${arena.origin.z - 14},dx=28,dy=12,dz=28]`);
      const t0 = Date.now();
      await eventually(() => count("cooked_beef") === 5 && count("furnace") === 1, "all cooked and taken, the furnace back", 150000).catch(() => undefined);
      const row = {
        rep,
        loadAt: load?.at,
        fled,
        fetchedAfter: r1((Date.now() - t0) / 1000),
        end: { cooked: count("cooked_beef"), raw: count("beef"), furnace: count("furnace"), standing: arena.bot.findBlock({ matching: arena.bot.registry.blocksByName.furnace.id, maxDistance: 24 }) !== null },
        cook: reflexEvents(cursor).filter((x) => x.name === "cook" || x.name === "flee").map((x) => `${x.name}: ${x.detail.slice(0, 180)}`)
      };
      reactions.stop();
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      rows.push(row);
      t.diagnostic(JSON.stringify(row));
    }
    for (const r of rows) {
      const e = r.end as { cooked: number; furnace: number; standing: boolean };
      assert.equal(e.cooked, 5, `rep ${r.rep}: all cooked and taken (${JSON.stringify(e)})`);
      assert.equal(e.furnace, 1, `rep ${r.rep}: the furnace back`);
      assert.equal(e.standing, false, `rep ${r.rep}: no furnace left standing`);
    }
  });

  test("gather: mc.gatherFood with a load left in a furnace it cannot get to: no standing there waiting for it", { skip: !want("gather"), timeout: 600000 }, async (t) => {
    const f = arena.at(6, 0, 0);
    // A furnace with 5 beef and a coal, walled in with barrier (no way to it, no sight of it), the bot 6 blocks off.
    await h.fill(arena.at(5, 0, -1), arena.at(7, 2, 1), "barrier");
    await h.run(`setblock ${f.x} ${f.y} ${f.z} minecraft:furnace{Items:[{Slot:0b,id:"minecraft:beef",count:5},{Slot:1b,id:"minecraft:coal",count:1}]}`);
    await eventually(() => h.nameAt(f) === "furnace", "the furnace at the client", 8000);
    for (const [item, n] of [["cooked_porkchop", 2], ["stone_pickaxe", 1]] as const) await h.give(item, n);
    noteSmeltLeft(arena.bot, { at: f, ours: false, input: "beef", inputLeft: 5, out: 0, output: "cooked_beef", fuel: { name: "coal", count: 1 } });
    const notes: Array<{ t: number; data: Record<string, unknown> }> = [];
    const onNote = (data: Record<string, unknown>): void => void notes.push({ t: Date.now(), data });
    arena.bot.on("gather_food" as never, onNote as never);
    const positions: Array<{ t: number; d: number }> = [];
    const timer = setInterval(() => positions.push({ t: Date.now(), d: arena.bot.entity.position.distanceTo(f as never) }), 1000);
    const t0 = Date.now();
    let result;
    try {
      result = await arena.body.runProgram("return await mc.gatherFood({ meals: 8, maxSeconds: 90 });", { timeoutMs: 120000 });
    } finally {
      clearInterval(timer);
      arena.bot.removeListener("gather_food" as never, onNote as never);
    }
    const back = notes.filter((n) => "backToLoad" in n.data).map((n) => `${r1((n.t - t0) / 1000)} s ${JSON.stringify(n.data.backToLoad)}`);
    const cooked = notes.filter((n) => "cooked" in n.data).map((n) => `${r1((n.t - t0) / 1000)} s ${JSON.stringify(n.data.cooked)}`);
    // The longest stretch it stood still (moved less than a block in it).
    let still = 0;
    for (let i = 0, j = 0; j < positions.length; j++) {
      while (i < j && Math.abs(positions[j].d - positions[i].d) > 1) i++;
      still = Math.max(still, (positions[j].t - positions[i].t) / 1000);
    }
    const row = { seconds: r1((Date.now() - t0) / 1000), status: result.status, stoppedBecause: (result.value as { stoppedBecause?: string } | undefined)?.stoppedBecause, back, cooked, longestStill: r1(still) };
    t.diagnostic(JSON.stringify(row));
    assert.ok(back.some((b) => /unreached/.test(b)), "the furnace said out of reach");
    assert.ok(!cooked.some((c) => /"raw":0/.test(c) && Number(c.split(" ")[0]) > 30), "no wait at it for the load");
  });
});
