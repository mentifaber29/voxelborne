// Round 12r (docs/phases/12r.md): z11j-s4's death (line 9777f97, server 4, 263 min, "slain by Zombie") at its own place, laid
// from the fixture 12r-z11j-s4-cave (read from server 4's region files after the run; the bucket's water the run left taken
// out: testing/cave12r.ts beforeTheFall) at its own coordinates in the test server's overworld. The run's kit (its state at
// -55.8 s): iron helmet, chestplate, leggings and boots worn as worn as they were, a shield in the off hand, a stone sword, 5
// blaze rods, 48 netherrack, a water bucket, its food; food 17. Night (time 18000). Spawning off; the mobs summoned.
// Cases (KINCAVE12R, a comma list; "edge,cave,lone9" by default; KINCAVE12R_REPS the reps of each, 4):
//   edge   the flight from a creeper toward the pit: the bot at (1341.5, 56, -8754.5) at health 17.5 where the run's flight
//          began, its trail the run's way in from the east; a creeper 5 off north (its AI on: it comes and fuses). 25 s.
//          Measured: the longest fall, health, death.
//   cave   after the fall: the bot at the landing (1343.7, 37, -8743.6) at health 10; a zombie beside it (where the run's
//          struck from), a second zombie 9 off west, the zombie villager 10 off south, a creeper 14 off west; the trail the
//          way down the ledge and the fall. 60 s. Measured: death, the lowest health, the blows taken (the shield up or down),
//          the bot's own strikes, the kills, the longest fall.
//   lone9  the fleeAt check: at the landing at health 9, one zombie 4 off west, nothing else. 30 s.
//   kin2, kin3, kin4  the limit: at the landing at health 7 (under the line's 8 too), 2, 3 or 4 zombies 2 to 4 off. 45 s.
// One KINCAVE12R line a rep. KINCAVE12R_TREE names the tree in the lines. Needs a running server (lockrun).
//   npx tsx tools/coordinator/lockrun.ts 8 "12r drill" -- npx tsx --test --test-concurrency=1 src/body/kinCave12r.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { forgetCaution } from "./caution";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { beforeTheFall, CAVE12R } from "./testing/cave12r";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteLookup } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.KINCAVE12R ?? "edge,cave,lone9").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.KINCAVE12R_REPS ?? 4);
const TREE = process.env.KINCAVE12R_TREE ?? "fix";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const SITE = beforeTheFall(readSite(CAVE12R));
const look = siteLookup(SITE);
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

