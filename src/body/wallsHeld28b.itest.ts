// Round 28b on the server (docs/phases/28b.md): z28f's death (snap-c8d85c7e, 2026-12-12, 154.9 min, "slain by Wither Skeleton" at
// (-401, 60, -595)) set up at its own place: the fixture 28b-z28f-bridge (read offline from a copy of the death world's DIM-1 region
// r.-1.-2.mca) laid at its own coordinates in the Nether. A fortress bridge five wide (z -599..-595, floor y 59, a railing one high
// on each side, the walkway z -598..-596) over a drop of about 15; a crossing at x -407..-403 whose arms run north and south.
// The run: `flee_group` "3 wither_skeleton (nearest 2.9), 1 blaze (nearest 13.9); weight 3.5 of 3" from the fortress west along the
// bridge; at the crossing the blaze 2.4 off ahead, the three behind: the walls at (-403, 60, -596) ("7 to place, 0 held, can
// close"); the blaze's fireball knocked the bot a cell east, the walls planned anew ("5 to place"), the three in their cells and in
// its own, five blocks placed, the held cell struck with the block, the shield down at nearly every blow, dead in 5.5 s.
// The drill: the bot at (-399.5, 60, -596.5) facing east (yaw -90), the run's kit at the walls (a golden helmet at 0.62, iron
// chestplate and leggings at 0.79 and 0.78, diamond boots at 0.89, the shield at 0.39 and two spare, the diamond sword, 33 cobbled
// deepslate, 54 netherrack, 70 basalt, 15 blackstone, 13 nether bricks), health 20, food 19; the blaze held where z28f's stood
// (-404.9, 60, -596.8) (a barrier over its cells, its movement speed 0, wallMeal27c.itest.ts's way): it shoots as it will and
// knocks as it will; three wither skeletons with stone swords on the walkway 3 to 5 east. Easy (the run's blows 2.2 through that
// armour), vanilla perception, spawning off; the reflexes on, no program.
// The place as the run left it but for the run's own walls (the five blocks and the roof's block at x -402..-401) and three fires
// set by its blazes: air again (UNMADE).
// Parts (W28B_PARTS "held,fire"):
//  - `held` (part 1): arms `line` (heldCell.ts heldFightKnobs.on off) and `fix` (on).
//  - `fire` (part 2): the same drill (three wither skeletons: with two and the blaze, 2.5 of 3, no flight began and the first
//    form's rep met the pair with defend), and a fire set by command in the bot's feet cell at the walls' first plan line; arms `line` (wallFire.ts flightFireKnobs.punch off) and `fix` (on); part 1's knob on in both (as shipped), so
//    the two arms differ in part 2 alone.
// W28B_HELD_ARMS and W28B_FIRE_ARMS (else W28B_ARMS, else "line,fix") a part's arms, W28B_REPS the reps of each arm (3), W28B_MS each rep's time (40 s), arms alternating rep by rep. One MEASURE line a rep: died,
// the lowest health, the wither skeletons' blows (the shield up or down at each), the fireballs that hit, the walls' blocks and the
// sides closed at the end, the shield fights, the steps out of the fire (out_of_fire), the fires punched out, the lines.
// Measured (docs/phases/28b.md section 4, 3 reps an arm): `held` line dead 3 of 3 (9 to 15 s, 31 of 34 blows with the shield
// down, the walls never closed), fix alive 3 of 3 (lowest 5.1 to 7.8, the walls closed on all eight cells, two or three killed with
// the shield); `fire` line dead 2 of 3 (out_of_fire out of the walls 1 or 2 times a rep), fix alive 3 of 3 (the fire punched out
// once, no step out, the walls closed).
//   W28B_PARTS=held W28B_REPS=3 npm run test:file -- --keep src/body/wallsHeld28b.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { forgetFortressSightings } from "./fortressSight";
import { heldFightKnobs } from "./heldCell";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";
import { flightFireKnobs } from "./wallFire";

const PARTS = (process.env.W28B_PARTS ?? "held,fire").split(",").map((s) => s.trim()).filter(Boolean);
/** The arms of a part: W28B_HELD_ARMS, W28B_FIRE_ARMS, else W28B_ARMS, else both. */
const armsOf = (part: string): string[] => (process.env[`W28B_${part.toUpperCase()}_ARMS`] ?? process.env.W28B_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.W28B_REPS ?? 3);
const CASE_MS = Number(process.env.W28B_MS ?? 40000);
const TAG = "w28b";

const SITE = readSite("28b-z28f-bridge");
const K = SITE.kept;
const AREA = `x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}`;

/** The run's own walls (five blocks and the roof's) and three fires its blazes set: not the place before the walls. */
const UNMADE = [[-402, 60, -597], [-402, 61, -597], [-401, 60, -596], [-401, 61, -596], [-402, 61, -595], [-401, 62, -596], [-399, 61, -595], [-396, 59, -585], [-375, 61, -590]];

