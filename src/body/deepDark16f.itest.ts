// Round 16f on the server (docs/phases/16f.md): the deep dark at z15i-s11's real place (the fixture 15k-z15i-s11-deepdark,
// read from server 11's world copy world.z15i-s11-death by regionSite.ts and laid over the server's own generation of the same
// seed by patchSite before every rep: the run's and the reps' digging put back), a fresh bot every rep (the game keeps the
// warnings with the player), vanilla perception, reflexes on, easy. Drills:
//  - "warn" (task 1): from the run's place at 256.75 min (-13963.5, -27, -2557.5) with the run's kit at the run's night, the
//    model's mc.goTo to the death's place (-13944, -41, -2541), past the first shrieker at (-13951, -41, -2539) (15k's
//    z15iGoTo), again and again, 300 s. The warnings come from what the bot does there (15k: the cook at the goal). Arms
//    "line" (deepDarkKnobs off) and "fix" (on: the leave at a warning, the reach kept out of, the quiet way).
//  - "attack" (task 2): a warden that attacks, where the run met it: the bot where it died (-13943.5, -41, -2540.5), the warden
//    summoned 3.0 off on the lower floor (15i's) with the dig_cooldown memory and its anger at the bot 150 (it roars and comes).
//    Why 15i's never struck (section 2 of the record): summoned with data, the game skips its spawn's setup, so it had no
//    dig_cooldown: its DIG activity, first of its activities, was the one active (pose DIGGING in the open, where it went back
//    into the ground in 5 s), and its FIGHT never ran. Arms "line" (wardenKnobs.flee off: the run's defend), "flight" (15i's
//    flight, deepDarkKnobs off), "boom" (a flight out of its sonic boom's reach, deepDarkKnobs.boom alone: off, measured worse)
//    and "fix" (16f's defaults). The reflexes start once the client reads its anger at 80 or more (a warden that attacks as the
//    client sees it: the summoned one's anger reaches the client 1 to 2 s after its spawn, and the first measure's fix arm
//    walked the quiet way that long into its attack). 45 s from then.
//  - "quiet" (task 3): a warden out of the ground by the bot's own warnings: the bot put onto the first shrieker four times, 11 s
//    apart (each a warning, the reply heard), between them and after the fourth at the run's place of 257.68 min (-13945, -41,
//    -2545), 8.5 from it; the warden comes out within 5 of the shrieker and searches. Arms "line" (15i's flight from it within
//    12), "quiet" (deepDarkKnobs.quiet on, the leave off) and "fix" (both: the leave at the fourth warning, then the quiet
//    way). The knobs set right after the fourth shriek (the setup the same in every arm); 90 s from it.
// Round 16k (docs/phases/16k.md): the attack drill from several starts ("attack:<start>" in DEEP16F; STARTS below: 16f's death
// place, and where 15i's flight died in 16f's measure: the pocket 12 to 14 off the warden's stand, inside its boom's reach; the
// pocket's mouth 11 off, where 15i's first flight ended and its second ran back past the warden; east of it on its own floor,
// where the first leg ran into the open cave); the arm "f16" (16f's defaults, wardenFlightKnobs off: the line of 16k) and "fix"
// (16f's and 16k's knobs on; every other arm has 16k's off); the measures of 16k: the chores started with a warden within 30
// (WARDEN_CHORES), each flight's end (the warden across, in its boom's reach or out), the seconds in its boom's reach.
// One MEASURE line a rep (the arm; alive; the lowest health; hits by the warden, its sonic booms; the warnings (the tracker
// over RCON); the wardens; the warden's anger, its roar, the nearest it came, the farthest the bot got; the reactions; the
// leaves and quiet ways with their words; the refusals).
// Env: DEEP16F (drills, default "warn,attack,quiet"; "attack:<start>" for a start of STARTS), DEEP16F_ATTACK_MS (default 45000), DEEP16F_REPS (default 2), DEEP16F_ARMS (a comma list for every drill),
// DEEP16F_LOG (a tick log), DEEP16F_OUT (JSON lines), DEEP16F_STOP (a file whose presence stops before the next rep).
// Run: npx tsx tools/coordinator/lockrun.ts 5 "16f deep" --limit 120 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/deepDark16f.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, test } from "node:test";
import { Vec3 } from "vec3";
import { forgetCities } from "./ancientCity";
import { deepDarkKnobs, forgetWarnings, readWarden, warningState } from "./deepDark";
import { soundName } from "./hearing";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { wardenKnobs } from "./threats";
import { WARDEN_CHORES, WARDEN_CHORE_CLEAR, inBoomReach, wardenFlightKnobs } from "./wardenFlight";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const DRILLS = (process.env.DEEP16F ?? "warn,attack,quiet").split(",").map((s) => s.trim()).filter(Boolean);
/** 16k: the attack drill's starts (the bot; the warden is summoned at ATTACK_WARDEN in each). */
const STARTS: Record<string, { x: number; y: number; z: number }> = {
  death: { x: -13943.5, y: -41, z: -2540.5 },
  pocket: { x: -13945.5, y: -41, z: -2551.5 },
  mouth: { x: -13944.5, y: -41, z: -2550.5 },
  east: { x: -13940.5, y: -42, z: -2537.5 }
};
const REPS = Math.max(1, Number(process.env.DEEP16F_REPS ?? 2));
const ARMS_OF: Record<string, string[]> = { warn: ["line", "fix"], attack: ["line", "flight", "boom", "f16", "fix"], quiet: ["line", "quiet", "f16", "fix"] };
const armsOf = (drill: string): string[] => (process.env.DEEP16F_ARMS ? process.env.DEEP16F_ARMS.split(",").map((s) => s.trim()) : ARMS_OF[drill]);
const MS: Record<string, number> = { warn: Number(process.env.DEEP16F_WARN_MS ?? 300_000), attack: Number(process.env.DEEP16F_ATTACK_MS ?? 45_000), quiet: 90_000 };
const LOG = process.env.DEEP16F_LOG ?? "";
const OUT = process.env.DEEP16F_OUT ?? "";
const STOP = process.env.DEEP16F_STOP ?? "";
const RUN = Date.now() % 1000;
const SITE = "15k-z15i-s11-deepdark";
const DEATH = { x: -13944, y: -41, z: -2541 };
const FIRST = { x: -13951, y: -41, z: -2539 };
const WARN_FROM = { x: -13963.5, y: -27, z: -2557.5 };
const ATTACK_BOT = { x: -13943.5, y: -41, z: -2540.5 };
const ATTACK_WARDEN = { x: -13943.5, y: -42, z: -2537.5 };
const QUIET_STAND = { x: -13945, y: -41, z: -2545 };

