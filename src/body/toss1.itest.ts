// Round toss1 on the server (docs/phases/toss1.md): cm4ib-01's death (snap-7c3e72d6, 2026-12-15, "slain by Hoglin" at (138, 73,
// -245) in the Nether, 5048 s into the run). Two hoglins at hand on a shelf of soul soil over a fortress's roof: the defend's end
// handed over (gap1) to flee_group, whose four legs each failed in 0.1 s ("unreachable", 0 or 1 block run); the flight ended
// "ran 0 blocks ... 2 still within 14", the tick began it again at once, 22 times in 6 s, the shield down in each (three blows
// at 2.5 each), until the bot came off the shelf at health 6.2 and the walls there came too late.
// The place: the fixture toss1-cm4ib, the run's Nether read from its seed alone (the world was not kept; tools/toss1/realPlace.ts, a scratch tool not published,
// made a test server of the seed 6681548588653516196 and read its region files; src/body/testing/fixtures/regionSite.ts cut the box
// x 112..166, y 28..84, z -268..-228 from them, down to the lava sea at y 31 under the roof's edges). What the run's bot built or dug
// there is not in it (it came up onto the shelf on three blocks of cobblestone of its own).
// Cases (TOSS1_CASES):
//   `run`: the run's start: the bot at (142.5, 75, -249.4) on the shelf's east part, health 14.4, food 18, the run's kit; the two
//     hoglins 1.7 east of it (their AI on); the reflexes on, no program. TOSS1_MS each rep (30 s).
//   `still-<spot>`: the flight alone (fleeGroupForTests) at one of the run's three spots of failed legs (SPOTS: `rim`, the bot's
//     middle over the hole west of its block; `sand`, on the soul sand; `mid`), the two hoglins east held (NoAI); begun on the
//     ground.
//   `lift`: the same, begun in the air: the bot lifted (its velocity 0.45 up, a hoglin's throw) just before the flight;
//     `lift-<spot>-<up>-<ms>` lifted that fast, the flight called that long after (up to 4 blocks over the shelf).
//   `pen`: point 1's line against the fix where every leg fails for sure: on the fortress's roof a pen of nether brick fence 5 by 5
//     inside, the bot (health 12, food 16) and the two hoglins (their AI on) in it, the reflexes on, TOSS1_MS each rep. The flight's search steps up
//     onto a fence's top (a block under the cell) and down outside, so its refuges lie outside the pen; the walk cannot jump a
//     fence (1.5 high), so every leg has no way there, as cm4ib-01's had none (for a cause the trace does not show).
// Arms (TOSS1_ARMS "line,fix", alternating rep by rep): `line` toss1's knobs off, `fix` on. One MEASURE line a rep.
//   TOSS1_CASES=pen TOSS1_REPS=5 npm run test:file -- --keep src/body/toss1.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { recordFalls } from "./fallLog";
import { forgetFortressSightings } from "./fortressSight";
import { stopNavigation, walkModeOf } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { fleeGroupForTests } from "./reflexes";
import { tossKnobs } from "./flightNowhere";
import { readyShield } from "./shield";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ARMS = (process.env.TOSS1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = (process.env.TOSS1_CASES ?? "run").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.TOSS1_REPS ?? 4);
const CASE_MS = Number(process.env.TOSS1_MS ?? 30000);
const TAG = "toss1";

const SITE = readSite("toss1-cm4ib");
const K = SITE.kept;
const AREA = `x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}`;

/** The run's spot as the defend handed over (its hurt record at 5035569: (142.5, 75, -249.4)), facing east. */
const RUN_START = { x: 142.5, y: 75, z: -249.4 };
const RUN_HOGLINS = [
  { x: 144.2, y: 75, z: -249.9 },
  { x: 144.2, y: 75, z: -248.1 }
];
/**
 * The places of the run's failed flights, the hoglins held there (NoAI) as the run had them: `rim` its middle over the hole west of
 * its block (the onto_its_block records: from 139.53,-248.95 onto 139,74,-250; the hoglins as at 5037618); `sand` on the soul sand
 * (138, 74, -250) (its hurt record at 5039507: (138.2, 74.9, -249.5), hoglin #12486 at (139.7, 75, -248.1)); `mid` on its block's
 * middle (139.5, 75, -249.5) (the hurt record at 5037421, between two flights).
 */
