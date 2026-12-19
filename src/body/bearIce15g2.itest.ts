// Round 15g2 (docs/phases/15g2.md): the owner's word on 15g's measure (2026-12-01), "let him fight against 2 polar bears
// instead of fleeing", and his question how a fight in the water looks. bearAnswer.ts `bearKnobs.landFight`: on land or ice
// where 7o's pillar does not go up, up to two adults coming, in the full kit, the fight (7l's stand) instead of the flight;
// `bearKnobs.tread`: the stand in the water afloat (jump held, 8f's cornered fight). The run's kit is z15a-s1's (full iron, an
// iron sword, a shield, food 20; 15g's server test); "no blocks" leaves out its netherrack and soul sand, so the pillar cannot
// go up and the line flees where the fix fights.
// Cases (BEAR15G2, a comma list; "floe1,floe2,ice1,ice2,deep2,shallow2" by default; BEAR15G2_REPS the reps of each arm, 3):
//   floe1, floe2  z15a-s1's real ice (the fixture 15g-z15a-s1-floes, laid as in 15g's test): the bot on the east sheet at
//                 (19534.5, 63, 15480.5), 3.5 from the bay's edge, no blocks; one adult 4 off east (its cub behind it), and
//                 for floe2 one more 4 off south with its cub. Night, the reflexes only, 45 s.
//   ice1, ice2    the arena's ice field in its moat, no blocks; one or two adults 4 off. 45 s.
//   ice2p         as ice2 with 64 netherrack: 7o's pillar first, on ice (the fix arm; both arms answer alike).
//   deep2, shallow2  the arena under three layers of water (afloat) or one (standing), two adults, no land: 15g's fight, with
//                 and without the tread. 60 s.
//   sunk2         as deep2, the jump let go as the first reaction starts: the bot comes into the water in a reaction, as
//                 15g's pair rep 3 knocked off its floe in the climb (body.ts's idle tread holds jump before any reaction and a
//                 reaction keeps it, so deep2 starts afloat in both arms). 60 s.
// Arms (BEAR15G2_ARMS, "line,fix" by default): `line` 15g's answer (bearKnobs.landFight and .tread off), `fix` all on.
// One BEAR15G2 line a rep: alive or DIED, the lowest health, the blows taken, the times knocked into the water and the seconds
// in it, the pillar's top, the bears killed, the reactions and their ends. BEAR15G2_LOG a directory for the per-tick samples.
// Needs a running server:
//   npx tsx tools/coordinator/lockrun.ts 1 "15g2 drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/bearIce15g2.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { bearKnobs } from "./bearAnswer";
import { holdsWater } from "./breathing";
import { forgetCaution } from "./caution";
import { Mutex, type ActionContext } from "./context";
import { standAgainst } from "./loneFast";
import { stopNavigation } from "./nav";
import { noteNightFlights } from "./nightBelow";
import { setPerception, VANILLA } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { isDead } from "./threats";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.BEAR15G2 ?? "floe1,floe2,ice1,ice2,deep2,shallow2").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.BEAR15G2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.BEAR15G2_REPS ?? 3);
const LOG_DIR = process.env.BEAR15G2_LOG ?? "";

let arena: Arena;
let deaths = 0;
const SITE = readSite("15g-z15a-s1-floes");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 16},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

