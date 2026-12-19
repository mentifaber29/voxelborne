// Round near1 on the server (nearEnderman.ts, docs/phases/near1.md): the owner's word of 2026-12-16 after tobycm9's run 13 (the
// pearl hunt took one calm enderman in 17 of those in view). mc.pearlHunt in a warped forest box in the Nether's sky, the run's
// Nether kit, the vanilla profile, the reflexes on, as the model calls it (again after a cut); the line (nearKnobs off: 6k's
// group rule, the look at a near one, the bot's place for every one) against the fix (all on), arm after arm on one server.
// Cases (NEAR1: a comma list, all by default; NEAR1_ARMS "line,fix" by default; NEAR1_REPS 1; NEAR1_MS 90000 a hunt):
//  - group: two calm endermen 1.5 apart, 10 off in front: the kills, when each turned angry and died (a second one turned
//    angry while the first lived: a sweep or a call), the hurts of the one not fought.
//  - hidden: a calm enderman 7 off in an alcove one wide, its eyes behind a beam, its body in sight below it: taken or not.
//  - edge: the bot at a pit's rim (a drop of 20 to the Nether's roof beside its feet), a calm one 9 off on the floor in front.
//  - far: at the same rim, a calm one 30 off with its eyes in sight: the step off and the look, or the line's wait and walk.
//  - fence: a calm one 12 off behind a fence across the whole box (no way on foot, its eyes in sight over it): the fix walks
//    to the fence, comes no nearer and looks from there (the e1 run's case: one walked toward and left); the line looks at once.
// Asserts on the fix's arm only (NEAR1_ASSERT=0: none): every case's endermen killed in its time, no death; group: the other
// not angry while the first lived; edge: no look in its eyes from the rim; far: a step off said; fence: walked toward, and
// not left for a walk that came no nearer.
// Run: npm run test:file -- src/body/near1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { forgetAnger } from "./angerLeft";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { forgetLavaBridgePause } from "./lavaBridge";
import { forgetRoom } from "./makeRoom";
import { nearKnobs, nearKnobsOf } from "./nearEnderman";
import { forgetPearlHunt, type PearlHuntResult } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { setRoomAdvisor } from "./roomChoice";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { resetWarpedForest } from "./warpedForest";

const ONLY = (process.env.NEAR1 ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const ARMS = (process.env.NEAR1_ARMS ?? "line,fix").split(",").filter(Boolean) as Array<"line" | "fix">;
const REPS = Number(process.env.NEAR1_REPS ?? 1);
const HUNT_MS = Number(process.env.NEAR1_MS ?? 90_000);
const CHECK = process.env.NEAR1_ASSERT !== "0";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;

const S = { x: 5600, y: 150, z: -5600 };
const BOX = { x0: S.x - 12, x1: S.x + 40, y0: S.y - 2, y1: S.y + 12, z0: S.z - 14, z1: S.z + 14 };
const BOX_SEL = `x=${BOX.x0},y=${BOX.y0 - 30},z=${BOX.z0},dx=${BOX.x1 - BOX.x0},dy=${BOX.y1 - BOX.y0 + 50},dz=${BOX.z1 - BOX.z0}`;
const TAG = "near1";
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const N = (dx: number, dy: number, dz: number): Vec3Like => ({ x: S.x + dx, y: S.y + dy, z: S.z + dz });
const fillN = (a: Vec3Like, b: Vec3Like, block: string): Promise<void> => fillIn("the_nether", a, b, `minecraft:${block}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;

before(async () => {
  arena = await openArena("NearBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
});

after(async () => {
  Object.assign(nearKnobs, nearKnobsOf("on"));
  arena?.body.reflexes.stop();
  setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`).catch(() => undefined);
  await nether(`forceload remove ${BOX.x0} ${BOX.z0} ${BOX.x1} ${BOX.z1}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  setPerception(arena.bot, OPEN);
  setRoomAdvisor(arena.bot, null);
  await arena.reset();
  forgetPearlHunt(arena.bot);
  forgetSearch(arena.bot);
  resetWarpedForest(arena.bot);
  resetEndermanWatch(arena.bot);
  forgetRoom(arena.bot);
  forgetLavaBridgePause(arena.bot);
  // The case before must leave nothing: anger1's memory of an enderman angry at the bot (it holds the walks), and a pearl the
  // hunt would walk to first (the line's edge case of the first trial: both, and its enderman turned angry 2.8 s in).
  forgetAnger(arena.bot);
});

// ---- the forest box ------------------------------------------------------------------------------------------------

async function buildBox(): Promise<void> {
  const { x0, x1, y0, y1, z0, z1 } = BOX;
  await nether(`forceload add ${x0} ${z0} ${x1} ${z1}`);
  for (const [a, b] of [[y0, y0], [y1, y1]]) await fillN({ x: x0, y: a, z: z0 }, { x: x1, y: b, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z1 }, "barrier");
  await fillN({ x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, "barrier");
  await fillN({ x: x0, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, "barrier");
  await fillN({ x: x0 + 1, y: y0 + 1, z: z0 + 1 }, { x: x1 - 1, y: y1 - 1, z: z1 - 1 }, "air");
  await nether(`kill @e[type=!minecraft:player,${BOX_SEL}]`);
  await nether(`kill @e[type=minecraft:item,x=${x0 - 8},y=${y0 - 40},z=${z0 - 8},dx=${x1 - x0 + 16},dy=${y1 - y0 + 60},dz=${z1 - z0 + 16}]`);
  await fillN({ x: x0 + 1, y: S.y - 1, z: z0 + 1 }, { x: x1 - 1, y: S.y - 1, z: z1 - 1 }, "warped_nylium");
  await nether(`fillbiome ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:warped_forest`);
}

/** A pit 3 by 3 west of the bot's start, through the floor and the box's bottom: a drop of 20 to the Nether's roof beside the feet. */
async function pit(): Promise<void> {
  await fillN(N(-3, -2, -1), N(-1, -1, 1), "air");
}

/** An alcove one wide at (7, 0, 0): walls round it 4 high, a roof, its front open 2 high under a beam (its eyes behind the beam). */
async function alcove(): Promise<void> {
  await fillN(N(7, 0, -1), N(8, 3, 1), "stone");
  await fillN(N(7, 0, 0), N(7, 2, 0), "air");
  await fillN(N(6, 2, 0), N(6, 3, 0), "stone");
}

/** A fence one high across the whole box 6 east of the bot: no way past it on foot (1.5 high), the eyes seen over it. */
async function fence(): Promise<void> {
  await fillN(N(6, 0, BOX.z0 - S.z + 1), N(6, 0, BOX.z1 - S.z - 1), "warped_fence");
}

async function toBox(): Promise<void> {
  const bot = arena.bot;
  const p = N(0, 0, 0);
  await nether(`tp ${bot.username} ${p.x + 0.5} ${p.y} ${p.z + 0.5} -90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.onGround && Math.abs(bot.entity.position.x - (p.x + 0.5)) < 0.5 && bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "warped_nylium", "in the box", 30000);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(800);
}