const SPOTS: Record<string, { at: { x: number; y: number; z: number }; hoglins: Array<{ x: number; y: number; z: number }> }> = {
  rim: { at: { x: 139.53, y: 75, z: -248.95 }, hoglins: [{ x: 140.5, y: 75, z: -250.2 }, { x: 141.1, y: 75, z: -248.8 }] },
  sand: { at: { x: 138.2, y: 74.875, z: -249.5 }, hoglins: [{ x: 139.9, y: 75, z: -248.0 }, { x: 140.6, y: 75, z: -250.2 }] },
  mid: { at: { x: 139.5, y: 75, z: -249.5 }, hoglins: [{ x: 141.2, y: 75, z: -248.6 }, { x: 141.0, y: 75, z: -250.4 }] }
};

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;
const falls: Array<{ blocks: number; from: { x: number; y: number; z: number }; landedIn: string }> = [];

function applyArm(arm: string): void {
  tossKnobs.nowhere = arm !== "line";
}

/** The pen (case `pen`): its fence round the cells x 135..139, z -259..-255 on the roof (stand 73); the bot west in it, the hoglins east. */
const PEN = { x0: 134, x1: 140, z0: -260, z1: -254, y: 73 };
const PEN_START = { x: 135.5, y: 73, z: -257.5 };
/**
 * The pen's start: health 12 (the danger's need 2 under 14: two hoglins weigh it, the group's flight at once, as cm4ib-01's defend
 * was cut for it), food 16 (no natural healing above it).
 */
const PEN_HEALTH = 12;
const PEN_FOOD = 16;
const PEN_HOGLINS = [
  { x: 138.4, y: 73, z: -258.3 },
  { x: 138.4, y: 73, z: -256.6 }
];

