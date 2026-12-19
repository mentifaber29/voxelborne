// Round w2d (the owner, 2026-11-19): "test here too that taking things back down works cleanly,
// so that single buildings or settlements can be undone again and the bot then takes everything
// down again". Run 7's settlement (src/build/fixtures/settlements/), built
// from afar as the setup, then undone by the body's hands as a player: each undo package is what the
// planner hands out for one (w5c): the cells of a package, each the world before it, every other
// cell left as it is. Needs a running server.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { UNSEEN, isUnseen, type BlockState } from "./blockState";
import { cellKey } from "./faces";
import { remoteHands } from "./remoteHands";
import { cellIndex, eachCell, structureFrom, type Structure } from "./schematic";
import { Supply } from "./supply";
import { worldOf } from "../body/buildHands";
import { diffStructure } from "./diff";
import { materialBill } from "./materials";
import { assertClickedAsAPlayer, data, differences, giveFor, runBuild } from "./testing/buildTest";
import { layGround, loadSettlement, type LoadedSettlement } from "./testing/settlementFixture";
import { openSite, type Site } from "./testing/site";

let site: Site;

before(async () => {
  site = await openSite("UndoBot");
});

after(async () => {
  await site?.reset().catch(() => undefined);
  await site?.close();
});

beforeEach(async () => {
  await site.reset();
});

const plus = (a: Vec3Like, b: Vec3Like): Vec3Like => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const minus = (a: Vec3Like, b: Vec3Like): Vec3Like => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

const stateIn = (s: Structure, l: Vec3Like): BlockState | null =>
  l.x < 0 || l.y < 0 || l.z < 0 || l.x >= s.size.x || l.y >= s.size.y || l.z >= s.size.z ? null : s.palette[s.cells[cellIndex(s.size, l.x, l.y, l.z)]];

/** The settlement laid and built from afar; returns where its run's world lies on the site. */
async function builtFromAfar(s: LoadedSettlement): Promise<{ toSite: (p: Vec3Like) => Vec3Like; at: Vec3Like }> {
  const at = site.at(-Math.floor(s.ground.size.x / 2), 0, -Math.floor(s.ground.size.z / 2));
  const toSite = (p: Vec3Like): Vec3Like => plus(at, minus(p, s.plan.groundOrigin));
  // The bot beside the ground while it is laid and built from afar (the windows merge): at the
  // site's origin the ground's stone came round it to 7 over its head, and only peaceful's healing
  // (the owner's Windows servers) outlasted the suffocation; on the Mac's easy pool it died in a
  // wall and came back at the world spawn, 8,500 blocks off.
  await site.cmd(`execute in minecraft:overworld run tp {bot} ${site.origin.x + 0.5} ${site.origin.y} ${at.z + s.ground.size.z + 5.5}`);
  await layGround((c) => site.cmd(c), s.ground, at);
  for (const p of s.packages) {
    const origin = toSite(p.origin);
    await site.cmd("clear {bot}");
    await giveFor(site, p.structure, origin, { dirt: 64 });
    const hands = remoteHands(site.body.context(AbortSignal.timeout(10 * 60_000)), { data, send: (c) => site.cmd(c), radius: 64, log: () => undefined, settled: () => site.body.settled() });
    const r = await runBuild(site, p.structure, origin, { hands, reflexes: false });
    assert.deepEqual(differences(site, p.structure, origin), [], `${p.kind} of ${p.plot} built from afar: ${r.report.placed} placed`);
  }
  // The bot on the ground beside it: the highest block of the site's centre column, and one up.
  let top = s.ground.size.y;
  while (top > 0 && site.bot.blockAt(new Vec3(site.origin.x, at.y + top - 1, site.origin.z))?.boundingBox !== "block") top--;
  await site.cmd(`execute in minecraft:overworld run tp {bot} ${site.origin.x + 0.5} ${at.y + top} ${site.origin.z + 0.5}`);
  await new Promise((resolve) => setTimeout(resolve, 1500));
  return { toSite, at };
}

