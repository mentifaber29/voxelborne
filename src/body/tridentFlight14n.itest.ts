// Server test of round 14n (docs/phases/14n.md): z14a-s1's death (2026-11-30, the line d64ef2a1, server 1, 37.1 min, "EvalBot
// was impaled by Drowned" at (-6073, 68, 9459)), built on a field of grass in the sky (no fixture: the run's world was not
// kept). At night in full iron with a shield and an iron sword, health 10, the bar at 16, three zombies where the trace's
// hurts had them at the low-health flight's start (-17.5 s: one at hand 1.1 off north, two 3.6 and 4 off east), and a
// drowned with a trident 16 off west on the land (where its first trident of the flight came from, 1.7 s later: 14 off,
// the bot 5 into its first leg). The field is 129 by 129 (barriers round it) so that the flights' legs end in the open, not
// at a wall. Vanilla perception, the reflexes on, no program; each rep a fresh night (no flight of the rep before counted
// for go_below, no failed flight from the kin kept). 45 s a rep (TRIDENT14N_MS).
// Arms in turn (TRIDENT14N_ARMS, "line,fix": tridentSight.ts's knob off and on; TRIDENT14N_REPS of each, 4). Recorded per
// rep: alive, the lowest health, the tridents and the zombies' blows that struck (each with its reaction and the shield),
// the reactions with the drowned's distance and sight at their start and end, a track every 2 s. Asserted (MEASURE=1:
// nothing): no fix rep dead.
// Run with: npx tsx tools/coordinator/lockrun.ts 7 "14n drill" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/tridentFlight14n.itest.ts
import assert from "node:assert/strict";
import { after, before, test, type TestContext } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { forgetCaution } from "./caution";
import { inventoryCount } from "./items";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { shieldInOffHand } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { noteNightFlights } from "./nightBelow";
import { setTridentArm } from "./tridentSight";
import { summonArmed } from "./testing/spawnHand";

