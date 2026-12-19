// Round 8v2 on the server (docs/phases/8v2.md), the owner's word of 2026-12-05 on 20a3's open point 4 ("a round of its own,
// measure first"): 8v's walls at the critical health in the open, under shooters. A plain open-cave drill beside 20a3's real place
// (caveShooters20a3.itest.ts, the case `skel`): a cave room under stone in the sky, 25 by 25 and 5 high, lit, spawning off; the
// bot in the middle of its north half at health 6, the kit of z19c-s3's flight (an iron chestplate, the shield in the off hand,
// the stone sword held, 128 cobblestone, an iron pickaxe, 3 cooked rabbit), food 19 with no saturation (healing at 1 a 4 s);
// three skeletons with bows (the spawn's hand, testing/spawnHand.ts summonArmed, read back) on an arc 10 off in front of it, set on it. The
// reflexes alone (no program), LOW8V2_MS a rep (45 s).
// Layouts (LOW8V2_LAYOUTS, both by default): `room`, the room closed all round (no way out of their sight but the walls);
// `exit`, the same with a passage 2 wide and 3 high out of its north wall behind the bot, 8 north, then 13 east round the corner
// to a chamber 6 by 10 (out of their sight round it).
// Arms (LOW8V2_ARMS, alternating rep by rep): `walls` (main: shooterKnobs.lowWalls on, 8v's walls at health 6 where it stands)
// and `flight` (lowWalls off: the flight in their place). LOW8V2_REPS the reps of each arm (6).
// One MEASURE line a rep: died, the lowest health, the arrows and blows (the server's damage_event), the seconds a skeleton saw
// the bot (climbRule.ts shooterSeeing), 8v's walls (their start, plan, the four sides shut and the roof on, the arrows and
// blows until shut, their end), the flights in their place, the skeletons killed, the reactions.
//   MC_SERVER=8 npx tsx tools/coordinator/lockrun.ts 8 "8v2 open cave" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/lowWalls8v2.itest.ts
// Round 8v5 (docs/phases/8v5.md; the owner's word of 2026-12-05 on 8v2's open point 2, his Q189): the walls' answer to a hit's
// knock-back out of their cell while they go up (walls.ts knockKnobs.answer). Arms `knockoff` (the line: 8v's walls, no answer),
// `back` (back to the middle of the walls' cell) and `anew` (the walls planned anew round the cell it was pushed into), all with
// the low walls on; `walls` and `flight` take the knob as it is (its default). The layout `knock` (LOW8V2_LAYOUTS=knock): the
// room, and once LOW8V2_KNOCK_AFTER (2) of the walls' 8 cells stand, the shield down and the bot in the middle of its cell, the
// harness gives it one knock toward a side still open that it does not face (its look more than 70 degrees off it: not the cell
// it clicks, where the pilot's push went into the block just placed; the pilot's arrows from the skeletons' side were all taken by
// the shield, so the shield down): an arrow (LOW8V2_KNOCK_BY=arrow, the default; coverBack11i's way) summoned 0.7 from its middle
// on the other side at its chest (just outside the box the arrow's hit counts: 0.3 and 0.3), at a bow's speed (1.6 a tick) toward
// that side, damage 0.5 (a hurt of 1), no owner, the cell it starts in (the other side's, at the head) open (the first drill's
// arrow there stuck in a wall behind it; one summoned over the head, 2.3 up and 0.8 down a tick, never hit in two tries): it hits
// within a tick, the push an arrow's (one cell, the arrow's own direction); or
// (LOW8V2_KNOCK_BY=damage) `damage <bot> 1 minecraft:arrow at` a point 2 off the other way (the game's knock-back of a hurt with a
// source: the pilot's push went 2 cells, past the wall cell, where the walls' arrows pushed one); again at the next such moment if
// the bot did not leave its cell's middle (the shield, the block in first), 4 tries at most; never within 0.7 s of a hurt (the
// drill's first reps: a skeleton's arrow 0.1 s before the knock, the knock's own hit in the hurt time after it, no push of its own). The MEASURE's
// walls add their cell (the plan's, and anew's), the times and seconds the bot was out of it while they ran, whether it was in it
// at their end, the walls' knock lines, and the harness's knock.
//   MC_SERVER=6 LOW8V2_ARMS=knockoff,back,anew LOW8V2_LAYOUTS=knock npx tsx tools/coordinator/lockrun.ts 6 "8v5 knock" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/lowWalls8v2.itest.ts
// Round wall3 (docs/phases/wall3.md): the arm `near` (walls.ts knockStepOf's `near`, wall3's default): the cell it was knocked
// into or the nearest it can stand in, never one a mob's box is in.
// Round 22e12 (docs/phases/22e12.md; 22e11's open point 2): 8v5's centred gate with the floats' slack (walls.ts knockSlackKnobs,
// withinKnockOff). The arms `k12line` and `k12fix` are 8v5's `back` with 22e12's slack off and on. LOW8V2_AT "x,y,z" moves the room
// (7700, 160, 7700 by default): at 8192 or more from 0 a body pressed against a block stands 0.2000000000007276 off its cell's
// middle (the line's floats over KNOCK_OFF), under 8192 0.1999999999998181 (under it; the line and the fix the same there). The
// layout `knockwall` (22e12): the room with a stone column in the start cell's north side (feet and head, one of the walls' four
// sides standing as a rock beside a cave's walls' cell stands); from the walls' start (their knock check runs before the first
// click), the shield down, on the ground, 0.7 s after a hurt and the body in its cell's middle (within 0.15), the harness presses
// it into the column (`damage <bot> 0.1 minecraft:arrow at` a point 2 south of the cell's middle at the chest: the hurt's push
// north, stopped by the column), LOW8V2_PRESSES (3) times at most, LOW8V2_PRESS_GAP_MS (800) apart at least (the walls close in
// about 3 s; a press the game refuses in the hurt time is not counted, and the first waits 0.7 s from the case's start), and
// reads the body's offset from the middle each tick (17 digits; the press's own read 0.6 s after it); then (3 presses, 2.5 s
// after the last, or the body held against the column 1 s after one; 0.9 s after a press at least) 8v5's knock as in `knock` (toward
// an open side it does not face; every layout's gate there within 0.2 and the floats' slack, and its "knocked off the middle" over
// them: the harness's own read of the middle has the same floats). The MEASURE's walls add the presses, the walls' steps into their
// own cell within 2.5 s of a press with the body seen pressed (`spurious`), the knock answered (a step within 3 s of it) and the
// gaps of the 8 cells and the roof round the walls' cell at their end.
//   LOW8V2_AT=8700,160,8700 LOW8V2_ARMS=k12line,k12fix LOW8V2_LAYOUTS=knockwall,knock LOW8V2_MS=35000 npm run test:file -- --keep src/body/lowWalls8v2.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { shooterSeeing } from "./climbRule";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { shooterKnobs } from "./shooterFight";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import { KNOCK_OFF, KNOCK_SLACK, WALL_SIDES, knockKnobs, knockSlackKnobs, type KnockAnswer } from "./walls";

