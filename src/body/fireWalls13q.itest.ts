// Server test of round 13q: z12c-s7's walls by a blaze spawner and the fire in them (2026-11-28, server 7, the line dd97504,
// 296.2 min, the Nether, "slain by Blaze"). The low-health break-off had walled the bot in at (-550, 68, 1564), beside the
// spawner's cage room two under its platform's floor (all eight cells closed, the cell over the head open to the room), and
// held it there 24 s with no hurt. Then a fireball's fire in its cell: out_of_fire's step out lifted the body to 69.2, a blaze
// hovering over the south wall's top struck it (11.9 to 8), its push put the bot onto the north wall's top, and the blaze struck
// again there (4.6 to 0.7). The place is the fixture 13n2-z12c-s7-walls (a copy of server 7's DIM-1 region files at the
// death), laid in place in the Nether, its fires taken out; the spawner live (set to blazes); three blazes where the run's
// were (one over the south wall's top, one each side of the room). The run's kit (the golden helmet, a worn iron chestplate,
// a worn shield in the off hand, a stone sword, 69 netherrack, rotten flesh), health 12, food 20, vanilla perception.
//  "fire": the bot in its walls, the reflexes on, no program; 2 s in, a fire set in its cell (the run's -2.4 s); 45 s.
//    Arms in turn on the same server: "line" (the line's out_of_fire and walls: fireWallsKnobs.punchInWalls and
//    roofKnobs.blazes false), "punch" (the fire punched out where it stands, no roof against blazes), "fix" (both: the fire
//    punched out, and the roof over the head on a block a jump put on a wall's top). Recorded: alive, the lowest health, the
//    hurts in the walls' cell (by what) and out of it, the blazes' blows, onto the walls or out of the cell (a step), the
//    jumps' lifts out of the cell, when the jump's block and the roof stood, out_of_fire's reactions and what they said;
//    13q's review: the walls' notes (what held the tick's roof_up back among them, counted by kind).
// Asserted for the fix's reps (MEASURE=1: nothing): never onto its walls nor out of its cell, no blaze's blow, alive.
// FIRE13Q_REPS the reps of each arm (default 3), FIRE13Q_MS a rep's time (default 45 s), FIRE13Q_ARMS the arms (default all). Needs a running server (under lockrun); natural spawning off meanwhile.
// Run with: npx tsx tools/coordinator/lockrun.ts 3 "13q fire" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/fireWalls13q.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { OPEN, VANILLA, setPerception } from "./perception";
import { fireWallsKnobs } from "./wallFire";
import { roofKnobs } from "./walls";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const REPS = Number(process.env.FIRE13Q_REPS ?? 3);
const MEASURE = !!process.env.MEASURE;
const SITE = "13n2-z12c-s7-walls";
const CASE_MS = Number(process.env.FIRE13Q_MS ?? 45_000);

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const knobWas = fireWallsKnobs.punchInWalls;
const blazesWas = roofKnobs.blazes;
type Arm = "line" | "punch" | "fix";
const ARMS: Arm[] = ["line", "punch", "fix"];
function setArm(arm: Arm): void {
  fireWallsKnobs.punchInWalls = arm !== "line";
  roofKnobs.blazes = arm === "fix";
}

/** The walls' cell and where the bot stood in it. */
const FEET = { x: -550, y: 68, z: 1564 };
const STAND = { x: -549.5, y: 68, z: 1564.5 };
const SPAWNER = { x: -549, y: 70, z: 1568 };
/** The blazes: the run's striker over the south wall's top (-549.3, 70, 1565.5), one east and one west in the room. */
const BLAZES = [
  { x: -549.3, y: 70.2, z: 1565.5 },
  { x: -546.5, y: 71, z: 1567.5 },
  { x: -552.5, y: 71, z: 1568.5 }
];
const WALL_CELLS = [0, 1].flatMap((dy) => [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dz]) => new Vec3(FEET.x + dx, FEET.y + dy, FEET.z + dz)));

