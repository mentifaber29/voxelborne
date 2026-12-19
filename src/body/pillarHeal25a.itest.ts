// Round 25a on the server (docs/phases/25a.md): z25d's death (snap-dfcd9f95, 2026-12-10, 93.2 min, "withered away while fighting
// Wither Skeleton" at (99, 69, 67)) set up at its own place: the fixture 25a-z25d-corridor (read offline from a copy of the death
// world's DIM-1 region r.0.0.mca) laid at its own coordinates in the Nether. A fortress corridor three wide (z 64..66, floor y 67,
// the feet at 68, four high under a roof at y 72) from x 71 to 121, a crossing room east of it (x 121..133, z 59..71). The fixture
// is the place as the death left it; each case puts back what the bot changed before it (its pillar at (99, 68..70, 65), the
// roof's two cells over it, the walls' cobblestone, a netherrack in the corridor).
// Cases (P25A_CASE):
// - `pillar` (the run's 5559.1 s to 5595.6 s): the bot where the group's flight (flee_group, begun at 5555.5 s 18 east) read its
//   pillar's plan, (99.5, 68, 65.5) facing west, health 7, food 20 with no saturation left, the Wither on (about 11 s more); three
//   wither skeletons with their stone swords 8.3, 9.1 and 11.9 east in the corridor (the plan's reading). The model's calls of the
//   run: the walk "to heal behind a corner", sent 2.5 s into the group's flight (one east and one north of the pillar on the
//   corridor's floor, within 3: from where the bot is when it starts, as the flight here may pillar further west), then its waits
//   (mc.wait 9000, then 15000). The run: 14u's pillar 4 up at (99, 68, 65), healed on top 4 to 12.5, cut by the walk at the settle
//   limit (20 s), its top dug, dead 17 s later.
// - `walls` (the run's 5587.0 s): the bot on its pillar three high at (99.5, 71, 65.5), its head in the roof's hole, health 12,
//   food 19 with no saturation left, the Wither on; #16798 at the pillar's foot (100.7, 68, 65.3), the two others east ~5 and west ~10 in the corridor. The
//   model's wait. The run: K2's break-off ("no melee at low health, walled in with a roof to heal"), its plan "east over a drop, west
//   over a drop, south 1 to place, north 1 to place", the north cell's click walked: the roof's block over it dug, the bot down in
//   the corridor beside the wither skeleton, four blows in 3 s.
// - `alone` (25a2, docs/phases/25a2.md): the pillar case with the three killed once the bot holds on its pillar's top (pillarUp.ts
//   onPillarTop): the walk sent during the flight runs as before (nobody below), not handed back.
// Arms (P25A_ARMS, default "line,fix", alternating which comes first): `line` the knobs off (pillarUp.ts pillarHealKnobs.hold, walls.ts
// wallStayKnobs.stay; 25a2's walls.ts wallStayKnobs.narrow, wallFallKnobs.answer, pillarUp.ts pillarBackKnobs.handBack), `fix` all
// on, 25a's `hold` and `stay` that knob alone (`stay` with `narrow` off: 25a's stay on every side). 25a2: then `+knob` or `-knob`
// for one knob on or off (hold, stay, narrow, fall, back): `fix-narrow` 25a's stay on every side, `line+fall` the line with the fall
// answer, `fix-back` no hand-back.
// Hard (the run's), vanilla perception, spawning off. One MEASURE line a rep: died, the lowest health, the health and the time at
// the first program's start, the health where the settle limit cut a reaction, the pillar's top reached, off the top (the feet back on the corridor's floor after the top), the
// blows (the shield up or down), the reactions, how it ended.
//   P25A_CASE=walls P25A_ARMS=line,stay P25A_REPS=6 npm run test:file -- --keep src/body/pillarHeal25a.itest.ts
//   P25A_CASE=pillar P25A_ARMS=line,hold,stay,fix P25A_REPS=6 npm run test:file -- --keep src/body/pillarHeal25a.itest.ts
//   P25A_CASE=walls P25A_ARMS=line,line+fall,fix,fix-narrow P25A_REPS=6 npm run test:file -- --keep src/body/pillarHeal25a.itest.ts
//   P25A_CASE=pillar P25A_ARMS=fix,fix-back P25A_REPS=6 npm run test:file -- --keep src/body/pillarHeal25a.itest.ts
//   P25A_CASE=alone P25A_ARMS=fix P25A_REPS=3 npm run test:file -- --keep src/body/pillarHeal25a.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { forgetFortressSightings } from "./fortressSight";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { onPillarTop, pillarBackKnobs, pillarHealKnobs } from "./pillarUp";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { forgetSpawners } from "./spawners";
import { wallFallKnobs, wallStayKnobs } from "./walls";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const CASE = (process.env.P25A_CASE ?? "pillar").trim();
const ARMS = (process.env.P25A_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.P25A_REPS ?? 3);
const CASE_MS = Number(process.env.P25A_MS ?? (CASE === "walls" ? 40000 : 70000));
const TAG = "p25a";