/** The run's Nether kit (armour worn by command, the shield in the off hand), a diamond sword. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("diamond_sword");
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  await h.give("cooked_beef", 24);
  await h.give("cobblestone", 48);
  await h.give("oak_log", 8);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
}

let summons = 0;
async function summonEnderman(p: Vec3Like): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const tag = `${TAG}_${++summons}`;
  await nether(`summon minecraft:enderman ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,Tags:["${TAG}","${tag}"]}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) < 4)), "the enderman at the client", 10000);
  return found!;
}

function creepy(bot: Bot, e: Entity): boolean {
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

/** The Nether's own mobs swept from the box; endermen not the test's sent down into the void (no pearl the hunt never met). */
async function sweepBox(): Promise<void> {
  await nether(`kill @e[type=!minecraft:player,type=!minecraft:item,type=!minecraft:enderman,type=!#minecraft:boat,${BOX_SEL}]`).catch(() => undefined);
  await nether(`execute as @e[type=minecraft:enderman,tag=!${TAG},${BOX_SEL}] at @s run tp @s ~ -100 ~`).catch(() => undefined);
}

interface Seen {
  angryAt: Map<number, number>;
  diedAt: Map<number, number>;
  hurts: Map<number, number[]>;
  lines: string[];
  hunts: Array<Record<string, unknown>>;
  reactions: string[];
  lowest: number;
  died: boolean;
  t0: number;
  stop(): void;
}