before(async () => {
  arena = await openArena("Toss1");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  recordFalls(arena.bot, (fall) => falls.push(fall));
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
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

/** The place as the seed made it: laid once whole (the server's own lava round the box kept out), then put back cell by cell. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 600 255 true");
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the box at the client", 120000);
  if (!laid) {
    // 14o's ring (fleeRim29f.itest.ts): where the test world's own Nether holds lava round the box and over it, netherrack.
    const ring: Array<[{ x: number; y: number; z: number }, { x: number; y: number; z: number }]> = [
      [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
      [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
      [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
      [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
      [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
    ];
    for (const [a, b] of ring) {
      const area = (b.x - a.x + 1) * (b.z - a.z + 1);
      const dy = Math.max(1, Math.floor(32768 / area));
      for (let y = a.y; y <= b.y; y += dy) await nether(`fill ${a.x} ${y} ${a.z} ${b.x} ${Math.min(b.y, y + dy - 1)} ${b.z} minecraft:netherrack replace minecraft:lava`).catch(() => "");
    }
    await laySite(nether, SITE);
    laid = true;
    await sleep(2500);
  }
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(nether, SITE, (p) => bot.blockAt(p));
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** cm4ib-01's kit as the flight began (its observation at 5035882 and its last hotbar record), food `food`, health `health`. */
async function kit(food: number, health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  const hotbar: string[] = [
    `${worn("iron_sword", 214, 250)} 1`,
    "minecraft:cooked_chicken 2",
    "minecraft:cooked_mutton 8",
    "minecraft:nether_bricks 2",
    `${worn("stone_pickaxe", 65, 131)} 1`,
    "minecraft:cooked_beef 12",
    "minecraft:cobblestone 52",
    "minecraft:cobblestone 42",
    `${worn("stone_pickaxe", 125, 131)} 1`
  ];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  await eventually(() => bot.inventory.slots[44]?.name === "stone_pickaxe", "the hotbar", 8000);
  const rest: Array<[string, number]> = [
    ["netherrack", 70], ["stick", 20], ["soul_soil", 17], ["coal", 16], ["gold_nugget", 16], ["gravel", 16], ["cooked_porkchop", 15], ["feather", 15],
    ["iron_ingot", 7], ["oak_log", 7], ["white_wool", 4], ["oak_door", 3], ["arrow", 2], ["cobbled_deepslate", 2], ["oak_boat", 2], ["crafting_table", 1],
    ["furnace", 1], ["water_bucket", 1], ["shield", 2]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 32, 250)}`);
  await arena.cmd(`give {bot} ${worn("flint_and_steel", 63, 64)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 51, 131)}`);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("golden_helmet", 63, 77)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 222, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 207, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 177, 195)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 297, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the armour, the shield and the rest", 8000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd(`damage {bot} ${(bot.health - health).toFixed(1)} minecraft:starve`);
  await eventually(() => bot.health <= health + 0.3, `health ${health}`, 5000).catch(() => undefined);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  hurts: number;
  hurtsDown: number;
  /** Health drops with no damage_event for the bot within 400 ms (toss1's point 3: the last 5 s of the run had no hurt record). */
  silent: number;
  /** The shield's wear dropped: a blow blocked. */
  blocked: number;
  flights: number;
  /** Flights that ended as the plain end with no leg anywhere ("ran ..." with every leg failed), and the no-way ends. */
  plainNowhere: number;
  noWayEnds: number;
  walls: number;
  legs: string[];
  died: boolean;
  stop(): void;
}

const Move = require("mineflayer-pathfinder/lib/move") as new (x: number, y: number, z: number, remainingBlocks: number, cost: number) => unknown;

/** toss1's look (the cause of the run's legs with no way): the plugin's moves from `node` and the step rules' costs about it. */
function lookAt(node: Vec3): string {
  const bot = arena.bot;
  type Rule = (block: unknown) => number;
  const m = bot.pathfinder.movements as unknown as { exclusionAreasStep: Rule[]; getNeighbors(n: unknown): Array<{ x: number; y: number; z: number; cost: number }> };
  const parts: string[] = [];
  try {
    const moves = m.getNeighbors(new Move(node.x, node.y, node.z, 0, 0));
    parts.push(`moves from ${node.x},${node.y},${node.z}: ${moves.map((n) => `${n.x},${n.y},${n.z}=${Math.round(n.cost)}`).join(" ")}`);
  } catch (e) {
    parts.push(`moves: ${e instanceof Error ? e.message : String(e)}`);
  }
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (const dy of [0, 1]) {
      const p = node.offset(dx, dy, dz);
      const block = bot.blockAt(p);
      if (!block) {
        parts.push(`${p.x},${p.y},${p.z} not loaded`);
        continue;
      }
      const info = (m as unknown as { getBlock(pos: unknown, dx: number, dy: number, dz: number): { safe?: boolean; physical?: boolean } }).getBlock(p, 0, 0, 0);
      const costs = m.exclusionAreasStep.map((rule, i) => [i, rule(block)] as const).filter(([, c]) => c !== 0);
      if (costs.length || !info.safe) parts.push(`${p.x},${p.y},${p.z} ${block.name}${info.safe ? "" : " (not safe)"}: ${costs.map(([i, c]) => `#${i}=${Math.round(c)}`).join(" ")}`);
    }
  }
  parts.push(`walk mode ${walkModeOf(bot)}, health ${r1(bot.health)}, ${m.exclusionAreasStep.length} step rules`);
  return parts.join("; ");
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})${bot.entity.onGround ? "" : " air"}` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, hurts: 0, hurtsDown: 0, silent: 0, blocked: 0, flights: 0, plainNowhere: 0, noWayEnds: 0, walls: 0, legs: [], died: false, stop: () => undefined };
  if (process.env.TOSS1_LOOK === "1") {
    // toss1's look: what else is about at the start (entities within 48; the roof's cells that are no air, no floor).
    const names = new Map<string, number>();
    for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 48) names.set(e.name ?? "?", (names.get(e.name ?? "?") ?? 0) + 1);
    const odd: string[] = [];
    let unloaded = 0;
    for (let x = 126; x <= 142; x++) {
      for (let z = -263; z <= -247; z++) {
        for (let y = 73; y <= 74; y++) {
          const blk = bot.blockAt(new Vec3(x, y, z));
          if (!blk) unloaded++;
          else if (blk.name !== "air" && blk.name !== "cave_air" && blk.name !== "nether_bricks" && blk.name !== "soul_soil" && blk.name !== "soul_sand" && blk.name !== "netherrack") odd.push(`${x},${y},${z} ${blk.name}`);
        }
      }
    }
    w.lines.push(`0.00s start: entities ${[...names].map(([n, c]) => `${n} ${c}`).join(", ")}; the roof's corner: ${unloaded} cells unloaded, odd blocks ${odd.slice(0, 12).join(" | ")}${odd.length > 12 ? ` (+${odd.length - 12})` : ""}`);
  }
  const damages: number[] = [];
  const onDamage = (p: { entityId: number }): void => {
    if (p.entityId === bot.entity?.id) damages.push(Date.now());
  };
  bot._client.on("damage_event", onDamage);
  const shieldWear = (): number => {
    const s = bot.inventory.slots[45];
    return s?.name === "shield" ? Number((s as unknown as { durabilityUsed?: number }).durabilityUsed ?? 0) : -1;
  };
  let wear = shieldWear();
  const wearLook = setInterval(() => {
    const now = shieldWear();
    if (now > wear && wear >= 0) {
      w.blocked += 1;
      w.lines.push(`${at()} blocked (the shield's wear ${wear} to ${now}) at ${where()}`);
    }
    wear = now;
  }, 50);
  // The angle from where the bot looks to a hoglin (mineflayer's yaw: atan2(-dx, -dz)), in degrees.
  const angles = (): string =>
    Object.values(bot.entities)
      .filter((e) => e.name === "hoglin" && e.position && bot.entity)
      .map((e) => {
        const want = Math.atan2(-(e.position.x - bot.entity.position.x), -(e.position.z - bot.entity.position.z));
        let d = ((want - bot.entity.yaw) * 180) / Math.PI;
        d = ((((d + 180) % 360) + 360) % 360) - 180;
        return `${r1(e.position.distanceTo(bot.entity.position))} off at ${Math.round(d)} deg`;
      })
      .join(", ");
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    if (!/^(reflex)$/.test(name)) w.lines.push(`${at()} event ${name}: ${detail.slice(0, 400)}`);
    addEvent.call(this, name, detail);
  };
  let lastPath = "";
  const offs = [
    () => {
      body.addEvent = addEvent;
      bot._client.removeListener("damage_event", onDamage);
      clearInterval(wearLook);
    },
    on<{ name: string; why: string }>("reaction_start", (d) => {
      if (d.name === "flee_group") w.flights += 1;
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      const text = String(d.outcome);
      if (d.name === "flee_group" && /^no way/.test(text)) w.noWayEnds += 1;
      if (d.name === "flee_group" && /^ran \d+ blocks/.test(text) && / legs?: /.test(text) && !/ there[,)]/.test(text)) w.plainNowhere += 1;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${text.slice(0, 700)}`);
    }),
    on<string>("walls", (line) => {
      w.walls += 1;
      w.lines.push(`${at()} walls: ${String(line).slice(0, 300)}`);
    }),
    on<string>("flight_leg", (line) => {
      w.legs.push(String(line));
      w.lines.push(`${at()} flight_leg ${String(line).slice(0, 400)}`);
    }),
    on<string>("onto_its_block", (line) => void w.lines.push(`${at()} onto_its_block ${String(line)}`)),
    on<string>("hand_over", (line) => void w.lines.push(`${at()} hand_over ${String(line).slice(0, 200)}`)),
    on<string>("flee_rim", (line) => void w.lines.push(`${at()} flee_rim: ${String(line).slice(0, 300)}`)),
    on<string>("rim_fence", (line) => void w.lines.push(`${at()} rim_fence: ${String(line).slice(0, 200)}`)),
    on<unknown>("flight_dead_end", (d) => void w.lines.push(`${at()} flight_dead_end ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_away", (d) => void w.lines.push(`${at()} flight_away ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_plan", (d) => void w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, 300)} at ${where()}`)),
    on<unknown>("staged_walk", (d) => void w.lines.push(`${at()} staged_walk ${String(d).slice(0, 200)} at ${where()}`)),
    on<{ status: string; path: Array<{ x: number; y: number; z: number }> }>("path_update", (r) => {
      const first = r.path.length ? r.path[0] : null;
      const last = r.path.length ? r.path[r.path.length - 1] : null;
      const text = `${r.status} ${r.path.length} ${first ? `${Math.floor(first.x)},${Math.floor(first.y)},${Math.floor(first.z)}` : "-"}..${last ? `${Math.floor(last.x)},${Math.floor(last.y)},${Math.floor(last.z)}` : "-"}`;
      if (text !== lastPath) w.lines.push(`${at()} path ${text} at ${where()}`);
      lastPath = text;
      // toss1's look (TOSS1_LOOK=1): at a plan with no way, what the plugin's moves from its best node are, and each step rule's
      // cost on the cells about it (feet and head): which rule shut the way to the refuge.
      if (r.status === "noPath" && last && process.env.TOSS1_LOOK === "1") w.lines.push(`${at()} look ${lookAt(new Vec3(Math.floor(last.x), Math.floor(last.y), Math.floor(last.z)))}`);
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        w.hurts += 1;
        if (!bot.usingHeldItem) w.hurtsDown += 1;
        const t = Date.now();
        const line = `${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()} (shield ${bot.usingHeldItem ? "up" : "down"}; hoglins ${angles()})`;
        setTimeout(() => {
          const evented = damages.some((d) => Math.abs(d - t) <= 400);
          if (!evented) w.silent += 1;
          w.lines.push(`${line}${evented ? "" : " SILENT (no damage_event)"}`);
        }, 450);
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

async function setUp(arm: string, start: { x: number; y: number; z: number }, hoglins: Array<{ x: number; y: number; z: number }>, still: boolean, build?: () => Promise<void>, food = 18, health = 14.4): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await placeBack();
  if (build) await build();
  await kit(food, health);
  await nether(`tp {bot} ${start.x} ${start.y} ${start.z} -90 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - start.x) < 0.1 && Math.abs(bot.entity.position.z - start.z) < 0.1, "at the start", 15000).catch(() => {
    console.log(`toss1: not at the start ${JSON.stringify(start)}: at ${bot.entity.position} ${bot.entity.onGround ? "on the ground" : "in the air"}`);
  });
  forgetCaution(bot);
  forgetSpawners(bot);
  forgetCooking(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  for (const h of hoglins) {
    const out = await nether(`summon minecraft:hoglin ${h.x} ${h.y} ${h.z} {PersistenceRequired:1b,${still ? "NoAI:1b," : ""}Tags:["${TAG}"]}`);
    if (!/Summoned/.test(out)) throw new Error(out);
  }
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "hoglin").length >= hoglins.length, "the hoglins", 8000);
  // Looked at, so that vanilla perception knows them.
  for (const h of hoglins) {
    await bot.lookAt(new Vec3(h.x, h.y + 0.7, h.z), true);
    await sleep(80);
  }
}