before(async () => {
  arena = await openArena("FireWalls13q");
  await cmd("difficulty easy");
  await cmd("tick unfreeze");
  await cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  fireWallsKnobs.punchInWalls = knobWas;
  roofKnobs.blazes = blazesWas;
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=minecraft:blaze,x=${FEET.x},y=${FEET.y},z=${FEET.z},distance=..40]`).catch(() => undefined);
  await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  await cmd("execute in minecraft:overworld run tp {bot} 0 200 0").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

function worn(item: string, usesLeft: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z12c-s7's kit at the walls (the golden helmet 0.6, the chestplate nearly gone, the shield 0.3), the sword in the hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  await cmd("clear {bot}");
  await cmd(`item replace entity {bot} armor.head with ${worn("golden_helmet", 46)}`);
  await cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 6)}`);
  for (const slot of ["legs", "feet"]) await cmd(`item replace entity {bot} armor.${slot} with minecraft:air`);
  await cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 100)}`);
  for (const [item, n] of [["basalt", 1], ["stone_sword", 1], ["rotten_flesh", 4], ["crafting_table", 1], ["iron_pickaxe", 1], ["netherrack", 64], ["netherrack", 5], ["furnace", 2], ["sandstone", 39], ["gravel", 12], ["shield", 1]] as Array<[string, number]>) {
    await cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "netherrack") === 69, "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand");
}

/** The place laid in the Nether, its fires out, the spawner set to blazes, the bot in its walls with the run's kit. */
async function layPlace(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  const state = arena.body.reflexes as unknown as { lastHold: unknown; fleeQuietUntil: number };
  state.lastHold = null;
  state.fleeQuietUntil = 0;
  await cmd("effect give {bot} minecraft:resistance 120 4 true");
  await cmd("effect give {bot} minecraft:fire_resistance 120 0 true");
  const site = readSite(SITE);
  const K = site.kept;
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${STAND.x} 128 ${STAND.z}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)), "the box at the client", 30000);
  await laySite(nether, site);
  await nether(`fill ${K.x0} ${K.y0} ${K.z0} ${K.x1} ${K.y1} ${K.z1} minecraft:air replace minecraft:fire`);
  await nether(`fill ${K.x0} ${K.y0} ${K.z0} ${K.x1} ${K.y1} ${K.z1} minecraft:air replace minecraft:soul_fire`);
  await nether(`setblock ${SPAWNER.x} ${SPAWNER.y} ${SPAWNER.z} minecraft:spawner{SpawnData:{entity:{id:"minecraft:blaze"}}}`);
  for (const type of ["blaze", "item", "arrow", "small_fireball", "magma_cube", "zombified_piglin", "piglin", "wither_skeleton"]) await nether(`kill @e[type=minecraft:${type},x=${FEET.x},y=${FEET.y},z=${FEET.z},distance=..40]`).catch(() => undefined);
  await runKit();
  await nether(`tp {bot} ${STAND.x} ${STAND.y} ${STAND.z} 180 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(STAND.x, STAND.y, STAND.z)) < 0.4 && bot.entity.onGround, "the bot in its walls", 15000);
  await eventually(() => WALL_CELLS.every((c) => bot.blockAt(c)?.boundingBox === "block") && bot.blockAt(new Vec3(FEET.x, FEET.y + 2, FEET.z))?.boundingBox === "empty" && bot.blockAt(new Vec3(SPAWNER.x, SPAWNER.y, SPAWNER.z))?.name === "spawner", "the walls, the open cell over the head, the spawner at the client", 15000);
  await cmd("effect clear {bot}");
  await cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 20, "full health", 8000);
  // The damage again until it takes (after the change of dimension the body is spared a while).
  let told = "";
  for (const until = Date.now() + 20000; bot.health > 12.5; await sleep(1000)) {
    if (Date.now() > until) assert.fail(`health 12: ${told}, health ${bot.health}`);
    told = await cmd(`damage {bot} ${Math.max(1, Math.round(bot.health - 12))} minecraft:magic`);
  }
  for (const b of BLAZES) {
    const out = await nether(`summon minecraft:blaze ${b.x} ${b.y} ${b.z} {PersistenceRequired:1b}`);
    assert.match(out, /Summoned/, out);
  }
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "blaze").length >= 3, "the blazes at the client", 8000);
}

