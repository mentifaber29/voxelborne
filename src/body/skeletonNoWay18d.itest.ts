// Server tests of round 18d (docs/phases/18d.md). The owner's word (2026-12-03, on 17a2's open point 4, translated): "a
// skeleton there is no way to, he should give up on: not just stand there and let himself be shot". The pillager has had its
// give-up since 17a (pillagers.ts closeInWanted: 3 s out of reach, then out of its sight); a skeleton had none: with no way
// to it the pathfinder walks the bot to the nearest it gets (its best node) and stops there, out of the sword's reach; the
// defend reflex's chase stood there for its 8 s, the next arrow started it again; 8v's cycle (a shield carried) lost it
// standing and blocked again, round after round, unless 9z's drop lay on the straight way.
//
// The field (a floor of stone 12 deep, barriers round it, lit), the skeleton pinned in its place (its movement speed 0: it
// turns, draws and shoots but takes no step; on the pillar's column a back-off or a strafe took it over the edge in the
// probe; set back by a tp once it is 1.2 from it) and set on the bot, the model's rhythm (a program of 6 s, mc.wait, then 4 s of the model's turn, again and again;
// the reflexes cut them as they would the model's), SKEL18D_MS long (default 45 s). The bot comes from behind a wall of
// stone (x -2 to 2, z -10, 3 high) round its east end to the field's middle at z -1 (the reflexes' trail: the cover the way
// knows), facing the skeleton:
//   pillar  the skeleton on a pillar 5 high, 7 across from the bot: a column 1 by 1 (x 0, z 6) on a base 3 by 3 and 2 high
//           (x -1 to 1, z 5 to 7), of bedrock (a pillar the fight's walk can dig a stair into has a way up). At the base's
//           foot, the nearest the bot gets, its eyes are 3.4 under the skeleton's feet and 2 across, out of the sword's reach
//           and in its sight (at the foot of a sheer pillar the pillar's own top hides the bot: the probe's first place, a
//           pillar 3 by 3 and 5 high of stone, had it so), and no way up (the fight's walk builds no tower);
//   gap     a trench 5 wide and 11 deep wall to wall (z 0 to 4, 9z's gap5), the skeleton 7 off across it before a far wall;
//   lava    a strip of lava 3 wide at the floor's level wall to wall (z 1 to 3, one deep), the skeleton 7 off across it
//           before the far wall.
// Kits (SKEL18D_KIT): bare (17a2's: a stone sword, no armour, no shield, no blocks; the defend's chase), shield (9z's: an
// iron set, a shield, a stone sword, 64 cobblestone; 8v's cycle). Health 20, food 16.
// Arms (SKEL18D_ARM): line (shooterFight.ts noWayKnobs off: the line's rules), fix (on).
// Measured (one MEASURE line a rep): alive, the lowest health, the arrows it shot, the arrows that hit (the shield up or down
// at each), from its first arrow on ("under fire") the seconds in its sight with it alive and of them stood still on the
// ground (and of those in the defend or the cycle), when the bot was first
// out of its sight after its first arrow, the reactions started (defend, take_cover, fight_shooters) and how they ended, the
// programs that ran.
// SKEL18D names the cases (default pillar,gap), SKEL18D_REPS the reps (default 1). Needs a running server (MC_SERVER, under
// lockrun): npx tsx tools/coordinator/lockrun.ts 7 "18d pillar" --limit 60 -- npx tsx --test --test-concurrency=1
// --test-force-exit src/body/skeletonNoWay18d.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { noWayKnobs } from "./shooterFight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.SKEL18D ?? "pillar,gap").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.includes(name);
const REPS = Number(process.env.SKEL18D_REPS ?? 1);
const CASE_MS = Number(process.env.SKEL18D_MS ?? 45000);
const KIT = (process.env.SKEL18D_KIT ?? "bare").trim().toLowerCase();
const ARM = (process.env.SKEL18D_ARM ?? "fix").trim().toLowerCase();
if (KIT !== "bare" && KIT !== "shield") throw new Error(`no kit ${KIT}`);
if (ARM !== "line" && ARM !== "fix") throw new Error(`no arm ${ARM}`);
const r1 = (v: number): number => Math.round(v * 10) / 10;
/** The model's program and its turn between programs. */
const PROGRAM_MS = 6000;
const MODEL_TURN_MS = 4000;
const TAG = "Skel18d";
/** A skeleton's eyes over its feet. */
const SKELETON_EYE = 1.74;

