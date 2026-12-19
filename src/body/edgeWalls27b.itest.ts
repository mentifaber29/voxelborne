// Round 27b on the server (walls.ts edgeHelperOf, edgeWallKnobs; docs/phases/27b.md): z27a (2026-12-12, 176.7 min, "doomed to fall
// by Wither Skeleton" in a Nether fortress). Three wither skeletons and a blaze, the group's flight ran west along a broken bridge to
// its end and down into a notch one under its floor; no way on, the walls where it stood: "east 1 to place, west 2 to place, south
// over a drop, north 1 to place" (the south side over the chasm counted as a wall: 7d's and wall3's rule). Four blocks, then the
// roof's jump; at its top a wither skeleton on the bridge's floor at the north-east diagonal struck (shield down for the jump) and its
// knock carried the body south out over the open side: 27 down. The owner (2026-12-12): such a side is no wall; the bot sneaks out
// over the edge, sets a helper block under its feet there, steps back and sets the two blocks on it.
//
// The drill, in the open air west of the arena (as knockEdge10v's places): z27a's notch, its cells relative to the bot's cell (feet
// 0): the bridge's floor blocks at y 0 for z -4..-1 (x -1..14; its top the skeletons' floor, one over the bot's feet), the notch's
// row z 0 with its floor at y -1 (x -1..14), the feet's level open at x -1..3 and a block from x 4, the bridge's side at the head's
// level from x 1 (the run's east head cell); south of the row (z 1 on) nothing down to stone 26 under the feet (deadly, as the
// run's 27); barriers round the place. The kit of z27a's death (a golden helmet, a diamond chestplate and boots, iron leggings, a
// shield in the off hand, a diamond sword, a diamond pickaxe, 55 netherrack, 8 porkchops), health 20, easy, vanilla perception.
// Wither skeletons with their AI (EDGE27B_MOBS, a comma list of counts by rep, default "1,2,3": 0 to 3; 0 times the edge step alone) summoned on the bridge 8 north
// of the bot, the walls begun once one is coming (within EDGE27B_COMING across, default 6: its first blow about 1.2 s later, as the
// run's 1.5 s after its plan; 7.8: as soon as one walks, about 2.5 s); the walls as the group's flight's no-way end calls them
// (reflexes.ts noWayEnd: bunker with wallsFirst, and endWhenShut with wall3's drops on) as the reaction's body, where the bot stands:
// the run's flight ended in the notch. (A first form ran the flight itself, fleeGroupForTests: its reading took the dead end of the
// bridge's cells behind the bot and walled in on the bridge's floor over the notch, not the run's place.) Then the reflexes on,
// EDGE27B_MS (default 30 s) watched.
// Arms (EDGE27B_ARMS, default "line,fix"): "line", edgeWallKnobs.helper off (the side over a drop counted as a wall); "fix", the
// round's (the helper under the edge, leaning out, then the two on it, after the other sides: edgeWallKnobs.order "last"); "turn"
// and "first", that side at its turn in the walls' order or before the others. EDGE27B_REPS reps an arm (default 3), EDGE27B_LOG a file.
// Measured per rep (one MEASURE line): alive, the falls (4 or more), the lowest health, the wall cells standing at the walls' end
// (of 8) and the south side's three (the helper, its feet and head), the time to walled in (every side closed, or over a drop where
// the plan counts it so), the edge step (the time the body leaned out over the south edge, sneaking, and the blows in it; the
// walls' own words with the step's seconds), the skeletons' blows (shield up or down), the walls' words.
// Nothing is asserted unless EDGE27B_ASSERT=1 ("fix": alive, no fall): at the run's timing neither arm keeps the bot alive (the
// record's table).
// Run: npm run test:file -- --keep src/body/edgeWalls27b.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { recordFalls, type FallRecord } from "./fallLog";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import { setWallDrops, wallDropKnobs } from "./wallHold";
import { edgeWallKnobs } from "./walls";
import { forgetHeldWalls } from "./wallsBeside";

