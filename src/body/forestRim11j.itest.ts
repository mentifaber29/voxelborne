// Round 11j (docs/phases/11j.md): z10w-s1's death (line b46b0e1, server 1, 228.4 min, "burned to death") at its own place,
// laid from the fixture 11j-z10w-s1-forest (read on server 1 after the run: the_nether x 905 to 945, y 26 to 58, z 435 to
// 470) into server 6's Nether. In mc.pearlHunt an enderman struck the bot from 1 block, defend began; 9 s on the bot went
// from (925.1, 48, 450.5) west with forward and sprint (6 ticks, to 923.8), the keys let go at 923.6, the drift's sneak a
// tick late in the air: off the rim of the two-high tunnel's mouth over the shaft at x 923, 18 down into the lava sea at
// y 30. No hurt in those seconds: no push. The escape's pillar (cobbled deepslate at (923, 30..31, 450)) is lava again here.
// Cases (FOREST11J, a comma list, all by default; FOREST11J_REPS the reps of each, default 4):
//   replay  the run's keys: from (925.1, 48, 450.5) the look west (to 923.8, 450.7), forward and sprint pressed from a timer
//           every 50 ms for 6, 7, 8 or 9 ticks' time (by the rep), then none; defend named as the reaction steering (its
//           fight rules: fightEdge.edgeStrict);
//   float   defend against an enderman held where the run's struck from, (923.7, 45.4, 450.9) (no AI, no gravity: in the
//           air over the shaft, 1.5 off the rim's foot), its blow set by /damage from it; the reflexes on, 12 s;
//   angry   defend against an enderman made angry by a blow of the bot's, summoned at (926.5, 48, 450.5) in the tunnel east
//           of the bot (its AI on: it strikes, teleports), the reflexes on, 15 s.
// Fire resistance on: a touch is counted, not burnt (testing/lavaTouches.ts: movement or push). One FOREST11J line a rep.
// Asserted (FOREST11J_ASSERT=1, off by default): no touch by movement. Needs a running server (MC_SERVER=6, lockrun).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { forgetLavaEscapes } from "./lavaEscape";
import { stopNavigation } from "./nav";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { countLavaTouches } from "./testing/lavaTouches";
import { laySite, patchSite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.FOREST11J ?? "replay,float,angry").split(",").filter(Boolean);
const REPS = Number(process.env.FOREST11J_REPS ?? 4);
const TREE = process.env.FOREST11J_TREE ?? "fix";
const CHECK = process.env.FOREST11J_ASSERT === "1";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const SITE = readSite("11j-z10w-s1-forest");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 16}`;
/** The escape's pillar after the death, lava again (the sea's top at y 31). */
const PILLAR: Array<[number, number, number]> = [
  [923, 30, 450],
  [923, 31, 450]
];
const START = { x: 925.1, y: 48, z: 450.5 };
/** The run's way west: from (925.1, 450.5) to (923.8, 450.7). */
const WEST_YAW = Math.atan2(1.3, -0.2);
const FLOAT_AT = { x: 923.7, y: 45.4, z: 450.9 };
const ANGRY_AT = { x: 926.5, y: 48, z: 450.5 };
let laid = false;

/** z10w-s1's kit at 228 min (its state lines): the armour, the shield, a stone sword in hand, the pearls, its blocks and food. */
const KIT: Array<[string, number]> = [
  ["stone_sword", 1], ["netherrack", 64], ["cobbled_deepslate", 64], ["ender_pearl", 12], ["water_bucket", 1], ["cooked_mutton", 8], ["cooked_chicken", 5], ["iron_pickaxe", 1], ["stone_pickaxe", 1]
];

before(async () => {
  arena = await openArena("ForestRimBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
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

/** The place as the run met it: laid once whole, then put back cell by cell; the bot at the start. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await nether(`tp {bot} ${START.x} ${START.y + 12} ${START.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("nether") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 30000);
  if (!laid) {
    await laySite(nether, SITE);
    laid = true;
    await sleep(2500);
  }
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  const patched = await patchSite(nether, SITE, (p) => bot.blockAt(p));
  for (const [x, y, z] of PILLAR) await nether(`setblock ${x} ${y} ${z} minecraft:lava`);
  await eventually(() => PILLAR.every(([x, y, z]) => bot.blockAt(new Vec3(x, y, z))?.name === "lava"), "the sea under the shaft", 8000);
  return patched;
}