const ARMS = (process.env.LOW8V2_ARMS ?? "walls,flight").split(",").map((s) => s.trim()).filter(Boolean);
const LAYOUTS = (process.env.LOW8V2_LAYOUTS ?? "room,exit").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.LOW8V2_REPS ?? 6);
const CASE_MS = Number(process.env.LOW8V2_MS ?? 45000);
const TAG = "low8v2";
const START_HEALTH = 6;
/** 8v5: the knob as the process has it (its default or WALLS_KNOCK), for the arms that do not set it. */
const KNOCK_DEFAULT: KnockAnswer = knockKnobs.answer;
/** 8v5: the layout `knock`'s harness knock once this many of the walls' 8 cells stand. */
const KNOCK_AFTER = Number(process.env.LOW8V2_KNOCK_AFTER ?? 2);
/** 8v5: the harness knock by a summoned arrow (the default) or by the damage command. */
const KNOCK_BY = (process.env.LOW8V2_KNOCK_BY ?? "arrow").trim().toLowerCase() === "damage" ? "damage" : "arrow";
/** 22e12: the knob as the process has it, for the arms that do not set it. */
const SLACK22E12_0 = knockSlackKnobs.on;
/** 22e12: the layout `knockwall`'s presses into the column at most. */
const PRESSES = Number(process.env.LOW8V2_PRESSES ?? 3);
/** 22e12: `knockwall`'s presses (and its knock) once this many of the 8 cells stand: the column's 2 (the gate is armed by then:
 * bunker's knock check runs before each click, the first one too, and the walls begin in the cell's middle). */
const PRESS_AFTER = 2;
/** 22e12: `knockwall`'s presses this far apart at least (ms; each is a hurt, and the next waits 0.7 s after a hurt anyway). */
const PRESS_GAP_MS = Number(process.env.LOW8V2_PRESS_GAP_MS ?? 800);

let arena: Arena;
const h = arenaHelpers(() => arena);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let deaths = 0;

