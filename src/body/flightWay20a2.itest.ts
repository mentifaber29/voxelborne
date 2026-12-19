// Round 20a2 on the server (docs/phases/20a2.md): 20a's place (z20e-s6, main 58b554ce, server 6, 103.7 min, "slain by Zombie" at
// (-13905, -35, 9975); the fixture 20a-z20e-s6-cave laid at its own coordinates, as flightWay20a.itest.ts lays it) with a
// skeleton that keeps its sight on the bot. 20a's fix walled in at the dead end's far end only because the skeleton behind the
// zombies lost its sight before the second pick (4.1 s; 13u's read is skipped while a shooter sees the bot). Here it does not
// lose it: the far end and the crawl up to it are seen only from the passage itself (read offline from the fixture: no cell
// north of the bot's start sees them), so the harness keeps the skeleton in sight (`SKELETON20A2_HOLD=sight`, the default):
// every 100 ms until the bot is shut in (at most one move in 400 ms), once it does not see the bot, or the bot is within
// HOLD_AHEAD steps of the far end and the skeleton does not see the far end too, it is put on the nearest cell behind the bot
// (3 or more steps farther from the far end along the way than the bot's own, 5 to 14 off, no zombie on it) from whose eyes the
// bot's are in a free line, one that sees the far end as well first (a teleport takes a round trip, and the pick at the end of
// the leg there would otherwise come before it; probe 2: 1 ms). Its feet are the harness's (movement speed 0: its own walk took
// it off such a cell between two moves, probe 3), its bow and its aim as ever; `SKELETON20A2_WALK=on` leaves it its walk. Its
// bow is put in its hand by `item replace` (a /summon with NBT, as every summon here, makes no spawn's equipment: a skeleton so
// summoned has none and strikes at hand, as 20a's drill's did; probes 1 to 4 and the first meas1 reps ran so).
// `SKELETON20A2_HOLD=off`: where it is summoned, its own walk.
// Cases (20a's): `stand`, the first low-health flight at 103.485 (health 11, six zombies 2.1 to 13.9 off north, the skeleton 4.6
// off north); `crowd`, the last group flight at 103.573 (health 8, five zombies 2 to 5 off north, the skeleton 9.9 off north). The
// run's kit at 103.49 (full iron at its wear, the shield, 86 cobblestone and 46 cobbled deepslate, 30 meals). Day, vanilla
// perception, easy, spawning off; the reflexes on, no program; 20a's knobs on in every arm.
// Arms (FLIGHT20A2_ARMS, alternating rep by rep): `line` deadEndSeenKnobs all off (20a as merged), `fix` all on (the round's
// defaults), `noshield` `seen` on and `shield` off. FLIGHT20A2_CASES ("stand,crowd"), FLIGHT20A2_REPS (4), FLIGHT20A2_MS (40 s),
// FLIGHT20A2_LOG=on the flight plans with the skeleton's sight.
// One MEASURE line a rep: died, the lowest health, the hurts by arrow and by melee, the shots blocked by the shield, the walls
// (walled in at the end, when the walls closed, where), the flight's blocks (`blocks` the last place alive from the start,
// `walked` the way walked till shut in or dead), the dead end read (when, `seen`), the picks (each flight plan: a walking shooter
// seeing the bot or not), the share of the samples before the walls the skeleton saw the bot in, the harness's teleports, the
// first blocks of the walls by side, the reactions with their outcomes.
//   MC_SERVER=6 npx tsx tools/coordinator/lockrun.ts 6 "20a2 seen" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/flightWay20a2.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { shooterSeeing } from "./climbRule";
import { forgetCave, forgetCaveCues } from "./caves";
import { soundName } from "./hearing";
import { deadEndSeenKnobs, flightWayKnobs } from "./flightWay";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { reachableCells } from "./reflexes";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteLookup } from "./testing/siteFixture";
import type { CellLookup } from "./walls";
import { proveHands, summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.FLIGHT20A2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.FLIGHT20A2_CASES ?? "stand,crowd").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.FLIGHT20A2_REPS ?? 4);
const CASE_MS = Number(process.env.FLIGHT20A2_MS ?? 40000);
const LOG = (process.env.FLIGHT20A2_LOG ?? "off") === "on";
const HOLD = (process.env.SKELETON20A2_HOLD ?? "sight").trim();
const WALK = (process.env.SKELETON20A2_WALK ?? "off").trim() === "on" || HOLD !== "sight";
const TAG = "flight20a2";