interface Rep {
  arm: Arm;
  roofAt: number | null;
  lifts: number;
  alive: boolean;
  lowest: number;
  inCell: string[];
  outOfCell: string[];
  blows: number;
  steppedUp: string | null;
  fires: string[];
  /** 13q's review: what held the tick's roof_up back (its walls notes' reasons, digits as #), with their counts. */
  held: Map<string, number>;
  /** 13q's review: the nearest a blaze came to the bot while it was 0.3 or more up in its cell (a jump, a push), or null. */
  liftNearest: number | null;
  lines: string[];
}

async function watch(t: TestContext, label: string): Promise<Rep> {
  const bot = arena.bot;
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = [];
  const inCell: string[] = [];
  const outOfCell: string[] = [];
  const fires: string[] = [];
  const held = new Map<string, number>();
  let blows = 0;
  let steppedUp: string | null = null;
  let roofAt: number | null = null;
  let lifts = 0;
  let lifted = false;
  let liftNearest: number | null = null;
  const ROOF = new Vec3(FEET.x, FEET.y + 2, FEET.z);
  let died = false;
  let lowest = bot.health;
  const cellOf = (): boolean => {
    const p = bot.entity.position;
    return Math.floor(p.x) === FEET.x && Math.floor(p.z) === FEET.z && p.y < FEET.y + 0.6;
  };
  const onDeath = (): void => {
    died = true;
    lines.push(`${stamp()} DIED`);
  };
  const onStart = (d: { name: string; why: string }): void => void lines.push(`${stamp()} start ${d.name}: ${d.why.slice(0, 160)} [y ${bot.entity.position.y.toFixed(2)}, h ${bot.health.toFixed(1)}]`);
  const onEnd = (d: { name: string; outcome: string }): void => {
    lines.push(`${stamp()} end ${d.name}: ${d.outcome.slice(0, 200)}`);
    if (d.name === "out_of_fire") fires.push(d.outcome.slice(0, 160));
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (p.entityId !== bot.entity.id) return;
    const by = bot.entities[p.sourceCauseId - 1]?.name ?? bot.entities[p.sourceDirectId - 1]?.name ?? "?";
    const direct = bot.entities[p.sourceDirectId - 1]?.name ?? "";
    const from = bot.health;
    const here = cellOf();
    const y = bot.entity.position.y;
    if (by === "blaze" && direct === "blaze") blows += 1;
    setTimeout(() => {
      const l = `${stamp()} hurt by ${by}${direct && direct !== by ? ` (${direct})` : ""}, ${from.toFixed(1)} to ${bot.health.toFixed(1)}, ${here ? "in its cell" : "OUT OF ITS CELL"} at y ${y.toFixed(2)}`;
      lines.push(l);
      (here ? inCell : outOfCell).push(l);
    }, 100);
  };
  // 13q's review: the walls' notes (the roof_up's, the bunker's, what held the roof_up back).
  const onWalls = (text: string): void => {
    lines.push(`${stamp()} walls: ${String(text).slice(0, 240)}`);
    const why = /roof_up held: (.*)$/.exec(String(text))?.[1];
    if (why) {
      const kind = why.replace(/[-d.]+/g, "#");
      held.set(kind, (held.get(kind) ?? 0) + 1);
    }
  };
  bot.once("death", onDeath);
  bot.on("walls" as never, onWalls as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot._client.on("damage_event", onDamage);
  try {
    arena.body.reflexes.start();
    await sleep(2000);
    await nether(`setblock ${FEET.x} ${FEET.y} ${FEET.z} minecraft:fire`);
    lines.push(`${stamp()} a fire set in its cell`);
    while (Date.now() - t0 < CASE_MS && !died) {
      lowest = Math.min(lowest, bot.health);
      const p = bot.entity.position;
      const outOfColumn = Math.floor(p.x) !== FEET.x || Math.floor(p.z) !== FEET.z;
      if (!steppedUp && (outOfColumn || (bot.entity.onGround && p.y > FEET.y + 0.9))) {
        steppedUp = `${stamp()} s at (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}), ${arena.body.reflexes.reacting ?? "no reaction"}`;
        lines.push(`${stamp()} ONTO ITS WALLS OR OUT OF ITS CELL: ${steppedUp}`);
      }
      const up = !outOfColumn && p.y > FEET.y + 0.6;
      if (up && !lifted) {
        lifts += 1;
        lines.push(`${stamp()} lifted to y ${p.y.toFixed(2)} in its cell, ${arena.body.reflexes.reacting ?? "no reaction"}`);
      }
      lifted = up;
      if (!outOfColumn && p.y > FEET.y + 0.3) {
        for (const e of Object.values(bot.entities)) {
          if (e.name !== "blaze" || !e.position) continue;
          const d = e.position.distanceTo(p);
          if (liftNearest === null || d < liftNearest) liftNearest = d;
        }
      }
      if (roofAt === null && bot.blockAt(ROOF)?.boundingBox === "block") {
        roofAt = (Date.now() - t0) / 1000;
        lines.push(`${stamp()} the roof in`);
      }
      await sleep(50);
    }
  } finally {
    bot.removeListener("death", onDeath);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot._client.removeListener("damage_event", onDamage);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  await sleep(200);
  const arm: Arm = !fireWallsKnobs.punchInWalls ? "line" : roofKnobs.blazes ? "fix" : "punch";
  const r: Rep = { arm, roofAt, lifts, alive: !died && bot.health > 0, lowest, inCell, outOfCell, blows, steppedUp, fires, held, liftNearest, lines };
  t.diagnostic(`${label}: ${r.alive ? `alive at ${bot.health.toFixed(1)}` : "DEAD"}, lowest ${lowest.toFixed(1)}, hurts in its cell ${inCell.length}, out of it ${outOfCell.length}, blazes' blows ${blows}, onto its walls or out of its cell ${steppedUp ?? "never"}, lifts ${lifts}${liftNearest !== null ? ` (a blaze ${liftNearest.toFixed(1)} off at the nearest)` : ""}, the roof in ${roofAt ?? "never"}${held.size ? `, roof_up held by ${[...held].map(([k, n]) => `${k} (${n})`).join("; ")}` : ""}`);
  for (const l of lines) t.diagnostic(`${label} | ${l.slice(0, 400)}`);
  return r;
}

describe("z12c-s7's walls by the blaze spawner, a fire in its cell (13q)", () => {
  test("fire: the line, the punch alone and the fix in turn", { timeout: REPS * 3 * 300_000 }, async (t) => {
    const reps: Rep[] = [];
    const arms = (process.env.FIRE13Q_ARMS ?? ARMS.join(",")).split(",").map((a) => a.trim()).filter((a): a is Arm => (ARMS as string[]).includes(a));
    for (let rep = 0; rep < REPS; rep++) {
      for (const arm of arms) {
        setArm(arm);
        await layPlace();
        reps.push(await watch(t, `${arm} rep ${rep + 1}`));
      }
    }
    for (const arm of arms) {
      const of = reps.filter((r) => r.arm === arm);
      t.diagnostic(`SUMMARY ${arm}: alive ${of.filter((r) => r.alive).length}/${of.length}; lowest ${of.map((r) => r.lowest.toFixed(1)).join(", ")}; onto its walls or out of its cell ${of.filter((r) => r.steppedUp).length}; lifts ${of.map((r) => r.lifts).join(", ")}; blazes' blows ${of.map((r) => r.blows).join(", ")}; hurts in its cell ${of.map((r) => r.inCell.length).join(", ")}, out of it ${of.map((r) => r.outOfCell.length).join(", ")}; the roof in at ${of.map((r) => r.roofAt ?? "-").join(", ")} s`);
    }
    if (MEASURE) return;
    for (const r of reps.filter((x) => x.arm === "fix")) {
      assert.equal(r.steppedUp, null, "never out of its cell");
      assert.equal(r.blows, 0, "no blaze's blow");
      assert.ok(r.alive, "alive");
    }
  });
});