const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};
if (LOG) fs.writeFileSync(LOG, "");

const opened: Arena[] = [];
const ow = (a: Arena, c: string): Promise<string> => a.cmd(`execute in minecraft:overworld run ${c}`);

function uuidInts(uuid: string): number[] {
  const hex = uuid.replace(/-/g, "");
  return [0, 8, 16, 24].map((i) => parseInt(hex.slice(i, i + 8), 16) | 0);
}

function worn(a: Arena, item: string, left?: number): string {
  if (left === undefined) return `minecraft:${item}`;
  const max = a.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** z15i-s11's kit at 256.75 min (15k's: its state, equipment and hotbar lines; the tipped arrows left out). */
async function runKit(a: Arena): Promise<void> {
  const bot = a.bot;
  await a.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "iron_helmet", 0.69], ["chest", "iron_chestplate", 0.49], ["legs", "iron_leggings", 0.45], ["feet", "iron_boots", 0.37]] as Array<[string, string, number]>)
    await a.cmd(`item replace entity {bot} armor.${slot} with ${worn(a, item, left)}`);
  await a.cmd(`item replace entity {bot} weapon.offhand with ${worn(a, "shield", 0.63)}`);
  const hotbar: Array<[string, number, number | undefined]> = [["diamond_sword", 1, 0.63], ["iron_pickaxe", 1, 0.15], ["stick", 5, undefined], ["stone_pickaxe", 1, 0.99], ["cobblestone", 59, undefined], ["porkchop", 2, undefined], ["crafting_table", 1, undefined], ["spruce_boat", 1, undefined], ["cobblestone", 64, undefined]];
  for (let i = 0; i < hotbar.length; i++) {
    const [item, n, left] = hotbar[i];
    await a.cmd(`item replace entity {bot} hotbar.${i} with ${worn(a, item, left)} ${n}`);
  }
  const rest: Array<[string, number]> = [["spruce_log", 4], ["water_bucket", 1], ["spruce_door", 3], ["coal", 7], ["bone", 6], ["iron_ingot", 2], ["feather", 11], ["raw_gold", 3], ["iron_pickaxe", 2], ["flint_and_steel", 1], ["clay_ball", 28], ["chicken", 2], ["string", 6], ["leather", 2], ["bow", 1], ["spider_eye", 2], ["ender_eye", 10], ["cooked_porkchop", 15], ["arrow", 14], ["oak_planks", 34], ["blaze_rod", 2], ["shield", 1], ["golden_helmet", 1], ["rotten_flesh", 19]];
  for (const [item, n] of rest) await a.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "rotten_flesh"), "the run's kit", 10000);
  bot.setQuickBarSlot(0);
  await readyShield(bot).catch(() => false);
}