async function finish(w: Watch, arm: string, kase: string, rep: number, extra: Record<string, unknown>): Promise<void> {
  const bot = arena.bot;
  w.stop();
  const fell = falls.map((f) => `${f.blocks} from (${f.from.x},${f.from.y},${f.from.z}) into ${f.landedIn}`);
  falls.length = 0;
  const near = bot.entity ? Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 8).map((e) => `${e.name} ${r1(e.position.distanceTo(bot.entity.position))}`) : [];
  const legsAir = w.legs.filter((l) => / in the air:/.test(l)).length;
  await sleep(500);
  const data = { died: w.died, fell, minHealth: r1(w.minHealth), health: w.died ? 0 : r1(bot.health), hurts: w.hurts, hurtsDown: w.hurtsDown, silent: w.silent, blocked: w.blocked, flights: w.flights, plainNowhere: w.plainNowhere, noWayEnds: w.noWayEnds, walls: w.walls, legsFailed: w.legs.length, legsFailedInAir: legsAir, end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", near: near.join(", "), seconds: r1((Date.now() - w.t0) / 1000), ...extra, lines: w.lines };
  console.log(`MEASURE ${TAG} ${arm}-${kase} ${rep} ${JSON.stringify(data)}`);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

async function runCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await setUp(arm, RUN_START, RUN_HOGLINS, false);
  await bot.look(-Math.PI / 2, 0, true);
  await arena.cmd("effect clear {bot}");
  const w = watch();
  arena.body.reflexes.start();
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(250);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(500);
    await finish(w, arm, "run", rep, {});
  }
}

