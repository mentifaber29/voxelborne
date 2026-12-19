// Round 13a (docs/phases/13a.md): z12a-s8's death (line dd97504, server 8, 15.7 min, "EvalBot was slain by Drowned") at its
// own place, laid from the fixture 13a-z12a-s8-shore (read from server 8's region files after the run, the world
// world.z12a-s8-death) at its own coordinates in the test server's overworld: a badlands lake, its water's top cell y 62,
// banks of terracotta and red sand one over the water's top (the stand at 64) round the run's spot (-19938, 62, -18563), a
// beach level with the water 3 east ((-19935, 63, -18565) and on). The run's kit at -10.5 s: no armour, a wooden sword (held),
// a wooden pickaxe, 19 oak planks, 8 oak logs, 3 oak doors, 2 orange terracotta, a crafting table and odds; food 19. Night
// (time 18560: the run's "222 s until day"). Natural spawning off; the mobs summoned (a drowned with nothing in its hands).
// Cases (SHORE13A, a comma list; "edge,corner,attack" by default; SHORE13A_REPS the reps of each, 4):
//   edge    where the run's second flight began (-7.6 s): the bot at the water's edge (-19937.1, 62.9, -18561.7), just off the
//           land, health 20; the drowned 2.5 off at (-19936.1, 60.9, -18560.5). The reflexes only, 40 s.
//   corner  where the run stood from -6.5 s to its death: the bot in the corner of (-19938, 62, -18563) at (-19937.7, 61.9,
//           -18562.7), health 15; the drowned 1.4 off at (-19936.3, 61.4, -18561.3). The reflexes only, 40 s.
//   spider  edge with the run's spider on the shore too (at (-19935.4, 62.6, -18559.3) at -7.6 s). The reflexes only, 40 s.
//   attack  where the first flight left the bot (-10.5 s): on land at (-19935.6, 65, -18565.4), health 20; the drowned in the
//           water 9 off; the model's turn 29 (mc.nearbyEntities, mc.attack on the drowned), then its turn 30 (the spider's:
//           none here) 3 s after it ends. 45 s.
//   low     13a2: where the 13a drill's death on the final merge was turned back (11i's catch at health 3, "a fall of 0 onto
//           red_sand: back into it"): the bot in the water two cells south of the beach's edge, health 7.5, the drowned at hand
//           behind it (0.9 south); its first blow taken with the reflexes off (to 5), then the reflexes only, 30 s: its next
//           blow, a second later, comes as the bot climbs out, the push the catch reads.
//   push    13a2: the catch's own case, made sure of: the bot in the water cell (-19934, 62, -18564) at the beach's edge,
//           health 5, a drowned 2 off south; the moment its feet are out of the water the harness strikes it once for
//           the drowned (`damage ... by` the drowned: its knockback, the push the catch reads, toward the beach). The
//           reflexes only, 30 s. Counted: the catch's "pushed out of the water" in the reactions' ends.
// One SHORE13A line a rep: alive or DIED, the lowest health, the blows, the seconds to the first sample out of the water
// (dry) after the bot was last put in it, the seconds in the water, flight_stall events, the reactions and their ends.
// SHORE13A_TREE names the tree in the lines; SHORE13A_LOG a directory for the per-tick samples. Needs a running server:
//   npx tsx tools/coordinator/lockrun.ts 9 "13a drill" -- npx tsx --test --test-concurrency=1 src/body/shoreDrowned13a.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { eyesInWater, holdsWater } from "./breathing";
import { forgetCaution } from "./caution";
import { stopNavigation } from "./nav";
import { noteNightFlights } from "./nightBelow";
import { setPerception, VANILLA } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.SHORE13A ?? "edge,corner,attack").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.SHORE13A_REPS ?? 4);
const TREE = process.env.SHORE13A_TREE ?? "fix";
const LOG_DIR = process.env.SHORE13A_LOG ?? "";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const SITE = readSite("13a-z12a-s8-shore");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

