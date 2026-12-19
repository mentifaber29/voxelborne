// Round 10r on the server: z10i-s8's death (2026-11-25, 97.3 min, the line 2b3fbce, server 8, "EvalBot was killed by Witch
// using magic"), in full iron with a diamond sword and a shield, food fine. mc.exploreCave met a witch 1.6 off; the witch's
// rule sent the bot away ("a way round it out of its throw and its sight, walked round, not fought"); the flight ran 46
// blocks in 4 legs down a ramp into a dead-end pocket, the witch after it, its poison and harming taking 20 to 8.7. The
// next flight ("a witch 9.6 blocks away in sight: health 5.7 ..., under the 14 its fight needs") hopped from nook to nook
// within the witch's throw in that pocket; a harming potion killed it.
//
// The ground: the run's own cave (testing/fixtures/sites/10r-z10i-witch.json.gz, read from server 8 after the death), laid
// in place (siteFixture.ts laySite) before every rep; a platform in the sky for the plain open case.
// Cases (WITCH10R_CASES, a comma list; all by default; WITCH10R_REPS the reps, default 1; WITCH10R_OUT a JSON lines file):
//  1. "meet":   the meeting at 96.85: the bot at (-18078.5, 1, -16847.5) in the run's kit (iron worn as worn, the diamond
//               sword in hand, the shield in the off hand, 28 melon slices), health 20, food 16 with no saturation; the
//               witch 1.6 off at (-18077.4, 1, -16846.4) (where the line's first leg goes down the ramp, as the run's did),
//               on the bot. 60 s.
//  2. "second": the second flight's moment at 97.13: the bot at (-18119.8, -14, -16844.4) in the pocket, health 8.7, food
//               20, Poison I for 30 s; the witch at (-18113.1, -14, -16849.8), 9.6 off in sight, on the bot; the first
//               flight's way down as its trail. 45 s.
//  3. "open":   a plain open case: a platform in the sky by day, the run's kit, health 20, food 20, a witch 2 off on the
//               bot. 45 s. (The /damage's knockback puts it 2.7 to 3.1 off at the reflexes' first read.)
//     "near" (measured, not in the default run): the same, the witch not hurt by the bot (it takes the bot by sight, as the
//               run's came at it), so 2 off at the first read: the close fight's measurement on open ground.
//     "near14" (measured, not in the default run): the same at health 14, 8i's fight floor (the close fight's too).
// Every rep reports: alive, the lowest health, the seconds in a witch's sight (within 16, its eyes on the bot's) and in
// its throw (within 12 so), the potions thrown and those that came down within 4 of the bot, the effects and the harming
// that hit it, the witch killed (and when), the flights' refuges (flight_plan), the reactions, a track a second, the cause
// of a death. Asserted: alive in "meet" and "open"; "second" is reported (at health 8.7, poisoned, cornered, it is near
// death whatever the flight does).
// The close fight (witch.ts witchKnobs.closeFight; the owner's word of 2026-11-26, on by default, WITCH10R_CLOSE=off for
// 9e's walk round) is measured by the same cases.
// The file runs on the line too (its imports are the line's).
// Run with: npx tsx tools/coordinator/lockrun.ts 8 "10r witch" -- npx tsx --test --test-concurrency=1 src/body/witch10r.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { noteNightFlights } from "./nightBelow";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => h.run(c);
const SITE = readSite("10r-z10i-witch");
const K = SITE.kept;
const ALL = ["meet", "second", "open", "near", "near14"];
const NAMED = (process.env.WITCH10R_CASES ?? ALL.filter((n) => n !== "near" && n !== "near14").join(",")).split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.WITCH10R_REPS ?? 1));
const OUT = process.env.WITCH10R_OUT ?? "";
const LABEL = process.env.WITCH10R_LABEL ?? "";
const TAG = "w10r";
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: { x: number; y: number; z: number }): string => `${p.x.toFixed(1)} ${p.y.toFixed(1)} ${p.z.toFixed(1)}`;
type P = { x: number; y: number; z: number };
const v = (x: number, y: number, z: number): P => ({ x, y, z });

/** A witch's throw and sight: within 12 it throws (the 8i range probe), within 16 it takes a player it sees. */
const THROW = 12;
const SIGHT = 16;

