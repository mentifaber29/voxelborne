// Round 15m (docs/phases/15m.md): z15h-s10's death (line 20e3637f, server 10, 268.4 min, "slain by Zombie" at (14532, 40,
// 15315)) at its own place, laid from the fixture 15m-z15h-s10-pocket (read from server 10's world saved after the death; the
// break-off's own three blocks taken out: testing/pocket15m.ts beforeTheBreakOff) at its own coordinates in the test server's
// overworld. The run's kit at the break-off (268.226; its state, hotbar and equipment rows): iron helmet, chestplate, leggings
// and boots worn as worn, the shield in the off hand as worn, the stone sword arm_up had made, two stone pickaxes and an iron
// one, 38 cobblestone, 39 andesite, 15 diorite, 8 granite, 6 dirt, 34 soul soil and the rest it carried, its food; food 17,
// the time 10300. Spawning off. As in the run the zombies are at the bot already when the break-off reads the place: the bot
// set at health 12 (the defend's cut) with the reflexes off, a zombie summoned at it from the south (where 40393 struck from)
// and one on the crafting table (where 40392 stood), and the reflexes on at once after the first blow (the run's at 268.223,
// 12 to 10.9, 0.2 s before the break-off). A first try with both summoned 1.2 off and the reflexes on at once (the drill's
// first log) let the pillar up before the fresh zombies had a target: 2 of 3 up in about 1.5 s.
// Arms (SHUTIN15M_ARMS, a comma list, "line,fix" by default, alternating rep by rep on the same server): `line` with
// kinKnobs.shutIn off (the break-off's pillar under their blows, then the walls), `fix` with it on (kinStand.ts shutInStand).
// Cases (SHUTIN15M, a comma list, "pocket" by default; SHUTIN15M_REPS the reps of each arm, 4):
//   pocket    the run's moment: the bot at (14529.7, 40, 15315.5) facing south, zombies at (14529.5, 40, 15316.9) and on the
//             crafting table at (14528.9, 41, 15316.7); the reflexes on after the first blow. 45 s.
//   pressed   the break-off's own moment: the bot at health 10.9 in the cell its pillar began from, (14529.5, 40, 15314.5),
//             facing south, the zombies summoned 2.6 and 2.3 off (south, and on the crafting table) with the reflexes off,
//             the reflexes on once the nearest has walked to within 1.3 (the run's "zombie 1.2 off, zombie 1.2 off", its AI
//             on the bot already). 45 s.
//   noblocks  the pocket case with no block carried at all (the coordinator's first reading of the case: no pillar, no walls). 45 s.
// One SHUTIN15M line a rep: alive or dead, the health at the start, the lowest and at the end, the seconds until both zombies
// were dead, the blows taken (the shield up or down), the bot's strikes, the kills, the reactions with their outcomes, the
// walls' plan read at the start. Needs a running server (lockrun).
//   npx tsx tools/coordinator/lockrun.ts 1 "15m drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/shutInStand15m.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { kinKnobs } from "./kinStand";
import { stopNavigation } from "./nav";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { wallPlanOf } from "./reflexes";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { beforeTheBreakOff } from "./testing/pocket15m";
import { laySite, patchSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.SHUTIN15M ?? "pocket").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.SHUTIN15M_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.SHUTIN15M_REPS ?? 4);

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const SITE = beforeTheBreakOff();
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 16},dz=${K.z1 - K.z0 + 16}`;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
let laid = false;

before(async () => {
  arena = await openArena("PocketBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  kinKnobs.shutIn = true;
  arena?.body.reflexes.stop();
  if (arena) stopHits(arena.bot);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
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

/** The place as the bot met it: laid once whole, then put back cell by cell; no mob in it, no walls or pillar remembered. */
async function placeBack(at: { x: number; y: number; z: number }): Promise<number[]> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y + 30} ${at.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 120000);
  if (!laid) {
    await laySite(ow, SITE);
    laid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(ow, SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  return patched;
}

/** An item with `left` of its `max` uses left (the trace's dur, a fraction). */
function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${Math.round(max * (1 - left))}]`;
}