// ---- the field --------------------------------------------------------------------------------------------------

/** The field's origin: its floor's top at N.y - 1; the bot faces +z. */
const N = { x: 7300, y: 150, z: 7900 };
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const FX = 22;
const LO = nat(-FX - 1, -13, -16);
const HI = nat(FX + 1, 9, 13);
/** Where the skeleton stands: on the pillar's top (5 up), else before the far wall. */
const spotOf = (place: string): { x: number; y: number; z: number } => {
  const s = place === "pillar" ? nat(0, 5, 6) : nat(0, 0, 6);
  return { x: s.x + 0.5, y: s.y, z: s.z + 0.5 };
};
/** The bot's way: behind the wall (x -2 to 2, z -10), round its east end, to the field's middle at z -1. */
const WAY: Array<{ x: number; z: number }> = [
  ...[0, 1, 2, 3].map((x) => ({ x, z: -13 })),
  ...[-12, -11, -10, -9, -8].map((z) => ({ x: 3, z })),
  ...[2, 1, 0].map((x) => ({ x, z: -7 })),
  ...[-6, -5, -4, -3, -2, -1].map((z) => ({ x: 0, z }))
];

type Kit = Array<[string, number]>;
const BARE_KIT: Kit = [["stone_sword", 1], ["cooked_beef", 16]];
const SHIELD_KIT: Kit = [["stone_sword", 1], ["iron_pickaxe", 1], ["cobblestone", 64], ["cooked_beef", 16]];

