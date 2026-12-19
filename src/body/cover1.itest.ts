// Round cover1 (docs/phases/cover1.md): take_cover's walk never toward the danger (coverBack.ts; cm4gd-03: no cover from a blaze
// 52 off, no wall, 24 "back the way it came": 13 nearer the blaze and onto two wither skeletons by the trail, dead 10 s later).
//
// The drill, on open ground of its own in the overworld's sky (a stone floor 41 by 101 with barrier walls: no spot out of a
// shooter's sight anywhere on it). A blaze without AI stands 46 from where the bot's walk ends and the drill fires its salvos
// (a blaze's small fireballs, its own as their owner, three 0.3 s apart every 8 s, from its muzzle at the bot: blazeRim29a's
// way; none with the bot farther than a blaze's 48 blocks, the game's rule for its shots), so every rep has the same shots. The
// bot walks there with the reflexes on (the trail is theirs), stands in a program's
// wait as cm4gd-03's stood at its bridge's block, and is shot at. Vanilla perception. Its kit: full iron, an iron sword, a shield
// in the off hand, food; no block to build with, but in the case `wall`.
//
// The cases (COVER1_CASE, default all four):
// - open: the walk led 22 straight away from the blaze, and two wither skeletons (armed, their AI on, silent: not known to the
//   body, as the run's two were not) stand on the trail 19 and 22 back. Open ground beyond the bot. Line: back along the trail.
//   Fix: a leg away.
// - end: the same at the end of a corridor 3 wide (barrier walls, as the run's bot at the end of its bridge), the end's wall 3
//   behind the bot and no floor beside the corridor (with one, a cell behind the corridor's wall is a spot out of the blaze's
//   sight, and the way to it leads out of the corridor's mouth toward the blaze on both arms: docs/phases/cover1.md, open
//   points): no ground away from the blaze. Fix: no walk.
// - mob: the walk led across the blaze's line (22 from the west, no nearer the blaze), a husk without AI 18 back by the trail,
//   made known to the body by its sound. Line: back past the husk. Fix: back only as far as the way keeps from it.
// - wall: `open` with 32 cobblestone carried, the bot set 0.3 off its cell's middle toward the blaze (its box 0.1 into the cell
//   the wall goes into: cm4gd-03's stand, held on the corner of its bridge's block with its box 0.10 into that cell) and, for
//   the rep, not pushed by a hit (the harness sets its knockback resistance: a fireball's push carried it out of the border's
//   reach in the first trials, and the wall was built on the line). Arms line (both knobs off), away (the wall's knob off), fix.
//
// Each rep prints a MEASURE line: take_cover's reason and outcome, the distance to the blaze and to the trail's mobs at its start,
// at its end and the least in the 26 s after the first salvo, the hurts by their source, the least health, died.
//
//   npm run test:file -- --keep src/body/cover1.itest.ts
//   COVER1_CASE=open COVER1_ARMS=line,fix COVER1_REPS=5 npm run test:file -- --keep src/body/cover1.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import { coverBackKnobs } from "./coverBack";
import { forgetBlazeShots } from "./farBlaze";
import { knownHostiles } from "./mobKnown";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetShotsHeard } from "./shotSight";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const CASES = (process.env.COVER1_CASE ?? "open,end,mob,wall").split(",").filter(Boolean);
const ARMS = (process.env.COVER1_ARMS ?? "line,fix").split(",").filter(Boolean);
const REPS = Number(process.env.COVER1_REPS ?? 5);
const WINDOW_MS = Number(process.env.COVER1_MS ?? 26000);
const TAG = "cover1";
/** A blaze shoots at what is within its follow range (the game's 48 blocks). */
const BLAZE_RANGE = 48;