before(async () => {
  arena = await openArena("Bear15g2Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  bearKnobs.landFight = true;
  bearKnobs.tread = true;
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await ow(`forceload remove ${K.x0} ${K.z0} ${K.x1} ${K.z1}`).catch(() => undefined);
  await arena?.cmd("time set 6000").catch(() => undefined);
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
  if (bot.usingHeldItem) bot.deactivateItem();
  if (riding()) bot.dismount();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

/** The place as the run left it: laid once whole, then put back cell by cell (a pillar's blocks); no mob in it. */
async function placeBack(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await ow(`tp {bot} 19512.5 ${K.y1 + 12} 15478.5 0 0`);
  await eventually(() => bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await ow(`kill @e[type=minecraft:item,${AREA}]`);
  placedBlocks(bot).length = 0;
  for (const e of Object.values(bot.entities)) if (e !== bot.entity) delete bot.entities[e.id];
}

/** The run's kit at 213.73 (the boat held), food 20, the health `health`, the bot at `at` facing `yaw` (the game's degrees), night. */
async function atStart(at: { x: number; y: number; z: number }, yaw: number, health: number, blocks = true): Promise<void> {
  const bot = arena.bot;
  await kitUp(health, blocks);
  await arena.cmd("time set 14040");
  // Off a boat the last rep's walk may have left the bot in (the program's goTo rows over the bay).
  if (riding()) bot.dismount();
  await placeAt(at, yaw);
  await arena.cmd("effect clear {bot} minecraft:slow_falling");
  forgetCaution(bot);
  noteNightFlights(bot, []);
}

/** The bot at `at` facing `yaw`, put there again until the client has it. */
async function placeAt(at: { x: number; y: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  for (let attempt = 0; ; attempt++) {
    // Two decimals: a whole number in a command is the block's middle (15478 is 15478.5).
    await ow(`tp {bot} ${at.x.toFixed(2)} ${at.y.toFixed(2)} ${at.z.toFixed(2)} ${yaw} 0`);
    const there = await eventually(() => Math.abs(bot.entity.position.x - at.x) < 0.5 && Math.abs(bot.entity.position.z - at.z) < 0.5, "at the start", 5000).then(() => true, () => false);
    if (there) return;
    if (attempt >= 3) throw new Error(`not at the start: at ${bot.entity.position}`);
    if (riding()) bot.dismount();
    await sleep(500);
  }
}

/** The run's kit at 213.73 (the boat held), food 20, the health `health`; without `blocks`, no netherrack and no soul sand. */
async function kitUp(health: number, blocks = true): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const worn: Array<[string, string]> = [["armor.head", "iron_helmet[minecraft:damage=23]"], ["armor.chest", "iron_chestplate[minecraft:damage=131]"], ["armor.legs", "iron_leggings[minecraft:damage=131]"], ["armor.feet", "iron_boots[minecraft:damage=131]"], ["weapon.offhand", "shield"]];
  for (const [slot, item] of worn) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await arena.cmd("give {bot} minecraft:spruce_boat 1");
  await arena.cmd("give {bot} minecraft:iron_sword[minecraft:damage=120]");
  await arena.cmd("give {bot} minecraft:stone_pickaxe[minecraft:damage=48]");
  await arena.cmd("give {bot} minecraft:shield[minecraft:damage=190]");
  const rest: Array<[string, number]> = [["netherrack", 139], ["cooked_porkchop", 15], ["cooked_beef", 2], ["beef", 7], ["spruce_log", 10], ["soul_sand", 8], ["spruce_door", 3], ["spruce_boat", 1], ["water_bucket", 1], ["bow", 1], ["arrow", 32], ["crafting_table", 1], ["furnace", 1], ["coal", 2], ["stick", 2]];
  for (const [item, n] of rest) if (blocks || !["netherrack", "soul_sand"].includes(item)) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "netherrack") === blocks && bot.inventory.items().some((i) => i.name === "stick"), "the kit", 8000);
  const boat = bot.inventory.items().find((i) => i.name === "spruce_boat");
  if (boat) await bot.equip(boat, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "full health and food", 8000).catch(() => undefined);
  await sleep(600);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
}

async function summon(tag: string, x: number, y: number, z: number, cub = false): Promise<void> {
  const out = await ow(`summon minecraft:polar_bear ${x} ${y} ${z} {PersistenceRequired:1b,Tags:["bear15g","${tag}"]${cub ? ",Age:-24000" : ""}}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

/** The bot's box in water: the feet's cell or the cell over the feet. */
function wet(): boolean {
  const bot = arena.bot;
  const p = bot.entity.position;
  return holdsWater(bot.blockAt(p.floored())) || holdsWater(bot.blockAt(p.offset(0, 0.9, 0).floored()));
}

/** On a boat (mineflayer's `vehicle`, not in its types). */
const riding = (): boolean => !!(arena.bot as unknown as { vehicle?: unknown }).vehicle;
const isCub = (e: Entity): boolean => (e.metadata as unknown[] | undefined)?.[16] === true;
function adults(within: number): Entity[] {
  const bot = arena.bot;
  const here = bot.entity.position;
  return Object.values(bot.entities)
    .filter((e) => e.name === "polar_bear" && e.isValid !== false && !isCub(e) && !isDead(bot, e) && e.position.distanceTo(here) <= within)
    .sort((a, b) => a.position.distanceTo(here) - b.position.distanceTo(here));
}

interface Rep {
  died: boolean;
  lowest: number;
  blows: number;
}

/** The arm's watch for `ms` or to a death: the reflexes on (but for the fight arm), the program as given. */
async function measure(arm: string, name: string, n: number, ms: number, program: string | null): Promise<Rep> {
  const bot = arena.bot;
  // The line is 15g's answer: its land, fight and water floor on, 15g2's off.
  bearKnobs.land = bearKnobs.fight = bearKnobs.waterFloor = true;
  bearKnobs.landFight = arm === "fix";
  bearKnobs.tread = arm === "fix";
  const reactions: string[] = [];
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${sec()} ${d.name}: ${String(d.why ?? "").slice(0, 220)}`);
  const ends: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${sec()} ${d.name} -> ${String(d.outcome ?? "").slice(0, 300)}`);
  const pillars: string[] = [];
  let up: string | null = null;
  const onPillar = (what: string): void => {
    pillars.push(`${sec()} ${String(what).slice(0, 200)}`);
    if (/: up to \d+, health/.test(String(what))) up = sec();
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  (bot as unknown as NodeJS.EventEmitter).on("pillar", onPillar);
  let blows = 0;
  let lastBlowAt = 0;
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health < health - 0.01 && bot.health > 0) {
      blows++;
      lastBlowAt = Date.now();
    }
    health = bot.health;
  };
  bot.on("health", onHealth);
  const killed = new Set<number>();
  const onDead = (e: Entity): void => {
    if (e.name === "polar_bear" && !isCub(e)) killed.add(e.id);
  };
  bot.on("entityDead", onDead);
  const deaths0 = deaths;
  let lowest = bot.health;
  let dry: string | null = null;
  let intoWater = 0;
  let lowestAir = 20;
  let wetTicks = 0;
  let wasWet = wet();
  const samples: string[] = [];
  const outcomes: string[] = [];
  const stands: string[] = [];
  let running: Promise<void> | null = null;
  let standing: Promise<void> | null = null;
  const ac = new AbortController();
  try {
    if (arm !== "fight") arena.body.reflexes.start();
    let ended = 0;
    let quietSince = Date.now();
    const start = (code: string): void => {
      running = arena.body.runProgram(code, { timeoutMs: Math.max(5000, ms - (Date.now() - t0)) }).then(
        (r) => {
          outcomes.push(`${sec()} ${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 160)}` : ""}`);
          ended = Date.now();
          running = null;
        },
        (e: unknown) => {
          outcomes.push(`${sec()} threw: ${String(e).slice(0, 160)}`);
          ended = Date.now();
          running = null;
        }
      );
    };
    if (program) start(program);
    while (Date.now() - t0 < ms && deaths === deaths0) {
      lowest = Math.min(lowest, bot.health);
      const w = wet();
      if (!w && dry === null && bot.entity.onGround) dry = sec();
      if (w && !wasWet) intoWater++;
      if (w) wetTicks++;
      lowestAir = Math.min(lowestAir, (bot as unknown as { oxygenLevel?: number }).oxygenLevel ?? 20);
      wasWet = w;
      const feet = bot.entity.position;
      if (arm === "fight") {
        const near = adults(Date.now() - lastBlowAt < 1500 ? 8 : 6)[0];
        if (near && !standing) {
          if (running) arena.body.interrupt("15g's fight arm: a polar bear at hand");
          const ctx: ActionContext = { bot, signal: ac.signal, hand: new Mutex(), activity: { fighting: true } };
          standing = standAgainst(ctx, near.id, Math.max(1000, ms - (Date.now() - t0)))
            .then(
              (text) => void stands.push(`${sec()} ${text}`),
              (e: unknown) => void stands.push(`${sec()} threw: ${String(e).slice(0, 160)}`)
            )
            .finally(() => {
              standing = null;
              quietSince = Date.now();
            });
        }
        if (adults(10).length > 0 || standing) quietSince = Date.now();
        if (!running && !standing && program && ended > 0 && Date.now() - quietSince > 3000 && Date.now() - ended > 3000) start(program);
      } else if (!running && program && ended > 0 && Date.now() - ended > 3000) start(program);
      if (LOG_DIR) {
        const c = bot.controlState;
        const keys = (["forward", "back", "left", "right", "jump", "sneak", "sprint"] as const).filter((k) => c[k]).map((k) => k[0]).join("") || "-";
        const mobs = Object.values(bot.entities)
          .filter((e) => e.name === "polar_bear" && e.isValid !== false)
          .map((e) => `${isCub(e) ? "cub" : "bear"}#${e.id}:${e.position.distanceTo(feet).toFixed(1)}@${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)}`)
          .join(" ");
        samples.push(`${sec()} ${feet.x.toFixed(2)} ${feet.y.toFixed(2)} ${feet.z.toFixed(2)} ${bot.entity.onGround ? "g" : "a"} ${w ? "WET" : "dry"} hp:${bot.health.toFixed(1)} keys:${keys} yaw:${bot.entity.yaw.toFixed(2)} use:${bot.usingHeldItem ? 1 : 0} ${arena.body.reflexes.reacting ?? ""} ${mobs}`);
      }
      await sleep(100);
    }
    ac.abort();
    if (running) arena.body.interrupt("the drill's time is up");
    await Promise.race([Promise.all([running ?? Promise.resolve(), standing ?? Promise.resolve()]), sleep(5000)]);
    await sleep(300);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("entityDead", onDead);
    (bot as unknown as NodeJS.EventEmitter).removeListener("pillar", onPillar);
    for (const [e, f] of [["reaction_start", onStart], ["reaction_end", onEnd]] as const) bot.removeListener(e as never, f as never);
    await quiet();
  }
  const died = deaths > deaths0;
  const r: Rep = { died, lowest: died ? 0 : lowest, blows };
  const lastBlow = lastBlowAt ? ((lastBlowAt - t0) / 1000).toFixed(1) : "none";
  const line = `BEAR15G2 ${arm} ${name} ${n}: ${died ? "DIED" : "alive"} at ${sec()} s; lowest ${r.lowest.toFixed(1)}; blows ${blows}; last blow ${lastBlow}; into the water ${intoWater} times, ${(wetTicks / 10).toFixed(1)} s in it, the lowest air ${lowestAir}; up ${up ?? "never"}; bears killed ${killed.size}; reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")}${pillars.length ? ` || pillar: ${pillars.join(" | ")}` : ""}${stands.length ? ` || stands: ${stands.join(" | ")}` : ""}${outcomes.length ? ` || programs: ${outcomes.join(" | ")}` : ""}`;
  console.log(line);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${arm}-${name}-${n}.txt`), [line, "", ...samples].join("\n"));
  }
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  return r;
}

/** On z15a-s1's east sheet of ice, 3.5 from the bay's edge (x 19531). */
const SHEET = { x: 19534.5, y: 63, z: 15480.5 };

for (const arm of ARMS) {
  for (const bears of [1, 2]) {
    for (let n = 1; n <= REPS; n++) {
      test(`bears ${arm} floe${bears} ${n}: on z15a-s1's real ice, no blocks, ${bears} adult${bears > 1 ? "s" : ""} coming 4 off: alive`, { skip: !ONLY.includes(`floe${bears}`), timeout: 300_000 }, async () => {
        await placeBack();
        await atStart(SHEET, -90, 20, false);
        await summon("eastAdult", 19538.5, 63, 15480.5);
        await summon("eastCub", 19540.5, 63, 15480.5, true);
        if (bears > 1) {
          await summon("southAdult", 19535.5, 63, 15484.5);
          await summon("southCub", 19536.5, 63, 15486.5, true);
        }
        const r = await measure(arm, `floe${bears}`, n, 45000, null);
        assert.ok(!r.died, "alive");
      });
    }
  }
}