/** Case `pen`: the fence round the bot and the hoglins (their AI on), the reflexes on, TOSS1_MS. */
async function penCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await setUp(arm, PEN_START, PEN_HOGLINS, false, async () => {
    // The ring only (a fill `hollow` one high fills it all): its four sides, the inside left as the place has it (air on the roof).
    for (const [x0, z0, x1, z1] of [[PEN.x0, PEN.z0, PEN.x1, PEN.z0], [PEN.x0, PEN.z1, PEN.x1, PEN.z1], [PEN.x0, PEN.z0 + 1, PEN.x0, PEN.z1 - 1], [PEN.x1, PEN.z0 + 1, PEN.x1, PEN.z1 - 1]]) {
      await nether(`fill ${x0} ${PEN.y} ${z0} ${x1} ${PEN.y} ${z1} minecraft:nether_brick_fence`);
    }
    await eventually(() => bot.blockAt(new Vec3(PEN.x0, PEN.y, PEN.z0))?.name === "nether_brick_fence" && bot.blockAt(new Vec3(PEN.x1, PEN.y, PEN.z1))?.name === "nether_brick_fence" && bot.blockAt(new Vec3(PEN.x0 + 2, PEN.y, PEN.z0 + 2))?.name === "air", "the pen", 8000);
  }, PEN_FOOD, PEN_HEALTH);
  await bot.look(-Math.PI / 2, 0, true);
  await arena.cmd("effect clear {bot}");
  const w = watch();
  arena.body.reflexes.start();
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(250);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(500);
    await finish(w, arm, "pen", rep, {});
  }
}