const ARMS = (process.env.EDGE27B_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "fix" || s === "first" || s === "turn");
const REPS = Math.max(1, Number(process.env.EDGE27B_REPS ?? 3));
const MOBS = (process.env.EDGE27B_MOBS ?? "1,2,3").split(",").map((s) => (Number.isFinite(Number(s)) ? Math.max(0, Math.min(3, Number(s))) : 1));
const WATCH_MS = Number(process.env.EDGE27B_MS ?? 30_000);
const LOG = process.env.EDGE27B_LOG ?? "";
const CHECK = process.env.EDGE27B_ASSERT === "1";
const TAG = "e27b";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const falls: FallRecord[] = [];
let logFile = "";
const log = (line: string): void => {
  if (logFile) fs.appendFileSync(logFile, `${line}\n`);
};
const knobsWere = { ...edgeWallKnobs };

/** The bot's cell: the notch, 60 west and 60 south of the arena, 30 up. */
const site = (): Vec3Like => ({ x: arena.origin.x - 60, y: arena.origin.y + 30, z: arena.origin.z + 60 });
const rel = (dx: number, dy: number, dz = 0): Vec3Like => {
  const s = site();
  return { x: s.x + dx, y: s.y + dy, z: s.z + dz };
};

before(async () => {
  arena = await openArena("Edge27b");
  setPerception(arena.bot, VANILLA);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  if (LOG) {
    logFile = LOG;
    fs.appendFileSync(logFile, "");
  }
});

