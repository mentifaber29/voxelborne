// Round 23a on the server (docs/phases/23a.md): the owner's words of 2026-12-07 after z23c (floatingFloor.ts): no block placed
// and none dug beside such a block while standing on a floating falling block, off it at once, never frozen by the rule,
// above all in a flight. A site 40 east of the sky arena, open to the sky, barrier walls round it: a band of gravel 5 wide and 13
// long (x -2..2, z -6..6) at S+5, floating over plain air down to the stone floor at S-1 (each gravel laid on a barrier taken out
// with `setblock ... strict`: the game's own floating gravel), two stone plateaus beside it at its level (x -9..-3 and 3..9),
// the bot on the band's middle (0.5, S+6, 0.5) facing east. Vanilla perception, the reflexes on, day.
//   wait       a program mc.wait(8000) on the band: how soon it is off the band, and whether the band fell.
//   pillar     a program mc.pillar(2) on the band (its tower's first block on the gravel).
//   zombies    three zombies (helmets, no burning) on the east plateau 6 off, the bot bare at 10 with a stone sword and cobblestone.
//   skeletons  two skeletons with bows on the east plateau 7 off, the bot bare at 14 with a stone sword and cobblestone.
//   creeper    a creeper on the east plateau 6 off, the bot in iron with an iron sword and cobblestone.
//   fall       the bot let fall from S+26 over the band's middle with a water bucket and cobblestone (the fall break).
// Arms (FLOAT23A_ARMS, "line,fix"): line: floatingFloorKnobs (noPlace, noDig, stepOff) and fallingFloorKnobs.wide off; final:
// 23a's final code (those on, 23a2's atHandStepKnobs.on off: 23a2's line, docs/phases/23a2.md); fix: all on.
// FLOAT23A_CASES (all six), FLOAT23A_REPS (3), FLOAT23A_MS (25000: each rep's watch), FLOAT23A_ZOMBIES_HEALTH (10, 23a2). One
// ROWF23A line a rep: off the band (s),
// the longest stand on the band, stands of more than 1 s with a mob within 10 (and the longest), the 9m stand watch's cuts, the
// program's standstill cut, deaths, the band's cells fallen, the refusals, the reactions.
// Run: npm run test:file -- --keep src/body/floatFloor23a.itest.ts
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { fallingFloorKnobs } from "./endermanFight";
import { floatingFloorAt, floatingFloorKnobs } from "./floatingFloor";
import { atHandStepKnobs } from "./floatingStep";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const CASES = (process.env.FLOAT23A_CASES ?? "wait,pillar,zombies,skeletons,creeper,fall").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.FLOAT23A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((a) => a === "line" || a === "final" || a === "fix");
const REPS = Number(process.env.FLOAT23A_REPS ?? 3);
const MS = Number(process.env.FLOAT23A_MS ?? 25_000);
/** 23a2: the bot's health in `zombies` (10; 20 begins with the fight at hand on the band, the defend). */
const ZOMBIES_HEALTH = Number(process.env.FLOAT23A_ZOMBIES_HEALTH ?? 10);
const TAG = "float23a";
const HOSTILE = new Set(["zombie", "skeleton", "creeper"]);

let arena: Arena;
let S: Vec3;
const rel = (dx: number, dy: number, dz: number): Vec3 => S.offset(dx, dy, dz);
const r1 = (v: number): number => Math.round(v * 10) / 10;
const BAND: Vec3[] = [];

function setArm(arm: string): void {
  const on = arm === "fix" || arm === "final";
  floatingFloorKnobs.noPlace = on;
  floatingFloorKnobs.noDig = on;
  floatingFloorKnobs.stepOff = on;
  fallingFloorKnobs.wide = on;
  atHandStepKnobs.on = arm === "fix";
}