/** The run's kit at the break-off, the bot at `at` facing `yaw` (the game's degrees); food 17, health `health`. */
async function atStart(at: { x: number; y: number; z: number }, yaw: number, health: number, blocks: boolean): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.1 && Math.abs(bot.entity.position.z - at.z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  for (const [slot, item, left, max] of [["head", "iron_helmet", 0.53, 165], ["chest", "iron_chestplate", 0.68, 240], ["legs", "iron_leggings", 0.66, 225], ["feet", "iron_boots", 0.86, 195]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left, max)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.49, 336)}`);
  // The hotbar as the run's (dirt, furnace, oak logs, porkchops, andesite, the sword, the two stone pickaxes, cobblestone).
  const hotbar: Array<[string, number]> = blocks
    ? [["dirt", 6], ["furnace", 1], ["oak_log", 11], ["cooked_porkchop", 5], ["andesite", 39]]
    : [["furnace", 1], ["oak_log", 11], ["cooked_porkchop", 5]];
  for (const [item, n] of hotbar) await h.give(item, n);
  await arena.cmd(`give {bot} ${worn("stone_sword", 0.94, 131)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 0.12, 131)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 0.68, 131)}`);
  const rest: Array<[string, number]> = [
    ...(blocks ? ([["cobblestone", 38], ["diorite", 15], ["granite", 8], ["soul_soil", 34], ["gravel", 23]] as Array<[string, number]>) : []),
    ["jungle_planks", 21], ["jungle_log", 2], ["coal", 25], ["gold_nugget", 4], ["arrow", 32], ["string", 2], ["bow", 1], ["cooked_mutton", 4],
    ["cooked_chicken", 2], ["cooked_beef", 6], ["feather", 5], ["white_wool", 4], ["bone", 7], ["leather", 3], ["oak_boat", 1], ["water_bucket", 1],
    ["ender_pearl", 11], ["stick", 3], ["flint_and_steel", 1], ["oak_door", 3]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 0.6, 250)}`);
  await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  // The heal's tick over before the hurt (kinCave12r's lesson: a damage in the instant health's tick was healed again).
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.3) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
  await ow(`tp {bot} ${at.x} ${at.y} ${at.z} ${yaw} 0`);
  await sleep(300);
}

async function summon(type: string, x: number, y: number, z: number): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${type} ${x} ${y} ${z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["pocket15m"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

async function measure(arm: string, name: string, n: number, ms: number, walls: string): Promise<void> {
  const bot = arena.bot;
  const reactions: string[] = [];
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${d.name}: ${String(d.why ?? "").slice(0, 160)}`);
  const ends: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${d.name} -> ${String(d.outcome ?? "").slice(0, 200)}`);
  const lines: string[] = [];
  const onLine = (what: string): void => void lines.push(String(what).slice(0, 140));
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("pillar" as never, onLine as never);
  bot.on("walls" as never, onLine as never);
  const hurts = { up: 0, down: 0, none: 0, damage: 0 };
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; shield: string; health: [number, number] };
    if (d.damage !== "mob_attack") return;
    hurts[d.shield === "up" ? "up" : d.shield === "down" ? "down" : "none"] += 1;
    hurts.damage += Math.max(0, d.health[0] - d.health[1]);
  });
  let strikes = 0;
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: never, ...rest: never[]) => {
    strikes += 1;
    return (attack as (...a: unknown[]) => unknown)(target, ...rest);
  }) as typeof bot.attack;
  const zombies = new Set(Object.values(bot.entities).filter((e) => e.name === "zombie").map((e) => e.id));
  const kills: string[] = [];
  const onGone = (e: { id: number; name?: string }): void => {
    if (zombies.has(e.id)) kills.push(e.name ?? "zombie");
  };
  bot.on("entityDead" as never, onGone as never);
  const startHealth = bot.health;
  let lowestHealth = bot.health;
  const onTick = (): void => {
    if (bot.entity?.position) lowestHealth = Math.min(lowestHealth, bot.health);
  };
  bot.on("physicsTick", onTick);
  const deaths0 = deaths;
  const t0 = Date.now();
  let clearMs: number | null = null;
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && deaths === deaths0) {
      if (clearMs === null && kills.length >= zombies.size && zombies.size > 0) clearMs = Date.now() - t0;
      await sleep(250);
    }
    await sleep(500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.attack = attack;
    stopHits(bot);
    for (const [ev, f] of [["reaction_start", onStart], ["reaction_end", onEnd], ["entityDead", onGone], ["pillar", onLine], ["walls", onLine]] as const) bot.removeListener(ev as never, f as never);
    await quiet();
  }
  const died = deaths > deaths0;
  const endHealth = died ? 0 : bot.health;
  const lowest = died ? 0 : lowestHealth;
  console.log(
    `SHUTIN15M ${arm} ${name} ${n}: ${died ? `DIED after ${((Date.now() - t0) / 1000).toFixed(1)} s` : "alive"}; health start ${startHealth.toFixed(1)} lowest ${lowest.toFixed(1)} end ${endHealth.toFixed(1)}; both zombies dead ${clearMs === null ? "no" : `after ${(clearMs / 1000).toFixed(1)} s`}; blows ${hurts.up + hurts.down + hurts.none} (shield up ${hurts.up}, down ${hurts.down}, none ${hurts.none}; ${hurts.damage.toFixed(1)} lost); strikes ${strikes}; killed ${kills.length} of ${zombies.size}; walls at the start: ${walls}; reactions ${reactions.length}: ${reactions.join(" | ")} || ends: ${ends.join(" | ")} || lines: ${lines.slice(0, 12).join(" | ")}`
  );
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
}