after(async () => {
  Object.assign(edgeWallKnobs, knobsWere);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  const s = arena ? site() : null;
  if (s) {
    await h.run(`kill @e[type=!minecraft:player,x=${s.x - 9},y=${s.y - 30},z=${s.z - 13},dx=27,dy=38,dz=22]`).catch(() => undefined);
    await h.run(`forceload remove ${s.x - 9} ${s.z - 13} ${s.x + 17} ${s.z + 9}`).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** z27a's notch at the bridge's broken end, the chasm south of it, barriers round. */
async function place(): Promise<void> {
  const s = site();
  await h.run(`forceload add ${s.x - 9} ${s.z - 13} ${s.x + 17} ${s.z + 9}`);
  await h.run(`kill @e[type=!minecraft:player,x=${s.x - 9},y=${s.y - 30},z=${s.z - 13},dx=27,dy=38,dz=22]`);
  await h.run(`kill @e[type=minecraft:wither_skeleton,tag=${TAG}]`);
  await h.fill(rel(-8, -28, -12), rel(16, -14, 8), "air");
  await h.fill(rel(-8, -13, -12), rel(16, 6, 8), "air");
  // The chasm's floor, 26 under the feet, and the barriers round the place.
  await h.fill(rel(-8, -27, -12), rel(16, -27, 8), "stone");
  await h.fill(rel(-8, -26, -12), rel(16, 5, -12), "barrier");
  await h.fill(rel(-8, -26, 8), rel(16, 5, 8), "barrier");
  await h.fill(rel(-8, -26, -12), rel(-8, 5, 8), "barrier");
  await h.fill(rel(16, -26, -12), rel(16, 5, 8), "barrier");
  // The bridge: its floor blocks at y 0 (feet 1 on it), z -9..-1 (the run's was three rows: nine here, so that the skeletons come
  // from 8 off with the bot in sight), from its broken west end at x -1.
  await h.fill(rel(-1, -2, -9), rel(14, 0, -1), "nether_bricks");
  // The notch's row (z 0): its floor at y -1; the feet's level open at x -1..3, a block from x 4; the bridge's side at the head's
  // level from x 1 (the run's east head cell).
  await h.fill(rel(-1, -2, 0), rel(14, -1, 0), "nether_bricks");
  await h.fill(rel(4, 0, 0), rel(14, 0, 0), "nether_bricks");
  await h.fill(rel(1, 1, 0), rel(14, 1, 0), "nether_bricks");
  await eventually(
    () => h.nameAt(rel(0, -1, 0)) === "nether_bricks" && h.nameAt(rel(0, 0, -1)) === "nether_bricks" && h.nameAt(rel(1, 1, 0)) === "nether_bricks" && h.nameAt(rel(0, -1, 1)) === "air" && h.nameAt(rel(0, -27, 1)) === "stone",
    "the notch at the client",
    20_000
  );
}

/** z27a's kit at the death. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "diamond_chestplate"], ["legs", "iron_leggings"], ["feet", "diamond_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:diamond_sword");
  await arena.cmd("item replace entity {bot} hotbar.1 with minecraft:diamond_pickaxe");
  await arena.cmd("item replace entity {bot} hotbar.7 with minecraft:netherrack 55");
  await arena.cmd("item replace entity {bot} hotbar.5 with minecraft:cooked_porkchop 8");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "netherrack" && i.count >= 55), "the kit", 10_000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

async function skeleton(dx: number, dz: number, name: string): Promise<void> {
  const p = rel(dx, 1, dz);
  const out = await summonArmed(h.run, `summon minecraft:wither_skeleton ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}","${TAG}${name}"],equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

/**
 * The skeletons' places on the bridge north of the notch, 8 off, each with the bot's eyes in sight over the bridge's floor (the run's
 * nearest was 4.4 at the flight's start, at the north-east diagonal one up at the walls' jump). Earlier forms east of the notch (5 to
 * 9 off, then 2.9) had the bridge's side between their eyes and the bot's: they never took it as their target and never struck (0
 * blows in five reps).
 */
const SKELETONS: Array<[number, number]> = [
  [1, -8],
  [0, -8],
  [2, -8]
];
/**
 * The walls begin once one has come this near (across, from the cell's middle): on its way, about two seconds from striking, as the
 * run's walls began before the knocker was at hand (its four blocks in 1.2 s, the blow 1.5 s after the plan). Forms that began them
 * with one within 2 or 3 had the bot struck before its first or second block with the shield down and knocked out over the south
 * side within 2.5 s in 9 of 12 reps, both arms alike (the walls' order is east, west, south, north: the side toward them last).
 */
const COMING = Number(process.env.EDGE27B_COMING ?? 6);

for (const arm of ARMS) {
  for (let rep = 1; rep <= REPS; rep++) {
    const mobs = MOBS[(rep - 1) % MOBS.length];
    test(`27b ${arm} rep ${rep}: walled in at z27a's notch over a deep drop, ${mobs} wither skeleton${mobs === 1 ? "" : "s"} coming along the bridge`, { timeout: WATCH_MS + 180_000 }, async () => {
      const bot = arena.bot;
      const { bunker, wallPlanOf } = await import("./reflexes");
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      setReacting(bot, null);
      bot.clearControlStates();
      if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20_000);
      forgetHeldWalls(bot);
      setWallDrops(bot, null);
      walledCells(bot).length = 0;
      placedBlocks(bot).length = 0;
      forgetCaution(bot);
      Object.assign(edgeWallKnobs, { helper: arm !== "line", order: arm === "first" || arm === "turn" ? arm : "last" });
      deaths = 0;
      falls.length = 0;
      await arena.reset();
      await place();
      await kit();
      const start = rel(0, 0, 0);
      await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 90 0`);
      await eventually(() => bot.entity.position.distanceTo(new Vec3(start.x + 0.5, start.y, start.z + 0.5)) < 0.3 && bot.entity.onGround, "the bot in the notch", 10_000);
      await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
      await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
      await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
      await arena.cmd("effect clear {bot}");
      for (let i = 0; i < mobs; i++) await skeleton(SKELETONS[i][0], SKELETONS[i][1], `${i}`);
      await eventually(() => Object.values(bot.entities).filter((e) => e.name === "wither_skeleton").length >= mobs, "the skeletons", 8000);
      // The walls begin once one is coming (COMING): a skeleton that has not taken the bot as its target before the walls stand never
      // comes (a first form began at once: the walls blocked its sight within a second, 0 blows in three reps).
      const middle = new Vec3(start.x + 0.5, start.y, start.z + 0.5);
      const atHand = (): boolean => Object.values(bot.entities).some((e) => e.name === "wither_skeleton" && !!e.position && Math.hypot(e.position.x - middle.x, e.position.z - middle.z) <= COMING);
      await eventually(atHand, "a wither skeleton coming", 12_000).catch(() => undefined);
      const handAtStart = atHand();

      const t0 = Date.now();
      const sec = (): number => (Date.now() - t0) / 1000;
      const where = (): string => fmt(bot.entity.position);
      const cell = new Vec3(start.x, start.y, start.z);
      const solid = (p: P): boolean => bot.blockAt(new Vec3(p.x, p.y, p.z))?.boundingBox === "block";
      const wallCells = (): P[] =>
        [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ].flatMap(([dx, dz]) => [0, 1].map((dy) => ({ x: cell.x + dx, y: cell.y + dy, z: cell.z + dz })));
      const southCells: P[] = [-1, 0, 1].map((dy) => ({ x: cell.x, y: cell.y + dy, z: cell.z + 1 }));
      const standing = (): number => wallCells().filter(solid).length;
      const doing = (): string => arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-");
      const started: string[] = [];
      const ended: string[] = [];
      const walls: string[] = [];
      let lowest = bot.health;
      let blowsUp = 0;
      let blowsDown = 0;
      let shutAt: number | null = null;
      let allEightAt: number | null = null;
      let leanMs = 0;
      let leanFrom: number | null = null;
      let leans = 0;
      let leanBlows = 0;
      let maxOut = 0;
      const onStart = (d: { name: string; why: string }): void => {
        started.push(`${sec().toFixed(1)} ${d.name}: ${d.why.slice(0, 100)}`);
        log(`${sec().toFixed(2)} START ${d.name} at ${where()} h${r1(bot.health)}: ${d.why}`);
      };
      const onEnd = (d: { name: string; outcome?: string }): void => {
        const text = String(d.outcome ?? "");
        ended.push(`${sec().toFixed(1)} ${d.name}: ${text.slice(0, 300)}`);
        log(`${sec().toFixed(2)} END ${d.name} at ${where()} h${r1(bot.health)}: ${text}`);
      };
      const onWalls = (what: unknown): void => {
        walls.push(`${sec().toFixed(1)} ${String(what)}`);
        log(`${sec().toFixed(2)} WALLS ${String(what)}`);
      };
      const onHealth = (): void => {
        if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      };
      const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
        if (p.entityId !== bot.entity?.id) return;
        const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
        if (cause?.name !== "wither_skeleton") return;
        if (bot.usingHeldItem) blowsUp += 1;
        else blowsDown += 1;
        if (leanFrom !== null) leanBlows += 1;
        log(`${sec().toFixed(2)} BLOW shield ${bot.usingHeldItem ? "up" : "down"} at ${where()} from ${cause.position ? fmt(cause.position) : "?"} walls ${standing()}/8${leanFrom !== null ? " LEANING" : ""} ${doing()}`);
      };
      let ticks = 0;
      const onTick = (): void => {
        ticks += 1;
        const e = bot.entity;
        if (!e?.position || bot.health <= 0) return;
        // The lean out over the south edge: sneaking, the body's middle past 0.25 toward the drop.
        const out = e.position.z - (cell.z + 0.5);
        const leaning = bot.getControlState("sneak") && e.onGround && out > 0.25 && Math.floor(e.position.y + 0.05) === cell.y;
        if (leaning) maxOut = Math.max(maxOut, out);
        if (leaning && leanFrom === null) {
          leanFrom = Date.now();
          leans += 1;
        } else if (!leaning && leanFrom !== null) {
          leanMs += Date.now() - leanFrom;
          leanFrom = null;
        }
        if (allEightAt === null && standing() === 8) allEightAt = sec();
        if (shutAt === null && ticks % 4 === 0) {
          const f = e.position.floored();
          if (f.x === cell.x && f.y === cell.y && f.z === cell.z && wallPlanOf(bot, cell).sides.every((s) => s.state === "closed" || s.state === "drop")) shutAt = sec();
        }
        if (!logFile || ticks % 10 !== 0) return;
        const ms = Object.values(bot.entities).filter((m) => m !== e && m.name === "wither_skeleton" && m.position).map((m) => `W${m.id % 1000}@${fmt(m.position)}`).join(" ");
        log(`${sec().toFixed(2)} T ${where()} h${r1(bot.health)} walls ${standing()}/8${bot.usingHeldItem ? " USE" : ""}${bot.getControlState("sneak") ? " SNEAK" : ""} ${doing()} | ${ms}`);
      };
      bot.on("reaction_start" as never, onStart as never);
      bot.on("reaction_end" as never, onEnd as never);
      bot.on("walls" as never, onWalls as never);
      bot.on("health", onHealth);
      bot.on("physicsTick", onTick);
      bot._client.on("damage_event", onDamage);
      log(`==== 27b ${arm} rep ${rep} (${mobs} skeletons) at ${where()} health ${r1(bot.health)} (helper ${edgeWallKnobs.helper}, order ${edgeWallKnobs.order})`);
      let flight = "";
      let wallsAfter = -1;
      let southAfter = "";
      try {
        const stop = new AbortController();
        // 28b: noWayEnd's call as it is now (`heldFight`: the shield fight at a striker that holds the walls; HELDFIGHT28B=off the
        // walls as 27b measured them; docs/phases/28b.md).
        flight = await bunker(arena.body.context(stop.signal), { wallsFirst: true, heldFight: true, ...(wallDropKnobs.on ? { endWhenShut: true } : {}) }).catch((e: unknown) => `ended: ${e instanceof Error ? e.message : String(e)}`);
        wallsAfter = standing();
        southAfter = southCells.map((c) => (solid(c) ? "#" : ".")).join("");
        log(`${sec().toFixed(2)} BUNKER ${flight}`);
        if (deaths === 0) {
          arena.body.reflexes.start();
          const until = Date.now() + WATCH_MS;
          while (Date.now() < until && deaths === 0) await sleep(100);
        }
      } finally {
        arena.body.reflexes.stop();
        if (leanFrom !== null) leanMs += Date.now() - leanFrom;
        bot.removeListener("reaction_start" as never, onStart as never);
        bot.removeListener("reaction_end" as never, onEnd as never);
        bot.removeListener("walls" as never, onWalls as never);
        bot.removeListener("health", onHealth);
        bot.removeListener("physicsTick", onTick);
        bot._client.removeListener("damage_event", onDamage);
      }
      const died = deaths !== 0;
      await sleep(300);
      arena.body.interrupt("the test's watch is over");
      await arena.body.reflexes.settled();
      setReacting(bot, null);
      bot.clearControlStates();
      await h.run(`kill @e[type=minecraft:wither_skeleton,tag=${TAG}]`).catch(() => undefined);
      forgetHeldWalls(bot);
      setWallDrops(bot, null);
      if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20_000).catch(() => undefined);
      const bigFalls = falls.filter((f) => f.blocks >= 4);
      const helperWords = walls.filter((w) => /a helper under|given up/.test(w)).map((w) => w.replace(/^(\S+) at \([^)]*\): /, "$1 "));
      const lines = [
        `MEASURE 27b ${arm} rep ${rep} (${mobs} skel${handAtStart ? "" : ", none coming at the start"}): ${died ? "DIED" : `alive at ${r1(bot.health)}`}, falls ${bigFalls.length}${bigFalls.length ? ` [${bigFalls.map((f) => `${f.blocks} into ${f.landedIn}`).join(", ")}]` : ""}, lowest ${died ? 0 : r1(lowest)} (lost ${r1(20 - (died ? 0 : lowest))}), walls at their end ${wallsAfter}/8, south (helper,feet,head) ${southAfter}, walled in at ${shutAt ?? "-"} s (all 8 standing at ${allEightAt ?? "-"} s), edge step: ${leans} lean${leans === 1 ? "" : "s"} ${r1(leanMs / 1000)} s out (to ${r1(maxOut)} past the middle) with ${leanBlows} blow${leanBlows === 1 ? "" : "s"} in it, blows ${blowsUp + blowsDown} (up ${blowsUp}, down ${blowsDown}), ${r1(sec())} s, at ${where()}`,
        `  the helper: ${helperWords.join(" | ") || "-"}`,
        `  the walls: ${flight.slice(0, 700)}`,
        `  started: ${started.slice(0, 12).join(" | ")}`,
        `  ended: ${ended.slice(0, 8).join(" | ")}`
      ];
      for (const l of lines) {
        console.log(l);
        log(l);
      }
      if (CHECK && arm === "fix") {
        assert.equal(died, false, "alive");
        assert.equal(bigFalls.length, 0, "no fall");
      }
    });
  }
}
