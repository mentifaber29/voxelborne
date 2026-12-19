// 23b on z23d's place (docs/phases/23b.md): the end of the whole run z23d (series z23 on snap-bb0c2db4, test server 1,
// 2026-12-08, 408.1 min), no death: the bot kicked with "disconnect.timeout", the process's event loop held 32.8 s by
// mc.findStronghold. The model's goTo had tunnelled into the stronghold's start under the sea; the bot stood on its own
// cobblestone in the spiral's open middle at (-523.5, 47, -1562.0), the start's ceiling over the head at (-524, 49, -1563) with
// the sea floor's gravel on it at y 50 and the sea over that to y 62. The search chose the climb up through that brick, the
// pillar refused it ("gravel sits on it: dug from under it, it falls onto the head"), and the next passes chose it again: 2000
// passes in 32.6 s, no real wait in any.
// The place: fixtures/sites/23b-z23d-start (read offline from the run's world, copies of r.-2.-4.mca and r.-1.-4.mca: x -552..-498,
// y 28..63, z -1632..-1537, as the run left it: the start, the sea over it, and the portal room 52 south, whose frames' section
// within 48 made each of the run's passes cost 16 ms in framesSeen's look; a first box without it, to z -1592, gave passes of
// 0.1 ms and a line's hold of 0.3 s), laid where it lies on this test server's world (the tests' seed), a rim of stone round its
// sides and floor first so that the sea in it stays in it, a mark block at the rim's corner when laid; put back where it differs
// before each rep. Every cell of the box is set `strict` (no neighbour updates): the flooded cave south of the spiral's top stands
// in its doorway as generated (sources at z -1561 beside the doorway's air at z -1562, never updated in the run); a lay with
// updates (siteFixture.ts laySite, patchSite) let it run down the spiral (the first series' fix arm swam at y 43). In the vanilla
// profile, the reflexes on, the run's kit at 408.1 min (iron armour worn, the chestplate at 10 uses, a shield in the off hand,
// 14 eyes, 68 cobblestone and 27 netherrack), health 20, the run's night, the search's memory as the run had it (the lines
// crossed on (-528, -1568), 2 throws); the bot where the call began. Then the model's program as the run's model wrote it,
// `mc.findStronghold`, but with maxSeconds 20 (the line's hold ends by the call's own bound at 18.5 s, under the run's round cap of
// 2000 at about 30 s; a hold over 15 s may still be kicked by the server's keepalive, and the bot joins again for the next rep);
// calls until STRONGHOLD_23B_WATCH seconds (default 60), the bot in it by the owner's test, or a kick.
// STRONGHOLD_23B_CALL_S: the call's maxSeconds (default 20; the run's 540). STRONGHOLD_23B_LINE_MS: each step line held so
// long in its listener (default 0; the run's 12 ms a line, see LINE_MS): the run's hold and kick on the line arm.
// Arms (STRONGHOLD_23B_ARMS, default "line,fix"): line, strongholdLoopKnobs off (all three); noside, leaveColumn and tickAPass on,
// sideClimb off (the first fix of the round, before the owner's word of 2026-12-08); fix, on (all three).
// Parts (STRONGHOLD_23B_PARTS, default "site,side"): site, z23d's place as above; side, the owner's word of 2026-12-08 ("build up
// a little further over"): in the sky arena a shaft one wide 2 deep under a stronghold's floor of stone_bricks (9 by 9, its
// corridor 3 high over it, a ceiling of stone_bricks over that), gravel on the brick over the head, the stronghold's point
// preset there; the arms of STRONGHOLD_23B_SIDE_ARMS (default "noside,fix"); calls until in by the owner's test or WATCH: here
// on the floor's level with the feet's cell inside or a cell inside beside the feet (insideNear: the bot's own pillar block in
// the floor under the feet, as at z23d's start).
// Measured (one 23B line a rep): the longest hold of the event loop (lag.ts watchLoopLag, 50 ms ticks: the delay of a tick past
// its 50 ms), the holds over 1 s, a kick, the passes (the search's step lines) and the refused climbs, the climbs given up, the
// first second in it by the owner's test (strongholdInside.ts standKind on the feet's cell: its floor under, its ceiling over)
// and by the search's own (insideMs, insideNear), the gravel over the ceiling moved, its bricks broken, deaths, where the bot
// ended. Asserted: the fix holds the loop under 1 s, is not kicked and gets in by the owner's test; the line only printed.
// STRONGHOLD_23B_REPS (default 4), STRONGHOLD_23B_LOG=<file>: every line as it comes.
// Measured on test server 2 (docs/phases/23b.md, sections 4.2 and 4.3), 4 reps an arm: with the run's maxSeconds and line cost
// (STRONGHOLD_23B_CALL_S=540 STRONGHOLD_23B_LINE_MS=12) the line held the loop 33.3 to 33.4 s with the run's 2668 lines and was
// kicked ("Timed out" on the server) 4 of 4; the fix held it 15 to 28 ms, was in by the owner's test at 0.3 s and walked to the
// portal room's spawner. Without the line cost the line's calls held 0.5 s each (2000 passes at 0.2 ms), the fix 16 to 45 ms.
// Again after 23a's merge with the side climb on in the fix (section 4.2, series 4): the line 33.2 to 33.4 s, kicked 4 of 4; the
// fix 19 to 56 ms, its side climb finding no column ("1 north: mossy_stone_bricks at (-524, 49, -1564): gravel sits on it"),
// in at 0.3 to 0.5 s. The side part (section 4.3), 4 reps an arm: the fix 2 sideways east and 3 up, in at 5.6 to 5.9 s, the
// gravel kept, holds under 180 ms; noside given up and in by the dig-in beside it at 5.3 to 5.4 s.
// Run with: STRONGHOLD_23B_REPS=4 npm run test:file -- --keep src/body/stronghold23b.itest.ts (STRONGHOLD_23B_PARTS=site or side)
// 23b2 (docs/phases/23b2.md; 23b's open point 5): the arm noin is 23b's fix as merged (its three knobs on, insideFirst off: the
// first climb chosen at z23d's start, refused, a side look, given up); fix has insideFirst on too (no climb while insideNear finds
// a cell in it beside the feet: the map and the walk first). Counted besides: the first climbs chosen, the climbs held back so
// ("in the stronghold already"), the side looks (sideways and "no column beside"), and the cell the feet first stood in it on;
// the owner's test sampled every 50 ms (23b: 250). 23b2's line against fix: STRONGHOLD_23B_PARTS=site STRONGHOLD_23B_ARMS=noin,fix
// STRONGHOLD_23B_CALL_S=540 STRONGHOLD_23B_LINE_MS=12; the side part's neighbour: STRONGHOLD_23B_PARTS=side STRONGHOLD_23B_SIDE_ARMS=fix.
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { watchLoopLag } from "./lag";
import { OPEN, VANILLA, setPerception } from "./perception";
import { forgetStronghold, presetStrongholdPoint, strongholdLoopKnobs, strongholdTimes } from "./strongholdSearch";
import { forgetStrongholdSightings } from "./strongholdSight";
import { STRONGHOLD_BLOCKS } from "./strongholdPlan";
import { insideNear, standKind, type InsideCell } from "./strongholdInside";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readSite, siteCells } from "./testing/siteFixture";