const SITE = readSite("20a-z20e-s6-cave");
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;

/** Where the walk that lays the trail begins: in the big cave, on the run's way down from the dungeon. */
const WALK_FROM = { x: -13895.5, y: -38, z: 9952.5 };
/** The dead end's far end (20a's measure: the walls there in every rep of its fix). */
const FAR_END = { x: -13899, y: -34, z: 9983 };
const START_YAW = 160;

interface Case {
  start: { x: number; y: number; z: number };
  yaw: number;
  health: number;
  zombies: ReadonlyArray<{ x: number; y: number; z: number }>;
  skeleton: { x: number; y: number; z: number };
  what: string;
}
const CASE_OF: Record<string, Case> = {
  stand: {
    start: { x: -13907.2, y: -38, z: 9969.9 },
    yaw: START_YAW,
    health: 11,
    zombies: [
      { x: -13906.4, y: -38, z: 9967.9 },
      { x: -13906.3, y: -38, z: 9967 },
      { x: -13905.3, y: -39, z: 9965.7 },
      { x: -13905.2, y: -39, z: 9965.1 },
      { x: -13904.1, y: -39, z: 9963.9 },
      { x: -13900, y: -40, z: 9958 }
    ],
    skeleton: { x: -13907.7, y: -38, z: 9965.3 },
    what: "z20e-s6's passage, six zombies from the cave behind and a skeleton that keeps its sight, health 11, full iron"
  },
  crowd: {
    start: { x: -13907.7, y: -37, z: 9972.6 },
    yaw: START_YAW,
    health: 8,
    zombies: [
      { x: -13907.5, y: -38, z: 9970.5 },
      { x: -13905.5, y: -37, z: 9971.5 },
      { x: -13906.5, y: -37, z: 9970.3 },
      { x: -13907.5, y: -38, z: 9968.5 },
      { x: -13906.5, y: -38, z: 9967.5 }
    ],
    skeleton: { x: -13904.5, y: -39, z: 9963.5 },
    what: "z20e-s6's passage, five zombies at hand and near, a skeleton that keeps its sight, health 8, full iron"
  }
};

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

/** The fixture's cells as the flight's search reads them, and the way's steps from the far end (the skeleton's cells behind the bot). */
const look = siteLookup(SITE);
const fixtureLookup: CellLookup = (x, y, z) => {
  const b = look({ x, y, z } as never);
  return b ? { name: b.name, boundingBox: b.boundingBox } : null;
};
const fromEnd = new Map(reachableCells(fixtureLookup, FAR_END, 4000, 48).map((c) => [`${c.x},${c.y},${c.z}`, c] as const));
/** The skeleton's cells: in the passage and the cave's south end (the box round the way from the cave to the far end). */
const HOLD_CELLS = [...fromEnd.values()].filter((c) => c.x >= -13912 && c.x <= -13896 && c.z >= 9958 && c.z <= 9984);

function applyArm(arm: string): void {
  flightWayKnobs.onward = true;
  flightWayKnobs.dig = true;
  flightWayKnobs.deadEnd = true;
  deadEndSeenKnobs.seen = arm !== "line";
  deadEndSeenKnobs.shield = arm === "fix";
}