let arena: Arena;
const over = (c: string): Promise<string> => inDim("overworld", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let deaths = 0;
let griefing: string | null = null;
const lines: Array<{ t: number; what: string }> = [];

/** The floor: its top at FLOOR, the bot's feet one over it. */
const FLOOR = 199;
const FEET = FLOOR + 1;
const X0 = 8320;
const X1 = 8360;
const Z0 = 8200;
const Z1 = 8300;
const BOX = `x=${X0 - 2},y=${FLOOR - 2},z=${Z0 - 2},dx=${X1 - X0 + 4},dy=40,dz=${Z1 - Z0 + 4}`;

interface Layout {
  /** Where the walk begins and ends (cell middles), and the yaw the bot is set down with (the game's degrees). */
  start: { x: number; z: number };
  end: { x: number; z: number };
  yaw: number;
  blaze: { x: number; y: number; z: number };
  mobs: Array<{ kind: string; x: number; z: number; ai: boolean }>;
}

function layoutOf(kase: string): Layout {
  const x = 8340.5;
  if (kase === "mob") {
    const z = 8236.5;
    return { start: { x: 8324.5, z }, end: { x: 8346.5, z }, yaw: -90, blaze: { x: 8346.5, y: FEET + 2, z: z + 46 }, mobs: [{ kind: "husk", x: 8328.5, z: z + 3 }].map((m) => ({ ...m, ai: false })) };
  }
  const z = kase === "end" ? 8203.5 : 8246.5;
  // In the corridor (its cells x 8339 to 8341) the two stand side by side in it.
  const side = kase === "end" ? 1 : 1.5;
  return {
    start: { x, z: z + 22 },
    end: { x, z },
    yaw: 180,
    blaze: { x, y: FEET + 2, z: z + 46 },
    mobs: [
      { kind: "wither_skeleton", x: x + side, z: z + 19, ai: true },
      { kind: "wither_skeleton", x: x - side, z: z + 22, ai: true }
    ]
  };
}

/** The corridor of the case `end`: barrier walls beside the cells x 8339 to 8341 from the floor's end to z 8225. */
const CORRIDOR = { west: 8338, east: 8342, z1: 8225 };

/**
 * The floor as laid: the air over it (a rep's wall of cobblestone gone), the corridor's walls, and no floor beside the corridor
 * (a cell behind its wall would be a spot out of the blaze's sight, the way to it out of the corridor's mouth: the first trial).
 */
async function clearSite(): Promise<void> {
  const mid = Math.floor((Z0 + Z1) / 2);
  await fillIn("overworld", { x: X0, y: FEET, z: Z0 }, { x: X1, y: FEET + 5, z: mid }, "minecraft:air");
  await fillIn("overworld", { x: X0, y: FEET, z: mid + 1 }, { x: X1, y: FEET + 5, z: Z1 }, "minecraft:air");
  await fillIn("overworld", { x: X0, y: FLOOR, z: Z0 }, { x: CORRIDOR.west - 1, y: FLOOR, z: CORRIDOR.z1 }, "minecraft:air");
  await fillIn("overworld", { x: CORRIDOR.east + 1, y: FLOOR, z: Z0 }, { x: X1, y: FLOOR, z: CORRIDOR.z1 }, "minecraft:air");
  for (const x of [CORRIDOR.west, CORRIDOR.east]) await fillIn("overworld", { x, y: FLOOR, z: Z0 }, { x, y: FEET + 5, z: CORRIDOR.z1 }, "minecraft:barrier");
}

function setArm(arm: string): void {
  coverBackKnobs.away = arm !== "line";
  coverBackKnobs.wall = arm === "fix";
}

before(async () => {
  arena = await openArena("Cover1Bot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  for (const event of ["cover_back", "sound_turn", "onto_its_block", "loop_hold"]) arena.bot.on(event as never, ((what: unknown) => void lines.push({ t: Date.now(), what: `${event}: ${String(typeof what === "string" ? what : JSON.stringify(what)).slice(0, 300)}` })) as never);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  const was = await arena.cmd("gamerule mob_griefing");
  griefing = /true/.test(was) ? "true" : "false";
  await arena.cmd("gamerule mob_griefing false");
  await arena.cmd("weather clear");
  const t0 = Date.now();
  await over(`forceload add ${X0 - 1} ${Z0 - 1} ${X1 + 1} ${Z1 + 1}`);
  // The air over the floor in two halves (a fill takes 32768 cells), the walls, the floor.
  const mid = Math.floor((Z0 + Z1) / 2);
  await fillIn("overworld", { x: X0 - 1, y: FLOOR, z: Z0 - 1 }, { x: X1 + 1, y: FLOOR + 6, z: mid }, "minecraft:air");
  await fillIn("overworld", { x: X0 - 1, y: FLOOR, z: mid + 1 }, { x: X1 + 1, y: FLOOR + 6, z: Z1 + 1 }, "minecraft:air");
  for (const [lo, hi] of [
    [{ x: X0 - 1, z: Z0 - 1 }, { x: X1 + 1, z: Z0 - 1 }],
    [{ x: X0 - 1, z: Z1 + 1 }, { x: X1 + 1, z: Z1 + 1 }],
    [{ x: X0 - 1, z: Z0 - 1 }, { x: X0 - 1, z: Z1 + 1 }],
    [{ x: X1 + 1, z: Z0 - 1 }, { x: X1 + 1, z: Z1 + 1 }]
  ]) {
    await fillIn("overworld", { x: lo.x, y: FLOOR, z: lo.z }, { x: hi.x, y: FLOOR + 6, z: hi.z }, "minecraft:barrier");
  }
  await fillIn("overworld", { x: X0 - 1, y: FLOOR, z: Z0 - 1 }, { x: X1 + 1, y: FLOOR, z: Z1 + 1 }, "minecraft:stone");
  await clearSite();
  await over(`kill @e[type=!minecraft:player,${BOX}]`);
  console.log(`${TAG}: the floor laid in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  setArm("fix");
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (griefing) await arena?.cmd(`gamerule mob_griefing ${griefing}`).catch(() => undefined);
  await over(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await over(`forceload remove ${X0 - 1} ${Z0 - 1} ${X1 + 1} ${Z1 + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await over(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  await clearSite();
  forgetShotsHeard(arena.bot);
  forgetBlazeShots(arena.bot);
});

/** Full iron, an iron sword held, a shield in the off hand, food and a pickaxe; `blocks`: 32 cobblestone too. */
async function kit(blocks: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  for (const [slot, item, n] of [[0, "iron_sword", 1], [1, "iron_pickaxe", 1], [2, "cooked_beef", 16], ...(blocks ? ([[3, "cobblestone", 32]] as const) : [])] as const) {
    await arena.cmd(`item replace entity {bot} hotbar.${slot} with minecraft:${item} ${n}`);
  }
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[36]?.name === "iron_sword", "the kit on", 10000);
  bot.setQuickBarSlot(0);
}

async function vitals(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
}

async function setDown(at: { x: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  const there = (): boolean => Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && Math.abs(bot.entity.position.y - FEET) < 0.05 && bot.entity.onGround;
  for (let k = 1; ; k++) {
    await over(`tp ${bot.username} ${at.x} ${FEET} ${at.z} ${yaw} 0`);
    try {
      await eventually(() => there() && bot.blockAt(new Vec3(Math.floor(at.x), FLOOR, Math.floor(at.z)))?.name === "stone", `on the floor at ${at.x}, ${at.z}`, 10000);
      return;
    } catch (error) {
      if (k >= 3) throw error;
    }
  }
}

/** The blaze's UUID as the Owner of the drill's fireballs ("Owner:[I;...]," or "" when not read). */
let owner = "";

async function theBlaze(at: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await over(`summon minecraft:blaze ${at.x} ${at.y} ${at.z} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}"]}`);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "blaze"), "the blaze at the client", 8000);
  const out = await over(`data get entity @e[type=minecraft:blaze,tag=${TAG},limit=1] UUID`).catch(() => "");
  const m = /\[I;\s*(-?\d+),\s*(-?\d+),\s*(-?\d+),\s*(-?\d+)\]/.exec(out);
  owner = m ? `Owner:[I;${m[1]},${m[2]},${m[3]},${m[4]}],` : "";
}

/** A blaze's small fireball from its muzzle at the bot's middle: 0.1 a tick along, acceleration 0.1 (blazeRim29a's). */
async function fireAtBot(blaze: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  if (!bot.entity || bot.health <= 0 || Math.hypot(bot.entity.position.x - blaze.x, bot.entity.position.z - blaze.z) > BLAZE_RANGE) return;
  const from = { x: blaze.x, y: blaze.y + 1.4, z: blaze.z };
  const to = { x: bot.entity.position.x, y: bot.entity.position.y + 0.9, z: bot.entity.position.z };
  const d = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const m = (v: number): string => `${((v / n) * 0.1).toFixed(5)}d`;
  await over(`playsound minecraft:entity.blaze.shoot hostile @a ${blaze.x.toFixed(2)} ${blaze.y.toFixed(2)} ${blaze.z.toFixed(2)} 2 1`);
  await over(`summon minecraft:small_fireball ${from.x.toFixed(2)} ${from.y.toFixed(2)} ${from.z.toFixed(2)} {${owner}Motion:[${m(d.x)},${m(d.y)},${m(d.z)}],acceleration_power:0.1d}`);
}

/** The model's rhythm: a program standing (mc.wait), the model's turn (no program), again, until `until`. */
async function rhythm(until: number, programMs: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, Math.min(programMs, left - 300))}); return "waited";`, { timeoutMs: left + 2000, standstill: false }).catch(() => null);
    if (arena.bot.health <= 0) return;
    await sleep(Math.min(turnMs, Math.max(0, until - Date.now())));
    if (arena.bot.health <= 0) return;
  }
}

for (const kase of ["open", "end", "mob", "wall"]) {
  const arms = kase === "wall" ? (process.env.COVER1_ARMS ? ARMS : ["line", "away", "fix"]) : ARMS.filter((a) => a !== "away");
  for (let rep = 1; rep <= REPS; rep++) {
    for (const arm of arms) {
      test(`${kase} ${arm} ${rep}: shot at by a blaze 46 off on open ground, no cover: take_cover's walk not toward the blaze nor the mobs by the trail`, { skip: !CASES.includes(kase), timeout: WINDOW_MS + 180_000 }, async () => {
        const bot = arena.bot;
        const L = layoutOf(kase === "wall" ? "open" : kase);
        setArm(arm);
        await kit(kase === "wall");
        await setDown(L.start, L.yaw);
        await vitals();
        await theBlaze(L.blaze);
        const lines0 = lines.length;
        const deaths0 = deaths;
        const t0 = Date.now();
        const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
        const off = (p: { x: number; z: number }): number => (bot.entity?.position ? r1(Math.hypot(bot.entity.position.x - p.x, bot.entity.position.z - p.z)) : -1);
        const mobIds = new Set<number>();
        /** The trail's mobs where they are now (they walk), each one's distance; -1 when gone. */
        const mobsOff = (): number[] => [...mobIds].map((id) => (bot.entities[id]?.position ? off(bot.entities[id].position) : -1));
        const started: string[] = [];
        const ended: string[] = [];
        const covers: Array<{ why: string; at: string; outcome: string | null; blaze0: number; blaze1: number | null; mobs0: number[]; mobs1: number[] | null; known: string; ms: number | null; t: number }> = [];
        const hurts: Record<string, number> = {};
        let minHealth = bot.health;
        let minBlaze = 999;
        let minMob = 999;
        let firing = false;
        const onStart = (d: { name: string; why: string }): void => {
          started.push(`${at()} ${d.name}: ${String(d.why).slice(0, 160)}`);
          if (d.name !== "take_cover") return;
          const known = knownHostiles(bot, 32).map((e) => `${e.name} ${r1(e.distance)}`).join(", ");
          covers.push({ why: String(d.why).slice(0, 120), at: `${bot.entity.position.x.toFixed(2)},${bot.entity.position.z.toFixed(2)}`, outcome: null, blaze0: off(L.blaze), blaze1: null, mobs0: mobsOff(), mobs1: null, known, ms: null, t: Date.now() });
        };
        const onEnd = (d: { name: string; outcome: string }): void => {
          ended.push(`${at()} ${d.name}: ${String(d.outcome).slice(0, 220)}`);
          const c = covers[covers.length - 1];
          if (d.name !== "take_cover" || !c || c.outcome !== null) return;
          c.outcome = String(d.outcome).slice(0, 220);
          c.blaze1 = off(L.blaze);
          c.mobs1 = mobsOff();
          c.ms = Date.now() - c.t;
        };
        const client = (bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
        const onDamage = (p: Record<string, unknown>): void => {
          if (p.entityId !== bot.entity?.id) return;
          const direct = bot.entities[Number(p.sourceDirectId ?? 0) - 1]?.name;
          const cause = bot.entities[Number(p.sourceCauseId ?? 0) - 1]?.name;
          const by = direct ?? cause ?? "other";
          hurts[by] = (hurts[by] ?? 0) + 1;
        };
        const onTick = (): void => {
          if (!bot.entity?.position || !firing) return;
          if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
          minBlaze = Math.min(minBlaze, off(L.blaze));
          for (const d of mobsOff()) if (d >= 0) minMob = Math.min(minMob, d);
        };
        bot.on("reaction_start" as never, onStart as never);
        bot.on("reaction_end" as never, onEnd as never);
        bot.on("physicsTick", onTick);
        client.on("damage_event", onDamage);
        const timers: NodeJS.Timeout[] = [];
        let sound: NodeJS.Timeout | null = null;
        try {
          // The walk with the reflexes on: the trail is theirs.
          arena.body.reflexes.start();
          await sleep(500);
          const walk = await arena.body.runProgram(`await mc.goTo({x:${Math.floor(L.end.x)},y:${FEET},z:${Math.floor(L.end.z)}},{range:0,timeoutMs:40000}); return mc.observe().position;`, { timeoutMs: 45000, standstill: false }).catch(() => null);
          assert.ok(off(L.end) <= 1.5, `the walk came to its end: ${off(L.end)} off it (${walk?.status ?? "no result"})`);
          if (kase === "wall") {
            // cm4gd-03's stand: 0.3 off the cell's middle toward the blaze, the box 0.1 into the cell the wall goes into; held
            // there against the fireball's push (less than a block from the walk's end: the trail and its standing go on).
            await arena.cmd("attribute {bot} minecraft:knockback_resistance base set 1");
            const z = L.end.z + 0.3;
            await over(`tp ${bot.username} ${L.end.x} ${FEET} ${z.toFixed(2)}`);
            await eventually(() => Math.abs(bot.entity.position.z - z) < 0.02 && bot.entity.onGround, "across the border", 8000);
          }
          const before = Object.keys(bot.entities).map(Number);
          for (const m of L.mobs) {
            const nbt = `{PersistenceRequired:1b,${m.ai ? "Silent:1b" : "NoAI:1b"},Tags:["${TAG}"]}`;
            await summonArmed(over, `summon minecraft:${m.kind} ${m.x} ${FEET} ${m.z} ${nbt}`);
          }
          await eventually(() => Object.values(bot.entities).filter((e) => !before.includes(e.id) && L.mobs.some((m) => m.kind === e.name)).length >= L.mobs.length, "the trail's mobs at the client", 8000);
          for (const e of Object.values(bot.entities)) if (!before.includes(e.id) && L.mobs.some((m) => m.kind === e.name)) mobIds.add(e.id);
          // A mob without AI is made known by its sound (heard with an open line: mobKnown.ts), as a player hears it behind him.
          const loud = L.mobs.filter((m) => !m.ai);
          if (loud.length) {
            const say = (): void => {
              for (const m of loud) void over(`playsound minecraft:entity.${m.kind}.ambient hostile @a ${m.x} ${FEET + 1} ${m.z} 2 1`).catch(() => undefined);
            };
            say();
            sound = setInterval(say, 1500);
          }
          // Standing in a program's wait, as the run's bot at its bridge's block, 2 s before the first salvo.
          const until = Date.now() + 2000 + WINDOW_MS;
          for (let t = 2000; t < 2000 + WINDOW_MS - 4000; t += 8000) for (let k = 0; k < 3; k++) timers.push(setTimeout(() => void fireAtBot(L.blaze).catch(() => undefined), t + k * 300));
          timers.push(setTimeout(() => void (firing = true), 2000));
          const start = bot.entity.position.clone();
          console.log(`${TAG}: ${kase} ${arm} ${rep} at (${r1(start.x)},${r1(start.y)},${r1(start.z)}) h${r1(bot.health)}, the blaze ${off(L.blaze)} off, the trail's mobs ${mobsOff().join(", ")} off, owner ${owner ? "set" : "none"}`);
          if (bot.health > 0) await rhythm(until, 6000, 4000);
        } finally {
          for (const t of timers) clearTimeout(t);
          if (sound) clearInterval(sound);
          if (kase === "wall") await arena.cmd("attribute {bot} minecraft:knockback_resistance base set 0").catch(() => undefined);
        }
        await sleep(500);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
        bot.removeListener("reaction_start" as never, onStart as never);
        bot.removeListener("reaction_end" as never, onEnd as never);
        bot.removeListener("physicsTick", onTick);
        client.removeListener("damage_event", onDamage);
        const died = deaths > deaths0;
        const first = covers[0] ?? null;
        const data = {
          covers: covers.length,
          why: first?.why ?? null,
          at: first?.at ?? null,
          outcome: first?.outcome ?? null,
          ms: first?.ms ?? null,
          known: first?.known ?? null,
          blaze: first ? [first.blaze0, first.blaze1, r1(minBlaze)] : null,
          mobs: first ? [first.mobs0, first.mobs1, r1(minMob)] : null,
          hurts,
          minHealth: r1(minHealth),
          died,
          later: covers.slice(1, 4).map((c) => `${c.blaze0}>${c.blaze1}: ${c.outcome}`),
          lines: lines.slice(lines0).slice(0, 10).map((l) => `${((l.t - t0) / 1000).toFixed(2)}s ${l.what}`),
          started: started.slice(0, 14),
          ended: ended.slice(0, 14)
        };
        console.log(`MEASURE ${TAG} ${kase} ${arm} ${rep} ${JSON.stringify(data)}`);
        await over(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
        if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
        assert.ok(first && first.outcome !== null, `take_cover began and ended in the window (started: ${started.join(" | ")})`);
        if (arm === "fix" || (arm === "away" && kase === "wall")) {
          // No take_cover of the rep ended nearer the blaze than it began by more than the way back's slack and a hit's push.
          for (const c of covers) if (c.blaze1 !== null) assert.ok(c.blaze1 >= c.blaze0 - 3, `take_cover ended ${c.blaze1} from the blaze, began ${c.blaze0} from it: ${c.outcome}`);
          if (kase === "mob" && first.mobs1) assert.ok(first.mobs1.every((d) => d < 0 || d >= 7), `take_cover ended ${first.mobs1.join(", ")} from the husk by the trail: ${first.outcome}`);
        }
        if (arm === "fix" && kase === "wall") assert.match(first.outcome ?? "", /built \d blocks of cover/, "the wall from the cell's middle");
      });
    }
  }
}
