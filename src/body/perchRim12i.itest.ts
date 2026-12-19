// Round 12i (docs/phases/12i.md): z11g-s8's death (line 0f03597, server 8, 117.7 min, "burned to death") at its own place,
// laid from the fixture 12i-z11g-perch (read on server 8 after the run: the_nether x 825 to 895, y 26 to 82, z 745 to 805)
// into the Nether where it was read. The bot on the tip of a rock spit over the lava sea: a ledge one block deep
// (855..857, 49, 781) under a step one high (z 782, its top 51), 18 over the lava sea north, east and west; the spit rises
// south (the way it came). An angry enderman came onto the step's top beside it (855.5, 51, 782.7), neutral to the reflexes
// until its first blow, and that blow (no shield) lifted the bot 0.6 and carried it 0.8 north over the rim into the lava.
// Cases (PERCH12I, a comma list, "bare,shield" by default; PERCH12I_REPS the reps of each, default 4):
//   bare    the bot at the blow's stand (855.4, 50, 781.5), the run's kit with no shield, the reflexes on and no program;
//           an enderman angry at it by the game's own anger (angry_at, 1.21.11's name: the game's flag, not provoked by the
//           bot) summoned on the step's top where the run's struck from, its AI on; 12 s.
//   shield  the same with a shield in the off hand.
//   near    bare, the enderman angry 5.5 off up the spit (855.5, 54, 786.5): it walks at the bot; nearshield, with a shield.
//   ways    the run's calls for a way down, one test each from the place put back, the reflexes off: mc.goTo({x:862,z:772})
//           (on the lava sea), mc.digDown(37) (from the ledge), mc.pillar(-10) (from the nub (856, 48, 780) the run stood on
//           then), mc.boatDown({toward:{x:864,z:755},maxDistance:10}); and goTo back up the spit the way it came, (852, 53,
//           788). Each call's words and time in a PERCH12I_WAY line (2 reps at most).
// The reflexes on half a second before the enderman is summoned (the run's were on).
// Fire resistance on: a fall into the lava is counted (lavaTouches: by movement or push) and the lowest y, not burnt. One
// PERCH12I line a rep. Asserted (PERCH12I_ASSERT=1, off by default): no fall. Needs a running server (MC_SERVER=8, lockrun).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { boatDown } from "./boatDrop";
import { digDown } from "./descend";
import { forgetLavaEscapes } from "./lavaEscape";
import { lavaGuardOf } from "./lavaGuard";
import { goTo, stopNavigation } from "./nav";
import { VANILLA, setPerception } from "./perception";
import { pillar } from "./pillar";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { countLavaTouches } from "./testing/lavaTouches";
import { laySite, patchSite, readSite } from "./testing/siteFixture";

const ONLY = (process.env.PERCH12I ?? "bare,shield").split(",").filter(Boolean);
const REPS = Number(process.env.PERCH12I_REPS ?? 4);
const TREE = process.env.PERCH12I_TREE ?? "fix";
const CHECK = process.env.PERCH12I_ASSERT === "1";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const SITE = readSite("12i-z11g-perch");
const K = SITE.kept;
const AREA = `x=${K.x0 - 8},y=${K.y0},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 16}`;
/** The blow's stand (the hurt's "at"), the run's facing west (yaw 90 in the game's degrees). */
const STAND = { x: 855.4, y: 50, z: 781.5 };
/** Where the run's enderman struck from: the step's top, one up, south. */
const STEP_TOP = { x: 855.5, y: 51, z: 782.7 };
/** Up the spit, 5.5 off: one that walks at the bot. */
const SPIT = { x: 855.5, y: 54, z: 786.5 };
/** The ways' starts: the ledge's middle (goTo, digDown, boatDown), the nub the run stood on for the pillar. */
const LEDGE = { x: 856.5, y: 50, z: 781.5 };
const NUB = { x: 856.5, y: 49, z: 780.5 };
const BACK = { x: 852, y: 53, z: 788 };
let laid = false;

/** z11g-s8's kit at the blow (its state line): the armour, a stone sword in hand, the pearls, its blocks and food, two boats. */
const KIT: Array<[string, number]> = [
  ["stone_sword", 1], ["netherrack", 29], ["cooked_mutton", 19], ["cooked_porkchop", 9], ["ender_pearl", 4], ["oak_boat", 2], ["iron_pickaxe", 1], ["wooden_pickaxe", 1], ["water_bucket", 1], ["bucket", 1], ["crafting_table", 1], ["oak_planks", 2], ["warped_nylium", 4], ["iron_helmet", 1]
];