const NAME = "Strong23bBot";
const SITE = readSite("23b-z23d-start");
const K = SITE.kept;
/** The lines' point in z23d (396.17 min: "the lines cross at (-528, -1568) (within 1.4)"), 2 throws. */
const CORNER = { x: -528, z: -1568 };
/** Where the call began (the early_gear reflex's end, 407.555 min): on its cobblestone (-524, 46, -1563), the feet's cell (-524, 47, -1563). */
const START = { x: -523.5, y: 47, z: -1562.5 };
/** The start's ceiling over the head, the gravel on it. */
const CAP = new Vec3(-524, 49, -1563);
const GRAVEL = new Vec3(-524, 50, -1563);
/** Over the sea, in spectator, while the place is put back. */
const PARK = { x: -524, y: 70, z: -1563 };
type ArmName = "line" | "noside" | "noin" | "fix";
const ARMS = (process.env.STRONGHOLD_23B_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as ArmName[];
const SIDE_ARMS = (process.env.STRONGHOLD_23B_SIDE_ARMS ?? "noside,fix").split(",").map((s) => s.trim()) as ArmName[];
const PARTS = (process.env.STRONGHOLD_23B_PARTS ?? "site,side").split(",").map((s) => s.trim());
const REPS = Number(process.env.STRONGHOLD_23B_REPS ?? 4);
const WATCH_S = Number(process.env.STRONGHOLD_23B_WATCH ?? 60);
const CALL_S = Number(process.env.STRONGHOLD_23B_CALL_S ?? 20);
/**
 * The run's cost of a step line, held in the listener as the run's trace writer held it (STRONGHOLD_23B_LINE_MS, default 0):
 * z23d's 2668 lines came 12 ms apart (32.6 s), whatever lay between two (a pass of its own or the same pass's climb), so the
 * cost was the line's, not the pass's: the runner writes each line synchronously (eval/trace.ts appendFileSync) and taps the
 * dashboard with it; the run played in the box (its memory under /tmp, its statistics under /home/node), its trace written
 * through the box's mount of runs/ (on this PC an append to a local file costs 0.1 ms). The drill's own passes cost 0.2 ms.
 */
const LINE_MS = Number(process.env.STRONGHOLD_23B_LINE_MS ?? 0);
/** z23d's time at the call (night_watch 16082 at its end, 408.10 min: 652 ticks after the call began). */
const NIGHT = 15430;

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
function say(line: string): void {
  console.log(line);
  if (process.env.STRONGHOLD_23B_LOG) fs.appendFileSync(process.env.STRONGHOLD_23B_LOG, `${new Date().toISOString().slice(11, 19)} ${line}\n`);
}

async function join(): Promise<void> {
  arena = await openArena(NAME);
  setPerception(arena.bot, VANILLA);
  arena.body.reflexes.start();
}

/** The bot still in the game (a kick of the line's rep ends it): else joined again. */
async function joined(): Promise<void> {
  const client = (arena.bot as unknown as { _client?: { ended?: boolean; socket?: { destroyed?: boolean } } })._client;
  if (arena.bot.entity && client && !client.ended && !client.socket?.destroyed) return;
  say("23B the bot is out of the game (kicked): joins again");
  try {
    arena.body.reflexes.stop();
    await arena.close();
  } catch {
    // gone already
  }
  await sleep(3000);
  await join();
}

before(async () => {
  await join();
});

/** An arm's knobs: line all off; noside the first fix (no side climb); noin 23b's fix (23b2's insideFirst off); fix all on. */
function armKnobs(which: ArmName): void {
  strongholdLoopKnobs.leaveColumn = which !== "line";
  strongholdLoopKnobs.tickAPass = which !== "line";
  strongholdLoopKnobs.sideClimb = which === "fix" || which === "noin";
  strongholdLoopKnobs.insideFirst = which === "fix";
}

after(async () => {
  armKnobs("fix");
  try {
    arena?.body.reflexes.stop();
    if (arena) setPerception(arena.bot, OPEN);
    await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
    await arena?.cmd(`execute in minecraft:overworld run forceload remove ${K.x0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.z1 + 1}`).catch(() => undefined);
    await arena?.reset().catch(() => undefined);
    await arena?.close();
  } catch {
    // the bot kicked at the end
  }
});

function worldCell(): InsideCell {
  return (x, y, z) => {
    const b = arena.bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, open: b.boundingBox === "empty" } : null;
  };
}