/**
 * Package `k`'s undo, as the planner makes one: its cells, each as the world was before it (the
 * ground and the packages before it), in its box at its origin; a cell a later package still
 * stands in (`keep`) and every cell it does not name left as it is.
 */
function undoOf(s: LoadedSettlement, k: number, keep: Set<string> = new Set()): Structure {
  const p = s.packages[k];
  const before = (world: Vec3Like): BlockState => {
    for (let i = k - 1; i >= 0; i--) {
      const q = s.packages[i];
      const st = stateIn(q.structure, minus(world, q.origin));
      if (st && !isUnseen(st)) return st;
    }
    return stateIn(s.ground, minus(world, s.plan.groundOrigin)) ?? UNSEEN;
  };
  return structureFrom(p.structure.size, p.structure.dataVersion, (x, y, z) => {
    const st = stateIn(p.structure, { x, y, z })!;
    const world = plus(p.origin, { x, y, z });
    if (isUnseen(st) || keep.has(cellKey(world))) return UNSEEN;
    return before(world);
  });
}

/** The run's world cells a package names. */
function named(s: LoadedSettlement, k: number): Set<string> {
  const p = s.packages[k];
  const out = new Set<string>();
  for (const c of eachCell(p.structure)) if (!isUnseen(c.state)) out.add(cellKey(plus(p.origin, c)));
  return out;
}

/**
 * Puts away into the chests what the bot carries and the rest of `undo` does not need: the agent's
 * own supply (src/build/supply.ts, w6), with the chests near the undo's corner and the chests
 * themselves as the places to look round. The hands call it before a dig when the inventory is
 * nearly full and at a pass's end (BuildHandsOptions.stash); the test once more at the undo's end,
 * as the agent's build does.
 */
function stashInto(supply: Supply, chests: Vec3Like[], undo: Structure, origin: Vec3Like): () => Promise<void> {
  return async () => {
    const diff = diffStructure(undo, origin, worldOf(site.bot), data);
    const left = materialBill(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => c.target), data).items;
    await supply.storeSpoils(site.body.context(AbortSignal.timeout(120_000)), left, [origin, ...chests]);
  };
}