async function fillAll(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** Stone 12 deep, the cover wall, and the case's place; barriers round it; lit. */
async function field(place: string): Promise<void> {
  await h.run(`forceload add ${LO.x} ${LO.z} ${HI.x} ${HI.z}`);
  await h.run(`kill @e[type=!minecraft:player,x=${LO.x},y=${LO.y},z=${LO.z},dx=${HI.x - LO.x},dy=${HI.y - LO.y},dz=${HI.z - LO.z}]`).catch(() => undefined);
  for (let z = LO.z; z <= HI.z; z += 8) await fillAll({ x: LO.x, y: LO.y, z }, { x: HI.x, y: HI.y, z: Math.min(HI.z, z + 7) }, "minecraft:air");
  await fillAll(nat(-FX, -12, -15), nat(FX, -1, 12), "minecraft:stone");
  // The cover the way knows: a wall 5 wide and 3 high.
  await fillAll(nat(-2, 0, -10), nat(2, 2, -10), "minecraft:stone");
  if (place === "pillar") {
    await fillAll(nat(-1, 0, 5), nat(1, 1, 7), "minecraft:bedrock");
    await fillAll(nat(0, 2, 6), nat(0, 4, 6), "minecraft:bedrock");
  }
  else {
    if (place === "gap") await fillAll(nat(-FX, -11, 0), nat(FX, -1, 4), "minecraft:air");
    if (place === "lava") await fillAll(nat(-FX, -1, 1), nat(FX, -1, 3), "minecraft:lava");
    await fillAll(nat(-FX, 0, 7), nat(FX, 3, 12), "minecraft:stone");
  }
  for (const [lo, hi] of [
    [nat(-FX - 1, -12, -16), nat(-FX - 1, 9, 13)],
    [nat(FX + 1, -12, -16), nat(FX + 1, 9, 13)],
    [nat(-FX - 1, -12, -16), nat(FX + 1, 9, -16)],
    [nat(-FX - 1, -12, 13), nat(FX + 1, 9, 13)]
  ]) await fillAll(lo, hi, "minecraft:barrier");
  for (let x = -FX + 3; x <= FX; x += 7) for (let z = -14; z <= 6; z += 7) await fillAll(nat(x, 8, z), nat(x, 8, z), "minecraft:light[level=15]");
}

// ---- the watch ----------------------------------------------------------------------------------------------------

interface Outcome {
  died: boolean;
  by: string;
  lowest: number;
  end: number;
  hits: string[];
  killed: boolean;
  started: string[];
  ended: string[];
  programs: string[];
  programsOk: number;
  /**
   * From its first arrow on (under fire): seconds in the skeleton's sight with it alive; of them stood still on the ground; of
   * them in the defend or the cycle.
   */
  inSight: number;
  stoodInSight: number;
  stoodFighting: number;
  /** The arrows it shot (seen leaving it). */
  arrows: number;
  /** Seconds from the skeleton's first arrow on the bot to the bot first out of its sight (-1: never). */
  firstCover: number;
  outOfSight: boolean;
  where: string;
  track: string[];
}

const skeletons = (): Entity[] => Object.values(arena.bot.entities).filter((e) => e.name === "skeleton" && !!e.position && (e as { health?: number }).health !== 0 && e.isValid !== false);

/** Vanilla's line of sight from the skeleton's eyes to the bot's (the blocks' shapes as the client has them), within 16. */
function seenBy(s: Entity): boolean {
  const bot = arena.bot;
  const from = s.position.offset(0, SKELETON_EYE, 0);
  const to = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(to);
  if (d > 16) return false;
  return !bot.world.raycast(from, to.minus(from).normalize(), d);
}

async function watch(ms: number, spot: { x: number; y: number; z: number }, setOn: () => Promise<void>): Promise<Outcome> {
  const bot = arena.bot;
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const started: string[] = [];
  const ended: string[] = [];
  const hits: string[] = [];
  const programs: string[] = [];
  const track: string[] = [];
  let died = false;
  let lowest = bot.health;
  let last = bot.health;
  let programsOk = 0;
  let sightTicks = 0;
  let stoodTicks = 0;
  let fightTicks = 0;
  let firstHit = 0;
  let firstCover = -1;
  /** Its first arrow (seen leaving it, or the first hit): the fire's start. */
  let fireFrom = 0;
  let arrows = 0;
  const onSpawn = (e: Entity): void => {
    const s = skeletons()[0];
    if (e.name !== "arrow" || !s || !e.position || e.position.distanceTo(s.position) > 3) return;
    arrows += 1;
    fireFrom ||= Date.now();
  };
  let over = false;
  let lastPos = bot.entity.position.clone();
  const onStart = (d: { name: string; why: string }): void => {
    started.push(`${sec()} ${d.name}: ${d.why.slice(0, 200)}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ended.push(`${sec()} ${d.name}: ${(d.outcome ?? "").slice(0, 300)}`);
  };
  const onDeath = (): void => {
    died = true;
  };
  let by = "";
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava/.test(text)) by = text;
  };
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) {
      firstHit ||= Date.now();
      fireFrom ||= Date.now();
      const shield = bot.inventory.slots[45]?.name === "shield" ? (bot.usingHeldItem ? "up" : "down") : "none";
      hits.push(`${sec()} ${r1(last)}->${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")} shield ${shield}`);
    }
    last = bot.health;
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onTick = (): void => {
    const e = bot.entity;
    const s = skeletons()[0];
    const seen = !!s && seenBy(s);
    if (seen && fireFrom) {
      sightTicks += 1;
      if (e.onGround && Math.hypot(e.position.x - lastPos.x, e.position.z - lastPos.z) < 0.05) {
        stoodTicks += 1;
        const r = arena.body.reflexes.reacting;
        if (r === "defend" || r === "fight_shooters") fightTicks += 1;
      }
    } else if (firstHit && firstCover < 0 && s) firstCover = (Date.now() - firstHit) / 1000;
    lastPos = e.position.clone();
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("entitySpawn", onSpawn);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("health", onHealth);
  bot.on("physicsTick", onTick);
  await setOn();
  const hold = setInterval(() => void h.run(`tp @e[type=minecraft:skeleton,tag=${TAG},x=${spot.x},y=${spot.y},z=${spot.z},distance=1.2..] ${spot.x} ${spot.y} ${spot.z}`).catch(() => undefined), 1000);
  const model = (async (): Promise<void> => {
    while (!over && !died) {
      const asked = Date.now();
      const r = await arena.body.runProgram(`await mc.wait(${PROGRAM_MS}); return "waited";`, { timeoutMs: 60000 }).catch((e: unknown) => ({ status: "error", error: { message: String(e) }, durationMs: 0 }) as unknown as Awaited<ReturnType<typeof arena.body.runProgram>>);
      const why = String((r as { error?: { message?: string } }).error?.message ?? "").replace(/\s+/g, " ").slice(0, 120);
      const ran = (r as { durationMs?: number }).durationMs ?? 0;
      programs.push(`${((asked - t0) / 1000).toFixed(1)} asked, held ${((Date.now() - asked - ran) / 1000).toFixed(1)} s, ran ${(ran / 1000).toFixed(1)} s ${r.status}${why ? `: ${why}` : ""}`);
      if (r.status === "ok") programsOk += 1;
      if (over || died) break;
      await sleep(MODEL_TURN_MS);
    }
  })();
  let lastTrack = 0;
  const until = Date.now() + ms;
  try {
    while (Date.now() < until && !died) {
      if (Date.now() - lastTrack >= 2000 && track.length < 80) {
        lastTrack = Date.now();
        const p = bot.entity.position;
        const s = skeletons()[0];
        track.push(`${sec()} (${r1(p.x - N.x)},${r1(p.y - N.y)},${r1(p.z - N.z)}) h${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}${s ? ` sk@${r1(s.position.distanceTo(p))}${seenBy(s) ? " seen" : ""}` : " no skeleton"}`);
      }
      await sleep(100);
    }
  } finally {
    over = true;
    clearInterval(hold);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("physicsTick", onTick);
  }
  const s = skeletons()[0];
  const outOfSight = !s || !seenBy(s);
  const p = bot.entity.position;
  const where = `(${r1(p.x - N.x)}, ${r1(p.y - N.y)}, ${r1(p.z - N.z)})`;
  const end = died ? 0 : r1(bot.health);
  const killed = !/passed/i.test(await h.run(`execute if entity @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => "passed"));
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([model, sleep(8000)]);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { died, by, lowest: died ? 0 : r1(lowest), end, hits, killed, started, ended, programs, programsOk, inSight: r1(sightTicks / 20), stoodInSight: r1(stoodTicks / 20), stoodFighting: r1(fightTicks / 20), arrows, firstCover: firstCover < 0 ? -1 : r1(firstCover), outOfSight, where, track };
}

function report(t: TestContext, place: string, rep: number, o: Outcome): void {
  const label = `${place.toUpperCase()} ${KIT} ${ARM} ${rep}`;
  const down = o.hits.filter((x) => !x.endsWith("shield up")).length;
  const count = (name: string): number => o.started.filter((s) => s.split(" ")[1] === `${name}:`).length;
  const data = {
    died: o.died,
    lowest: o.lowest,
    arrows: o.arrows,
    hits: o.hits.length,
    hitsShieldNotUp: down,
    inSight: o.inSight,
    stoodInSight: o.stoodInSight,
    stoodFighting: o.stoodFighting,
    firstCover: o.firstCover,
    outOfSightAtEnd: o.outOfSight,
    killed: o.killed,
    defend: count("defend"),
    takeCover: count("take_cover"),
    cycle: count("fight_shooters"),
    programsOk: o.programsOk,
    programs: o.programs.length
  };
  const lines = [
    `MEASURE skel18d ${place} ${KIT} ${ARM} ${rep} ${JSON.stringify(data)}`,
    `${label}: ${o.died ? `DIED (${o.by})` : `alive at ${o.end}`}, lowest ${o.lowest}, ${o.arrows} arrows shot, ${o.hits.length} hits (${down} with the shield not up), ${o.killed ? "the skeleton killed" : "the skeleton alive"}, from its first arrow in its sight ${o.inSight} s (stood ${o.stoodInSight} s, ${o.stoodFighting} s of them in defend or fight_shooters), first out of its sight ${o.firstCover} s after its first arrow, at the end ${o.outOfSight ? "out of its sight" : "in its sight"} at ${o.where}, programs ok ${o.programsOk} of ${o.programs.length}`,
    `${label} started: ${o.started.join(" | ")}`,
    `${label} ended: ${o.ended.join(" | ")}`,
    `${label} hits: ${o.hits.join(" | ")}`,
    `${label} programs: ${o.programs.join(" | ")}`,
    `${label} track: ${o.track.join("; ")}`
  ];
  for (const l of lines) {
    t.diagnostic(l);
    console.log(l);
  }
}

// ---- the set-up -----------------------------------------------------------------------------------------------------

async function kit(): Promise<void> {
  const bot = arena.bot;
  const items = KIT === "bare" ? BARE_KIT : SHIELD_KIT;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of items) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => items.every(([item, n]) => inventoryCount(bot, item) >= n), "the kit", 10000);
  if (KIT === "shield") {
    await arena.cmd("item replace entity {bot} armor.head with minecraft:iron_helmet");
    await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
    await arena.cmd("item replace entity {bot} armor.legs with minecraft:iron_leggings");
    await arena.cmd("item replace entity {bot} armor.feet with minecraft:iron_boots");
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await readyShield(bot).catch(() => false);
    await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate", "the kit on", 8000);
  }
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("effect clear {bot}");
}

/** Full health, food 16 with no saturation. */
async function health(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= 16, "food 16", 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await eventually(() => bot.health >= 20, "health full", 8000);
}

/** The skeleton at `spot` with a bow, fireproof, pinned (movement speed 0), held, set on the bot (the bot untouchable meanwhile). */
async function skeletonAt(spot: { x: number; y: number; z: number }): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 6 255 true");
  await h.run(`kill @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => undefined);
  const out = await summonArmed(h.run, `summon minecraft:skeleton ${spot.x} ${spot.y} ${spot.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"],equipment:{mainhand:{id:"minecraft:bow",count:1}}}`);
  assert.match(out, /Summoned/, out);
  await eventually(() => skeletons().length >= 1, "the skeleton at the client", 8000);
  await h.run(`effect give @e[type=minecraft:skeleton,tag=${TAG}] minecraft:fire_resistance infinite 0 true`);
  await h.run(`attribute @e[type=minecraft:skeleton,tag=${TAG},limit=1] minecraft:movement_speed base set 0`);
  await h.run(`damage @e[type=minecraft:skeleton,tag=${TAG},limit=1] 0.5 minecraft:player_attack by ${bot.username}`);
  await sleep(1500);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await sleep(300);
}

/** The field with the case's place; the bot walked its way (the trail) to the field's middle at z -1. */
async function place(name: string): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setPerception(bot, VANILLA);
  await field(name);
  await kit();
  await arena.cmd("time set 18000");
  const start = nat(WAY[0].x, 0, WAY[0].z);
  await h.run(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 0 0`);
  await eventually(() => Math.abs(bot.entity.position.z - (start.z + 0.5)) < 0.2 && bot.entity.onGround, "the bot at the start", 20000);
  await eventually(() => h.nameAt(nat(-2, 1, -10)) === "stone", "the field at the client", 10000).catch(() => undefined);
  await health();
  arena.body.reflexes.start();
  for (const w of WAY.slice(1)) {
    const p = nat(w.x, 0, w.z);
    await h.run(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 0 0`);
    await eventually(() => Math.abs(bot.entity.position.x - (p.x + 0.5)) < 0.2 && Math.abs(bot.entity.position.z - (p.z + 0.5)) < 0.2, `the bot at ${w.x}, ${w.z}`, 8000);
    await sleep(400);
  }
}

before(async () => {
  arena = await openArena("Skel18dBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  Object.assign(noWayKnobs, ARM === "line" ? { defend: false, cycle: false } : { defend: true, cycle: true });
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await h.run(`kill @e[type=minecraft:skeleton,tag=${TAG}]`).catch(() => undefined);
  await h.run(`forceload remove ${LO.x} ${LO.z} ${HI.x} ${HI.z}`).catch(() => undefined);
  await arena?.cmd("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

const WORDS: Record<string, string> = {
  pillar: "the skeleton on a pillar 5 high (a column on a base 2 high), 7 across",
  gap: "the skeleton 7 off across a trench 5 wide and 11 deep wall to wall",
  lava: "the skeleton 7 off across a strip of lava 3 wide wall to wall"
};

for (let rep = 1; rep <= REPS; rep++) {
  for (const name of ["pillar", "gap", "lava"]) {
    test(`18d ${name} ${rep} (${KIT}, ${ARM}): ${WORDS[name]}: measured`, { skip: !want(name), timeout: 300_000 }, async (t) => {
      await place(name);
      const spot = spotOf(name);
      const o = await watch(CASE_MS, spot, () => skeletonAt(spot));
      report(t, name, rep, o);
    });
  }
}
