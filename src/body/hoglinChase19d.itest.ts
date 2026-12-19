// Round 19d on the server (docs/phases/19d.md): z19e-s6's death (the line e8efd24d, server 6, 173.6 min, "tried to swim in
// lava"). On a crimson shelf 29 over a lava lake in the Nether, full iron with a golden helmet, an iron sword, 3 shields, the
// model's program attacked a hoglin that had struck the bot twice (`mc.attack(id)`): the chase walked 3.5 east to the shelf's
// step down where the hoglin stood, its blow (the shield down) threw the bot onto the rim of a ledge below, and its next one,
// blocked, pushed it over: 28.9 into the lava. The place (fixtures/sites/19d-z19e-s6-rim, read offline from
// server-data-6/world.z19e-s6-death), laid at its own coordinates in the server's Nether.
//
// The cases (HOGLIN19D names them, a comma list, default chase; HOGLIN19D_REPS the reps of each, default 6):
//   chase   the run's: the bot where the program began (1024.4, 59, 2113.8) facing east, the run's kit, health 20, food 20,
//           vanilla perception, the reflexes and the standstill watch on; a hoglin where the run's stood (1029.3, 58, 2114):
//           in the run it stood there from its blow at 173.24 min to its blow at 173.41 while the chase came to it, so its AI
//           comes on once the bot is within WAKE_ACROSS of it (or WAKE_MS after the program's start); the model's program
//           (`mc.nearbyEntities` for the hoglin, `mc.attack` on it), then a wait program for the rest of the window
//           (HOGLIN19D_WINDOW_MS, default 30000), as the model's next turns.
//   awake   the same, the hoglin's AI on as the program begins (it comes at the bot).
//   rim     where the run's blow threw the bot: the very rim of the ledge below (1027.9, 57, 2118.1; its box 0.2 over the floor),
//           the lava 26 under the open side, facing north to the hoglin, its AI on as the program begins (the run's hoglin came
//           at it there: its next blow, blocked, pushed the bot over); the same program. The attack's stand at the rim: with
//           the hoglin 4.3 off, mc.attack's first shield fight (5j), which does not mark the bot as fighting, so the defend
//           reflex takes the hoglin over within a second (in both arms).
//   rimfar  the same rim, the hoglin 5.2 off to the north (RIM_HOGLIN_FAR): past the 5j shield fight's 4.5, so mc.attack's
//           chase runs, the bot marked as fighting (no defend reflex), as the run's chase was when the blow threw the bot there
//           (12h's striker fight held it at the rim).
//   rimdefend  19d2 (docs/phases/19d2.md): the same rim, the hoglin 3.1 off on the step down to the north-north-east
//           (RIM_HOGLIN_NEAR, within the defend reflex's 3.5), awake, no attack: the model's next turn's wait program, so the
//           defend reflex meets it from the start with its own stand (its step out of the push first, edge.ts stepOutOfThePush).
// The arms (HOGLIN19D_ARM "line" or "fix", default fix): attackRim.ts attackRimKnobs.on off (the line) or on.
// 19d2's arms (RIM19D2_ARM "line" or "fix", default fix): fightEdge.ts rimStepKnobs.fast off (the line: the step out of the push
// with the shield up the whole way, at a fifth of the pace) or on (the full pace with the shield down where even the hoglin's
// blocked blow carries the bot over). Each MEASURE line carries both arms. "safeAt": the first time on the ground at a stand
// where the nearest hoglin's blocked blow (11d's reading) no longer carries the bot over, "openSafeAt" its open blow too.
// One MEASURE line a rep: died, the falls of 4 and more and into what, ticks in the lava, the lowest point (from the start),
// the lowest health, the program's outcome and words, the hoglin's blows (from where, the bot's place, the shield), the
// reactions, the fix's holds and steps (attack_rim), the hoglin left. Asserted (HOGLIN19D_ASSERT, default on with the fix):
// alive, no fall into the lava. Needs a running server (MC_SERVER, under lockrun):
//   HOGLIN19D_ARM=line npx tsx tools/coordinator/lockrun.ts 6 "19d chase line" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/body/hoglinChase19d.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { attackRimKnobs, rimPushAt } from "./attackRim";
import { blowCarriesOver, rimStepKnobs } from "./fightEdge";
import { recordFalls, type FallRecord } from "./fallLog";
import { inLavaNow } from "./lavaEscape";
import { nearbyEntities } from "./observe";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.HOGLIN19D ?? "chase").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.HOGLIN19D_REPS ?? 6);
const ARM = (process.env.HOGLIN19D_ARM ?? "fix").trim().toLowerCase();
/** 19d2: rimStepKnobs.fast's arm. */
const ARM2 = (process.env.RIM19D2_ARM ?? "fix").trim().toLowerCase();
const WINDOW_MS = Number(process.env.HOGLIN19D_WINDOW_MS ?? 30000);
const CHECK = (process.env.HOGLIN19D_ASSERT ?? (ARM === "fix" ? "1" : "0")) !== "0";
const TAG = "hoglin19d";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: FallRecord[] = [];
let deaths = 0;

