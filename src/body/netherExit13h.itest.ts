// Round 13h on the server (docs/phases/13h.md): the owner's "Portal refused". mc.enterPortal out of the Nether is refused
// while the Nether's step is open (rods under 7 or pearls under 14; 12 before pearl1) and the kit and food are fine; out with the food used up,
// or with the step done. Each case: a lit portal frame in the arena, the run's kit, mc.enterPortal() into the Nether, the
// case's change to the inventory there, then mc.enterPortal() out. In the End run (setEndRun, as a goal naming the dragon
// sets it): outside it the way out is the line's, which smallCube12o's exit case and netherPearls7t's reminder measure.
// Cases (EXIT13H_CASE, a comma list, all by default):
//   refused  the kit and food fine, 0 rods and 0 pearls: missing_kit, the words name the open parts and the owner's rule, the
//            bot still in the Nether; and again on a second call (not once a visit).
//   food     the same, the food cleared to 3 meals: the trip made, the bot in the overworld.
//   done     the same, 7 blaze rods and 14 ender pearls carried: the trip made.
//   short    pearl1: the same with 7 rods and 12 pearls (the least before it): refused, the words name the 2 pearls.
//   walk     the kit fine, 0 rods and 0 pearls: mc.goTo into the portal's cell (range 0) refused (missing_kit), still in
//            the Nether 7 s on.
//   avoid    the same, the walk itself (nav.ts goTo, without mc.goTo's word): the portal's cells avoided, no way in, still
//            in the Nether.
//   walk-done  the same walk with 7 rods and 14 pearls: through to the overworld.
//   pushed   the kit fine, the step open, the reflexes on: put into the portal (tp): out_of_portal steps it out, still in
//            the Nether 8 s on.
// The same file runs on the line's tree for the A/B (EXIT13H_TREE=line: every case goes out).
// old5: EXIT13H_PORTAL_CUT=line puts netherExit.ts's portalOutKnobs.cut at the line (pushed: 20f3's leg_logs under way holds the bot
// in the portal).
// Needs a running server (MC_SERVER=n, under lockrun).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { setEndRun } from "./bowLock";
import { goTo as navGoTo } from "./nav";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { ironReserveKnobs } from "./ironReserve";
import { firstNetherFoodKnobs } from "./netherFirstFood";
import { portalOutKnobs } from "./netherExit";

// 14s3: their kits carry no iron; they pin their rounds' cases, not the gate's reserve (netherGate14s3.itest.ts's).
ironReserveKnobs.gate = false;
// 19j2: their End run's kit carries 32 meals; they pin 13h's way out, not the first way in's 40 (netherFirstFood19j2.itest.ts's).
firstNetherFoodKnobs.gate = false;

const ONLY = (process.env.EXIT13H_CASE ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const TREE = process.env.EXIT13H_TREE ?? "fix";
// old5 (netherExit.ts portalOutKnobs): EXIT13H_PORTAL_CUT=line measures the line (a reaction under way not cut in the portal).
if (process.env.EXIT13H_PORTAL_CUT === "line") portalOutKnobs.cut = false;

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("NetherExitBot");
});

after(async () => {
  if (arena) setEndRun(arena.bot, false);
  await home().catch(() => undefined);
  await arena?.close();
});

/** Back in the overworld (a case may end in the Nether), the client there, before the next reset. */
async function home(): Promise<void> {
  if (!/nether/.test(String(arena.bot.game.dimension))) return;
  const o = arena.at(0, 0, 0);
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5}`);
  await eventually(() => /overworld/.test(String(arena.bot.game.dimension)), "back in the overworld", 20000);
  await sleep(2000);
}

/** The run's kit (12o's): iron armour and the golden helmet worn, an iron sword and pickaxe, 3 shields, 32 meals, blocks, 2 boats. */
async function runKit(): Promise<void> {
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("shield", 3);
  await h.give("cobblestone", 64);
  await h.give("cooked_beef", 32);
  await h.give("iron_pickaxe");
  await h.give("oak_boat", 2);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 8000);
}

/** A lit frame beside the bot (nether.itest's), the kit, and mc.enterPortal() into the Nether. */
async function intoNether(): Promise<void> {
  await home();
  await arena.reset();
  setEndRun(arena.bot, true);
  await h.fill(arena.at(3, 0, 3), arena.at(6, 4, 3), "obsidian");
  await h.fill(arena.at(4, 1, 3), arena.at(5, 3, 3), "air");
  await eventually(() => h.nameAt(arena.at(6, 4, 3)) === "obsidian" && h.nameAt(arena.at(4, 2, 3)) === "air", "the frame", 8000);
  await runKit();
  const lo = arena.at(4, 1, 3);
  const hi = arena.at(5, 3, 3);
  await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:nether_portal[axis=x]`);
  await eventually(() => h.nameAt(arena.at(4, 2, 3)) === "nether_portal", "the portal lit", 8000);
  const into = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
  assert.equal(into.status, "ok", JSON.stringify(into.error));
  assert.match(String(arena.bot.game.dimension), /nether/);
  await sleep(3000);
}

