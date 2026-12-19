// Round 10h on the server (docs/phases/10h.md). Two deaths of one class: a ghast's shot at the bot on a floor its burst
// takes over lava, no stand that holds reached, the shield where the bot stood, and the fall into the lava.
//   - z10c-s2 (the line ec38750, server 2, 93.0 min): mc.findFortress walked the bot onto a shelf of soul sand one layer
//     thick over the lava sea 10 below (x 1887, y 41, z 1821); a ghast 50 off to the south-west fired; firm_ground "no firm
//     ground within 7 and no way off its line (15 and 19 stands): the shield where it stands", the bot still 4.5 s on its
//     cell (the pathfinder's walks to none of the stands began); the burst took the floor: 12 down into the lava, dead.
//     The fixture 10h-z10c-sand, read on server 2 after the death (the run's own world round it); the two cells of the
//     shelf the burst took under the bot (its walk's last two, the fall log) laid again (SAND.restore).
//   - z9w-s3 (the line 8914121, server 3, 256.9 min, 10 rods): the end of a bridge one block wide over the lava sea 6 below
//     (x 121, y 37), the model's steps of soul sand and soul soil built by hand at its end; a ghast 56 off to the north,
//     over the sea, fired every 3 s; firm_ground to the bridge's three blocks that hold (nether bricks, cobbled deepslate,
//     blackstone), then ghast_away "nowhere out of its sight: no cell aside clear of fire, lava and drops: shield raised"
//     four times and the guard, the bot standing in the fire; a burst took the soul sand under half of the bot and pushed
//     it off the bridge's end: 8.7 down into the lava, dead. The fixture 10h-z9w-bridge (read on server 3); the blocks the
//     bursts took laid again as the trace has them placed (BRIDGE.restore).
// In both the ghast is held where the run's client saw it fire (outside the box: the air round it and its line of sight to
// the box cleared), its AI on. A ghast takes a player as its target only within 4 of its own height (its
// targeting rule), and the runs' ghasts fired from further above or below: it comes at the bot's height
// (`dipY`) and goes to its place as its first charge shows (the charge flag 10 ticks before the shot; the shot leaves from
// there), back to the bot's height whenever it has not charged for 8 s (it lost the bot).
// The drills, each GHAST10H_MS long (default 45 s), the run's kit, health and food full:
//   - sand: the bot on the shelf between programs, the model's turn 8 s and a program standing 4 s (the run's search was cut
//     by firm_ground there, and the model's next program came 4 s on);
//   - bridge: the bot on its step at the bridge's end (two layers under it, as when the first shot came), the run's program
//     mc.place of soul sand where no face is in sight (10 s, it fails), the model's turn 8 s, again.
// Measured: deaths, falls (deeper than 3), lava ticks, the lowest health, the hits by kind, the reactions and their ends,
// each fireball (where first seen, where it ended, how far from the bot, hit back or not, the floor under the bot after),
// firm_ground's walk tick by tick. Asserted (assertHeld): alive, no fall deeper than 3, no tick in lava.
// GHAST10H names the drills (a comma list, both by default), GHAST10H_REPS the reps of each (default 2), GHAST10H_MS a
// drill's length; GHAST10H_STALL and GHAST10H_HOLDS emulate z10c's walks and loop holds (below). On server 2 the line
// (a7baeaf) died in 3 of 3 bridge reps and, with GHAST10H_STALL=1100, 3 of 4 sand reps; the fix in none
// (docs/phases/10h.md). Needs a running server (MC_SERVER, under lockrun); the places are laid.
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { ghastCharging, supportCells } from "./blastFloor";
import { setEndRun } from "./bowLock";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { onFire } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";

const ONLY = (process.env.GHAST10H ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.GHAST10H_REPS ?? 2);
const DRILL_MS = Number(process.env.GHAST10H_MS ?? 45000);
const TAG = "ghast10h";
const GHAST_EYE = 2.6;
/** The model's turn after a program. */
const MODEL_TURN_MS = 8000;
/** A program standing (a decision, a look round). */
const STAND_MS = 4000;
/** The ghast back to the bot's height when it has not charged this long. */
const LOST_MS = 8000;
/**
 * GHAST10H_HOLDS: the agent's loop held (synchronous work, ms, a comma list) at firm_ground's first start in a rep, one
 * after the other with a tick between: z10c-s2's trace has it held from 0.05 s on for 683 ms, then 743 ms more after one
 * tick of physics (unlabelled; the program's end and the model's next request), firm_ground's 3 s nearly spent by them.
 */
