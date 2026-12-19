// Round 17a on the server (docs/phases/17a.md): z17b-s2's death (the line f6d87da5, server 2, 8.2 min, "shot by Pillager").
// No armour, a stone sword, no shield. mc.gatherFood's legs went west past a pillager outpost; its zone (outpost.ts) formed
// only at -50.8 s from two pillagers met 30 s apart, its middle (99, 14134) where they were seen (toward the bot, 27 off the
// tower), the bot 36 inside it. leave_outpost took it to 56 off that middle; the model's mc.collect went back to the trees at
// 46 to 54 from it, a pillager that had followed it out at 3.5 off: defend killed that one; the next defend took four bolts in
// 9 s (20 to 8.5) and never closed in on the second (it stood 2.3 to 4.5 off, a block lower); take_cover at 6, its rest in the
// pillager's sight: dead at (88, 75, 14173).
// The fixture 17a-z17b-s2-outpost (read offline from the death world's region files): the outpost (its tower x 64-79, z 14113 to
// 14128, the structure's box x 48-95, z 14097-14144, middle (71.5, 14120.5)) and the forest east and south the run walked,
// patched into the server's own world where it lies (the same seed). Natural spawning off; the pillagers summoned.
//
// Cases (OUTPOST17A names them, a comma list; OUTPOST17A_REPS the reps of each, default 1; OUTPOST17A_ARM the arm, default fix:
//   line     17a's line: every switch of 17a and 17a2 off (outpost.ts outpostKnobs, pillagers.ts pillagerKnobs, combat.ts
//            chaseKnobs);
//   17a      17a as merged, 17a2's line: 17a's switches on, the tower's banners among the outpost's blocks, the chase's re-aim
//            for a pillager's closeIn only (chaseKnobs.reaim off);
//   17a2     17a2 as merged, 18d's line: the switches as the modules have them, 18d's off (shooterFight.ts noWayKnobs: the
//            defend's give-up at a skeleton with no way to it, the cycle's no-way mark);
//   fix      the switches as the modules have them (17a2: no banners, the re-aim for every chase; 18d: a skeleton with no way
//            to it given up)):
//   seen     the run's way from -165.5 s to -40 s (its states, a step every 250 ms, the bot put on the ground there), three
//            pillagers held still (NoAI) at the outpost; the zone's forming: when, where the bot was, its middle and radius.
//   walk     the run's way to -125.3 s (139, 63, 14125) as `seen`, three pillagers at the outpost (their AI on), then the run's
//            program, mc.gatherFood({meals: 24}), for OUTPOST17A_WALK_S (120) s: the nearest it came to the outpost's middle,
//            the pillagers' hits, the zone.
//   collect  where leave_outpost began (86.3, 76, 14173.8), the zone as the run's (its three pillagers' sightings), the run's
//            pillager #2887 22.6 off where the turn-7 observe had it (its AI on): leave_outpost, then the model's
//            mc.collect("*_log", 16, {maxDistance: 64}) (60 s): the logs taken and how far from the zone's middle and the
//            outpost's they were.
//   single   the run's second defend: the kit (stone sword 39 uses left, no armour, no shield), health 17, food 16, the bot at
//            (84.3, 78, 14178.3), one pillager 1.8 off at (83.3, 78, 14179.7); no program; 25 s: killed, the bolts, the lowest
//            health.
//   pair     the bare kit, health 20, the bot there, two pillagers 8 to 10 off in sight; 30 s.
//   shield   an iron set, a shield and an iron sword, the bot there, OUTPOST17A_SHIELD_N (1) pillagers 8 to 10 off; 40 s.
//   cover    the run's last 15 s: the bare kit, health 6, food 15, the bot where take_cover began (82.5, 78, 14182.3), the
//            pillager 5.3 off at (78, 77, 14184.9); 30 s.
//   zombie   17a2 (docs/phases/17a2.md): `single` with a zombie in the pillager's place (a carved pumpkin on its head against the
//            sun, no armour by it); 25 s: killed, the hits, the time the bot stood out of reach in the defend's chase, its re-aims.
//   skeleton 17a2: the same with a skeleton (a bow, the pumpkin).
//   zombieIron, skeletonIron   17a2: the same in a full iron set (as they spawn in the wild; no pumpkin then): about 8 hits of
//            the stone sword, not 4, so more knocks down the slope.
// The fight cases (single, pair, shield, cover) keep no outpost zone (the zone's sight knobs far and banners off in either arm;
// OUTPOST17A_FIGHT_ZONE=on keeps the arm's): the owner's fight rules are for outside an outpost, and the place is inside 17a's
// zone once the tower's banners are seen (17a2: no banners; the targets' zone, 64 round them, ends 10 short of it). Measured (one
// MEASURE line a rep). Needs a running server (MC_SERVER, under lockrun).
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { DAMAGE_TYPES } from "../eval/hits";
import { stopNavigation } from "./nav";
import { MEETINGS_APART_MS, forgetOutposts, noteSighting, outpostKnobs, outpostZones, zoneLeaveKnobs } from "./outpost";
import { OPEN, VANILLA, setPerception } from "./perception";
import { pillagerKnobs } from "./pillagers";
import { chaseKnobs } from "./combat";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { noWayKnobs } from "./shooterFight";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.OUTPOST17A ?? "single").split(",").filter(Boolean);
const REPS = Number(process.env.OUTPOST17A_REPS ?? 1);
const ARM = (process.env.OUTPOST17A_ARM ?? "fix").trim().toLowerCase();
const WALK_S = Number(process.env.OUTPOST17A_WALK_S ?? 120);
const SHIELD_N = Number(process.env.OUTPOST17A_SHIELD_N ?? 1);
const TAG = "o17a";