before(async () => {
  arena = await openArena("Shore13aBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.cmd("time set 6000").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as the run left it: laid once whole, then put back cell by cell; no mob in it. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} -19930.5 ${K.y1 + 20} -18575.5 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  return patched;
}

/** The run's kit at -10.5 s (the wooden sword held), food 19, the health `health`, the bot at `at` facing `yaw` (the game's degrees). */
async function atStart(at: { x: number; y: number; z: number }, yaw: number, health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await arena.cmd("give {bot} minecraft:wooden_sword[minecraft:damage=28]");
  await arena.cmd("give {bot} minecraft:wooden_pickaxe[minecraft:damage=12]");
  for (const [item, n] of [["oak_planks", 19], ["oak_log", 8], ["oak_door", 3], ["orange_terracotta", 2], ["rotten_flesh", 2], ["arrow", 1], ["bone", 1], ["crafting_table", 1], ["red_sand", 1], ["stick", 1], ["string", 1]] as Array<[string, number]>) await h.give(item, n);
  const sword = bot.inventory.items().find((i) => i.name === "wooden_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 2 255 true");
  await eventually(() => bot.food <= 19, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  await arena.cmd("time set 18560");
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.2 && Math.abs(bot.entity.position.z - at.z) < 0.2, "at the start", 10000);
  await arena.cmd("effect clear {bot} minecraft:slow_falling");
  forgetCaution(bot);
  // Each rep a fresh night: the flights of the reps before not counted (go_below's three in 2.6 min came so in the A/B).
  noteNightFlights(bot, []);
}

async function summon(type: string, x: number, y: number, z: number): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${type} ${x} ${y} ${z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["shore13a"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  if (type === "drowned") {
    await ow(`item replace entity @e[tag=shore13a,type=drowned,limit=1,sort=nearest,x=${x},y=${y},z=${z}] weapon.mainhand with minecraft:air`);
    await ow(`item replace entity @e[tag=shore13a,type=drowned,limit=1,sort=nearest,x=${x},y=${y},z=${z}] weapon.offhand with minecraft:air`);
  }
}

/** The bot's box in water: the feet's cell, the eyes', or the cell over the feet (the box's middle). */
function wet(): boolean {
  const bot = arena.bot;
  const p = bot.entity.position;
  return holdsWater(bot.blockAt(p.floored())) || holdsWater(bot.blockAt(p.offset(0, 0.9, 0).floored())) || eyesInWater(bot);
}

interface Rep {
  died: boolean;
  lowest: number;
  blows: number;
  dry: number | null;
  inWater: number;
  stalls: string[];
}

/** The reflexes on (and the programs, the first at once, the next 3 s after each ends): `ms` long or to a death. */
async function measure(name: string, n: number, ms: number, programs: string[] = []): Promise<Rep> {
  const bot = arena.bot;
  const reactions: string[] = [];
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name}: ${String(d.why ?? "").slice(0, 80)}`);
  const ends: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${d.name} -> ${String(d.outcome ?? "").slice(0, 260)}`);
  const stalls: string[] = [];
  const onStall = (why: string): void => void stalls.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${why}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  (bot as unknown as NodeJS.EventEmitter).on("flight_stall", onStall);
  let blows = 0;
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health < health - 0.01 && bot.health > 0) blows++;
    health = bot.health;
  };
  bot.on("health", onHealth);
  const deaths0 = deaths;
  let lowest = bot.health;
  let dry: number | null = null;
  let wetTicks = 0;
  const samples: string[] = [];
  const outcomes: string[] = [];
  const t0 = Date.now();
  try {
    arena.body.reflexes.start();
    let next = 0;
    let running: Promise<void> | null = null;
    let ended = 0;
    const start = (code: string): void => {
      running = arena.body.runProgram(code, { timeoutMs: Math.max(5000, ms - (Date.now() - t0)) }).then(
        (r) => {
          outcomes.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 200)}` : ""}`);
          ended = Date.now();
          running = null;
        },
        (e: unknown) => {
          outcomes.push(`threw: ${String(e).slice(0, 200)}`);
          ended = Date.now();
          running = null;
        }
      );
    };
    if (programs.length > 0) start(programs[next++]);
    while (Date.now() - t0 < ms && deaths === deaths0) {
      lowest = Math.min(lowest, bot.health);
      const w = wet();
      if (w) {
        wetTicks++;
        dry = null;
      } else if (dry === null && bot.entity.onGround) dry = Math.round((Date.now() - t0) / 100) / 10;
      if (!running && next < programs.length && ended > 0 && Date.now() - ended > 3000) start(programs[next++]);
      if (LOG_DIR) {
        const p = bot.entity.position;
        const c = bot.controlState;
        const keys = (["forward", "back", "left", "right", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
        const mobs = Object.values(bot.entities).filter((e) => e !== bot.entity && (e.name === "drowned" || e.name === "spider")).map((e) => `${e.name}:${e.position.distanceTo(p).toFixed(1)}@${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)}`).join(" ");
        samples.push(`${((Date.now() - t0) / 1000).toFixed(1)} ${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)} v ${bot.entity.velocity.x.toFixed(2)},${bot.entity.velocity.y.toFixed(2)},${bot.entity.velocity.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${w ? "WET" : "dry"} hp:${bot.health.toFixed(1)} keys:${keys} yaw:${bot.entity.yaw.toFixed(2)} ${arena.body.reflexes.reacting ?? ""} ${mobs}`);
      }
      await sleep(100);
    }
    if (running) arena.body.interrupt("the drill's time is up");
    await Promise.race([running ?? Promise.resolve(), sleep(5000)]);
    await sleep(300);
  } finally {
    bot.removeListener("health", onHealth);
    (bot as unknown as NodeJS.EventEmitter).removeListener("flight_stall", onStall);
    for (const [e, f] of [["reaction_start", onStart], ["reaction_end", onEnd]] as const) bot.removeListener(e as never, f as never);
    await quiet();
  }
  const died = deaths > deaths0;
  const r: Rep = { died, lowest: died ? 0 : lowest, blows, dry: died ? null : dry, inWater: Math.round(wetTicks) / 10, stalls };
  const line = `SHORE13A ${TREE} ${name} ${n}: ${died ? "DIED" : "alive"}; lowest ${r.lowest.toFixed(1)}; blows ${blows}; dry ${r.dry ?? "never"}; in water ${r.inWater} s; stalls ${stalls.length}${stalls.length ? ` (${stalls.join("; ")})` : ""}; reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")}${outcomes.length ? ` || programs: ${outcomes.join(" | ")}` : ""}`;
  console.log(line);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${TREE}-${name}-${n}.txt`), [line, "", ...samples].join("\n"));
  }
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  return r;
}

/** -7.6 s: the bot at the water's edge just off the land, the drowned 2.5 off. */
const EDGE = { x: -19937.1, y: 62.9, z: -18561.7 };
/** -6.5 s to the death: the corner of (-19938, 62, -18563). */
const CORNER = { x: -19937.7, y: 61.9, z: -18562.7 };
/** 13a2: the water cell at the beach's south edge where the 13a final merge's spider rep was turned back into the water. */
const LOW = { x: -19933.5, y: 62.0, z: -18562.6 };
/** 13a2: the water cell at the beach's edge the catch named in the 13a death (-19934, 62, -18564). */
const PUSH = { x: -19933.5, y: 62.0, z: -18563.5 };

/** 13a2: once the bot's feet are out of the water within `ms`, one blow for the drowned (its knockback, toward the beach). */
function strikeOnClimb(ms: number): { stop: () => void; struck: () => number | null } {
  const bot = arena.bot;
  const t0 = Date.now();
  let at: number | null = null;
  const onTick = (): void => {
    if (at !== null || Date.now() - t0 > ms || !bot.entity) return;
    const p = bot.entity.position;
    if (p.y < 62.95 || holdsWater(bot.blockAt(p.floored()))) return;
    at = Math.round((Date.now() - t0) / 100) / 10;
    void ow("damage {bot} 0.5 minecraft:mob_attack by @e[type=minecraft:drowned,tag=shore13a,limit=1]").catch(() => undefined);
  };
  bot.on("physicsTick", onTick);
  return { stop: () => void bot.removeListener("physicsTick", onTick), struck: () => at };
}

/** -10.5 s: where the first flight left the bot, on land. */
const LAND = { x: -19935.6, y: 65, z: -18565.4 };
/** The run's turn 29: the drowned fought. */
const TURN29 = `const d=mc.nearbyEntities({maxDistance:12,kind:"hostile"}).find(e=>e.name==="drowned");\nif(d) await mc.attack(d.id);\nreturn {inventory:mc.inventory(),position:mc.observe().position};`;
/** The run's turn 30: the spider. */
const TURN30 = `const spider=mc.nearbyEntities({maxDistance:6,kind:"hostile"}).find(e=>e.name==="spider");\nif(spider) await mc.attack(spider.id);\nreturn {inventory:mc.inventory(),health:mc.observe().health,position:mc.observe().position};`;

for (let n = 1; n <= REPS; n++) {
  test(`shore edge ${n}: at the water's edge just off the land, a drowned 2.5 off, the run's kit, night: alive, out of the water`, { skip: !ONLY.includes("edge"), timeout: 300_000 }, async () => {
    await placeBack();
    await atStart(EDGE, 63.9, 20);
    await summon("drowned", -19936.1, 60.9, -18560.5);
    const r = await measure("edge", n, 40000);
    assert.ok(!r.died && r.dry !== null, "alive and out of the water");
  });
  test(`shore corner ${n}: in the corner where the run died, a drowned 1.4 off, health 15: alive, out of the water`, { skip: !ONLY.includes("corner"), timeout: 300_000 }, async () => {
    await placeBack();
    await atStart(CORNER, 63.9, 15);
    await summon("drowned", -19936.3, 61.4, -18561.3);
    const r = await measure("corner", n, 40000);
    assert.ok(!r.died && r.dry !== null, "alive and out of the water");
  });
  test(`shore spider ${n}: the edge with the run's spider on the shore: alive, out of the water`, { skip: !ONLY.includes("spider"), timeout: 300_000 }, async () => {
    await placeBack();
    await atStart(EDGE, 63.9, 20);
    await summon("drowned", -19936.1, 60.9, -18560.5);
    await summon("spider", -19935.4, 62.6, -18559.3);
    const r = await measure("spider", n, 40000);
    assert.ok(!r.died && r.dry !== null, "alive and out of the water");
  });
  test(`shore low ${n}: in the water two cells off the beach, health 5 after the drowned's first blow: alive, out of the water`, { skip: !ONLY.includes("low"), timeout: 300_000 }, async () => {
    await placeBack();
    await atStart(LOW, 0, 7.5);
    await summon("drowned", -19933.4, 61.4, -18561.7);
    // Its first blow with the reflexes still off (7.5 to 5): from then on it is at the bot, and its next, a second later,
    // comes as the bot climbs out (a freshly summoned one had not struck before the bot was out: the first tries).
    const h0 = arena.bot.health;
    await eventually(() => arena.bot.health < h0 - 0.5, "the drowned's first blow", 12000).catch(() => undefined);
    const r = await measure("low", n, 30000);
    assert.ok(!r.died && r.dry !== null, "alive and out of the water");
  });
  test(`shore push ${n}: at the beach's edge at health 5, a blow for the drowned as the feet leave the water: alive, out of the water`, { skip: !ONLY.includes("push"), timeout: 300_000 }, async () => {
    await placeBack();
    await atStart(PUSH, 0, 5);
    await summon("drowned", -19933.5, 61.2, -18561.5);
    const strike = strikeOnClimb(10000);
    let r: Rep;
    try {
      r = await measure("push", n, 30000);
    } finally {
      strike.stop();
    }
    console.log(`SHORE13A-PUSH ${TREE} push ${n}: struck at ${strike.struck() ?? "never"} s`);
    assert.ok(!r.died && r.dry !== null, "alive and out of the water");
  });
  test(`shore attack ${n}: on land where the first flight left the bot, the drowned 9 off in the water, the model's mc.attack on it: alive`, { skip: !ONLY.includes("attack"), timeout: 300_000 }, async () => {
    await placeBack();
    await atStart(LAND, 30, 20);
    await summon("drowned", -19936.5, 61, -18557.5);
    const r = await measure("attack", n, 45000, [TURN29, TURN30]);
    assert.ok(!r.died && r.dry !== null, "alive and out of the water");
  });
}
