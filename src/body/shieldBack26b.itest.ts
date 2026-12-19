// Round 26b on the server (docs/phases/26b.md): z26d's death (snap-94a8e02d, 2026-12-11, 88.3 min, in the lava below the crimson
// forest's rim over the lava sea at (-8, 37, 21)) set up at its own place: the fixture 26b-z26d-rim (read offline from a copy of the
// death world's DIM-1 regions r.-1.0 and r.0.0, as the death left it) laid at its own coordinates in the Nether. Two cells the run
// set after the case's moment are put back: the rim guard's fence at (-9, 37, 22) (88.17 min) and the lava exit's block at
// (-8, 31, 23) (88.27 min).
// Both cases: health 20, food 20, z26d's kit (iron helmet, chestplate and leggings, diamond boots, no golden helmet; the hotbar
// cobbled deepslate held, a crafting table, a shield, mutton, a crimson stem, two iron pickaxes, netherrack; two more shields in the
// inventory) and the off hand holding the iron sword, as the model's mc.equip("iron_sword", "off-hand") left it at 86.3 min. An
// adult piglin with its golden sword, made angry at the bot; a hoglin, a baby by default (the run's hoglin #14202 hurt 0.2 a blow,
// a baby's 0.5 through the armour on easy; an adult's is 1.2 or more, and it throws: S26B_HOGLIN=adult).
// Cases (S26B_CASE):
// - `fall` (the default; the run's 88.06 to 88.12 min): the bot on the crimson fungus's crown at (-9.6, 40, 26.1), 3 over the
//   strip, where the first defend left it ("out of reach after 0 hits", 88.046), looking at the piglin; the piglin where it stood
//   when the next defend began (-9.4, 37, 23.3), 4.1 off the crown (out of the defend's 3.5), held still (NoAI) until the bot's
//   feet drop under the crown's top, then let go and made angry (the run's piglin came and went in those 3.6 s: it is not known
//   where; a piglin that comes under the crown cuts the call before the walk, as 26b's first runs of this case did); the hoglin
//   "north-east ~10" (heard at 88.09) at (-2.5, 37, 18.5); the clutch's block of 88.136 min at (-11, 36, 25) taken out. The call
//   at once is a walk to the run's landing (-11, 37, 25) in place of the run's mc.place, whose walk took the bot off the crown
//   there (the fall record's plan: (-11, 36, 25)) but here went north along the crown (26b's first try of this case): the clutch
//   drop off the crown's west side, and the defend begins in the fall (the run's, the piglin 2.9 off) or at the landing, as the
//   reflexes' tick falls (26b's runs: in the air in 4 reps of 12). Then mc.wait calls.
// - `floor` (the run's 88.14 min): the bot on the clutch's block at (-10.5, 37, 25.5), the piglin where the run's stood at the
//   defend's start (-9.5, 37, 23.5), the hoglin 10 north-east on the strip along the rim (-1.5, 37, 19.5); the call at once, the
//   run's (mc.place of a block at (-10, 38, 25), "between me and the approaching piglin"), then mc.wait calls.
// Arms (S26B_ARMS, default "line,fix", alternating which comes first): `line` both knobs off, `fix` both on, `shield` shield.ts
// shieldBackKnobs.nether alone (the shield takes the off hand back), `key` clutchDrop.ts clutchKeyKnobs.letGo alone (the fall's
// forward key let go at the landing). Easy (the run's: the piglin's 2.2 a blow through this armour), vanilla perception, spawning off.
// One MEASURE line a rep: died, the lowest health and the health lost, the falls (blocks, where they landed), in the lava, the
// mobs' blows with the shield up, down or not in the off hand at all, the bot's strikes, when the shield came into the off hand,
// the reactions and the shield's events, how it ended.
//   S26B_CASE=fall S26B_ARMS=line,fix S26B_REPS=3 npm run test:file -- --keep src/body/shieldBack26b.itest.ts
//   S26B_CASE=floor S26B_ARMS=line,fix S26B_REPS=3 npm run test:file -- --keep src/body/shieldBack26b.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { clutchKeyKnobs } from "./clutchDrop";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { recordFalls, type FallRecord } from "./fallLog";
import { forgetFortressSightings } from "./fortressSight";
import { inLavaNow } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { shieldBackKnobs, shieldInOffHand } from "./shield";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

