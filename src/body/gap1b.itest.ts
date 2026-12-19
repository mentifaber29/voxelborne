// Round gap1b on the server (docs/phases/gap1b.md): tobycm1 run 02 at its own place, the owner's word of 2026-12-13 ("4 blocks
// are quite normally possible, because he places a block before the landing and so takes no damage"). Run 02's flight from a
// zombie at health 9 at night (no armour, a stone sword, the hunger bar at 4; 1 cobblestone and 57 terracotta carried, no clutch
// drop in its plan) stood on the canopy of two oaks (leaves at y 120) and was held at their rim by the lava guard ("at
// 414.35,121.00,-899.73 on the ground: forward would fall 4.0 in a flight, more than it may (3), at 414,117,-900"); the zombie hit
// it there (9 to 6.5), and its blows put it down the 4 all the same (6.5 to 5.5): walls with the zombie in the pit, dead.
// The place: the fixture gap1b-tobycm1-02-rim, read from the run's recording 0.6 s before that flight (replaySite.ts), laid in the
// overworld where it was. The bot where the flight began, facing the zombie 3.1 off on the leaves (the run's "zombie 3.1 blocks
// away"), the skeleton that shot it before held where it stood (no AI: weighed by the flight, no arrow), at night, health 9 and
// the hunger bar at 4 (no regeneration, no sprint), vanilla perception; the reflexes on. Cases:
//  - `block` (run 02's blocks: 1 cobblestone, 30 terracotta): the line (GAP1B off: flightClutchKnobs.on false) against the fix;
//  - `terracotta` (30 terracotta, none of the walk's blocks): the fix only, the walls' block caught with;
//  - `none` (no block to place): the line against the fix, both as today (the flight is not let over the rim);
//  - `mob` (run 02's blocks, a sheep without AI in the landing's cell, where the server takes no block): the fix only, held.
// Measured over GAP1B_WATCH_MS (12 s) from the zombie's summon: the guard's lines, the clutch's report, the falls' hurts
// (damage_event's type), the hits on the canopy, the lowest feet. GAP1B_REPS (default 2) reps of each case and arm; GAP1B_ASSERT
// (default on): the fix with a block comes down with its block placed and no fall's hurt; the line is held at the rim; `none` and
// `mob` are not let over it (`mob`: held, the clutch's reason said).
//   npm run test:file -- src/body/gap1b.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { flightClutchKnobs } from "./clutchDrop";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const REPS = Number(process.env.GAP1B_REPS ?? 2);
const CHECK = process.env.GAP1B_ASSERT !== "0";
const ONLY = (process.env.GAP1B_CASES ?? "block,terracotta,none,mob").split(",").map((s) => s.trim()).filter(Boolean);
const WATCH_MS = Number(process.env.GAP1B_WATCH_MS ?? 12000);
const TAG = "gap1b";

const SITE = readSite("gap1b-tobycm1-02-rim");
const K = SITE.kept;
const AREA = `x=${K.x0 - 16},y=${K.y0 - 8},z=${K.z0 - 16},dx=${K.x1 - K.x0 + 32},dy=${K.y1 - K.y0 + 24},dz=${K.z1 - K.z0 + 32}`;
/** The run's spot where the flight began and the guard held it (its lava_guard line). */
const START = { x: 414.35, y: 121, z: -899.73 };
/** The zombie 3.1 off on the leaves, toward where it hit from (its hurt record: 415.5, 121, -900.9). */
const ZOMBIE_AT = { x: 416.2, y: 121, z: -902.2 };
/** The skeleton that shot it 9.4 s before the death (its hurt record), 11.5 off at the flight's end before. */
const SKELETON_AT = { x: 414.3, y: 121, z: -908.7 };
/** The run's night (its night_watch: time 16099). */
const NIGHT = 16100;
/** The landing's cell (the lava guard's "at 414,117,-900"): a sheep's middle in it for `mob`. */
const SHEEP_AT = { x: 414.5, y: 117, z: -899.5 };
/** The coarse dirt's top under the drop (414, 116, -900). */
const FLOOR_TOP = 117;

let arena: Arena;
const ow = (c: string): Promise<string> => inDim("overworld", c);
const r1 = (v: number): number => Math.round(v * 10) / 10;
const yawToward = (from: { x: number; z: number }, to: { x: number; z: number }): number => (Math.atan2(-(to.x - from.x), to.z - from.z) * 180) / Math.PI;

