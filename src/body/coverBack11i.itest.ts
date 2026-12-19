// Round 11i on the server (docs/phases/11i.md): z10x-s2's death (the line 332614b, server 2, 124.9 min, "doomed to fall by
// Skeleton"). Deep in a huge cave, in full iron with a shield, a stone pickaxe and no sword, the model sent the bot toward a
// water source in the cave's roof (mc.goTo({x:6540,y:-1,z:6090})): the bot swam up the waterfall that hangs free from it
// (a column one block wide, x 6540, z 6091, from y -2 down to the cave floor at -43, open air round it) from y -28 to -16.4,
// where a skeleton on a step of the cave's west wall (6540.6, -13, 6082), 10.6 off across the open cave, hit it: the arrow's
// push carried it out of the column (z 6091.5 to 6092.4 in four ticks); take_cover began ("shot at by skeleton 10.6 blocks
// away across a drop of 21"), walked "back the way it came" to a point 12 down inside the column (10v's pushClearPointBack),
// pressed one tick of keys and ended; the bot fell 25.8 onto the cave floor. The fixture 11i-z10x-column (read on server 2,
// the run's own world, after the run).
//
// Cases (COVER11I names them, a comma list, all by default; COVER11I_REPS the reps of each, default 2; COVER11I_MS a case's
// time, default 30 s):
//   probe  the run's walk with no skeleton: the bot where the model's goTo began (6532.8, -41, 6099.5), the goTo to the source
//          as the model wrote it; the ticks of the climb (no assert).
//   climb  the same walk; the run's first arrow once the bot is in the column at y -16.6 (an arrow the skeleton on its step
//          owns, summoned 2 blocks short of the bot on the line from the skeleton's bow at a bow's speed: its push z+ as the
//          run's), the skeleton's AI on 1.5 s later; after a cut the model's next programs (mc.wait, 4 s after a cut).
//   top    the death's moment alone: the bot set into the column at y -27.9 (the air full) swims up it by the jump key (the
//          walk's climb; the reflexes note the trail) in a program standing (mc.wait), the key let go when the program is cut;
//          the first arrow and the skeleton as in climb.
// One MEASURE line a rep. Asserted (COVER11I_ASSERT, default on) for climb and top: alive. Needs a running server (MC_SERVER,
// under lockrun); the place is laid from the fixture at its own coordinates in the overworld.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.COVER11I ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.COVER11I_REPS ?? 2);
const CHECK = process.env.COVER11I_ASSERT !== "0";
const TREE = process.env.COVER11I_TREE ?? "fix";
const CASE_MS = Number(process.env.COVER11I_MS ?? 30000);
const TAG = "cover11i";

let arena: Arena;
const h = arenaHelpers(() => arena);
const world = (c: string): Promise<string> => inDim("overworld", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;
/** The bot's own velocity packets, read raw (blocks a tick). */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];

const COLUMN = readSite("11i-z10x-column");
const boxOf = (f: typeof COLUMN): string => `x=${f.kept.x0},y=${f.kept.y0},z=${f.kept.z0},dx=${f.kept.x1 - f.kept.x0},dy=${f.kept.y1 - f.kept.y0 + 10},dz=${f.kept.z1 - f.kept.z0}`;