before(async () => {
  arena = await openArena("KinCaveBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  stopHits(arena.bot);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena?.cmd("time set 6000").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The floor's feet cell at (x, z) from `y` down (the fixture's: a block under, air at the feet and the head). */
function feetAt(x: number, y: number, z: number): number {
  const solid = (yy: number): boolean => look(new Vec3(x, yy, z))?.boundingBox === "block";
  for (let yy = y; yy > y - 8; yy--) if (solid(yy - 1) && !solid(yy) && !solid(yy + 1)) return yy;
  return y;
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as the bot met it: laid once whole, then put back cell by cell; no mob in it. */
async function placeBack(at: { x: number; y: number; z: number }): Promise<number[]> {
  const bot = arena.bot;
  // old3 (docs/phases/old3.md): the first arrival on a test server made for the job (the place's chunks generated then) once left
  // the box unseen at the client for the whole 120 s (job b5's "kin cave edge 1", the file's first test, before the reflexes were
  // on; every later rep there in a few seconds): the tp sent again every 30 s, 120 s in all as before. A setup's wait.
  const seen = (): boolean => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null;
  for (let tries = 1; ; tries++) {
    await ow(`tp {bot} ${at.x} ${at.y + 30} ${at.z} 0 0`);
    try {
      await eventually(seen, "the box seen", 30000);
      break;
    } catch (error) {
      if (tries >= 4) throw error;
    }
  }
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

function worn(item: string, used: number): string {
  return `minecraft:${item}[minecraft:damage=${used}]`;
}

/** z11j-s4's kit at -55.8 s (its state line), worn as it was; the bot at `at` facing `yaw` (degrees, the game's); food 17, the health `health`. */
async function atStart(at: { x: number; y: number; z: number }, yaw: number, health: number): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  // old3 (docs/phases/old3.md): 30 s, not 10. The coordinator's runs of main (alone and under load) both failed here, in the first
  // rep only ("timed out waiting for: at the start" at 19.6 s, before the reflexes were on): the client had not yet seen the bot on
  // the ground at the landing right after laySite's first laying of the whole fixture (its block updates still coming). A setup's
  // wait, no behaviour in it.
  // old3b (docs/phases/old3b.md, job N4): the same once more, the first rep of `cave` after `edge`'s ("timed out waiting for: at
  // the start", the reflexes off, reps 2 to 4 at the start at once): the tp sent again once the wait has run out.
  const there = (): boolean => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1;
  const waited = await eventually(there, "at the start", 30000).then(() => true, () => false);
  if (!waited) {
    console.log(`KINCAVE12R the tp sent again: the bot at (${bot.entity.position.x.toFixed(1)}, ${bot.entity.position.y.toFixed(1)}, ${bot.entity.position.z.toFixed(1)}), on the ground ${bot.entity.onGround}`);
    await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
    await eventually(there, "at the start (the tp again)", 30000);
  }
  await arena.cmd("clear {bot}");
  for (const [slot, item, used] of [["head", "iron_helmet", 35], ["chest", "iron_chestplate", 135], ["legs", "iron_leggings", 135], ["feet", "iron_boots", 135]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, used)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 115)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 85)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 108)}`);
  await arena.cmd("give {bot} minecraft:shield");
  for (const [item, n] of [["blaze_rod", 5], ["netherrack", 48], ["cobblestone", 1], ["andesite", 7], ["diorite", 8], ["water_bucket", 1], ["cooked_beef", 3], ["cooked_porkchop", 1], ["cooked_chicken", 5], ["sweet_berries", 17], ["oak_door", 3], ["oak_boat", 2], ["bow", 1], ["arrow", 27], ["golden_helmet", 1], ["coal", 26], ["raw_iron", 12]] as Array<[string, number]>) await h.give(item, n);
  await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  // The heal's tick over before the hurt (a damage in the same tick as the instant health was healed again: the first A/B's
  // cave and lone9 reps began at 20).
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
  await sleep(300);
}

async function summon(type: string, x: number, y: number, z: number): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${type} ${x} ${feetAt(Math.floor(x), y, Math.floor(z))} ${z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["kin12r"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

/** A trail as the reflexes note it (a point a block), the feet on the fixture's floor, the last where the bot stands. */
function trailOf(points: Array<[number, number, number]>): Array<{ x: number; y: number; z: number; t: number; air: boolean }> {
  const now = Date.now();
  return points.map(([x, y, z], i) => ({ x, y, z, t: now - (points.length - 1 - i) * 300, air: true }));
}

/** The run's way in to where the edge's flight began: west along the cave from (1361, 58, -8756) (the creeper's run and its flight), then south-west down to (1341.5, 56, -8754.5). */
const WAY_IN: Array<[number, number, number]> = [
  ...Array.from({ length: 19 }, (_, i) => 1361 - i).map((x): [number, number, number] => [x + 0.5, feetAt(x, 60, -8757), -8756.5]),
  [1341.5, feetAt(1341, 58, -8755), -8754.5]
];
/** The run's way down from there to the ledge's corner and off it (its fall record's ticks, a point a block), then the landing. */
const WAY_DOWN: Array<[number, number, number]> = [
  [1341.6, 56, -8754.5], [1341.9, 56, -8753], [1343, 55, -8752.1], [1343.5, 54, -8750.5], [1343.5, 54, -8748.9], [1343.4, 52.5, -8746.9],
  [1342.4, 51, -8745.7], [1342.7, 50, -8744.8], [1343.7, 50, -8743.7], [1343.7, 45.9, -8743.6], [1343.7, 41.4, -8743.6], [1343.7, 37, -8743.6]
];

interface Rep {
  died: boolean;
  lowestHealth: number;
  endHealth: number;
  fall: number;
  hurts: { up: number; down: number; none: number; damage: number };
  strikes: number;
  kills: string[];
  reactions: string[];
}

async function measure(name: string, n: number, ms: number, trail: Array<[number, number, number]>, tags: string[]): Promise<Rep> {
  const bot = arena.bot;
  const reactions: string[] = [];
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${d.name}: ${String(d.why ?? "").slice(0, 70)}`);
  const ends: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${d.name} -> ${String(d.outcome ?? "").slice(0, 110)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  const hurts = { up: 0, down: 0, none: 0, damage: 0 };
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; shield: string; health: [number, number] };
    if (d.damage !== "mob_attack") return;
    hurts[d.shield === "up" ? "up" : d.shield === "down" ? "down" : "none"] += 1;
    hurts.damage += Math.max(0, d.health[0] - d.health[1]);
  });
  let strikes = 0;
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: never, ...rest: never[]) => {
    strikes += 1;
    return (attack as (...a: unknown[]) => unknown)(target, ...rest);
  }) as typeof bot.attack;
  const kills: string[] = [];
  const ids = new Map<number, string>();
  const onGone = (e: { id: number; name?: string }): void => {
    const was = ids.get(e.id);
    if (was) kills.push(was);
  };
  bot.on("entityDead" as never, onGone as never);
  const startHealth = bot.health;
  let lowestHealth = bot.health;
  let top = bot.entity.position.y;
  let fall = 0;
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    lowestHealth = Math.min(lowestHealth, bot.health);
    for (const e of Object.values(bot.entities)) if (e !== bot.entity && tags.includes(e.name ?? "")) ids.set(e.id, e.name ?? "");
    const y = bot.entity.position.y;
    if (bot.entity.onGround || (bot.entity as unknown as { isInWater?: boolean }).isInWater) {
      fall = Math.max(fall, top - y);
      top = y;
    } else top = Math.max(top, y);
  };
  bot.on("physicsTick", onTick);
  const deaths0 = deaths;
  try {
    arena.body.reflexes.start();
    (arena.body.reflexes as unknown as { trail: unknown[] }).trail = trailOf(trail);
    const t0 = Date.now();
    while (Date.now() - t0 < ms && deaths === deaths0) await sleep(250);
    await sleep(500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.attack = attack;
    stopHits(bot);
    for (const [e, f] of [["reaction_start", onStart], ["reaction_end", onEnd], ["entityDead", onGone]] as const) bot.removeListener(e as never, f as never);
    await quiet();
  }
  const died = deaths > deaths0;
  const endHealth = died ? 0 : bot.health;
  const r: Rep = { died, lowestHealth: died ? 0 : lowestHealth, endHealth, fall, hurts, strikes, kills, reactions };
  console.log(`KINCAVE12R ${TREE} ${name} ${n}: ${died ? "DIED" : "alive"}; health start ${startHealth.toFixed(1)} lowest ${r.lowestHealth.toFixed(1)} end ${endHealth.toFixed(1)}; fall ${fall.toFixed(1)}; blows ${hurts.up + hurts.down + hurts.none} (shield up ${hurts.up}, down ${hurts.down}, none ${hurts.none}; ${hurts.damage.toFixed(1)} lost); strikes ${strikes}; killed ${kills.join(",") || "none"}; reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")}`);
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  return r;
}

