// Integration tests for staying alive through a series of fights: kills that end as kills,
// healing before a fight, flights that work against what cannot be outrun or out-distanced,
// recovery after a flight, and a flight right after a respawn. Run with: npm run test:body
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { witherClimbMax } from "./climbRule";
import { attack } from "./combat";
import { endermanAngry } from "./gaze";
import { inventoryCount } from "./items";
import { junkKeepKnobs } from "./junk";
import { goTo } from "./nav";
import { noteNightFlights } from "./nightBelow";
import { motionKnobs } from "./motionFix";
import { nearbyEntities } from "./observe";
import { pillarKnobs } from "./pillarUp";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { armed, summonArmed } from "./testing/spawnHand";
import { recentHits } from "./threats";

// room1b (junk.ts junkKeepKnobs): this file pins the junk reflex's 128 plain blocks outside the End's gate, so room1b's 192 is at
// its line here; room1.test.ts measures it.
junkKeepKnobs.room1b = false;

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context(new AbortController().signal);
const reflexes = (cursor: number): Array<{ name: string; detail: string }> =>
  arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [{ name: e.name, detail: e.detail }] : []));

before(async () => {
  // old4 (docs/phases/old4.md): SURVIVAL_OWN_KNOCK=off, the bot's own knockback as before 10n (motionFix.ts
  // motionKnobs.ownKnockback): the dragon's-breath drills were written before it (their A/B in the record).
  if ((process.env.SURVIVAL_OWN_KNOCK ?? "").trim().toLowerCase() === "off") motionKnobs.ownKnockback = false;
  arena = await openArena("SurviveTestBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/**
 * An enderman two blocks east, angry the way the game makes it: the bot hits it once with the
 * sword it holds. (A damage command "by" the enderman only tells the bot it was hit.)
 */
async function angryEnderman(): Promise<Entity> {
  // Endermen of earlier tests that teleported out of the arena would count as this one.
  await h.run(`kill @e[type=minecraft:enderman,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..80]`);
  const spot = arena.at(2, 0, 0);
  await h.run(`summon minecraft:enderman ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5}`);
  await eventually(() => nearbyEntities(arena.bot, { name: "enderman", maxDistance: 6 }).length === 1, "the enderman");
  const enderman = arena.bot.entities[nearbyEntities(arena.bot, { name: "enderman" })[0].id];
  const sword = arena.bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await arena.bot.equip(sword, "hand");
  // old4b (docs/phases/old4b.md): angry by the game's own word, its "creepy" flag (it has a target: gaze.ts endermanAngry), not
  // by the body's record of its own hit (observe.ts: a neutral mob the bot struck reads "hostile" at once). Hit at once after
  // the summon, the enderman took no target in 54 of 60 drills (the round's ediag4: calm at the reflexes' start in all 30
  // under the ceiling and 24 of 30 in the open), and a calm one neither comes at the bot nor swings: it stood or strolled off,
  // and the fight waited behind the shield for a swing that never came (ediag4: five of the 30 ceiling drills "it still lives
  // after 20 s and 0 blows", three of them red; the coordinator's review red, "hit it 0 times, moved 1.7 blocks"). Given a
  // second first, the same hit made it angry in 40 of 40 (ediag5). The drills are about an angry one (4b, e1, 10l). In that
  // second it may stroll off: set back at hand before the hit (surv20c rep 18: "cannot hit enderman: 3.0 from the eyes, beyond
  // the 3 a player reaches", the player's reach holding for the test's own hit too).
  await sleep(1000);
  let angry = false;
  for (let n = 0; n < 3 && !angry; n++) {
    await h.run(`tp @e[type=minecraft:enderman,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..80] ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5}`);
    await eventually(() => enderman.position.distanceTo(arena.bot.entity.position) < 2.6, "the enderman at hand", 3000).catch(() => undefined);
    await arena.bot.lookAt(enderman.position.offset(0, 1.5, 0), true);
    try {
      arena.bot.attack(enderman);
    } catch {
      continue;
    }
    angry = await eventually(() => endermanAngry(arena.bot, enderman), "the enderman's target (the game's creepy flag)", 3000).then(() => true, () => false);
  }
  assert.ok(angry, "the enderman angry by the game's flag (its target) after the drill's hit");
  await eventually(() => nearbyEntities(arena.bot, { name: "enderman" })[0]?.kind === "hostile", "the enderman angry");
  return enderman;
}

/**
 * Almost no saturation left, as for a bot that has not eaten for a while: health then comes back
 * a point every 4 s, not 2 a second as after the arena's reset.
 */
async function littleSaturation(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 3 255 true");
  await sleep(3200);
}

/**
 * Starts the reflexes against an angry enderman at low health and returns, after `ms`, how often
 * the bot hit it since and how far it got from where it stood.
 */
async function lowHealthAgainst(enderman: Entity, ms: number, within?: number): Promise<{ hits: number; moved: number; cursor: number }> {
  let hits = 0;
  const onHurt = (entity: Entity, source?: Entity): void => {
    if (entity === enderman && source === arena.bot.entity) hits += 1;
  };
  // At 8 or less the climb_away reflex starts; 7 leaves a little room for the healing in between.
  await hurtTo(7);
  // old4b: a drill about one on the bot (`within`) starts with it there: an angry one that stepped or teleported off after the
  // drill's hit is waited for (ediag5 "on" rep 15: 5.5 off at the start, climbed from by the owner's rule for one not on the bot).
  if (within !== undefined) await eventually(() => enderman.position.distanceTo(arena.bot.entity.position) <= within, `the enderman within ${within}`, 10000);
  const start = arena.bot.entity.position.clone();
  let moved = 0;
  const cursor = arena.body.events.cursor();
  arena.bot.on("entityHurt", onHurt);
  arena.body.reflexes.start();
  try {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline && hits < 2 && moved < 4) {
      moved = Math.max(moved, arena.bot.entity.position.distanceTo(start));
      await sleep(100);
    }
  } finally {
    arena.bot.removeListener("entityHurt", onHurt);
  }
  return { hits, moved, cursor };
}

/**
 * The reaction that took the enderman once it has ended, and what it says: climb_away's words (`why`), or old4b: the fight at
 * hand. With the enderman angry (angryEnderman, old4b) it comes at the bot at once, and one within reach at the reflexes' tick
 * is fought where the bot stands by fight_close ("within reach, fought rather than hidden from": 5f and 5r, 2026-11-16 and
 * later, younger than these drills of 4b, 2026-11-13), before the climb's branch is read: 11 of 40 in ediag5, every one
 * killed. Fought at once and not climbed either way.
 */
async function enderFightEnded(cursor: number, why: RegExp): Promise<void> {
  const took = (): { name: string; detail: string } | undefined => reflexes(cursor).find((e) => e.name === "climb_away" || (e.name === "fight_close" && /enderman/.test(e.detail)));
  await eventually(() => took() !== undefined, "the climb_away reflex or the fight at hand to end", 30000);
  const r = took();
  assert.match(r?.detail ?? "", r?.name === "fight_close" ? /within reach, fought rather than hidden from/ : why, `${r?.name}: ${r?.detail}`);
}

/** old4: the bot's place relative to `top` every 100 ms, with the controls held and the block under the feet (for a red's words). */
function trackOf(top: { x: number; y: number; z: number }): { stop: () => void; text: () => string } {
  const lines: string[] = [];
  const t0 = Date.now();
  const timer = setInterval(() => {
    const b = arena.bot;
    const q = b.entity.position;
    const keys = (["forward", "back", "sneak", "jump", "sprint"] as const).filter((k) => b.getControlState(k)).join("+");
    const under = b.blockAt(q.offset(0, -0.5, 0))?.name ?? "?";
    lines.push(`${((Date.now() - t0) / 1000).toFixed(1)}:${(q.x - top.x).toFixed(2)},${(q.y - top.y).toFixed(2)}${b.entity.onGround ? "g" : ""}${keys ? ` ${keys}` : ""} ${under}`);
  }, 100);
  return { stop: () => clearInterval(timer), text: () => lines.join(" | ") };
}

/** Health down to about `to` through the server (the arena's saturation heals some 2 a second afterwards). */
async function hurtTo(to: number): Promise<void> {
  await arena.cmd(`damage {bot} ${Math.max(1, Math.round(arena.bot.health - to))} minecraft:generic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`);
}

/**
 * 14k2 (docs/phases/14k2.md, the owner's question 85 on bows1's): a live wither skeleton with its spawn's stone sword `off` east
 * of the bot, the bot looking at it, hit "by" it once and set back on its spot after the hit's push, then at low health, the
 * reflexes started, its AI set going as they first answer: the climb begins while it stands `off` away (it comes about a second
 * later, its target and path). Before 14k2 the hit came inside the half second after the hurt and the server dropped it, the
 * bot faced south with it east out of view, and the reflexes knew it only by its steps once it walked in, 1.2 to 2 s after the
 * start at 3.9 to 5.4 off: the drill measured that timing more than the climb (bows1's 4.2 to 5.6 starts). A live one summoned
 * walks in about 1.5 s after its summon, before the hurt and the hit are over: so summoned with its AI off and set free here
 * (with the fix the climb's look at a mob first seen comes a tick later, witherClimb.ts: both arms start alike). The reflexes'
 * cursor.
 */
async function witherStanding(off: number): Promise<number> {
  const spot = arena.at(0, 0, 0);
  // A whole number in a command is set to the block's middle (+0.5): 4.5 off was 5 (14k2); with its decimals it stays.
  await summonArmed(h.run, `summon minecraft:wither_skeleton ${(spot.x + 0.5 + off).toFixed(2)} ${spot.y} ${spot.z + 0.5} ${armed("wither_skeleton", "{PersistenceRequired:1b,NoAI:1b}")}`);
  await eventually(() => nearbyEntities(arena.bot, { name: "wither_skeleton" }).length === 1, "the wither skeleton");
  const wither = arena.bot.entities[nearbyEntities(arena.bot, { name: "wither_skeleton" })[0].id];
  await arena.bot.lookAt(wither.position.offset(0, 1.6, 0), true);
  // The hit by it at full health (it counts), as the client got it, by it.
  await arena.cmd(`damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:wither_skeleton,limit=1,sort=nearest]`);
  await eventually(() => recentHits(arena.bot, 3000).some((x) => x.name === "wither_skeleton"), "the hit by it");
  // Its push carried the bot about 1.4 away: once it lands, back on its spot `off` from it, looking at it; then the hurt.
  await sleep(800);
  await arena.cmd(`tp {bot} ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5}`);
  await eventually(() => arena.bot.entity.onGround && Math.abs(Math.hypot(wither.position.x - arena.bot.entity.position.x, wither.position.z - arena.bot.entity.position.z) - off) < 0.2, "back on its spot", 5000);
  await arena.bot.lookAt(wither.position.offset(0, 1.6, 0), true);
  await hurtTo(7);
  // The flights of the tests before do not count for 7q's night rule (nightBelow.ts go_below): the climb's answer alone.
  noteNightFlights(arena.bot, []);
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  // Its AI set going as the reflexes first answer: the answer begins while it stands `off` away.
  const until = Date.now() + 3000;
  while (arena.body.reflexes.reacting === null && Date.now() < until) await sleep(10);
  const o = arena.origin;
  await h.run(`data merge entity @e[type=minecraft:wither_skeleton,x=${o.x},y=${o.y},z=${o.z},distance=..20,limit=1] {NoAI:0b}`);
  return cursor;
}

describe("kills", () => {
  test("a program's own kill after being hit ends as a kill, with no defend reflex against the body", async () => {
    await h.give("iron_sword");
    const spot = arena.at(4, 0, 0);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:4f,active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    arena.body.reflexes.start();
    const run = arena.body.runProgram('return await mc.attack({ name: "zombie" });', { timeoutMs: 20000 });
    // Hit by it while the program fights: when the program's kill lands, the bot was hit within 3 s.
    await sleep(200);
    await arena.cmd(`execute in minecraft:overworld positioned ${spot.x} ${spot.y} ${spot.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:zombie,limit=1,sort=nearest,distance=..6]`);
    const result = await run;
    assert.equal(result.status, "ok", JSON.stringify(result.error));
    assert.equal((result.value as { killed?: string }).killed, "zombie");
    const defended = result.events.filter((e) => e.type === "reflex" && e.name === "defend");
    assert.equal(defended.length, 0, JSON.stringify(defended));
  });

  test("attacking a mob that a reflex has just killed is a kill, not a mob that went out of sight", async () => {
    await h.give("iron_sword");
    const spot = arena.at(2, 0, 0);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:2f,active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    const id = nearbyEntities(arena.bot, { name: "zombie" })[0].id;
    // The defend reflex kills it (it stands within reach).
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "defend"), "the defend reflex", 10000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const result = await attack(ctx(), id, { timeoutMs: 5000 });
    assert.equal(result.killed, "zombie");
    assert.equal(result.alreadyDead, true);
    assert.equal(nearbyEntities(arena.bot, { name: "zombie" }).length, 0, "the body is not listed");
  });
});

describe("healing before a fight", () => {
  test("a program's attack below health 14 on a mob that is not on the bot heals first", async () => {
    await h.give("iron_sword");
    await h.give("cooked_beef", 4);
    const spot = arena.at(0, 0, -10);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:4f,active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    await hurtTo(7);
    const result = await attack(ctx(), { name: "zombie" }, { timeoutMs: 60000 });
    assert.equal(result.killed, "zombie");
    assert.ok(result.healedFirst, "healed first");
    assert.ok(result.healedFirst.from < 14 && result.healedFirst.to >= 14, JSON.stringify(result.healedFirst));
  });

  test("the time limit is for the fight: healing first does not use it up", async () => {
    await h.give("iron_sword");
    await h.give("cooked_beef", 8);
    const spot = arena.at(0, 0, -6);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:4f,active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    await hurtTo(3);
    // Healing from 3 takes longer than the 5 s; the walk and the blow after it take two or three.
    const result = await attack(ctx(), { name: "zombie" }, { timeoutMs: 5000 });
    assert.equal(result.killed, "zombie");
    assert.ok(result.healedFirst && result.healedFirst.seconds > 5, `the heal took longer than the limit: ${JSON.stringify(result.healedFirst)}`);
  });
});

describe("flights that work", () => {
  test("at low health, an angry enderman is escaped upwards: out of its reach on a pillar", async () => {
    await h.give("iron_sword");
    await h.give("cobblestone", 16);
    await h.wearIron();
    // Endermen of earlier tests that teleported out of the arena would count as this one.
    await h.run(`kill @e[type=minecraft:enderman,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..80]`);
    // Six off: one already on the bot is fought instead (the next describe).
    const spot = arena.at(6, 0, 0);
    await h.run(`summon minecraft:enderman ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "enderman", maxDistance: 8 }).length === 1, "the enderman");
    await hurtTo(6);
    // A smaller hit within half a second of a bigger one is ignored by the game (the hurt cooldown).
    await sleep(700);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    // It hits the bot: angry, and the bot is low.
    await arena.cmd(`execute in minecraft:overworld positioned ${spot.x} ${spot.y} ${spot.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:enderman,limit=1,sort=nearest,distance=..3]`);
    await eventually(() => reflexes(cursor).some((e) => e.name === "climb_away") || arena.bot.entity.position.y > arena.origin.y + 2.5, "the climb", 15000);
    // Standing on top of the third block, not in the middle of a jump while it builds.
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > arena.origin.y + 2.9, "on top of the pillar", 15000);
    // Up there it is out of reach: until healed to 14 its health only rises.
    let lowest = arena.bot.health;
    const deadline = Date.now() + 15000;
    while (arena.bot.health < 14 && Date.now() < deadline) {
      lowest = Math.min(lowest, arena.bot.health);
      assert.ok(arena.bot.entity.position.y > arena.origin.y + 2.5, "up there while hurt");
      await sleep(100);
    }
    const before = arena.body.events.since(cursor).filter((e) => e.type === "damage");
    assert.ok(arena.bot.health >= 14, `healed up there: ${arena.bot.health}`);
    assert.ok(lowest >= 4, `no hits while up: lowest ${lowest}, damage ${JSON.stringify(before)}`);
  });

  test("at low health with a shooter in sight, the flight ends out of its sight", async () => {
    await h.wearIron();
    // A wall west of the bot, a blaze that does not move a few blocks east.
    await h.fill(arena.at(-2, 0, -2), arena.at(-2, 3, 2), "stone");
    const spot = arena.at(5, 1, 0);
    await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "blaze" }).length === 1, "the blaze");
    // old4 (docs/phases/old4.md): the bot looks at it, the shooter "in sight" of the test's name. Since 12m (the owner's word of
    // 2026-11-27: the reflexes react only to mobs the bot knows of, seen, heard or hitting; mobKnown.ts) the blaze, with no AI
    // and out of the bot's view, was no mob to them until it was heard, seconds later: by then the arena's saturation had
    // healed the bot from 5 to 14 and the flight was the unarmed one ("no weapon and blaze 5.1 blocks away"), not the cover.
    await arena.bot.lookAt(new Vec3(spot.x + 0.5, spot.y + 0.9, spot.z + 0.5), true);
    await hurtTo(5);
    const cursor = arena.body.events.cursor();
    // old4: the health as the reflexes start and as the first reaction came, for a red's words.
    const startHealth = arena.bot.health;
    const food = `${arena.bot.food}/${arena.bot.foodSaturation}`;
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "take_cover" || e.name === "flee"), "a reaction", 15000);
    const reactedHealth = arena.bot.health;
    const first = reflexes(cursor).find((e) => e.name === "take_cover" || e.name === "flee");
    assert.equal(first?.name, "take_cover", `health ${startHealth} at the start (food ${food}), ${reactedHealth} at the reaction; ${JSON.stringify(reflexes(cursor))}`);
    assert.match(first?.detail ?? "", /blaze shooting; out of its sight/);
    assert.ok(arena.bot.entity.position.x < arena.origin.x - 2, `behind the wall: x ${arena.bot.entity.position.x - arena.origin.x}`);
  });

  test("at low health with a shooter in sight and a melee mob at arm's length, the bot runs instead of hiding", async () => {
    await h.wearIron();
    const blaze = arena.at(7, 1, 0);
    await h.run(`summon minecraft:blaze ${blaze.x + 0.5} ${blaze.y} ${blaze.z + 0.5} {NoAI:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}]}`);
    const skeleton = arena.at(2, 0, 1);
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, it never strikes; the reflexes read its kind, not its hand).
    await summonArmed(h.run, `summon minecraft:wither_skeleton ${skeleton.x + 0.5} ${skeleton.y} ${skeleton.z + 0.5} {NoAI:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "blaze" }).length === 1 && nearbyEntities(arena.bot, { name: "wither_skeleton" }).length === 1, "the blaze and the wither skeleton");
    await hurtTo(5);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    // 5r: a mob that strikes with a shooter, at health 5, is a dangerous group: the flight from it (flee_group).
    const flights = new Set(["take_cover", "flee", "flee_group"]);
    await eventually(() => reflexes(cursor).some((e) => flights.has(e.name)), "a reaction", 30000);
    assert.match(reflexes(cursor).find((e) => flights.has(e.name))?.name ?? "", /^flee/, JSON.stringify(reflexes(cursor)));
  });

  test("shot at with no cover anywhere near, the bot builds cover from carried blocks", async () => {
    await h.give("cobblestone", 16);
    const spot = arena.at(10, 1, 0);
    await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "blaze" }).length === 1, "the blaze");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await arena.cmd(`execute in minecraft:overworld positioned ${spot.x} ${spot.y} ${spot.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:blaze,limit=1,sort=nearest,distance=..4]`);
    await eventually(() => reflexes(cursor).some((e) => e.name === "take_cover"), "take_cover", 15000);
    const cover = reflexes(cursor).find((e) => e.name === "take_cover");
    assert.match(cover?.detail ?? "", /built \d blocks of cover; out of its sight/, cover?.detail);
    assert.ok(inventoryCount(arena.bot, "cobblestone") < 16, "blocks were placed");
  });

  test("a wither skeleton fights with a sword: at low health it is run from, not hidden from", async () => {
    const spot = arena.at(4, 0, 0);
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, it never strikes; the reflexes read its kind, not its hand).
    await summonArmed(h.run, `summon minecraft:wither_skeleton ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "wither_skeleton" }).length === 1, "the wither skeleton");
    await hurtTo(5);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "flee" || e.name === "take_cover"), "a reaction", 30000);
    assert.equal(reflexes(cursor).find((e) => e.name === "flee" || e.name === "take_cover")?.name, "flee", JSON.stringify(reflexes(cursor)));
  });

  test("withering with two mobs close, the bot still fights at health 14: the threshold stops at 12", async () => {
    await h.give("iron_sword");
    for (const dz of [-1, 1]) {
      const spot = arena.at(2, 0, dz);
      await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}],active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
    }
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 2, "two zombies");
    await arena.cmd("effect give {bot} minecraft:wither 30 0");
    await hurtTo(14);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => arena.body.activity.fighting || reflexes(cursor).some((e) => e.name === "flee"), "a reaction", 10000);
    assert.ok(arena.body.activity.fighting || reflexes(cursor).some((e) => e.name === "defend"), `it fought: ${JSON.stringify(reflexes(cursor))}`);
  });

  test("after a flight the bot stays away and heals before it hands back", async () => {
    await h.give("iron_sword");
    await h.give("cooked_beef", 4);
    const spot = arena.at(3, 0, 0);
    await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}],active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "zombie" }).length === 1, "the zombie");
    await hurtTo(5);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "flee"), "the flight", 40000);
    const flight = reflexes(cursor).find((e) => e.name === "flee");
    assert.match(flight?.detail ?? "", /healed from \d+ to (1[4-9]|20)/, flight?.detail);
  });

  test("right after a start under a roof, with almost no trail, an unarmed bot still gets away", async () => {
    // A roof over the whole arena: underground, where the flight would go back along the trail.
    await h.fill(arena.at(-12, 3, -12), arena.at(12, 3, 12), "stone");
    arena.body.reflexes.start();
    // A few steps: a trail of a handful of points, too short to be a way back.
    await goTo(ctx(), arena.at(0, 0, 3), { range: 0 });
    const start = arena.bot.entity.position.clone();
    const cursor = arena.body.events.cursor();
    for (const dx of [2, 3]) {
      const spot = arena.at(dx, 0, 3);
      await h.run(`summon minecraft:zombie ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,active_effects:[{id:"minecraft:fire_resistance",duration:2000,amplifier:0}]}`);
    }
    await eventually(() => reflexes(cursor).some((e) => e.name === "flee"), "the flight", 20000);
    const moved = arena.bot.entity.position.distanceTo(start);
    assert.ok(moved >= 6, `moved ${moved.toFixed(1)} blocks: ${JSON.stringify(reflexes(cursor))}`);
  });
});

describe("a flight that gets nowhere (4m)", () => {
  test("under a roof, with a trail that runs all near a mob that stays put, the unarmed bot backs off once and a program runs again", async () => {
    // 5e's n3 (R336): respawned 5 blocks from a magma cube, the flee went "0 blocks back the way
    // it came" four times a second and cut every program within 0.7 s.
    await h.fill(arena.at(-12, 3, -12), arena.at(12, 3, 12), "stone");
    arena.body.reflexes.start();
    // A trail of a dozen points or more (the retreat along it needs 8), all within 4 blocks of where the bot ends up.
    for (const x of [3, 0, 3, 0, 3, 0, 3, 0]) await goTo(ctx(), arena.at(x, 0, 0), { range: 0 });
    const start = arena.bot.entity.position.clone();
    const cursor = arena.body.events.cursor();
    const spot = arena.at(5, 0, 0);
    await h.run(`summon minecraft:magma_cube ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Size:1,PersistenceRequired:1b}`);
    // old4 (docs/phases/old4.md): the bot looks at it. Since 12m (the owner's word of 2026-11-27: the reflexes react only to
    // mobs the bot knows of, seen, heard or hitting; mobKnown.ts) the cube, silent with no AI and behind the bot (its last walk
    // went west, the cube east), was no mob to them at all: no flight in 15 s (red on every line since 12m). 5e's n3 bot fled
    // from its cube, so it knew of it.
    await eventually(() => nearbyEntities(arena.bot, { name: "magma_cube" }).length === 1, "the magma cube");
    await arena.bot.lookAt(new Vec3(spot.x + 0.5, spot.y + 0.5, spot.z + 0.5), true);
    // old4: the reactions said when no flight came (the line's failure gave only the timeout).
    await eventually(() => reflexes(cursor).some((e) => e.name === "flee"), "the flight", 15000).catch((error: unknown) => {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; reactions: ${reflexes(cursor).map((e) => `${e.name}: ${e.detail}`).join(" | ") || "none"}`);
    });
    await sleep(6000);
    const flights = reflexes(cursor).filter((e) => e.name === "flee");
    assert.ok(flights.length <= 2, `${flights.length} flights: ${JSON.stringify(flights)}`);
    const moved = arena.bot.entity.position.distanceTo(start);
    assert.ok(moved >= 2 || /does not come after the bot/.test(flights[0]?.detail ?? ""), `moved ${moved.toFixed(1)}: ${JSON.stringify(flights)}`);
    const program = await arena.body.runProgram("await mc.wait(3000); return 'waited';", { timeoutMs: 10000 });
    assert.equal(program.status, "ok", JSON.stringify(program.error));
  });
});