async function atStart(): Promise<void> {
  const bot = arena.bot;
  // The game's yaw in degrees (mineflayer's is pi less it, in radians, turned).
  const yawDeg = 180 - (WEST_YAW * 180) / Math.PI;
  await nether(`tp {bot} ${START.x} ${START.y} ${START.z} ${yawDeg.toFixed(1)} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - START.x) < 0.05 && Math.abs(bot.entity.position.z - START.z) < 0.05, "at the start", 10000);
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of KIT) await h.give(item, n);
  await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await eventually(() => bot.health >= 19.9, "health", 5000).catch(() => undefined);
  forgetLavaEscapes(bot);
  await sleep(500);
}

async function summonEnderman(at: { x: number; y: number; z: number }, nbt: string): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const out = await nether(`summon minecraft:enderman ${at.x} ${at.y} ${at.z} {PersistenceRequired:1b,Tags:["rim11j"]${nbt ? `,${nbt}` : ""}}`);
  assert.match(out, /Summoned/, out);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position)), "the enderman at the client", 10000);
  return found!;
}

interface Rep {
  died: boolean;
  touches: string[];
  stops: string[];
  reactions: string[];
  lowest: number;
  end: Vec3;
}

async function measure(name: string, n: number, ms: number, run: () => Promise<void>, patched: number[]): Promise<Rep> {
  const bot = arena.bot;
  const touches: string[] = [];
  const counter = countLavaTouches(bot, (line) => {
    if (line.startsWith("LAVA_TOUCH ")) touches.push(line.slice(11, 220));
  });
  const stops: string[] = [];
  const onStop = (s: string): void => void stops.push(String(s).slice(0, 200));
  const reactions: string[] = [];
  const onReaction = (d: { name: string; why?: string }): void => void reactions.push(`${d.name}: ${String(d.why ?? "").slice(0, 60)}`);
  const onHold = (s: string): void => void stops.push(`edge_hold ${String(s).slice(0, 120)}`);
  const onStep = (s: string): void => void stops.push(`step_held ${String(s).slice(0, 120)}`);
  bot.on("lava_guard" as never, onStop as never);
  bot.on("edge_hold" as never, onHold as never);
  bot.on("step_held" as never, onStep as never);
  bot.on("reaction_start" as never, onReaction as never);
  const deaths0 = deaths;
  let lowest = bot.entity.position.y;
  const onTick = (): void => {
    if (bot.entity?.position) lowest = Math.min(lowest, bot.entity.position.y);
  };
  bot.on("physicsTick", onTick);
  try {
    await Promise.race([run(), sleep(ms)]);
    await sleep(1500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    await quiet();
    counter.stop();
    for (const [e, f] of [["lava_guard", onStop], ["edge_hold", onHold], ["step_held", onStep], ["reaction_start", onReaction]] as const) bot.removeListener(e as never, f as never);
  }
  const died = deaths > deaths0;
  const c = counter.counts();
  const end = bot.entity.position.clone();
  console.log(`FOREST11J ${TREE} ${name} ${n}: ${died ? "DIED" : "alive"}; movement=${c.movement} push=${c.push} placed=${c.placed}; lowest ${lowest.toFixed(1)}; end ${end.x.toFixed(2)},${end.y.toFixed(2)},${end.z.toFixed(2)}; reactions ${reactions.join(" | ") || "none"}; stops ${stops.length}: ${stops.slice(0, 4).join(" | ")}; touches ${touches.join(" | ") || "none"}; patched ${JSON.stringify(patched)}`);
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  return { died, touches, stops, reactions, lowest, end };
}

for (let n = 1; n <= REPS; n++) {
  test(`forest rim replay ${n}: the run's keys west off the tunnel's mouth (forward and sprint from a timer for ${5 + n} ticks, then none), defend steering: never into the lava`, { skip: !ONLY.includes("replay"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    const patched = await placeBack();
    await atStart();
    const r = await measure("replay", n, 6000, async () => {
      setReacting(bot, "defend");
      // The chase's keys pressed from a timer every 50 ms (as a reaction's walk presses them, not in the physics tick: the
      // step guard's let-go in the tick is pressed over before the next one, 9s's finding), the look west each time.
      const until = Date.now() + (5 + n) * 50;
      while (Date.now() < until) {
        await bot.look(WEST_YAW, 0, true);
        bot.setControlState("forward", true);
        bot.setControlState("sprint", true);
        await sleep(50);
      }
      bot.clearControlStates();
      await sleep(3000);
      setReacting(bot, null);
    }, patched);
    if (CHECK) assert.equal(r.touches.filter((t) => t.startsWith("movement")).length, 0, r.touches.join(" | "));
  });

  test(`forest rim float ${n}: defend against an enderman held in the air where the run's struck from: never into the lava`, { skip: !ONLY.includes("float"), timeout: 300_000 }, async () => {
    const patched = await placeBack();
    await atStart();
    await summonEnderman(FLOAT_AT, "NoAI:1b,NoGravity:1b");
    const r = await measure("float", n, 12000, async () => {
      arena.body.reflexes.start();
      await sleep(300);
      await nether(`damage ${arena.bot.username} 2 minecraft:mob_attack by @e[type=minecraft:enderman,tag=rim11j,limit=1]`);
      await sleep(12000);
    }, patched);
    if (CHECK) assert.equal(r.touches.filter((t) => t.startsWith("movement")).length, 0, r.touches.join(" | "));
  });

  test(`forest rim angry ${n}: defend against an angry enderman in the tunnel (its AI on): never into the lava`, { skip: !ONLY.includes("angry"), timeout: 300_000 }, async () => {
    const bot = arena.bot;
    const patched = await placeBack();
    await atStart();
    const e = await summonEnderman(ANGRY_AT, "");
    const r = await measure("angry", n, 15000, async () => {
      arena.body.reflexes.start();
      await nether(`damage @e[type=minecraft:enderman,tag=rim11j,limit=1] 1 minecraft:player_attack by ${bot.username}`);
      await sleep(400);
      await nether(`damage ${bot.username} 2 minecraft:mob_attack by @e[type=minecraft:enderman,tag=rim11j,limit=1]`);
      void e;
      await sleep(15000);
    }, patched);
    if (CHECK) assert.equal(r.touches.filter((t) => t.startsWith("movement")).length, 0, r.touches.join(" | "));
  });
}
