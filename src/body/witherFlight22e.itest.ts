// Round 22e on the server (docs/phases/22e.md): z22f's death (main 69573e66, 2026-12-07, 150.27 min, "slain by Wither Skeleton"
// at (-190, 64, 108)) set up at its own place: the fixture 22e-z22f-corridor (read offline from a copy of the death world's
// DIM-1 region r.-1.0.mca) laid at its own coordinates in the Nether. A fortress corridor three wide (z 106..108, floor y 63)
// running west from its end over the open air at x -151; a junction at x -164..-160 whose two arms are broken off as well, so
// everything east of the bot is a dead end; west the corridor goes on past side corridors at x -194..-190.
// The run, its flight: health 11.5 with the Wither on, one wither skeleton at hand west of the bot, two skeletons 12 and more
// west, `flee_group` "1 wither_skeleton (nearest 1.1), 2 skeleton (nearest 12.2); weight 2 of 1.5" ran east from x -179 to -167,
// the wither skeleton at its heels; the next leg (14j's dead end ahead passed over) went back west past it, toward the skeletons;
// a second wither skeleton from a side corridor at x -188; dead 9.4 s into the flight, every blow with the shield down.
// The drill: the bot at the flight's start (-179.2, 64, 108.3) facing west, health 11.5, food 16, the Wither on (10 s), the run's
// kit at -9.7 s (a golden helmet at 0.68, iron at 0.86 to 0.88, the shield at 0.40 and two spare, the iron sword in the hand,
// 34 cobblestone and 36 netherrack); a wither skeleton with a stone sword 1.3 west of it, a second in the side corridor south
// at x -191.5 out of sight, two skeletons with bows 12.3 and 17.3 west in the corridor. Easy (the run's: its blows 2.5 through
// that armour), vanilla perception, spawning off; the reflexes on, no program.
// Arms (WF22E_ARMS "line,fix", alternating rep by rep): `line` the round's knobs all off (fleeAway.ts fleeAwayKnobs, heldCell.ts,
// fightOn.ts, plainCrowd.ts kitKindKnobs.villager), `fix` all on (the round's defaults). WF22E_REPS the reps of each arm (3),
// WF22E_MS each rep's time (40 s). One MEASURE line a rep: died, the lowest health, the hurts (the shield up or down at each),
// the wither skeletons' blows, the flight's plans (refuges), its dead ends and the away rule's lines, how it ended, where; the
// group read and how each skeleton is known at the first ticks (150, 400, 900 ms).
// Measured (docs/phases/22e.md section 5.5, wf3): the run's flight begins in every rep of both arms (weight 2 of 1.5 at the
// first read) once the corridor's chunks are in; its first leg goes to the dead end's far end (13u, (-152, 64, 106)) in both
// arms and the walls close there: the run's second leg (the turn back west at x -167 with the wither skeleton at its heels) does
// not come, so this drill shows no regression of the away rule here, not its effect (fleeAway22e.test.ts replays that pick).
//   WF22E_REPS=3 npm run test:file -- --keep src/body/witherFlight22e.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { fightOnKnobs } from "./fightOn";
import { fleeAwayKnobs } from "./fleeAway";
import { howKnown } from "./mobKnown";
import { entityInSight, entityInView, eyePosition } from "./sight";
import { forgetFortressSightings } from "./fortressSight";
import { heldCellKnobs } from "./heldCell";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { kitKindKnobs } from "./plainCrowd";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

const ARMS = (process.env.WF22E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.WF22E_REPS ?? 3);
const CASE_MS = Number(process.env.WF22E_MS ?? 40000);
const TAG = "wf22e";

const SITE = readSite("22e-z22f-corridor");
const K = SITE.kept;
const AREA = `x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}`;

/** The run's spot at the flight's start (-9.4 s), facing west toward the wither skeleton. */
const START = { x: -179.2, y: 64, z: 108.3 };
const START_YAW = 90;
/** The wither skeleton at hand (its blow at -9.6 s came from (-179.7, 64.8, 108.7)), a step west so the two do not overlap. */
const WITHER_AT_HAND = { x: -180.5, y: 64, z: 108.5 };
/** The second (its blow at -0.5 s from (-188.4, 65, 109.4)): unknown at the flight's start, put in the side corridor south. */
const WITHER_SIDE = { x: -191.5, y: 64, z: 115.5 };
/**
 * The two skeletons of the group read (nearest 12.2 at the flight's start; the arrow at -2.2 s from (-186.5, 64, 108.7)), both
 * within the group read's 16 for shooters in sight (reflexes.ts DANGER_SHOOTERS_NEAR), as in the run: one alone beside the lone
 * wither skeleton weighs nothing (20c, loneStriker.ts skeletonBesideLone), and the first version of this drill (the second 17.3
 * off) met fight_close and 21b's walls instead of the run's flight.
 */