/** Where the model's goTo began, the source it walked to, the waterfall's cell, the skeleton's ledge. */
const START = { x: 6532.8, y: -41, z: 6099.5 };
const SOURCE = { x: 6540, y: -1, z: 6090 };
const FALL = { x: 6540.5, z: 6091.5 };
const SKELETON = { x: 6540.6, y: -13, z: 6082 };
/** The skeleton's first arrow comes once the bot is this high in the column (the run's hit at -16.4). */
const SHOT_Y = -16.6;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("CoverBackBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("entity_velocity", (p) => {
    const v = p.velocity as { x: number; y: number; z: number } | undefined;
    if (!arena.bot.entity || p.entityId !== arena.bot.entity.id || !v) return;
    if (Math.hypot(v.x, v.z) >= 0.05) pushes.push({ t: Date.now(), x: v.x, y: v.y, z: v.z });
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await world(`kill @e[type=!minecraft:player,${boxOf(COLUMN)}]`).catch(() => undefined);
  await unloadSite((c) => world(c), COLUMN).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z10x-s2's kit: full iron, 3 shields (one in the off hand), a stone pickaxe, no sword, the blocks and food it carried. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("stone_pickaxe");
  await h.give("cobblestone", 64);
  await h.give("cobblestone", 34);
  await h.give("cobbled_deepslate", 30);
  await h.give("cooked_beef", 27);
  await h.give("bucket", 2);
  await h.give("oak_door", 3);
  await h.give("gravel", 16);
  await h.give("shield", 3);
  await readyShield(arena.bot);
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

let laid = false;

/** The place as the fixture has it: laid once a file (the run's own world: only what reps changed), patched before each rep. */
async function layTheCave(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    await laySite((c) => world(c), COLUMN);
    laid = true;
  }
  await world(`kill @e[type=!minecraft:player,${boxOf(COLUMN)}]`);
  console.log(`${TAG}: laid z10x's cave in ${Math.round((Date.now() - t0) / 1000)} s`);
}

async function patchTheCave(): Promise<void> {
  const set = await patchSite((c) => world(c), COLUMN, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
}

async function toPlace(p: Vec3Like, yaw = 0): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:overworld run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05 && Math.abs(bot.entity.position.y - p.y) < 1, "at the place", 30000);
}

interface Tick {
  t: number;
  x: number;
  y: number;
  z: number;
  w: boolean;
  g: boolean;
  k: string;
}

interface Watch {
  t0: number;
  ticks: Tick[];
  started: string[];
  ended: string[];
  programs: string[];
  hits: string[];
  minHealth: number;
  highest: number;
  died: boolean;
  falls: string[];
  pushes: string[];
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const pushes0 = pushes.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})`;
  const skeleton = (): string => {
    const e = Object.values(bot.entities).find((x) => x.name === "skeleton" && x.position);
    return e ? `${r1(e.position.distanceTo(bot.entity.position))} off` : "none";
  };
  const w: Watch = { t0, ticks: [], started: [], ended: [], programs: [], hits: [], minHealth: bot.health, highest: bot.entity.position.y, died: false, falls: [], pushes: [], stop: () => undefined };
  const onStart = (d: { name: string; why: string }): void => void w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
  const onEnd = (d: { name: string; outcome: string }): void => void w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 260)}`);
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) w.hits.push(`${at()} ${r1(last)}->${r1(bot.health)} at ${where()} ${bot.entity.onGround ? "ground" : (bot.entity as unknown as { isInWater?: boolean }).isInWater ? "water" : "air"} shield ${bot.usingHeldItem ? "up" : "down"} skeleton ${skeleton()}`);
    last = bot.health;
  };
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${where()}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    const p = bot.entity.position;
    const c = bot.controlState;
    const k = `${c.forward ? "f" : ""}${c.back ? "b" : ""}${c.left ? "l" : ""}${c.right ? "r" : ""}${c.jump ? "j" : ""}${c.sprint ? "s" : ""}${bot.usingHeldItem ? "U" : ""}` || "-";
    w.ticks.push({ t: Date.now() - t0, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100, z: Math.round(p.z * 100) / 100, w: (bot.entity as unknown as { isInWater?: boolean }).isInWater === true, g: bot.entity.onGround, k });
    w.highest = Math.max(w.highest, p.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`);
    w.pushes = pushes.slice(pushes0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
  };
  return w;
}

/** The ticks as the trace's: "t x y z w|a|g keys", from `from` ms on, `n` of them. */
function tickLine(ticks: Tick[], from: number, n: number): string {
  return ticks
    .filter((s) => s.t >= from)
    .slice(0, n)
    .map((s) => `${(s.t / 1000).toFixed(2)} ${s.x} ${s.y} ${s.z} ${s.g ? "g" : s.w ? "w" : "a"} ${s.k}`)
    .join(" | ");
}

/** The first tick after `from` ms out of the water and off the ground above y -38 (off the waterfall into the air). */
function leftTheColumn(ticks: Tick[], from = 0): Tick | undefined {
  let wasIn = false;
  for (const s of ticks) {
    if (s.t < from) continue;
    if (s.w && s.y > -38) wasIn = true;
    else if (wasIn && !s.w && !s.g && s.y > -38) return s;
  }
  return undefined;
}

/** The program the bot stands in until `until`; a cut one is followed by the model's next after `turnMs`. */
async function standing(until: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    const r = await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    if (r?.status === "interrupted") await sleep(turnMs);
    else await sleep(300);
    if (arena.bot.health <= 0) return;
  }
}

async function summonSkeleton(): Promise<void> {
  await summonArmed(world, `summon minecraft:skeleton ${SKELETON.x} ${SKELETON.y} ${SKELETON.z} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[0f,0f],equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "skeleton"), "the skeleton seen", 8000);
}