async function fill(a: Vec3, b: Vec3, block: string): Promise<void> {
  const reply = await arena.cmd(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} ${block}`);
  if (/error|Unknown|Incorrect|not loaded/i.test(reply)) throw new Error(`fill: ${reply}`);
}

/** The site anew: air over it, the floor, the walls, the plateaus, the band floating. Returns the band's cells not standing. */
async function build(): Promise<number> {
  const bot = arena.bot;
  await arena.cmd(`kill @e[type=!minecraft:player,x=${S.x - 14},y=${S.y - 2},z=${S.z - 14},dx=28,dy=40,dz=28]`).catch(() => undefined);
  await fill(rel(-13, -1, -13), rel(13, 30, 13), "minecraft:air");
  await fill(rel(-12, -1, -12), rel(12, -1, 12), "minecraft:stone");
  for (const [a, b] of [[rel(-13, -1, -13), rel(-13, 12, 13)], [rel(13, -1, -13), rel(13, 12, 13)], [rel(-13, -1, -13), rel(13, 12, -13)], [rel(-13, -1, 13), rel(13, 12, 13)]]) await fill(a, b, "minecraft:barrier");
  await fill(rel(-9, 0, -6), rel(-3, 5, 6), "minecraft:stone");
  await fill(rel(3, 0, -6), rel(9, 5, 6), "minecraft:stone");
  await fill(rel(-2, 4, -6), rel(2, 4, 6), "minecraft:barrier");
  await fill(rel(-2, 5, -6), rel(2, 5, 6), "minecraft:gravel");
  await sleep(700);
  for (const c of BAND) await arena.cmd(`setblock ${c.x} ${c.y - 1} ${c.z} minecraft:air strict`);
  await sleep(1500);
  await arena.cmd(`kill @e[type=minecraft:item,x=${S.x - 14},y=${S.y - 2},z=${S.z - 14},dx=28,dy=40,dz=28]`).catch(() => undefined);
  await eventually(() => BAND.every((c) => bot.blockAt(c)?.name === "gravel") && bot.blockAt(BAND[0].offset(0, -1, 0))?.name === "air", "the band at the client", 10_000).catch(() => undefined);
  return BAND.filter((c) => bot.blockAt(c)?.name !== "gravel").length;
}

async function kit(items: Array<[number, string, number]>, armour: boolean, health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, n] of items) await arena.cmd(`item replace entity {bot} hotbar.${slot} with minecraft:${item} ${n}`);
  if (armour) {
    for (const [part, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${part} with minecraft:${item}`);
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  }
  await eventually(() => bot.inventory.items().length >= items.length, "the kit", 8000).catch(() => undefined);
  bot.setQuickBarSlot(0);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 18, "health and food", 8000).catch(() => undefined);
  // 23a2: the instant health acts at the bot's next tick; at 20 already, the wait above passes before it, and a damage sent at
  // once was healed by it (the reps after one that ended at 20 began at 20, not at `health`).
  await sleep(500);
  if (health < 20) {
    await arena.cmd(`damage {bot} ${20 - health} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 5000).catch(() => undefined);
  }
}

const HELMET = `equipment:{head:{id:"minecraft:leather_helmet",count:1}}`;
async function summon(kind: string, p: Vec3, extra = ""): Promise<void> {
  const nbt = `{PersistenceRequired:1b,CanPickUpLoot:0b,${HELMET}${extra}}`;
  const out = await summonArmed((c) => arena.cmd(c), `summon minecraft:${kind} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  assert.match(out, /Summoned/, out);
}

interface Row {
  case: string;
  arm: string;
  rep: number;
  setup: number;
  offS: number | null;
  longestOnBand: number;
  stillDanger: number;
  longestStillDanger: number;
  /** Still more than 1 s on the floating floor with a mob within 10 (the owner's "frozen on such blocks"), and the longest. */
  stillDangerBand: number;
  longestStillDangerBand: number;
  /** Health lost while standing still with a mob within 10. */
  lostStill: number;
  standCuts: number;
  programCut: string | null;
  program: string | null;
  died: boolean;
  lowest: number;
  fell: number;
  refused: string[];
  reactions: string[];
  end: string;
  /** Each second: where the bot is, its health, the nearest hostile (kind, distance, its height off the bot's), the reaction. */
  track: string[];
}

const living = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && HOSTILE.has(e.name ?? "") && e.isValid !== false);

