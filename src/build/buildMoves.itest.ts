// Round w2: how the body moves to build, on the server. It gets everywhere it has to (far off, up a
// hill, up a wall it raises, under a roof, inside a room) and down again; takes every helper block
// down; and when the build is interrupted (a zombie the reflexes fight, a stop at dusk) it waits or
// cleans up, and goes on afterwards. Every test checks the owner's rules: clicked as a player,
// nothing of the helpers left, the bot down on the ground, the structure there cell for cell.
// Needs a running server (npm run servers:up -- 1).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { assertDown, assertTidy, cells, giveFor, helpersLeft, runBuild } from "./testing/buildTest";
import { openSite, type Site } from "./testing/site";
import { summonArmed } from "../body/testing/spawnHand";

let site: Site;

before(async () => {
  site = await openSite("BuildMoveBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
});

const run = (command: string): Promise<string> => site.cmd(`execute in minecraft:overworld run ${command}`);
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** A ring of walls, `height` high, `size` across; the inside empty, no roof. */
function ring(size: number, height: number, block = "cobblestone"): Record<string, string> {
  const map: Record<string, string> = {};
  for (let y = 0; y < height; y++) for (let x = 0; x < size; x++) for (let z = 0; z < size; z++) if (x === 0 || z === 0 || x === size - 1 || z === size - 1) map[`${x},${y},${z}`] = block;
  return map;
}

describe("how the body moves to build (w2)", () => {
  test("far from its start: it walks across the site and builds there", async () => {
    const structure = cells({ x: 3, y: 3, z: 3 }, ring(3, 3));
    const origin = site.at(16, 0, 16);
    await run(`tp {bot} ${site.at(-22, 0, -22).x + 0.5} ${site.origin.y} ${site.at(-22, 0, -22).z + 0.5}`);
    await wait(1000);
    await giveFor(site, structure, origin, { dirt: 32 });
    const r = await runBuild(site, structure, origin);
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
  });

  test("on top of a hill: up its terraces, the hut built on top, and down again", async () => {
    // Four terraces of stone, one higher each, rising to the west; the hut on the highest.
    for (let k = 0; k < 4; k++) await run(`fill ${site.at(-10 + 2 * k, 0, -4).x} ${site.origin.y} ${site.at(0, 0, -4).z} ${site.at(-2, 0, 0).x} ${site.origin.y + k} ${site.at(0, 0, 4).z} minecraft:stone`);
    await wait(1500);
    const hut = ring(3, 2);
    hut["1,2,1"] = "oak_planks";
    for (const [x, z] of [[0, 0], [2, 0], [0, 2], [2, 2], [1, 0], [0, 1], [2, 1], [1, 2]]) hut[`${x},2,${z}`] = "oak_planks";
    const structure = cells({ x: 3, y: 3, z: 3 }, hut);
    const origin = { ...site.at(-4, 0, -1), y: site.origin.y + 4 };
    await giveFor(site, structure, origin, { dirt: 32 });
    const r = await runBuild(site, structure, origin);
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
  });

  test("a wall eight high round a yard: it goes up with the wall instead of a column for each block, and comes down safely", async () => {
    const structure = cells({ x: 7, y: 8, z: 7 }, ring(7, 8));
    const origin = site.at(3, 0, -3);
    await giveFor(site, structure, origin, { dirt: 64 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 25 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    const climbs = r.events.filter((e) => e.type === "climb");
    const onTheWall = r.events.filter((e) => e.type === "click" && Number(String(e.feet).split(",")[1]) >= origin.y + 3 && !climbs.some((c) => c.base === e.feet));
    console.log(`climbs ${climbs.length} (helper blocks ${climbs.reduce((n, c) => n + Number(c.blocks), 0)}), clicks from high up ${onTheWall.length} of ${r.events.filter((e) => e.type === "click").length}`);
    assert.ok(climbs.length <= 12, `${climbs.length} columns for ${7 * 4 * 8 - 32} blocks: it should go up with the wall`);
    assert.ok(r.lowestHealth >= 18, `no fall that hurt: lowest health ${r.lowestHealth}`);
  });

  test("a wall half built (five of eight layers stand): one column up onto it, not one for each block", async () => {
    const structure = cells({ x: 7, y: 8, z: 7 }, ring(7, 8));
    const origin = site.at(3, 0, -3);
    // The first five layers by command: a box of cobblestone, its inside emptied again.
    await run(`fill ${origin.x} ${origin.y} ${origin.z} ${origin.x + 6} ${origin.y + 4} ${origin.z + 6} minecraft:cobblestone`);
    await run(`fill ${origin.x + 1} ${origin.y} ${origin.z + 1} ${origin.x + 5} ${origin.y + 4} ${origin.z + 5} minecraft:air`);
    await run(`tp {bot} ${origin.x + 10.5} ${origin.y} ${origin.z + 3.5}`);
    await wait(1500);
    await giveFor(site, structure, origin, { dirt: 64 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 15 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    const climbs = r.events.filter((e) => e.type === "climb");
    console.log(`climbs ${climbs.length} (${climbs.map((c) => c.blocks).join(", ")}), up onto the wall ${r.events.filter((e) => e.type === "mount").length}`);
    assert.ok(r.events.some((e) => e.type === "mount"), "it went up onto the wall");
    // New columns only: a column growing by a block as the bot rides the wall up is the same column.
    const columns = climbs.filter((c) => Number(c.column) === 0);
    assert.ok(columns.length <= 3, `${columns.length} columns for the top three layers`);
    assert.ok(r.lowestHealth >= 18, `no fall that hurt: lowest health ${r.lowestHealth}`);
  });

  test("a tower twenty high: no height it gives up at, and down again without a fall that hurts", async () => {
    const structure = cells({ x: 3, y: 20, z: 3 }, ring(3, 20, "stone_bricks"));
    const origin = site.at(4, 0, -1);
    await giveFor(site, structure, origin, { dirt: 128 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 30 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    const climbs = r.events.filter((e) => e.type === "climb");
    const drops = r.events.filter((e) => e.type === "drop");
    console.log(`columns ${climbs.length}, highest ${Math.max(0, ...climbs.map((c) => Number(c.column) + Number(c.blocks)))}, planned drops ${drops.length}: ${drops.map((d) => d.height).join(", ")}`);
    assert.ok(r.lowestHealth >= 18, `no fall that hurt: lowest health ${r.lowestHealth}`);
  });

  test("a pillar ten high under a roof wider than it: the roof's rim from the roof itself, and down again", async () => {
    const map: Record<string, string> = {};
    for (let y = 0; y < 10; y++) for (let x = 1; x <= 3; x++) for (let z = 1; z <= 3; z++) map[`${x},${y},${z}`] = "stone_bricks";
    for (let x = 0; x <= 4; x++) for (let z = 0; z <= 4; z++) map[`${x},10,${z}`] = "oak_slab[type=bottom,waterlogged=false]";
    const structure = cells({ x: 5, y: 11, z: 5 }, map);
    const origin = site.at(4, 0, -2);
    await giveFor(site, structure, origin, { dirt: 64 });
    const r = await runBuild(site, structure, origin, { timeoutMs: 25 * 60_000 });
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
    assert.ok(r.lowestHealth >= 18, `no fall that hurt: lowest health ${r.lowestHealth}`);
  });

  test("a room with a door: in through the doorway for the torches and the lantern, out again, the door last", async () => {
    const map: Record<string, string> = { ...ring(5, 3, "spruce_planks") };
    for (let x = 0; x < 5; x++) for (let z = 0; z < 5; z++) map[`${x},3,${z}`] = "spruce_planks";
    delete map["2,0,4"];
    delete map["2,1,4"];
    map["2,0,4"] = "spruce_door[facing=north,half=lower,hinge=left,open=false,powered=false]";
    map["2,1,4"] = "spruce_door[facing=north,half=upper,hinge=left,open=false,powered=false]";
    map["1,1,1"] = "wall_torch[facing=south]";
    map["3,1,1"] = "wall_torch[facing=south]";
    map["1,1,3"] = "wall_torch[facing=east]";
    map["2,2,2"] = "lantern[hanging=true,waterlogged=false]";
    const structure = cells({ x: 5, y: 4, z: 5 }, map);
    const origin = site.at(3, 0, -2);
    await giveFor(site, structure, origin, { dirt: 32 });
    const r = await runBuild(site, structure, origin);
    assertTidy(site, structure, origin, r);
    const p = site.bot.entity.position;
    const inRoom = p.x >= origin.x && p.x < origin.x + 5 && p.z >= origin.z && p.z < origin.z + 5;
    assert.ok(!inRoom, `outside the room at the end: (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)})`);
    const doorAt = r.events.findIndex((e) => e.type === "click" && String(e.item).endsWith("_door"));
    const lastBlock = r.events.map((e, i) => (e.type === "click" && !String(e.item).endsWith("_door") && e.item !== "dirt" ? i : -1)).reduce((a, b) => Math.max(a, b), -1);
    assert.ok(doorAt > lastBlock, "the door after every other block");
  });

  test("where it starts, a wall goes: it steps aside and builds through its own cell", async () => {
    const map: Record<string, string> = {};
    for (let x = 0; x < 7; x++) for (let y = 0; y < 2; y++) map[`${x},${y},0`] = "cobblestone";
    const structure = cells({ x: 7, y: 2, z: 1 }, map);
    const origin = site.at(-3, 0, 0);
    await giveFor(site, structure, origin, { dirt: 16 });
    const r = await runBuild(site, structure, origin);
    assertTidy(site, structure, origin, r);
    assertDown(site, structure, origin);
  });
});

describe("when the build is interrupted (w2)", () => {
  test("stopped at dusk while up on a column: helpers down and the bot on the ground; the next morning it finishes", async () => {
    const structure = cells({ x: 3, y: 9, z: 3 }, ring(3, 9, "stone_bricks"));
    const origin = site.at(4, 0, -1);
    await giveFor(site, structure, origin, { dirt: 64 });
    // Stop once the bot has climbed and placed two blocks from up there.
    const stopped = await runBuild(site, structure, origin, {
      stopWhen: (events) => {
        const firstClimb = events.findIndex((e) => e.type === "climb");
        return firstClimb >= 0 && events.slice(firstClimb).filter((e) => e.type === "click").length >= 2 ? "night falls" : null;
      }
    });
    assert.equal(stopped.report.stopped, "night falls", "the build says it was stopped");
    assert.ok(stopped.report.remaining.place > 0, "not finished");
    assert.deepEqual(helpersLeft(site, structure, origin), [], "every helper down at the stop");
    assertDown(site, structure, origin);
    assert.ok(stopped.events.some((e) => e.type === "abandoned"), "cleaned up");
    // The next morning: the same structure again, and it goes on from what stands.
    await site.cmd("time set day");
    const resumed = await runBuild(site, structure, origin);
    assertTidy(site, structure, origin, resumed);
    assertDown(site, structure, origin);
    assert.ok(resumed.report.placed < 3 * 3 * 9, "it went on, it did not start again");
  });

  test("a zombie comes up while it builds: the reflexes fight it, the build waits, and finishes", async () => {
    const structure = cells({ x: 5, y: 4, z: 5 }, ring(5, 4));
    const origin = site.at(4, 0, -2);
    await giveFor(site, structure, origin, { dirt: 32, iron_sword: 1 });
    await site.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    // The test servers are peaceful while the owner works on building (2026-11-19): this test alone
    // lets mobs live, and sets the server back as it found it.
    const difficulty = /The difficulty is (\w+)/.exec(await site.cmd("difficulty"))?.[1]?.toLowerCase() ?? "peaceful";
    await site.cmd("difficulty easy");
    let summoned = false;
    try {
      const r = await runBuild(site, structure, origin, {
        reflexes: true,
        quiet: false,
        onEvent: (event, events) => {
          if (summoned || event.type !== "click" || events.filter((e) => e.type === "click").length < 8) return;
          summoned = true;
          const p = site.bot.entity.position;
          // Two zombies on the floor a few blocks off the bot, kept from burning in the sun.
          void (async () => {
            for (const dx of [3, -3]) await run(`summon minecraft:zombie ${(p.x + dx).toFixed(1)} ${site.origin.y} ${(p.z + 1).toFixed(1)}`);
            await run(`effect give @e[type=minecraft:zombie,x=${site.origin.x},y=${site.origin.y},z=${site.origin.z},distance=..40] minecraft:fire_resistance 600 0 true`);
          })();
        }
      });
      assert.ok(summoned, "the zombies came");
      assertTidy(site, structure, origin, r);
      const zombies = Object.values(site.bot.entities).filter((e) => e.name === "zombie" && e.position.distanceTo(site.bot.entity.position) < 40);
      const reflexes = site.body.events.since(0).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      console.log(`zombies left: ${zombies.length}; the reflexes: ${reflexes.join(" | ") || "none"}`);
      assert.ok(r.lowestHealth > 6, `it held its own: lowest health ${r.lowestHealth}`);
    } finally {
      await site.cmd(`difficulty ${difficulty}`);
    }
  });

  test("w2d: a skeleton out of reach shoots at the bot while it builds: the hands wait, the build stops for the model, and goes on once the skeleton is gone", async () => {
    // Settlement run 6 (w5c, finding 7): a skeleton shot the bot while the hands dug a footing, its
    // health went from 16.6 to 2 in 20 s, and it died with the house's blocks. The reflexes steer in
    // a build (the hands wait for them), but one that cannot reach a shooter lets go again, and the
    // hands built on under fire. Carried: the kit and an axe, no bow, no shield; iron armour, so that
    // the test is about the build and not about how long the bot lasts (in a first try with three
    // skeletons and no armour the bot died in the reflexes' hands, the hands doing nothing).
    const floor: Record<string, string> = {};
    for (let x = 0; x < 9; x++) for (let z = 0; z < 9; z++) floor[`${x},0,${z}`] = "cobblestone";
    const structure = cells({ x: 9, y: 1, z: 9 }, floor);
    const origin = site.at(-4, 0, -4);
    await giveFor(site, structure, origin, { dirt: 32, diamond_axe: 1 });
    for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await site.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
    const difficulty = /The difficulty is (\w+)/.exec(await site.cmd("difficulty"))?.[1]?.toLowerCase() ?? "peaceful";
    // Normal: on easy a skeleton's arrows spread so wide at ten blocks that it hit once in 40 s.
    await site.cmd("difficulty normal");
    // When a reflex steers the bot (Reflexes.current), when the bot is hit, and when the hands click or dig.
    const reflexes = site.body.reflexes as unknown as { current: { name: string } | null };
    const steering: Array<{ name: string; from: number; to: number | null }> = [];
    const poll = setInterval(() => {
      const now = reflexes.current;
      const last = steering.at(-1);
      if (now && (!last || last.to !== null)) steering.push({ name: now.name, from: Date.now(), to: null });
      if (!now && last && last.to === null) last.to = Date.now();
    }, 20);
    const hits: number[] = [];
    const onHurt = (entity: unknown, source: unknown): void => {
      if (entity === site.bot.entity && source) hits.push(Date.now());
    };
    site.bot.on("entityHurt", onHurt as never);
    const acts: Array<{ t: number; type: string }> = [];
    let summoned = false;
    try {
      const r = await runBuild(site, structure, origin, {
        reflexes: true,
        quiet: false,
        onEvent: (event, events) => {
          if (event.type === "click" || event.type === "dig") acts.push({ t: Date.now(), type: String(event.type) });
          if (summoned || event.type !== "click" || events.filter((e) => e.type === "click").length < 3) return;
          summoned = true;
          // Nine blocks east of the floor's middle, on a pillar of stone five high (out of an axe's
          // reach from the floor), in sight of the whole floor; kept from burning in the sun and held
          // where it stands: it shoots, it does not come.
          void (async () => {
            const at = { x: origin.x + 13, z: origin.z + 4 };
            await run(`fill ${at.x} ${site.origin.y} ${at.z} ${at.x} ${site.origin.y + 4} ${at.z} minecraft:stone`);
            await summonArmed(run, `summon minecraft:skeleton ${at.x + 0.5} ${site.origin.y + 5} ${at.z + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
            for (const effect of ["fire_resistance 600 0", "slowness 600 255"]) await run(`effect give @e[type=minecraft:skeleton,x=${site.origin.x},y=${site.origin.y},z=${site.origin.z},distance=..40] minecraft:${effect} true`);
          })();
        }
      });
      clearInterval(poll);
      const reflexEvents = site.body.events.since(0).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      const whileSteered = acts.filter((a) => steering.some((s) => a.t > s.from + 300 && a.t < (s.to ?? Infinity)));
      // A click or dig the hands began after a hit, within the quiet time after it (one under way at the hit may end after it).
      const underFire = acts.filter((a) => hits.some((h) => a.t > h + 1500 && a.t < h + 4500));
      console.log(`skeleton: ${r.report.stopped ?? "not stopped"}; ${r.report.placed} placed, lowest health ${r.lowestHealth}, died ${r.died}; ${hits.length} hits; steering ${JSON.stringify(steering.map((s) => ({ name: s.name, ms: (s.to ?? Date.now()) - s.from })))}; clicks and digs under fire ${underFire.length}, while a reflex steered ${whileSteered.length}; attack events ${JSON.stringify(r.events.filter((e) => /attack/.test(String(e.type))))}; the reflexes: ${reflexEvents.join(" | ") || "none"}`);
      assert.ok(summoned && hits.length >= 1, "the skeleton came and shot");
      assert.equal(r.died, false, "the bot lives");
      assert.match(r.report.stopped ?? "", /^under attack by skeleton/, "the build stopped for the model");
      assert.deepEqual(whileSteered, [], "no click or dig of the hands while a reflex steered the bot");
      assert.deepEqual(underFire, [], "nor under fire");
      assert.deepEqual(helpersLeft(site, structure, origin), [], "every helper down");
      // The skeleton gone (the model's business; here the harness's), the build taken again.
      await run(`kill @e[type=minecraft:skeleton,x=${site.origin.x},y=${site.origin.y},z=${site.origin.z},distance=..60]`);
      await wait(1000);
      const again = await runBuild(site, structure, origin);
      assertTidy(site, structure, origin, again);
      assertDown(site, structure, origin);
      assert.ok(again.report.placed < 81, "it went on, it did not start again");
    } finally {
      clearInterval(poll);
      site.bot.off("entityHurt", onHurt as never);
      await run(`kill @e[type=minecraft:skeleton,x=${site.origin.x},y=${site.origin.y},z=${site.origin.z},distance=..60]`).catch(() => undefined);
      for (const slot of ["head", "chest", "legs", "feet"]) await site.cmd(`item replace entity {bot} armor.${slot} with minecraft:air`).catch(() => undefined);
      await site.cmd(`difficulty ${difficulty}`);
    }
  });
});