async function directCase(arm: string, kase: string, rep: number): Promise<void> {
  const bot = arena.bot;
  const spot = SPOTS[kase.split("-")[1] ?? "rim"];
  await setUp(arm, spot.at, spot.hoglins, true);
  const placed = `${r1(bot.entity.position.x)},${bot.entity.position.y.toFixed(3)},${r1(bot.entity.position.z)}${bot.entity.onGround ? "" : " air"}`;
  await arena.cmd("effect clear {bot}");
  const w = watch();
  if (kase.startsWith("lift")) {
    // A hoglin's throw: up 0.45 (the game's push of the throw, its knockback 1 less the armour's resistance), a little west;
    // "lift-<spot>-<up>-<ms>": up that fast, the flight called that long after (0.6 at 400 ms: about 2.4 up, the top; 0.8 at
    // 450 ms: about 4 up, cm4ib-01's state at 5041817 had the bot at y 78, 3 over the shelf).
    const [, , up, wait] = kase.split("-");
    bot.entity.velocity.y = up ? Number(up) : 0.45;
    bot.entity.velocity.x = -0.1;
    await sleep(wait ? Number(wait) : 60);
  }
  const airAtCall = !bot.entity.onGround;
  const yAtCall = r1(bot.entity.position.y);
  setReacting(bot, "flee_group");
  const signal = AbortSignal.timeout(CASE_MS);
  let outcome = "";
  try {
    outcome = await fleeGroupForTests(arena.body.context(signal)).catch((e: unknown) => `ended: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    setReacting(bot, null);
    await quiet();
    await finish(w, arm, kase, rep, { placed, airAtCall, yAtCall, outcome: outcome.slice(0, 900) });
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const kase of CASES) {
    for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
      test(`toss1 ${arm} ${kase} ${rep}: two hoglins at hand on cm4ib-01's shelf (${kase})`, { timeout: 300_000 }, async () => {
        if (kase === "run") await runCase(arm, rep);
        else if (kase === "pen") await penCase(arm, rep);
        else await directCase(arm, kase, rep);
      });
    }
  }
}