/** The room's origin: the floor's top at N.y - 1; the room x and z -ROOM..ROOM, ROOM_H high. */
const N = ((): { x: number; y: number; z: number } => {
  // 22e12: LOW8V2_AT "x,y,z" (see the header).
  const v = (process.env.LOW8V2_AT ?? "").split(",").map((t) => Number(t.trim()));
  return v.length === 3 && v.every((n) => Number.isInteger(n)) ? { x: v[0], y: v[1], z: v[2] } : { x: 7700, y: 160, z: 7700 };
})();
const ROOM = 12;
const ROOM_H = 5;
const at = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
/** The stone round it all (the passage and the chamber inside). */
const LO = at(-ROOM - 4, -4, -30);
const HI = at(ROOM + 8, ROOM_H + 3, ROOM + 4);
const AREA = `x=${LO.x},y=${LO.y},z=${LO.z},dx=${HI.x - LO.x},dy=${HI.y - LO.y},dz=${HI.z - LO.z}`;
/** The bot's start: the north half's middle, facing the skeletons south (+z: yaw 0). */
const START = at(0, 0, -6);
/** The skeletons: on an arc 10 off in front of the bot (skeletons8v.itest.ts arc for three). */
const SKELETONS = [at(-9, 0, -1), at(0, 0, 4), at(9, 0, -1)];

const KIT: Array<[string, number]> = [["cobblestone", 64], ["cobblestone", 64], ["iron_pickaxe", 1], ["cooked_rabbit", 3]];