async function out(label: string): Promise<{ code?: string; message?: string; to?: string; status: string }> {
  const result = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 60000 });
  const value = result.value as { to?: { dimension: string } } | undefined;
  const seen = { status: result.status, code: result.error?.code, message: result.error?.message, to: value?.to?.dimension };
  console.log(`MEASURE ${label} tree=${TREE} status=${seen.status} code=${seen.code} to=${seen.to} dimension=${arena.bot.game.dimension} message=${JSON.stringify(seen.message ?? null)}`);
  return seen;
}

function wentOut(seen: { status: string; to?: string; message?: string }): void {
  assert.equal(seen.status, "ok", seen.message);
  assert.equal(seen.to, "overworld");
  assert.match(String(arena.bot.game.dimension), /overworld/);
}

test("refused: the kit and food fine, 0 rods and 0 pearls: missing_kit each time, the bot stays in the Nether", { skip: !want("refused"), timeout: 240_000 }, async () => {
  await intoNether();
  const first = await out("refused-1");
  if (TREE !== "fix") return wentOut(first);
  assert.equal(first.code, "missing_kit", first.message);
  assert.match(first.message ?? "", /^Not out of the Nether: its work is open \(blaze rods 0 of 7, ender pearls 0 of 14\) and the kit and food are fine \(32 meals\); the owner's rule: danger is no reason to leave the Nether/);
  assert.match(first.message ?? "", /Do instead: the rods: .*mc\.findFortress.*; the pearls: .*mc\.pearlHunt\(\)/);
  assert.match(first.message ?? "", /by the shield rule/);
  assert.match(String(arena.bot.game.dimension), /nether/, "still in the Nether");
  const second = await out("refused-2");
  assert.equal(second.code, "missing_kit", "each time, not once a visit");
  assert.match(String(arena.bot.game.dimension), /nether/);
});

test("food: the food cleared to 3 meals in the Nether: the trip made", { skip: !want("food"), timeout: 240_000 }, async () => {
  await intoNether();
  await arena.cmd("clear {bot} minecraft:cooked_beef");
  await h.give("cooked_beef", 3);
  await eventually(() => arena.bot.inventory.items().filter((i) => i.name === "cooked_beef").reduce((n, i) => n + i.count, 0) === 3, "3 meals", 8000);
  wentOut(await out("food"));
});

test("done: 7 blaze rods and 14 ender pearls carried: the trip made", { skip: !want("done"), timeout: 240_000 }, async () => {
  await intoNether();
  await h.give("blaze_rod", 7);
  await h.give("ender_pearl", 14);
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "ender_pearl" && i.count === 14), "the rods and pearls", 8000);
  wentOut(await out("done"));
});

test("short: pearl1, 7 blaze rods and 12 ender pearls (the least before it): refused, the words name the 2 pearls", { skip: !want("short"), timeout: 240_000 }, async () => {
  await intoNether();
  await h.give("blaze_rod", 7);
  await h.give("ender_pearl", 12);
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "ender_pearl" && i.count === 12), "the rods and pearls", 8000);
  const seen = await out("short");
  if (TREE !== "fix") return wentOut(seen);
  assert.equal(seen.code, "missing_kit", seen.message);
  assert.match(seen.message ?? "", /^Not out of the Nether: its work is open \(ender pearls 12 of 14\)/);
  assert.match(String(arena.bot.game.dimension), /nether/, "still in the Nether");
});

// ---- the walks (the coordinator's word: no walk through the portal while the refusal holds) ---------------------------

/** The Nether portal the bot came out of: its lowest cell (where the feet go). */
function portalCell(): { x: number; y: number; z: number } {
  const id = arena.bot.registry.blocksByName.nether_portal.id;
  const found = arena.bot.findBlock({ matching: id, maxDistance: 8 });
  assert.ok(found, "the arrival's portal beside the bot");
  let p = found.position;
  while (arena.bot.blockAt(p.offset(0, -1, 0))?.name === "nether_portal") p = p.offset(0, -1, 0);
  return { x: p.x + 0.5, y: p.y, z: p.z + 0.5 };
}

