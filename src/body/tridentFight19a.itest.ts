// Server drill of round 19a (docs/phases/19a.md), the owner's word of 2026-12-03 (translated): "With gear: measure whether
// the direct melee under water works: swim to it as fast as possible and strike it with the sword like a zombie; always
// swim to it under water." A river built in the sky as z19f-s7's (its water 31 wide and 16 deep, its top cell at the
// banks' height; grass banks 15 wide each side, barriers round it all), by day. The bot at the surface 8 from the west
// bank in the full kit (iron helmet, chestplate, leggings and boots, a shield in the off hand, an iron sword held), health
// 20, food 20, its program a goTo across to the east bank (z19f-s7's crossing); a drowned with a trident 12 down and 12
// across from it (z19f-s7's thrower, 18 off), 5 to the south. Vanilla perception, the reflexes on.
// Arms in turn (TRIDENT19A_FIGHT_ARMS, "flight,fight"): waterThreats.ts tridentDodgeKnobs.fight off (the line's flight,
// 6d: away from drowned always) and on (swum at and struck); the other 19a knobs on in both (they change nothing with the
// full kit but the reach). TRIDENT19A_FIGHT_REPS of each (6), 45 s a rep (TRIDENT19A_FIGHT_MS).
// One TRIDENT19A-FIGHT line a rep: alive or DEAD, the drowned killed (and when), the health lost all told (the hurts
// summed) and the lowest, the tridents that struck and their loss, the shield's blocks, the end (on land, in the water,
// across), the reactions. Nothing asserted but the run itself: a measurement for the owner.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 "19a fight" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tridentFight19a.itest.ts
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { holdsWater } from "./breathing";
import { forgetCaution } from "./caution";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { setTridentDodgeArm, tridentDodgeKnobs } from "./waterThreats";
import { summonArmed } from "./testing/spawnHand";

const REPS = Number(process.env.TRIDENT19A_FIGHT_REPS ?? 6);
const CASE_MS = Number(process.env.TRIDENT19A_FIGHT_MS ?? 45_000);
type Arm = "flight" | "fight";
const ARMS = (process.env.TRIDENT19A_FIGHT_ARMS ?? "flight,fight").split(",").map((a) => a.trim()).filter((a): a is Arm => a === "flight" || a === "fight");

let arena: Arena;
const h = arenaHelpers(() => arena);
/** The river's origin: its water's top cell at N.y - 1, the banks' grass top at N.y - 1 too (the feet at N.y). */
const N = { x: 14000, y: 190, z: -14000 };
const WATER = 15;
const BANK = 30;
const LONG = 24;
const DEEP = 16;
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const r1 = (v: number): number => Math.round(v * 10) / 10;
const AREA = (() => {
  const a = nat(-BANK - 1, -DEEP - 3, -LONG - 1);
  return `x=${a.x},y=${a.y},z=${a.z},dx=${2 * BANK + 2},dy=${DEEP + 16},dz=${2 * LONG + 2}`;
})();

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

let forced = false;
/** The river laid afresh each rep (a block the bot set, a wall): stone under it all, the banks' dirt and grass, the water, barriers round. */
async function river(): Promise<void> {
  if (!forced) {
    const a = nat(-BANK - 1, 0, -LONG - 1);
    const b = nat(BANK + 1, 0, LONG + 1);
    await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
    forced = true;
  }
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  for (let z0 = -LONG - 1; z0 <= LONG + 1; z0 += 4) {
    const z1 = Math.min(LONG + 1, z0 + 3);
    await fillSite(nat(-BANK - 1, -DEEP - 2, z0), nat(BANK + 1, 10, z1), "minecraft:air");
    await fillSite(nat(-BANK - 1, -DEEP - 2, z0), nat(BANK + 1, -DEEP - 2, z1), "minecraft:stone");
    await fillSite(nat(-BANK, -DEEP - 1, z0), nat(BANK, -2, z1), "minecraft:dirt");
    await fillSite(nat(-BANK, -1, z0), nat(BANK, -1, z1), "minecraft:grass_block");
    await fillSite(nat(-WATER, -DEEP, Math.max(z0, -LONG)), nat(WATER, -1, Math.min(z1, LONG)), "minecraft:water");
  }
  for (const [lo, hi] of [
    [nat(-BANK - 1, -DEEP - 1, -LONG - 1), nat(-BANK - 1, 8, LONG + 1)],
    [nat(BANK + 1, -DEEP - 1, -LONG - 1), nat(BANK + 1, 8, LONG + 1)],
    [nat(-BANK - 1, -DEEP - 1, -LONG - 1), nat(BANK + 1, 8, -LONG - 1)],
    [nat(-BANK - 1, -DEEP - 1, LONG + 1), nat(BANK + 1, 8, LONG + 1)]
  ]) await fillSite(lo, hi, "minecraft:barrier");
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
}