const SITE = readSite("25a-z25d-corridor");
const K = SITE.kept;
const AREA = `x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}`;

interface Setup {
  start: P;
  yaw: number;
  health: number;
  food: number;
  /** The saturation under the bar (the run's: none left; the heal on top a point in 4 s until a meal). */
  saturation: number;
  witherSeconds: number;
  /** The cells as they stood at the case's moment (the fixture is the place after the death). */
  cells: Array<[P, string]>;
  mobs: P[];
  /** The model's calls in order, the last again and again. */
  programs: string[];
  /** The first call sent once a reaction is under way (the run's walk was sent during the flight), not at once. */
  inFlight: boolean;
}

/** The bot's changes before the fight undone (the pillar, the roof's two cells, the walls' blocks, the corridor's netherrack). */
const BEFORE: Array<[P, string]> = [
  [{ x: 99, y: 68, z: 65 }, "air"],
  [{ x: 99, y: 69, z: 65 }, "air"],
  [{ x: 99, y: 70, z: 65 }, "air"],
  [{ x: 99, y: 71, z: 65 }, "air"],
  [{ x: 99, y: 71, z: 64 }, "air"],
  [{ x: 99, y: 71, z: 66 }, "air"],
  [{ x: 99, y: 72, z: 64 }, "nether_bricks"],
  [{ x: 99, y: 72, z: 65 }, "nether_bricks"],
  [{ x: 98, y: 68, z: 66 }, "air"]
];

/** The run's walk "to heal behind a corner": to (100, 68, 64) from the pillar's top at (99, 72, 65), from where the bot is then. */
const PILLAR_WALK = "const p = mc.observe().position; const r = await mc.goTo({ x: Math.floor(p.x) + 1, y: 68, z: Math.floor(p.z) - 1 }, { range: 3, timeoutMs: 30000 }); return { r, health: mc.observe().health };";

const WAITS = ["await mc.wait(9000); return { health: mc.observe().health, pos: mc.observe().position };", "await mc.wait(15000); return { health: mc.observe().health, pos: mc.observe().position };"];

function setupOf(): Setup {
  if (CASE === "walls") {
    return {
      start: { x: 99.5, y: 71, z: 65.5 },
      yaw: -90,
      health: 12,
      food: 19,
      saturation: 0,
      witherSeconds: 8,
      // At 5587 s: the pillar three high (its top block dug by the model's walk), the roof's cell over it dug by the pillar.
      cells: [...BEFORE.filter(([p]) => !(p.x === 99 && p.z === 65 && p.y >= 68 && p.y <= 70) && !(p.x === 99 && p.y === 72 && p.z === 65)), [{ x: 99, y: 68, z: 65 }, "netherrack"], [{ x: 99, y: 69, z: 65 }, "netherrack"], [{ x: 99, y: 70, z: 65 }, "netherrack"], [{ x: 99, y: 72, z: 65 }, "air"]],
      mobs: [
        { x: 100.7, y: 68, z: 65.3 },
        { x: 104.5, y: 68, z: 64.5 },
        { x: 89.5, y: 68, z: 65.5 }
      ],
      programs: WAITS,
      inFlight: false
    };
  }
  // At 5559.1 s, the pillar's plan: the bot at (99, 68, 65) at 7 with the Wither on (to about 5570 s), the three 8.3, 9.1 and 11.9
  // east in the corridor (they had followed the flight).
  return {
    start: { x: 99.5, y: 68, z: 65.5 },
    yaw: 90,
    health: 7,
    food: 20,
    saturation: 0,
    witherSeconds: 11,
    cells: BEFORE,
    mobs: [
      { x: 107.8, y: 68, z: 65.5 },
      { x: 108.6, y: 68, z: 64.5 },
      { x: 111.4, y: 68, z: 65.5 }
    ],
    // The run's walk, to (100, 68, 64) from the pillar's top at (99, 72, 65): one east, one north, on the corridor's floor, within 3.
    // The flight here may pillar elsewhere in the corridor: the same walk from where the bot is when the program starts.
    programs: [PILLAR_WALK, ...WAITS],
    inFlight: true
  };
}

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(arm: string): void {
  // 25a2: a base, then `+knob` or `-knob`.
  const [base, ...mods] = arm.split(/(?=[+-])/);
  const on = base === "fix";
  const set: Record<string, boolean> = { hold: on || base === "hold", stay: on || base === "stay", narrow: on, fall: on, back: on };
  for (const m of mods) {
    const k = m.slice(1);
    if (!(k in set)) throw new Error(`no knob ${k} in the arm ${arm}`);
    set[k] = m[0] === "+";
  }
  pillarHealKnobs.hold = set.hold;
  wallStayKnobs.stay = set.stay;
  wallStayKnobs.narrow = set.narrow;
  wallFallKnobs.answer = set.fall;
  pillarBackKnobs.handBack = set.back;
}