const START = { x: 14529.7, y: 40, z: 15315.5 };
/** The cell the run's pillar began from ("from (14529, 40, 15314)"), its middle. */
const PILLAR_CELL = { x: 14529.5, y: 40, z: 15314.5 };

test("15m: the place laid (once, its chunks generated on the test server first)", { skip: ONLY.length === 0, timeout: 900_000 }, async () => {
  await placeBack(START);
});

for (let n = 1; n <= REPS; n++) {
  for (const arm of ARMS) {
    for (const name of ["pocket", "pressed", "noblocks"]) {
      test(`15m ${name} ${arm} ${n}: z15h-s10's pocket below ground, the run's kit${name === "noblocks" ? " with no block" : ""}, ${name === "pressed" ? "health 10.9, the zombies walked in to 1.3" : "health 12, two zombies at it, the reflexes on after the first blow"}: 45 s`, { skip: !ONLY.includes(name), timeout: 300_000 }, async () => {
        kinKnobs.shutIn = arm !== "line";
        try {
          await placeBack(START);
          await arena.cmd("time set 10300");
          const bot = arena.bot;
          let ready: string;
          if (name === "pressed") {
            await atStart(PILLAR_CELL, 0, 10.9, true);
            await summon("zombie", 14529.5, 40, 15317.1);
            await summon("zombie", 14528.9, 41, 15316.7);
            await eventually(() => Object.values(bot.entities).filter((e) => e.name === "zombie").length >= 2, "the zombies at the client", 8000);
            // Their AI on the bot: the nearest walked in to the run's 1.2 (the reflexes off meanwhile).
            const nearest = (): number => Math.min(...Object.values(bot.entities).filter((e) => e.name === "zombie").map((e) => e.position.distanceTo(bot.entity.position)));
            ready = await eventually(() => nearest() <= 1.3, "a zombie within 1.3", 15000).then(() => `nearest ${nearest().toFixed(1)}`, () => `none came within 1.3 (nearest ${nearest().toFixed(1)})`);
          } else {
            await atStart(START, 0, 12, name === "pocket");
            const before = bot.health;
            await summon("zombie", 14529.5, 40, 15316.9);
            await summon("zombie", 14528.9, 41, 15316.7);
            await eventually(() => Object.values(bot.entities).filter((e) => e.name === "zombie").length >= 2, "the zombies at the client", 8000);
            // The first blow, the reflexes off (the run: the model's program had the bot, the defend cut at 12).
            ready = await eventually(() => bot.health < before - 0.5, "the first blow", 15000).then(() => "after a blow", () => "no blow before");
          }
          const plan = wallPlanOf(bot);
          const walls = `${ready}, ${plan.canClose ? "close" : "cannot close"}, ${plan.held} held (${plan.why.slice(0, 90)})`;
          await measure(arm, name, n, 45000, walls);
        } finally {
          kinKnobs.shutIn = true;
        }
      });
    }
  }
}