before(async () => {
  arena = await openArena("PerchRimBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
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

/** The place as the run met it: laid once whole, then put back cell by cell; the bot over the tip. */
async function placeBack(): Promise<number[]> {
  const bot = arena.bot;
  await nether(`tp {bot} ${LEDGE.x} ${LEDGE.y + 12} ${LEDGE.z} 0 0`);
  await eventually(() => bot.game?.dimension?.includes("nether") === true && bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) !== null && bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) !== null, "the box seen", 30000);
  if (!laid) {
    await laySite(nether, SITE);
    laid = true;
    await sleep(2500);
  }
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  return patchSite(nether, SITE, (p) => bot.blockAt(p));
}

/** The bot at `at` facing west (the run's yaw 90), the run's kit (a shield in the off hand with `shield`), healed. */
async function atStart(at: { x: number; y: number; z: number }, shield: boolean): Promise<void> {
  const bot = arena.bot;
  await nether(`tp {bot} ${at.x} ${at.y} ${at.z} 90 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - at.x) < 0.05 && Math.abs(bot.entity.position.z - at.z) < 0.05, "at the start", 10000);
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  if (shield) await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of KIT) await h.give(item, n);
  if (shield) await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:fire_resistance 600 0 true");
  await eventually(() => bot.health >= 19.9, "health", 5000).catch(() => undefined);
  forgetLavaEscapes(bot);
  // No item of an earlier rep lying about (a pearl thrown or dropped there: the gather reflex would walk for it).
  await nether(`kill @e[type=minecraft:item,${AREA}]`);
  await sleep(500);
}

/** The bot's UUID as the game's int array (angry_at). */
function uuidInts(uuid: string): string {
  const hex = uuid.replace(/-/g, "");
  const ints = [0, 1, 2, 3].map((i) => {
    const v = parseInt(hex.slice(i * 8, i * 8 + 8), 16);
    return v > 0x7fffffff ? v - 0x100000000 : v;
  });
  return `[I;${ints.join(",")}]`;
}

/** The game's anger flag of an enderman (the client's "creepy"), as gaze.ts reads it. */
function creepy(e: Entity): boolean {
  const keys = (arena.bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] } | undefined>).enderman?.metadataKeys;
  const i = keys ? keys.indexOf("creepy") : -1;
  return i >= 0 && (e.metadata as unknown[] | undefined)?.[i] === true;
}

/** An enderman angry at the bot by the game's own anger (angry_at the bot, not a blow of its), its AI on. */
async function angryEnderman(at: { x: number; y: number; z: number }): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === "enderman").map((e) => e.id));
  const uuid = (bot.player as unknown as { uuid: string }).uuid;
  const out = await nether(`summon minecraft:enderman ${at.x} ${at.y} ${at.z} {PersistenceRequired:1b,Tags:["perch12i"],angry_at:${uuidInts(uuid)},AngerTime:1200}`);
  assert.match(out, /Summoned/, out);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === "enderman" && !before.has(e.id) && e.position)), "the enderman at the client", 10000);
  return found!;
}

interface Rep {
  fell: boolean;
  touches: string[];
  lowest: number;
}

async function measure(name: string, n: number, ms: number, run: () => Promise<string>, patched: number[]): Promise<Rep> {
  const bot = arena.bot;
  const touches: string[] = [];
  const counter = countLavaTouches(bot, (line) => {
    if (line.startsWith("LAVA_TOUCH ")) touches.push(line.slice(11, 200));
  });
  const reactions: string[] = [];
  const ends: string[] = [];
  const onReaction = (d: { name: string; why?: string }): void => void reactions.push(`${(Date.now() - t0) / 1000}s ${d.name}: ${String(d.why ?? "").slice(0, 110)}`);
  const onEnd = (d: { name: string; outcome?: string }): void => void ends.push(`${d.name}: ${String(d.outcome ?? "").slice(0, 200)}`);
  const hurts: string[] = [];
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < lastHealth - 0.01) hurts.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${lastHealth.toFixed(1)}->${bot.health.toFixed(1)} at ${bot.entity.position.x.toFixed(1)},${bot.entity.position.y.toFixed(1)},${bot.entity.position.z.toFixed(1)}${bot.usingHeldItem ? " (shield up)" : ""}`);
    lastHealth = bot.health;
  };
  bot.on("reaction_start" as never, onReaction as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  const deaths0 = deaths;
  let lowest = bot.entity.position.y;
  // The body's track from the first hurt on (y/z and g on the ground, the keys the physics has), 16 ticks; the guard's lines.
  const track: string[] = [];
  const guardSaid: string[] = [];
  const onGuard = (w: string): void => void guardSaid.push(String(w).slice(0, 170));
  bot.on("lava_guard" as never, onGuard as never);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    lowest = Math.min(lowest, bot.entity.position.y);
    if (hurts.length > 0 && track.length < 16) {
      const p = bot.entity.position;
      // The keys the physics moves by (the lava guard's when it holds the steering's back), else the steering's.
      const real = lavaGuardOf(bot)?.real() ?? bot.controlState;
      const keys = (["forward", "back", "left", "right", "jump", "sneak"] as const).filter((c) => real[c]).map((c) => (c === "sneak" ? "c" : c[0])).join("");
      track.push(`${p.x.toFixed(2)}/${p.y.toFixed(2)}/${p.z.toFixed(2)}${bot.entity.onGround ? "g" : ""}${keys ? `:${keys}` : ""}`);
    }
  };
  bot.on("physicsTick", onTick);
  const t0 = Date.now();
  let said = "";
  try {
    said = await Promise.race([run(), sleep(ms).then(() => "")]);
    await sleep(1500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("lava_guard" as never, onGuard as never);
    await quiet();
    counter.stop();
    bot.removeListener("reaction_start" as never, onReaction as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
  }
  const died = deaths > deaths0;
  const c = counter.counts();
  const end = bot.entity.position.clone();
  const fell = lowest < 45 || c.push + c.movement > 0;
  console.log(`PERCH12I ${TREE} ${name} ${n}: ${fell ? "FELL" : "held"}${died ? " DIED" : ""}; lowest ${lowest.toFixed(1)}; lava movement=${c.movement} push=${c.push}; end ${end.x.toFixed(2)},${end.y.toFixed(2)},${end.z.toFixed(2)}; hurts ${hurts.join(" | ") || "none"}; reactions ${reactions.join(" | ") || "none"}; ends ${ends.join(" | ") || "none"}; ${said}; track ${track.join(" ") || "none"}; guard ${guardSaid.join(" | ") || "none"}; patched ${JSON.stringify(patched)}`);
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  return { fell, touches, lowest };
}

const blowCase = (name: "bare" | "shield" | "near" | "nearshield"): void => {
  const near = name.startsWith("near");
  const shield = name.endsWith("shield");
  for (let n = 1; n <= REPS; n++) {
    test(`perch rim ${name} ${n}: an enderman angry at the bot (the game's anger) ${near ? "comes down the spit at it" : "on the step's top beside it"}, ${shield ? "a shield in the off hand" : "no shield"}: not over the rim into the lava`, { skip: !ONLY.includes(name), timeout: 300_000 }, async () => {
      const patched = await placeBack();
      await atStart(STAND, shield);
      const r = await measure(name, n, 17000, async () => {
        // The reflexes on first (the run's were), then the enderman.
        arena.body.reflexes.start();
        await sleep(500);
        const e = await angryEnderman(near ? SPIT : STEP_TOP);
        const t = Date.now();
        await eventually(() => !!arena.bot.entities[e.id] && creepy(arena.bot.entities[e.id]), "angry at the client", 3000).catch(() => undefined);
        const angry = arena.bot.entities[e.id] ? creepy(arena.bot.entities[e.id]) : false;
        const seen = Date.now() - t;
        await sleep(12000);
        return `angry flag ${angry ? `seen ${seen} ms after the summon` : "never seen"}`;
      }, patched);
      if (CHECK) assert.equal(r.fell, false, r.touches.join(" | "));
    });
  }
};
blowCase("bare");
blowCase("shield");
blowCase("near");
blowCase("nearshield");

/** A call's words: its result in short, or its error's code and words, and its time. */
async function said(what: string, call: () => Promise<unknown>): Promise<string> {
  const t = Date.now();
  try {
    const r = await call();
    return `${what}: ok in ${((Date.now() - t) / 1000).toFixed(1)} s: ${JSON.stringify(r).slice(0, 220)}`;
  } catch (error) {
    const err = error as { code?: string; message?: string };
    return `${what}: ${err.code ?? "error"} in ${((Date.now() - t) / 1000).toFixed(1)} s: ${String(err.message ?? error).slice(0, 400)}`;
  }
}

/** The run's ways down, each from the place put back and the bot at its start: where it starts, what it is, the call. */
const WAYS: Array<{ name: string; at: { x: number; y: number; z: number }; call: (ctx: ReturnType<Arena["body"]["context"]>) => Promise<unknown> }> = [
  { name: "goTo(862,772)", at: LEDGE, call: (ctx) => goTo(ctx, { x: 862, z: 772 }, { range: 3, timeoutMs: 22000 }) },
  { name: "digDown(37)", at: LEDGE, call: (ctx) => digDown(ctx, 37, { maxSteps: 30 }) },
  { name: "pillar(-10) from the nub", at: NUB, call: (ctx) => pillar(ctx, -10) },
  { name: "boatDown", at: LEDGE, call: (ctx) => boatDown(ctx, { toward: { x: 864, z: 755 }, maxDistance: 10 }) },
  { name: "goTo back up the spit (852, 53, 788)", at: LEDGE, call: (ctx) => goTo(ctx, BACK, { range: 1, timeoutMs: 30000 }) }
];

for (let n = 1; n <= Math.min(REPS, 2); n++) {
  for (const way of WAYS) {
    test(`perch ways ${n}: ${way.name} from the run's place (the reflexes off), its words`, { skip: !ONLY.includes("ways"), timeout: 200_000 }, async () => {
      const bot = arena.bot;
      const patched = await placeBack();
      let start = "";
      try {
        await atStart(way.at, false);
      } catch (error) {
        start = ` (not at the start: ${String(error).slice(0, 80)}; at ${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)},${bot.entity.position.z.toFixed(2)} ground ${bot.entity.onGround})`;
      }
      const line = await said(way.name, () => way.call(arena.body.context()));
      const at = bot.entity.position;
      console.log(`PERCH12I_WAY ${TREE} ${n}: ${line}${start}; end ${at.x.toFixed(1)},${at.y.toFixed(1)},${at.z.toFixed(1)}; patched ${JSON.stringify(patched)}`);
      await quiet();
    });
  }
}