function knobsSaid(): string {
  return `pillarHeal.hold ${pillarHealKnobs.hold}, wallStay.stay ${wallStayKnobs.stay}, wallStay.narrow ${wallStayKnobs.narrow}, wallFall.answer ${wallFallKnobs.answer}, pillarBack.handBack ${pillarBackKnobs.handBack}`;
}

before(async () => {
  arena = await openArena("Pillar25a");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty hard");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
  await arena?.cmd("difficulty easy").catch(() => undefined);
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

/** The place: laid once whole (the server's own lava round the box kept out), then put back cell by cell, then the case's cells. */
async function placeBack(s: Setup): Promise<number[]> {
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
    const ring: Array<[P, P]> = [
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
  for (const [p, block] of s.cells) await nether(`setblock ${p.x} ${p.y} ${p.z} minecraft:${block}`);
  await eventually(() => s.cells.every(([p, block]) => bot.blockAt(new Vec3(p.x, p.y, p.z))?.name === block), "the case's cells at the client", 10000);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

/** z25d's kit at 5554.6 s (its observation, hotbar and equipment records), food `food`. */
async function kit(food: number, saturation = 20): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  const hotbar: string[] = [
    `${worn("iron_sword", 243, 250)} 1`,
    "minecraft:cooked_mutton 10",
    `${worn("stone_pickaxe", 35, 131)} 1`,
    "minecraft:crafting_table 1",
    "minecraft:cooked_chicken 11",
    "minecraft:nether_bricks 8",
    "minecraft:netherrack 10",
    "minecraft:cobblestone 11",
    `${worn("iron_pickaxe", 201, 250)} 1`
  ];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  await eventually(() => bot.inventory.slots[44]?.name === "iron_pickaxe", "the hotbar", 8000);
  const rest: Array<[string, number]> = [
    ["coal", 32], ["cooked_porkchop", 20], ["feather", 17], ["gravel", 16], ["oak_log", 13], ["iron_ingot", 10], ["flint", 6],
    ["acacia_door", 3], ["acacia_planks", 3], ["gold_ingot", 3], ["shield", 1], ["shield", 1], ["acacia_boat", 2], ["stick", 2],
    ["bone", 1], ["flint_and_steel", 1], ["furnace", 1], ["iron_helmet", 1], ["quartz", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("golden_helmet", 56, 77)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 217, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 202, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 172, 195)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 332, 336)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "water_bucket"), "the armour, the shield and the rest", 8000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  const saturationOf = (): number => (bot as unknown as { foodSaturation?: number }).foodSaturation ?? 0;
  if (saturation < 20) {
    // The saturation drained under a full bar by a mild hunger (about a point of saturation a second), stopped at the mark.
    await arena.cmd("effect give {bot} minecraft:hunger 60 40 true");
    await eventually(() => saturationOf() <= saturation + 0.5 || bot.food < 20, `saturation ${saturation}`, 60000).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 30000).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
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

async function summon(p: P): Promise<void> {
  const out = await summonArmed(nether, `summon minecraft:wither_skeleton ${p.x} ${p.y} ${p.z} ${armed("wither_skeleton", `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  blows: number;
  blowsUp: number;
  witherHurts: number;
  top: number;
  offTop: boolean;
  programAt: number;
  programHealth: number;
  /** The health where the settle limit cut a reaction ("it held up the next program"), -1 for none. */
  cutHealth: number;
  /** 25a2: the programs handed back unrun (body.ts runProgram, "not run: ..."), and the first program's end ("handed back" or its status). */
  handedBack: number;
  firstProgram: string;
  /** 25a2: the walls given up off their stand (walls.ts offStandOf), the blows after off the top (the shield up), the seconds from off the top to the shield up (-1 none). */
  offStand: number;
  offAt: number;
  blowsOff: number;
  blowsOffUp: number;
  shieldOff: number;
  died: boolean;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, blows: 0, blowsUp: 0, witherHurts: 0, top: bot.entity.position.y, offTop: false, programAt: -1, programHealth: -1, cutHealth: -1, handedBack: 0, firstProgram: "", offStand: 0, offAt: 0, blowsOff: 0, blowsOffUp: 0, shieldOff: -1, died: false, stop: () => undefined };
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const body = arena.body as unknown as { addEvent(name: string, detail: string): void };
  const addEvent = body.addEvent;
  body.addEvent = function (name: string, detail: string): void {
    w.lines.push(`${at()} event ${name}: ${detail.slice(0, 300)}`);
    addEvent.call(this, name, detail);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name !== "wither_skeleton") {
      w.witherHurts += 1;
      return;
    }
    w.blows += 1;
    if (bot.usingHeldItem) w.blowsUp += 1;
    if (w.offTop) {
      w.blowsOff += 1;
      if (bot.usingHeldItem) w.blowsOffUp += 1;
    }
    w.lines.push(`${at()} blow (shield ${bot.usingHeldItem ? "up" : "down"}) at ${where()} h${r1(bot.health)} from (${r1(cause.position.x)},${r1(cause.position.y)},${r1(cause.position.z)}) ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
  };
  bot._client.on("damage_event", onDamage);
  // The feet's height: the top reached, and back on the corridor's floor after a top of 3 or more (off the pillar).
  const heights = setInterval(() => {
    if (!bot.entity || bot.health <= 0 || !String(bot.game.dimension).includes("nether")) return;
    const y = bot.entity.position.y;
    if (y > w.top) w.top = y;
    if (w.offTop && w.shieldOff < 0 && bot.usingHeldItem) w.shieldOff = r1((Date.now() - w.offAt) / 1000);
    if (w.top >= 71 && bot.entity.onGround && y < 68.5 && !w.offTop) {
      w.offTop = true;
      w.offAt = Date.now();
      w.lines.push(`${at()} off the top: on the floor at ${where()} h${r1(bot.health)} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
    }
  }, 100);
  const offs = [
    () => {
      body.addEvent = addEvent;
      bot._client.removeListener("damage_event", onDamage);
      clearInterval(heights);
    },
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      if (w.cutHealth < 0 && String(d.outcome).includes("held up the next program")) w.cutHealth = r1(bot.health);
      if (String(d.outcome).includes("off its stand")) w.offStand += 1;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 600)}`);
    }),
    on<string>("walls", (line) => void w.lines.push(`${at()} walls: ${String(line).slice(0, 300)}`)),
    on<string>("pillar", (line) => void w.lines.push(`${at()} pillar: ${String(line).slice(0, 300)}`)),
    on<unknown>("wither_three", (d) => void w.lines.push(`${at()} wither_three ${JSON.stringify(d).slice(0, 300)}`)),
    on<unknown>("program_start", () => {
      if (w.programAt < 0) {
        w.programAt = r1((Date.now() - t0) / 1000);
        w.programHealth = r1(bot.health);
      }
      w.lines.push(`${at()} program starts at ${where()} h${r1(bot.health)}`);
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    })
  ];
  w.stop = () => {
    for (const off of offs) off();
    w.died = deaths > deaths0;
  };
  return w;
}

async function runCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  const s = setupOf();
  await quiet();
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  applyArm(arm);
  await placeBack(s);
  await kit(s.food, s.saturation);
  await nether(`tp {bot} ${s.start.x} ${s.start.y} ${s.start.z} ${s.yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - s.start.x) < 0.1 && Math.abs(bot.entity.position.z - s.start.z) < 0.1, "at the start", 15000);
  forgetCaution(bot);
  forgetSpawners(bot);
  forgetCooking(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  await arena.cmd("effect clear {bot}");
  await healthTo(s.health);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:resistance 30 255 true");
  const columns = [80, 96, 112, 128].flatMap((x) => [56, 72].map((z) => new Vec3(x, 68, z)));
  await eventually(() => columns.every((c) => bot.blockAt(c) !== null), "the corridor's chunks", 20000).catch(() => undefined);
  const w = watch();
  for (const m of s.mobs) await summon(m);
  await sleep(600);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await arena.cmd(`effect give {bot} minecraft:wither ${s.witherSeconds} 0`);
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on at ${bot.entity.position} h${r1(bot.health)} food ${bot.food} saturation ${r1((bot as unknown as { foodSaturation?: number }).foodSaturation ?? 0)}, arm ${arm}: ${knobsSaid()}`);
  arena.body.reflexes.start();
  let over = false;
  const deaths0 = deaths;
  // 25a2: `alone`: the three killed once the bot holds on its pillar's top.
  const alone = CASE !== "alone" ? Promise.resolve() : (async (): Promise<void> => {
    await eventually(() => over || onPillarTop(bot), "a pillar's hold on top", CASE_MS).catch(() => undefined);
    if (over || !onPillarTop(bot)) return;
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s on the pillar's top at ${bot.entity.position} h${r1(bot.health)}: the three killed`);
    await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  })();
  const model = (async (): Promise<void> => {
    await sleep(500);
    if (s.inFlight) {
      // The run's walk was sent 2.5 s into the group's flight (it waited the settle limit from there).
      await eventually(() => arena.body.reflexes.reacting === "flee_group", "the group's flight", 8000).catch(() => undefined);
      await sleep(2500);
    }
    for (let i = 0; !over && deaths === deaths0; i++) {
      const code = s.programs[Math.min(i, s.programs.length - 1)];
      const r = await arena.body.runProgram(code, { timeoutMs: 60_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      const notRun = String((r as { error?: { message?: unknown } }).error?.message ?? "").startsWith("not run:");
      if (notRun) w.handedBack += 1;
      w.firstProgram ||= notRun ? "handed back" : (r as { status: string }).status;
      const text = JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, notRun ? 400 : 200);
      w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s program ${i} ${(r as { status: string }).status} ${text} h${r1(bot.health)}`);
      if (over || deaths !== deaths0) break;
      await sleep(3000);
      if (bot.health <= 0) break;
    }
  })();
  try {
    while (Date.now() - w.t0 < CASE_MS && deaths === deaths0) await sleep(500);
  } finally {
    over = true;
    arena.body.interrupt("the case's end");
    await quiet();
    await Promise.race([Promise.all([model, alone]), sleep(10000)]);
    await sleep(800);
    w.stop();
    const near = bot.entity ? Object.values(bot.entities).filter((e) => e !== bot.entity && e.position && e.position.distanceTo(bot.entity.position) < 8).map((e) => `${e.name} ${r1(e.position.distanceTo(bot.entity.position))}`) : [];
    const data = {
      died: w.died,
      minHealth: w.died ? 0 : r1(w.minHealth),
      programAt: w.programAt,
      programHealth: w.programHealth,
      cutHealth: w.cutHealth,
      handedBack: w.handedBack,
      firstProgram: w.firstProgram,
      offStand: w.offStand,
      blowsOff: w.blowsOff,
      blowsOffUp: w.blowsOffUp,
      shieldOff: w.shieldOff,
      top: r1(w.top),
      offTop: w.offTop,
      blows: w.blows,
      blowsUp: w.blowsUp,
      witherHurts: w.witherHurts,
      health: w.died ? 0 : r1(bot.health),
      end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?",
      near: near.join(", "),
      seconds: r1((Date.now() - w.t0) / 1000),
      lines: w.lines
    };
    console.log(`MEASURE ${TAG} ${CASE} ${arm} ${rep} ${JSON.stringify(data)}`);
    await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
    test(`25a ${CASE} ${arm} ${rep}: z25d's fortress corridor, three wither skeletons, hard`, { timeout: 600_000 }, async () => {
      await runCase(arm, rep);
    });
  }
}