before(async () => {
  arena = await openArena("FleeBot20a2");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`FLIGHT20A2 difficulty: ${await arena.cmd("difficulty")}; hold ${HOLD}; ${HOLD_CELLS.length} hold cells`);
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set 1000").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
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

/** The place as the death left it: laid once whole, then put back cell by cell; no mob or item in it. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  await ow(`tp {bot} ${WALK_FROM.x} 300 ${WALK_FROM.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** The run's kit at 103.49 (flightWay20a.itest.ts's), food `food`. */
async function kit(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 129, 131)}`);
  await eventually(() => bot.inventory.slots[36]?.name === "stone_pickaxe", "slot 0", 8000);
  await arena.cmd(`give {bot} ${worn("iron_sword", 223, 250)}`);
  await eventually(() => bot.inventory.slots[37]?.name === "iron_sword", "slot 1", 8000);
  await h.give("crafting_table", 1);
  await h.give("carrot", 1);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 19, 131)}`);
  await h.give("water_bucket", 1);
  await h.give("cooked_mutton", 10);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63, 64)}`);
  await h.give("cobblestone", 64);
  await eventually(() => bot.inventory.slots[44]?.name === "cobblestone", "the hotbar", 8000);
  await arena.cmd("item replace entity {bot} hotbar.3 with minecraft:air");
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 131, 131)}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 4, 250)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 74, 131)}`);
  await arena.cmd(`give {bot} ${worn("bow", 5, 384)}`);
  const rest: Array<[string, number]> = [
    ["cobblestone", 22], ["arrow", 49], ["cobbled_deepslate", 46], ["gravel", 16], ["coal", 13], ["cooked_porkchop", 9], ["redstone", 9],
    ["cherry_log", 8], ["rotten_flesh", 8], ["cooked_beef", 6], ["cooked_chicken", 5], ["bone", 3], ["cherry_door", 3], ["cherry_planks", 2],
    ["feather", 2], ["iron_ingot", 2], ["raw_iron", 2], ["stick", 2], ["cherry_boat", 1], ["furnace", 1], ["torch", 1], ["white_bed", 1]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("iron_helmet", 153, 165)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 199, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 184, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 154, 195)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 229, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield", "the armour and the shield", 8000);
  if (bot.quickBarSlot === 1) bot.setQuickBarSlot(0);
  bot.setQuickBarSlot(1);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
}

async function walkIn(at: Case["start"], yaw: number): Promise<number> {
  const bot = arena.bot;
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1 && Math.abs(bot.entity.position.z - WALK_FROM.z) < 0.1, "at the walk's start", 10000);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  arena.body.reflexes.start();
  (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
  const r = await arena.body.runProgram(`return await mc.goTo({ x: ${Math.floor(at.x)}, y: ${at.y}, z: ${Math.floor(at.z)} }, { range: 0, timeoutMs: 40000 });`, { timeoutMs: 45000 });
  if (r.status !== "ok") throw new Error(`the walk in: ${r.status} ${String((r.error as { message?: string } | undefined)?.message ?? "")}`);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1, "at the start", 10000);
  return (arena.body.reflexes as unknown as { trail: unknown[] }).trail.length;
}

async function summon(kind: string, p: { x: number; y: number; z: number }, nbt = ""): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]${nbt ? `,${nbt}` : ""}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

/** The skeleton (the client's entity), if alive. */
function skeleton(): import("prismarine-entity").Entity | undefined {
  const bot = arena.bot;
  return Object.values(bot.entities).find((e) => e.name === "skeleton" && !!e.position && (e as unknown as { isValid?: boolean }).isValid !== false);
}

/** Whether eyes at `from` see the bot's eyes (nothing solid in the line, the client's world). */
function seesBot(from: Vec3): boolean {
  const bot = arena.bot;
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(eyes);
  return d < 0.5 || !bot.world.raycast(from, eyes.minus(from).normalize(), d);
}

/** The way's steps from the far end of the bot's place: the least of the cells within 1.5 of its feet (in a jump, a step). */
function stepsOfBot(): number | null {
  const bot = arena.bot;
  const p = bot.entity.position;
  let best: number | null = null;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = -2; dy <= 1; dy++) {
      for (let dz = -2; dz <= 2; dz++) {
        const c = fromEnd.get(`${Math.floor(p.x) + dx},${Math.floor(p.y) + dy},${Math.floor(p.z) + dz}`);
        if (c && Math.hypot(c.x + 0.5 - p.x, c.y - p.y, c.z + 0.5 - p.z) <= 1.5 && (best === null || c.steps < best)) best = c.steps;
      }
    }
  }
  return best;
}

/** Within so many steps of the far end the hold keeps the far end in the skeleton's sight as well. */
const HOLD_AHEAD = 14;

/** Whether eyes at `from` see the far end's eyes (a free line, the client's world). */
function seesFarEnd(from: Vec3): boolean {
  const eyes = new Vec3(FAR_END.x + 0.5, FAR_END.y + 1.62, FAR_END.z + 0.5);
  const d = from.distanceTo(eyes);
  return d < 0.5 || (d <= 16 && !arena.bot.world.raycast(from, eyes.minus(from).normalize(), d));
}