/** The nearest cell round `at` the bot stands in (room for a body over a full block, no liquid). */
function standNear(a: Arena, at: P): P | null {
  const bot = a.bot;
  const fx = Math.floor(at.x);
  const fz = Math.floor(at.z);
  for (let d = 0; d <= 4; d++)
    for (const [dx, dz] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]])
      for (let y = Math.floor(at.y) - 3; y <= Math.floor(at.y) + 3; y++) {
        const feet = bot.blockAt(new Vec3(fx + dx, y, fz + dz));
        const head = bot.blockAt(new Vec3(fx + dx, y + 1, fz + dz));
        const ground = bot.blockAt(new Vec3(fx + dx, y - 1, fz + dz));
        if (feet && head && ground && feet.boundingBox === "empty" && head.boundingBox === "empty" && ground.boundingBox === "block" && !/lava|water/.test(feet.name + head.name + ground.name)) return { x: fx + dx + 0.5, y, z: fz + dz + 0.5 };
      }
  return null;
}

async function chunksAt(a: Arena, x: number, z: number, r: number, ms = 120_000): Promise<void> {
  await eventually(
    () => {
      for (let dx = -r; dx <= r; dx += 16) for (let dz = -r; dz <= r; dz += 16) if (!a.bot.blockAt(new Vec3(x + dx, -50, z + dz))) return false;
      return true;
    },
    "the place's chunks at the client",
    ms
  );
}

async function trackerLevel(a: Arena): Promise<number | null> {
  const w = /(\d+)\s*$/.exec(await a.cmd("data get entity {bot} warden_spawn_tracker.warning_level").catch(() => ""));
  return w ? Number(w[1]) : null;
}

interface Outcome {
  drill: string;
  start: string;
  arm: string;
  rep: number;
  died: boolean;
  by: string;
  lowest: number;
  wardenHits: number;
  booms: number;
  hurts: string[];
  warnings: number;
  heardLevel: number;
  wardens: number;
  roared: number;
  angerTop: number;
  nearestWarden: number;
  farthestWarden: number;
  endWarden: number;
  reactions: string;
  leaves: string[];
  quiets: string[];
  refusals: number;
  walked: number;
  where: string;
  seconds: number;
  notes: string[];
  /** 16k: the chores started with a warden within WARDEN_CHORE_CLEAR (its distance), every chore started, each flight's end. */
  choresNear: string[];
  chores: number;
  flightEnds: string[];
  inBoomSec: number;
}