/** The switches as the modules have them (17a2's fix). */
const DEFAULT_KNOBS = { outpost: { ...outpostKnobs }, pillager: { ...pillagerKnobs }, chase: { ...chaseKnobs }, noWay: { ...noWayKnobs } };

/**
 * The arm's knobs: "line" every switch of 17a and 17a2 off, "17a" 17a as merged (banners on, the re-aim off), "17a2" the defaults
 * with 18d's off, "fix" the defaults. 18d's are off in every arm but "fix".
 */
function applyArm(): void {
  Object.assign(outpostKnobs, DEFAULT_KNOBS.outpost);
  Object.assign(pillagerKnobs, DEFAULT_KNOBS.pillager);
  Object.assign(chaseKnobs, DEFAULT_KNOBS.chase);
  Object.assign(noWayKnobs, DEFAULT_KNOBS.noWay);
  if (ARM !== "fix") for (const k of Object.keys(noWayKnobs) as Array<keyof typeof noWayKnobs>) noWayKnobs[k] = false;
  if (ARM === "line") {
    for (const k of Object.keys(outpostKnobs) as Array<keyof typeof outpostKnobs>) outpostKnobs[k] = false;
    for (const k of Object.keys(pillagerKnobs) as Array<keyof typeof pillagerKnobs>) pillagerKnobs[k] = false;
    chaseKnobs.reaim = false;
  } else if (ARM === "17a") {
    for (const k of Object.keys(outpostKnobs) as Array<keyof typeof outpostKnobs>) outpostKnobs[k] = true;
    for (const k of Object.keys(pillagerKnobs) as Array<keyof typeof pillagerKnobs>) pillagerKnobs[k] = true;
    chaseKnobs.reaim = false;
  } else if (ARM !== "fix" && ARM !== "17a2") throw new Error(`no arm ${ARM}`);
}

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const SITE = readSite("17a-z17b-s2-outpost");
const K = SITE.kept;
const BOX = `x=${K.x0 - 30},y=${K.y0 - 10},z=${K.z0 - 40},dx=${K.x1 - K.x0 + 60},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0 + 70}`;
/** The outpost's structure: its middle (the box x 48-95, z 14097-14144). */
const MIDDLE = { x: 71.5, z: 14120.5 };
const PARK = { x: 108.5, z: 14150.5 };
/** The run's states from -165.5 s to -40 s (t, x, y, z), the way gatherFood's legs took (z17b-s2's trace). */
const WAY: Array<[number, number, number, number]> = [
  [-165.5, 161, 64, 14071], [-160.4, 160, 63, 14073], [-155.4, 160, 63, 14073], [-150.3, 163, 68, 14081], [-145.3, 165, 71, 14090],
  [-140.3, 155, 70, 14104], [-135.3, 161, 67, 14112], [-130.3, 166, 63, 14124], [-125.3, 139, 63, 14125], [-120.2, 121, 67, 14121],
  [-115.2, 134, 67, 14129], [-110.2, 149, 66, 14138], [-105.1, 158, 67, 14135], [-100.1, 162, 68, 14135], [-95.1, 158, 70, 14146],
  [-90.1, 152, 70, 14159], [-85.1, 143, 71, 14175], [-80.1, 141, 72, 14178], [-75.1, 145, 73, 14185], [-70.1, 140, 72, 14186],
  [-65, 134, 71, 14176], [-60, 135, 71, 14176], [-55, 139, 72, 14178], [-50, 120, 70, 14171], [-45, 102, 71, 14170], [-40, 86, 76, 14174]
];
/** Where pillagers stand at the outpost (on its floor round the tower, by its targets, south of it). */
const OUTPOST_SPOTS: Vec3Like[] = [
  { x: 80.5, y: 68, z: 14120.5 },
  { x: 86.5, y: 70, z: 14101.5 },
  { x: 76.5, y: 68, z: 14134.5 }
];
/** The run's fight: the bot at turn 9's observe, the pillagers where the trace had them. */
const FIGHT_AT = { x: 84.3, y: 78, z: 14178.3 };
const SINGLE_PILLAGER = { x: 83.3, y: 78, z: 14179.7 };
const PAIR = [{ x: 77.5, y: 77, z: 14185.5 }, { x: 90.5, y: 78, z: 14186.5 }];
const COVER_AT = { x: 82.5, y: 78, z: 14182.3 };
const COVER_PILLAGER = { x: 78, y: 77, z: 14184.9 };
/** Where leave_outpost began (turn 7's observe). */
const LEAVE_AT = { x: 86.3, y: 76, z: 14173.8 };

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE outpost17a ${ARM} ${name} ${rep} ${JSON.stringify(data)}`);
}

const damages: Array<{ t: number; type: string; cause: number }> = [];
const kills: Array<{ t: number; id: number; name: string }> = [];
let deaths = 0;

before(async () => {
  arena = await openArena("Outpost17aBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  arena.bot.on("entityDead", (e: Entity) => {
    if (e.name === "pillager" || e.name === "zombie" || e.name === "skeleton") kills.push({ t: Date.now(), id: e.id, name: e.name ?? "?" });
  });
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("damage_event", (p) => {
    if (p.entityId !== arena.bot.entity?.id) return;
    damages.push({ t: Date.now(), type: DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId), cause: Number(p.sourceCauseId ?? 0) - 1 });
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite((c) => ow(c), SITE).catch(() => undefined);
  await arena?.cmd("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  // The run's day, clear (a thunderstorm counts as night for the care: caution.ts nightAtSurface).
  await arena.cmd("weather clear");
  await arena.cmd("time set 1000");
  applyArm();
});

/** The ground's top at a column as the client has it (the first cell from y 110 down that a body stands on, not a tree's). */
function groundAt(x: number, z: number): number {
  const bot = arena.bot;
  for (let y = 110; y > 40; y--) {
    const b = bot.blockAt(new Vec3(Math.floor(x), y, Math.floor(z)));
    if (!b) continue;
    if (b.boundingBox === "block" && !/leaves|_log$/.test(b.name)) return y + 1;
  }
  return 70;
}

/** A stand on the ground at or next to a column: the feet and the head free (not in a trunk), else the column itself. */
function standAt(x: number, z: number): { x: number; y: number; z: number } {
  const bot = arena.bot;
  const free = (cx: number, y: number, cz: number): boolean => [0, 1].every((dy) => bot.blockAt(new Vec3(Math.floor(cx), y + dy, Math.floor(cz)))?.boundingBox === "empty");
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]]) {
    const y = groundAt(x + dx, z + dz);
    if (free(x + dx, y, z + dz)) return { x: Math.floor(x + dx) + 0.5, y, z: Math.floor(z + dz) + 0.5 };
  }
  return { x, y: groundAt(x, z), z };
}

async function toPlace(p: { x: number; y?: number; z: number }, yaw = 0, within = 0.3): Promise<void> {
  const bot = arena.bot;
  const y = p.y ?? groundAt(p.x, p.z);
  await ow(`tp ${bot.username} ${p.x} ${y} ${p.z} ${yaw} 0`);
  await eventually(() => Math.abs(bot.entity.position.x - p.x) < within && Math.abs(bot.entity.position.z - p.z) < within, "at the place", 30000);
}

/** The place as the run had it (what a rep changed put back), the strays swept. */
async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await ow(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await toPlace({ x: PARK.x, y: 100, z: PARK.z }, 0, 1);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 60000);
  await toPlace(PARK);
  await sleep(1000);
  const set = await patchSite((c) => ow(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`outpost17a: patched ${set.join("+")} cells`);
  await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
}

type Kit = "bare" | "shield";
/** The run's kit (a stone sword with 39 of 131 uses left, raw meat, no armour) or the shield's (an iron set, a shield, an iron sword). */
async function kit(which: Kit): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  if (which === "shield") {
    for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
      await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
    }
    await arena.cmd("give {bot} minecraft:iron_sword 1");
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  } else await arena.cmd("give {bot} minecraft:stone_sword[damage=92] 1");
  for (const [item, n] of [["stone_pickaxe", 1], ["porkchop", 16], ["beef", 15], ["mutton", 15], ["leather", 8], ["white_wool", 7], ["chicken", 4], ["stick", 3], ["crafting_table", 1], ["oak_planks", 1]] as const) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  if (which === "shield") {
    await readyShield(bot).catch(() => false);
    await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate", "the kit on", 10000);
  } else await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword") && bot.inventory.items().some((i) => i.name === "oak_planks"), "the kit", 10000);
}

/** Health and food full, then the food down to `food` and the health to `health`. */
async function vitals(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  if (food < 20) {
    await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
    await eventually(() => bot.food <= food, `food ${food}`, 30000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
  }
  if (health < 20) {
    await arena.cmd(`damage {bot} ${r1(20 - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.1, `health ${health}`, 5000);
  }
}