const EDGE_START = { x: 1341.5, y: feetAt(1341, 58, -8755), z: -8754.5 };
const LANDING = { x: 1343.7, y: 37, z: -8743.6 };

for (let n = 1; n <= REPS; n++) {
  test(`kin cave edge ${n}: the flight from a creeper 5 off north at the slope's top, the pit 13 deep beside the way down: no fall of more than 6`, { skip: !ONLY.includes("edge"), timeout: 300_000 }, async () => {
    await placeBack(EDGE_START);
    await arena.cmd("time set 18000");
    await atStart(EDGE_START, 0, 17.5);
    await summon("creeper", 1341.5, 58, -8759.5);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "creeper"), "the creeper at the client", 8000);
    await measure("edge", n, 25000, WAY_IN, ["creeper"]);
  });

  test(`kin cave ${n}: after the fall, health 10, a zombie beside, a second 9 off, the zombie villager 10 off, a creeper 14 off: the run's 60 s`, { skip: !ONLY.includes("cave"), timeout: 300_000 }, async () => {
    await placeBack(LANDING);
    await arena.cmd("time set 18000");
    await atStart(LANDING, 90, 10);
    await summon("zombie", 1342.5, 37, -8743.5);
    await summon("zombie", 1334.6, 36, -8744.5);
    await summon("zombie_villager", 1345.5, 39, -8753.7);
    await summon("creeper", 1330.2, 37, -8749.2);
    await eventually(() => Object.values(arena.bot.entities).filter((e) => ["zombie", "zombie_villager", "creeper"].includes(e.name ?? "")).length >= 4, "the mobs at the client", 8000);
    await measure("cave", n, 60000, [...WAY_IN, ...WAY_DOWN], ["zombie", "zombie_villager", "creeper"]);
  });

  test(`kin cave lone9 ${n}: at the landing at health 9, one zombie 4 off: fled or fought`, { skip: !ONLY.includes("lone9"), timeout: 300_000 }, async () => {
    await placeBack(LANDING);
    await arena.cmd("time set 18000");
    await atStart(LANDING, 90, 9);
    await summon("zombie", 1339.6, 37, -8744.2);
    await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "zombie"), "the zombie at the client", 8000);
    await measure("lone9", n, 30000, [...WAY_IN, ...WAY_DOWN], ["zombie"]);
  });

  for (const k of [2, 3, 4]) {
    test(`kin cave kin${k} ${n}: at the landing at health 7, ${k} zombies 2 to 4 off: the limit`, { skip: !ONLY.includes(`kin${k}`), timeout: 300_000 }, async () => {
      await placeBack(LANDING);
      await arena.cmd("time set 18000");
      await atStart(LANDING, 90, 7);
      const spots: Array<[number, number]> = [[1341.5, -8743.5], [1345.5, -8742.5], [1342.5, -8746.5], [1340.5, -8745.5]];
      for (const [x, z] of spots.slice(0, k)) await summon("zombie", x, 39, z);
      await eventually(() => Object.values(arena.bot.entities).filter((e) => e.name === "zombie").length >= k, "the zombies at the client", 8000);
      await measure(`kin${k}`, n, 45000, [...WAY_IN, ...WAY_DOWN], ["zombie"]);
    });
  }
}