async function runRep(drill: string, arm: string, rep: number, start = "death"): Promise<Outcome> {
  const a = await openArena(`D16f${drill[0]}${start[0]}${arm.slice(0, 2)}${rep}x${RUN}`.slice(0, 16));
  opened.push(a);
  const bot = a.bot;
  const notes: string[] = [];
  try {
    setPerception(bot, VANILLA);
    await a.cmd("difficulty easy");
    await a.cmd(`gamerule spawn_mobs ${drill === "warn" ? "true" : "false"}`);
    // On in every drill: with it off a shrieker shrieks with no warning (the first measure's attack rep 2 heard one).
    await a.cmd("gamerule spawn_wardens true");
    let deaths = 0;
    bot.on("death", () => {
      deaths += 1;
    });
    placedBlocks(bot).length = 0;
    // The knobs off for the setup (the quiet drill's warnings the same in every arm); the arm's after it.
    deepDarkKnobs.warned = false;
    deepDarkKnobs.quiet = false;
    deepDarkKnobs.boom = false;
    wardenKnobs.flee = true;
    wardenFlightKnobs.never = false;
    wardenFlightKnobs.chores = false;
    await a.cmd("effect give {bot} minecraft:resistance 600 4 true");
    const site = readSite(SITE);
    const K = site.kept;
    await ow(a, `forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
    await ow(a, `tp {bot} ${WARN_FROM.x} ${WARN_FROM.y} ${WARN_FROM.z}`);
    await chunksAt(a, (K.x0 + K.x1) >> 1, (K.z0 + K.z1) >> 1, 48);
    await sleep(1500);
    await ow(a, "kill @e[type=minecraft:warden]").catch(() => "");
    const set = await patchSite((c) => ow(a, c), site, (p) => bot.blockAt(p), 4, 2500);
    notes.push(`patched ${set.join("/")}`);
    await ow(a, `kill @e[type=!minecraft:player,x=${K.x0 - 32},y=-64,z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=100,dz=${K.z1 - K.z0 + 64}]`).catch(() => "");
    await runKit(a);
    const from = drill === "warn" ? WARN_FROM : drill === "attack" ? (start === "death" ? ATTACK_BOT : (standNear(a, STARTS[start]) ?? STARTS[start])) : (standNear(a, QUIET_STAND) ?? QUIET_STAND);
    // Facing the first shrieker (the warden comes out by it), or south (the attack's warden on the lower floor).
    const yaw = drill === "attack" ? 0 : Math.round((Math.atan2(-(FIRST.x + 0.5 - from.x), -(FIRST.z + 0.5 - from.z)) * 180) / Math.PI);
    await ow(a, `tp {bot} ${from.x} ${from.y} ${from.z} ${yaw} 0`);
    await eventually(() => bot.entity.position.distanceTo(new Vec3(from.x, from.y, from.z)) < 1 && bot.entity.onGround, "the bot in its place", 20000);
    await a.cmd("effect clear {bot}");
    await a.cmd("effect give {bot} minecraft:instant_health 1 10 true");
    await a.cmd("effect give {bot} minecraft:saturation 1 20 true");
    await eventually(() => bot.health >= 20, "full health", 8000);
    forgetCities(bot);
    forgetWarnings(bot);
    await a.cmd(`time set ${drill === "warn" ? 16041 : 6000}`);
    // What the bot hears and takes, from here on.
    let t0 = Date.now();
    const sec = (): string => ((Date.now() - t0) / 1000).toFixed(2);
    let shrieks = 0;
    let booms = 0;
    let lastBoomAt = 0;
    let lastImpactAt = 0;
    let wardenId: number | null = null;
    let roared = 0;
    let angerTop = 0;
    const hurts: string[] = [];
    let wardenHits = 0;
    let lowest = bot.health;
    let by = "";
    const reactions: Record<string, number> = {};
    const leaves: string[] = [];
    const quiets: string[] = [];
    const choresNear: string[] = [];
    let chores = 0;
    const flightEnds: string[] = [];
    let inBoomMs = 0;
    const wardenNow = (): { across: number; distance: number; inReach: boolean } | null => {
      const w = Object.values(bot.entities).find((e) => e.name === "warden" && e.position);
      if (!w || !bot.entity) return null;
      const p = bot.entity.position;
      return { across: r1(Math.hypot(w.position.x - p.x, w.position.z - p.z)), distance: r1(w.position.distanceTo(p)), inReach: inBoomReach(w.position, p) };
    };
    const onSound = (packet: { sound?: unknown; soundId?: number; x: number; y: number; z: number }): void => {
      const s = soundName(bot, packet.sound as never, packet.soundId) ?? "";
      if (s === "entity.warden.sonic_boom") {
        booms += 1;
        lastBoomAt = Date.now();
      }
      if (s === "entity.warden.attack_impact") lastImpactAt = Date.now();
      if (s === "entity.warden.roar") roared += 1;
      if (/warden\.(nearby|emerge|roar|sonic|agitated|listening_angry)/.test(s)) log(`${sec()} SOUND ${s} at (${r1(packet.x / 8)},${r1(packet.y / 8)},${r1(packet.z / 8)})`);
    };
    const onWorld = (packet: { effectId: number; location?: P }): void => {
      if (packet.effectId === 3007 && packet.location) {
        shrieks += 1;
        log(`${sec()} SHRIEK at ${fmt(packet.location)} the bot at ${fmt(bot.entity.position)}`);
      }
    };
    let last = bot.health;
    const onHealth = (): void => {
      if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      if (bot.health < last - 0.01) {
        const w = wardenId !== null ? bot.entities[wardenId] : undefined;
        const how = Date.now() - lastBoomAt < 1500 ? "boom" : Date.now() - lastImpactAt < 1000 ? "blow" : "other";
        if (how !== "other") wardenHits += 1;
        hurts.push(`${sec()} ${last.toFixed(1)}->${bot.health.toFixed(1)} ${how}${w?.position ? ` warden ${r1(w.position.distanceTo(bot.entity.position))} off` : ""} ${a.body.reflexes.reacting ?? "-"}`);
      }
      last = bot.health;
    };
    const onChat = (msg: { toString(): string }): void => {
      const text = msg.toString();
      if (text.includes(bot.username) && /slain|shot|fell|died|killed|burn|lava|obliterated|sonic|Warden/.test(text)) by = text;
    };
    const onStart = (d: { name: string; why: string }): void => {
      reactions[d.name] = (reactions[d.name] ?? 0) + 1;
      if (WARDEN_CHORES.has(d.name)) {
        chores += 1;
        const w = wardenNow();
        if (w && w.distance <= WARDEN_CHORE_CLEAR) choresNear.push(`${sec()} ${d.name} ${w.distance}`);
      }
      log(`${sec()} START ${d.name}: ${d.why}`);
    };
    const onEnd = (d: { name: string; outcome: string }): void => {
      log(`${sec()} END ${d.name}: ${d.outcome}`);
      if (d.name === "leave_shriekers") leaves.push(`${sec()} ${d.outcome}`);
      if (d.name === "quiet_away") quiets.push(`${sec()} ${d.outcome}`);
      if (d.name === "flee") {
        const w = wardenNow();
        flightEnds.push(`${sec()} ${w ? `${w.across} across ${w.inReach ? "in" : "out of"} its boom's reach` : "no warden"}`);
      }
    };
    const onPlan = (d: unknown): void => log(`${sec()} WARDEN_PLAN ${JSON.stringify(d)}`);
    bot._client.on("sound_effect", onSound);
    bot._client.on("world_event", onWorld as never);
    bot.on("health", onHealth);
    bot.on("message", onChat as never);
    bot.on("reaction_start" as never, onStart as never);
    bot.on("reaction_end" as never, onEnd as never);
    bot.on("warden_flight_plan" as never, onPlan as never);
    let warnings = 0;
    let wardens = 0;
    // The quiet drill's warnings: onto the first shrieker four times, 11 s apart, back at the stand between.
    if (drill === "quiet") {
      for (let k = 0; k < 4; k++) {
        const t = Date.now();
        // The game's summon at the fourth needs mob spawning on (the first trial: 17 tries, "agitated" at each, no warden, the
        // level-4 reply instead); on only for it, the place's own mobs killed after (no fight in the measure).
        if (k === 3) await a.cmd("gamerule spawn_mobs true");
        await ow(a, `tp {bot} ${FIRST.x + 0.5} ${FIRST.y + 1} ${FIRST.z + 0.5}`);
        await sleep(1200);
        await ow(a, `tp {bot} ${from.x} ${from.y} ${from.z} ${yaw} 0`);
        const level = await trackerLevel(a);
        notes.push(`warning ${k + 1}: tracker ${level}`);
        if (k < 3) await sleep(Math.max(0, 11_000 - (Date.now() - t)));
      }
      t0 = Date.now() - 1200;
      void (async (): Promise<void> => {
        await sleep(6000);
        await a.cmd("gamerule spawn_mobs false").catch(() => "");
        await ow(a, `kill @e[type=!minecraft:player,type=!minecraft:warden,x=${K.x0 - 32},y=-64,z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=100,dz=${K.z1 - K.z0 + 64}]`).catch(() => "");
      })();
    }
    deepDarkKnobs.warned = arm === "fix" || arm === "f16";
    deepDarkKnobs.quiet = arm === "fix" || arm === "quiet" || arm === "f16";
    deepDarkKnobs.boom = arm === "boom";
    wardenKnobs.flee = arm !== "line" || drill !== "attack";
    // 16k: its knobs on in the fix arm only ("f16": 16f's defaults, the line of 16k).
    wardenFlightKnobs.never = arm === "fix";
    wardenFlightKnobs.chores = arm === "fix";
    if (drill === "attack") {
      const u = uuidInts(bot.player.uuid);
      notes.push(`summon: ${await ow(a, `summon minecraft:warden ${ATTACK_WARDEN.x} ${ATTACK_WARDEN.y} ${ATTACK_WARDEN.z} {PersistenceRequired:1b,Brain:{memories:{"minecraft:dig_cooldown":{value:{},ttl:12000L}}},anger:{suspects:[{uuid:[I;${u.join(",")}],anger:150}]}}`)}`);
      const s0 = Date.now();
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "warden" && (readWarden(bot, e).anger ?? 0) >= 80), "the warden's anger at the client", 6000).catch(() => undefined);
      notes.push(`its anger at the client after ${((Date.now() - s0) / 1000).toFixed(1)} s`);
      t0 = Date.now();
    }
    log(`==== ${drill} ${start} rep ${rep} arm ${arm} bot ${bot.username} at ${fmt(bot.entity.position)} knobs ${JSON.stringify({ ...deepDarkKnobs, flee: wardenKnobs.flee, ...wardenFlightKnobs })}`);
    let over = false;
    let refusals = 0;
    a.body.reflexes.start();
    const model = (async (): Promise<void> => {
      if (drill !== "warn") return;
      while (!over && deaths === 0) {
        const r = await a.body.runProgram(`return await mc.goTo({ x: ${DEATH.x}, y: ${DEATH.y}, z: ${DEATH.z} }, { timeoutMs: 120000 });`, { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
        const said = JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "");
        if (/sculk shrieker/.test(said)) refusals += 1;
        log(`${sec()} PROGRAM ${(r as { status: string }).status} ${said.slice(0, 300)}`);
        if (over || deaths !== 0) break;
        await sleep(2000);
      }
    })();
    let nearest = 999;
    let farthest = 0;
    let walked = 0;
    let lastP = bot.entity.position.clone();
    let tick = 0;
    try {
      while (Date.now() - t0 < MS[drill] && deaths === 0) {
        const p = bot.entity.position;
        walked += p.distanceTo(lastP);
        lastP = p.clone();
        const w = Object.values(bot.entities).find((e) => e.name === "warden" && e.position);
        if (w && inBoomReach(w.position, p)) inBoomMs += 250;
        if (w) {
          wardenId ??= w.id;
          const d = w.position.distanceTo(p);
          nearest = Math.min(nearest, d);
          farthest = Math.max(farthest, d);
          const read = readWarden(bot, w);
          angerTop = Math.max(angerTop, read.anger ?? 0);
        }
        if (tick % 8 === 0) {
          const level = await trackerLevel(a);
          if (level !== null) warnings = Math.max(warnings, level);
          const n = /count:? (\d+)/i.exec(await ow(a, `execute positioned ${Math.floor(p.x)} ${Math.floor(p.y)} ${Math.floor(p.z)} if entity @e[type=minecraft:warden,distance=..96]`).catch(() => ""));
          if (n) wardens = Math.max(wardens, Number(n[1]));
          const read = w ? readWarden(bot, w) : null;
          log(`${sec()} T ${fmt(p)} h ${r1(bot.health)} tracker ${level ?? "?"} heard ${warningState(bot).level} warden ${w ? `${r1(w.position.distanceTo(p))} pose ${read?.pose ?? "-"} anger ${read?.anger ?? "-"}` : "-"} ${a.body.reflexes.reacting ?? (a.body.busy ? "program" : "-")} sneak ${bot.getControlState("sneak")}`);
        }
        tick++;
        await sleep(250);
      }
    } finally {
      over = true;
      bot._client.removeListener("sound_effect", onSound);
      bot._client.removeListener("world_event", onWorld as never);
      bot.removeListener("health", onHealth);
      bot.removeListener("message", onChat as never);
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("reaction_end" as never, onEnd as never);
      bot.removeListener("warden_flight_plan" as never, onPlan as never);
    }
    const seconds = (Date.now() - t0) / 1000;
    const died = deaths !== 0;
    const endW = wardenId !== null && bot.entities[wardenId]?.position ? bot.entities[wardenId].position.distanceTo(bot.entity.position) : -1;
    a.body.reflexes.stop();
    a.body.interrupt("the rep's end");
    await Promise.race([model, sleep(15000)]);
    const out: Outcome = {
      drill,
      start: drill === "attack" ? start : "-",
      arm,
      rep,
      died,
      by,
      lowest: died ? 0 : r1(lowest),
      wardenHits,
      booms,
      hurts,
      warnings,
      heardLevel: warningState(bot).level,
      wardens,
      roared,
      angerTop,
      nearestWarden: r1(nearest),
      farthestWarden: r1(farthest),
      endWarden: r1(endW),
      reactions: Object.entries(reactions)
        .map(([k, v]) => `${k} ${v}`)
        .join(", "),
      leaves,
      quiets,
      refusals,
      walked: Math.round(walked),
      where: fmt(bot.entity.position),
      seconds: r1(seconds),
      notes: [...notes, `shrieks heard ${shrieks}`],
      choresNear,
      chores,
      flightEnds,
      inBoomSec: r1(inBoomMs / 1000)
    };
    const line = `MEASURE ${drill}${drill === "attack" ? `:${start}` : ""} rep ${rep} ${JSON.stringify(out)}`;
    console.log(line);
    log(line);
    if (OUT) fs.appendFileSync(OUT, `${JSON.stringify(out)}\n`);
    return out;
  } finally {
    deepDarkKnobs.warned = true;
    deepDarkKnobs.quiet = true;
    deepDarkKnobs.boom = false;
    wardenKnobs.flee = true;
    wardenFlightKnobs.never = true;
    wardenFlightKnobs.chores = true;
    setPerception(bot, OPEN);
    await ow(a, "kill @e[type=minecraft:warden]").catch(() => "");
    await ow(a, "tp {bot} 8200.5 200 8200.5").catch(() => "");
    await a.close().catch(() => undefined);
    opened.splice(opened.indexOf(a), 1);
  }
}

after(async () => {
  deepDarkKnobs.warned = true;
  deepDarkKnobs.quiet = true;
  deepDarkKnobs.boom = false;
  wardenKnobs.flee = true;
  wardenFlightKnobs.never = true;
  wardenFlightKnobs.chores = true;
  for (const a of opened.splice(0)) await a.close().catch(() => undefined);
  const a = await openArena(`D16end${RUN}`).catch(() => null);
  if (a) {
    await unloadSite((c) => ow(a, c), readSite(SITE)).catch(() => undefined);
    await ow(a, "kill @e[type=minecraft:warden]").catch(() => "");
    await a.cmd("gamerule spawn_mobs true").catch(() => "");
    await a.cmd("gamerule spawn_wardens true").catch(() => "");
    await a.close().catch(() => undefined);
  }
});

test("16f: the deep dark at z15i-s11's real place: the warning's leave, a warden that attacks, the quiet way; the line against the fix", { timeout: 6 * 3600_000 }, async () => {
  const all: Outcome[] = [];
  for (const entry of DRILLS) {
    // 16k: "attack:<start>".
    const [drill, start = "death"] = entry.split(":");
    assert.ok(ARMS_OF[drill], `no drill ${drill}`);
    assert.ok(drill !== "attack" || STARTS[start], `no start ${start}`);
    const arms = armsOf(drill);
    for (let rep = 1; rep <= REPS; rep++) {
      for (const arm of rep % 2 === 1 ? arms : [...arms].reverse()) {
        if (STOP && fs.existsSync(STOP)) {
          console.log(`STOP file ${STOP}: stopped before ${entry} rep ${rep} ${arm}`);
          return;
        }
        all.push(await runRep(drill, arm, rep, start));
      }
    }
    for (const arm of arms) {
      const of = all.filter((o) => o.drill === drill && o.arm === arm && (drill !== "attack" || o.start === start));
      console.log(`SUMMARY ${entry} ${arm}: ${of.length} reps, ${of.filter((o) => o.died).length} died, lowest ${of.map((o) => o.lowest).join("/")}, warden hits ${of.map((o) => o.wardenHits).join("/")}, booms ${of.map((o) => o.booms).join("/")}, warnings ${of.map((o) => o.warnings).join("/")}, wardens ${of.map((o) => o.wardens).join("/")}, anger top ${of.map((o) => o.angerTop).join("/")}, nearest ${of.map((o) => o.nearestWarden).join("/")}, refusals ${of.map((o) => o.refusals).join("/")}, in its boom's reach ${of.map((o) => o.inBoomSec).join("/")} s, chores near ${of.map((o) => o.choresNear.length).join("/")} of ${of.map((o) => o.chores).join("/")}, flights' ends ${of.map((o) => o.flightEnds.map((e) => e.split(" ").slice(1, 3).join(" ")).join(";")).join(" | ")}`);
    }
  }
  // 16k's claim: the fix starts no chore with a warden within 30.
  for (const o of all.filter((x) => x.arm === "fix" && x.drill !== "warn")) assert.equal(o.choresNear.length, 0, `${o.drill} ${o.start} rep ${o.rep}: chores near a warden: ${o.choresNear.join(", ")}`);
  // The fix's own claims in the warning drill: alive, and no more warnings than the line (the quiet and attack drills' deaths are
  // the record's measure: a second warden woken on the quiet way, 15i's flight in the pocket; docs/phases/16f.md).
  for (const o of all.filter((x) => x.arm === "fix" && x.drill === "warn")) {
    assert.ok(!o.died, `warn rep ${o.rep}: the fix died (${o.by})`);
    const line = all.find((x) => x.drill === "warn" && x.arm === "line" && x.rep === o.rep);
    if (line) assert.ok(o.warnings <= line.warnings, `warn rep ${o.rep}: ${o.warnings} warnings against the line's ${line.warnings}`);
  }
});