// ---- The arena: an ice field with a moat, and the water --------------------------------------------------------------------
// The sky arena (barriers round it 25 across, day): `ice`, its floor ice 17 across (y 199, the feet at 200) in a moat of water a
// block deep round it (the bot knocked into it stands in the water, the ice's top a block over its feet); `deep`, three layers
// of water (afloat, no land); `shallow`, one layer (standing in it). One or two adults 4 off east (and west), each with its cub
// 1.5 behind it; the run's kit at health 20, with no blocks for a pillar unless the case's name ends in "p" (`ice2p`: 64
// netherrack, the pillar first).
const LAYERS: Record<string, number> = { ice: 0, shallow: 1, deep: 3, sunk: 3 };

async function inArena(bears: number, ground: string, blocks: boolean): Promise<void> {
  const bot = arena.bot;
  await arena.reset();
  await kitUp(20, blocks);
  const o = arena.origin;
  const layers = LAYERS[ground] ?? 0;
  const fill = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<string> => ow(`fill ${o.x + x0} ${o.y + y0} ${o.z + z0} ${o.x + x1} ${o.y + y1} ${o.z + z1} minecraft:${block}`);
  if (ground === "ice") {
    await fill(-12, -1, -12, 12, -1, 12, "water");
    await fill(-8, -1, -8, 8, -1, 8, "ice");
  } else if (layers > 0) await fill(-12, 0, -12, 12, layers - 1, 12, "water");
  await placeAt({ x: o.x + 0.5, y: o.y + (layers > 1 ? layers - 0.8 : 0), z: o.z + 0.5 }, -90);
  forgetCaution(bot);
  noteNightFlights(bot, []);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity) delete bot.entities[e.id];
  await sleep(1000);
  const y = o.y + (layers > 1 ? layers - 1 : 0);
  await summon("east", o.x + 4.5, y, o.z + 0.5);
  await summon("eastCub", o.x + 6, y, o.z + 0.5, true);
  if (bears > 1) {
    await summon("west", o.x - 3.5, y, o.z + 0.5);
    await summon("westCub", o.x - 5, y, o.z + 0.5, true);
  }
}