before(async () => {
  arena = await openArena("Gap1bBot");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("effect give {bot} minecraft:resistance 600 255 true");
  const t0 = Date.now();
  await laySite(ow, SITE);
  console.log(`${TAG}: laid run 02's place in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  flightClutchKnobs.on = true;
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await unloadSite(ow, SITE).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set 1000").catch(() => undefined);
  await arena?.cmd("effect clear {bot}").catch(() => undefined);
  await ow("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The reflexes stopped, the body still, the place as the recording has it, the bot at the flight's start. */
async function ready(): Promise<number[]> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.cmd("effect give {bot} minecraft:resistance 600 255 true");
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  await ow(`tp {bot} ${START.x} ${START.y + 0.5} ${START.z} 0 0`);
  await eventually(() => !!bot.entity && Math.abs(bot.entity.position.x - START.x) < 0.5 && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z0)), "at run 02's place", 30000);
  const set = await patchSite(ow, SITE, (p) => bot.blockAt(p), 3, 1500);
  await ow(`kill @e[type=!minecraft:player,${AREA}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  await ow(`tp {bot} ${START.x} ${START.y} ${START.z} ${r1(yawToward(START, ZOMBIE_AT))} 0`);
  await eventually(() => !!bot.entity && bot.entity.onGround && Math.abs(bot.entity.position.y - START.y) < 0.01 && Math.abs(bot.entity.position.x - START.x) < 0.05, "on the canopy's rim", 8000);
  return set;
}

/** Run 02's kit for the case, its hunger bar (4) and health (9). */
async function kit(name: string): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd("item replace entity {bot} hotbar.0 with minecraft:stone_sword");
  if (name === "block" || name === "mob") await arena.cmd("item replace entity {bot} hotbar.3 with minecraft:cobblestone 1");
  if (name !== "none") await arena.cmd("item replace entity {bot} hotbar.4 with minecraft:terracotta 30");
  await arena.cmd("item replace entity {bot} hotbar.5 with minecraft:crafting_table 1");
  await arena.cmd("item replace entity {bot} inventory.0 with minecraft:oak_log 21");
  await eventually(() => bot.inventory.items().some((i) => i.name === "oak_log"), "the kit");
  bot.setQuickBarSlot(0);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 30 200 true");
  await eventually(() => bot.food <= 4, "the hunger bar at 4", 30000);
  await arena.cmd("effect clear {bot}");
  if (bot.health > 9) await arena.cmd(`damage {bot} ${Math.round((bot.health - 9) * 10) / 10} minecraft:generic`);
  await eventually(() => bot.health <= 9.01, "health 9");
  await sleep(500);
  assert.ok(bot.health <= 9.01 && bot.health >= 8.5, `health stays at 9 (${bot.health}, food ${bot.food})`);
}

interface Seen {
  t: number;
  what: string;
}

const cases: Array<{ name: string; arm: "line" | "fix" }> = [];
for (let rep = 1; rep <= REPS; rep++) {
  if (ONLY.includes("block")) cases.push({ name: "block", arm: "line" }, { name: "block", arm: "fix" });
  if (ONLY.includes("terracotta")) cases.push({ name: "terracotta", arm: "fix" });
  if (ONLY.includes("none")) cases.push({ name: "none", arm: "line" }, { name: "none", arm: "fix" });
  if (ONLY.includes("mob")) cases.push({ name: "mob", arm: "fix" });
}

let n = 0;
for (const c of cases) {
  const rep = ++n;
  test(`gap1b ${rep} ${c.name} (${c.arm}): the flight from the zombie at run 02's drop of 4 (tobycm1 run 02)`, { timeout: 150_000 }, async () => {
    const bot = arena.bot;
    const patched = await ready();
    await ow(`time set ${NIGHT}`);
    await kit(c.name);
    flightClutchKnobs.on = c.arm === "fix";
    const t0 = Date.now();
    const at = (): number => Date.now() - t0;
    const guard: Seen[] = [];
    const clutch: Seen[] = [];
    const starts: Seen[] = [];
    const ends: Seen[] = [];
    const hurts: Array<Seen & { kind: string; y: number }> = [];
    let lowest = bot.entity.position.y;
    let downAt: number | null = null;
    const onGuard = (what: string): void => void guard.push({ t: at(), what: String(what).slice(0, 220) });
    const onClutch = (what: string): void => void clutch.push({ t: at(), what: String(what).slice(0, 220) });
    const onStart = (d: { name: string; why: string }): void => void starts.push({ t: at(), what: `${d.name}: ${String(d.why).slice(0, 100)}` });
    const onEnd = (d: { name: string; outcome: string }): void => void ends.push({ t: at(), what: `${d.name}: ${String(d.outcome).slice(0, 200)}` });
    let before = bot.health;
    let lastKind = "";
    const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
      if (p.entityId === bot.entity?.id) lastKind = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    };
    const onHealth = (): void => {
      if (bot.health < before - 0.01) hurts.push({ t: at(), what: `${r1(before)} to ${r1(bot.health)}`, kind: lastKind, y: r1(bot.entity?.position.y ?? 0) });
      before = bot.health;
    };
    const onMove = (): void => {
      if (!bot.entity) return;
      lowest = Math.min(lowest, bot.entity.position.y);
      if (downAt === null && bot.entity.onGround && bot.entity.position.y < START.y - 2) downAt = at();
    };
    bot.on("lava_guard" as never, onGuard as never);
    bot.on("clutch_drop" as never, onClutch as never);
    bot.on("reaction_start" as never, onStart as never);
    bot.on("reaction_end" as never, onEnd as never);
    bot._client.on("damage_event", onDamage);
    bot.on("health", onHealth);
    bot.on("move", onMove);
    try {
      // bows2: a skeleton with its bow, as the run's (summonArmed reads the hand back).
      await summonArmed(arena.cmd, `execute in minecraft:overworld run summon minecraft:skeleton ${SKELETON_AT.x} ${SKELETON_AT.y} ${SKELETON_AT.z} {NoAI:1b,PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`, "bow");
      if (c.name === "mob") await ow(`summon minecraft:sheep ${SHEEP_AT.x} ${SHEEP_AT.y} ${SHEEP_AT.z} {NoAI:1b,PersistenceRequired:1b,Tags:["${TAG}"]}`);
      arena.body.reflexes.start();
      await ow(`summon minecraft:zombie ${ZOMBIE_AT.x} ${ZOMBIE_AT.y} ${ZOMBIE_AT.z} {PersistenceRequired:1b,IsBaby:0b,CanPickUpLoot:0b,Tags:["${TAG}"]}`);
      await eventually(() => bot.health <= 0 || at() >= WATCH_MS, "the watch", WATCH_MS + 5000);
    } finally {
      await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      bot.removeListener("lava_guard" as never, onGuard as never);
      bot.removeListener("clutch_drop" as never, onClutch as never);
      bot.removeListener("reaction_start" as never, onStart as never);
      bot.removeListener("reaction_end" as never, onEnd as never);
      bot._client.removeListener("damage_event", onDamage);
      bot.removeListener("health", onHealth);
      bot.removeListener("move", onMove);
      flightClutchKnobs.on = true;
    }
    await sleep(500);
    const fallHurts = hurts.filter((x) => x.kind === "fall");
    const onCanopy = hurts.filter((x) => x.kind !== "fall" && x.y >= START.y - 0.5);
    const held = guard.some((g) => /would fall 4\.0 in a flight/.test(g.what));
    const placed = clutch.some((x) => / placed on the floor /.test(x.what));
    const letThrough = guard.some((g) => /let through: .* placed in the fall \(gap1b\)/.test(g.what));
    const heldWhy = guard.find((g) => /drop of .* held: .*\(gap1b\)/.test(g.what))?.what ?? null;
    const data = {
      patched,
      down: downAt !== null,
      downAt,
      lowest: r1(lowest),
      overFloor: r1(lowest - FLOOR_TOP),
      held,
      letThrough,
      heldWhy,
      placed,
      fallHurts: fallHurts.map((x) => `+${x.t}ms ${x.what}`),
      hitsOnCanopy: onCanopy.map((x) => `+${x.t}ms ${x.what} (${x.kind})`),
      guard: guard.map((g) => `+${g.t}ms ${g.what}`).slice(0, 6),
      clutch: clutch.map((x) => `+${x.t}ms ${x.what}`),
      reactions: starts.map((s) => `+${s.t}ms ${s.what}`).slice(0, 8),
      ended: ends.map((s) => `+${s.t}ms ${s.what}`).slice(0, 8),
      health: r1(bot.health),
      food: bot.food,
      died: bot.health <= 0
    };
    console.log(`MEASURE gap1b ${c.name} ${c.arm} ${rep} ${JSON.stringify(data)}`);
    if (!CHECK) return;
    if ((c.name === "block" || c.name === "terracotta") && c.arm === "fix") {
      assert.ok(letThrough && data.down && placed, `down with the block placed in the fall: ${JSON.stringify(data.clutch)} ${JSON.stringify(data.guard)}`);
      assert.equal(fallHurts.length, 0, `no fall's hurt: ${data.fallHurts.join("; ")}`);
      return;
    }
    assert.ok(!letThrough && !placed, `not let over the rim: ${JSON.stringify(data.guard)}`);
    if (c.name === "block") assert.ok(held, `held at the rim by 17e: ${JSON.stringify(data.guard)}`);
    if (c.name === "mob") assert.match(heldWhy ?? "", /a mob in the landing's cell/, `held, the clutch's reason said: ${JSON.stringify(data.guard)}`);
  });
}