before(async () => {
  arena = await openArena("Fight19aBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("tick unfreeze");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  tridentDodgeKnobs.fight = false;
  setTridentDodgeArm(true);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  for (let z0 = -LONG - 1; z0 <= LONG + 1; z0 += 4) await fillSite(nat(-BANK - 1, -DEEP - 2, z0), nat(BANK + 1, 10, Math.min(LONG + 1, z0 + 3)), "minecraft:air").catch(() => undefined);
  const a = nat(-BANK - 1, 0, -LONG - 1);
  const b = nat(BANK + 1, 0, LONG + 1);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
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
  await sleep(300);
}

/** The full kit: iron all over, a shield in the off hand, an iron sword held; doors, blocks and cooked food as a run carries them. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  for (const [item, n] of [["iron_sword", 1], ["stone_pickaxe", 1], ["cobblestone", 64], ["oak_planks", 32], ["cooked_beef", 16], ["oak_door", 3]] as Array<[string, number]>) await h.give(item, n);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "iron_sword") === 1 && inventoryCount(bot, "cooked_beef") === 16, "the full kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand");
}

const THROWER = `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["t19af"],equipment:{mainhand:{id:"minecraft:trident",count:1}}}`;
/** The bot at the surface 8 from the west bank; the thrower 12 down, 12 east and 5 south of it (z19f-s7's 18 off). */
const BOT = { x: -7, z: 0 };
const DROWNED = { x: 5, y: -13, z: 5 };
/** Across to the east bank. */
const CROSSING = (): string => {
  const to = nat(BANK - 8, 0, 0);
  return `await mc.goTo({x:${to.x},y:${to.y},z:${to.z}},{timeoutMs:60000});\nreturn mc.observe().position;`;
};

interface Rep {
  arm: Arm;
  alive: boolean;
  killed: number | null;
  lost: number;
  lowest: number;
  tridents: number;
  tridentLoss: number;
  blocked: number;
  end: string;
  lines: string[];
}

async function rep(arm: Arm): Promise<Rep> {
  const bot = arena.bot;
  setTridentDodgeArm(true);
  tridentDodgeKnobs.fight = arm === "fight";
  await quiet();
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 60 255 true");
  const start = nat(BOT.x, -1, BOT.z);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${N.y + 12} ${start.z + 0.5} -90 0`);
  await river();
  await eventually(() => !!bot.blockAt(new Vec3(N.x - BANK, N.y - 1, N.z + LONG)) && !!bot.blockAt(new Vec3(N.x + BANK, N.y - 1, N.z - LONG)), "the river's chunks at the client", 30000);
  await eventually(() => h.nameAt(nat(0, -1, 0)) === "water" && h.nameAt(nat(-20, -1, 0)) === "grass_block", "the river at the client", 15000);
  await kit();
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await arena.cmd("time set 3500");
  await arena.cmd("weather clear");
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y - 0.7} ${start.z + 0.5} -90 0`);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3, "at the start", 10000);
  await arena.cmd("effect clear {bot} minecraft:slow_falling");
  const d = nat(DROWNED.x, DROWNED.y, DROWNED.z);
  await summonArmed(h.run, `summon minecraft:drowned ${d.x + 0.5} ${d.y} ${d.z + 0.5} ${THROWER}`);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "drowned"), "the drowned at the client", 8000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the effects off at the client", 3000).catch(() => undefined);
  forgetCaution(bot);
  setPerception(bot, VANILLA);
  const drowned = Object.values(bot.entities).find((e) => e.name === "drowned")!;
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = [];
  let died = false;
  let killed: number | null = null;
  let lost = 0;
  let lowest = bot.health;
  let tridents = 0;
  let tridentLoss = 0;
  let blocked = 0;
  let health = bot.health;
  const gap = (): number | null => {
    const e = bot.entities[drowned.id];
    return e?.position ? r1(e.position.distanceTo(bot.entity.position)) : null;
  };
  const wet = (): boolean => holdsWater(bot.blockAt(bot.entity.position.floored())) || holdsWater(bot.blockAt(bot.entity.position.offset(0, 1.62, 0).floored()));
  const at = (): string => {
    const p = bot.entity.position;
    return `(${r1(p.x - N.x)}, ${r1(p.y - N.y)}, ${r1(p.z - N.z)})`;
  };
  const onHealth = (): void => {
    if (bot.health < health) lost += health - bot.health;
    health = bot.health;
  };
  const onStart = (x: { name: string; why: string }): void => void lines.push(`${stamp()} start ${x.name}: ${String(x.why).slice(0, 160)} [h ${bot.health.toFixed(1)}, drowned ${gap()}, at ${at()}${wet() ? " wet" : ""}]`);
  const onEnd = (x: { name: string; outcome: string }): void => void lines.push(`${stamp()} end ${x.name}: ${String(x.outcome).slice(0, 320)} [h ${bot.health.toFixed(1)}, drowned ${gap()}, at ${at()}${wet() ? " wet" : ""}]`);
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const hp = bot.health;
    setTimeout(() => {
      if (type === "trident") {
        tridents += 1;
        tridentLoss += hp - bot.health;
      }
      lines.push(`${stamp()} hurt ${type} -${r1(hp - bot.health)} to ${r1(bot.health)} (${arena.body.reflexes.reacting ?? "no reaction"})`);
    }, 150);
  };
  const onSound = (name: string): void => {
    if (/shield\.block/.test(name)) {
      blocked += 1;
      lines.push(`${stamp()} blocked by the shield`);
    }
  };
  const onEntityDead = (e: { id: number }): void => {
    if (e.id === drowned.id && killed === null) {
      killed = r1((Date.now() - t0) / 1000);
      lines.push(`${stamp()} the drowned died`);
    }
  };
  const onDeath = (): void => {
    died = true;
    lines.push(`${stamp()} DIED`);
  };
  bot.on("health", onHealth);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot._client.on("damage_event", onDamage);
  bot.on("soundEffectHeard" as never, onSound as never);
  bot.on("entityDead" as never, onEntityDead as never);
  bot.once("death", onDeath);
  let running: Promise<unknown> | null = null;
  try {
    arena.body.reflexes.start();
    running = arena.body.runProgram(CROSSING(), { timeoutMs: CASE_MS }).then((r) => lines.push(`${stamp()} program ${r.status}${r.error ? `: ${JSON.stringify(r.error).slice(0, 160)}` : ""}`));
    let lastSay = 0;
    while (Date.now() - t0 < CASE_MS && !died) {
      lowest = Math.min(lowest, bot.health);
      if (Date.now() - lastSay >= 2000) {
        lastSay = Date.now();
        lines.push(`${stamp()} at ${at()}${wet() ? " wet" : ""} h ${bot.health.toFixed(1)}, drowned ${gap()}${arena.body.reflexes.reacting ? `, ${arena.body.reflexes.reacting}` : ""}`);
      }
      await sleep(50);
    }
    arena.body.interrupt("the drill's time is up");
    await Promise.race([running, sleep(5000)]);
  } finally {
    bot.removeListener("health", onHealth);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("soundEffectHeard" as never, onSound as never);
    bot.removeListener("entityDead" as never, onEntityDead as never);
    bot.removeListener("death", onDeath);
    await quiet();
  }
  const p = bot.entity.position;
  const end = died ? "dead" : `${wet() ? "in the water" : "on land"} at ${at()}${p.x - N.x > WATER ? " (across)" : p.x - N.x < -WATER ? " (back)" : ""}, the drowned ${killed !== null ? "dead" : `${gap()} off`}`;
  if (died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  return { arm, alive: !died, killed, lost: r1(lost), lowest: died ? 0 : r1(lowest), tridents, tridentLoss: r1(tridentLoss), blocked, end, lines };
}