/** mc.goTo into the portal's cell (range 0, as 6a's and 7v's walk in), then 7 s in it: the program's end and the world. */
async function walkIn(label: string): Promise<{ status: string; code?: string; message?: string }> {
  const cell = portalCell();
  const walk = await arena.body.runProgram(`await mc.goTo(${JSON.stringify(cell)}, { range: 0 }); await mc.wait(7000); return mc.observe().dimension;`, { timeoutMs: 40000 });
  await eventually(() => /overworld/.test(String(arena.bot.game.dimension)), "out", 15000).catch(() => undefined);
  console.log(`MEASURE ${label} tree=${TREE} status=${walk.status} code=${walk.error?.code} value=${JSON.stringify(walk.value ?? null)} dimension=${arena.bot.game.dimension} message=${JSON.stringify(walk.error?.message?.slice(0, 160) ?? null)}`);
  return { status: walk.status, code: walk.error?.code, message: walk.error?.message };
}

test("walk: mc.goTo into the portal with the step open and the kit fine: refused, the bot stays in the Nether", { skip: !want("walk"), timeout: 240_000 }, async () => {
  await intoNether();
  const walk = await walkIn("walk");
  if (TREE !== "fix") {
    assert.match(String(arena.bot.game.dimension), /overworld/, "the line: the walk takes it through");
    return;
  }
  assert.equal(walk.code, "missing_kit", walk.message);
  assert.match(walk.message ?? "", /^Not out of the Nether: its work is open \(blaze rods 0 of 7, ender pearls 0 of 12\)/);
  assert.match(String(arena.bot.game.dimension), /nether/, "still in the Nether");
});

test("avoid: the walk itself (nav.ts goTo, no mc.goTo's word) into the portal's cell with the step open: no way in, still in the Nether", { skip: !want("avoid"), timeout: 240_000 }, async () => {
  await intoNether();
  const cell = portalCell();
  const ctx = arena.body.context(new AbortController().signal);
  let ended = "reached";
  try {
    await navGoTo(ctx, cell, { range: 0, timeoutMs: 15000, bridges: false, boat: false });
  } catch (error) {
    ended = error instanceof Error ? `${(error as { code?: string }).code ?? "error"}: ${error.message.slice(0, 100)}` : String(error);
  }
  const inside = arena.bot.blockAt(arena.bot.entity.position.floored())?.name === "nether_portal";
  await sleep(6000);
  console.log(`MEASURE avoid tree=${TREE} ended=${JSON.stringify(ended)} inside=${inside} dimension=${arena.bot.game.dimension}`);
  if (TREE !== "fix") {
    assert.match(String(arena.bot.game.dimension), /overworld/, "the line: the walk takes it through");
    return;
  }
  assert.equal(inside, false, "never in the portal");
  assert.match(String(arena.bot.game.dimension), /nether/, "still in the Nether");
});

test("walk-done: the same walk with 7 blaze rods and 14 ender pearls: through to the overworld", { skip: !want("walk-done"), timeout: 240_000 }, async () => {
  await intoNether();
  await h.give("blaze_rod", 7);
  await h.give("ender_pearl", 14);
  await eventually(() => arena.bot.inventory.items().some((i) => i.name === "ender_pearl" && i.count === 14), "the rods and pearls", 8000);
  await walkIn("walk-done");
  assert.match(String(arena.bot.game.dimension), /overworld/);
});

test("pushed: put into the portal with the step open and the kit fine, the reflexes on: stepped out, still in the Nether after 8 s", { skip: !want("pushed"), timeout: 240_000 }, async () => {
  await intoNether();
  const cell = portalCell();
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  try {
    await sleep(1500);
    await arena.cmd(`execute in minecraft:the_nether run tp {bot} ${cell.x} ${cell.y} ${cell.z}`);
    await sleep(8000);
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" && e.name === "out_of_portal" ? [e.detail.slice(0, 160)] : []));
  // old5: every event of the 8 s with the out_of_portal lines, for a red's reading.
  const all = arena.body.events.since(cursor).map((e) => `${e.type}${"name" in e ? ` ${String(e.name)}` : ""}: ${String("detail" in e ? e.detail : "").slice(0, 200)}`);
  console.log(`MEASURE pushed tree=${TREE} dimension=${arena.bot.game.dimension} out_of_portal=${JSON.stringify(lines)} events=${JSON.stringify(all)}`);
  if (TREE !== "fix") {
    assert.match(String(arena.bot.game.dimension), /overworld/, "the line: the portal takes it");
    return;
  }
  assert.match(String(arena.bot.game.dimension), /nether/, "still in the Nether");
  assert.ok(lines.some((l) => /^in a nether portal in the Nether with its work open and the kit and food fine \(13h\)/.test(l)), lines.join(" | "));
});