type P = { x: number; y: number; z: number };
const ARMS = (process.env.S26B_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.S26B_REPS ?? 3);
const CASE_MS = Number(process.env.S26B_MS ?? 30000);
const HOGLIN = (process.env.S26B_HOGLIN ?? "baby").trim();
const CASE = (process.env.S26B_CASE ?? "fall").trim();
const TAG = "s26b";

const SITE = readSite("26b-z26d-rim");
const K = SITE.kept;
const AREA = `x=${K.x0 - 24},y=${K.y0 - 16},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 48}`;

/** The cells the run set after the case's moment, as they were before: the rim guard's fence (88.17 min), the lava exit's block (88.27). */
const AFTER: Array<[P, string]> = [
  [{ x: -9, y: 37, z: 22 }, "air"],
  [{ x: -8, y: 31, z: 23 }, "lava"]
];
interface Setup {
  start: P;
  /** The game's yaw (south 0, west 90, north 180) and pitch (down positive). */
  yaw: number;
  pitch: number;
  piglin: P;
  hoglin: P;
  cells: Array<[P, string]>;
  /** The model's first call once the first defend has ended (the run's), not at once. */
  afterDefend: boolean;
  /** The piglin held still (NoAI) until the bot's feet are under this height, then let go and made angry; null: free from the start. */
  piglinFreeUnder: number | null;
  /** The model's calls in order, the last again and again. */
  programs: string[];
}
function setupOf(): Setup {
  if (CASE === "floor") return { start: { x: -10.5, y: 37, z: 25.5 }, yaw: 135, pitch: 0, piglin: { x: -9.5, y: 37, z: 23.5 }, hoglin: { x: -1.5, y: 37, z: 19.5 }, cells: AFTER, afterDefend: false, piglinFreeUnder: null, programs: [PLACE, WAIT] };
  if (CASE !== "fall") throw new Error(`no case ${CASE}`);
  // The clutch's block (88.136 min) out too: the bot is on the crown above.
  return { start: { x: -9.6, y: 40, z: 26.1 }, yaw: -176, pitch: 50, piglin: { x: -9.4, y: 37, z: 23.3 }, hoglin: { x: -2.5, y: 37, z: 18.5 }, cells: [...AFTER, [{ x: -11, y: 36, z: 25 }, "air"]], afterDefend: false, piglinFreeUnder: 39.5, programs: [OFF_THE_CROWN, WAIT] };
}
/** The run's call at the case's moment (88.06 min), then its waits. */
const PLACE = 'const r = await mc.place("cobbled_deepslate", { x: -10, y: 38, z: 25 }); log("piglin barrier", r); return { position: mc.observe().position };';
/** The fall case's walk to the run's landing, off the crown by a clutch drop (the run's mc.place walked so; here it did not). */
const OFF_THE_CROWN = "const r = await mc.goTo({ x: -11, y: 37, z: 25 }, { range: 0, timeoutMs: 20000 }); return { r, position: mc.observe().position };";
const WAIT = "await mc.wait(10000); return { health: mc.observe().health, pos: mc.observe().position };";

let arena: Arena;
let deaths = 0;
const falls: FallRecord[] = [];
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let laid = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

function applyArm(arm: string): void {
  if (!["line", "fix", "shield", "key"].includes(arm)) throw new Error(`no arm ${arm}`);
  shieldBackKnobs.nether = arm === "fix" || arm === "shield";
  clutchKeyKnobs.letGo = arm === "fix" || arm === "key";
}