async function rep(name: string, arm: string, n: number): Promise<Row> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.cmd(`tp {bot} ${S.x - 6.5} ${S.y + 6} ${S.z + 0.5} -90 0`);
  const setup = await build();
  await arena.cmd(`tp {bot} ${S.x - 6.5} ${S.y + 6} ${S.z + 0.5} -90 0`);
  await arena.cmd("time set 6000");
  const fallCase = name === "fall";
  const items: Array<[number, string, number]> = fallCase ? [[0, "water_bucket", 1], [1, "cobblestone", 32]] : name === "creeper" ? [[0, "iron_sword", 1], [1, "cobblestone", 32]] : name === "zombies" || name === "skeletons" ? [[0, "stone_sword", 1], [1, "cobblestone", 32]] : [[0, "cobblestone", 32], [1, "stone_pickaxe", 1]];
  await kit(items, name === "creeper", name === "zombies" ? ZOMBIES_HEALTH : name === "skeletons" ? 14 : 20);
  setArm(arm);
  const start = fallCase ? rel(0.5, 26, 0.5) : rel(0.5, 6, 0.5);
  await arena.cmd(`tp {bot} ${start.x} ${start.y} ${start.z} -90 0`);
  if (!fallCase) await eventually(() => bot.entity.position.distanceTo(start) < 0.2 && bot.entity.onGround, "on the band", 8000).catch(() => undefined);
  if (name === "zombies") for (const z of [-2, 0, 2]) await summon("zombie", rel(6, 6, z));
  if (name === "skeletons") for (const z of [-3, 3]) await summon("skeleton", rel(7, 6, z));
  if (name === "creeper") await summon("creeper", rel(6, 6, 0));
  const row: Row = { case: name, arm, rep: n, setup, offS: null, longestOnBand: 0, stillDanger: 0, longestStillDanger: 0, stillDangerBand: 0, longestStillDangerBand: 0, lostStill: 0, standCuts: 0, programCut: null, program: null, died: false, lowest: bot.health, fell: 0, refused: [], reactions: [], end: "", track: [] };
  const t0 = Date.now();
  const sec = (): number => r1((Date.now() - t0) / 1000);
  const onStart = (d: { name: string; why: string }): void => void row.reactions.push(`${sec()} ${d.name}: ${d.why}`.slice(0, 260));
  const onEnd = (d: { name: string; outcome: string }): void => {
    row.reactions.push(`${sec()} end ${d.name}: ${d.outcome}`.slice(0, 320));
    if (/hurt standing/.test(d.outcome)) row.standCuts += 1;
  };
  const onRefused = (d: string): void => void row.refused.push(`${sec()} ${d}`.slice(0, 200));
  const onDeath = (): void => {
    row.died = true;
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("floating_refused" as never, onRefused as never);
  bot.on("death", onDeath);
  arena.body.reflexes.start();
  let program: Promise<unknown> | null = null;
  if (name === "wait") program = arena.body.runProgram("await mc.wait(8000); return 'waited';", { timeoutMs: 20000 });
  if (name === "pillar") program = arena.body.runProgram("return await mc.pillar(2);", { timeoutMs: 20000 });
  const programDone = program?.then((r) => {
    const res = r as { status: string; value?: unknown; error?: { message?: string }; standstill?: unknown };
    row.program = `${sec()} ${res.status} ${JSON.stringify(res.value ?? res.error?.message ?? "").slice(0, 200)}`;
    if (res.standstill) row.programCut = JSON.stringify(res.standstill).slice(0, 200);
  });
  // The watch: still stretches (moved under 0.3 in the last second), on the band and with a mob within 10.
  const samples: Array<{ t: number; p: Vec3 }> = [];
  let onBandSince: number | null = null;
  let dangerSince: number | null = null;
  let counted = false;
  let bandSince: number | null = null;
  let bandCounted = false;
  let lastHealth = bot.health;
  let lastTrack = 0;
  try {
    while (Date.now() - t0 < MS && !row.died) {
      const now = Date.now();
      const p = bot.entity.position.clone();
      samples.push({ t: now, p });
      while (samples.length && now - samples[0].t > 1000) samples.shift();
      const still = samples.length > 5 && samples.every((s) => s.p.distanceTo(p) < 0.3) && now - samples[0].t >= 900;
      row.lowest = Math.min(row.lowest, bot.health);
      const onBand = bot.entity.onGround && !!floatingFloorAt((q) => bot.blockAt(q), p);
      if (onBand) onBandSince ??= now;
      else onBandSince = null;
      if (onBandSince !== null) row.longestOnBand = Math.max(row.longestOnBand, r1((now - onBandSince) / 1000));
      if (row.offS === null && bot.entity.onGround && !onBand && (fallCase ? now - t0 > 500 : true)) row.offS = sec();
      const danger = living().some((e) => e.position.distanceTo(p) <= 10);
      if (still && danger && bot.health < lastHealth) row.lostStill = r1(row.lostStill + lastHealth - bot.health);
      lastHealth = bot.health;
      if (still && danger && onBand) {
        bandSince ??= samples[0].t;
        row.longestStillDangerBand = Math.max(row.longestStillDangerBand, r1((now - bandSince) / 1000));
        if (!bandCounted) {
          row.stillDangerBand += 1;
          bandCounted = true;
        }
      } else {
        bandSince = null;
        bandCounted = false;
      }
      if (now - lastTrack >= 1000 && row.track.length < 40) {
        lastTrack = now;
        const near = living().sort((a, b) => a.position.distanceTo(p) - b.position.distanceTo(p))[0];
        const mob = near ? `${near.name} ${r1(near.position.distanceTo(p))} dy ${r1(near.position.y - p.y)}` : "-";
        row.track.push(`${sec()} ${r1(p.x - S.x)},${r1(p.y - S.y)},${r1(p.z - S.z)}${onBand ? " band" : ""}${still ? " still" : ""} h${r1(bot.health)} ${mob} ${arena.body.reflexes.reacting ?? "-"}`);
      }
      if (still && danger) {
        dangerSince ??= samples[0].t;
        row.longestStillDanger = Math.max(row.longestStillDanger, r1((now - dangerSince) / 1000));
        if (!counted) {
          row.stillDanger += 1;
          counted = true;
        }
      } else {
        dangerSince = null;
        counted = false;
      }
      if (!program && !fallCase && living().length === 0 && name !== "wait" && Date.now() - t0 > 3000 && !arena.body.reflexes.reacting) break;
      await sleep(100);
    }
    await Promise.race([programDone, sleep(5000)]);
    await eventually(() => arena.body.reflexes.reacting === null || row.died, "the reactions over", 20_000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("floating_refused" as never, onRefused as never);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  row.fell = BAND.filter((c) => bot.blockAt(c)?.name !== "gravel").length;
  const q = bot.entity.position;
  row.end = `${row.died ? "dead" : "alive"} at ${r1(q.x - S.x)},${r1(q.y - S.y)},${r1(q.z - S.z)} health ${r1(bot.health)}, mobs left ${living().length}`;
  console.log(`ROWF23A ${JSON.stringify(row)}`);
  return row;
}

before(async () => {
  arena = await openArena("Float23aBot");
  S = new Vec3(arena.origin.x + 40, arena.origin.y, arena.origin.z);
  for (let x = -2; x <= 2; x++) for (let z = -6; z <= 6; z++) BAND.push(rel(x, 5, z));
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd(`forceload add ${S.x - 14} ${S.z - 14} ${S.x + 14} ${S.z + 14}`);
  setPerception(arena.bot, VANILLA);
  await sleep(1500);
});

after(async () => {
  arena?.body.reflexes.stop();
  floatingFloorKnobs.noPlace = true;
  floatingFloorKnobs.noDig = true;
  floatingFloorKnobs.stepOff = true;
  fallingFloorKnobs.wide = true;
  atHandStepKnobs.on = true;
  if (arena) {
    setPerception(arena.bot, OPEN);
    await arena.cmd("gamerule spawn_mobs true").catch(() => undefined);
    await arena.cmd(`kill @e[type=!minecraft:player,x=${S.x - 14},y=${S.y - 2},z=${S.z - 14},dx=28,dy=40,dz=28]`).catch(() => undefined);
    await fill(rel(-13, -1, -13), rel(13, 30, 13), "minecraft:air").catch(() => undefined);
    await arena.cmd(`forceload remove ${S.x - 14} ${S.z - 14} ${S.x + 14} ${S.z + 14}`).catch(() => undefined);
    await arena.reset().catch(() => undefined);
    await arena.close();
  }
});

describe("23a: on a floating gravel band (floatingFloor.ts)", () => {
  for (let n = 1; n <= REPS; n++) {
    for (const name of CASES) {
      for (const arm of ARMS) {
        test(`${name} ${arm} ${n}`, async () => {
          const row = await rep(name, arm, n);
          if (arm === "fix" && name === "wait") assert.equal(row.fell, 0, "the band stands");
        });
      }
    }
  }
});