const wakeSkeleton = (): Promise<string> => world(`execute as @e[type=minecraft:skeleton,tag=${TAG}] run data merge entity @s {NoAI:0b}`).catch(() => "");

/** The skeleton's UUID as an int array ("[I; a, b, c, d]"), for an arrow it owns. */
async function skeletonUuid(): Promise<string> {
  const out = await world(`data get entity @e[type=minecraft:skeleton,tag=${TAG},limit=1] UUID`);
  const m = /\[I;[^\]]*\]/.exec(out);
  if (!m) throw new Error(`the skeleton's UUID: ${out}`);
  return m[0];
}

/**
 * The run's first arrow: the skeleton's own (its owner), from its bow on the ledge at the bot's chest, set 2 blocks short of
 * the bot along that line at a bow's speed (1.6 a tick): it hits within two ticks, the push from the skeleton through the bot
 * (z+, out of the column) as the run's.
 */
async function shootFromTheLedge(uuid: string): Promise<void> {
  const p = arena.bot.entity.position;
  const to = { x: p.x, y: p.y + 1.1, z: p.z };
  const from = { x: SKELETON.x, y: SKELETON.y + 1.5, z: SKELETON.z };
  const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const u = { x: (to.x - from.x) / d, y: (to.y - from.y) / d, z: (to.z - from.z) / d };
  const at = { x: to.x - u.x * 2, y: to.y - u.y * 2, z: to.z - u.z * 2 };
  const v = (n: number): string => `${(n * 1.6).toFixed(4)}d`;
  await world(`summon minecraft:arrow ${at.x.toFixed(3)} ${at.y.toFixed(3)} ${at.z.toFixed(3)} {Motion:[${v(u.x)},${(u.y * 1.6 + 0.05).toFixed(4)}d,${v(u.z)}],Owner:${uuid},damage:2.0d,pickup:0b}`);
}