before(async () => {
  arena = await openArena("Shield26b");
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

/** The place: laid once whole (the server's own lava round the box kept out), then put back cell by cell, then the case's cells. */
async function placeBack(s: Setup): Promise<number[]> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:resistance 600 255 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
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

/** z26d's kit at 88.1 min (its hotbar and equipment records, the death's inventory): the iron sword in the off hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0 && !bot.inventory.slots[45], "empty inventory", 8000);
  const hotbar: string[] = [
    "minecraft:cobbled_deepslate 26",
    "minecraft:crafting_table 1",
    `${worn("shield", 302, 336)} 1`,
    "minecraft:cooked_mutton 11",
    "minecraft:crimson_stem 1",
    `${worn("iron_pickaxe", 230, 250)} 1`,
    "minecraft:netherrack 6",
    "minecraft:netherrack 64",
    `${worn("iron_pickaxe", 248, 250)} 1`
  ];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  await eventually(() => bot.inventory.slots[44]?.name === "iron_pickaxe", "the hotbar", 8000);
  const rest: Array<[string, number]> = [
    ["bread", 64], ["bread", 45], ["melon_slice", 62], ["iron_ingot", 21], ["birch_planks", 14], ["coal", 6], ["white_wool", 5],
    ["birch_door", 3], ["cooked_beef", 3], ["cooked_porkchop", 3], ["shield", 1], ["shield", 1], ["birch_boat", 2], ["gold_ingot", 2],
    ["flint_and_steel", 1], ["furnace", 1], ["water_bucket", 1]
  ];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("iron_helmet", 144, 165)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 218, 240)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 205, 225)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("diamond_boots", 420, 429)}`);
  // 86.3 min: the model's mc.equip("iron_sword", "off-hand").
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("iron_sword", 217, 250)}`);
  await eventually(() => bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "diamond_boots" && bot.inventory.slots[45]?.name === "iron_sword" && bot.inventory.items().filter((i) => i.name === "shield").length === 3, "the armour, the sword in the off hand, three shields", 8000);
  bot.setQuickBarSlot(0);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
}

async function summonMobs(s: Setup): Promise<void> {
  const held = s.piglinFreeUnder !== null ? "NoAI:1b," : "";
  const piglin = await summonArmed(nether, `summon minecraft:piglin ${s.piglin.x} ${s.piglin.y} ${s.piglin.z} {${held}PersistenceRequired:1b,CanPickUpLoot:0b,IsImmuneToZombification:1b,Tags:["${TAG}"],equipment:{mainhand:{id:"minecraft:golden_sword",count:1}}}`, "golden_sword");
  if (!/Summoned/.test(piglin)) throw new Error(piglin);
  const age = HOGLIN === "adult" ? "" : "Age:-24000,";
  const hoglin = await summonArmed(nether, `summon minecraft:hoglin ${s.hoglin.x} ${s.hoglin.y} ${s.hoglin.z} {${age}PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`);
  if (!/Summoned/.test(hoglin)) throw new Error(hoglin);
  // The run's piglin was hostile (no gold worn); a summoned one takes its time to notice: a blow of 0.5 by the bot.
  if (s.piglinFreeUnder === null) await anger();
}

/** The piglin made angry at the bot (a blow of 0.5 by it), its AI on. */
async function anger(): Promise<void> {
  await nether(`execute as @e[type=minecraft:piglin,tag=${TAG}] run data merge entity @s {NoAI:0b}`);
  await nether(`execute as @e[type=minecraft:piglin,tag=${TAG}] run damage @s 0.5 minecraft:player_attack by ${arena.bot.username}`);
}

interface Watch {
  t0: number;
  lines: string[];
  minHealth: number;
  blows: { up: number; down: number; none: number };
  strikes: number;
  shieldAt: number;
  inLava: boolean;
  died: boolean;
  stop(): void;
}

function watch(): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const falls0 = falls.length;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const w: Watch = { t0, lines: [], minHealth: bot.health, blows: { up: 0, down: 0, none: 0 }, strikes: 0, shieldAt: shieldInOffHand(bot) ? 0 : -1, inLava: false, died: false, stop: () => undefined };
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
  const attack = bot.attack;
  bot.attack = function (this: unknown, ...args: Parameters<typeof attack>) {
    w.strikes += 1;
    return attack.apply(bot, args);
  } as typeof attack;
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name !== "piglin" && cause?.name !== "hoglin") return;
    const shield = !shieldInOffHand(bot) ? "none" : bot.usingHeldItem ? "up" : "down";
    w.blows[shield] += 1;
    w.lines.push(`${at()} blow of the ${cause.name} (shield ${shield}, held ${bot.heldItem?.name ?? "nothing"}) at ${where()} h${r1(bot.health)} from (${r1(cause.position.x)},${r1(cause.position.y)},${r1(cause.position.z)}) ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
  };
  bot._client.on("damage_event", onDamage);
  // The forward key's changes while a reaction holds the body (the walk to the rim in z26d: the fall's key held through a fight).
  let forward = bot.controlState.forward;
  const poll = setInterval(() => {
    if (!bot.entity || bot.health <= 0) return;
    if (bot.controlState.forward !== forward) {
      forward = bot.controlState.forward;
      if (arena.body.reflexes.reacting) w.lines.push(`${at()} forward ${forward ? "down" : "up"} at ${where()} ${bot.entity.onGround ? "on the ground" : "in the air"} ${arena.body.reflexes.reacting}`);
    }
    if (bot.health < w.minHealth) w.minHealth = bot.health;
    if (w.shieldAt < 0 && shieldInOffHand(bot)) {
      w.shieldAt = r1((Date.now() - t0) / 1000);
      w.lines.push(`${at()} the shield in the off hand (held ${bot.heldItem?.name ?? "nothing"}) ${arena.body.reflexes.reacting ?? (arena.body.busy ? "program" : "-")}`);
    }
    if (!w.inLava && String(bot.game.dimension).includes("nether") && inLavaNow(bot)) {
      w.inLava = true;
      w.lines.push(`${at()} in the lava at ${where()} h${r1(bot.health)}`);
    }
  }, 100);
  const offs = [
    () => {
      body.addEvent = addEvent;
      bot.attack = attack;
      bot._client.removeListener("damage_event", onDamage);
      clearInterval(poll);
    },
    on<{ name: string; why: string }>("reaction_start", (d) => void w.lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`)),
    on<{ name: string; outcome: string }>("reaction_end", (d) => void w.lines.push(`${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 600)}`)),
    on<unknown>("program_start", () => void w.lines.push(`${at()} program starts at ${where()} h${r1(bot.health)}`))
  ];
  w.stop = () => {
    for (const off of offs) off();
    w.died = deaths > deaths0;
    for (const f of falls.slice(falls0)) w.lines.push(`fall ${f.blocks} from (${r1(f.from.x)},${r1(f.from.y)},${r1(f.from.z)}) to (${r1(f.to.x)},${r1(f.to.y)},${r1(f.to.z)}) into ${f.landedIn}`);
  };
  return w;
}