/**
 * The box laid as siteFixture.ts laySite lays it (the commonest solid in slices along x, then the rest in runs bottom up, liquids
 * last), every command `strict`: no neighbour updates, so the generated water that stands beside air stays as it stood.
 */
async function layStrict(): Promise<number> {
  const count = new Map<number, number>();
  for (const [, , runs] of SITE.rows) for (const [, length, i] of runs) count.set(i, (count.get(i) ?? 0) + length);
  const base = SITE.palette[[...count.entries()].filter(([i]) => !/air|lava|water/.test(SITE.palette[i])).sort((a, b) => b[1] - a[1])[0][0]];
  let n = 0;
  for (let x = K.x0; x <= K.x1; x++) {
    await ow(`fill ${x} ${K.y0} ${K.z0} ${x} ${K.y1} ${K.z1} ${base} strict`);
    n++;
  }
  const liquids: string[] = [];
  for (const [y, z, runs] of SITE.rows) {
    for (const [dx, length, i] of runs) {
      const state = SITE.palette[i];
      if (state === base) continue;
      const x = K.x0 + dx;
      const cmd = length === 1 ? `setblock ${x} ${y} ${z} ${state} strict` : `fill ${x} ${y} ${z} ${x + length - 1} ${y} ${z} ${state} strict`;
      if (/minecraft:(lava|water)/.test(state)) liquids.push(cmd);
      else {
        await ow(cmd);
        n++;
      }
    }
  }
  for (const cmd of liquids) {
    await ow(cmd);
    n++;
  }
  return n;
}

