// Round 15g (docs/phases/15g.md): z15a-s1's death (line 20e3637f, server 1, vanilla perception, 214.8 min, "EvalBot was slain by
// Polar Bear" at (19489, 63, 15489)) at its own place, laid from the fixture 15g-z15a-s1-floes (read from the run's world after
// it, world.z15a-s1-death, save-all flush) at its own coordinates in the test server's overworld: a frozen ocean at night, a
// bay of open water 8 to 16 deep (x 19500 to 19530, z 15471 to 15492) between a sheet of ice to the north (z 15470 and less)
// and one to the east (x 19530 and more), single ice blocks about it; the water's top cell y 62, the ice's top 63. The run's
// kit (213.73 min): full iron armour (worn as in the run), a shield in the off hand and one spare, an iron sword, a stone
// pickaxe, 139 netherrack, food (15 cooked porkchops), a water bucket, two boats (one held), a bow and 32 arrows; health and
// food 20. Night (the run's "498 s until day": time 14040). Natural spawning off; the bears summoned where the run's look saw
// them (adults PersistenceRequired, cubs Age -24000).
// Cases (BEAR15G, a comma list; "start,caught" by default; BEAR15G_REPS the reps of each arm, 3):
//   start   213.73: the bot in the water of the bay at (19530.3, 62.1, 15476.4), 1.6 off the east sheet; a family on the north
//           sheet (adult 11.8 off at (19522, 63, 15468), its cub at (19524, 63, 15470)), one on the east sheet (adult 15 off at
//           (19527, 63, 15491), its cub at (19528, 63, 15492.4)), a lone adult at (19518, 63, 15457.4). The model's next
//           program, mc.goTo({x: 19470, z: 15470}), at once and again 3 s after each end; 60 s.
//   caught  214.15: where the second flight was caught (the bear's third blow, health 17): the bot in the water at (19518.5,
//           62.1, 15478); the east family's adult 2.9 off in the water at (19521, 62.5, 15476.5), set on the bot (a blow `by`
//           the bot), its cub where it stayed; the north family as at 213.94. The reflexes only, 45 s.
//   pair    214.50: in the open water of the bay's west at (19490.3, 62.5, 15485.5), health 14.6, both adults at the bot as at
//           the run's blows of 214.498 and 214.526, each with its cub beside it in the water. The reflexes only, 45 s.
//   open    the owner's rule 2 on the real water: the bay's middle (19509.5, 62.1, 15486.5), 9 from the nearest ice (no land
//           within 8), two adults 3 off in the water with their cubs, health 20. The reflexes only, 60 s.
// Arms (BEAR15G_ARMS, a comma list; "line,fix" by default), each its reps on the same place:
//   line    bearKnobs.land, .fight and .waterFloor off: the line's answer (in the water no pillar: away from it).
//   fix     all on: in the water onto the nearest land first, then 7o's pillar (the water beside it a floor at its top); no
//           land within 8, the fight.
//   fight   a measure: the reflexes off; the stand of 7l (loneFast.ts standAgainst: the shield up facing it, the iron sword
//           by shield.ts's melee rule) against each adult that comes within 6 or hits the bot, the program cut for it (start:
//           begun again 3 s after none is within 10).
// No arm flees with the shield up: a player with an item in use moves at a fifth of the pace (the client's rule), the
// bot's physics (prismarine-physics) has no such slowdown, so such an arm would measure what no player can do.
// One BEAR15G line a rep: alive or DIED, the lowest health, the blows taken, the last blow's second, the first second on dry
// ground, the second the pillar's climb reached its top (its last "up to"), the bears killed, the reactions and their ends.
// BEAR15G_LOG a directory for the per-tick samples. Needs a running server:
//   npx tsx tools/coordinator/lockrun.ts 1 "15g drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/bearWater15g.itest.ts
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

const ONLY = (process.env.BEAR15G ?? "start,caught").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.BEAR15G_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.BEAR15G_REPS ?? 3);
const LOG_DIR = process.env.BEAR15G_LOG ?? "";

let arena: Arena;
let deaths = 0;
const SITE = readSite("15g-z15a-s1-floes");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0 - 16},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