function summary(t: TestContext, reps: Rep[]): void {
  for (const arm of ARMS) {
    const of = reps.filter((r) => r.arm === arm);
    if (!of.length) continue;
    t.diagnostic(`TRIDENT19A-FIGHT SUMMARY ${arm}: dead ${of.filter((r) => !r.alive).length}/${of.length}; killed ${of.filter((r) => r.killed !== null).length}/${of.length} at ${of.map((r) => r.killed ?? "-").join(", ")} s; lost ${of.map((r) => r.lost).join(", ")}; lowest ${of.map((r) => r.lowest).join(", ")}; tridents ${of.map((r) => `${r.tridents} (-${r.tridentLoss})`).join(", ")}; blocked ${of.map((r) => r.blocked).join(", ")}; ends: ${of.map((r) => r.end.replace(/ at \(.*?\)/, "")).join(" | ")}`);
  }
}

test("19a: the full kit against a trident drowned in the river, the line's flight against the swim at it", { timeout: 3_600_000 }, async (t) => {
  const reps: Rep[] = [];
  for (let i = 1; i <= REPS; i++) {
    for (const arm of ARMS) {
      const r = await rep(arm);
      reps.push(r);
      t.diagnostic(`TRIDENT19A-FIGHT ${arm} ${i}: ${r.alive ? "alive" : "DEAD"}; killed ${r.killed ?? "no"}; lost ${r.lost}; lowest ${r.lowest}; tridents ${r.tridents} (-${r.tridentLoss}); blocked ${r.blocked}; end ${r.end}`);
      for (const line of r.lines) t.diagnostic(`  ${arm} ${i} | ${line}`);
    }
  }
  summary(t, reps);
});