const HOLDS = (process.env.GHAST10H_HOLDS ?? "").split(",").map(Number).filter((n) => n > 0);
/**
 * GHAST10H_STALL: firm_ground's walks by the plan get no path, each after this many ms (the plugin's goto answers
 * "noPath" then): z10c-s2's trace has its walks to 15 stands and off the line move nothing for 4.5 s (the plan's last
 * status "noPath", no key after the loop's holds) - the walk as the run had it, on a fixture read after the death (the
 * cells the first burst may have taken on the way are not known). 0: the plugin as it is.
 */
const STALL_MS = Number(process.env.GHAST10H_STALL ?? 0);
const KNOBS = `${HOLDS.length ? ` holds ${HOLDS.join("+")} ms` : ""}${STALL_MS ? ` stall ${STALL_MS} ms` : ""}`;

/** firm_ground's plans stalled (STALL_MS); the undo. */
function stallPlans(): () => void {
  if (!STALL_MS) return () => undefined;
  const pf = arena.bot.pathfinder as unknown as { goto: (goal: unknown) => Promise<void> };
  const real = pf.goto;
  pf.goto = (goal: unknown): Promise<void> => {
    if (arena.body.reflexes.reacting !== "firm_ground") return real.call(pf, goal);
    // As the plugin's goto with no plan coming: ended by a goal changed (stopNavigation's) or a stop, else "noPath" at STALL_MS.
    const p = new Promise<void>((_, reject) => {
      const bot = arena.bot as unknown as NodeJS.EventEmitter;
      const end = (name: string, message: string): void => {
        clearTimeout(timer);
        bot.removeListener("goal_updated", changed);
        bot.removeListener("path_stop", stopped);
        const e = new Error(message);
        e.name = name;
        reject(e);
      };
      const changed = (): void => end("GoalChanged", "The goal was changed before it could be completed!");
      const stopped = (): void => end("PathStopped", "Path was stopped before it could be completed!");
      const timer = setTimeout(() => {
        arena.bot.emit("path_update" as never, { status: "noPath", path: [] } as never);
        end("NoPath", "No path to the goal!");
      }, STALL_MS);
      bot.on("goal_updated", changed);
      bot.on("path_stop", stopped);
    });
    p.catch(() => undefined);
    return p;
  };
  return () => {
    pf.goto = real;
  };
}

let arena: Arena;
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);

type Box = { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number };
type Kit = Array<[string, number]>;
interface Place {
  site: string;
  /** Blocks the bursts took, laid again as they were when the bot came. */
  restore: Array<{ x: number; y: number; z: number; block: string }>;
  /** The death's fires about the place: out. */
  fires: Box;
  /** Air round the ghast's place and its line of sight to the box (outside the box). */
  clear: Box[];
  bot: { x: number; y: number; z: number; yaw: number };
  ghast: { x: number; y: number; z: number };
  dipY: number;
  armor: { head: string; chest: string; legs: string; feet: string };
  kit: Kit;
}

/** z10c-s2: the shelf (feet 41.875 on the soul sand at (1887, 41, 1821)); the ghast's place at its hit (92.94 min). */
const SAND: Place = {
  site: "10h-z10c-sand",
  restore: [
    { x: 1887, y: 41, z: 1821, block: "soul_sand" },
    { x: 1887, y: 41, z: 1822, block: "soul_sand" }
  ],
  fires: { x0: 1866, x1: 1910, y0: 33, y1: 52, z0: 1806, z1: 1840 },
  clear: [{ x0: 1845, x1: 1856, y0: 42, y1: 64, z0: 1842, z1: 1856 }],
  bot: { x: 1887.5, y: 41.875, z: 1821.5, yaw: 135 },
  ghast: { x: 1850.9, y: 57.9, z: 1851.3 },
  dipY: 43.5,
  armor: { head: "golden_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" },
  // The state at 92.906 min (a shield in the off hand and 2 more).
  kit: [
    ["diamond_sword", 1], ["iron_sword", 1], ["stone_sword", 1], ["iron_pickaxe", 4], ["cobbled_deepslate", 158], ["soul_soil", 19], ["iron_ingot", 18], ["redstone", 17],
    ["cooked_porkchop", 16], ["oak_planks", 12], ["flint", 6], ["diamond", 5], ["coal", 5], ["cooked_beef", 4], ["bone", 4], ["gold_ingot", 3], ["oak_door", 3],
    ["shield", 2], ["arrow", 2], ["oak_boat", 2], ["oak_log", 2], ["crafting_table", 2], ["cooked_mutton", 2], ["water_bucket", 1], ["bucket", 1], ["stick", 1],
    ["black_wool", 1], ["iron_helmet", 1], ["flint_and_steel", 1]
  ]
};