const SITE = readSite("19d-z19e-s6-rim");
const K = SITE.kept;
/** The box and 12 round it, for the sweep of other mobs (a crimson forest's piglins and hoglins). */
const AROUND = `x=${K.x0 - 12},y=${K.y0},z=${K.z0 - 12},dx=${K.x1 - K.x0 + 24},dy=${K.y1 - K.y0 + 20},dz=${K.z1 - K.z0 + 24}`;
/** Ghasts and their fireballs within 100 of the shelf (the open lake). */
const GHASTS = "x=929,y=0,z=2018,dx=200,dy=128,dz=200";

/** Where the model's program began (the fall record's first tick, 173.34 min), and the hoglin then (its blows' records). */
const START = { x: 1024.4, y: 59, z: 2113.8 };
const HOGLIN = { x: 1029.3, y: 58, z: 2114 };
/** rim: where the blow threw the bot (the fall record's ground ticks, 173.42 to 173.44 min). */
const RIM = { x: 1027.9, y: 57, z: 2118.1 };
/** rimfar: the hoglin on the step down north of the rim, 5.2 off (its feet on the nylium at y 57). */
const RIM_HOGLIN_FAR = { x: 1028.5, y: 58, z: 2113.0 };
/** 19d2 rimdefend: the hoglin on the step down north-north-east of the rim, 3.1 off (the defend reflex's 3.5; its feet on the nylium at y 57). */
const RIM_HOGLIN_NEAR = { x: 1029.0, y: 58, z: 2115.2 };

/**
 * chase: the hoglin's AI on once the bot is this near it across (the defend reflex's range: the chase at a sprint is at its
 * reach, HOGLIN_REACH 1.83, some 0.3 s later, where the run's blow came), or this long after the start.
 */
const WAKE_ACROSS = 3.5;
const WAKE_MS = 8000;

/** The model's program (turn 174), as it wrote it. */
const PROGRAM = `const mobs = mc.nearbyEntities({maxDistance:16, name:'hoglin'});
if (!mobs.length) return 'No hoglin in sight';
const r = await mc.attack(mobs[0].id);
log(r.killed, r.collected);
return {health:mc.observe().health, inventory:mc.inventory()};`;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${ARM}/${ARM2} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  attackRimKnobs.on = ARM === "fix";
  rimStepKnobs.fast = ARM2 === "fix";
  arena = await openArena("HoglinChaseBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  attackRimKnobs.on = true;
  rimStepKnobs.fast = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), SITE).catch(() => undefined);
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

/** z19e-s6's kit at 173.3 min (worn: a golden helmet, iron chest, legs and boots; a shield in the off hand). */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("iron_pickaxe");
  await h.give("shield", 3);
  for (let i = 0; i < 4; i++) await h.give("netherrack", 64);
  await h.give("cooked_porkchop", 29);
  await h.give("cooked_chicken", 16);
  await h.give("water_bucket");
  await h.give("oak_door", 3);
  await h.give("oak_boat", 2);
  await h.give("oak_log", 7);
  await h.give("crafting_table");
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