/** The cells the client sees otherwise than the box has them, set again `strict`, bottom up, liquids last; rounds until none. */
async function patchStrict(): Promise<number[]> {
  const name = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
  const cells = siteCells(SITE).sort((a, b) => Number(/water|lava/.test(a.state)) - Number(/water|lava/.test(b.state)) || a.p.y - b.p.y);
  const set: number[] = [];
  for (let round = 0; round < 4; round++) {
    let n = 0;
    for (const { p, state } of cells) {
      const b = arena.bot.blockAt(p);
      if (!b || b.name === name(state)) continue;
      await ow(`setblock ${p.x} ${p.y} ${p.z} ${state} strict`);
      n++;
    }
    set.push(n);
    if (n === 0) break;
    await sleep(2500);
  }
  return set;
}

/** The place where it lies: once on this server a rim of stone and the box (layStrict); then put back where it differs (patchStrict). */
async function placed(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("gamemode spectator {bot}");
  await ow(`forceload add ${K.x0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.z1 + 1}`);
  await ow(`tp {bot} ${PARK.x} ${PARK.y} ${PARK.z}`);
  await eventually(() => [K.x0, K.x1].every((x) => [K.z0, K.z1].every((z) => bot.blockAt(new Vec3(x, 40, z)) !== null)), "the box's corners loaded in the client", 120_000);
  await sleep(3000);
  const MARK = new Vec3(K.x0 - 1, K.y0 - 1, K.z0 - 1);
  const marks: Array<[Vec3, string]> = [[GRAVEL, "gravel"], [CAP, "stone_bricks"], [new Vec3(-524, 46, -1563), "cobblestone"], [new Vec3(-523, 42, -1563), "smooth_stone_slab"], [new Vec3(-524, 40, -1618), "end_portal_frame"], [MARK, "emerald_block"]];
  const laidBefore = marks.every(([p, n]) => bot.blockAt(p)?.name === n);
  if (!laidBefore) {
    const t = Date.now();
    for (const [x0, z0, x1, z1] of [[K.x0 - 1, K.z0 - 1, K.x1 + 1, K.z0 - 1], [K.x0 - 1, K.z1 + 1, K.x1 + 1, K.z1 + 1], [K.x0 - 1, K.z0 - 1, K.x0 - 1, K.z1 + 1], [K.x1 + 1, K.z0 - 1, K.x1 + 1, K.z1 + 1]]) {
      await ow(`fill ${x0} ${K.y0 - 1} ${z0} ${x1} ${K.y1} ${z1} minecraft:stone`);
    }
    await ow(`fill ${K.x0 - 1} ${K.y0 - 1} ${K.z0 - 1} ${K.x1 + 1} ${K.y0 - 1} ${K.z1 + 1} minecraft:stone`);
    const n = await layStrict();
    await ow(`setblock ${MARK.x} ${MARK.y} ${MARK.z} minecraft:emerald_block`);
    say(`23B the place laid where it lies: a rim of stone, then ${n} commands, ${r1((Date.now() - t) / 1000)} s`);
    await sleep(5000);
  }
  const set = await patchStrict();
  say(`23B the place put back: ${set.join(", ")} cells set in the rounds; the cap ${bot.blockAt(CAP)?.name}, over it ${bot.blockAt(GRAVEL)?.name}, the feet's floor ${bot.blockAt(new Vec3(-524, 46, -1563))?.name}`);
  await ow(`kill @e[type=!minecraft:player,x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 6},dz=${K.z1 - K.z0}]`);
}