/** Watches the case's endermen (anger, death, hurts by time), the hunt's lines and notes, the reflexes, the health. */
function watch(ids: number[]): Seen {
  const bot = arena.bot;
  const t0 = Date.now();
  const s: Seen = { angryAt: new Map(), diedAt: new Map(), hurts: new Map(), lines: [], hunts: [], reactions: [], lowest: bot.health, died: false, t0, stop: () => undefined };
  const sec = (): number => r1((Date.now() - t0) / 1000);
  const deathsBefore = deaths;
  const tick = setInterval(() => {
    for (const id of ids) {
      const e = bot.entities[id];
      if (!e) {
        if (!s.diedAt.has(id)) s.diedAt.set(id, sec());
        continue;
      }
      if (!s.angryAt.has(id) && creepy(bot, e)) s.angryAt.set(id, sec());
    }
  }, 100);
  const onHurt = (e: Entity): void => {
    if (ids.includes(e.id)) s.hurts.set(e.id, [...(s.hurts.get(e.id) ?? []), sec()]);
  };
  const onLine = (line: string): void => void (s.lines.length < 200 && s.lines.push(`${sec()}s ${line}`));
  const onWatch = (d: Record<string, unknown>): void => void (d.hunt && s.hunts.push({ t: sec(), ...d }));
  const onReaction = (d: { name: string; why: string }): void => void (s.reactions.length < 60 && s.reactions.push(`${sec()}s ${d.name}: ${d.why.slice(0, 120)}`));
  const onHealth = (): void => {
    s.lowest = Math.min(s.lowest, bot.health);
  };
  bot.on("entityHurt", onHurt);
  bot.on("pearl_hunt" as never, onLine as never);
  bot.on("enderman_watch" as never, onWatch as never);
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("health", onHealth);
  s.stop = () => {
    clearInterval(tick);
    bot.removeListener("entityHurt", onHurt);
    bot.removeListener("pearl_hunt" as never, onLine as never);
    bot.removeListener("enderman_watch" as never, onWatch as never);
    bot.removeListener("reaction_start" as never, onReaction as never);
    bot.removeListener("health", onHealth);
    s.died = deaths !== deathsBefore;
  };
  return s;
}

/** mc.pearlHunt as the model calls it: again whenever a reflex cut it, until it ends other than "time", `ms`, or the case's endermen are dead. */
async function hunt(ms: number, ids: number[]): Promise<{ results: PearlHuntResult[]; cuts: string[]; calls: number }> {
  const out = { results: [] as PearlHuntResult[], cuts: [] as string[], calls: 0 };
  const t0 = Date.now();
  const deathsBefore = deaths;
  const sweeper = setInterval(() => void sweepBox(), 3000);
  // The case is over once its endermen are dead (8 s for the fight's own end, the pearl's pickup and its record: cut sooner,
  // the hunt's record says neither the kill nor the walk): the hunt is stopped then, else it walks the box for the rest of its
  // time.
  let allDeadAt = 0;
  const ender = setInterval(() => {
    if (ids.some((id) => arena.bot.entities[id])) return;
    allDeadAt ||= Date.now();
    if (Date.now() - allDeadAt >= 8000) arena.body.interrupt("near1: the case's endermen dead");
  }, 250);
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < ms && deaths === deathsBefore && ids.some((id) => arena.bot.entities[id])) {
      out.calls += 1;
      const left = ms - (Date.now() - t0);
      const r = await arena.body.runProgram(`return await mc.pearlHunt({ pearls: 64, minutes: ${r1(Math.max(0.5, left / 60_000))} });`, { timeoutMs: Math.min(600_000, left + 5000) });
      if (r.status === "ok" && r.value && typeof r.value === "object") {
        out.results.push(r.value as PearlHuntResult);
        if ((r.value as PearlHuntResult).stoppedBecause !== "time") break;
      } else out.cuts.push(`${Math.round((Date.now() - t0) / 1000)}s ${r.status}: ${r.error ? `${r.error.code}: ${r.error.message.slice(0, 140)}` : ""}`);
      await sleep(500);
    }
  } finally {
    clearInterval(sweeper);
    clearInterval(ender);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return out;
}

function result(name: string, arm: string, rep: number, data: Record<string, unknown>): void {
  console.log(`RESULT ${name} ${arm} ${rep}: ${JSON.stringify(data)}`);
}

async function setUp(arm: "line" | "fix", extra?: () => Promise<void>): Promise<void> {
  Object.assign(nearKnobs, nearKnobsOf(arm === "line" ? "off" : "on"));
  await buildBox();
  if (extra) await extra();
  await toBox();
  await kit();
  setPerception(arena.bot, VANILLA);
}

function common(s: Seen, r: { results: PearlHuntResult[]; cuts: string[]; calls: number }, ids: number[]): Record<string, unknown> {
  return {
    killed: ids.filter((id) => s.diedAt.has(id)).length,
    died: s.died,
    lowest: r1(s.lowest),
    diedAt: Object.fromEntries(ids.map((id) => [id, s.diedAt.get(id) ?? null])),
    angryAt: Object.fromEntries(ids.map((id) => [id, s.angryAt.get(id) ?? null])),
    hunts: s.hunts.map((d) => ({ t: d.t, target: d.target, killed: d.killed, stared: d.stared, walked: d.walked ?? false, seconds: d.seconds, left: d.left ?? null, stopped: d.stopped ?? null })),
    held: [...new Set(s.lines.filter((l) => /held:|step off|toward a lone|on to the forest/.test(l)).map((l) => l.replace(/^[0-9.]+s /, "").replace(/[0-9]+/g, "N")))].slice(0, 8),
    firstLines: s.lines.slice(0, 8),
    calls: r.calls,
    cuts: r.cuts.slice(0, 4),
    reactions: s.reactions.slice(0, 6)
  };
}