/** A pillager with a crossbow, tagged; `still`: no AI (it stands and is seen, nothing more). Its entity at the client. */
async function summonPillager(p: Vec3Like, label: string, still = false): Promise<Entity> {
  return summonMob("pillager", p, label, still);
}

/**
 * The mobs a fight case meets: a pillager with its crossbow; 17a2's zombie and skeleton (its bow) with a carved pumpkin against the
 * sun, or (`iron`) in a full iron set.
 */
type Mob = "pillager" | "zombie" | "skeleton";
const EQUIPMENT: Record<Mob, string> = {
  pillager: `mainhand:{id:"minecraft:crossbow",count:1}`,
  zombie: `head:{id:"minecraft:carved_pumpkin",count:1}`,
  skeleton: `mainhand:{id:"minecraft:bow",count:1},head:{id:"minecraft:carved_pumpkin",count:1}`
};
const IRON_SET = `head:{id:"minecraft:iron_helmet",count:1},chest:{id:"minecraft:iron_chestplate",count:1},legs:{id:"minecraft:iron_leggings",count:1},feet:{id:"minecraft:iron_boots",count:1}`;

async function summonMob(kind: Mob, p: Vec3Like, label: string, still = false, iron = false): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === kind).map((e) => e.id));
  const gear = iron ? `${kind === "skeleton" ? `mainhand:{id:"minecraft:bow",count:1},` : ""}${IRON_SET}` : EQUIPMENT[kind];
  await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,${kind === "zombie" ? "IsBaby:0b,CanBreakDoors:0b," : ""}${still ? "NoAI:1b,Silent:1b," : ""}Tags:["${TAG}","${TAG}_${label}"],equipment:{${gear}}}`);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === kind && !before.has(e.id) && e.position && e.position.distanceTo(new Vec3(p.x, p.y, p.z)) < 3)), `the ${kind} ${label} at the client`, 10000);
  return found!;
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  died: boolean;
  hurts: Record<string, number>;
  zone: string | null;
  near: number;
  stop(): void;
}

function watch(pillagers: () => Entity[]): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const damages0 = damages.length;
  const at = (t = Date.now()): string => `${((t - t0) / 1000).toFixed(1)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, died: false, hurts: {}, zone: null, near: Infinity, stop: () => undefined };
  let current: string | null = null;
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  let lastHealth = bot.health;
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      current = d.name;
      w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 220)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      current = null;
      w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 500)}`);
    }),
    on<{ x: number; z: number; radius: number; pillagers: number; signs: string[] }>("outpost_zone", (z) => {
      const d = bot.entity ? r1(Math.hypot(bot.entity.position.x - MIDDLE.x, bot.entity.position.z - MIDDLE.z)) : -1;
      const text = `middle (${z.x}, ${z.z}) radius ${z.radius}, ${z.pillagers} pillagers, signs ${z.signs.join("/") || "none"}; the bot at ${where()}, ${d} off the outpost's middle`;
      w.zone ??= `${at()} ${text}`;
      w.lines.push(`${at()} zone ${text}`);
    }),
    on<{ food: number }>("meal_start", (d) => void w.lines.push(`${at()} meal at food ${d.food} h${r1(bot.health)}${current ? ` in ${current}` : ""}`)),
    on<unknown>("health", () => {
      if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
      if (bot.health < lastHealth - 0.01) {
        const d = damages.length > damages0 ? damages[damages.length - 1] : null;
        const ps = pillagers().filter((p) => p.position && bot.entity);
        const off = ps.length ? Math.min(...ps.map((p) => p.position.distanceTo(bot.entity.position))) : -1;
        w.lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)}${d && Date.now() - d.t < 300 ? ` (${d.type})` : ""} at ${where()} held by ${current ?? (arena.body.busy ? "a program" : "nothing")}, nearest pillager ${r1(off)}`);
      }
      lastHealth = bot.health;
    })
  ];
  const sample = setInterval(() => {
    if (!bot.entity) return;
    w.near = Math.min(w.near, Math.hypot(bot.entity.position.x - MIDDLE.x, bot.entity.position.z - MIDDLE.z));
  }, 250);
  w.stop = () => {
    for (const off of offs) off();
    clearInterval(sample);
    w.died = deaths > deaths0;
    for (const d of damages.slice(damages0)) w.hurts[d.type] = (w.hurts[d.type] ?? 0) + 1;
  };
  return w;
}

async function endCase(w: Watch): Promise<void> {
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(arena.bot);
  arena.bot.clearControlStates();
  await sleep(500);
  w.stop();
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
}

function pillagersAbout(): Entity[] {
  return Object.values(arena.bot.entities).filter((e) => e.name === "pillager" && e.position && e.isValid !== false);
}

function summary(w: Watch, extra: Record<string, unknown> = {}): Record<string, unknown> {
  const bot = arena.bot;
  return {
    died: w.died,
    minHealth: r1(w.minHealth),
    health: r1(bot.health),
    hurts: w.hurts,
    zone: w.zone,
    nearestToOutpost: r1(w.near),
    ...extra,
    end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?",
    lines: w.lines
  };
}

/** The run's way, a step every 250 ms on the ground, from its state at `from` s to the one at `to` s (the trace's clock). */
async function walkTheWay(from: number, to: number): Promise<void> {
  const bot = arena.bot;
  const way = WAY.filter(([t]) => t >= from - 0.01 && t <= to + 0.01);
  for (let i = 0; i + 1 < way.length; i++) {
    const [ta, xa, , za] = way[i];
    const [tb, xb, , zb] = way[i + 1];
    const steps = Math.max(1, Math.round((tb - ta) * 4));
    const yaw = Math.round((Math.atan2(-(xb - xa), zb - za) * 180) / Math.PI);
    for (let k = 0; k < steps; k++) {
      const f = k / steps;
      const x = xa + 0.5 + (xb - xa) * f;
      const z = za + 0.5 + (zb - za) * f;
      const at = standAt(x, z);
      await ow(`tp ${bot.username} ${at.x.toFixed(2)} ${at.y} ${at.z.toFixed(2)} ${yaw} 0`);
      await sleep(250);
    }
  }
}

// ---- the cases ----

async function seenCase(rep: number): Promise<void> {
  const bot = arena.bot;
  await kit("bare");
  await patchThePlace();
  forgetOutposts(bot);
  for (const [i, p] of OUTPOST_SPOTS.entries()) await summonPillager(p, `still${i}`, true);
  await toPlace({ x: WAY[0][1] + 0.5, z: WAY[0][3] + 0.5 });
  const w = watch(pillagersAbout);
  const t0 = Date.now();
  let zoneAt: string | null = null;
  const onZone = (): void => {
    if (zoneAt) return;
    zoneAt = `${r1(WAY[0][0] + (Date.now() - t0) / 1000)} s on the run's clock`;
  };
  bot.on("outpost_zone" as never, onZone as never);
  try {
    await walkTheWay(WAY[0][0], -40);
  } finally {
    bot.removeListener("outpost_zone" as never, onZone as never);
  }
  const zones = outpostZones(bot);
  const inZone = (p: { x: number; z: number }): boolean => zones.some((z) => Math.hypot(p.x - z.x, p.z - z.z) <= z.radius);
  await endCase(w);
  result("seen", rep, summary(w, { zoneAt, zones: zones.map((z) => `(${z.x}, ${z.z}) r${z.radius} ${z.pillagers}p ${z.signs.join("/")}`), westLegEndInside: inZone({ x: 116, z: 14119 }), deathSpotInside: inZone({ x: 88, z: 14173 }) }));
}