// ---- the run's cave ----------------------------------------------------------------------------------------------
const MEET_BOT = v(-18078.5, 1, -16847.5);
const MEET_WITCH = v(-18077.4, 1, -16846.4);
const SECOND_BOT = v(-18119.8, -14, -16844.4);
const SECOND_WITCH = v(-18113.1, -14, -16849.8);
/** The first flight's way down (the trace's hurt rows), the second flight's trail. */
const FIRST_FLIGHT = [v(-18080.5, 0, -16847.5), v(-18085, 0, -16852), v(-18088.6, -1, -16851.5), v(-18093.4, -4, -16851.4), v(-18098.5, -5, -16852.5), v(-18101.6, -8, -16853.6), v(-18105.6, -11, -16853.7), v(-18108, -12, -16851.5), v(-18113.7, -13, -16851.5), v(-18116.7, -15, -16850.1), v(-18117.9, -14, -16848.1), v(-18119.8, -14, -16844.4)];

// ---- the platform in the sky ------------------------------------------------------------------------------------
const PY = 175;
const PLAT = { x0: 9700, x1: 9760, z0: 9196, z1: 9244 };
const OPEN_BOT = v(9730.5, PY, 9220.5);
const OPEN_WITCH = v(9732.5, PY, 9220.5);

async function fillOk(lo: P, hi: P, block: string): Promise<void> {
  let out = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    out = await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(out)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${out}"`);
}

async function killIn(box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }): Promise<void> {
  const sel = `x=${box.x0},y=${box.y0},z=${box.z0},dx=${box.x1 - box.x0},dy=${box.y1 - box.y0},dz=${box.z1 - box.z0}`;
  for (let i = 0; i < 2; i++) await ow(`kill @e[type=!minecraft:player,${sel}]`).catch(() => undefined);
}

/** The platform: stone at PY - 1, barriers 3 high round it, the air over it cleared. */
async function platform(): Promise<void> {
  await ow(`forceload add ${PLAT.x0 - 1} ${PLAT.z0 - 1} ${PLAT.x1 + 1} ${PLAT.z1 + 1}`);
  await killIn({ x0: PLAT.x0 - 1, x1: PLAT.x1 + 1, y0: PY - 2, y1: PY + 8, z0: PLAT.z0 - 1, z1: PLAT.z1 + 1 });
  await fillOk(v(PLAT.x0 - 1, PY - 1, PLAT.z0 - 1), v(PLAT.x1 + 1, PY + 6, PLAT.z1 + 1), "minecraft:air");
  await fillOk(v(PLAT.x0, PY - 1, PLAT.z0), v(PLAT.x1, PY - 1, PLAT.z1), "minecraft:stone");
  for (const [lo, hi] of [
    [v(PLAT.x0 - 1, PY - 1, PLAT.z0 - 1), v(PLAT.x0 - 1, PY + 2, PLAT.z1 + 1)],
    [v(PLAT.x1 + 1, PY - 1, PLAT.z0 - 1), v(PLAT.x1 + 1, PY + 2, PLAT.z1 + 1)],
    [v(PLAT.x0 - 1, PY - 1, PLAT.z0 - 1), v(PLAT.x1 + 1, PY + 2, PLAT.z0 - 1)],
    [v(PLAT.x0 - 1, PY - 1, PLAT.z1 + 1), v(PLAT.x1 + 1, PY + 2, PLAT.z1 + 1)]
  ] as Array<[P, P]>) await fillOk(lo, hi, "minecraft:barrier");
}