/**
 * The harness's hold (HOLD sight): every 100 ms till the bot is shut in; the skeleton not seeing the bot, or the bot within
 * HOLD_AHEAD steps of the far end and the skeleton not seeing the far end, is put (at most once in 400 ms) on the nearest cell
 * behind the bot (3 or more steps farther from the far end along the way than the bot's own place), 5 to 14 off, no zombie on
 * it, from whose eyes the bot is seen: one that sees the far end too first, else (only when it does not see the bot) any. The
 * samples before the walls count its sight.
 */
function holdInSight(w: Watch): () => void {
  const bot = arena.bot;
  let lastMove = 0;
  let busy = false;
  const endSight = new Map<string, boolean>();
  const cellSeesEnd = (c: { x: number; y: number; z: number }): boolean => {
    const k = `${c.x},${c.y},${c.z}`;
    let v = endSight.get(k);
    if (v === undefined) {
      v = seesFarEnd(new Vec3(c.x + 0.5, c.y + 1.69, c.z + 0.5));
      endSight.set(k, v);
    }
    return v;
  };
  const timer = setInterval(() => {
    if (busy || !bot.entity || bot.health <= 0) return;
    const s = skeleton();
    if (!s) return;
    const shut = w.shutAt !== null || shutIn();
    const eyes = s.position.offset(0, 1.69, 0);
    const now = Date.now();
    const sees = seesBot(eyes) && eyes.distanceTo(bot.entity.position) <= 16;
    if (!shut) {
      w.samples += 1;
      if (sees) w.seenSamples += 1;
    }
    if (HOLD !== "sight" || shut || now - lastMove < 400) return;
    const mine = stepsOfBot();
    if (mine === null) return;
    const ahead = mine <= HOLD_AHEAD;
    if (sees && (!ahead || seesFarEnd(eyes))) return;
    const zombies = Object.values(bot.entities).filter((e) => e.name === "zombie" && e.position);
    let best: { x: number; y: number; z: number } | null = null;
    let bestD = Infinity;
    let bestEnd = false;
    for (const c of HOLD_CELLS) {
      if (c.steps < mine + 3) continue;
      const at = new Vec3(c.x + 0.5, c.y, c.z + 0.5);
      const off = at.distanceTo(bot.entity.position);
      if (off < 5 || off > 14) continue;
      if (zombies.some((z) => Math.hypot(z.position.x - at.x, z.position.z - at.z) < 1 && Math.abs(z.position.y - at.y) < 2)) continue;
      if (!seesBot(at.offset(0, 1.69, 0))) continue;
      const end = ahead && cellSeesEnd(c);
      if (!end && (sees || bestEnd)) continue;
      const d = at.distanceTo(s.position);
      if ((end && !bestEnd) || d < bestD) {
        best = c;
        bestD = d;
        bestEnd = end;
      }
    }
    if (!best) return;
    busy = true;
    lastMove = now;
    w.teleports += 1;
    w.lines.push(`${((now - w.t0) / 1000).toFixed(2)}s hold: the skeleton from (${r1(s.position.x)},${r1(s.position.y)},${r1(s.position.z)}) to (${best.x},${best.y},${best.z})${bestEnd ? " (sees the far end)" : ""}, the bot at (${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)}) ${mine} steps off it${sees ? "" : ", unseen"}`);
    void ow(`tp @e[type=minecraft:skeleton,tag=${TAG}] ${best.x + 0.5} ${best.y} ${best.z + 0.5}`)
      .catch(() => undefined)
      .finally(() => {
        busy = false;
      });
  }, 100);
  return () => clearInterval(timer);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  hits: number;
  arrows: number;
  melee: number;
  blocked: number;
  zero: number;
  flights: number;
  samples: number;
  seenSamples: number;
  picks: string[];
  walked: number;
  lastAlive: Vec3 | null;
  teleports: number;
  shutAt: number | null;
  readAt: number | null;
  readSeen: string | null;
  wallBlocks: string[];
  died: boolean;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, hits: 0, arrows: 0, melee: 0, blocked: 0, zero: 0, flights: 0, samples: 0, seenSamples: 0, picks: [], walked: 0, lastAlive: null, teleports: 0, shutAt: null, readAt: null, readSeen: null, wallBlocks: [], died: false, stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  let flightFrom: Vec3 | null = null;
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    w.lines.push(`${at()} event ${name}: ${detail.slice(0, 1500)}`);
    addEvent.call(this, name, detail);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const by = bot.entities[p.sourceCauseId - 1];
    const direct = bot.entities[p.sourceDirectId - 1];
    const arrow = (direct?.name ?? "").includes("arrow") || (by?.name === "skeleton" && p.sourceCauseId !== p.sourceDirectId);
    if (arrow) w.arrows += 1;
    else if (by) w.melee += 1;
    w.lines.push(`${at()} damage by ${by?.name ?? "?"}${arrow ? " (arrow)" : ""} at ${where()}${bot.usingHeldItem ? " (shield up)" : ""} [type ${p.sourceTypeId}, cause ${p.sourceCauseId - 1}, direct ${p.sourceDirectId - 1}${direct ? ` ${direct.name}` : ""}]`);
  };
  // A block by the shield: its sound at the bot (1.21.11 sends no entity status 29 for it; 13u's drill's count).
  const onSound = (p: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
    const name = soundName(bot, p.sound as never, p.soundId) ?? "";
    if (!/shield\.block/.test(name) || !bot.entity) return;
    if (Math.hypot(p.x / 8 - bot.entity.position.x, p.z / 8 - bot.entity.position.z) <= 2) {
      w.blocked += 1;
      w.lines.push(`${at()} blocked by the shield at ${where()}`);
    }
  };
  bot._client.on("damage_event", onDamage as never);
  bot._client.on("sound_effect", onSound as never);
  const WALL_BLOCKS = new Set(["cobblestone", "cobbled_deepslate"]);
  const onBlock = (old: { name: string } | null, now: { name: string; position: Vec3 } | null): void => {
    if (!now || !bot.entity || !WALL_BLOCKS.has(now.name) || (old && old.name === now.name)) return;
    const f = bot.entity.position.floored();
    const dx = now.position.x - f.x;
    const dy = now.position.y - f.y;
    const dz = now.position.z - f.z;
    if (Math.abs(dx) + Math.abs(dz) > 1 || dy < -1 || dy > 2) return;
    const side = dx === 1 ? "east" : dx === -1 ? "west" : dz === 1 ? "south" : dz === -1 ? "north" : "roof";
    const s = skeleton();
    w.wallBlocks.push(`${at()} ${side}${dy === 1 && side !== "roof" ? " head" : ""}${s ? ` (skeleton ${r1(s.position.x - f.x - 0.5)},${r1(s.position.z - f.z - 0.5)})` : ""}`);
  };
  bot.on("blockUpdate", onBlock as never);
  let lastAt: Vec3 | null = null;
  const shutWatch = setInterval(() => {
    if (w.shutAt === null && shutIn()) w.shutAt = Date.now() - t0;
    if (!bot.entity?.position || bot.health <= 0 || deaths > deaths0) return;
    const p = bot.entity.position.clone();
    if (w.shutAt === null && lastAt && p.distanceTo(lastAt) < 3) w.walked += p.distanceTo(lastAt);
    lastAt = p;
    w.lastAlive = p;
  }, 100);
  const offs = [
    () => {
      body.addEvent = addEvent;
      bot._client.removeListener("damage_event", onDamage as never);
      bot._client.removeListener("sound_effect", onSound as never);
      bot.removeListener("blockUpdate", onBlock as never);
      clearInterval(shutWatch);
    },
    on<{ name: string; why: string }>("reaction_start", (d) => {
      if (d.name === "flee" || d.name === "flee_group") {
        w.flights += 1;
        flightFrom = bot.entity?.position.clone() ?? null;
      }
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      if ((d.name === "flee" || d.name === "flee_group") && flightFrom && bot.entity && bot.health > 0 && bot.entity.position.distanceTo(flightFrom) < 1.5) w.zero += 1;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 900)}`);
    }),
    on<string>("walls", (line) => void w.lines.push(`${at()} walls: ${String(line).slice(0, 600)}`)),
    on<{ seen?: string }>("flight_dead_end", (d) => {
      if (w.readAt === null) {
        w.readAt = Date.now() - t0;
        w.readSeen = d.seen ?? null;
      }
      w.lines.push(`${at()} flight_dead_end ${JSON.stringify(d).slice(0, 300)}`);
    }),
    on<unknown>("flight_plan", (d) => {
      if (!bot.entity) return;
      const seen = shooterSeeing(bot);
      const s = skeleton();
      w.picks.push(`${at()} ${seen ? `seen by ${seen.name ?? "?"} ${seen.distance}` : "not seen"}`);
      w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, LOG ? 200 : 120)} at ${where()}${seen ? `; seen by ${seen.name ?? "?"} ${seen.distance}` : "; not seen"}${LOG && s ? `; s(${r1(s.position.x)},${r1(s.position.y)},${r1(s.position.z)})` : ""}`);
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        w.hits += 1;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()}${bot.usingHeldItem ? " (shield up)" : ""}`);
      }
      lastHealth = bot.health;
    })
  ];
  w.stop = () => {
    for (const off of offs) off();
    w.died = deaths > deaths0;
  };
  return w;
}

/** Walled on its four sides at the feet and the head, and the cell over the head solid. */
function shutIn(): boolean {
  const bot = arena.bot;
  if (!bot.entity || bot.health <= 0) return false;
  const feet = bot.entity.position.floored();
  const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block";
  return solid(0, 2, 0) && [0, 1].every((dy) => solid(1, dy, 0) && solid(-1, dy, 0) && solid(0, dy, 1) && solid(0, dy, -1));
}

function result(name: string, arm: string, rep: number, w: Watch, start: Vec3, extra: Record<string, unknown>): void {
  const bot = arena.bot;
  const ends = w.lines.filter((l) => / end (flee|flee_group|break_off|fight_close|defend|dig_in) /.test(l) || / walls: /.test(l)).join(" ");
  const way = / walls: dig in at [^;]*: in a nook at/.test(ends) ? "dug in" : /walled in|walls: .*placed/.test(ends) ? "walls" : /up a pillar of \d/.test(ends) ? "pillar" : /ran \d+ blocks/.test(ends) ? "ran" : "?";
  const data = {
    died: w.died,
    minHealth: r1(w.minHealth),
    hits: w.hits,
    arrows: w.arrows,
    melee: w.melee,
    blocked: w.blocked,
    flights: w.flights,
    zero: w.zero,
    way,
    shut: !w.died && shutIn(),
    shutAt: w.shutAt === null ? null : r1(w.shutAt / 1000),
    readAt: w.readAt === null ? null : r1(w.readAt / 1000),
    readSeen: w.readSeen,
    seen: w.samples ? Math.round((100 * w.seenSamples) / w.samples) : null,
    teleports: w.teleports,
    blocks: w.lastAlive ? r1(w.lastAlive.distanceTo(start)) : null,
    walked: r1(w.walked),
    picks: w.picks,
    health: w.died ? 0 : r1(bot.health),
    end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?",
    wallBlocks: w.wallBlocks.slice(0, 10),
    ...extra,
    lines: w.lines
  };
  console.log(`MEASURE ${TAG} ${arm} ${name} ${rep} ${JSON.stringify(data)}`);
}

async function seenCase(name: string, arm: string, rep: number): Promise<void> {
  const c = CASE_OF[name];
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await arena.cmd("time set 5000");
  await placeBack();
  await ow(`tp {bot} ${WALK_FROM.x} ${WALK_FROM.y} ${WALK_FROM.z} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - WALK_FROM.x) < 0.1, "at the walk's start", 10000);
  await kit(18);
  const trail = await walkIn(c.start, c.yaw);
  await healthTo(c.health);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  const start = bot.entity.position.clone();
  const w = watch();
  for (const z of c.zombies) await summon("zombie", z, "IsBaby:0b");
  await summon("skeleton", c.skeleton);
  await ow(`item replace entity @e[type=minecraft:skeleton,tag=${TAG},limit=1] weapon.mainhand with minecraft:bow`);
  await proveHands(ow, `@e[type=minecraft:skeleton,tag=${TAG}]`, "bow");
  if (!WALK) await ow(`attribute @e[type=minecraft:skeleton,tag=${TAG},limit=1] minecraft:movement_speed base set 0`);
  const unhold = holdInSight(w);
  void sleep(1500).then(() => {
    const s = skeleton();
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the skeleton (${s?.id ?? "?"}) holds ${s?.heldItem?.name ?? "nothing"}`);
  });
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    unhold();
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    result(name, arm, rep, w, start, { trail, hold: HOLD, walk: WALK });
    await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const name of CASES) {
    for (const arm of ARMS) {
      test(`20a2 ${name} ${arm} ${rep}: ${CASE_OF[name].what}`, { timeout: 300_000 }, async () => {
        await seenCase(name, arm, rep);
      });
    }
  }
}