const SKELETONS = [
  { x: -191.5, y: 64, z: 108.5 },
  { x: -194.5, y: 64, z: 107.5 }
];

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(arm: string): void {
  // `line`: the round's knobs off; `fix`: on (the defaults).
  const on = arm !== "line";
  fleeAwayKnobs.on = on;
  kitKindKnobs.villager = on;
  heldCellKnobs.nookBlows = on;
  heldCellKnobs.noWallsHeld = on;
  heldCellKnobs.heldFirst = on;
  fightOnKnobs.on = on;
}

before(async () => {
  arena = await openArena("Wither22f");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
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

/** The place as the death left it: laid once whole (the server's own lava round the box kept out), then put back cell by cell. */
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
    // 14o's ring: where the server's own Nether holds lava round the box and over it, netherrack.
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

/** z22f's kit at -9.7 s (its state and hotbar records; the equipment's wear), food `food`. */
async function kit(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  const hotbar: string[] = [
    "minecraft:cooked_porkchop 30",
    "minecraft:oak_boat 1",
    "minecraft:oak_boat 1",
    `${worn("stone_pickaxe", 130, 131)} 1`,
    "minecraft:crafting_table 1",
    "minecraft:netherrack 36",
    `${worn("stone_pickaxe", 86, 131)} 1`,
    `${worn("iron_sword", 243, 250)} 1`,
    "minecraft:iron_helmet 1"
  ];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  await eventually(() => bot.inventory.slots[44]?.name === "iron_helmet", "the hotbar", 8000);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 14, 131)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 20, 250)}`);
  await arena.cmd("give {bot} minecraft:iron_pickaxe 1");
  await arena.cmd("give {bot} minecraft:shield 1");
  await arena.cmd("give {bot} minecraft:shield 1");
  await arena.cmd("give {bot} minecraft:iron_helmet 1");
  await arena.cmd("give {bot} minecraft:bow 1");
  await arena.cmd("give {bot} minecraft:water_bucket 1");
  const rest: Array<[string, number]> = [
    ["oak_log", 22], ["cobblestone", 34], ["coal", 16], ["gravel", 16], ["raw_iron", 13], ["ender_pearl", 13], ["white_wool", 5],
    ["oak_door", 3], ["warped_roots", 3], ["flint", 2], ["stick", 2], ["warped_nylium", 2], ["nether_bricks", 2], ["raw_gold", 2],
    ["arrow", 2], ["oak_planks", 1], ["iron_ingot", 1], ["furnace", 1]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("golden_helmet", 52, 77)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 211, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 198, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 168, 195)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 134, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "furnace"), "the armour, the shield and the rest", 8000);
  bot.setQuickBarSlot(7);
  await readyShield(bot).catch(() => false);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

/** Health brought down to `health` by magic. */
async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
}

async function summon(kind: string, p: { x: number; y: number; z: number }): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  hurts: number;
  hurtsUp: number;
  blows: number;
  blowsUp: number;
  died: boolean;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, hurts: 0, hurtsUp: 0, blows: 0, blowsUp: 0, died: false, stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    if (!/^(reflex)$/.test(name)) w.lines.push(`${at()} event ${name}: ${detail.slice(0, 600)}`);
    addEvent.call(this, name, detail);
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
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
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 900)}`)),
    on<string>("walls", (line) => void w.lines.push(`${at()} walls: ${String(line).slice(0, 400)}`)),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 160)}`)),
    on<unknown>("flight_dead_end", (d) => void w.lines.push(`${at()} flight_dead_end ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_dead_end_ahead", (d) => void w.lines.push(`${at()} flight_dead_end_ahead ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_away", (d) => void w.lines.push(`${at()} flight_away ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("flight_plan", (d) => void w.lines.push(`${at()} flight_plan ${JSON.stringify(d).slice(0, 300)} at ${where()}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        w.hurts += 1;
        if (bot.usingHeldItem) w.hurtsUp += 1;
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

async function flightCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  applyArm(arm);
  await placeBack();
  await kit(16);
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} ${START_YAW} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - START.x) < 0.1 && Math.abs(bot.entity.position.z - START.z) < 0.1, "at the start", 15000);
  forgetCaution(bot);
  forgetSpawners(bot);
  // 22e2 (docs/phases/22e2.md, part C; 22e's open question 9): nothing of an earlier rep's furnace (the cook reflex's loads: z22b's
  // `full` line rep 3 walked in to the furnace an earlier rep had left).
  forgetCooking(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  await arena.cmd("effect clear {bot}");
  await healthTo(11.5);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:resistance 30 255 true");
  // The corridor's chunks in the bot's world before the mobs (wfdebug2: the first case after a drill in the Overworld read the
  // second skeleton and the side wither skeleton, in the next chunk columns, as out of sight while their columns were not in yet;
  // in the run the bot had been in the corridor for minutes).
  const columns = [-208, -192, -176, -160].flatMap((x) => [96, 112].map((z) => new Vec3(x, 64, z)));
  await eventually(() => columns.every((c) => bot.blockAt(c) !== null), "the corridor's chunks", 20000).catch(() => undefined);
  const w = watch();
  w.lines.push(`chunks in: ${columns.filter((c) => bot.blockAt(c) !== null).length} of ${columns.length}`);
  await summon("wither_skeleton", WITHER_AT_HAND);
  await summon("wither_skeleton", WITHER_SIDE);
  for (const s of SKELETONS) await summon("skeleton", s);
  await sleep(600);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  // The Wither of the blows before (-18.4 s and -9.6 s): on for the next 10 s.
  await arena.cmd("effect give {bot} minecraft:wither 10 0");
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on at ${bot.entity.position} h${r1(bot.health)} food ${bot.food}`);
  arena.body.reflexes.start();
  // The group read and how each hostile is known, at the first ticks (why the flight begins or not).
  const readGroup = (): void => {
    const d = (arena.body.reflexes as unknown as { dangerNow(): { flee: boolean; score: number; need: number; members: Array<{ name: string; distance: number }> } }).dangerNow();
    const known = Object.values(bot.entities)
      .filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 24 && /skeleton/.test(e.name ?? ""))
      .map((e) => `${e.name} ${r1(e.position.distanceTo(bot.entity.position))} ${howKnown(bot, e) ?? "unknown"} (view ${entityInView(bot, e)}, sight ${entityInSight(bot, e)}, cell ${bot.blockAt(e.position) ? "in" : "not in"}, at ${r1(e.position.x)},${r1(e.position.y)},${r1(e.position.z)})`);
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s group read: flee ${d.flee}, weight ${r1(d.score)} of ${d.need}, members ${d.members.map((m) => `${m.name} ${r1(m.distance)}`).join(", ")}; known ${known.join(", ")}; yaw ${r1(bot.entity.yaw)} pitch ${r1(bot.entity.pitch)} eye ${eyePosition(bot)}`);
  };
  for (const ms of [150, 400, 900]) setTimeout(() => { try { readGroup(); } catch (e) { w.lines.push(`group read failed: ${String(e)}`); } }, ms);
  try {
    while (Date.now() - w.t0 < CASE_MS && bot.health > 0) await sleep(500);
  } finally {
    arena.body.interrupt("the case's end");
    await quiet();
    await sleep(800);
    w.stop();
    const near = bot.entity ? Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 8).map((e) => `${e.name} ${r1(e.position.distanceTo(bot.entity.position))}`) : [];
    const ends = w.lines.filter((l) => / end flee_group /.test(l)).join(" ");
    const way = /up a pillar/.test(ends) ? "pillar" : /walled in|walls/.test(ends) ? "walls" : /last resort/.test(ends) ? "fight" : /ran \d+ blocks/.test(ends) ? "ran" : "?";
    const data = { died: w.died, minHealth: r1(w.minHealth), hurts: w.hurts, hurtsUp: w.hurtsUp, blows: w.blows, blowsUp: w.blowsUp, way, health: w.died ? 0 : r1(bot.health), end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?", near: near.join(", "), seconds: r1((Date.now() - w.t0) / 1000), lines: w.lines };
    console.log(`MEASURE ${TAG} ${arm} z22f ${rep} ${JSON.stringify(data)}`);
    await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
    test(`z22f ${arm} ${rep}: the fortress corridor's flight, a wither skeleton at hand, two skeletons west, health 11.5 with the Wither`, { timeout: 400_000 }, async () => {
      await flightCase(arm, rep);
    });
  }
}