function worn(item: string, usesLeft: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, max - usesLeft)}]`;
}

/** The run's kit at 96.85 (its state rows and the tool wear of 97.13): iron worn as worn, the shield, the diamond sword in hand. */
async function runKit(): Promise<void> {
  const bot = arena.bot;
  for (const [slot, item, left] of [["head", "iron_helmet", 165], ["chest", "iron_chestplate", 238], ["legs", "iron_leggings", 223], ["feet", "iron_boots", 193]] as Array<[string, string, number]>) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  }
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 332)}`);
  await arena.cmd("give {bot} minecraft:diamond_sword");
  await arena.cmd(`give {bot} ${worn("iron_pickaxe", 21)}`);
  for (let i = 0; i < 4; i++) await arena.cmd("give {bot} minecraft:stone_pickaxe");
  for (const [item, n] of [["melon_slice", 28], ["cobbled_deepslate", 64], ["cobbled_deepslate", 64], ["cobbled_deepslate", 62], ["cobblestone", 47], ["coal", 28], ["tuff", 21], ["diamond", 8], ["lapis_lazuli", 8], ["oak_log", 6], ["flint", 5], ["raw_gold", 5], ["oak_door", 3], ["oak_planks", 3], ["crafting_table", 2], ["bone", 1], ["furnace", 1], ["jungle_log", 1], ["moss_block", 1], ["stick", 1], ["stone_sword", 1], ["water_bucket", 1]] as Array<[string, number]>) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.items().some((i) => i.name === "melon_slice" && i.count === 28) && bot.inventory.items().some((i) => i.name === "diamond_sword"), "the run's kit", 10000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand");
}

/** The bar at `food` with no saturation, the health at `health` (by magic: no armour takes it). */
async function vitals(health: number, food: number): Promise<string> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and bar", 8000);
  await arena.cmd("effect give {bot} minecraft:hunger 10 200 true");
  await eventually(() => (bot.foodSaturation ?? 0) <= 0.5 && bot.food <= food, `the bar at ${food} with no saturation`, 20000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  if (health < 20) {
    await arena.cmd(`damage {bot} ${20 - health} minecraft:magic`);
    await eventually(() => Math.abs(bot.health - health) < 0.6, `health ${health}`, 5000);
  }
  await sleep(300);
  return `health ${r1(bot.health)}, food ${bot.food}, saturation ${r1(bot.foodSaturation ?? 0)}`;
}