const START = { x: -399.5, y: 60, z: -596.5 };
const START_YAW = -90;
/** The blaze #25599 where its fireball came from at the knock (154.755 min). */
const BLAZE_AT = { x: -404.9, y: 60, z: -596.8 };
/** Three wither skeletons on the walkway behind the flight (the nearest 2.9 at its start). */
const WITHERS = [
  { x: -396.5, y: 60, z: -596.5 },
  { x: -395.5, y: 60, z: -597.5 },
  { x: -394.5, y: 60, z: -596.5 }
];

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(part: string, arm: string): void {
  // Part 1's arms its own knob (part 2's off, the line's); part 2's arms its own (part 1's on, as shipped).
  heldFightKnobs.on = part === "held" ? arm !== "line" : true;
  flightFireKnobs.punch = part === "fire" ? arm !== "line" : false;
}

before(async () => {
  arena = await openArena("Walls28b");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  heldFightKnobs.on = true;
  flightFireKnobs.punch = true;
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

/** The place as the death left it, but for the run's own walls: laid once whole (the server's lava round the box kept out), then put back. */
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
    // 14o's ring (witherFlight22e.itest.ts): where the server's own Nether holds lava round the box and over it, netherrack.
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
  for (const [x, y, z] of UNMADE) await nether(`setblock ${x} ${y} ${z} minecraft:air`);
  // The barrier over the held blaze's cells (its box spans x -406..-405, z -598..-597), cleared again at the end of each rep.
  await nether(`fill -407 63 -599 -404 63 -596 minecraft:barrier`);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** z28f's kit at the walls (154.746 min: its state record; the wear of its equipment record), food `food`. */
async function kit(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  const hotbar: string[] = [
    "minecraft:diamond_sword 1",
    "minecraft:diamond_pickaxe 1",
    "minecraft:stone_pickaxe 1",
    "minecraft:bread 25",
    "minecraft:cobbled_deepslate 33",
    "minecraft:netherrack 54",
    "minecraft:cooked_porkchop 6",
    "minecraft:crafting_table 1",
    "minecraft:water_bucket 1"
  ];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  await eventually(() => bot.inventory.slots[44]?.name === "water_bucket", "the hotbar", 8000);
  await arena.cmd("give {bot} minecraft:shield 1");
  await arena.cmd("give {bot} minecraft:shield 1");
  await arena.cmd("give {bot} minecraft:iron_helmet 1");
  const rest: Array<[string, number]> = [
    ["basalt", 70], ["oak_log", 18], ["blackstone", 15], ["nether_bricks", 13], ["feather", 13], ["iron_ingot", 10], ["cooked_mutton", 8],
    ["cooked_chicken", 7], ["arrow", 7], ["soul_sand", 5], ["coal", 5], ["rotten_flesh", 4], ["oak_door", 3], ["bone", 3], ["oak_boat", 2],
    ["oak_planks", 2], ["gold_ingot", 2], ["stick", 2], ["string", 1], ["nether_brick_stairs", 1], ["smoker", 1], ["furnace", 1]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("golden_helmet", 48, 77)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 190, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 176, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("diamond_boots", 382, 429)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 131, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[8]?.name === "diamond_boots" && bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "furnace"), "the armour, the shield and the rest", 8000);
  // The run held the stone pickaxe at the flight's start (its observation).
  bot.setQuickBarSlot(2);
  await readyShield(bot).catch(() => false);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
}

async function summon(kind: string, p: { x: number; y: number; z: number }): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  blows: number;
  blowsUp: number;
  fireballs: number;
  fights: number;
  outOfFire: number;
  punched: number;
  /** The sides closed as the bot died (its world then still the Nether's). */
  closedAtDeath: string | null;
  died: boolean;
  stop(): void;
}