async function layThePlace(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    const n = await laySite((c) => nether(c), SITE);
    laid = true;
    console.log(`${TAG}: laid z19e-s6's shelf (${n} commands) in ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  await nether(`kill @e[type=!minecraft:player,${AROUND}]`);
}

async function patchThePlace(): Promise<void> {
  const set = await patchSite((c) => nether(c), SITE, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
}

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

interface Watch {
  falls: string[];
  fallTicks: string;
  lavaTicks: number;
  lavaWith: string;
  lowest: number;
  minHealth: number;
  died: boolean;
  blows: string[];
  started: string[];
  ended: string[];
  programs: string[];
  rim: string[];
  holds: number;
  /** The hoglin's blows that came at a stand where its open blow's push carries the bot over (11d's reading). */
  inPush: number;
  /** 19d2: the defend's stands (push_stand), the rim guard's words (rim_fence) and its steps back in (rim_centre). */
  stands: string[];
  /** 19d2: the first time (s) on the ground out of the nearest hoglin's blocked blow's push (11d's reading), and out of its open one too. */
  safeAt: number | null;
  openSafeAt: number | null;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const rel = (p: Vec3Like): string => `(${r1(p.x - START.x)},${r1(p.y - START.y)},${r1(p.z - START.z)})`;
  const hoglin = (): { d: number; p: Vec3Like } | null => {
    const e = Object.values(bot.entities)
      .filter((x) => x.name === "hoglin" && x.position)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
    return e ? { d: r1(e.position.distanceTo(bot.entity.position)), p: e.position.clone() } : null;
  };
  let current: string | null = null;
  const w: Watch = { falls: [], fallTicks: "", lavaTicks: 0, lavaWith: "", lowest: bot.entity.position.y, minHealth: bot.health, died: false, blows: [], started: [], ended: [], programs: [], rim: [], holds: 0, inPush: 0, stands: [], safeAt: null, openSafeAt: null, stop: () => undefined };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    const g = hoglin();
    w.started.push(`${at()} ${d.name} ${rel(bot.entity.position)} h${r1(bot.health)} hoglin ${g?.d ?? "?"}: ${String(d.why).slice(0, 150)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${rel(bot.entity.position)}: ${String(d.outcome).slice(0, 200)}`);
  };
  let last = bot.health;
  // The bot's place a tick before (the blow's push may have moved it by the health's packet).
  let before = bot.entity.position.clone();
  let beforeGround = bot.entity.onGround;
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) {
      const g = hoglin();
      const lava = !!(bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava;
      if (!lava && g && g.d < 5) {
        // 11d's reading of its open blow at the stand it struck (attackRim.ts rimPushAt): a blow taken in the push.
        const inPush = beforeGround && rimPushAt((q) => bot.blockAt(q), before, { x: g.p.x, y: g.p.y, z: g.p.z, name: "hoglin" }, last);
        if (inPush) w.inPush += 1;
        w.blows.push(`${at()} from ${g.d} hoglin ${rel(g.p)} bot ${rel(before)} ${beforeGround ? "ground" : "air"}${inPush ? " IN ITS PUSH" : ""} ${current ?? "program"} shield ${bot.usingHeldItem ? "up" : "down"}`);
      }
    }
    last = bot.health;
  };
  const onProgram = (): void => void w.programs.push(`${at()} start ${rel(bot.entity.position)}${inLavaNow(bot) ? " IN LAVA" : ""}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${rel(bot.entity.position)}`);
  const onRim = (d: { held: boolean; at: Vec3Like; mob?: Vec3Like; step?: string; clear?: boolean }): void => {
    if (d.held) {
      if (w.holds === 0) w.rim.push(`${at()} first hold at ${rel(d.at)}, the hoglin ${d.mob ? rel(d.mob) : "?"}`);
      w.holds += 1;
    } else w.rim.push(`${at()} step at ${rel(d.at)} clear ${d.clear}: ${String(d.step).slice(0, 160)}`);
  };
  const hogAt = (): string => {
    const g = hoglin();
    return g ? `hoglin ${rel(g.p)} ${g.d}` : "no hoglin";
  };
  const onStand = (d: { feet: Vec3Like; cell: Vec3Like | null; push: string | null; reach: number; blocked: boolean }): void =>
    void w.stands.push(`${at()} stand from ${rel(d.feet)} reach ${d.reach}${d.blocked ? " shield" : ""}: ${d.cell ? `(${d.cell.x},${d.cell.y},${d.cell.z}) ${d.push}` : "none"}; ${hogAt()}`);
  const onStep = (d: { cell: Vec3Like; far: boolean; fast: boolean; raisedAfter: number | null; ms: number; there: boolean }): void =>
    void w.stands.push(`${at()} step end ${rel(bot.entity.position)} to (${d.cell.x},${d.cell.y},${d.cell.z})${d.far ? " walk" : ""}${d.fast ? ` fast, shield up after ${d.raisedAfter ?? "never"}` : ""} in ${d.ms} ms${d.there ? "" : " NOT THERE"}; ${hogAt()}`);
  const onFence = (d: string): void => void w.stands.push(`${at()} rim ${rel(bot.entity.position)}: ${String(d).slice(0, 160)}; ${hogAt()}`);
  const onCentre = (d: { phase: string; target: { x: number; z: number }; off: number; ms: number }): void =>
    void w.stands.push(`${at()} centre ${d.phase} ${rel(bot.entity.position)} off ${Math.round(d.off * 100) / 100}${d.ms ? ` ${d.ms}ms` : ""}; ${hogAt()}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    before = bot.entity.position.clone();
    beforeGround = bot.entity.onGround;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    // 19d2: the time to a safe stand (the hoglin alive within 8).
    if ((w.safeAt === null || w.openSafeAt === null) && bot.entity.onGround && bot.health > 0) {
      const g = hoglin();
      if (g && g.d < 8) {
        const mob = { x: g.p.x, y: g.p.y, z: g.p.z, name: "hoglin" };
        const look = (q: Vec3) => bot.blockAt(q);
        const s = Math.round((Date.now() - t0) / 10) / 100;
        if (w.safeAt === null && !blowCarriesOver(look, bot.entity.position, mob, bot.health, true)) w.safeAt = s;
        if (w.openSafeAt === null && !blowCarriesOver(look, bot.entity.position, mob, bot.health)) w.openSafeAt = s;
      }
    }
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) {
      if (w.lavaTicks === 0) {
        const g = hoglin();
        w.lavaWith = `${at()} ${g ? `the hoglin ${g.d} off` : "no hoglin alive"}`;
      }
      w.lavaTicks += 1;
    }
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("attack_rim" as never, onRim as never);
  bot.on("push_stand" as never, onStand as never);
  bot.on("push_step" as never, onStep as never);
  bot.on("rim_fence" as never, onFence as never);
  bot.on("rim_centre" as never, onCentre as never);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("attack_rim" as never, onRim as never);
    bot.removeListener("push_stand" as never, onStand as never);
    bot.removeListener("push_step" as never, onStep as never);
    bot.removeListener("rim_fence" as never, onFence as never);
    bot.removeListener("rim_centre" as never, onCentre as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from ${rel(f.from)} into ${f.landedIn}`);
    const first = falls.slice(falls0).find((f) => f.blocks >= 4);
    const lastGround = first ? first.ticks.map((t) => t.split(" ")[4]).lastIndexOf("g") : -1;
    w.fallTicks = first ? first.ticks.slice(Math.max(0, lastGround - 12), lastGround + 4).join(" | ") : "";
  };
  return w;
}

/** The model's next turns: a wait program until `until`; a cut one is followed by the next after `turnMs`. */
async function standing(until: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    const r = await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    if (r?.status === "interrupted") await sleep(turnMs);
    else await sleep(300);
    if (arena.bot.health <= 0) return;
  }
}

for (const kind of ["chase", "awake", "rim", "rimfar", "rimdefend"] as const) for (let rep = 1; rep <= REPS; rep++) {
  test(`${kind} ${rep}: z19e-s6's shelf over the lava lake, the model's mc.attack on the hoglin at the step down: no fall`, { skip: !ONLY.includes(kind), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    await layThePlace();
    await kit();
    const onRim = kind === "rim" || kind === "rimfar" || kind === "rimdefend";
    const from = onRim ? RIM : START;
    const yaw = onRim ? 180 : -90;
    const hoglinAt = kind === "rimfar" ? RIM_HOGLIN_FAR : kind === "rimdefend" ? RIM_HOGLIN_NEAR : HOGLIN;
    await toPlace(from, yaw);
    await eventually(() => bot.entity.onGround, "on the ground", 10000);
    await patchThePlace();
    await toPlace(from, yaw);
    await eventually(() => bot.entity.onGround, "on the ground", 10000);
    await heal();
    await nether(`kill @e[type=!minecraft:player,${AROUND}]`);
    await sleep(500);
    await nether(`summon minecraft:hoglin ${hoglinAt.x} ${hoglinAt.y} ${hoglinAt.z} {NoAI:1b,PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"],Rotation:[90f,0f]}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "hoglin"), "the hoglin seen", 5000);
    await bot.lookAt(new Vec3(hoglinAt.x, hoglinAt.y + 1, hoglinAt.z), true);
    // The program's look (vanilla perception): the hoglin in sight before it begins.
    await eventually(() => nearbyEntities(bot, { maxDistance: 16, name: "hoglin" }).length > 0, "the hoglin in sight", 5000);
    const sweepGhasts = (): void => {
      void nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
      void nether(`kill @e[type=minecraft:fireball,${GHASTS}]`).catch(() => undefined);
    };
    sweepGhasts();
    const sweep = setInterval(() => {
      void nether(`kill @e[type=!minecraft:player,type=!minecraft:hoglin,type=!minecraft:item,${AROUND}]`).catch(() => undefined);
      void nether(`kill @e[type=minecraft:hoglin,tag=!${TAG},${AROUND}]`).catch(() => undefined);
      sweepGhasts();
    }, 1500);
    const w = watch();
    arena.body.reflexes.start();
    const until = Date.now() + WINDOW_MS;
    let outcome = "";
    const wake = (): Promise<string> => nether(`execute as @e[type=minecraft:hoglin,tag=${TAG}] run data merge entity @s {NoAI:0b}`).catch(() => "");
    let woke = "";
    const t0 = Date.now();
    const waker =
      kind === "chase"
        ? setInterval(() => {
            // The nearest hoglin (the client keeps wild ones further off in its list too).
            const g = Object.values(bot.entities)
              .filter((e) => e.name === "hoglin" && e.position)
              .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
            const across = g ? Math.hypot(g.position.x - bot.entity.position.x, g.position.z - bot.entity.position.z) : 99;
            if (!woke && (across <= WAKE_ACROSS || Date.now() - t0 >= WAKE_MS)) {
              woke = `${((Date.now() - t0) / 1000).toFixed(2)}s ${across <= WAKE_ACROSS ? `the bot ${r1(across)} across` : "by the time"}`;
              void wake();
            }
          }, 50)
        : null;
    try {
      if (kind !== "chase") {
        woke = "0s at the start";
        void wake();
      }
      // 19d2 rimdefend: no attack, the wait programs from the start (the defend reflex's own stand).
      if (kind === "rimdefend") outcome = "no attack: wait programs";
      else {
        const r = await arena.body.runProgram(PROGRAM, { timeoutMs: 90000 }).catch((e: unknown) => null);
        outcome = r ? `${r.status}: ${JSON.stringify(r.error ?? r.logs).slice(0, 500)}` : "the program threw";
      }
      if (bot.health > 0) await standing(until, 4000);
    } finally {
      clearInterval(sweep);
      if (waker) clearInterval(waker);
      if (!woke) void wake();
    }
    await sleep(1500);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    w.stop();
    const left = (await nether(`execute if entity @e[type=minecraft:hoglin,tag=${TAG},${AROUND}]`).catch(() => "")).match(/Count: (\d+)/)?.[1] ?? "0";
    const p = bot.entity.position;
    result(kind, rep, {
      died: w.died,
      falls: w.falls,
      lavaTicks: w.lavaTicks,
      lavaWith: w.lavaWith,
      lowest: r1(w.lowest - START.y),
      minHealth: r1(w.minHealth),
      at: `(${r1(p.x - START.x)},${r1(p.y - START.y)},${r1(p.z - START.z)})`,
      hoglinLeft: left,
      outcome,
      woke,
      blowsInPush: w.inPush,
      safeAt: w.safeAt,
      openSafeAt: w.openSafeAt,
      holds: w.holds,
      rim: w.rim.slice(0, 6),
      stands: w.stands.slice(0, 16),
      blows: w.blows.slice(0, 8),
      started: w.started,
      ended: w.ended,
      programs: w.programs,
      fallTicks: w.fallTicks
    });
    await nether(`kill @e[type=!minecraft:player,${AROUND}]`);
    if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
    if (CHECK) {
      assert.ok(!w.died, "alive");
      assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
      assert.equal(w.lavaTicks, 0, "never in the lava");
    }
  });
}