/** z23d's kit at 408.1 min (its state record), worn as there; health 20. */
async function kit(): Promise<void> {
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  const items: Array<[string, number]> = [
    ["iron_pickaxe[damage=180]", 1], ["stone_pickaxe[damage=127]", 1], ["stone_pickaxe", 1], ["iron_sword[damage=141]", 1], ["cobblestone", 68], ["netherrack", 27],
    ["cooked_porkchop", 14], ["cooked_beef", 9], ["ender_eye", 14], ["coal", 16], ["feather", 16], ["acacia_log", 8], ["arrow", 8], ["bow", 1], ["sand", 7], ["acacia_planks", 6],
    ["diorite", 6], ["iron_ingot", 3], ["oak_door", 3], ["shield", 1], ["shield[damage=217]", 1], ["stick", 1], ["gold_nugget", 2], ["iron_leggings[damage=181]", 1], ["leather", 2],
    ["stone_bricks", 2], ["acacia_boat", 1], ["crafting_table", 1], ["furnace", 1], ["golden_helmet", 1], ["oak_boat", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet[damage=36]");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate[damage=230]");
  await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings[damage=49]");
  await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots[damage=68]");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await ow(`time set ${NIGHT}`);
  await eventually(() => inventoryCount(arena.bot, "ender_eye") === 14 && inventoryCount(arena.bot, "cobblestone") === 68, "the kit", 15000);
}

interface Rep {
  arm: string;
  rep: number;
  calls: number;
  seconds: number;
  maxHoldMs: number;
  holdsOver1s: number;
  kicked: string | null;
  passes: number;
  refused: number;
  givenUp: number;
  sideways: number;
  noSide: number;
  /** 23b2: first climbs chosen ("... over the head at ...: up into the stronghold through it"), and held back for the bot in already. */
  chosen: number;
  heldBack: number;
  /** 23b2: the feet's cell when first in it by the owner's test. */
  firstIn: string | null;
  ownerInS: number | null;
  searchInS: number | null;
  gravelMoved: boolean;
  bricks: number;
  deaths: number;
  end: string;
  why: string;
}

async function oneRep(which: ArmName, rep: number): Promise<Rep> {
  await joined();
  await placed();
  const bot = arena.bot;
  await arena.cmd("gamemode survival {bot}");
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z}`);
  await eventually(() => Math.hypot(bot.entity.position.x - START.x, bot.entity.position.z - START.z) < 0.6 && Math.abs(bot.entity.position.y - START.y) < 0.2 && bot.entity.onGround, "on its cobblestone in the spiral's middle", 20000);
  await kit();
  bot.pathfinder?.setGoal(null);
  bot.clearControlStates();
  await sleep(1500);
  armKnobs(which);
  forgetStronghold(bot);
  forgetStrongholdSightings(bot);
  presetStrongholdPoint(bot, CORNER, "the lines", 2);
  const p0 = bot.entity.position;
  say(`23B rep ${rep} ${which}: at (${r1(p0.x)}, ${r1(p0.y)}, ${r1(p0.z)}); over the head ${bot.blockAt(CAP)?.name}, over that ${bot.blockAt(GRAVEL)?.name}; the owner's test ${standKind(worldCell(), -524, 47, -1563)}, beside the feet ${JSON.stringify(insideNear(worldCell(), { x: -524, y: 47, z: -1563 }))}`);
  return measured(which, rep, GRAVEL, (f) => standKind(worldCell(), f.x, f.y, f.z) === "inside");
}