async function fill(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** The room (and with `exit` the passage and the chamber), built afresh: stone round it, air in it, light blocks under the roof. */
async function build(layout: string): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  for (let z0 = LO.z; z0 <= HI.z; z0 += 12) await fill({ x: LO.x, y: LO.y, z: z0 }, { x: HI.x, y: HI.y, z: Math.min(HI.z, z0 + 11) }, "minecraft:stone");
  await fill(at(-ROOM, 0, -ROOM), at(ROOM, ROOM_H - 1, ROOM), "minecraft:air");
  const lights: Array<{ x: number; y: number; z: number }> = [];
  for (let x = -ROOM + 3; x <= ROOM; x += 6) for (let z = -ROOM + 3; z <= ROOM; z += 6) lights.push(at(x, ROOM_H - 1, z));
  if (layout === "exit") {
    // North out of the wall behind the bot, then east round the corner, then the chamber.
    await fill(at(0, 0, -20), at(1, 2, -ROOM - 1), "minecraft:air");
    await fill(at(2, 0, -20), at(14, 2, -19), "minecraft:air");
    await fill(at(12, 0, -25), at(17, 3, -16), "minecraft:air");
    lights.push(at(0, 2, -16), at(7, 2, -20), at(14, 3, -20));
  }
  for (const p of lights) await h.run(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  // 22e12: `knockwall`'s column in the start cell's north side (START at(0, 0, -6)), at the feet and the head.
  if (layout === "knockwall") for (const dy of [0, 1]) await h.run(`setblock ${N.x} ${N.y + dy} ${N.z - 7} minecraft:stone`);
}

before(async () => {
  arena = await openArena("Low8v2Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await h.run(`forceload add ${LO.x} ${LO.z} ${HI.x} ${HI.z}`);
});

after(async () => {
  shooterKnobs.lowWalls = true;
  knockKnobs.answer = KNOCK_DEFAULT;
  knockSlackKnobs.on = SLACK22E12_0;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  for (let z0 = LO.z; z0 <= HI.z; z0 += 12) await fill({ x: LO.x, y: LO.y, z: z0 }, { x: HI.x, y: HI.y, z: Math.min(HI.z, z0 + 11) }, "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${LO.x} ${LO.z} ${HI.x} ${HI.z}`).catch(() => undefined);
  await sleep(500);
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

/** The kit, the start, food 19 with no saturation; the health left full (brought to 6 last). */
async function atStart(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 60 255 true");
  await h.run(`tp ${bot.username} ${START.x + 0.5} ${START.y} ${START.z + 0.5} 0 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - (START.x + 0.5)) < 0.2 && Math.abs(bot.entity.position.z - (START.z + 0.5)) < 0.2, "at the start", 15000);
  await eventually(() => h.nameAt(at(0, -1, -6)) === "stone" && h.nameAt(at(0, ROOM_H, 0)) === "stone" && h.nameAt(at(0, 0, 0)) === "air", "the room at the client", 10000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd(`give {bot} minecraft:stone_sword[minecraft:damage=76]`);
  for (const [item, n] of KIT) await h.give(item, n);
  await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate[minecraft:damage=14]");
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[minecraft:damage=3]");
  await eventually(() => bot.inventory.slots[6]?.name === "iron_chestplate" && bot.inventory.slots[45]?.name === "shield", "the chestplate and the shield", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand");
  // Full, then the saturation burnt off to food 19 (natural healing at 18 and more: 1 a 4 s).
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
  await eventually(() => bot.food <= 19, "food 19", 40000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
}

interface Walls8v {
  at: number;
  plan: string;
  sidesAt: number | null;
  shutAt: number | null;
  arrows: number;
  blows: number;
  endAt: number | null;
  end: string;
  /** 8v5: the walls' cell (the plan's; anew's after a knock), the times and seconds out of it while they ran, in it at their end. */
  feet: string;
  outs: number;
  outS: number;
  inAtEnd: boolean | null;
  /** 8v5: the walls' own knock lines ("knocked out of its cell ..."). */
  steps: string[];
  /** 8v5: the layout `knock`'s harness knock: when, where to, the tries, the bot out of its cell after it. */
  knock: { at: number; toward: string; tries: number; out: boolean } | null;
  /** 22e12: the presses into the column (`knockwall`), the offsets read after them, the steps into its own cell after a press with
   * the body pressed, a step answering the knock, the gaps of the 8 cells and the roof round the walls' cell at their end. */
  presses?: number;
  pressOffs?: string[];
  spurious?: number;
  answered?: boolean;
  gapsAtEnd?: number | null;
}
interface Flight {
  at: number;
  arrows: number;
  blows: number;
  endAt: number | null;
  end: string;
}

function sides4(): boolean {
  const bot = arena.bot;
  if (!bot.entity || bot.health <= 0) return false;
  const feet = bot.entity.position.floored();
  const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(feet.offset(dx, dy, dz))?.boundingBox === "block";
  return [0, 1].every((dy) => solid(1, dy, 0) && solid(-1, dy, 0) && solid(0, dy, 1) && solid(0, dy, -1));
}

function shutIn(): boolean {
  const bot = arena.bot;
  if (!sides4()) return false;
  return bot.blockAt(bot.entity.position.floored().offset(0, 2, 0))?.boundingBox === "block";
}

/** 8v5: the cell `p` is in, against the walls' cell `feet` (x, y, z): out when another column. */
function outOf(feet: { x: number; y: number; z: number } | null, p: { x: number; z: number }): boolean {
  return !!feet && (Math.floor(p.x) !== feet.x || Math.floor(p.z) !== feet.z);
}

async function oneCase(layout: string, arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  shooterKnobs.lowWalls = arm !== "flight";
  // 8v5: the knock's answer by the arm (the knob as it is in `walls` and `flight`).
  // wall3: `near` (walls.ts knockStepOf's: the cell it is in or the nearest it can stand in, none with a mob in it).
  knockKnobs.answer = arm === "knockoff" ? "off" : arm === "back" || arm === "k12line" || arm === "k12fix" ? "back" : arm === "anew" ? "anew" : arm === "near" ? "near" : KNOCK_DEFAULT;
  // 22e12: `k12line` and `k12fix` 8v5's `back` with the floats' slack off and on; the other arms the knob as it is.
  knockSlackKnobs.on = arm === "k12line" ? false : arm === "k12fix" ? true : SLACK22E12_0;
  const knocking12 = layout === "knock" || layout === "knockwall";
  await arena.cmd("time set 18000");
  await build(layout === "knock" ? "room" : layout);
  await atStart();
  // The skeletons with the spawn's bow, set on the bot while it cannot be hurt.
  for (const p of SKELETONS) {
    // bows2: the bow given and read back through summonArmed.
    const out = await summonArmed(h.run, `summon minecraft:skeleton ${p.x + 0.5} ${p.y} ${p.z + 0.5} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`);
    if (!/Summoned/.test(out)) throw new Error(out);
  }
  const bows = (): number => Object.values(bot.entities).filter((e) => e.name === "skeleton" && !!e.position && e.position.distanceTo(bot.entity.position) < 32 && (e as unknown as { heldItem?: { name?: string } | null }).heldItem?.name === "bow").length;
  await eventually(() => bows() >= SKELETONS.length, "the skeletons' bows seen", 8000);
  for (const p of SKELETONS) await h.run(`damage @e[type=minecraft:skeleton,tag=${TAG},limit=1,sort=nearest,x=${p.x + 0.5},y=${p.y},z=${p.z + 0.5},distance=..2] 0.5 minecraft:player_attack by ${bot.username}`);
  await sleep(1200);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
  await arena.cmd(`damage {bot} ${Math.max(0.5, Math.round((bot.health - START_HEALTH) * 2) / 2)} minecraft:magic`);
  await eventually(() => bot.health <= START_HEALTH + 0.3, `health ${START_HEALTH}`, 3000);

  const t0 = Date.now();
  const secs = (): number => r1((Date.now() - t0) / 1000);
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x - N.x)},${r1(bot.entity.position.y - N.y)},${r1(bot.entity.position.z - N.z)})` : "?");
  const deaths0 = deaths;
  const lines: string[] = [];
  const walls8v: Walls8v[] = [];
  const flights: Flight[] = [];
  let wallsNow: Walls8v | null = null;
  let flightNow: Flight | null = null;
  // 8v5: the walls' cell now, out of it now, and the harness's knock under way.
  let wallsFeet: { x: number; y: number; z: number } | null = null;
  let outNow = false;
  let knocking = false;
  let knockFiredAt = 0;
  /** 8v5: the last hurt: the harness knock waits 0.7 s after it (the game's hurt time: a hit within it takes no knock-back).
   * 22e12: from the case's start (the start's own damage to START_HEALTH: a press within its hurt time is refused). */
  let lastHurtAt = Date.now();
  /** 22e12: `knockwall`'s last press (ms) and whether the body stood pressed (0.2 off, within 1e-3) at its read. */
  let lastPressAt = 0;
  let pressedNow = false;
  const offOf = (f: { x: number; z: number }): number => Math.max(Math.abs(bot.entity.position.x - (f.x + 0.5)), Math.abs(bot.entity.position.z - (f.z + 0.5)));
  // 22e12: each tick within 2.5 s of a press: the body pressed against the column (0.2 off, within 1e-3), its first offset kept.
  const onPressTick = (): void => {
    if (frozen || pressedNow || !wallsNow || !wallsFeet || !bot.entity || Date.now() - lastPressAt > 2500) return;
    const o = offOf(wallsFeet);
    if (Math.abs(o - 0.2) >= 1e-3) return;
    pressedNow = true;
    (wallsNow.pressOffs ??= []).push(o.toPrecision(17));
    lines.push(`${secs()}s PRESSED off ${o.toPrecision(17)} at (${bot.entity.position.x.toFixed(4)},${bot.entity.position.z.toFixed(4)})`);
  };
  if (layout === "knockwall") bot.on("physicsTick", onPressTick);
  let arrows = 0;
  let blows = 0;
  let lowest = bot.health;
  let seenS = 0;
  let frozen = false;
  let last = Date.now();
  const timer = setInterval(() => {
    if (frozen || !bot.entity || bot.health <= 0) return;
    const now = Date.now();
    if (shooterSeeing(bot, (n) => n === "skeleton") !== null) seenS += (now - last) / 1000;
    last = now;
    if (wallsNow) {
      // 8v5: out of the walls' cell (another column) while they run, and the seconds out of it.
      const out = outOf(wallsFeet, bot.entity.position);
      if (out && !outNow) {
        wallsNow.outs += 1;
        lines.push(`${secs()}s OUT of the walls' cell to ${where()} h${r1(bot.health)}`);
      }
      if (out) wallsNow.outS = r1(wallsNow.outS + 0.1);
      else if (outNow) lines.push(`${secs()}s IN the walls' cell again at ${where()}`);
      outNow = out;
      // 8v5: the layout `knock`: one knock toward an open side once KNOCK_AFTER of the 8 cells stand, the shield down, in the middle.
      const k = wallsNow;
      // The knock's push seen within 1.5 s of it (the answer may have stepped back before the check after it).
      // 22e12: off the middle by more than 0.2 and the floats' slack (a body pressed against the column is not knocked off it).
      if (k.knock && !k.knock.out && wallsFeet && Date.now() - knockFiredAt < 1500 && Math.max(Math.abs(bot.entity.position.x - (wallsFeet.x + 0.5)), Math.abs(bot.entity.position.z - (wallsFeet.z + 0.5))) > KNOCK_OFF + KNOCK_SLACK) k.knock.out = true;
      // 22e12: `knockwall`'s presses into the column first (see the header), then the knock as `knock`'s.
      if (layout === "knockwall" && wallsFeet && !knocking && !k.knock && (k.presses ?? 0) < PRESSES && bot.entity.onGround && !bot.usingHeldItem && !out && Date.now() - lastHurtAt > 700 && Date.now() - lastPressAt > PRESS_GAP_MS) {
        const f = wallsFeet;
        const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(new Vec3(f.x + dx, f.y + dy, f.z + dz))?.boundingBox === "block";
        const standing = WALL_SIDES.reduce((n, [dx, dz]) => n + (solid(dx, 0, dz) ? 1 : 0) + (solid(dx, 1, dz) ? 1 : 0), 0);
        if (standing >= PRESS_AFTER && solid(0, 0, -1) && solid(0, 1, -1) && offOf(f) <= 0.15) {
          k.presses = (k.presses ?? 0) + 1;
          lastPressAt = Date.now();
          pressedNow = false;
          const n = k.presses;
          lines.push(`${secs()}s PRESS ${n} north into the column (${standing} of 8 standing) at ${where()} h${r1(bot.health)}`);
          void h
            .run(`damage ${bot.username} 0.1 minecraft:arrow at ${f.x + 0.5} ${f.y + 1.1} ${f.z + 2.5}`)
            .then((reply) => {
              lines.push(`${secs()}s PRESS reply: ${reply.slice(0, 80)}`);
              // 22e12: a press refused (the hurt time) is not one.
              if (/invulnerable/i.test(reply)) k.presses = Math.max(0, (k.presses ?? 1) - 1);
            })
            .catch(() => undefined)
            .finally(() => {
              setTimeout(() => {
                if (!bot.entity) return;
                const o = offOf(f);
                lines.push(`${secs()}s PRESS ${n} after: at (${bot.entity.position.x.toFixed(4)},${bot.entity.position.z.toFixed(4)}) off ${o.toPrecision(17)}${Math.abs(o - 0.2) < 1e-3 ? " pressed" : ""}`);
              }, 600);
            });
        }
      }
      // 22e12: the presses done: all of them, 2.5 s after the last, or the body held against the column a second after one (no
      // step back to the middle: no further press can come); the knock 0.9 s after a press at least (not in the press's tick).
      const held = wallsFeet !== null && pressedNow && offOf(wallsFeet) > 0.15 && Date.now() - lastPressAt > 1000;
      const pressesDone = layout !== "knockwall" || (k.presses ?? 0) >= PRESSES || ((k.presses ?? 0) > 0 && (Date.now() - lastPressAt > 2500 || held));
      if (knocking12 && pressesDone && wallsFeet && !knocking && (!k.knock || (!k.knock.out && k.knock.tries < 4)) && bot.entity.onGround && !bot.usingHeldItem && !out && Date.now() - lastHurtAt > 700 && Date.now() - lastPressAt > 900) {
        const f = wallsFeet;
        const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(new Vec3(f.x + dx, f.y + dy, f.z + dz))?.boundingBox === "block";
        const standing = WALL_SIDES.reduce((n, [dx, dz]) => n + (solid(dx, 0, dz) ? 1 : 0) + (solid(dx, 1, dz) ? 1 : 0), 0);
        const middle = Math.max(Math.abs(bot.entity.position.x - (f.x + 0.5)), Math.abs(bot.entity.position.z - (f.z + 0.5)));
        const order: Array<[number, number, string]> = [[0, -1, "north"], [-1, 0, "west"], [1, 0, "east"], [0, 1, "south"]];
        // The open side it faces (mineflayer's yaw: 0 looks north, -z).
        const look = { x: -Math.sin(bot.entity.yaw), z: -Math.cos(bot.entity.yaw) };
        // An open side it does not face (not the cell it clicks); the arrow's cell on the other side at the head open.
        const open = order.find(([dx, dz]) => !solid(dx, 0, dz) && !solid(dx, 1, dz) && look.x * dx + look.z * dz <= 0.34 && (KNOCK_BY === "damage" || !solid(-dx, 1, -dz)));
        // 22e12: the harness's middle with the floats' slack too (a body pressed against the column reads 0.2000000000007 at 8700).
        if (standing >= (layout === "knockwall" ? PRESS_AFTER : KNOCK_AFTER) && middle <= KNOCK_OFF + KNOCK_SLACK && open) {
          knocking = true;
          knockFiredAt = Date.now();
          const [dx, dz, name] = open;
          const from = { x: f.x + 0.5 - 2 * dx, y: f.y + 1, z: f.z + 0.5 - 2 * dz };
          const me = bot.entity.position;
          const shot = { x: me.x - 0.7 * dx, y: me.y + 1.1, z: me.z - 0.7 * dz };
          const tries = (k.knock?.tries ?? 0) + 1;
          k.knock = { at: r1(secs() - k.at), toward: name, tries, out: false };
          lines.push(`${secs()}s KNOCK ${tries} toward ${name} by ${KNOCK_BY} (${standing} of 8 standing) at ${where()} h${r1(bot.health)}`);
          void h
            .run(
              KNOCK_BY === "damage"
                ? `damage ${bot.username} 1 minecraft:arrow at ${from.x} ${from.y} ${from.z}`
                : `summon minecraft:arrow ${shot.x.toFixed(3)} ${shot.y.toFixed(3)} ${shot.z.toFixed(3)} {Motion:[${(1.6 * dx).toFixed(2)}d,0.05d,${(1.6 * dz).toFixed(2)}d],damage:0.5d,pickup:0b}`
            )
            .then((reply) => lines.push(`${secs()}s KNOCK reply: ${reply.slice(0, 80)}`))
            .catch(() => undefined)
            .finally(() => {
              setTimeout(() => {
                if (k.knock && outOf(f, bot.entity.position)) k.knock.out = true;
                if (k.knock && !k.knock.out && Date.now() - knockFiredAt < 1500 && Math.max(Math.abs(bot.entity.position.x - (f.x + 0.5)), Math.abs(bot.entity.position.z - (f.z + 0.5))) > KNOCK_OFF + KNOCK_SLACK) k.knock.out = true;
                lines.push(`${secs()}s KNOCK after: at ${where()} ${k.knock?.out ? "off its middle" : "not moved"}`);
                knocking = false;
              }, 900);
            });
        }
      }
      if (wallsNow.sidesAt === null && sides4()) wallsNow.sidesAt = r1(secs() - wallsNow.at);
      if (wallsNow.shutAt === null && shutIn()) wallsNow.shutAt = r1(secs() - wallsNow.at);
      // Every 0.5 s in them: where the skeletons stand from the bot (dx, dy, dz), the sides and the roof.
      if (now - lastWallsSample >= 500) {
        lastWallsSample = now;
        const me = bot.entity.position;
        const sk = Object.values(bot.entities).filter((e) => e !== bot.entity && !!e.position && e.name === "skeleton" && e.position.distanceTo(me) < 20).map((e) => `(${r1(e.position.x - me.x)},${r1(e.position.y - me.y)},${r1(e.position.z - me.z)})`);
        lines.push(`${secs()}s WS ${where()} h${r1(bot.health)} sides ${sides4() ? "shut" : "open"} roof ${shutIn() ? "on" : "off"} skeletons ${sk.join(" ")}`);
      }
    }
  }, 100);
  let lastWallsSample = 0;
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const client = (bot as unknown as { _client: { on(e: string, f: (p: never) => void): void; removeListener(e: string, f: (p: never) => void): void } })._client;
  const onDamage = (p: { entityId: number; sourceCauseId?: number; sourceDirectId?: number }): void => {
    if (frozen || !bot.entity || p.entityId !== bot.entity.id) return;
    lastHurtAt = Date.now();
    const cause = Number(p.sourceCauseId ?? 0) - 1;
    const direct = Number(p.sourceDirectId ?? 0) - 1;
    const n = cause >= 0 ? (bot.entities[cause]?.name ?? "?") : "";
    const shot = cause >= 0 && direct >= 0 && direct !== cause;
    const arrow = shot && n === "skeleton";
    // 8v5: the harness's own arrow (no owner: the arrow its own cause) is the knock, no blow.
    const blow = cause >= 0 && !shot && n !== "arrow";
    if (arrow) arrows += 1;
    if (blow) blows += 1;
    if (wallsNow && wallsNow.shutAt === null) {
      if (arrow) wallsNow.arrows += 1;
      if (blow) wallsNow.blows += 1;
    }
    if (flightNow) {
      if (arrow) flightNow.arrows += 1;
      if (blow) flightNow.blows += 1;
    }
    lines.push(`${secs()}s hurt by ${n || "-"} ${arrow ? "arrow" : blow ? "blow" : n === "arrow" ? "knock" : "other"} at ${where()} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? "-"}${bot.usingHeldItem ? " shield up" : ""}`);
  };
  client.on("damage_event", onDamage as never);
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      if (frozen) return;
      if (d.name === "break_off" && /walled in at once with blocks/.test(String(d.why))) {
        wallsNow = { at: secs(), plan: "", sidesAt: null, shutAt: null, arrows: 0, blows: 0, endAt: null, end: "", feet: "", outs: 0, outS: 0, inAtEnd: null, steps: [], knock: null, presses: 0, pressOffs: [], spurious: 0, answered: false, gapsAtEnd: null };
        walls8v.push(wallsNow);
        wallsFeet = null;
        outNow = false;
      }
      if (d.name === "flee_group" && /the low walls off/.test(String(d.why))) {
        flightNow = { at: secs(), arrows: 0, blows: 0, endAt: null, end: "" };
        flights.push(flightNow);
      }
      lines.push(`${secs()}s start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      if (frozen) return;
      if (wallsNow && d.name === "break_off") {
        wallsNow.endAt = r1(secs() - wallsNow.at);
        wallsNow.end = String(d.outcome).slice(0, 300);
        wallsNow.inAtEnd = wallsFeet && bot.entity ? !outOf(wallsFeet, bot.entity.position) : null;
        // 22e12: the gaps of the 8 cells and the roof round the walls' cell at their end.
        if (wallsFeet && bot.entity) {
          const f = wallsFeet;
          const solid = (dx: number, dy: number, dz: number): boolean => bot.blockAt(new Vec3(f.x + dx, f.y + dy, f.z + dz))?.boundingBox === "block";
          wallsNow.gapsAtEnd = WALL_SIDES.reduce((n, [dx, dz]) => n + (solid(dx, 0, dz) ? 0 : 1) + (solid(dx, 1, dz) ? 0 : 1), 0) + (solid(0, 2, 0) ? 0 : 1);
        }
        wallsNow = null;
        wallsFeet = null;
        outNow = false;
      }
      if (flightNow && d.name === "flee_group") {
        flightNow.endAt = r1(secs() - flightNow.at);
        flightNow.end = String(d.outcome).slice(0, 300);
        flightNow = null;
      }
      lines.push(`${secs()}s end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 500)}`);
    }),
    on<string>("walls", (line) => {
      if (frozen) return;
      const l = String(line);
      if (wallsNow && !wallsNow.plan && / plan: /.test(l)) wallsNow.plan = l.replace(/^.*? plan: /, "").slice(0, 160);
      // 8v5: the walls' cell from their plan's line, and anew's after a knock; the walls' knock lines.
      const planAt = /^at \((-?\d+), (-?\d+), (-?\d+)\): plan: /.exec(l);
      if (wallsNow && planAt && !wallsFeet) {
        wallsFeet = { x: Number(planAt[1]), y: Number(planAt[2]), z: Number(planAt[3]) };
        wallsNow.feet = `(${wallsFeet.x}, ${wallsFeet.y}, ${wallsFeet.z})`;
      }
      const anewAt = /planned anew round \((-?\d+), (-?\d+), (-?\d+)\)/.exec(l);
      if (wallsNow && anewAt) {
        wallsFeet = { x: Number(anewAt[1]), y: Number(anewAt[2]), z: Number(anewAt[3]) };
        wallsNow.feet += ` then (${wallsFeet.x}, ${wallsFeet.y}, ${wallsFeet.z})`;
      }
      if (wallsNow && /knocked out of its cell/.test(l)) wallsNow.steps.push(`${secs()}s ${l.replace(/^at \([^)]*\): /, "").slice(0, 200)}`);
      // 22e12: a step into its own cell within 2 s of a press with the body read pressed (the line's floats: no knock), and a step
      // after the harness's knock (its answer).
      const stepTo = /knocked out of its cell to \((-?\d+), (-?\d+), (-?\d+)\)/.exec(l);
      if (wallsNow && stepTo) {
        const own = !!wallsFeet && Number(stepTo[1]) === wallsFeet.x && Number(stepTo[3]) === wallsFeet.z;
        if (own && pressedNow && Date.now() - lastPressAt < 2500 && !(wallsNow.knock && Date.now() - knockFiredAt < 3000)) {
          wallsNow.spurious = (wallsNow.spurious ?? 0) + 1;
          pressedNow = false;
        }
        if (wallsNow.knock && Date.now() - knockFiredAt < 3000) wallsNow.answered = true;
      }
      lines.push(`${secs()}s walls: ${l.slice(0, 300)}`);
    }),
    on<unknown>("health", () => {
      if (!frozen && bot.health > 0) lowest = Math.min(lowest, bot.health);
    })
  ];
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < CASE_MS && bot.health > 0) await sleep(100);
  } finally {
    frozen = true;
    const died = deaths > deaths0 || bot.health <= 0;
    const end = died ? 0 : r1(bot.health);
    const shut = !died && shutIn();
    const kills = SKELETONS.length - Object.values(bot.entities).filter((e) => e.name === "skeleton" && !!e.position && (e as { health?: number }).health !== 0 && e.isValid !== false).length;
    const endAt = where();
    arena.body.interrupt("the case's end");
    await quiet();
    clearInterval(timer);
    bot.removeListener("physicsTick", onPressTick);
    client.removeListener("damage_event", onDamage as never);
    for (const off of offs) off();
    const data = { died, lowest: died ? 0 : r1(lowest), arrows, blows, seenS: r1(seenS), shut, health: end, end: endAt, kills, walls8v, flights, lines };
    console.log(`MEASURE ${TAG} ${layout} ${arm} ${rep} ${JSON.stringify(data)}`);
    await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const layout of LAYOUTS) {
    for (const arm of ARMS) {
      test(`8v2 ${layout} ${arm} ${rep}: an open cave room, three skeletons with bows set on the bot, health 6, an iron chestplate and a shield: 8v's walls where it stands (walls) or the flight in their place (flight); 8v5: a knock out of the walls' cell answered (back, anew) or not (knockoff)`, { timeout: 300_000 }, async () => {
        await oneCase(layout, arm, rep);
      });
    }
  }
}