for (const arm of ARMS) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`group ${arm} ${rep}: two calm endermen 1.5 apart 10 off in front`, { skip: !want("group"), timeout: HUNT_MS + 120_000 }, async () => {
      await setUp(arm);
      const a = await summonEnderman(N(10, 0, 0));
      const b = await summonEnderman({ x: S.x + 10, y: S.y, z: S.z + 1.5 });
      const ids = [a.id, b.id];
      const s = watch(ids);
      const r = await hunt(HUNT_MS, ids);
      s.stop();
      // Whichever died first: the other turned angry while the first lived (a sweep, a call), and its hurts then.
      const first = [...ids].sort((x, y) => (s.diedAt.get(x) ?? Infinity) - (s.diedAt.get(y) ?? Infinity))[0];
      const other = ids.find((id) => id !== first)!;
      const firstDied = s.diedAt.get(first) ?? Infinity;
      const otherAngryEarly = (s.angryAt.get(other) ?? Infinity) < firstDied - 0.3;
      const otherHurtEarly = (s.hurts.get(other) ?? []).filter((t) => t < firstDied).length;
      result("group", arm, rep, { ...common(s, r, ids), otherAngryWhileFirstLived: otherAngryEarly, otherHurtWhileFirstLived: otherHurtEarly });
      if (CHECK && arm === "fix") {
        assert.equal(s.died, false, "no death");
        assert.equal(ids.filter((id) => s.diedAt.has(id)).length, 2, "both killed");
        assert.equal(otherHurtEarly, 0, "no blow reached the other while the first lived");
      }
    });

    test(`hidden ${arm} ${rep}: a calm enderman 7 off, its eyes behind a beam, its body in sight`, { skip: !want("hidden"), timeout: HUNT_MS + 120_000 }, async () => {
      await setUp(arm, alcove);
      const a = await summonEnderman(N(7, 0, 0));
      const ids = [a.id];
      const s = watch(ids);
      const r = await hunt(HUNT_MS, ids);
      s.stop();
      result("hidden", arm, rep, common(s, r, ids));
      if (CHECK && arm === "fix") {
        assert.equal(s.died, false, "no death");
        assert.equal(s.diedAt.has(a.id), true, "killed");
        assert.ok(s.hunts.some((d) => d.walked === true), "walked to");
      }
    });

    test(`edge ${arm} ${rep}: at a pit's rim, a calm enderman 9 off on the floor in front`, { skip: !want("edge"), timeout: HUNT_MS + 120_000 }, async () => {
      await setUp(arm, pit);
      const a = await summonEnderman(N(9, 0, 0));
      const ids = [a.id];
      const s = watch(ids);
      const r = await hunt(HUNT_MS, ids);
      s.stop();
      result("edge", arm, rep, common(s, r, ids));
      if (CHECK && arm === "fix") {
        assert.equal(s.died, false, "no death");
        assert.equal(s.diedAt.has(a.id), true, "killed");
        assert.ok(!s.hunts.some((d) => d.stared === true && Number(d.t) < 3), "no look in its eyes from the rim");
      }
    });

    test(`fence ${arm} ${rep}: a calm enderman 12 off behind a fence across the box, its eyes in sight`, { skip: !want("fence"), timeout: HUNT_MS + 120_000 }, async () => {
      await setUp(arm, fence);
      const a = await summonEnderman(N(12, 0, 0));
      const ids = [a.id];
      const s = watch(ids);
      const r = await hunt(HUNT_MS, ids);
      s.stop();
      result("fence", arm, rep, common(s, r, ids));
      if (CHECK && arm === "fix") {
        assert.equal(s.died, false, "no death");
        assert.equal(s.diedAt.has(a.id), true, "killed");
        // Walked toward; then looked at from the fence, or struck there when it wandered into reach: never left for the walk.
        assert.ok(s.hunts.some((d) => d.walked === true), "walked toward");
        assert.ok(!s.hunts.some((d) => /^walked toward it/.test(String(d.left ?? ""))), "not left for a walk that came no nearer");
      }
    });

    test(`far ${arm} ${rep}: at a pit's rim, a calm enderman 30 off with its eyes in sight`, { skip: !want("far"), timeout: HUNT_MS + 120_000 }, async () => {
      await setUp(arm, pit);
      const a = await summonEnderman(N(30, 0, 0));
      const ids = [a.id];
      const s = watch(ids);
      const r = await hunt(HUNT_MS, ids);
      s.stop();
      result("far", arm, rep, { ...common(s, r, ids), stepOff: s.lines.filter((l) => /step off/.test(l)).slice(0, 3) });
      if (CHECK && arm === "fix") {
        assert.equal(s.died, false, "no death");
        assert.equal(s.diedAt.has(a.id), true, "killed");
        assert.ok(s.lines.some((l) => /step off/.test(l)), "a step off said");
      }
    });
  }
}