async function summon(type: string, p: P): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${type} ${p.x} ${p.y} ${p.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`);
  assert.match(out, /Summoned/, out);
}

/** The witch on the bot: hurt by it for 1 (/damage ... by it), as a mob that took it as its target. */
async function setOnBot(): Promise<void> {
  await ow(`execute as @e[tag=${TAG}] run damage @s 1 minecraft:player_attack by ${arena.bot.username}`);
}

const witchesSeen = (): Entity[] =>
  Object.values(arena.bot.entities).filter((e) => e !== arena.bot.entity && e.name === "witch" && e.position && e.isValid !== false && (e as { health?: number }).health !== 0 && e.position.distanceTo(arena.bot.entity.position) <= 48);

/** Whether a witch's eyes see the bot's (the game's line of sight: blocks only). */
function sees(witch: Entity): boolean {
  const bot = arena.bot;
  const from = witch.position.offset(0, 1.62, 0);
  const eyes = bot.entity.position.offset(0, 1.62, 0);
  const d = from.distanceTo(eyes);
  if (d < 0.5) return true;
  return !bot.world.raycast(from, eyes.minus(from).normalize(), d);
}

interface Outcome {
  name: string;
  label: string;
  alive: boolean;
  death: string;
  lowest: number;
  endHealth: number;
  inSight: number;
  inThrow: number;
  thrown: number;
  landed: number;
  effects: Record<string, number>;
  harming: number;
  hurts: Record<string, number>;
  /** The witch killed, and the seconds to it. */
  killed: boolean;
  killedAt: number | null;
  started: string[];
  refuges: string[];
  lines: string[];
  track: string[];
  end: string;
  clear: boolean;
  begin: string;
}

interface Setup {
  at: P;
  yaw: number;
  health: number;
  food: number;
  poisonSecs?: number;
  witch: P;
  /** The witch hurt by the bot (on it at once), else it takes the bot by sight. */
  hurt: boolean;
  trail?: P[];
  ms: number;
  check: () => boolean;
  box: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number };
  site: boolean;
}

function trailOf(corners: P[]): P[] {
  const out: P[] = [];
  for (let i = 1; i < corners.length; i++) {
    const a = corners[i - 1];
    const b = corners[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)));
    for (let k = 0; k < n; k++) out.push(v(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, a.z + ((b.z - a.z) * k) / n));
  }
  out.push(corners[corners.length - 1]);
  return out;
}

/** The mobs of a rep killed this far round the cave (the flight may take the bot and the witch out of the box). */
const SITE_BOX = { x0: K.x0 - 48, x1: K.x1 + 48, y0: -64, y1: K.y1 + 24, z0: K.z0 - 48, z1: K.z1 + 48 };
const siteCheck = (): boolean => h.nameAt(v(-18120, -15, -16845)) !== "air" && h.nameAt(v(-18120, -14, -16845)) !== undefined && h.nameAt(v(-18079, 0, -16848)) !== "air";

function setupOf(name: string): Setup {
  switch (name) {
    case "meet":
      return { at: MEET_BOT, yaw: 135, health: 20, food: 16, witch: MEET_WITCH, hurt: true, ms: 60000, check: siteCheck, box: SITE_BOX, site: true };
    case "second":
      return { at: SECOND_BOT, yaw: -140, health: 8.7, food: 20, poisonSecs: 30, witch: SECOND_WITCH, hurt: true, trail: trailOf(FIRST_FLIGHT), ms: 45000, check: siteCheck, box: SITE_BOX, site: true };
    case "open":
    case "near":
    case "near14":
      return { at: OPEN_BOT, yaw: -90, health: name === "near14" ? 14 : 20, food: 20, witch: OPEN_WITCH, hurt: name === "open", ms: 45000, check: () => h.nameAt(v(9730, PY - 1, 9220)) === "stone", box: { x0: PLAT.x0, x1: PLAT.x1, y0: PY - 2, y1: PY + 8, z0: PLAT.z0, z1: PLAT.z1 }, site: false };
    default:
      throw new Error(`no case ${name}`);
  }
}

async function watch(name: string): Promise<Outcome> {
  const bot = arena.bot;
  const s = setupOf(name);
  if (s.site) {
    await killIn(SITE_BOX);
    await laySite(ow, SITE);
    await killIn(SITE_BOX);
  } else await platform();
  await arena.cmd("time set 6000");
  await arena.cmd("weather clear");
  await runKit();
  const vit = await vitals(s.health, s.food);
  await ow(`tp ${bot.username} ${s.at.x} ${s.at.y} ${s.at.z} ${s.yaw} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(s.at.x, s.at.y, s.at.z)) < 0.6 && bot.entity.onGround && s.check(), "the bot in its place, the ground at the client", 30000);
  await killIn(s.box);
  if (s.poisonSecs) await arena.cmd(`effect give {bot} minecraft:poison ${s.poisonSecs} 0`);
  forgetCaution(bot);
  await summon("witch", s.witch);
  await eventually(() => witchesSeen().length >= 1, "the witch at the client", 8000);
  if (s.hurt) await setOnBot();
  const begin = `${name}: ${vit}${s.poisonSecs ? ", poisoned" : ""}; ${witchesSeen().map((e) => `witch ${r1(e.position.distanceTo(bot.entity.position))}`).join(", ")}`;

  const t0 = Date.now();
  const secs = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const started: string[] = [];
  const onStart = (d: { name: string; why: string }): void => void started.push(`${secs()} ${d.name}: ${d.why}`);
  const refuges: string[] = [];
  const onPlan = (d: { refuge: P | null }): void => {
    const r = d.refuge;
    const w = witchesSeen()[0];
    refuges.push(`${secs()} from ${fmt(bot.entity.position)} to ${r ? `${r.x} ${r.y} ${r.z}${w ? ` (${r1(Math.hypot(r.x + 0.5 - w.position.x, r.y - w.position.y, r.z + 0.5 - w.position.z))} off the witch)` : ""}` : "none"}`);
  };
  let died = false;
  let lastHurt = "";
  let deathMessage = "";
  const hurts: Record<string, number> = {};
  let harming = 0;
  const onDamage = (packet: { entityId: number; sourceTypeId: number; sourceCauseId: number }): void => {
    if (packet.entityId !== bot.entity?.id) return;
    const kind = DAMAGE_TYPES[packet.sourceTypeId] ?? `type ${packet.sourceTypeId}`;
    hurts[kind] = (hurts[kind] ?? 0) + 1;
    if (kind === "indirect_magic") harming += 1;
    const by = bot.entities[packet.sourceCauseId - 1];
    lastHurt = `${kind}${by ? ` by ${by.name}` : ""} at ${secs()} s`;
  };
  const onDeath = (): void => {
    died = true;
  };
  const onMessage = (m: string): void => {
    if (m.startsWith(`${bot.username} `)) deathMessage = m;
  };
  const effects: Record<string, number> = {};
  const onEffect = (e: Entity, effect: { id: number }): void => {
    if (e !== bot.entity) return;
    const n = String((bot.registry as unknown as { effects?: Record<number, { name: string }> }).effects?.[effect.id]?.name ?? effect.id);
    effects[n] = (effects[n] ?? 0) + 1;
  };
  const potions = new Set<number>();
  let landed = 0;
  const onSpawn = (e: Entity): void => {
    if (/potion/.test(e.name ?? "")) potions.add(e.id);
  };
  let killedAt: number | null = null;
  const witchIds = new Set(witchesSeen().map((w) => w.id));
  const onGone = (e: Entity): void => {
    if (potions.has(e.id) && e.position && Math.hypot(e.position.x - bot.entity.position.x, e.position.z - bot.entity.position.z) <= 4 && Math.abs(e.position.y - bot.entity.position.y) <= 4) landed += 1;
  };
  const onDead = (e: Entity): void => {
    if (witchIds.has(e.id) && killedAt === null) killedAt = r1((Date.now() - t0) / 1000);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("flight_plan" as never, onPlan as never);
  bot.on("death", onDeath);
  bot.on("messagestr", onMessage);
  bot.on("entityEffect", onEffect as never);
  bot.on("entitySpawn", onSpawn);
  bot.on("entityGone", onGone);
  bot.on("entityDead", onDead);
  bot._client.on("damage_event", onDamage as never);
  const cursor = arena.body.events.cursor();
  let lowest = bot.health;
  let inSight = 0;
  let inThrow = 0;
  const track: string[] = [];
  try {
    arena.body.reflexes.start();
    if (s.trail) {
      const now = Date.now();
      (arena.body.reflexes as unknown as { trail: unknown[] }).trail = s.trail.map((p, i) => ({ ...p, t: now - (s.trail!.length - i) * 400, air: true }));
    }
    let lastTrack = 0;
    let lastT = Date.now();
    // A fight under way at the time's end runs on, 10 s at most, so that the end is read after it.
    const fighting = (): boolean => /^(defend|fight_witch|fight_close)$/.test(String(arena.body.reflexes.reacting ?? ""));
    while ((Date.now() - t0 < s.ms || (fighting() && Date.now() - t0 < s.ms + 10000)) && !died) {
      const now = Date.now();
      const dt = (now - lastT) / 1000;
      lastT = now;
      if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      const p = bot.entity.position;
      const ws = witchesSeen();
      const seen = ws.filter((w) => sees(w));
      if (seen.some((w) => w.position.distanceTo(p) <= SIGHT)) inSight += dt;
      if (seen.some((w) => w.position.distanceTo(p) <= THROW)) inThrow += dt;
      if (now - lastTrack >= 1000 && track.length < 120) {
        lastTrack = now;
        track.push(`${secs()} ${fmt(p)} h${r1(bot.health)} f${bot.food} ${arena.body.reflexes.reacting ?? "-"} [${ws.map((e) => `witch ${fmt(e.position)} ${r1(e.position.distanceTo(p))}${sees(e) ? "s" : "h"}`).join(" ")}]`);
      }
      await sleep(100);
    }
  } finally {
    arena.body.reflexes.stop();
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
    bot.removeListener("death", onDeath);
    bot.removeListener("messagestr", onMessage);
    bot.removeListener("entityEffect", onEffect as never);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("entityDead", onDead);
    bot._client.removeListener("damage_event", onDamage as never);
    await arena.body.reflexes.settled();
  }
  const p = bot.entity.position;
  const clear = died ? false : witchesSeen().every((w) => w.position.distanceTo(p) >= SIGHT || !sees(w));
  const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
  const out: Outcome = {
    name,
    label: LABEL,
    alive: !died,
    death: died ? `${deathMessage || "died"} (last hurt ${lastHurt})` : "",
    lowest: r1(lowest),
    endHealth: r1(bot.health),
    inSight: r1(inSight),
    inThrow: r1(inThrow),
    thrown: potions.size,
    landed,
    effects,
    harming,
    hurts,
    killed: killedAt !== null,
    killedAt,
    started,
    refuges,
    lines,
    track,
    end: `at ${fmt(p)}; ${witchesSeen().map((w) => `witch ${r1(w.position.distanceTo(p))} off, ${sees(w) ? "in sight" : "out of sight"}`).join("; ") || "no witch alive"}`,
    clear,
    begin
  };
  await killIn(s.box);
  await arena.cmd("effect clear {bot}");
  if (OUT) fs.appendFileSync(OUT, `${JSON.stringify({ ...out, at: new Date().toISOString() })}\n`);
  return out;
}