for (const kind of ["probe", "climb", "top"] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    const title =
      kind === "probe"
        ? "the run's walk up the waterfall to the source, no skeleton: the climb's ticks"
        : kind === "climb"
          ? "the run's walk up the waterfall, the skeleton's arrow at y -16.6 in the column, then its AI on: alive"
          : "swimming up the waterfall from y -27.9, the skeleton's arrow at y -16.6, then its AI on: alive";
    test(`${kind} ${rep}: ${title}`, { skip: !want(kind), timeout: 300_000 }, async () => {
      const bot = arena.bot;
      await layTheCave();
      await kit();
      // The patch and the heal on the cave floor where the walk began (in the water the air would run low meanwhile).
      await toPlace(START, 0);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await patchTheCave();
      await toPlace(START, 0);
      await heal();
      await eventually(() => (bot.oxygenLevel ?? 20) >= 20, "the air full", 15000).catch(() => undefined);
      if (kind === "top") await toPlace({ x: FALL.x, y: -27.9, z: FALL.z }, 0);
      await world(`kill @e[type=!minecraft:player,${boxOf(COLUMN)}]`);
      await sleep(300);
      const uuid = kind !== "probe" ? (await summonSkeleton(), await skeletonUuid()) : "";
      // The cave is dark: what spawns in it is swept (the tagged skeleton and the arrows kept).
      const sweep = setInterval(() => {
        void world(`kill @e[type=!minecraft:player,tag=!${TAG},type=!minecraft:item,type=!minecraft:arrow,${boxOf(COLUMN)}]`).catch(() => undefined);
      }, 1500);
      const w = watch();
      const log = (arena.body as unknown as { events: { cursor(): number; since(c: number): Array<{ t: number; type: string; name?: string; detail?: string }> } }).events;
      const cursor = log.cursor();
      // The first arrow once the bot is in the column at the run's height (rising), then the skeleton's AI on.
      let shot = -1;
      const shooter = setInterval(() => {
        const q = bot.entity.position;
        if (shot < 0 && kind !== "probe" && q.y >= SHOT_Y && Math.hypot(q.x - FALL.x, q.z - FALL.z) < 0.4 && (bot.entity as unknown as { isInWater?: boolean }).isInWater === true) {
          shot = Date.now() - w.t0;
          void shootFromTheLedge(uuid)
            .then(() => sleep(1500))
            .then(() => wakeSkeleton())
            .catch((error) => console.log(`${TAG}: the shot failed: ${String(error)}`));
        }
      }, 20);
      arena.body.reflexes.start();
      const until = Date.now() + CASE_MS;
      try {
        if (kind === "top") {
          // The walk's climb up the waterfall: the jump key held in the column until the program is cut (the walk's keys
          // were held until the cut in the run).
          let cut = false;
          const program = arena.body
            .runProgram(`await mc.wait(${CASE_MS - 500}); return "waited";`, { timeoutMs: CASE_MS + 2000 })
            .catch(() => null)
            .finally(() => {
              cut = true;
            });
          const climbUntil = Date.now() + 8000;
          while (!cut && Date.now() < climbUntil && bot.health > 0) {
            bot.setControlState("jump", true);
            await sleep(20);
          }
          if (!cut) bot.setControlState("jump", false);
          const r = await program;
          if (r?.status === "interrupted" && bot.health > 0) {
            await sleep(4000);
            await standing(until, 4000);
          }
        } else {
          const r = await arena.body.runProgram(`const r=await mc.goTo({x:${SOURCE.x},y:${SOURCE.y},z:${SOURCE.z}},{range:3,timeoutMs:60000});\nreturn {r,p:mc.observe().position};`, { timeoutMs: kind === "probe" ? 70000 : CASE_MS }).catch(() => null);
          if (kind === "probe") console.log(`${TAG}: probe's goTo: ${JSON.stringify(r).slice(0, 600)}`);
          if (kind === "climb" && r?.status === "interrupted" && bot.health > 0) {
            await sleep(4000);
            await standing(until, 4000);
          }
        }
      } finally {
        clearInterval(sweep);
        clearInterval(shooter);
      }
      await sleep(1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.clearControlStates();
      w.stop();
      const p = bot.entity.position;
      const left = leftTheColumn(w.ticks, kind === "probe" ? 0 : Math.max(0, shot - 1000));
      const firstCover = w.started.find((s) => / take_cover /.test(s)) ?? "";
      result(kind, rep, {
        died: w.died,
        falls: w.falls,
        minHealth: r1(w.minHealth),
        highest: r1(w.highest),
        at: `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`,
        shot: shot >= 0 ? `${(shot / 1000).toFixed(2)}s` : null,
        hits: w.hits.slice(0, 6),
        leftColumn: left ? `${(left.t / 1000).toFixed(2)}s (${left.x},${left.y},${left.z}) ${left.k}` : null,
        aroundShot: shot >= 0 ? tickLine(w.ticks, shot - 100, 45) : "",
        climb: kind === "probe" ? tickLine(w.ticks.filter((_, i) => i % 5 === 0), 0, 200) : "",
        cover: firstCover,
        breakFall: log
          .since(cursor)
          .filter((e) => e.type === "reflex" && e.name === "break_fall")
          .map((e) => `${((e.t - w.t0) / 1000).toFixed(2)}s ${String(e.detail).slice(0, 260)}`),
        pushes: w.pushes.slice(0, 6),
        started: w.started.slice(0, 10),
        ended: w.ended.slice(0, 10),
        programs: w.programs.slice(0, 8)
      });
      await world(`kill @e[type=!minecraft:player,${boxOf(COLUMN)}]`);
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK && kind !== "probe") assert.ok(!w.died, "alive");
    });
  }
}