async function runCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  if (arena.body.busy) {
    arena.body.interrupt("the rep's start");
    await eventually(() => !arena.body.busy, "the rep before's program ended", 20000).catch(() => undefined);
  }
  applyArm(arm);
  const s = setupOf();
  await placeBack(s);
  await kit();
  await nether(`tp {bot} ${s.start.x} ${s.start.y} ${s.start.z} ${s.yaw} ${s.pitch}`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - s.start.x) < 0.1 && Math.abs(bot.entity.position.z - s.start.z) < 0.1, "at the start", 15000);
  forgetCaution(bot);
  forgetSpawners(bot);
  forgetCooking(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:resistance 30 255 true");
  const falls0 = falls.length;
  const w = watch();
  await summonMobs(s);
  await sleep(300);
  await arena.cmd("effect clear {bot}");
  w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the reflexes on at ${bot.entity.position} h${r1(bot.health)}, off hand ${bot.inventory.slots[45]?.name ?? "nothing"}, arm ${arm}: shieldBack.nether ${shieldBackKnobs.nether}, clutchKey.letGo ${clutchKeyKnobs.letGo}, case ${CASE}, hoglin ${HOGLIN}`);
  arena.body.reflexes.start();
  let over = false;
  const deaths0 = deaths;
  // The fall case: the piglin let go once the bot's feet drop under the crown's top (or after 10 s, said so).
  const freed = s.piglinFreeUnder === null ? Promise.resolve() : (async (): Promise<void> => {
    const under = s.piglinFreeUnder ?? 0;
    await eventually(() => over || (!!bot.entity && bot.entity.position.y < under), "the feet under the crown's top", 10000).catch(() => undefined);
    if (over) return;
    w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s the piglin let go, the bot at ${bot.entity.position} ${bot.entity.onGround ? "on the ground" : "in the air"}${bot.entity.position.y < under ? "" : " (10 s, the feet still on the crown)"}`);
    await anger();
  })();
  const model = (async (): Promise<void> => {
    if (s.afterDefend) {
      await eventually(() => over || w.lines.some((l) => / end defend /.test(l)), "the first defend's end", 8000).catch(() => undefined);
      await sleep(400);
    }
    for (let i = 0; !over && deaths === deaths0; i++) {
      const code = s.programs[Math.min(i, s.programs.length - 1)];
      const r = await arena.body.runProgram(code, { timeoutMs: 60_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
      const text = JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, 200);
      w.lines.push(`${((Date.now() - w.t0) / 1000).toFixed(2)}s program ${i} ${(r as { status: string }).status} ${text} h${r1(bot.health)}`);
      if (over || deaths !== deaths0) break;
      // The run's model took 3 to 10 s a turn.
      await sleep(6000);
      if (bot.health <= 0) break;
    }
  })();
  try {
    while (Date.now() - w.t0 < CASE_MS && deaths === deaths0) await sleep(500);
  } finally {
    over = true;
    arena.body.interrupt("the case's end");
    await quiet();
    await Promise.race([Promise.all([model, freed]), sleep(10000)]);
    await sleep(800);
    w.stop();
    const mobs = Object.values(bot.entities).filter((e) => e !== bot.entity && (e.name === "piglin" || e.name === "hoglin") && e.position).map((e) => `${e.name} ${bot.entity ? r1(e.position.distanceTo(bot.entity.position)) : "?"}`);
    const caseFalls = falls.slice(falls0);
    const data = {
      died: w.died,
      minHealth: w.died ? 0 : r1(w.minHealth),
      lost: w.died ? 20 : r1(20 - w.minHealth),
      falls: caseFalls.map((f) => `${f.blocks} into ${f.landedIn}`),
      lavaFalls: caseFalls.filter((f) => f.landedIn === "lava").length,
      inLava: w.inLava,
      blows: w.blows,
      strikes: w.strikes,
      shieldAt: w.shieldAt,
      offHand: bot.inventory.slots[45]?.name ?? "nothing",
      health: w.died ? 0 : r1(bot.health),
      end: bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?",
      mobs: mobs.join(", "),
      seconds: r1((Date.now() - w.t0) / 1000),
      lines: w.lines
    };
    console.log(`MEASURE ${TAG} ${CASE} ${arm} ${HOGLIN} ${rep} ${JSON.stringify(data)}`);
    await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
    if (w.died) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  }
}

for (let rep = 1; rep <= REPS; rep++) {
  for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) {
    test(`26b ${CASE} ${arm} ${rep}: z26d's rim over the lava sea, a piglin and a ${HOGLIN} hoglin, the sword in the off hand`, { timeout: 600_000 }, async () => {
      await runCase(arm, rep);
    });
  }
}