/** What lies in these chests, item to count (read by command, as the harness sees it). */
async function inChests(chests: Vec3Like[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  for (const c of chests) {
    const text = await site.cmd(`data get block ${c.x} ${c.y} ${c.z} Items`);
    for (const entry of text.split("}")) {
      const id = /id: "minecraft:([a-z_]+)"/.exec(entry)?.[1];
      const n = Number(/count: (\d+)/.exec(entry)?.[1] ?? 0);
      if (id && n > 0) out[id] = (out[id] ?? 0) + n;
    }
  }
  return out;
}

/**
 * Undoes package `k` as a player, the undo's own blocks given. Without chests the inventory is
 * emptied first (an agent's supply puts it away); with them, what the digs give goes into them as
 * the build goes (BuildHandsOptions.stash), and what is left over at its end.
 */
async function undoAsAPlayer(s: LoadedSettlement, k: number, toSite: (p: Vec3Like) => Vec3Like, keep?: Set<string>, chests?: { supply: Supply; at: Vec3Like[] }) {
  const undo = undoOf(s, k, keep);
  const origin = toSite(s.packages[k].origin);
  if (!chests) await site.cmd("clear {bot}");
  if (!chests || k === s.packages.length - 1) {
    // The kit of the settlement scenario (an axe too, for the planks), the undo's own blocks, dirt.
    await giveFor(site, undo, origin, { dirt: 64, diamond_axe: 1 });
  } else {
    // The kit carried on from the undo before: only the blocks this undo puts back.
    const diff = diffStructure(undo, origin, worldOf(site.bot), data);
    const bill = materialBill(diff.cells.filter((c) => c.action === "place" || c.action === "replace").map((c) => c.target), data).items;
    if (Object.keys(bill).length > 0) await site.give(Object.fromEntries(Object.entries(bill).map(([item, n]) => [item, n + 1])));
  }
  await new Promise((resolve) => setTimeout(resolve, 500));
  const stash = chests ? stashInto(chests.supply, chests.at, undo, origin) : undefined;
  // A line a minute while it runs (6u): the whole settlement's undo takes about 25 minutes, and with
  // nothing printed between its packages a shard's log looked like a hang and was stopped by hand.
  let told = Date.now();
  const onProgress = (p: { pass: number; step: number; steps: number; kind: string }): void => {
    if (Date.now() - told < 60_000) return;
    told = Date.now();
    console.log(`undo of ${s.packages[k].kind} of ${s.packages[k].plot}: pass ${p.pass}, step ${p.step} of ${p.steps} (${p.kind})`);
  };
  const r = await runBuild(site, undo, origin, { timeoutMs: 25 * 60_000, onProgress, ...(stash ? { stash } : {}) });
  if (stash) await stash();
  const left = differences(site, undo, origin);
  return { undo, origin, r, left };
}

describe("undo as a player (w2d)", () => {
  test("run 7: cottage-two undone as a player: its cells the world before it, cottage-one and the road untouched", { timeout: 45 * 60_000 }, async () => {
    const s = loadSettlement("run7-two-cottages");
    const { toSite } = await builtFromAfar(s);
    const k = s.packages.findIndex((p) => p.kind === "building" && p.plot === "cottage-two");
    // The road after it keeps its own cells.
    const keep = new Set<string>();
    for (let i = k + 1; i < s.packages.length; i++) for (const c of named(s, i)) keep.add(c);
    const { r, left } = await undoAsAPlayer(s, k, toSite, keep);
    console.log(`cottage-two undone: ${r.report.placed} placed, ${r.report.dug} dug, ${r.report.helpers.placed} helpers, ${Math.round(r.report.seconds)} s over ${r.report.passes} passes`);
    assert.deepEqual(left, [], "every cell of cottage-two as it was before it");
    assertClickedAsAPlayer(r);
    assert.equal(r.died, false);
    // Every other package's cells as it left them, but those a later one names again (its own to
    // say), the undone one apart: where cottage-two stood, the package before it is back.
    for (const [i, p] of s.packages.entries()) {
      if (i === k) continue;
      const later = new Set<string>();
      for (let j = i + 1; j < s.packages.length; j++) if (j !== k) for (const c of named(s, j)) later.add(c);
      const origin = toSite(p.origin);
      const wrong = differences(site, p.structure, origin).filter((d) => {
        const m = /\((-?\d+),(-?\d+),(-?\d+)\)/.exec(d);
        return !m || !later.has(cellKey(plus(p.origin, { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) })));
      });
      assert.deepEqual(wrong, [], `${p.kind} of ${p.plot} as it was`);
    }
  });

  test("run 7: the whole settlement undone as a player, package by package in reverse, what it dug put into chests: the ground as it was", { timeout: 90 * 60_000 }, async () => {
    const s = loadSettlement("run7-two-cottages");
    const { toSite, at } = await builtFromAfar(s);
    // Four chests on dry ground near the ground's edge, outside every package's box: on a full
    // block with air above it (a first try put them into the water of a pond at the corner).
    const all = new Set<string>();
    for (let k = 0; k < s.packages.length; k++) for (const c of named(s, k)) all.add(c);
    const boxes = s.packages.map((p) => ({ min: toSite(p.origin), max: plus(toSite(p.origin), { x: p.structure.size.x - 1, y: p.structure.size.y - 1, z: p.structure.size.z - 1 }) }));
    const inABox = (x: number, z: number): boolean => boxes.some((b) => x >= b.min.x - 1 && x <= b.max.x + 1 && z >= b.min.z - 1 && z <= b.max.z + 1);
    const chests: Vec3Like[] = [];
    for (let dz = 1; dz < s.ground.size.z - 1 && chests.length < 4; dz++) {
      for (let dx = 1; dx < s.ground.size.x - 1 && chests.length < 4; dx++) {
        const x = at.x + dx;
        const z = at.z + dz;
        if (inABox(x, z)) continue;
        let y = at.y + s.ground.size.y - 1;
        while (y > at.y && site.bot.blockAt(new Vec3(x, y, z))?.name === "air") y--;
        const top = site.bot.blockAt(new Vec3(x, y, z));
        if (!top || top.boundingBox !== "block" || site.bot.blockAt(new Vec3(x, y + 2, z))?.name !== "air") continue;
        if (chests.some((c) => Math.abs(c.x - x) + Math.abs(c.z - z) < 2)) continue;
        await site.cmd(`execute in minecraft:overworld run setblock ${x} ${y + 1} ${z} minecraft:chest[facing=south]`);
        chests.push({ x, y: y + 1, z });
      }
    }
    assert.equal(chests.length, 4, "four spots for chests on dry ground");
    await site.cmd("clear {bot}");
    const stored: Record<string, number> = {};
    const supply = new Supply(site.bot, { log: (e) => { if (e.type === "supply_stored") for (const [item, n] of Object.entries(e.stored as Record<string, number>)) stored[item] = (stored[item] ?? 0) + n; } });
    const lines: string[] = [];
    for (let k = s.packages.length - 1; k >= 0; k--) {
      const { r, left } = await undoAsAPlayer(s, k, toSite, undefined, { supply, at: chests });
      const p = s.packages[k];
      lines.push(`undo of ${p.kind} of ${p.plot}: ${r.report.placed} placed, ${r.report.dug} dug, ${r.report.helpers.placed} helpers, ${Math.round(r.report.seconds)} s`);
      assert.deepEqual(left, [], `the undo of ${p.kind} of ${p.plot} as wanted`);
      assert.equal(r.died, false);
    }
    const inThem = await inChests(chests);
    const carried: Record<string, number> = {};
    for (const i of site.bot.inventory.items()) carried[i.name] = (carried[i.name] ?? 0) + i.count;
    // Read by the server: what lies on the ground anywhere on the site.
    const lying = await site.cmd(`execute in minecraft:overworld if entity @e[type=minecraft:item,x=${site.origin.x},y=${site.origin.y},z=${site.origin.z},distance=..48]`);
    const drops = /count: (\d+)/.exec(lying) ? Number(/count: (\d+)/.exec(lying)![1]) : 0;
    console.log(`run 7 undone:\n  ${lines.join("\n  ")}\n  put away by the supply: ${JSON.stringify(stored)}\n  in the chests: ${JSON.stringify(inThem)}\n  carried: ${JSON.stringify(carried)}\n  drops on the ground: ${drops}`);
    // The ground as it was: every cell of it the planner's first capture saw.
    // Every cell the settlement changed as the ground was before it. The ground's other cells are
    // not the undo's: a tree cut by a foundation lets its leaves beyond the package decay, as the
    // game does; those are counted, not asserted.
    const cellOf = (d: string): string | null => {
      const m = /\((-?\d+),(-?\d+),(-?\d+)\)/.exec(d);
      return m ? cellKey(plus(s.plan.groundOrigin, { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) })) : null;
    };
    const differ = differences(site, s.ground, at);
    const wrong = differ.filter((d) => {
      const c = cellOf(d);
      return !c || all.has(c);
    });
    const beside = differ.filter((d) => !wrong.includes(d) && !chests.some((c) => d.includes(`(${c.x - at.x},${c.y - at.y},${c.z - at.z})`)));
    console.log(`the ground's other cells not as before (no package named them): ${beside.length}${beside.length > 0 ? `: ${beside.slice(0, 6).join("; ")}` : ""}`);
    assert.deepEqual(wrong, [], "every cell the settlement changed as before it");
    // What the houses were made of is in the chests: their cobblestone and spruce planks.
    assert.ok((inThem.cobblestone ?? 0) > 200 && (inThem.spruce_planks ?? 0) > 50, `in the chests: ${JSON.stringify(inThem)}`);
    assert.deepEqual(Object.keys(stored).filter((item) => (inThem[item] ?? 0) < stored[item]!), [], "what the supply put away is in the chests");
    assert.ok(site.bot.inventory.emptySlotCount() >= 3, "room in the inventory at the end");
    assert.equal(drops, 0, "nothing left lying on the ground");
  });

  test("a wall undone with the inventory nearly full: what the build does not need goes to the chest before the digs, and no drop is left", { timeout: 15 * 60_000 }, async () => {
    // A wall of 27 cobblestone (3 high, 9 long) standing by command; its undo, the box all air.
    const origin = site.at(3, 0, -1);
    await site.cmd(`execute in minecraft:overworld run fill ${origin.x} ${origin.y} ${origin.z} ${origin.x + 8} ${origin.y + 2} ${origin.z} minecraft:cobblestone`);
    const undo = structureFrom({ x: 9, y: 3, z: 1 }, data.dataVersion, () => ({ name: "air", properties: {} }));
    // Two chests apart (one holds 27 stacks, and the gravel alone is more).
    const chests = [site.at(-3, 0, 2), site.at(-3, 0, 4)];
    for (const c of chests) await site.cmd(`execute in minecraft:overworld run setblock ${c.x} ${c.y} ${c.z} minecraft:chest[facing=east]`);
    await site.cmd("clear {bot}");
    await giveFor(site, undo, origin, { dirt: 64, diamond_axe: 1 });
    // The rest full of gravel, two slots left: the first dig's drop would still fit, the next ones not.
    const free = site.bot.inventory.emptySlotCount();
    await site.give({ gravel: 64 * (free - 2) });
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(site.bot.inventory.emptySlotCount(), 2, "two slots free");
    const supply = new Supply(site.bot);
    const stash = stashInto(supply, chests, undo, origin);
    const spawned = new Set<number>();
    const collected: number[] = [];
    const gone: number[] = [];
    const onSpawn = (e: { id: number; name?: string }): void => { if (e.name === "item") spawned.add(e.id); };
    const onCollect = (who: { id: number }, what: { id: number }): void => { if (who === site.bot.entity) collected.push(what.id); };
    const onGone = (e: { id: number; name?: string }): void => { if (e.name === "item") gone.push(e.id); };
    site.bot.on("entitySpawn", onSpawn as never);
    site.bot.on("playerCollect", onCollect as never);
    site.bot.on("entityGone", onGone as never);
    const r = await runBuild(site, undo, origin, { stash });
    site.bot.off("entitySpawn", onSpawn as never);
    site.bot.off("playerCollect", onCollect as never);
    site.bot.off("entityGone", onGone as never);
    // Two drops landing close merge into one: gone without a pick-up, but not lost.
    console.log(`items: ${spawned.size} spawned, ${collected.length} picked up by the bot, ${gone.filter((id) => !collected.includes(id)).length} merged or gone otherwise`);
    await stash();
    const inThem = await inChests(chests);
    // Read by the server: the bot's own view of the entities could miss one.
    const lying = await site.cmd(`execute in minecraft:overworld if entity @e[type=minecraft:item,x=${origin.x},y=${origin.y},z=${origin.z},distance=..40]`);
    const drops = /count: (\d+)/.exec(lying) ? Number(/count: (\d+)/.exec(lying)![1]) : 0;
    const stashed = r.events.filter((e) => e.type === "stashed");
    const carried: Record<string, number> = {};
    for (const i of site.bot.inventory.items()) carried[i.name] = (carried[i.name] ?? 0) + i.count;
    console.log(`wall undone: ${r.report.dug} dug in ${Math.round(r.report.seconds)} s; stashed ${stashed.length} times (${JSON.stringify(stashed[0] ?? null)}); in the chests ${JSON.stringify(inThem)}; carried ${JSON.stringify(carried)}; drops ${drops}`);
    assert.deepEqual(differences(site, undo, origin), [], "the wall gone");
    assert.ok(stashed.length >= 1, "put away during the build, before a dig");
    assert.equal(inThem.gravel, 64 * (free - 2), "the gravel in the chests");
    assert.equal(inThem.cobblestone, 27, "and what the wall gave");
    assert.equal(drops, 0, "nothing left lying on the ground");
  });
});