async function walkCase(rep: number): Promise<void> {
  const bot = arena.bot;
  await kit("bare");
  await patchThePlace();
  forgetOutposts(bot);
  for (const [i, p] of OUTPOST_SPOTS.entries()) await summonPillager(p, `p${i}`);
  await toPlace({ x: WAY[0][1] + 0.5, z: WAY[0][3] + 0.5 });
  await vitals(20, 17);
  const w = watch(pillagersAbout);
  await walkTheWay(WAY[0][0], -125.3);
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(1)}s the way walked, zones: ${outpostZones(bot).map((z) => `(${z.x}, ${z.z}) r${z.radius}`).join("; ") || "none"}`);
  arena.body.reflexes.start();
  const r = await arena.body.runProgram(`const r=await mc.gatherFood({meals:24,maxSeconds:${WALK_S}});\nreturn r.stoppedBecause;`, { timeoutMs: (WALK_S + 20) * 1000, standstill: false });
  w.lines.push(`program ${r.status}: ${String(r.error?.message ?? JSON.stringify(r.value ?? "")).slice(0, 200)}`);
  const zones = outpostZones(bot);
  await endCase(w);
  result("walk", rep, summary(w, { pillagerHits: w.hurts.arrow ?? 0, zones: zones.map((z) => `(${z.x}, ${z.z}) r${z.radius} ${z.pillagers}p ${z.signs.join("/")}`) }));
}

async function collectCase(rep: number): Promise<void> {
  const bot = arena.bot;
  await kit("bare");
  await patchThePlace();
  forgetOutposts(bot);
  await toPlace(LEAVE_AT, 180);
  await vitals(20, 17);
  // The run's zone: two pillagers 30 s apart (their mean (99, 14134), as the run's "outpost" event), a third later (the
  // zone's middle then (91, 14139), as leave_outpost's).
  const now = Date.now();
  noteSighting(bot, { id: -1701, x: 103, y: 70, z: 14153, at: now - MEETINGS_APART_MS - 40_000 });
  noteSighting(bot, { id: -1702, x: 95, y: 68, z: 14115, at: now - 35_000 });
  noteSighting(bot, { id: -1703, x: 75, y: 70, z: 14149, at: now - 5_000 });
  const zone0 = outpostZones(bot).map((z) => `(${z.x}, ${z.z}) r${z.radius}`).join("; ");
  const logs0 = bot.inventory.items().filter((i) => /_log$/.test(i.name)).reduce((n, i) => n + i.count, 0);
  const dug: Array<{ x: number; z: number }> = [];
  const onUpdate = (old: { name: string; position: Vec3 } | null, now: { name: string } | null): void => {
    if (old && /_log$/.test(old.name) && now && now.name === "air" && bot.entity && old.position.distanceTo(bot.entity.position) < 6) dug.push({ x: old.position.x, z: old.position.z });
  };
  bot.on("blockUpdate", onUpdate as never);
  const w = watch(pillagersAbout);
  // The run's pillager #2887 where the turn-7 observe had it, 22.6 off: leave_outpost from it (the run's), then the model's collect.
  await summonPillager({ x: 75.5, y: 70, z: 14154.5 }, "c0");
  arena.body.reflexes.start();
  const leaving = Date.now();
  while (Date.now() - leaving < 25_000 && !w.lines.some((l) => / end leave_outpost /.test(l))) await sleep(200);
  // The model's collect, again after each cut (as the run's model did after the defend), for 60 s; the nearest the bot came to
  // the zone's middle meanwhile.
  const programs: string[] = [];
  const began = Date.now();
  let nearZone = Infinity;
  const zoneWatch = setInterval(() => {
    const z = outpostZones(bot)[0];
    if (z && bot.entity) nearZone = Math.min(nearZone, Math.hypot(bot.entity.position.x - z.x, bot.entity.position.z - z.z));
  }, 250);
  let r: { status: string; error?: { message: string } } = { status: "none" };
  while (Date.now() - began < 60_000 && bot.health > 0 && !w.died) {
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(1)}s the program: the model's collect`);
    r = await arena.body.runProgram(`await mc.collect("*_log",16,{maxDistance:64});
return mc.inventory();`, { timeoutMs: Math.max(5000, 60_000 - (Date.now() - began)), standstill: false });
    programs.push(`${((Date.now() - w.t0) / 1000).toFixed(1)}s ${r.status}${r.error ? `: ${String(r.error.message).slice(0, 160)}` : ""}`);
    if (r.status === "ok" || (r.status === "error" && !/interrupted|aborted/.test(String(r.error?.message ?? "")))) break;
    await sleep(1500);
  }
  clearInterval(zoneWatch);
  bot.removeListener("blockUpdate", onUpdate as never);
  const logs = bot.inventory.items().filter((i) => /_log$/.test(i.name)).reduce((n, i) => n + i.count, 0) - logs0;
  const zones = outpostZones(bot);
  const offZone = (p: { x: number; z: number }): number => (zones[0] ? r1(Math.hypot(p.x - zones[0].x, p.z - zones[0].z)) : -1);
  await endCase(w);
  result("collect", rep, summary(w, { programs, nearestToZoneMiddleInCollect: r1(nearZone), zoneAtStart: zone0, zones: zones.map((z) => `(${z.x}, ${z.z}) r${z.radius} ${z.signs.join("/")}`), logs, dugOffZoneMiddle: dug.map(offZone), dugOffOutpost: dug.map((p) => r1(Math.hypot(p.x - MIDDLE.x, p.z - MIDDLE.z))), pillagerHits: w.hurts.arrow ?? 0 }));
}