const CASES = ["ice1", "ice2", "ice2p", "deep2", "shallow2", "sunk2"];
for (const arm of ARMS) {
  for (const which of CASES) {
    const bears = Number(/\d/.exec(which)![0]);
    const ground = which.replace(/\d.*$/, "");
    const blocks = which.endsWith("p");
    for (let n = 1; n <= REPS; n++) {
      test(`bears ${arm} ${which} ${n}: ${bears} adult${bears > 1 ? "s" : ""} coming, ${ground === "ice" ? `an ice field in a moat${blocks ? ", blocks for a pillar" : ", no blocks"}` : ground === "sunk" ? "deep water, no land, the jump let go at the first reaction" : `${ground} water, no land`}: alive`, { skip: !ONLY.includes(which), timeout: 300_000 }, async () => {
        await inArena(bears, ground, blocks);
        // sunk2: the jump let go as the first reaction starts (no idle tread carried into it).
        const letGo = (): void => arena.bot.setControlState("jump", false);
        if (ground === "sunk") arena.bot.once("reaction_start" as never, letGo as never);
        const r = await measure(arm, which, n, ground === "ice" ? 45000 : 60000, null);
        arena.bot.removeListener("reaction_start" as never, letGo as never);
        assert.ok(!r.died, "alive");
      });
    }
  }
}