/**
 * The side part (the owner's word of 2026-12-08): in the sky arena, a shaft one wide 2 deep under a stronghold's floor (stone_bricks
 * at y 2 over a stone mass at y 0 and 1, 9 by 9), its corridor 3 high over it under a ceiling of stone_bricks, gravel on the brick
 * over the head; the bot in the shaft with a kit of its own, the stronghold's point preset there.
 */
async function oneSideRep(which: ArmName, rep: number): Promise<Rep> {
  await joined();
  await arena.reset();
  const bot = arena.bot;
  const a = (dx: number, dy: number, dz: number): string => {
    const q = arena.at(dx, dy, dz);
    return `${q.x} ${q.y} ${q.z}`;
  };
  // The stone mass round the shaft (in four pieces, none in the bot's cells), the floor, the corridor, the ceiling, the gravel.
  for (const [x0, z0, x1, z1] of [[-4, -4, 4, -1], [-4, 1, 4, 4], [-4, 0, -1, 0], [1, 0, 4, 0]]) await ow(`fill ${a(x0, 0, z0)} ${a(x1, 1, z1)} minecraft:stone`);
  await ow(`fill ${a(-4, 2, -4)} ${a(4, 2, 4)} minecraft:stone_bricks`);
  await ow(`fill ${a(-4, 6, -4)} ${a(4, 6, 4)} minecraft:stone_bricks`);
  await ow(`setblock ${a(0, 3, 0)} minecraft:gravel`);
  const gravel = new Vec3(arena.at(0, 3, 0).x, arena.at(0, 3, 0).y, arena.at(0, 3, 0).z);
  const cap = gravel.offset(0, -1, 0);
  await eventually(() => bot.blockAt(gravel)?.name === "gravel" && bot.blockAt(cap)?.name === "stone_bricks" && bot.blockAt(cap.offset(1, -1, 0))?.name === "stone", "the side part's blocks in the client", 15000);
  for (const [item, n] of [["iron_pickaxe", 1], ["stone_pickaxe", 1], ["iron_sword", 1], ["cobblestone", 64], ["cooked_beef", 16], ["ender_eye", 12], ["shield", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => inventoryCount(bot, "cobblestone") === 64 && inventoryCount(bot, "ender_eye") === 12, "the side part's kit", 15000);
  bot.pathfinder?.setGoal(null);
  bot.clearControlStates();
  await sleep(1000);
  armKnobs(which);
  forgetStronghold(bot);
  forgetStrongholdSightings(bot);
  presetStrongholdPoint(bot, { x: arena.origin.x, z: arena.origin.z }, "the lines", 2);
  const p0 = bot.entity.position;
  say(`23B side rep ${rep} ${which}: at (${r1(p0.x)}, ${r1(p0.y)}, ${r1(p0.z)}); over the head ${bot.blockAt(cap)?.name}, over that ${bot.blockAt(gravel)?.name}; the owner's test ${standKind(worldCell(), Math.floor(p0.x), Math.floor(p0.y + 0.01), Math.floor(p0.z))}`);
  const floor = gravel.y;
  return measured(which, rep, gravel, (f) => f.y >= floor && (standKind(worldCell(), f.x, f.y, f.z) === "inside" || insideNear(worldCell(), f) !== null));
}

/** One rep's calls of the model's program and its meters, from where the bot stands now. */
async function measured(which: ArmName, rep: number, gravelAt: Vec3, inside: (feet: { x: number; y: number; z: number }) => boolean): Promise<Rep> {
  const bot = arena.bot;
  // The meters.
  let maxHoldMs = 0;
  let holdsOver1s = 0;
  const stopLag = watchLoopLag(
    (lag) => {
      maxHoldMs = Math.max(maxHoldMs, lag.ms);
      if (lag.ms > 1000) holdsOver1s++;
    },
    () => undefined,
    0
  );
  // Set from the bot's events and the sampler (a holder: the loop below reads them after its awaits).
  const seen: { kicked: string | null; ownerInMs: number | null; firstIn: string | null } = { kicked: null, ownerInMs: null, firstIn: null };
  const onKick = (reason: unknown): void => void (seen.kicked = typeof reason === "string" ? reason.slice(0, 200) : JSON.stringify(reason).slice(0, 200));
  const onEnd = (why: unknown): void => void (seen.kicked ??= `end: ${String(why).slice(0, 120)}`);
  bot.on("kicked", onKick);
  bot.on("end", onEnd);
  let passes = 0;
  let refused = 0;
  let givenUp = 0;
  let sideways = 0;
  let noSide = 0;
  let chosen = 0;
  let heldBack = 0;
  const shown = new Map<string, number>();
  const onStep = (line: string): void => {
    passes++;
    if (LINE_MS > 0) {
      const until = performance.now() + LINE_MS;
      while (performance.now() < until);
    }
    if (/stops the pillar/.test(line)) refused++;
    if (/given up \(/.test(line)) givenUp++;
    if (/ sideways .* up into the stronghold there/.test(line)) sideways++;
    if (/no column beside it/.test(line)) noSide++;
    if (/over the head at .*: up into the stronghold through it$/.test(line)) chosen++;
    if (/in the stronghold already .*no climb through it/.test(line)) heldBack++;
    const n = (shown.get(line) ?? 0) + 1;
    shown.set(line, n);
    if (n <= 2) {
      const p = bot.entity.position;
      say(`23B     step at (${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}): ${line.slice(0, 260)}`);
    }
  };
  bot.on("stronghold_search" as never, onStep as never);
  let gravelMoved = false;
  let bricks = 0;
  const onBlock = (old: { name?: string; position?: Vec3 } | null, now: { name?: string } | null): void => {
    if (!old?.position || !old.name) return;
    if (old.position.equals(gravelAt) && old.name === "gravel" && now?.name !== "gravel") gravelMoved = true;
    if (STRONGHOLD_BLOCKS.has(old.name) && !/door|bars|frame/.test(old.name) && (now?.name === "air" || now?.name === "cave_air")) bricks++;
  };
  bot.on("blockUpdate", onBlock as never);
  let deaths = 0;
  const onDeath = (): void => void deaths++;
  bot.on("death", onDeath);
  const t0 = Date.now();
  // 23b2: every 50 ms (23b: 250), the feet's cell kept when first in.
  const owner = setInterval(() => {
    try {
      const p = bot.entity.position;
      const f = { x: Math.floor(p.x), y: Math.floor(p.y + 0.01), z: Math.floor(p.z) };
      if (seen.ownerInMs === null && inside(f)) {
        seen.ownerInMs = Date.now() - t0;
        seen.firstIn = `(${f.x}, ${f.y}, ${f.z})`;
      }
    } catch {
      // the bot gone
    }
  }, 50);
  let calls = 0;
  let why = "";
  try {
    while (Date.now() - t0 < WATCH_S * 1000 && seen.kicked === null && seen.ownerInMs === null) {
      calls++;
      const r = await arena.body.runProgram(`const r = await mc.findStronghold({ maxSeconds: ${CALL_S} }); return { r, position: mc.observe().position };`, { timeoutMs: (CALL_S + 60) * 1000, standstill: true });
      const v = (r.value as { r?: { stage?: string; stoppedBecause?: string; seconds?: number } } | undefined)?.r;
      why = `${r.status}${v?.stage ? ` stage ${v.stage}, ${v.seconds} s${v.stoppedBecause ? `, ${v.stoppedBecause.slice(0, 160)}` : ""}` : `: ${String(r.error?.message ?? "").slice(0, 160)}`}`;
      say(`23B   call ${calls} ${which}: ${why}; the program ${r1(r.durationMs / 1000)} s; the longest hold so far ${maxHoldMs} ms${seen.kicked ? `; KICKED ${seen.kicked}` : ""}`);
      await sleep(500);
      if (r.status !== "ok") break;
    }
  } finally {
    clearInterval(owner);
    stopLag();
    bot.removeListener("stronghold_search" as never, onStep as never);
    bot.removeListener("blockUpdate", onBlock as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("kicked", onKick);
    bot.removeListener("end", onEnd);
  }
  await sleep(1000);
  const times = strongholdTimes(bot);
  const p = bot.entity?.position;
  const end = p ? `(${r1(p.x)}, ${r1(p.y)}, ${r1(p.z)}) ${standKind(worldCell(), Math.floor(p.x), Math.floor(p.y + 0.01), Math.floor(p.z))}` : "gone";
  return {
    arm: which,
    rep,
    calls,
    seconds: r1((Date.now() - t0) / 1000),
    maxHoldMs,
    holdsOver1s,
    kicked: seen.kicked,
    passes,
    refused,
    givenUp,
    sideways,
    noSide,
    chosen,
    heldBack,
    firstIn: seen.firstIn,
    ownerInS: seen.ownerInMs === null ? null : r1(seen.ownerInMs / 1000),
    searchInS: times?.insideMs !== undefined ? r1(times.insideMs / 1000) : null,
    gravelMoved,
    bricks,
    deaths,
    end,
    why
  };
}

function report(label: string, r: Rep): void {
  say(
    `23B ${label} ${r.arm} rep ${r.rep}: longest hold ${r.maxHoldMs} ms (${r.holdsOver1s} over 1 s); ${r.kicked ? `KICKED (${r.kicked})` : "not kicked"}; ${r.calls} calls in ${r.seconds} s; ` +
      `${r.passes} step lines, ${r.refused} refused climbs, ${r.givenUp} given up, ${r.sideways} sideways, ${r.noSide} with no column beside; ` +
      `${r.chosen} first climbs chosen, ${r.heldBack} held back (in already), ${r.sideways + r.noSide} side looks, ${r.sideways} columns dug; ` +
      `in it by the owner's test at ${r.ownerInS ?? "-"} s on ${r.firstIn ?? "-"} (the search's ${r.searchInS ?? "-"} s); ` +
      `gravel ${r.gravelMoved ? "MOVED" : "kept"}; its bricks broken ${r.bricks}; deaths ${r.deaths}; at the end ${r.end}; ${r.why.slice(0, 200)}`
  );
}

describe("23b: z23d's start under the sea, the climb through its ceiling with gravel on it", { timeout: 3 * 60 * 60 * 1000 }, () => {
  test("line against fix: the event loop's hold, the kick, the way in", { skip: !PARTS.includes("site") }, async () => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      for (const which of ARMS) {
        const r = await oneRep(which, rep);
        report("rep", r);
        reps.push(r);
      }
    }
    for (const r of reps) report("summary", r);
    for (const r of reps.filter((x) => x.arm === "fix")) {
      assert.ok(r.maxHoldMs < 1000, `the fix held the loop ${r.maxHoldMs} ms`);
      assert.equal(r.kicked, null);
      assert.ok(r.ownerInS !== null, "the fix got in by the owner's test");
      assert.equal(r.gravelMoved, false);
      assert.equal(r.deaths, 0);
      // 23b2: in already by the owner's test at the start: no first climb chosen, none refused, no side look.
      assert.ok(r.heldBack >= 1, "the fix held the first climb back");
      assert.equal(r.chosen, 0);
      assert.equal(r.refused, 0);
      assert.equal(r.sideways + r.noSide, 0);
    }
  });

  test("the owner's word: refused for the gravel on its block, the climb goes sideways and up there", { skip: !PARTS.includes("side") }, async () => {
    const reps: Rep[] = [];
    for (let rep = 1; rep <= REPS; rep++) {
      for (const which of SIDE_ARMS) {
        const r = await oneSideRep(which, rep);
        report("side rep", r);
        reps.push(r);
      }
    }
    for (const r of reps) report("side summary", r);
    for (const r of reps.filter((x) => x.arm === "fix")) {
      assert.ok(r.maxHoldMs < 1000, `the fix held the loop ${r.maxHoldMs} ms`);
      assert.equal(r.kicked, null);
      assert.ok(r.sideways >= 1, "the fix went sideways");
      assert.equal(r.heldBack, 0, "23b2: under the floor none is in it: the climb as before");
      assert.ok(r.ownerInS !== null, "the fix got in by the owner's test");
      assert.equal(r.gravelMoved, false);
      assert.equal(r.deaths, 0);
    }
  });
});