function watch(part: string): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, blows: 0, blowsUp: 0, fireballs: 0, fights: 0, outOfFire: 0, punched: 0, closedAtDeath: null, died: false, stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  let fireSet = false;
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    if (!/^(reflex)$/.test(name)) w.lines.push(`${at()} event ${name}: ${detail.slice(0, 400)}`);
    addEvent.call(this, name, detail);
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "blaze") {
      w.fireballs += 1;
      w.lines.push(`${at()} blaze hit (shield ${bot.usingHeldItem ? "up" : "down"}) at ${where()}`);
      return;
    }
    if (cause?.name !== "wither_skeleton") return;
    w.blows += 1;
    if (bot.usingHeldItem) w.blowsUp += 1;
    w.lines.push(`${at()} blow (shield ${bot.usingHeldItem ? "up" : "down"}) at ${where()} from (${r1(cause.position.x)},${r1(cause.position.y)},${r1(cause.position.z)})`);
  };
  bot._client.on("damage_event", onDamage);
  const offs = [
    () => {
      body.addEvent = addEvent;
      bot._client.removeListener("damage_event", onDamage);
    },
    on<{ name: string; why: string }>("reaction_start", (d) => {
      if (d.name === "out_of_fire") w.outOfFire += 1;
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 700)}`)),
    on<string>("walls", (line) => {
      const text = String(line);
      if (/the shield fight before the next block/.test(text)) w.fights += 1;
      if (/punched out/.test(text)) w.punched += 1;
      w.lines.push(`${at()} walls: ${text.slice(0, 400)}`);
      // Part 2: the fire set in the bot's feet cell at the walls' first plan line.
      if (part === "fire" && !fireSet && /plan: \d+ to place/.test(text) && bot.entity) {
        fireSet = true;
        const f = bot.entity.position.floored();
        void nether(`setblock ${f.x} ${f.y} ${f.z} minecraft:fire keep`).then((out) => void w.lines.push(`${at()} fire set at (${f.x}, ${f.y}, ${f.z}): ${out.slice(0, 80)}`));
      }
    }),
    on<unknown>("flight_dead_end", (d) => void w.lines.push(`${at()} flight_dead_end ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_away", (d) => void w.lines.push(`${at()} flight_away ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_plan", (d) => void w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, 300)} at ${where()}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      else w.closedAtDeath ??= sidesClosed();
      if (bot.health < lastHealth - 0.01) w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)} at ${where()}${bot.usingHeldItem ? " (shield up)" : ""}${bot.entity && (bot.entity as unknown as { onFire?: boolean }).onFire ? " burning" : ""}`);
      lastHealth = bot.health;
    })
  ];
  w.stop = () => {
    for (const off of offs) off();
    w.died = deaths > deaths0;
  };
  return w;
}

/** The sides of the bot's cell closed at the end: of its eight side cells (feet and head, four ways), how many hold a block. */
function sidesClosed(): string {
  const bot = arena.bot;
  if (!bot.entity) return "?";
  const f = bot.entity.position.floored();
  let closed = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const dy of [0, 1]) {
    const b = bot.blockAt(f.offset(dx, dy, dz));
    if (b && b.boundingBox === "block") closed += 1;
  }
  return `${closed} of 8 round (${f.x}, ${f.y}, ${f.z})`;
}

async function wallsCase(part: string, arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(part, arm);
  await placeBack();
  await kit(19);
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - START.x) < 0.1 && Math.abs(bot.entity.position.z - START.z) < 0.1, "at the start", 15000);
  forgetCaution(bot);
  forgetSpawners(bot);
  forgetCooking(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:resistance 30 255 true");
  const columns = [-416, -400, -384].flatMap((x) => [-608, -592].map((z) => new Vec3(x, 60, z)));
  await eventually(() => columns.every((c) => bot.blockAt(c) !== null), "the bridge's chunks", 20000).catch(() => undefined);
  const placed0 = placedBlocks(bot).length;
  const w = watch(part);
  // The blaze held where z28f's stood (wallMeal27c.itest.ts's way: its movement speed 0, the barrier over it).
  const blaze = await nether(`summon minecraft:blaze ${BLAZE_AT.x} ${BLAZE_AT.y} ${BLAZE_AT.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  if (!/Summoned/.test(blaze)) throw new Error(blaze);
  await nether(`attribute @e[type=minecraft:blaze,tag=${TAG},limit=1] minecraft:movement_speed base set 0`);
  for (const p of WITHERS) await summon("wither_skeleton", p);
  await sleep(600);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on at ${bot.entity.position} h${r1(bot.health)} food ${bot.food}`);
  arena.body.reflexes.start();
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(500);
  } finally {
    const closed = w.closedAtDeath ?? sidesClosed();
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    const near = bot.entity ? Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 8).map((e) => `${e.name} ${r1(e.position.distanceTo(bot.entity.position))}`) : [];
    const walls = w.lines.filter((l) => / walls: /.test(l)).length > 0;
    const data = { died: w.died, minHealth: r1(w.minHealth), blows: w.blows, blowsUp: w.blowsUp, fireballs: w.fireballs, walls, placed: placedBlocks(bot).length - placed0, closed, fights: w.fights, outOfFire: w.outOfFire, punched: w.punched, health: w.died ? 0 : r1(bot.health), end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", near: near.join(", "), seconds: r1((Date.now() - w.t0) / 1000), lines: w.lines };
    console.log(`MEASURE ${TAG} ${part} ${arm} ${rep} ${JSON.stringify(data)}`);
    await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (const part of PARTS) {
  for (let rep = 1; rep <= REPS; rep++) {
    const arms = armsOf(part);
    for (const arm of rep % 2 === 1 ? arms : [...arms].reverse()) {
      test(`z28f ${part} ${arm} ${rep}: the bridge's flight walls with three wither skeletons behind and the blaze ahead${part === "fire" ? ", a fire in the bot's cell" : ""}`, { timeout: 400_000 }, async () => {
        await wallsCase(part, arm, rep);
      });
    }
  }
}