/**
 * z9w-s3: the bridge's end. The bridge at y 37 along x 121 (nether bricks to z -189, netherrack to -168, then nether bricks,
 * cobbled deepslate, blackstone at -167 to -165, placed by goTo's lava bridges), the model's soul sand at (121, 37, -164)
 * (stood on at 253.4), its pillar's soul soil at (121, 38, -164) (254.66), soul sand at (121, 38, -163) (254.73), the
 * pillar's soul soil at (121, 39, -163) (255.10), soul sand at (121, 39, -162) (255.16); the bot on (121, 39, -163), feet
 * at 40 (the state and the first hit at 256.51: "121.5, 40, -162.3"). The bridge's netherrack at -169 and -168 (walked at
 * 252.9) taken by the bursts too. The ghast at its first hit (116.8, 34.9, -218.3).
 */
const BRIDGE: Place = {
  site: "10h-z9w-bridge",
  restore: [
    { x: 121, y: 37, z: -169, block: "netherrack" },
    { x: 121, y: 37, z: -168, block: "netherrack" },
    { x: 121, y: 37, z: -164, block: "soul_sand" },
    { x: 121, y: 38, z: -164, block: "soul_soil" },
    { x: 121, y: 38, z: -163, block: "soul_sand" },
    { x: 121, y: 39, z: -163, block: "soul_soil" },
    { x: 121, y: 39, z: -162, block: "soul_sand" }
  ],
  fires: { x0: 108, x1: 134, y0: 32, y1: 46, z0: -200, z1: -150 },
  clear: [{ x0: 111, x1: 123, y0: 32, y1: 44, z0: -224, z1: -201 }],
  bot: { x: 121.5, y: 40, z: -162.5, yaw: 0 },
  ghast: { x: 116.8, y: 34.9, z: -218.3 },
  dipY: 37,
  armor: { head: "iron_helmet", chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots" },
  // The state at 256.47 min (a shield in the off hand and 2 more).
  kit: [
    ["diamond_sword", 1], ["soul_sand", 19], ["bone", 16], ["arrow", 11], ["blaze_rod", 10], ["gravel", 9], ["feather", 5], ["chicken", 4], ["flint", 4], ["birch_door", 3],
    ["shield", 2], ["bow", 2], ["stick", 2], ["birch_planks", 2], ["birch_boat", 1], ["flint_and_steel", 1], ["light_gray_wool", 1], ["ender_pearl", 1], ["furnace", 1],
    ["black_wool", 1], ["brown_mushroom", 1], ["water_bucket", 1], ["crafting_table", 1], ["magma_cream", 1], ["nether_wart_block", 1], ["cobbled_deepslate", 1],
    ["cooked_porkchop", 1]
  ]
};

before(async () => {
  arena = await openArena("Ghast10h");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  setEndRun(arena.bot, true);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  for (const place of [SAND, BRIDGE]) {
    await killAbout(place).catch(() => undefined);
    await unloadSite(nether, readSite(place.site)).catch(() => undefined);
    for (const box of place.clear) await nether(`forceload remove ${box.x0} ${box.z0} ${box.x1} ${box.z1}`).catch(() => undefined);
  }
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(2000);
  await arena?.close();
});

/** Every mob about the place (and the ghast, its fireballs, the items), within 48 across and 32 up of the box. */
async function killAbout(place: Place, filter = "type=!minecraft:player"): Promise<void> {
  const K = readSite(place.site).kept;
  await nether(`kill @e[${filter},x=${K.x0 - 48},y=${K.y0 - 8},z=${K.z0 - 48},dx=${K.x1 - K.x0 + 96},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 96}]`);
}

async function kit(place: Place): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [item, n] of place.kit) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => inventoryCount(bot, "diamond_sword") >= 1 && inventoryCount(bot, "water_bucket") >= 1, "the kit", 10000);
  await arena.cmd(`item replace entity {bot} armor.head with minecraft:${place.armor.head}`);
  await arena.cmd(`item replace entity {bot} armor.chest with minecraft:${place.armor.chest}`);
  await arena.cmd(`item replace entity {bot} armor.legs with minecraft:${place.armor.legs}`);
  await arena.cmd(`item replace entity {bot} armor.feet with minecraft:${place.armor.feet}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === place.armor.head, "the kit on", 8000);
}

async function fillChecked(box: Box, block: string, replace = ""): Promise<void> {
  // In slices (a fill takes 32768 blocks at most).
  for (let y = box.y0; y <= box.y1; y += 8) {
    const y1 = Math.min(box.y1, y + 7);
    const out = await nether(`fill ${box.x0} ${y} ${box.z0} ${box.x1} ${y1} ${box.z1} minecraft:${block}${replace ? ` replace minecraft:${replace}` : ""}`);
    assert.ok(/Successfully filled|No blocks were filled/.test(out), `fill ${block}: ${out}`);
  }
}

/** The place laid afresh (a rep's bursts take blocks and set fires), the taken blocks again, the fires out, the ghast's air; the bot waits in the overworld. */
async function layPlace(place: Place): Promise<void> {
  const bot = arena.bot;
  const site = readSite(place.site);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  await arena.cmd("effect clear {bot}");
  await arena.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5");
  await killAbout(place);
  await laySite(nether, site);
  for (const box of place.clear) {
    await nether(`forceload add ${box.x0} ${box.z0} ${box.x1} ${box.z1}`);
    await fillChecked(box, "air");
  }
  for (const fire of ["fire", "soul_fire"]) await fillChecked(place.fires, "air", fire);
  for (const b of place.restore) await nether(`setblock ${b.x} ${b.y} ${b.z} minecraft:${b.block}`);
  await killAbout(place);
}

/** The bot where the run's stood, with the kit, health and food full, the place's chunks in. */
async function standAt(place: Place): Promise<void> {
  const bot = arena.bot;
  const K = readSite(place.site).kept;
  const at = place.bot;
  await kit(place);
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} ${at.yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05 && bot.entity.onGround, `at (${at.x}, ${at.y}, ${at.z})`, 20000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(place.ghast.x, place.ghast.y, place.ghast.z)), "the place's chunks at the client", 30000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await arena.cmd("time set 18000");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "health and food full", 8000);
  await sleep(300);
  assert.ok(String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(at.x, at.y, at.z)) < 1, `the bot still at its place: ${bot.game.dimension} ${bot.entity.position}`);
}

interface Shot {
  id: number;
  t0: number;
  first: string;
  /** The bot when the fireball was first seen. */
  botAt0: string;
  last: Vec3;
  lastT: number;
  vel: Vec3;
  /** Its least distance to the bot's middle. */
  nearest: number;
  /** Its first motion seen (over 0.05 a tick). */
  vel0: Vec3 | null;
  /** Hit back: its motion turned against its first (dot under 0). */
  back: boolean;
  /** The bot's floor cells when it was within 8, by name. */
  floorBefore: string;
  end?: string;
}

interface Watch {
  t0: number;
  started: Array<{ t: number; name: string; why: string }>;
  ended: Array<{ t: number; name: string; outcome: string; at: string }>;
  hits: Record<string, { n: number; lost: number }>;
  fireTicks: number;
  lavaTicks: number;
  falls: Array<{ t: number; from: string; to: string; blocks: number }>;
  minHealth: number;
  minY: number;
  programs: string[];
  firm: string[];
  shots: Map<number, Shot>;
  /** The bursts (the explosion packets): where, how far from the bot's middle, the push the bot got. */
  bursts: string[];
  track: string[];
  died: boolean;
  diedAt: number;
  over: boolean;
}

const FIRE_NAMES = new Set(["fire", "soul_fire"]);
function inFireNow(): boolean {
  const bot = arena.bot;
  const p = bot.entity.position;
  for (let x = Math.floor(p.x - 0.3); x <= Math.floor(p.x + 0.3 - 1e-6); x++) {
    for (let z = Math.floor(p.z - 0.3); z <= Math.floor(p.z + 0.3 - 1e-6); z++) {
      for (let y = Math.floor(p.y); y <= Math.floor(p.y + 1.8 - 1e-6); y++) if (FIRE_NAMES.has(arena.bot.blockAt(new Vec3(x, y, z))?.name ?? "")) return true;
    }
  }
  return false;
}

function theGhast(): Entity | null {
  return (Object.values(arena.bot.entities).find((e) => e.name === "ghast" && e.position) as Entity | undefined) ?? null;
}

const KEYS: Array<[keyof Arena["bot"]["controlState"], string]> = [["forward", "f"], ["back", "b"], ["left", "l"], ["right", "r"], ["jump", "j"], ["sprint", "s"], ["sneak", "c"]];

function floorNow(): string {
  const bot = arena.bot;
  return supportCells((p) => bot.blockAt(p), bot.entity.position).map((c) => `${c.x},${c.y},${c.z}:${bot.blockAt(c)?.name ?? "?"}`).join(" ") || "none";
}

async function watch(ms: number, during: (w: Watch) => Promise<void>): Promise<Watch> {
  const bot = arena.bot;
  const t0 = Date.now();
  const w: Watch = { t0, started: [], ended: [], hits: {}, fireTicks: 0, lavaTicks: 0, falls: [], minHealth: bot.health, minY: bot.entity.position.y, programs: [], firm: [], shots: new Map(), bursts: [], track: [], died: false, diedAt: 0, over: false };
  const t = (): number => Date.now() - t0;
  const fmt = (p: Vec3): string => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`;
  const where = (): string => fmt(bot.entity.position);
  let held = false;
  const onStart = (d: { name: string; why: string }): void => {
    w.started.push({ t: t(), name: d.name, why: d.why.slice(0, 220) });
    if (d.name === "firm_ground" && !held && HOLDS.length > 0) {
      held = true;
      let at = 50;
      for (const ms of HOLDS) {
        setTimeout(() => {
          const until = Date.now() + ms;
          while (Date.now() < until) {
            // the agent's loop held
          }
        }, at);
        at += ms + 60;
      }
      w.track.push(`${(t() / 1000).toFixed(2)} the loop held ${HOLDS.join(" + ")} ms from firm_ground's start`);
    }
    if (d.name === "firm_ground") w.firm.push(`${(t() / 1000).toFixed(2)} start at ${where()}: ${d.why.slice(0, 160)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    w.ended.push({ t: t(), name: d.name, outcome: d.outcome.slice(0, 260), at: where() });
    if (d.name === "firm_ground") w.firm.push(`${(t() / 1000).toFixed(2)} end at ${where()}: ${d.outcome.slice(0, 220)}`);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const kind = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const before = bot.health;
    if (arena.body.reflexes.reacting === "firm_ground") w.firm.push(`${(t() / 1000).toFixed(2)} hurt ${kind} at ${where()}`);
    setTimeout(() => {
      const h = (w.hits[kind] ??= { n: 0, lost: 0 });
      h.n += 1;
      h.lost += Math.max(0, before - bot.health);
    }, 150);
  };
  const onPath = (r: { status?: string; path?: Array<{ x: number; y: number; z: number; toPlace?: Array<{ x: number; y: number; z: number }>; toBreak?: Array<{ x: number; y: number; z: number }> }> }): void => {
    if (arena.body.reflexes.reacting !== "firm_ground" || w.firm.length > 400) return;
    const at = (list: Array<{ x: number; y: number; z: number }> | undefined, tag: string): string => (list ?? []).map((b) => `+${tag}(${b.x},${b.y},${b.z})`).join("");
    const cells = (r.path ?? []).map((n) => `${n.x},${n.y},${n.z}${at(n.toPlace, "p")}${at(n.toBreak, "d")}`);
    w.firm.push(`${(t() / 1000).toFixed(2)} plan ${r.status}: ${cells.join(" ")}`);
  };
  const onBurst = (p: { center?: { x: number; y: number; z: number }; x?: number; y?: number; z?: number; playerKnockback?: { x: number; y: number; z: number } | null }): void => {
    const c = p.center ?? (typeof p.x === "number" ? { x: p.x, y: p.y as number, z: p.z as number } : null);
    if (!c) return;
    const at = new Vec3(c.x, c.y, c.z);
    const k = p.playerKnockback;
    w.bursts.push(`${(t() / 1000).toFixed(2)} at ${fmt(at)}, ${at.distanceTo(bot.entity.position.offset(0, 0.9, 0)).toFixed(1)} from the bot's middle (${Math.hypot(at.x - bot.entity.position.x, at.z - bot.entity.position.z).toFixed(1)} across) at ${where()}, floor ${floorNow()}${k ? `, pushed ${Math.hypot(k.x, k.y, k.z).toFixed(2)}` : ""}`);
  };
  let groundY = bot.entity.position.y;
  let groundAt = where();
  const onTick = (): void => {
    const e = bot.entity;
    if (inFireNow()) w.fireTicks += 1;
    if ((e as typeof e & { isInLava?: boolean }).isInLava) w.lavaTicks += 1;
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if (bot.health > 0) w.minY = Math.min(w.minY, e.position.y);
    const inLava = (e as typeof e & { isInLava?: boolean }).isInLava === true;
    if (e.onGround || (inLava && groundY - e.position.y > 3)) {
      if (groundY - e.position.y > 3) w.falls.push({ t: t(), from: groundAt, to: `${where()}${inLava ? " in lava" : ""}`, blocks: Math.round((groundY - e.position.y) * 10) / 10 });
      groundY = e.position.y;
      groundAt = where();
    }
    const middle = e.position.offset(0, 0.9, 0);
    const present = new Set<number>();
    for (const f of Object.values(bot.entities)) {
      if (f.name !== "fireball" || !f.position) continue;
      present.add(f.id);
      let s = w.shots.get(f.id);
      if (!s) {
        s = { id: f.id, t0: t(), first: fmt(f.position), botAt0: where(), last: f.position.clone(), lastT: t(), vel: f.velocity.clone(), nearest: f.position.distanceTo(middle), vel0: null, back: false, floorBefore: "" };
        w.shots.set(f.id, s);
      }
      const d = f.position.distanceTo(middle);
      if (d < 8 && !s.floorBefore) s.floorBefore = floorNow();
      if (!s.vel0 && f.velocity.norm() > 0.05) s.vel0 = f.velocity.clone();
      if (s.vel0 && f.velocity.norm() > 0.05 && f.velocity.dot(s.vel0) < 0) s.back = true;
      s.nearest = Math.min(s.nearest, d);
      s.last = f.position.clone();
      s.lastT = t();
      s.vel = f.velocity.clone();
    }
    for (const s of w.shots.values()) {
      if (s.end || present.has(s.id)) continue;
      s.end = `${(t() / 1000).toFixed(2)} gone at ${fmt(s.last)}, ${s.last.distanceTo(middle).toFixed(1)} from the bot at ${where()}${s.back ? ", HIT BACK" : ""}; floor ${s.floorBefore || "?"} -> ${floorNow()}`;
    }
    if (arena.body.reflexes.reacting === "firm_ground" && w.firm.length < 400) {
      const keys = KEYS.filter(([k]) => bot.controlState[k]).map(([, l]) => l).join("") || "-";
      w.firm.push(`${(t() / 1000).toFixed(2)} ${where()} ${e.onGround ? "g" : "a"} ${keys}`);
    }
  };
  const deathsBefore = deaths;
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("path_update" as never, onPath as never);
  bot._client.on("damage_event", onDamage);
  bot._client.on("explosion", onBurst);
  bot.on("physicsTick", onTick);
  let running: Promise<void> | null = null;
  try {
    running = during(w).catch((error: unknown) => {
      w.track.push(`during: ${error instanceof Error ? error.message : String(error)}`);
    });
    while (t() < ms && deaths === deathsBefore) {
      if (w.track.length < 300) w.track.push(`${(t() / 1000).toFixed(1)} ${where()} h${bot.health.toFixed(1)}${onFire(bot.entity) ? " burning" : ""} ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
      await sleep(500);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("path_update" as never, onPath as never);
    bot._client.removeListener("damage_event", onDamage);
    bot._client.removeListener("explosion", onBurst);
    bot.removeListener("physicsTick", onTick);
  }
  w.over = true;
  w.died = deaths !== deathsBefore;
  if (w.died) w.diedAt = t();
  arena.body.interrupt("the test's watch is over");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await Promise.race([running, sleep(5000)]);
  return w;
}

/**
 * The ghast while `during` runs: summoned at the bot's height (`dipY`) at the run's place across, its AI on; at its first
 * charge seen by the client set to the run's place and held there every second (its shot leaves from there); back at the
 * bot's height when it has not charged for LOST_MS. The sweeps of what else comes.
 */
async function underTheGhast(place: Place, w: Watch, during: () => Promise<void>): Promise<void> {
  const g = place.ghast;
  await killAbout(place, "type=minecraft:ghast");
  await nether(`summon minecraft:ghast ${g.x} ${place.dipY} ${g.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  let up = false;
  let chargedAt = Date.now();
  const watchCharge = (): void => {
    const ghast = theGhast();
    if (!ghast || !ghastCharging(ghast as never)) return;
    chargedAt = Date.now();
    if (!up) {
      up = true;
      w.track.push(`${((Date.now() - w.t0) / 1000).toFixed(1)} the ghast charging at ${ghast.position.y.toFixed(1)}: up to its place`);
      void nether(`tp @e[type=minecraft:ghast,tag=${TAG}] ${g.x} ${g.y} ${g.z}`).catch(() => undefined);
    }
  };
  arena.bot.on("physicsTick", watchCharge);
  const hold = setInterval(() => {
    if (up && Date.now() - chargedAt > LOST_MS) {
      up = false;
      w.track.push(`${((Date.now() - w.t0) / 1000).toFixed(1)} the ghast has not charged for ${LOST_MS / 1000} s: down to the bot's height`);
    }
    void nether(`tp @e[type=minecraft:ghast,tag=${TAG}] ${g.x} ${up ? g.y : place.dipY} ${g.z}`).catch(() => undefined);
  }, 1000);
  const sweep = setInterval(() => void killAbout(place, `type=!minecraft:player,type=!minecraft:ghast,type=!minecraft:fireball,type=!minecraft:item`).catch(() => undefined), 3000);
  const strays = setInterval(() => void killAbout(place, `type=minecraft:ghast,tag=!${TAG}`).catch(() => undefined), 3000);
  try {
    await during();
  } finally {
    arena.bot.removeListener("physicsTick", watchCharge);
    clearInterval(hold);
    clearInterval(sweep);
    clearInterval(strays);
  }
}

async function afterTheGhast(place: Place, w: Watch): Promise<void> {
  await killAbout(place, "type=minecraft:ghast").catch(() => undefined);
  await killAbout(place, "type=minecraft:fireball").catch(() => undefined);
  if (w.died) {
    await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 15000).catch(() => undefined);
    await sleep(1500);
  }
}

function ghastHits(w: Watch): number {
  return ["fireball", "player_explosion", "explosion", "unattributed_fireball"].reduce((n, k) => n + (w.hits[k]?.n ?? 0), 0);
}

/** The drills' asserts: alive, no fall deeper than 3, no tick in lava. */
function assertHeld(w: Watch): void {
  assert.equal(w.died, false, "alive");
  assert.deepEqual(w.falls, [], "no fall deeper than 3");
  assert.equal(w.lavaTicks, 0, "no tick in lava");
}

function report(t: TestContext, label: string, w: Watch): void {
  const count = (name: string): number => w.started.filter((s) => s.name === name).length;
  const p = arena.bot.entity.position;
  const shots = [...w.shots.values()];
  const lines = [
    `${label}: ${w.died ? `DIED at ${(w.diedAt / 1000).toFixed(1)} s` : `alive at health ${arena.bot.health.toFixed(1)} at ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`}, min health ${w.minHealth.toFixed(1)}, lowest y ${w.minY.toFixed(1)}, falls ${JSON.stringify(w.falls)}, lava ticks ${w.lavaTicks}, fire ticks ${w.fireTicks}, the ghast's hits ${ghastHits(w)}, hits ${JSON.stringify(Object.fromEntries(Object.entries(w.hits).map(([k, v]) => [k, `${v.n}/${v.lost.toFixed(1)}`])))}, fireballs ${shots.length} (hit back ${shots.filter((s) => s.back).length}), bursts ${w.bursts.length}; firm_ground ${count("firm_ground")}, step_aside ${count("step_aside")}, ghast_away ${count("ghast_away")}, guard ${count("guard")}, out_of_fire ${count("out_of_fire")}, escape_lava ${count("escape_lava")}`,
    `${label} programs: ${JSON.stringify(w.programs)}`,
    `${label} reactions: ${JSON.stringify(w.started.map((s) => `${(s.t / 1000).toFixed(2)} ${s.name}: ${s.why}`))}`,
    `${label} ended: ${JSON.stringify(w.ended.map((e) => `${(e.t / 1000).toFixed(2)} ${e.name}: ${e.outcome} at ${e.at}`))}`,
    `${label} fireballs: ${JSON.stringify(shots.map((s) => `${(s.t0 / 1000).toFixed(2)} #${s.id} from ${s.first} (the bot at ${s.botAt0}), nearest ${s.nearest.toFixed(1)}; ${s.end ?? `still at ${s.last}`}`))}`,
    `${label} bursts: ${JSON.stringify(w.bursts)}`,
    `${label} firm: ${w.firm.join(" | ")}`,
    `${label} track: ${w.track.join(" | ")}`
  ];
  for (const l of lines) {
    t.diagnostic(l);
    console.log(l);
  }
}

async function program(w: Watch, code: string, timeoutMs: number): Promise<void> {
  if (w.over) return;
  const from = Date.now();
  const r = await arena.body.runProgram(code, { timeoutMs }).catch((e: unknown) => ({ status: "error", error: { message: String(e) } }) as unknown as Awaited<ReturnType<typeof arena.body.runProgram>>);
  const why = String((r as { error?: { message?: string } }).error?.message ?? "").replace(/\s+/g, " ").slice(0, 160);
  w.programs.push(`${((from - w.t0) / 1000).toFixed(1)}+${((Date.now() - from) / 1000).toFixed(1)} s ${r.status}${why ? `: ${why}` : ""}`);
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`sand ${rep}: z10c-s2's shelf of soul sand one layer over the lava sea 10 below, between programs, a ghast firing from 50 off: alive, no fall, no lava`, { skip: !want("sand") }, async (t: TestContext) => {
    await layPlace(SAND);
    await standAt(SAND);
    const unstall = stallPlans();
    const w = await watch(DRILL_MS, async (w0) => {
      await underTheGhast(SAND, w0, async () => {
        arena.body.reflexes.start();
        while (!w0.over && Date.now() < w0.t0 + DRILL_MS - 1000) {
          await sleep(Math.min(MODEL_TURN_MS, Math.max(0, w0.t0 + DRILL_MS - Date.now())));
          if (w0.over || Date.now() >= w0.t0 + DRILL_MS - 1000) break;
          await program(w0, `await mc.wait(${STAND_MS}); return "stood";`, STAND_MS + 2000);
        }
      });
    });
    unstall();
    report(t, `SAND ${rep}${KNOBS}`, w);
    await afterTheGhast(SAND, w);
    assertHeld(w);
  });
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`bridge ${rep}: z9w-s3's end of a bridge one block wide over the lava sea 6 below, the model's place of soul sand, a ghast firing from 56 off: alive, no fall, no lava`, { skip: !want("bridge") }, async (t: TestContext) => {
    await layPlace(BRIDGE);
    await standAt(BRIDGE);
    const unstall = stallPlans();
    const w = await watch(DRILL_MS, async (w0) => {
      await underTheGhast(BRIDGE, w0, async () => {
        arena.body.reflexes.start();
        while (!w0.over && Date.now() < w0.t0 + DRILL_MS - 1000) {
          await program(w0, `return await mc.place('soul_sand', {x: 122, y: 40, z: -162});`, Math.max(1000, w0.t0 + DRILL_MS - Date.now()));
          await sleep(Math.min(MODEL_TURN_MS, Math.max(0, w0.t0 + DRILL_MS - Date.now())));
        }
      });
    });
    unstall();
    report(t, `BRIDGE ${rep}${KNOBS}`, w);
    await afterTheGhast(BRIDGE, w);
    assertHeld(w);
  });
}