describe("in a fortress (5f)", () => {
  test("a blaze within reach at low health, with a sword: fought, not hidden from", async () => {
    await h.give("iron_sword");
    // 5r: the blaze alone (the magma test's cubes, split by the reset's kill, outlived it once, and four of
    // them with the blaze are a dangerous group, run from).
    const o = arena.at(0, 0, 0);
    await h.run(`kill @e[type=minecraft:magma_cube,x=${o.x},y=${o.y},z=${o.z},distance=..48]`);
    const spot = arena.at(2, 1, 0);
    await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,NoGravity:1b,PersistenceRequired:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "blaze" }).length === 1, "the blaze");
    await hurtTo(6);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => ["fight_close", "take_cover", "flee", "defend"].includes(e.name)), "a reaction", 15000);
    const first = reflexes(cursor).find((e) => ["fight_close", "take_cover", "flee", "defend"].includes(e.name));
    assert.equal(first?.name, "fight_close", JSON.stringify(reflexes(cursor)));
    assert.match(first?.detail ?? "", /killed blaze/, first?.detail);
  });

  test("a program fighting a blaze within reach, at low health: the fight goes on, not cut for cover", async () => {
    await h.give("iron_sword");
    const spot = arena.at(2, 1, 0);
    await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,NoGravity:1b,PersistenceRequired:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}]}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "blaze" }).length === 1, "the blaze");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const program = arena.body.runProgram("const b = mc.nearbyEntities({ name: 'blaze', maxDistance: 8 })[0]; await mc.attack(b.id, { timeoutMs: 20000 }); return 'fought';", { timeoutMs: 30000 });
    await eventually(() => arena.body.activity.fighting, "the program's fight", 10000);
    await hurtTo(6);
    // The reflex waits for the program to let go, then fights up to 10 s (this blaze does not die).
    await eventually(() => reflexes(cursor).some((e) => ["fight_close", "take_cover", "flee", "defend"].includes(e.name)), "a reaction", 25000);
    const first = reflexes(cursor).find((e) => ["fight_close", "take_cover", "flee", "defend"].includes(e.name));
    assert.equal(first?.name, "fight_close", JSON.stringify(reflexes(cursor)));
    await program;
  });

  test("a skeleton within reach at low health, with a sword: fought, not hidden from (5i)", async () => {
    await h.give("stone_sword");
    await h.run("time set midnight");
    const spot = arena.at(2, 0, 0);
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, it draws no bow; the reflexes read its kind, the hurt is the test's own).
    await summonArmed(h.run, `summon minecraft:skeleton ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "skeleton" }).length === 1, "the skeleton");
    await hurtTo(6);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => ["fight_close", "take_cover", "flee", "defend"].includes(e.name)), "a reaction", 15000);
    const first = reflexes(cursor).find((e) => ["fight_close", "take_cover", "flee", "defend"].includes(e.name));
    assert.equal(first?.name, "fight_close", JSON.stringify(reflexes(cursor)));
    assert.match(first?.detail ?? "", /killed skeleton/, first?.detail);
  });

  test("shot at low health by a skeleton 10 blocks off: hidden from, not walked to", async () => {
    await h.give("iron_sword");
    await h.run("time set midnight");
    // A wall to hide behind, 3 blocks west of the bot.
    await h.fill(arena.at(-3, 0, -2), arena.at(-3, 2, 2), "stone");
    const spot = arena.at(10, 0, 0);
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, it draws no bow; the reflexes read its kind, the hurt is the test's own).
    await summonArmed(h.run, `summon minecraft:skeleton ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "skeleton" }).length === 1, "the skeleton");
    await hurtTo(6);
    // Past the half second in which a second hit does nothing.
    await sleep(700);
    // The hit, as the skeleton's: the bot knows who shot it; the reflexes start once its health is low on the client too.
    await arena.cmd(`damage {bot} 2 minecraft:arrow by @e[type=minecraft:skeleton,limit=1,sort=nearest]`);
    await eventually(() => arena.bot.health <= 5, "health 4");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => ["take_cover", "flee", "defend"].includes(e.name)), "a reaction", 15000);
    const first = reflexes(cursor).find((e) => ["take_cover", "flee", "defend"].includes(e.name));
    assert.equal(first?.name, "take_cover", JSON.stringify(reflexes(cursor)));
    const skeleton = nearbyEntities(arena.bot, { name: "skeleton" })[0];
    assert.ok(!skeleton || skeleton.distance >= 8, `not walked to it: ${skeleton?.distance}`);
  });

  test("on a magma block, burnt each second: off it at once", async () => {
    await h.setBlock(arena.at(0, -1, 0), "magma_block");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "off_magma"), "off the magma", 8000);
    await eventually(() => h.nameAt(new Vec3(arena.bot.entity.position.x, arena.bot.entity.position.y - 0.2, arena.bot.entity.position.z).floored()) !== "magma_block", "standing elsewhere", 4000);
  });

  test("in a one-wide shaft with a magma floor, with blocks: up onto a carried block, not left on the magma", async () => {
    // 5f, r1 director: in a pit in a basalt delta the escape jumped, counted the jump as off, fell
    // back, and said "done" about 40 times in 45 s until the bot died there.
    await h.give("cobblestone", 8);
    await h.fill(arena.at(-6, -2, -6), arena.at(6, 1, 6), "stone");
    await h.fill(arena.at(0, 0, 0), arena.at(0, 3, 0), "air");
    await h.setBlock(arena.at(0, -1, 0), "magma_block");
    await h.run(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y} ${arena.origin.z + 0.5}`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => reflexes(cursor).some((e) => e.name === "off_magma"), "the reflex", 12000);
    const first = reflexes(cursor).find((e) => e.name === "off_magma");
    assert.match(first?.detail ?? "", /stepped up onto a carried block/, first?.detail);
    const under = (): string | undefined => h.nameAt(new Vec3(arena.bot.entity.position.x, arena.bot.entity.position.y - 0.2, arena.bot.entity.position.z).floored());
    await eventually(() => arena.bot.entity.onGround, "on the ground", 2000);
    assert.notEqual(under(), "magma_block");
    assert.ok(inventoryCount(arena.bot, "cobblestone") < 8, "a block was placed");
  });

  test("a wither skeleton at low health, with blocks: climbed away from on a pillar, out of its reach", async () => {
    await h.give("iron_sword");
    await h.give("cobblestone", 8);
    await h.run("time set midnight");
    // bows1 (docs/phases/bows1.md): its stone sword in its hand (a /summon with NBT gives none: it struck bare-handed before).
    // 14k2: 6 off, the climb's look while it still stands (witherStanding).
    const cursor = await witherStanding(6);
    await eventually(() => reflexes(cursor).some((e) => ["climb_away", "flee", "defend", "take_cover"].includes(e.name)), "a reaction", 20000);
    const first = reflexes(cursor).find((e) => ["climb_away", "flee", "defend", "take_cover"].includes(e.name));
    // bows1: the outcome said (the armed wither skeleton's measure, docs/phases/bows1.md).
    console.log(`WITHERCLIMB health ${arena.bot.health.toFixed(1)}; ${reflexes(cursor).map((e) => `${e.name}: ${e.detail}`).join(" | ")}`);
    assert.equal(first?.name, "climb_away", JSON.stringify(reflexes(cursor)));
    assert.ok(arena.bot.health > 0, "alive");
  });

  // 14k2 (the owner's question 85): the case at 4.5 off beside 14k's 6.
  for (const off of [6, 4.5]) {
    test(`a wither skeleton below${off === 6 ? "" : `, ${off} off (14k2)`}: the climb four up (14k; 5l's three) and no higher, its death, the way down with the pickaxe, none of the bot's blocks left (5l)`, async () => {
      await h.give("iron_sword");
      await h.give("iron_pickaxe");
      await h.give("cobblestone", 8);
      await h.run("time set midnight");
      // bows1 (docs/phases/bows1.md): its stone sword in its hand (a /summon with NBT gives none: it struck bare-handed before).
      // 14k2: the climb's look while it still stands (witherStanding).
      const cursor = await witherStanding(off);
      // 14k (pillarUp.ts pillarKnobs.witherHigh, the owner's decision of 2026-11-30): four up, out of a jumping one's reach (5l's three).
      const up = witherClimbMax(pillarKnobs.witherHigh);
      let highest = arena.bot.entity.position.y;
      const watch = setInterval(() => (highest = Math.max(highest, arena.bot.entity.onGround ? arena.bot.entity.position.y : highest)), 50);
      try {
        await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > arena.origin.y + up - 0.1, "on top of the pillar", 15000).catch((error: unknown) => {
          // bows1: where it was instead (docs/phases/bows1.md).
          const p = arena.bot.entity.position;
          console.log(`WITHERFOUR not on top: at ${(p.x - arena.origin.x).toFixed(1)}, ${(p.y - arena.origin.y).toFixed(1)}, ${(p.z - arena.origin.z).toFixed(1)}, highest ${(highest - arena.origin.y).toFixed(2)}, health ${arena.bot.health.toFixed(1)}; ${reflexes(cursor).map((e) => `${e.name}: ${e.detail}`).join(" | ")}`);
          throw error;
        });
        // Up there a while, then the mob below dies (as by the bot's sword or an arrow).
        await sleep(3000);
        await h.run(`kill @e[type=minecraft:wither_skeleton,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..40]`);
        await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y < arena.origin.y + 0.5, "back down on the floor", 60000);
        await arena.body.reflexes.settled();
      } finally {
        clearInterval(watch);
        arena.body.reflexes.stop();
      }
      const lines = reflexes(cursor);
      console.log(`CLIMBDOWN highest ${(highest - arena.origin.y).toFixed(2)} up; ${lines.map((e) => `${e.name}: ${e.detail}`).join(" | ")}`);
      assert.ok(highest - arena.origin.y < up + 0.2, `${up} up at most: ${(highest - arena.origin.y).toFixed(2)}`);
      assert.match(lines.map((e) => e.detail).join(" | "), new RegExp(`came down ${up} blocks of its pillar`));
      // None of its blocks left in the arena (its floor is stone), and they are back in the inventory.
      const cobble = arena.bot.registry.blocksByName.cobblestone.id;
      const left = arena.bot.findBlocks({ matching: cobble, maxDistance: 16, count: 20 });
      assert.deepEqual(left, [], `cobblestone left at ${left.join(" ")}`);
      assert.ok(inventoryCount(arena.bot, "cobblestone") >= 7, `picked up: ${inventoryCount(arena.bot, "cobblestone")}`);
      assert.ok(arena.bot.health > 0, "alive");
    });
  }

  test("a wither skeleton coming at the bot, at low health about 4.5 off: no climb under its blows (14k2), alive", async () => {
    // 14k2 (witherClimb.ts witherClimbKnobs.coming; bows1's armed reps): the climb begun with it walking in nearer than about 6
    // was never up in time: at the pillar in 0.6 to 1 s, its blow in the second or third jump put the bot off the pillar, and the
    // climb went on from the floor under its blows (the line: dead in most). Not climbed away from: the flight (no shield), then
    // the climb at its end where it has gained 6 (witherClimbKnobs.afterFlight).
    await h.give("iron_sword");
    await h.give("iron_pickaxe");
    await h.give("cobblestone", 8);
    await h.run("time set midnight");
    const spot = arena.at(9, 0, 0);
    // bows1 (docs/phases/bows1.md): its stone sword in its hand (a /summon with NBT gives none: it struck bare-handed before).
    await summonArmed(h.run, `summon minecraft:wither_skeleton ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} ${armed("wither_skeleton", "{PersistenceRequired:1b}")}`);
    await eventually(() => nearbyEntities(arena.bot, { name: "wither_skeleton" }).length === 1, "the wither skeleton");
    const wither = arena.bot.entities[nearbyEntities(arena.bot, { name: "wither_skeleton" })[0].id];
    const off = (): number => Math.hypot(wither.position.x - arena.bot.entity.position.x, wither.position.z - arena.bot.entity.position.z);
    // At full health the reflexes on while it comes, the bot watching it; hurt to 7 as it passes 5.1 (the low-health look at about 4.5).
    noteNightFlights(arena.bot, []);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const deadline = Date.now() + 15000;
    while (off() > 5.1 && Date.now() < deadline) {
      await arena.bot.lookAt(wither.position.offset(0, 1.6, 0), true);
      await sleep(25);
    }
    await arena.cmd(`damage {bot} ${Math.round(arena.bot.health - 7)} minecraft:generic`);
    const answers = ["climb_away", "flee", "fight_close", "defend", "take_cover"];
    await eventually(() => reflexes(cursor).some((e) => answers.includes(e.name)) || arena.body.reflexes.reacting !== null, "a reaction", 10000);
    const firstRunning = arena.body.reflexes.reacting;
    await sleep(8000);
    const lines = reflexes(cursor);
    console.log(`WITHERCOMING health ${arena.bot.health.toFixed(1)}; first ${firstRunning}; ${lines.map((e) => `${e.name}: ${e.detail}`).join(" | ")}`);
    assert.notEqual(firstRunning, "climb_away", JSON.stringify(lines));
    assert.ok(!lines.some((e) => e.name === "climb_away"), JSON.stringify(lines));
    assert.ok(arena.bot.health > 0, "alive");
  });
});

describe("the dragon's breath", () => {
  test("standing in a breath cloud, the bot walks out of it, even in the middle of a program", async () => {
    await h.wearIron();
    arena.body.reflexes.start();
    // A long program that keeps the bot where it is.
    const program = arena.body.runProgram("await mc.wait(20000); return 'waited';", { timeoutMs: 30000 });
    await sleep(500);
    const p = arena.at(0, 0, 0);
    const cursor = arena.body.events.cursor();
    // As the dragon leaves it: harming, growing from 3 blocks.
    await h.run(`summon minecraft:area_effect_cloud ${p.x + 0.5} ${p.y} ${p.z + 0.5} {Radius:3.0f,Duration:600,RadiusPerTick:0.007f,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
    await eventually(() => reflexes(cursor).some((e) => e.name === "out_of_breath"), "out of the breath", 10000);
    const cloudAt = new Vec3(p.x + 0.5, p.y, p.z + 0.5);
    const off = Math.hypot(arena.bot.entity.position.x - cloudAt.x, arena.bot.entity.position.z - cloudAt.z);
    assert.ok(off > 4, `out of it: ${off.toFixed(1)} blocks from its middle; ${JSON.stringify(reflexes(cursor))}`);
    assert.match(reflexes(cursor).find((e) => e.name === "out_of_breath")?.detail ?? "", /out of the breath at/);
    const result = await program;
    assert.equal(result.status, "interrupted");
  });
});