const MEASURE = !!process.env.MEASURE;
const REPS = Number(process.env.TRIDENT14N_REPS ?? 4);
const CASE_MS = Number(process.env.TRIDENT14N_MS ?? 45_000);
/** line: tridentSight.ts's knob off; fix: on. */
type Arm = "line" | "fix";
const ARMS = (process.env.TRIDENT14N_ARMS ?? "line,fix").split(",").map((a) => a.trim()).filter((a): a is Arm => a === "line" || a === "fix");
/** The drowned's place west of the bot (TRIDENT14N_DROWNED "x,z", local; default the run's 16 off west). */
const DROWNED = (process.env.TRIDENT14N_DROWNED ?? "-16,2").split(",").map(Number) as [number, number];

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The field's origin (the grass's top at N.y - 1): x and z -FIELD..FIELD. */
const N = { x: -7400, y: 150, z: 7400 };
const FIELD = 64;
const HIGH = 8;
const nat = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({ x: N.x + x, y: N.y + y, z: N.z + z });
const r1 = (v: number): number => Math.round(v * 10) / 10;
const AREA = (() => {
  const a = nat(-FIELD - 1, -6, -FIELD - 1);
  return `x=${a.x},y=${a.y},z=${a.z},dx=${2 * FIELD + 2},dy=${HIGH + 8},dz=${2 * FIELD + 2}`;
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

let laid = false;
/** Grass on dirt over stone, barriers round it; laid whole once, then the air over it and its top again each rep (a pillar, a wall gone). */
async function field(): Promise<void> {
  const F = FIELD + 1;
  if (!laid) {
    const a = nat(-F, -6, -F);
    const b = nat(F, HIGH + 2, F);
    await h.run(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
  }
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  for (let z0 = -F; z0 <= F; z0 += 8) await fillSite(nat(-F + 1, 0, z0), nat(F - 1, HIGH + 2, Math.min(F, z0 + 7)), "minecraft:air");
  if (!laid) {
    for (let z0 = -F; z0 <= F; z0 += 16) await fillSite(nat(-F, -6, z0), nat(F, -6, Math.min(F, z0 + 15)), "minecraft:stone");
    for (let z0 = -FIELD; z0 <= FIELD; z0 += 8) await fillSite(nat(-FIELD, -5, z0), nat(FIELD, -2, Math.min(FIELD, z0 + 7)), "minecraft:dirt");
    for (const [lo, hi] of [
      [nat(-F, -5, -F), nat(-F, HIGH, F)],
      [nat(F, -5, -F), nat(F, HIGH, F)],
      [nat(-F, -5, -F), nat(F, HIGH, -F)],
      [nat(-F, -5, F), nat(F, HIGH, F)]
    ]) await fillSite(lo, hi, "minecraft:barrier");
  }
  for (let z0 = -FIELD; z0 <= FIELD; z0 += 16) await fillSite(nat(-FIELD, -1, z0), nat(FIELD, -1, Math.min(FIELD, z0 + 15)), "minecraft:grass_block");
  laid = true;
}

async function clearField(): Promise<void> {
  const F = FIELD + 1;
  const a = nat(-F, -6, -F);
  const b = nat(F, HIGH + 2, F);
  await h.run(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  for (let z0 = -F; z0 <= F; z0 += 8) await fillSite(nat(-F, -6, z0), nat(F, HIGH + 2, Math.min(F, z0 + 7)), "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
}

before(async () => {
  arena = await openArena("Trident14nBot");
  await arena.cmd("difficulty easy");
  await arena.cmd("tick unfreeze");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  setTridentArm(true);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await clearField().catch(() => undefined);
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
  await sleep(500);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity) delete bot.entities[e.id];
}

function worn(item: string, usesLeft: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** z14a-s1's kit at -29 s (its observation), worn as worn; the iron sword in the hand. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory");
  await arena.cmd(`item replace entity {bot} armor.head with ${worn("iron_helmet", 154)}`);
  await arena.cmd(`item replace entity {bot} armor.chest with ${worn("iron_chestplate", 229)}`);
  await arena.cmd(`item replace entity {bot} armor.legs with ${worn("iron_leggings", 214)}`);
  await arena.cmd(`item replace entity {bot} armor.feet with ${worn("iron_boots", 184)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 312)}`);
  await arena.cmd(`give {bot} ${worn("iron_sword", 205)}`);
  await arena.cmd(`give {bot} ${worn("stone_sword", 103)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 113)}`);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 106)}`);
  const items: Array<[string, number]> = [["cobblestone", 64], ["andesite", 52], ["spruce_planks", 28], ["sweet_berries", 24], ["birch_log", 16], ["coal", 16], ["cooked_beef", 11], ["gravel", 10], ["cooked_chicken", 5], ["spruce_door", 3], ["shield", 3], ["crafting_table", 1], ["furnace", 1], ["water_bucket", 1], ["spruce_boat", 1], ["flint_and_steel", 1]];
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "cooked_beef") === 11 && inventoryCount(bot, "water_bucket") === 1, "z14a-s1's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand");
}

/** The hunger bar to `food` or a little less (no regeneration under 18), then the health to `to` (magic, from full). */
async function lowAt(to: number, food: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => arena.bot.health >= 20, "full health", 8000).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => arena.bot.food <= food, `food ${food}`, 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (to < 20) await arena.cmd(`damage {bot} ${Math.max(0.5, Math.round((arena.bot.health - to) * 2) / 2)} minecraft:magic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`, 5000);
}

async function summonAt(type: string, x: number, z: number, nbt: string): Promise<void> {
  const p = nat(x, 0, z);
  const out = await summonArmed(h.run, `summon minecraft:${type} ${p.x + 0.5} ${p.y} ${p.z + 0.5} ${nbt}`);
  assert.match(out, /Summoned/, out);
}

const PLAIN = `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["t14n"]}`;
const THROWER = `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["t14n"],equipment:{mainhand:{id:"minecraft:trident",count:1}}}`;
/**
 * The three zombies at the flight's start, local to the cell's corner (the bot at its centre): the one whose blow began the
 * run's flight 1.1 off north, the other two east and south-east (the trace's hurts at -17.6 to -18.8 s) a little further,
 * as the run's tick read them: one at hand, the low-health flight ("health 10/20 with zombie 1.1 blocks away"), not the
 * crowd's (TRIDENT14N_CROWD=1: all three at hand, the crowd's flight).
 */
const ZOMBIES: Array<[number, number]> = process.env.TRIDENT14N_CROWD === "1" ? [[-0.8, -1.6], [0.5, 1.0], [1.6, 0.9]] : [[0.2, -0.6], [3.5, 2.5], [4.5, 0.5]];

const living = (name: string): Array<{ id: number; position: Vec3 }> => Object.values(arena.bot.entities).filter((e) => e.name === name && e.position && e.isValid !== false && e.position.distanceTo(new Vec3(N.x, N.y, N.z)) <= 2 * FIELD) as Array<{ id: number; position: Vec3 }>;

async function scene(): Promise<void> {
  const bot = arena.bot;
  await quiet();
  await field();
  await arena.cmd("weather clear");
  const start = nat(0, 0, 0);
  await h.run(`tp ${bot.username} ${start.x + 0.5} ${start.y} ${start.z + 0.5} -90 0`);
  await eventually(() => !!bot.blockAt(new Vec3(N.x - FIELD, N.y - 1, N.z + FIELD)) && !!bot.blockAt(new Vec3(N.x + FIELD, N.y - 1, N.z - FIELD)), "the field's chunks at the client", 30000);
  await eventually(() => Math.abs(bot.entity.position.x - (start.x + 0.5)) < 0.3 && Math.abs(bot.entity.position.y - start.y) < 0.1 && bot.entity.onGround, "the bot on the field", 15000);
  await eventually(() => h.nameAt(nat(0, -1, 0)) === "grass_block" && h.nameAt(nat(-60, -1, 60)) === "grass_block" && h.nameAt(nat(60, -1, -60)) === "grass_block", "the field at the client", 15000);
  await arena.cmd("effect clear {bot}");
  await kit();
  await lowAt(10, 16);
  // The set-up's loss out of the 5 s the fast-loss read looks back over (reflexes.ts FAST_LOSS_MS): no break-off for it.
  await sleep(5500);
  await arena.cmd("time set 18000");
  await eventually(() => Math.abs((bot.time.timeOfDay % 24000) - 18000) < 300, "midnight at the client", 5000);
  // Untouchable while they come in (a blow before the reflexes run is no measurement).
  await arena.cmd("effect give {bot} minecraft:resistance 10 255 true");
  for (const [x, z] of ZOMBIES) await summonAt("zombie", x, z, PLAIN);
  await summonAt("drowned", DROWNED[0], DROWNED[1], THROWER);
  await eventually(() => living("zombie").length >= 3 && living("drowned").length >= 1, "the mobs at the client", 8000);
  await sleep(1000);
  await arena.cmd("effect clear {bot} minecraft:resistance");
  await eventually(() => !Object.keys(bot.entity.effects ?? {}).length, "the resistance off at the client", 3000).catch(() => undefined);
  forgetCaution(bot);
  setPerception(bot, VANILLA);
  // Each rep a fresh night: no flight of the reps before counted (nightBelow.ts: go_below after 3 in 3 min), no failed flight
  // from the kin remembered (kinStand.ts), no cut or quiet carried over.
  noteNightFlights(bot, []);
  Object.assign(arena.body.reflexes as unknown as Record<string, unknown>, { kinFlightFailedAt: null, kinBlows: [], fleeQuietUntil: 0, stoodCut: null, cutFlight: null, cutFlightNext: null, standCarry: null });
}

interface Rep {
  arm: Arm;
  alive: boolean;
  lowest: number;
  end: number;
  tridents: number;
  tridentLoss: number;
  blows: number;
  blowLoss: number;
  lines: string[];
}

async function caseRep(arm: Arm): Promise<Rep> {
  const bot = arena.bot;
  setTridentArm(arm === "fix");
  await scene();
  const drowned = living("drowned")[0];
  const t0 = Date.now();
  const stamp = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const lines: string[] = [];
  let died = false;
  let lowest = bot.health;
  let tridents = 0;
  let tridentLoss = 0;
  let blows = 0;
  let blowLoss = 0;
  let reaction: string | null = null;
  const gap = (): number | null => {
    const d = bot.entities[drowned.id];
    return d?.position ? r1(d.position.distanceTo(bot.entity.position)) : null;
  };
  /** Whether the drowned's eyes see the bot's (a ray between them through no block). */
  const sees = (): boolean => {
    const d = bot.entities[drowned.id];
    if (!d?.position) return false;
    const from = d.position.offset(0, 1.95 * 0.85, 0);
    const to = bot.entity.position.offset(0, 1.62, 0);
    const dist = to.distanceTo(from);
    if (dist < 0.5) return true;
    return !bot.world.raycast(from, to.minus(from).normalize(), dist);
  };
  const nearestZombie = (): number | null => {
    const z = living("zombie").map((e) => e.position.distanceTo(bot.entity.position));
    return z.length ? r1(Math.min(...z)) : null;
  };
  const at = (): string => {
    const p = bot.entity.position;
    return `(${r1(p.x - N.x)}, ${r1(p.y - N.y)}, ${r1(p.z - N.z)})`;
  };
  const onStart = (d: { name: string; why: string }): void => {
    reaction = d.name;
    lines.push(`${stamp()} start ${d.name}: ${String(d.why).slice(0, 140)} [h ${bot.health.toFixed(1)}, drowned ${gap()}${sees() ? " seeing" : ""}, zombie ${nearestZombie()}, at ${at()}]`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    reaction = null;
    lines.push(`${stamp()} end ${d.name}: ${String(d.outcome).slice(0, 360)} [h ${bot.health.toFixed(1)}, drowned ${gap()}${sees() ? " seeing" : ""}, zombie ${nearestZombie()}, at ${at()}]`);
  };
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId: number; sourceDirectId: number }): void => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const by = bot.entities[p.sourceCauseId - 1]?.name ?? "?";
    const before = bot.health;
    const held = bot.heldItem?.name ?? "";
    const shield = !shieldInOffHand(bot) ? "none" : bot.usingHeldItem && !/(beef|chicken|berries|bread|porkchop)/.test(held) ? "up" : "down";
    const during = reaction;
    const where = at();
    const g = gap();
    setTimeout(() => {
      const lost = r1(before - bot.health);
      if (type === "trident") {
        tridents += 1;
        tridentLoss += lost;
      } else if (by === "zombie") {
        blows += 1;
        blowLoss += lost;
      }
      lines.push(`${stamp()} hurt ${type} by ${by} -${lost} to ${r1(bot.health)} (${during ?? "no reaction"}, shield ${shield}, drowned ${g}, at ${where})`);
    }, 150);
  };
  const onDeath = (): void => {
    died = true;
    lines.push(`${stamp()} DIED`);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot._client.on("damage_event", onDamage);
  bot.once("death", onDeath);
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    let lastSay = 0;
    while (Date.now() - t0 < CASE_MS && !died) {
      lowest = Math.min(lowest, bot.health);
      if (Date.now() - lastSay >= 2000) {
        lastSay = Date.now();
        lines.push(`${stamp()} at ${at()} h ${bot.health.toFixed(1)} f ${bot.food}, drowned ${gap()}${sees() ? " seeing" : " unseen"}, zombie ${nearestZombie()}${arena.body.reflexes.reacting ? `, ${arena.body.reflexes.reacting}` : ""}`);
      }
      await sleep(50);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  await sleep(300);
  // The flights' own words whole (the trace's reaction_end keeps 200 characters of them).
  for (const e of arena.body.events.since(cursor)) if (e.type === "reflex" && /^flee/.test(e.name)) lines.push(`  words ${e.name}: ${e.detail}`);
  return { arm, alive: !died, lowest: died ? 0 : r1(lowest), end: died ? 0 : r1(bot.health), tridents, tridentLoss: r1(tridentLoss), blows, blowLoss: r1(blowLoss), lines };
}

function summary(t: TestContext, reps: Rep[]): void {
  for (const arm of ARMS) {
    const of = reps.filter((r) => r.arm === arm);
    if (!of.length) continue;
    t.diagnostic(`TRIDENT14N SUMMARY ${arm}: dead ${of.filter((r) => !r.alive).length}/${of.length}, lowest ${of.map((r) => r.lowest).join(", ")}, tridents ${of.map((r) => `${r.tridents} (-${r.tridentLoss})`).join(", ")}, zombie blows ${of.map((r) => `${r.blows} (-${r.blowLoss})`).join(", ")}`);
  }
}

test("z14a-s1: at night, health 10, three zombies at hand and a trident drowned 16 off west on land", async (t) => {
  const reps: Rep[] = [];
  for (let i = 0; i < REPS; i++) {
    for (const arm of ARMS) {
      const r = await caseRep(arm);
      reps.push(r);
      t.diagnostic(`TRIDENT14N ${arm} rep ${i + 1}: ${r.alive ? `alive at ${r.end}` : "DEAD"}, lowest ${r.lowest}, tridents ${r.tridents} (-${r.tridentLoss}), zombie blows ${r.blows} (-${r.blowLoss})`);
      for (const line of r.lines) t.diagnostic(`  ${arm} ${i + 1} | ${line}`);
    }
  }
  summary(t, reps);
  if (!MEASURE) for (const r of reps.filter((x) => x.arm === "fix")) assert.ok(r.alive, `fix rep dead: ${r.lines.filter((l) => / start | end |DIED/.test(l)).join(" | ")}`);
});