function report(t: { diagnostic(s: string): void }, o: Outcome): void {
  t.diagnostic(`${o.name.toUpperCase()}${o.label ? ` [${o.label}]` : ""}: ${o.begin} => ${o.alive ? "alive" : `DEAD: ${o.death}`}, lowest ${o.lowest}, end ${o.endHealth}; witch ${o.killed ? `killed at ${o.killedAt} s` : "alive"}; in a witch's sight ${o.inSight} s, in its throw ${o.inThrow} s; potions thrown ${o.thrown}, down by the bot ${o.landed}; effects ${JSON.stringify(o.effects)}, harming ${o.harming}; hurts ${JSON.stringify(o.hurts)}; ${o.end}`);
  t.diagnostic(`${o.name} started (${o.started.length}): ${o.started.map((s) => s.slice(0, 260)).join(" | ")}`);
  t.diagnostic(`${o.name} refuges: ${o.refuges.join(" | ")}`);
  t.diagnostic(`${o.name} lines: ${o.lines.map((l) => l.slice(0, 700)).join(" | ")}`);
  t.diagnostic(`${o.name} track: ${o.track.join(" ; ")}`);
}

before(async () => {
  arena = await openArena("WitchBot10r");
  arena.bot.on("error", () => undefined);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  // The run's cave is sculk ground (shriekers that can summon): no warden in the reps.
  await arena.cmd("gamerule spawn_wardens false").catch(() => undefined);
}, { timeout: 120000 });

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("gamerule spawn_wardens true").catch(() => undefined);
  await killIn(SITE_BOX).catch(() => undefined);
  await unloadSite(ow, SITE).catch(() => undefined);
  await ow(`forceload remove ${PLAT.x0 - 1} ${PLAT.z0 - 1} ${PLAT.x1 + 1} ${PLAT.z1 + 1}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await Promise.race([arena?.close(), sleep(10000)]);
  setTimeout(() => process.exit(process.exitCode ?? 0), 15000).unref();
}, { timeout: 90000 });

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0, "the respawn", 20000);
  await sleep(500);
  await arena.reset();
  forgetCaution(arena.bot);
  // 22e4 (22e2's open question 10, as 22e2's part C did for 22e's drills): the cook reflex's furnace of a case before is none of
  // this one's (`meet`'s "5 raw_gold left smelting in the furnace at (-18078, 1, -16842)" kept into `open`, 26,000 blocks off).
  forgetCooking(arena.bot);
  noteNightFlights(arena.bot, []);
  for (const e of Object.values(arena.bot.entities)) if (e !== arena.bot.entity) delete arena.bot.entities[e.id];
});

const WHAT: Record<string, string> = {
  meet: "z10i-s8's meeting: a witch 1.6 off in the run's cave, the bot in full iron with a diamond sword",
  second: "z10i-s8's second flight: health 8.7, poisoned, in the pocket, the witch 9.6 off in sight",
  open: "a witch 2 off on a platform in the open, the bot in full iron with a diamond sword",
  near: "the same, the witch not hurt by the bot (2 off at the first read)",
  near14: "the same at health 14 (8i's fight floor)"
};

describe("a witch close by (10r, z10i-s8)", () => {
  for (let rep = 1; rep <= REPS; rep++) {
    for (const name of ALL) {
      test(`${name} ${rep}: ${WHAT[name]}`, { skip: !NAMED.includes(name), timeout: 600000 }, async (t) => {
        const o = await watch(name);
        report(t, o);
        if (name !== "second") assert.ok(o.alive, `alive: ${o.death}`);
      });
    }
  }
});