before(async () => {
  arena = await openArena("Bear15gBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  bearKnobs.land = true;
  bearKnobs.fight = true;
  bearKnobs.waterFloor = true;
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
async function atStart(at: { x: number; y: number; z: number }, yaw: number, health: number): Promise<void> {
  const bot = arena.bot;
  await kitUp(health);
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

/** The run's kit at 213.73 (the boat held), food 20, the health `health`. */
async function kitUp(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const worn: Array<[string, string]> = [["armor.head", "iron_helmet[minecraft:damage=23]"], ["armor.chest", "iron_chestplate[minecraft:damage=131]"], ["armor.legs", "iron_leggings[minecraft:damage=131]"], ["armor.feet", "iron_boots[minecraft:damage=131]"], ["weapon.offhand", "shield"]];
  for (const [slot, item] of worn) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await arena.cmd("give {bot} minecraft:spruce_boat 1");
  await arena.cmd("give {bot} minecraft:iron_sword[minecraft:damage=120]");
  await arena.cmd("give {bot} minecraft:stone_pickaxe[minecraft:damage=48]");
  await arena.cmd("give {bot} minecraft:shield[minecraft:damage=190]");
  const rest: Array<[string, number]> = [["netherrack", 139], ["cooked_porkchop", 15], ["cooked_beef", 2], ["beef", 7], ["spruce_log", 10], ["soul_sand", 8], ["spruce_door", 3], ["spruce_boat", 1], ["water_bucket", 1], ["bow", 1], ["arrow", 32], ["crafting_table", 1], ["furnace", 1], ["coal", 2], ["stick", 2]];
  for (const [item, n] of rest) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "netherrack") && bot.inventory.items().some((i) => i.name === "stick"), "the kit", 8000);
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
  bearKnobs.land = arm === "fix";
  bearKnobs.fight = arm === "fix";
  bearKnobs.waterFloor = arm === "fix";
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
  const line = `BEAR15G ${arm} ${name} ${n}: ${died ? "DIED" : "alive"} at ${sec()} s; lowest ${r.lowest.toFixed(1)}; blows ${blows}; last blow ${lastBlow}; dry ${dry ?? "never"}; up ${up ?? "never"}; bears killed ${killed.size}; reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")}${pillars.length ? ` || pillar: ${pillars.join(" | ")}` : ""}${stands.length ? ` || stands: ${stands.join(" | ")}` : ""}${outcomes.length ? ` || programs: ${outcomes.join(" | ")}` : ""}`;
  console.log(line);
  if (LOG_DIR) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
    fs.writeFileSync(path.join(LOG_DIR, `${arm}-${name}-${n}.txt`), [line, "", ...samples].join("\n"));
  }
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  return r;
}

/** 213.73: in the bay's water 1.6 off the east sheet. */
const START = { x: 19530.3, y: 62.1, z: 15476.4 };
/** 214.15: where the second flight was caught. */
const CAUGHT = { x: 19518.5, y: 62.1, z: 15478 };
/** 214.50: in the open water of the bay's west, both adults at the bot (blows at 214.498 and 214.526), the ice 3 to 4 off. */
const PAIR = { x: 19490.3, y: 62.5, z: 15485.5 };
/** The bay's middle, 9.1 from the nearest ice: no land within BEAR_LAND_WITHIN (8). */
const OPEN = { x: 19509.5, y: 62.1, z: 15486.5 };
/** The model's next program at 213.94 ("I am moving clear of the polar bears before continuing"). */
const GO_WEST = "const r = await mc.goTo({x:19470, z:15470}, {range: 3, timeoutMs: 60000});\nlog(r);\nreturn mc.observe();";

for (const arm of ARMS) {
  for (let n = 1; n <= REPS; n++) {
    test(`bears ${arm} start ${n}: in the bay's water, two families on the ice 11.8 and 15 off, the model's goTo west: alive`, { skip: !ONLY.includes("start"), timeout: 300_000 }, async () => {
      await placeBack();
      await atStart(START, 115.8, 20);
      await summon("northAdult", 19522, 63, 15468);
      await summon("northCub", 19524, 63, 15470, true);
      await summon("eastAdult", 19527, 63, 15491);
      await summon("eastCub", 19528, 63, 15492.4, true);
      await summon("lone", 19518, 63, 15457.4);
      const r = await measure(arm, "start", n, 60000, GO_WEST);
      assert.ok(!r.died, "alive");
    });
    test(`bears ${arm} caught ${n}: in the water, an adult set on the bot 2.9 off in the water, health 17: alive`, { skip: !ONLY.includes("caught"), timeout: 300_000 }, async () => {
      await placeBack();
      await atStart(CAUGHT, 106.1, 17);
      await summon("eastAdult", 19521, 62.5, 15476.5);
      await summon("eastCub", 19528, 63, 15492.4, true);
      await summon("northAdult", 19522, 63, 15468);
      await summon("northCub", 19524, 63, 15470, true);
      await ow("damage @e[tag=eastAdult,limit=1] 0.5 minecraft:player_attack by {bot}");
      const r = await measure(arm, "caught", n, 45000, null);
      assert.ok(!r.died, "alive");
    });
    test(`bears ${arm} pair ${n}: in the open water, both adults at the bot and set on it, health 14.6: alive`, { skip: !ONLY.includes("pair"), timeout: 300_000 }, async () => {
      await placeBack();
      await atStart(PAIR, 90, 14.6);
      // Each adult with its cub beside it in the water (the case's own trigger; set on the bot by a blow `by` it, one of
      // the first tries' two stood or swam off).
      await summon("eastAdult", 19489.1, 62.5, 15486.6);
      await summon("eastCub", 19488.1, 62.5, 15488.1, true);
      await summon("northAdult", 19492.3, 62.5, 15485.2);
      await summon("northCub", 19493.8, 62.5, 15484.2, true);
      const r = await measure(arm, "pair", n, 45000, null);
      assert.ok(!r.died, "alive");
    });
    test(`bears ${arm} open ${n}: in the bay's middle, no land within 8, two adults 3 off in the water: alive`, { skip: !ONLY.includes("open"), timeout: 300_000 }, async () => {
      await placeBack();
      await atStart(OPEN, 90, 20);
      await summon("eastAdult", 19512.5, 62.5, 15486.5);
      await summon("eastCub", 19514, 62.5, 15486.5, true);
      await summon("westAdult", 19506.5, 62.5, 15486.5);
      await summon("westCub", 19505, 62.5, 15486.5, true);
      const r = await measure(arm, "open", n, 60000, null);
      assert.ok(!r.died, "alive");
    });
  }
}

// ---- The owner's question (2026-12-01): "can't he fight them? At least one?" ------------------------------------------
// In the arena in the sky (its stone floor, barriers round it 25 across), the run's kit at health 20, day: one or two adult
// polar bears summoned 4 off east (and west), each with its cub 1.5 behind it (an adult about its cub takes a player within
// 10 as its target: the case's own trigger). Ground: `land` the floor,
// `shallow` a layer of water on it (the feet 0.9 deep in it), `deep` three layers (the bot afloat, no land in the arena).
// BEAR15G=fight: BEAR15G_FIGHT picks (a comma list of <bears><ground>, "1land,2land,1shallow,2shallow" by default) for the
// stand (the fight arm: the reflexes off, 7l's standAgainst against each adult that comes). BEAR15G=water: BEAR15G_WATER
// ("2deep,2shallow" by default) with the reflexes on, in the arms of BEAR15G_ARMS (the line's flight against the owner's fight).
const FIGHTS = (process.env.BEAR15G_FIGHT ?? "1land,2land,1shallow,2shallow").split(",").map((s) => s.trim()).filter(Boolean);
const WATERS = (process.env.BEAR15G_WATER ?? "2deep,2shallow").split(",").map((s) => s.trim()).filter(Boolean);
const LAYERS: Record<string, number> = { land: 0, shallow: 1, deep: 3 };

async function inArena(bears: number, ground: string): Promise<void> {
  const bot = arena.bot;
  await arena.reset();
  await kitUp(20);
  const o = arena.origin;
  const layers = LAYERS[ground] ?? 0;
  if (layers > 0) await arena.cmd(`execute in minecraft:overworld run fill ${o.x - 12} ${o.y} ${o.z - 12} ${o.x + 12} ${o.y + layers - 1} ${o.z + 12} minecraft:water`);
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

for (const which of FIGHTS) {
  const bears = Number(which[0]);
  const ground = which.slice(1);
  for (let n = 1; n <= REPS; n++) {
    test(`bears stand ${which} ${n}: ${bears} adult${bears > 1 ? "s" : ""} set on the bot, ${ground}, the run's kit, 7l's stand: a measure`, { skip: !ONLY.includes("fight"), timeout: 300_000 }, async () => {
      await inArena(bears, ground);
      const r = await measure("fight", which, n, 60000, null);
      assert.ok(r.blows >= 0);
    });
  }
}

for (const arm of ARMS) {
  for (const which of WATERS) {
    const bears = Number(which[0]);
    const ground = which.slice(1);
    for (let n = 1; n <= REPS; n++) {
      test(`bears ${arm} ${which} ${n}: ${bears} adult${bears > 1 ? "s" : ""} set on the bot in ${ground} water, no land, the reflexes: alive`, { skip: !ONLY.includes("water"), timeout: 300_000 }, async () => {
        await inArena(bears, ground);
        const r = await measure(arm, which, n, 60000, null);
        assert.ok(!r.died, "alive");
      });
    }
  }
}