/** One fight case: the kit, the place, the bot at `at` facing the first mob with `health`, the mobs (`kind`), `ms` or a death or none left. */
async function fightCase(name: string, rep: number, which: Kit, at: Vec3Like, health: number, food: number, spots: Vec3Like[], ms: number, kind: Mob = "pillager", iron = false): Promise<void> {
  const bot = arena.bot;
  await kit(which);
  await patchThePlace();
  forgetOutposts(bot);
  const yaw = Math.round((Math.atan2(-(spots[0].x - at.x), spots[0].z - at.z) * 180) / Math.PI);
  await toPlace(at, yaw);
  await vitals(health, food);
  const kills0 = kills.length;
  const ids: number[] = [];
  const w = watch(() => ids.map((id) => bot.entities[id]).filter((e): e is Entity => !!e));
  // 17a2: the chase's aims (the pathfinder's GoalFollow set, the first and every new one) and the time the bot stood out of the
  // sword's reach in the defend (its feet still over 250 ms, the mob alive, its box over 3 from the eyes).
  let follows = 0;
  let stoodOut = 0;
  let inDefend = false;
  const onGoal = (goal: unknown): void => {
    if ((goal as { constructor?: { name?: string } } | null)?.constructor?.name === "GoalFollow") follows += 1;
  };
  const onStart = (d: { name: string }): void => void (inDefend = d.name === "defend");
  const onEnd = (): void => void (inDefend = false);
  bot.on("goal_updated" as never, onGoal as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  let lastFeet = bot.entity.position.clone();
  for (const [i, p] of spots.entries()) ids.push((await summonMob(kind, p, `${name}${i}`, false, iron)).id);
  // The fight's rules outside an outpost (the owner's "outside an outpost"): the place lies 58 to 66 off its middle, inside the
  // fix's zone once its banners are seen; so no zone here: the zone's sight knobs as the line's (far, banners off), what was
  // seen forgotten. OUTPOST17A_FIGHT_ZONE=on keeps the arm's (the whole fix: leave_outpost first, then the fight). zone1: and no
  // zone from one pillager seen before the world's fifth day either (zoneLeaveKnobs.firstDays; the drill's world is at day 0).
  const keepZone = (process.env.OUTPOST17A_FIGHT_ZONE ?? "off") === "on";
  const zoneKnobs = { far: outpostKnobs.far, banners: outpostKnobs.banners };
  const firstDays = zoneLeaveKnobs.firstDays;
  if (!keepZone) Object.assign(outpostKnobs, { far: false, banners: false });
  if (!keepZone) zoneLeaveKnobs.firstDays = false;
  forgetOutposts(bot);
  arena.body.reflexes.start();
  const sightShare = { seen: 0, all: 0 };
  const distances: number[] = [];
  const sightTick = setInterval(() => {
    if (!bot.entity) return;
    sightShare.all += 1;
    const eyes = bot.entity.position.offset(0, 1.62, 0);
    const alive = ids.map((id) => bot.entities[id]).filter((p): p is Entity => !!p?.position);
    // 17a2: standing out of reach (the nearest mob's box over 3 from the eyes, the feet moved under 0.05 in 250 ms) in the defend.
    const still = bot.entity.position.distanceTo(lastFeet) < 0.05;
    lastFeet = bot.entity.position.clone();
    const boxOff = (e: Entity): number => {
      const half = (e.width ?? 0.6) / 2;
      const q = new Vec3(Math.max(e.position.x - half, Math.min(eyes.x, e.position.x + half)), Math.max(e.position.y, Math.min(eyes.y, e.position.y + (e.height ?? 1.95))), Math.max(e.position.z - half, Math.min(eyes.z, e.position.z + half)));
      return q.distanceTo(eyes);
    };
    if (inDefend && still && alive.length && Math.min(...alive.map(boxOff)) > 3) stoodOut += 1;
    if (alive.length && sightShare.all % 4 === 0) distances.push(r1(Math.min(...alive.map((p) => p.position.distanceTo(bot.entity.position)))));
    if (alive.some((p) => {
      const from = p.position.offset(0, 1.55, 0);
      return !bot.world.raycast(from, eyes.minus(from).normalize(), from.distanceTo(eyes));
    })) sightShare.seen += 1;
  }, 250);
  while (Date.now() - w.t0 < ms && bot.health > 0 && ids.some((id) => bot.entities[id] && !kills.slice(kills0).some((k) => k.id === id))) await sleep(200);
  clearInterval(sightTick);
  bot.removeListener("goal_updated" as never, onGoal as never);
  bot.removeListener("reaction_start" as never, onStart as never);
  bot.removeListener("reaction_end" as never, onEnd as never);
  Object.assign(outpostKnobs, zoneKnobs);
  zoneLeaveKnobs.firstDays = firstDays;
  const killed = kills.slice(kills0).filter((k) => ids.includes(k.id)).map((k) => `${((k.t - w.t0) / 1000).toFixed(1)}s`);
  const left = ids.filter((id) => bot.entities[id] && !kills.slice(kills0).some((k) => k.id === id)).map((id) => r1(bot.entities[id].position.distanceTo(bot.entity.position)));
  await endCase(w);
  result(name, rep, summary(w, { killed, leftOff: left, seenShare: `${Math.round((100 * sightShare.seen) / Math.max(1, sightShare.all))}%`, pillagerHits: w.hurts.arrow ?? 0, follows, stoodOutOfReachS: stoodOut / 4, offEachSecond: distances }));
}

for (const name of ONLY) {
  for (let rep = 1; rep <= REPS; rep++) {
    test(`17a: ${name} rep ${rep} (${ARM})`, { timeout: 400_000 }, async () => {
      if (name === "seen") await seenCase(rep);
      else if (name === "walk") await walkCase(rep);
      else if (name === "collect") await collectCase(rep);
      else if (name === "single") await fightCase("single", rep, "bare", FIGHT_AT, 17, 16, [SINGLE_PILLAGER], 25_000);
      else if (name === "pair") await fightCase("pair", rep, "bare", FIGHT_AT, 20, 16, PAIR, 30_000);
      else if (name === "shield") await fightCase("shield", rep, "shield", FIGHT_AT, 20, 16, PAIR.slice(0, Math.max(1, Math.min(2, SHIELD_N))), 40_000);
      else if (name === "cover") await fightCase("cover", rep, "bare", COVER_AT, 6, 15, [COVER_PILLAGER], 30_000);
      else if (name === "zombie") await fightCase("zombie", rep, "bare", FIGHT_AT, 17, 16, [SINGLE_PILLAGER], 25_000, "zombie");
      else if (name === "skeleton") await fightCase("skeleton", rep, "bare", FIGHT_AT, 17, 16, [SINGLE_PILLAGER], 25_000, "skeleton");
      else if (name === "zombieIron") await fightCase("zombieIron", rep, "bare", FIGHT_AT, 17, 16, [SINGLE_PILLAGER], 25_000, "zombie", true);
      else if (name === "skeletonIron") await fightCase("skeletonIron", rep, "bare", FIGHT_AT, 17, 16, [SINGLE_PILLAGER], 25_000, "skeleton", true);
      else throw new Error(`no case ${name}`);
    });
  }
}