describe("the dragon's breath on a tower", () => {
  test("a breath cloud on top of the bot's tower: one block up, no walk off the edge", async () => {
    await h.wearIron();
    await h.give("cobblestone", 8);
    // Four up on a one-block tower, as beside a pillar in g1 (the arena's roof is at 9).
    await h.fill(arena.at(0, 0, 0), arena.at(0, 3, 0), "cobblestone");
    const top = arena.at(0, 4, 0);
    await h.run(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > top.y - 0.1, "the bot on the tower");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    await h.run(`summon minecraft:area_effect_cloud ${top.x + 0.5} ${top.y} ${top.z + 0.5} {Radius:3.0f,Duration:600,RadiusPerTick:0.007f,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
    let lowest = arena.bot.entity.position.y;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !reflexes(cursor).some((e) => e.name === "out_of_breath")) {
      lowest = Math.min(lowest, arena.bot.entity.position.y);
      await sleep(100);
    }
    await sleep(1000);
    lowest = Math.min(lowest, arena.bot.entity.position.y);
    assert.ok(lowest > top.y - 0.6, `never came down: lowest y ${(lowest - arena.origin.y).toFixed(1)}; ${JSON.stringify(reflexes(cursor))}`);
    assert.match(reflexes(cursor).find((e) => e.name === "out_of_breath")?.detail ?? "", /out of the breath at/);
    assert.ok(arena.bot.entity.position.y > top.y + 0.5, `one up: y ${(arena.bot.entity.position.y - arena.origin.y).toFixed(1)}; ${JSON.stringify(reflexes(cursor))}`);
  });
});

describe("the dragon's breath on a one-wide stair", () => {
  // 4j: away from where the fire lands comes first now, down the stair too; before, one up (4e, 4f),
  // which leaves the bot where the next fireball lands. What still holds: out, and no fall off it.
  test("a breath cloud on the top step of a one-wide stair in the air: out of it, without a fall off the stair", async (t) => {
    await h.wearIron();
    await h.give("cobblestone", 8);
    // Steps one block each, hanging in the air as the model builds them: (0,0), (1,1), (2,2), (3,3).
    for (let i = 0; i <= 3; i++) await h.setBlock(arena.at(i, i, 0), "cobblestone");
    const top = arena.at(3, 4, 0);
    // At the edge of the top step, as the bot stood in g1 (x 0.3 into the block).
    await h.run(`tp {bot} ${top.x + 0.3} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > top.y - 0.1, "the bot on the top step");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    await h.run(`summon minecraft:area_effect_cloud ${top.x + 0.5} ${top.y} ${top.z + 0.5} {Radius:3.0f,Duration:600,RadiusPerTick:0.007f,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
    let lowest = arena.bot.entity.position.y;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !reflexes(cursor).some((e) => e.name === "out_of_breath")) {
      lowest = Math.min(lowest, arena.bot.entity.position.y);
      await sleep(100);
    }
    await sleep(1000);
    lowest = Math.min(lowest, arena.bot.entity.position.y);
    t.diagnostic(`health ${arena.bot.health}; lowest y ${(lowest - arena.origin.y).toFixed(1)}; ${JSON.stringify(reflexes(cursor))}`);
    assert.match(reflexes(cursor).find((e) => e.name === "out_of_breath")?.detail ?? "", /out of the breath at/, JSON.stringify(reflexes(cursor)));
    // No fall: the stair's steps are a block each, and the bot stands on one or on the floor.
    assert.ok(arena.bot.health >= 14, `at most one hit, no fall: health ${arena.bot.health}; lowest y ${(lowest - arena.origin.y).toFixed(1)}; ${JSON.stringify(reflexes(cursor))}`);
    assert.ok(arena.bot.entity.onGround, "standing");
  });
});

/**
 * old4 (docs/phases/old4.md): the cloud's first hit for the two digs down on a one-wide tower top (the edge's and the top's
 * drills), WaitTime 60 ticks in place of the summon's 20. Both were written and green (4e, 4f, 2026-11-14/15) before 10n
 * (2026-11-25) let the bot take the server's knockback as a player's client does: since then the cloud's first hit, a second
 * after its summon, throws the bot off the one-wide tower (from the cloud's middle, a random way where that is the bot's own),
 * and two digs down with a diamond pickaxe and the fall between them take about 1.3 s from the cloud, 1.8 at an edge (the step
 * back to the middle first): no way of the reflex's can be done before that hit. With 10n's knob off both were green (diag3), with
 * it on the edge's red in 6 runs of 6 and the top's in 3 of 6 (the tracks: on the floor 4 or 5 down after the hit). Three
 * seconds measure the way the drills are for; the knock off a tower is in the record's open points.
 */
const BREATH_WAIT_TICKS = 60;

describe("the dragon's breath with no blocks left", () => {
  const cloudAt = (p: { x: number; y: number; z: number }, waitTicks?: number): Promise<string> =>
    h.run(`summon minecraft:area_effect_cloud ${p.x + 0.5} ${p.y} ${p.z + 0.5} {Radius:3.0f,Duration:600,RadiusPerTick:0.007f,${waitTicks === undefined ? "" : `WaitTime:${waitTicks},`}potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
  const breathEvent = async (cursor: number): Promise<string> => {
    await eventually(() => reflexes(cursor).some((e) => e.name === "out_of_breath"), "out of the breath", 12000);
    await sleep(800);
    return reflexes(cursor).find((e) => e.name === "out_of_breath")?.detail ?? "";
  };

  test("on a tower top with no blocks left, the bot digs two down under its feet, out of the cloud", async () => {
    await h.wearIron();
    await h.give("diamond_pickaxe");
    await h.fill(arena.at(0, 0, 0), arena.at(0, 4, 0), "cobblestone");
    const top = arena.at(0, 5, 0);
    await h.run(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > top.y - 0.1, "the bot on the tower");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const track = trackOf(top);
    await cloudAt(top, BREATH_WAIT_TICKS);
    const detail = await breathEvent(cursor);
    track.stop();
    assert.match(detail, /out of the breath at/, detail);
    assert.ok(arena.bot.entity.position.y < top.y - 1.5 && arena.bot.entity.position.y > top.y - 2.5, `two down: y ${(arena.bot.entity.position.y - arena.origin.y).toFixed(1)}; ${JSON.stringify(reflexes(cursor))}; track ${track.text()}`);
  });

  test("on a slope, the bot walks down it out of the cloud", async () => {
    await h.wearIron();
    // A ramp of end stone three wide, as the ground at a pillar's foot, from 6 up at x 0 down to the floor at x 6.
    for (let i = 0; i < 6; i++) await h.fill(arena.at(i, 0, -1), arena.at(i, 5 - i, 1), "end_stone");
    const top = arena.at(0, 6, 0);
    await h.run(`tp {bot} ${top.x + 0.5} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && arena.bot.entity.position.y > top.y - 0.1, "the bot on the ramp");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    await cloudAt(top);
    const detail = await breathEvent(cursor);
    assert.match(detail, /out of the breath at/, detail);
    // Two blocks lower is out of the cloud's reach: its box is half a block high at its own y, and
    // the bot's box (1.8 high) then ends 0.2 under it.
    assert.ok(arena.bot.entity.position.y < top.y - 1.5 && arena.bot.entity.position.x - top.x > 1.5, `down the ramp: x ${(arena.bot.entity.position.x - top.x).toFixed(1)}, y ${(arena.bot.entity.position.y - top.y).toFixed(1)} from its top`);
  });
});

describe("the dragon's breath at the edge of a block", () => {
  const cloudAt = (p: { x: number; y: number; z: number }, waitTicks?: number): Promise<string> =>
    h.run(`summon minecraft:area_effect_cloud ${p.x} ${p.y} ${p.z} {Radius:3.0f,Duration:600,RadiusPerTick:0.007f,${waitTicks === undefined ? "" : `WaitTime:${waitTicks},`}potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
  const breathEvent = async (cursor: number): Promise<string> => {
    await eventually(() => reflexes(cursor).some((e) => e.name === "out_of_breath"), "out of the breath", 12000);
    await sleep(800);
    return reflexes(cursor).find((e) => e.name === "out_of_breath")?.detail ?? "";
  };
  /** Stands the bot 0.1 past the east face of the block at `top` (minus one), its middle over the air, as the pathfinder leaves it when a bridging step is cut short. */
  const pastTheEdge = async (top: { x: number; y: number; z: number }): Promise<void> => {
    await h.run(`tp {bot} ${top.x + 1.1} ${top.y} ${top.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - top.y) < 0.1, "the bot at the edge");
    assert.equal(Math.floor(arena.bot.entity.position.x), top.x + 1, "its middle is over the air");
  };

  test("at the end of a one-wide bridge in the air, the middle over the air: back to the middle, then one block up", async () => {
    await h.wearIron();
    await h.give("cobblestone", 8);
    // g1 4e: a cloud on a pathfinder bridge ten up, the bot at x .1 of its last block (64.1,
    // 70, -31.5): "stayed" 22 times until dead. Here four up, nothing under the bridge.
    await h.fill(arena.at(-4, 4, 0), arena.at(0, 4, 0), "cobblestone");
    const top = arena.at(0, 5, 0);
    await pastTheEdge(top);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    await cloudAt({ x: top.x + 1.1, y: top.y, z: top.z + 0.5 });
    const detail = await breathEvent(cursor);
    assert.match(detail, /out of the breath at/, detail);
    assert.ok(arena.bot.entity.position.y > top.y + 0.5, `one up: y ${(arena.bot.entity.position.y - top.y).toFixed(1)} from the bridge top; ${detail}`);
  });

  test("at the edge of a tower top with no blocks left: back to the middle, then two down", async () => {
    await h.wearIron();
    await h.give("diamond_pickaxe");
    // g1 4e: (23.1, 65, 24.5) at the edge of a tower, no cobblestone left: "stayed" until dead.
    await h.fill(arena.at(0, 0, 0), arena.at(0, 4, 0), "cobblestone");
    const top = arena.at(0, 5, 0);
    await pastTheEdge(top);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const track = trackOf(top);
    await cloudAt({ x: top.x + 1.1, y: top.y, z: top.z + 0.5 }, BREATH_WAIT_TICKS);
    const detail = await breathEvent(cursor);
    track.stop();
    assert.match(detail, /out of the breath at/, detail);
    assert.ok(arena.bot.entity.position.y < top.y - 1.5 && arena.bot.entity.position.y > top.y - 2.5, `two down: y ${(arena.bot.entity.position.y - top.y).toFixed(1)} from the tower top; ${detail}; track ${track.text()}`);
  });
});

describe("the dragon's breath where the bot has dug", () => {
  /** A cloud as a dragon fireball leaves it: radius 3, growing to 7 over its 30 s. */
  const cloudAt = (p: { x: number; y: number; z: number }): Promise<string> =>
    h.run(`summon minecraft:area_effect_cloud ${p.x} ${p.y} ${p.z} {Radius:3.0f,Duration:600,RadiusPerTick:0.00667f,potion_contents:{potion:"minecraft:harming"},custom_particle:{type:"dragon_breath"}}`);
  const killClouds = (): Promise<string> => h.run(`kill @e[type=minecraft:area_effect_cloud,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..40]`);
  /** The first out_of_breath line after `cursor` that is not "stayed", or the last line when there is none within the time. */
  const wayOut = async (cursor: number, ms = 12000): Promise<string> => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline && arena.bot.health > 0) {
      const out = reflexes(cursor).find((e) => e.name === "out_of_breath" && !/stayed/.test(e.detail));
      if (out) return out.detail;
      await sleep(100);
    }
    const all = reflexes(cursor).filter((e) => e.name === "out_of_breath");
    return all[all.length - 1]?.detail ?? "no out_of_breath event";
  };

  test("in a pocket under end stone on an obsidian floor (no room up, no digging down, no cell clear on foot), it digs its way out", async () => {
    await h.wearIron();
    await h.give("diamond_pickaxe");
    await h.give("end_stone", 16);
    // g1 review `R373` run 3 and `R381` run 6: collecting end stone in the pocket at the
    // arrival platform (obsidian under it, the island's underside over it), a fireball's cloud a
    // block above the feet: "up: end_stone above the head; down: ...; walk: no cell clear of the
    // clouds within 14 steps of walkable ground", stayed until dead.
    await h.fill(arena.at(-6, 0, -6), arena.at(6, 6, 6), "end_stone");
    await h.fill(arena.at(-2, 1, -2), arena.at(2, 1, 2), "obsidian");
    await h.fill(arena.at(-2, 2, -2), arena.at(2, 3, 2), "air");
    const feet = arena.at(0, 2, 0);
    await h.run(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - feet.y) < 0.1, "the bot in the pocket");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    // old4 (docs/phases/old4.md): the moves the server sent back and the track, for a red's words (the line's deaths here:
    // the climb's jumps moved back 6 or 7 times a try under a head block the server still had).
    const track = trackOf(feet);
    let forced = 0;
    const onForced = (): void => {
      forced++;
    };
    arena.bot.on("forcedMove", onForced);
    try {
      await cloudAt({ x: feet.x + 0.5, y: feet.y + 1, z: feet.z + 0.5 });
      const detail = await wayOut(cursor);
      track.stop();
      const said = `${detail}; forced ${forced}; over the head ${arena.bot.blockAt(new Vec3(feet.x, feet.y + 2, feet.z))?.name}; track ${track.text()}`;
      assert.match(detail, /out of the breath at/, said);
      assert.ok(arena.bot.health > 0, `alive; ${said}`);
    } finally {
      track.stop();
      arena.bot.removeListener("forcedMove", onForced);
      await killClouds();
    }
  });

  test("at the bottom of a pit with clouds above it, at its feet and below, it climbs out of them", async () => {
    await h.wearIron();
    await h.give("diamond_pickaxe");
    await h.give("end_stone", 16);
    // g1 review `R373` run 1: in the pit its collecting had dug, "up: clouds one and two
    // blocks up as well; down: another cloud two blocks down; walk: no cell clear of the clouds
    // within 14 steps", stayed until dead. A pit three deep, a cloud at its rim, one at the feet,
    // one under the floor.
    await h.fill(arena.at(-6, 0, -6), arena.at(6, 5, 6), "end_stone");
    await h.fill(arena.at(-1, 3, -1), arena.at(1, 5, 1), "air");
    const feet = arena.at(0, 3, 0);
    await h.run(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - feet.y) < 0.1, "the bot in the pit");
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    try {
      await cloudAt({ x: feet.x + 2.5, y: feet.y + 2, z: feet.z + 0.5 });
      await cloudAt({ x: feet.x + 0.5, y: feet.y - 2, z: feet.z + 0.5 });
      await cloudAt({ x: feet.x + 0.5, y: feet.y, z: feet.z + 0.5 });
      const detail = await wayOut(cursor);
      assert.match(detail, /out of the breath at/, detail);
      assert.ok(arena.bot.health > 0, "alive");
    } finally {
      await killClouds();
    }
  });

  test("a program that is walking out of a cloud is left to walk out, not cut short by the reflex", async () => {
    await h.wearIron();
    // g1 review: every program that would have walked away (goTo) was interrupted by the reflex
    // after 0.1 to 0.9 s for a move of its own that left the bot in the cloud.
    arena.body.reflexes.start();
    const goal = arena.at(10, 0, 0);
    const program = arena.body.runProgram(`return await mc.goTo({ x: ${goal.x + 0.5}, z: ${goal.z + 0.5} }, { range: 0.5 });`, { timeoutMs: 30000 });
    try {
      await eventually(() => arena.bot.entity.position.x > arena.origin.x + 1.2, "the bot on its way", 6000);
      const p = arena.bot.entity.position;
      // old4 (docs/phases/old4.md): the cloud at x 1.25, where the bot has just been, not at its place as the poll found it.
      // The bot sprints 0.28 a tick, so the poll found it at x 1.31 or 1.58, and the reflex looks at a cloud as it comes: from
      // 1.31 the first cell out of the cloud (its radius in 5 s and a block) was 5 cells on, 3 s by programWalkingOut's count,
      // let walk at full health; from 1.58 it was 6, 3.4 s, which no health passes (4f: more than 4 hits of 4 and one to
      // spare). 20 runs with the place written down: 17 summoned at 1.31, all green; 3 at 1.58, all cut at the cloud's spawn.
      await cloudAt({ x: arena.origin.x + 1.25, y: arena.origin.y, z: p.z });
      const result = await program;
      assert.equal(result.status, "ok", JSON.stringify({ error: result.error, events: result.events.filter((e) => e.type === "reflex") }));
      assert.ok(arena.bot.entity.position.x > arena.origin.x + 8, `at the goal: x ${(arena.bot.entity.position.x - arena.origin.x).toFixed(1)}`);
    } finally {
      await program.catch(() => undefined);
      await killClouds();
    }
  });

  test("a program that would tower up through a cloud hanging over the bot does not: it waits for the cloud, no hit", async () => {
    await h.wearIron();
    await h.give("diamond_pickaxe");
    await h.give("cobblestone", 32);
    // 4f round 1 run 1: a cloud hung 2.4 over the arrival platform, under the island's edge; the
    // model's goTo towered up into it, the reflex let that walk go on as a way out (above the cloud
    // is out of it), and the bot died in it 5.8 s later. Here a shaft seven deep, the way out up
    // through the cloud.
    await h.fill(arena.at(-1, 0, -1), arena.at(1, 6, 1), "stone");
    await h.fill(arena.at(0, 0, 0), arena.at(0, 6, 0), "air");
    const feet = arena.at(0, 0, 0);
    await h.run(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
    await eventually(() => arena.bot.entity.onGround && Math.abs(arena.bot.entity.position.y - feet.y) < 0.1, "the bot in the shaft");
    const cursor = arena.body.events.cursor();
    try {
      await cloudAt({ x: feet.x + 0.5, y: feet.y + 2.4, z: feet.z + 0.5 });
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "area_effect_cloud"), "the cloud at the client");
      arena.body.reflexes.start();
      let lowest = arena.bot.health;
      const timer = setInterval(() => {
        lowest = Math.min(lowest, arena.bot.health);
      }, 50);
      let result: Awaited<ReturnType<typeof arena.body.runProgram>>;
      try {
        result = await arena.body.runProgram(`return await mc.goTo({ x: ${feet.x}, y: ${feet.y + 7}, z: ${feet.z} }, { range: 0 });`, { timeoutMs: 30000 });
        await sleep(1500);
      } finally {
        clearInterval(timer);
      }
      const lines = reflexes(cursor).filter((e) => e.name === "out_of_breath").map((e) => e.detail);
      // Before 4p the goTo towered up into the cloud and the reflex took over (at most one hit).
      // Since 4p the pathfinder never steps into a cloud the bot is not in, as into fire: no way up
      // but through it, so the goTo waits for it to go (its 30 s outlast the program's here). No hit.
      assert.ok(result.status === "timeout" || result.status === "error", `${result.status}: ${JSON.stringify(result.error)}; ${lines.join(" | ")}`);
      assert.ok(!lines.some((l) => /left to the program/.test(l)), lines.join(" | "));
      assert.ok(lowest >= 19.5, `no hit: health down to ${lowest}; ${lines.join(" | ")}`);
    } finally {
      await killClouds();
    }
  });

  test("a cloud lying in the block under the feet, whose box does not reach the bot, does not set the reflex off", async () => {
    await h.wearIron();
    // g1 4e round 2 run 4: 94 "stayed" with health 20 all along, a cloud at y 52.4 under feet at 53.
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const p = arena.bot.entity.position;
    try {
      await cloudAt({ x: p.x, y: arena.origin.y - 0.58, z: p.z });
      await sleep(3000);
      assert.deepEqual(reflexes(cursor).filter((e) => e.name === "out_of_breath"), []);
      assert.equal(arena.bot.health, 20, "not hurt");
    } finally {
      await killClouds();
    }
  });

  test("out of a growing cloud, the bot goes past the radius it will have, and the cloud does not catch up with it", async () => {
    await h.wearIron();
    // A fireball's cloud grows from 3 to 7 in its 30 s. A cell clear of the radius it has now is in
    // it again a few seconds later; the bot goes where the radius it will have in 15 s does not reach.
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const p = arena.bot.entity.position.clone();
    try {
      await cloudAt({ x: p.x, y: arena.origin.y, z: p.z });
      const first = await wayOut(cursor);
      assert.match(first, /out of the breath at/, first);
      await sleep(22000);
      const all = reflexes(cursor).filter((e) => e.name === "out_of_breath");
      assert.equal(all.length, 1, all.map((e) => e.detail).join(" | "));
      assert.ok(arena.bot.health >= 20, `not hurt: health ${arena.bot.health}`);
    } finally {
      await killClouds();
    }
  });

  test("goTo walks round a cloud rather than through it when there is room", async () => {
    await h.wearIron();
    // g1 4e round 2 run 4: after the reflex had the bot out, the model's goTo led back down
    // through the cloud, a hit each time, until dead. Reflexes off: this is the pathfinder's own way.
    const start = arena.at(-9, 0, 0);
    await h.run(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5}`);
    await eventually(() => Math.abs(arena.bot.entity.position.x - (start.x + 0.5)) < 0.3, "the bot at the start");
    const centre = { x: arena.origin.x + 0.5, y: arena.origin.y, z: arena.origin.z + 0.5 };
    try {
      await cloudAt(centre);
      await eventually(() => Object.values(arena.bot.entities).some((e) => e.name === "area_effect_cloud"), "the cloud at the client");
      let closest = 99;
      const timer = setInterval(() => {
        const q = arena.bot.entity.position;
        closest = Math.min(closest, Math.hypot(q.x - centre.x, q.z - centre.z));
      }, 50);
      const goal = arena.at(9, 0, 0);
      try {
        await goTo(arena.body.context(), { x: goal.x + 0.5, z: goal.z + 0.5 }, { range: 0.5 });
      } finally {
        clearInterval(timer);
      }
      assert.ok(closest > 3.3, `kept out of the cloud: ${closest.toFixed(1)} from its middle at the closest`);
      assert.equal(arena.bot.health, 20, "not hurt");
    } finally {
      await killClouds();
    }
  });
});

describe("an enderman when the climb fails", () => {
  test("an angry enderman already on the bot is fought at once, not climbed away from", async () => {
    await h.give("iron_sword");
    await h.give("cobblestone", 16);
    await h.wearIron();
    // old4b (docs/phases/old4b.md): the shield in the off hand, as old4 gave the drill under the ceiling (below: 7f, 10l, 22e,
    // 21b, the rules younger than these drills of 4b). With the enderman angry by the game's flag (angryEnderman, old4b) it
    // strikes from the first second, and the fight at health 7 without a shield was lost (surv20c rep 15: "climb_away: health
    // 7/20 with enderman 3.7 blocks away; stopped: the bot died"); with it, 40 of 40 in the round's diagnostic copy alive.
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await littleSaturation();
    const enderman = await angryEnderman();
    // e1: a climb under one 1.6 blocks off died within 4 s, before the fight could start. On the bot: within 4 (reflexes.ts
    // CLIMB_ONLY_BEYOND, no climb begun from nearer).
    const { hits, cursor } = await lowHealthAgainst(enderman, 4000, 4);
    assert.ok(hits >= 1, `hit it ${hits} times within 4 s: ${JSON.stringify(reflexes(cursor))}`);
    await enderFightEnded(cursor, /on the bot, no time to climb; fought on/);
  });

  test("at low health with no blocks to climb on, the bot does not stand still while the enderman hits it", async () => {
    await h.give("iron_sword");
    await h.wearIron();
    // old4b (docs/phases/old4b.md): the shield in the off hand, as old4 gave the drill under the ceiling (below: 7f, 10l, 22e,
    // 21b, the rules younger than these drills of 4b). With the enderman angry by the game's flag (angryEnderman, old4b) it
    // strikes from the first second, and the fight at health 7 without a shield was lost (surv20c rep 15: "climb_away: health
    // 7/20 with enderman 3.7 blocks away; stopped: the bot died"); with it, 40 of 40 in the round's diagnostic copy alive.
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    await littleSaturation();
    const enderman = await angryEnderman();
    const { hits, moved, cursor } = await lowHealthAgainst(enderman, 12000);
    // Standing still is 0 hits and 0 blocks moved; fighting it is a hit, or steps after it.
    assert.ok(hits >= 1 || moved >= 2, `hit it ${hits} times, moved ${moved.toFixed(1)} blocks: ${JSON.stringify(reflexes(cursor))}`);
    // Two blocks off it is on the bot: fought at once, without looking for blocks first.
    await enderFightEnded(cursor, /(no blocks to climb on|on the bot, no time to climb); fought on/);
  });

  test("at low health under a ceiling three up, the bot does not stand still while the enderman hits it", async () => {
    await h.give("iron_sword");
    await h.give("cobblestone", 16);
    await h.wearIron();
    // old4 (docs/phases/old4.md): a shield in the off hand, as a bot in iron carries one by the rules younger than this drill
    // (4b): 7f (6391284f, 2026-11-22: the first shield from the first iron, into the off hand), the owner's word of 10l
    // (2026-11-25: against an angry enderman the shield up until its blow, then the sword) and of 22e (2026-12-07: never stand
    // without a shield where fighting is allowed); 21b kept the fight from an enderman at low health on its shielded fight.
    // Without it, under the ceiling, the fight at 7 was lost in 3 of 20 runs (2 or 3 of its blows taken in the others, health
    // 1 to 4 at the end); with it 8 of 8 killed it, none of its blows taken (health 8 or 9).
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
    // Room for an enderman (2.9 high), none for a pillar. Only over the fight: across the whole
    // arena any teleport would put the enderman on top of it, out of reach.
    await h.fill(arena.at(-3, 3, -3), arena.at(3, 3, 3), "stone");
    await littleSaturation();
    const enderman = await angryEnderman();
    const { hits, moved, cursor } = await lowHealthAgainst(enderman, 12000);
    // Standing still is 0 hits and 0 blocks moved; fighting it is a hit, or steps after it.
    assert.ok(hits >= 1 || moved >= 2, `hit it ${hits} times, moved ${moved.toFixed(1)} blocks: ${JSON.stringify(reflexes(cursor))}`);
    // No pillar was started under it (the fight can still be lost: the bot's inventory says nothing then).
    await enderFightEnded(cursor, /(no room above to climb|on the bot, no time to climb); fought on/);
  });
});

describe("the overworld on the way to the Nether (5s)", () => {
  // 5p's r1 R168 at 1,812 s: "doomed to fall by Skeleton", an arrow's push off a drop of 6.3 at
  // health 1.5, in take_cover's walk. A shelf 7 high in the arena (its top at y 6, the feet at 7, the
  // floor's feet at 0): a walk along its east edge at health 2 keeps a step back from it; at full
  // health (a drop of 7 hurts 4) it goes along the edge, as before.
  for (const low of [true, false]) {
    test(`a walk along the edge of a 7 drop at health ${low ? 2 : 20}: ${low ? "a step back from it all the way" : "along the edge (the control)"}`, async (t) => {
      await h.fill(arena.at(-10, 0, -10), arena.at(0, 6, 10), "stone");
      await h.run(`tp {bot} ${arena.origin.x + 0.5} ${arena.origin.y + 7} ${arena.origin.z - 8 + 0.5}`);
      await eventually(() => Math.abs(arena.bot.entity.position.y - (arena.origin.y + 7)) < 0.1 && arena.bot.entity.onGround, "on the shelf", 10000);
      if (low) {
        await littleSaturation();
        await hurtTo(2);
      }
      let onEdge = 0;
      let samples = 0;
      let least = arena.bot.health;
      const timer = setInterval(() => {
        const p = arena.bot.entity.position;
        least = Math.min(least, arena.bot.health);
        if (Math.abs(p.z - (arena.origin.z + 0.5)) <= 5) {
          samples += 1;
          if (Math.floor(p.x) === arena.origin.x) onEdge += 1;
        }
      }, 50);
      try {
        await goTo(ctx(), { x: arena.origin.x, y: arena.origin.y + 7, z: arena.origin.z + 8 }, { range: 1, timeoutMs: 30000 });
      } finally {
        clearInterval(timer);
      }
      t.diagnostic(`health ${Math.round(least * 10) / 10} at least; ${onEdge} of ${samples} samples in the middle on the edge column; at ${JSON.stringify(arena.bot.entity.position)}`);
      assert.ok(samples >= 5, `${samples} samples in the middle`);
      assert.ok(arena.bot.entity.position.y > arena.origin.y + 6, "still on the shelf");
      if (low) assert.ok(onEdge <= 1, `${onEdge} of ${samples} samples on the edge column`);
      else assert.ok(onEdge >= samples / 2, `the control: ${onEdge} of ${samples} samples on the edge column`);
    });
  }

  test("the inventory down to 2 free slots with 576 cobbled deepslate and other spoil: the spoil thrown out, 128 cobblestone kept, not picked up again", async (t) => {
    const bot = arena.bot;
    const { freeSlots } = await import("./junk");
    // 5m's review r1 R060 at 2,760 s, in short: the spoil, and the kit's own things in the rest.
    await h.give("cobbled_deepslate", 576);
    await h.give("cobblestone", 192);
    await h.give("tuff", 128);
    await h.give("gravel", 32);
    await h.give("pointed_dripstone", 6);
    for (const item of ["iron_sword", "iron_pickaxe", "iron_axe", "iron_shovel", "bow", "bucket", "water_bucket", "flint_and_steel", "shield", "crafting_table", "obsidian", "arrow", "cooked_beef", "oak_planks", "torch", "coal", "iron_ingot", "gold_ingot"]) await h.give(item, 1);
    const before = freeSlots(bot);
    assert.ok(before <= 2, `free slots ${before}`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "junk_out"), "the spoil thrown out", 10000);
    // A while for the thrown items to land, and to be picked up again if they were in reach.
    await sleep(4000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexes(cursor).map((e) => `${e.name}: ${e.detail}`);
    const after = freeSlots(bot);
    const count = (name: string): number => inventoryCount(bot, name);
    t.diagnostic(`free slots ${before} to ${after}; cobblestone ${count("cobblestone")}, cobbled_deepslate ${count("cobbled_deepslate")}, tuff ${count("tuff")}, gravel ${count("gravel")}, pointed_dripstone ${count("pointed_dripstone")}, obsidian ${count("obsidian")}; ${lines.join(" | ")}`);
    assert.equal(count("cobblestone"), 128);
    assert.equal(count("cobbled_deepslate"), 0);
    assert.equal(count("tuff"), 0);
    assert.equal(count("gravel"), 16);
    assert.equal(count("pointed_dripstone"), 0);
    assert.equal(count("obsidian"), 1);
    assert.equal(count("shield"), 1);
    assert.ok(after >= 14, `free slots after: ${after}`);
  });

  test("stone dug with an iron and a diamond pickaxe carried: the iron one wears, the diamond one not; obsidian with the diamond one", async (t) => {
    const bot = arena.bot;
    await h.give("iron_pickaxe", 1);
    await h.give("diamond_pickaxe", 1);
    for (const dx of [2, 3, 4]) await h.setBlock(arena.at(dx, 0, 0), "stone");
    await h.setBlock(arena.at(2, 0, 2), "obsidian");
    const uses = (name: string): number => {
      const item = bot.inventory.items().find((i) => i.name === name) ?? (bot.heldItem?.name === name ? bot.heldItem : null);
      return (item as { durabilityUsed?: number } | null)?.durabilityUsed ?? 0;
    };
    const run = await arena.body.runProgram(`for (const dx of [2, 3, 4]) await mc.mine({ x: ${arena.origin.x} + dx, y: ${arena.origin.y}, z: ${arena.origin.z} }); await mc.mine({ x: ${arena.origin.x + 2}, y: ${arena.origin.y}, z: ${arena.origin.z + 2} }); return mc.inventory();`, { timeoutMs: 60000 });
    t.diagnostic(`${run.status} ${run.error ?? ""}; iron worn ${uses("iron_pickaxe")}, diamond worn ${uses("diamond_pickaxe")}; ${JSON.stringify(run.value)}`);
    assert.equal(run.status, "ok");
    assert.ok(uses("iron_pickaxe") >= 3, `iron worn ${uses("iron_pickaxe")}`);
    assert.equal(uses("diamond_pickaxe"), 1, "the diamond one only for the obsidian");
    assert.equal(inventoryCount(bot, "obsidian"), 1);
  });

  // 7o (z1v-s6b: the defend reflex's fight and chase with a stone sword, a second bear, dead): answered, never fought on the
  // ground: up a pillar out of its reach where one can go up, else away (bearAnswer.ts). Here no blocks: away.
  test("a polar bear hitting the bot: answered by the reflexes (5s: before, an animal to them, never answered; 7o: away from it or up a pillar, not fought on the ground)", async (t) => {
    const bot = arena.bot;
    await h.give("iron_sword");
    await h.wearIron();
    const spot = arena.at(3, 0, 0);
    await h.run(`summon minecraft:polar_bear ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => nearbyEntities(bot, { name: "polar_bear", maxDistance: 8 }).length === 1, "the polar bear");
    const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
    if (sword) await bot.equip(sword, "hand");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    // Its hit on the bot, as the server tells it (a damage command "by" the bear: the bot learns the
    // attacker; the bear's own anger is the game's, not under test here).
    await h.run(`damage {bot} 3 minecraft:mob_attack by @e[type=minecraft:polar_bear,limit=1,sort=nearest,x=${spot.x},y=${spot.y},z=${spot.z},distance=..6]`);
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline && !reflexes(cursor).some((e) => (e.name === "flee" || e.name === "bear_pillar") && /polar_bear/.test(e.detail))) await sleep(200);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexes(cursor).map((e) => `${e.name}: ${e.detail}`);
    t.diagnostic(`health ${bot.health}; ${lines.join(" | ")}`);
    await h.run(`kill @e[type=minecraft:polar_bear,x=${arena.origin.x},y=${arena.origin.y},z=${arena.origin.z},distance=..40]`);
    assert.ok(lines.some((l) => /^(flee|bear_pillar): .*polar_bear/.test(l)), lines.join(" | "));
    assert.ok(!lines.some((l) => /^defend: .*polar_bear/.test(l)), `not fought: ${lines.join(" | ")}`);
  });

  test("the same inventory in a 1-wide tunnel 2 long each way: nothing thrown out (it would lie at the feet); the tunnel opened to the east, thrown out along it, still out 4 s later", async (t) => {
    const bot = arena.bot;
    const { freeSlots } = await import("./junk");
    // 5s's second r1 run: six throws in two minutes at the foot of a digDown stair and in a tunnel, all picked up again.
    await h.fill(arena.at(-3, 0, -1), arena.at(3, 2, 1), "stone");
    await h.fill(arena.at(-2, 0, 0), arena.at(2, 1, 0), "air");
    await h.give("cobbled_deepslate", 576);
    await h.give("cobblestone", 192);
    await h.give("tuff", 128);
    // old4 (docs/phases/old4.md): one more thing carried (bread, as the test after this one), 1 free: since 7f (early_gear.ts,
    // 2026-11-22) the body puts a carried shield into the off hand at once, and the inventory of 2 free then had 3, no more
    // the full one (junk.ts FULL_AT_FREE 2) the spoil goes out of: nothing thrown when the tunnel opened (red since 7f).
    for (const item of ["iron_sword", "iron_pickaxe", "iron_axe", "iron_shovel", "bow", "bucket", "water_bucket", "flint_and_steel", "shield", "crafting_table", "obsidian", "arrow", "cooked_beef", "oak_planks", "torch", "coal", "iron_ingot", "gold_ingot", "gravel", "string", "bread"]) await h.give(item, 1);
    assert.ok(freeSlots(bot) <= 1, `free slots ${freeSlots(bot)}`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const thrown = (): boolean => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "junk_out");
    // Past the 20 s the reflex waits after the test before's throw, and 6 s more.
    await sleep(26000);
    const inTunnel = thrown();
    await h.fill(arena.at(3, 0, 0), arena.at(3, 1, 0), "air");
    // old4: the reactions said when no throw came (the line's failure gave only the timeout).
    await eventually(thrown, "the spoil thrown out along the opened tunnel", 10000).catch((error: unknown) => {
      throw new Error(`${error instanceof Error ? error.message : String(error)}; thrown in the closed tunnel: ${inTunnel}; free slots ${freeSlots(bot)}; reactions: ${reflexes(cursor).map((e) => `${e.name}: ${e.detail}`).join(" | ") || "none"}`);
    });
    await sleep(4000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexes(cursor).map((e) => `${e.name}: ${e.detail}`);
    const after = freeSlots(bot);
    t.diagnostic(`thrown in the closed tunnel: ${inTunnel}; free slots after ${after}; cobbled_deepslate ${inventoryCount(bot, "cobbled_deepslate")}; ${lines.join(" | ")}`);
    assert.equal(inTunnel, false, "nothing thrown out in the closed tunnel");
    assert.equal(inventoryCount(bot, "cobbled_deepslate"), 0);
    assert.ok(after >= 13, `free slots after: ${after}`);
  });

  test("the same inventory while a program runs: nothing thrown out beside it; once it has ended, the spoil out and still out 4 s later", async (t) => {
    const bot = arena.bot;
    const { freeSlots } = await import("./junk");
    await h.give("cobbled_deepslate", 576);
    await h.give("cobblestone", 192);
    await h.give("tuff", 128);
    for (const item of ["iron_sword", "iron_pickaxe", "iron_axe", "iron_shovel", "bow", "bucket", "water_bucket", "flint_and_steel", "shield", "crafting_table", "obsidian", "arrow", "cooked_beef", "oak_planks", "torch", "coal", "iron_ingot", "gold_ingot", "gravel", "string", "bread"]) await h.give(item, 1);
    // 1 free (the shield may go to the off hand when the program starts, one more).
    const before = freeSlots(bot);
    assert.ok(before <= 1, `free slots ${before}`);
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const thrown = (): boolean => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "junk_out");
    // A program that holds the bot 6 s, its hand free all the while (5s's first r1 run threw beside a digDown's).
    const run = await arena.body.runProgram("await mc.wait(6000); return mc.observe().freeSlots;", { timeoutMs: 20000 });
    const during = thrown();
    // Within the 20 s after the test before's throw the reflex waits (JUNK_AGAIN_MS).
    const { junkWanted } = await import("./junk");
    const seen: string[] = [];
    const until = Date.now() + 30000;
    while (!thrown() && Date.now() < until) {
      seen.push(`${arena.body.busy ? "busy" : "free"} ${freeSlots(bot)} ${junkWanted(bot) ? "wanted" : "not"}`);
      await sleep(1000);
    }
    assert.ok(thrown(), `not thrown out after the program: ${[...new Set(seen)].join(", ")}; ${reflexes(cursor).map((e) => `${e.name}: ${e.detail}`).join(" | ")}`);
    await sleep(4000);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    const lines = reflexes(cursor).map((e) => `${e.name}: ${e.detail}`);
    const after = freeSlots(bot);
    t.diagnostic(`the program: ${run.status}, ${JSON.stringify(run.value)} free; thrown during it: ${during}; free slots ${before} to ${after}; ${lines.join(" | ")}`);
    assert.equal(run.status, "ok");
    assert.equal(during, false, "nothing thrown out beside the program");
    assert.equal(inventoryCount(bot, "cobbled_deepslate"), 0);
    assert.equal(inventoryCount(bot, "cobblestone"), 128);
    assert.ok(after >= 13, `free slots after: ${after}`);
  });
});
