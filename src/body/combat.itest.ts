// Integration tests for ranged combat and hard targets: the bow at a still and a moving target,
// the reflex that shoots back, a target that teleports, and endermen. Same server and arena as
// body.itest.ts. Run with: npm run test:body
// chk3c (docs/phases/chk3c.md): "shot at by a blaze from afar" starts the reflexes at the blaze's first hit. A salvo that missed
// is answered by 20c2's cover (farBlaze.ts walkOnKnobs.afterSalvo), the owner's word of 2026-12-04: after a far blaze's first
// salvo the bot does not stand and get shot, it gets out of the blaze's sight. The test's case is the hit (its fireball by
// command when the blaze's own have missed for COMBAT_FIRST_HIT_MS, 60 s by default).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { clearShot, shoot } from "./archery";
import { attack, shootTarget } from "./combat";
import { ActionError } from "./errors";
import { inventoryCount } from "./items";
import { nearbyEntities } from "./observe";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import { lastAttacker } from "./threats";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ctx = () => arena.body.context(new AbortController().signal);
const entityNamed = (name: string): Entity | undefined => {
  const [info] = nearbyEntities(arena.bot, { name, maxDistance: 40 });
  return info ? arena.bot.entities[info.id] : undefined;
};

before(async () => {
  arena = await openArena("CombatTestBot");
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

/** The bot at the south end of the arena, facing north, where the targets stand. */
async function toSouthEnd(): Promise<void> {
  const p = arena.at(0, 0, 8);
  await h.run(`tp {bot} ${p.x + 0.5} ${p.y} ${p.z + 0.5} 180 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.z - (p.z + 0.5)) < 0.3, "the bot at the south end");
}

describe("the bow", () => {
  test("shoots a still target 18 blocks off dead, counting hits and arrows", async () => {
    await toSouthEnd();
    await h.give("bow");
    await h.give("arrow", 16);
    const spot = arena.at(0, 0, -10);
    // A husk does not burn in the sun; with no AI it stands still.
    await h.run(`summon minecraft:husk ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b}`);
    await eventually(() => entityNamed("husk") !== undefined, "the husk");
    const result = await shoot(ctx(), entityNamed("husk") as Entity, { shots: 10 });
    assert.equal(result.killed, true, JSON.stringify(result));
    assert.ok(result.hits >= 2 && result.hits <= result.shots, JSON.stringify(result));
    assert.equal(result.arrowsUsed, result.shots);
    assert.equal(inventoryCount(arena.bot, "arrow"), 16 - result.shots);
  });

  test("leads a target that walks across the line of fire", async () => {
    await toSouthEnd();
    await h.give("bow");
    await h.give("arrow", 16);
    const start = arena.at(-10, 0, -10);
    await h.run(`summon minecraft:husk ${start.x + 0.5} ${start.y} ${start.z + 0.5} {NoAI:1b,Tags:["mover"],Health:100f,attributes:[{id:"minecraft:max_health",base:100.0}]}`);
    await eventually(() => entityNamed("husk") !== undefined, "the husk");
    // 0.12 blocks a tick east, a walking pace, all through the four shots (about 8 s): the arrow
    // needs some 6 ticks, so the aim must lead it by about a block, three times its half width.
    let x = -10;
    const mover = setInterval(() => {
      if (x >= 11) return;
      x += 0.12;
      void h.run("execute as @e[tag=mover] at @s run tp @s ~0.12 ~ ~").catch(() => undefined);
    }, 50);
    try {
      await sleep(400);
      // Four arrows: with the lead about two in three hit; without it every one passes behind.
      const result = await shoot(ctx(), entityNamed("husk") as Entity, { shots: 4 });
      assert.ok(result.hits >= 1, `hits ${result.hits} of ${result.shots} on a target walking 2.4 blocks a second`);
      assert.ok(x < 11, "still walking after the last shot");
    } finally {
      clearInterval(mover);
    }
  });

  test("no arrow flies while a neutral zombified piglin stands in the line of fire; once it is out of the way the bot shoots", async () => {
    await toSouthEnd();
    await h.give("bow");
    await h.give("arrow", 16);
    const spot = arena.at(0, 0, -10);
    await h.run(`summon minecraft:husk ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b}`);
    // Halfway, on the line: in n3 the piglin in front of a blaze took the
    // arrow, and the whole group came for the bot.
    const between = arena.at(0, 0, -1);
    // No AI: with it a fresh piglin wanders a block or two before anything holds it, off the line.
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, a body on the shot's line; its hand plays no part).
    await summonArmed(h.run, `summon minecraft:zombified_piglin ${between.x + 0.5} ${between.y} ${between.z + 0.5} {NoAI:1b,IsBaby:0b,PersistenceRequired:1b,Tags:["between"]}`);
    await eventually(() => entityNamed("husk") !== undefined && entityNamed("zombified_piglin") !== undefined, "the husk and the piglin");
    const husk = entityNamed("husk") as Entity;
    const piglin = entityNamed("zombified_piglin") as Entity;
    let piglinHurt = 0;
    const onHurt = (entity: Entity): void => {
      if (entity === piglin) piglinHurt += 1;
    };
    arena.bot.on("entityHurt", onHurt);
    try {
      await assert.rejects(
        shoot(ctx(), husk, { shots: 3, waitForLineMs: 2000 }),
        (e: unknown) => e instanceof ActionError && e.code === "unreachable" && /zombified_piglin .*line of fire/.test(e.message)
      );
      assert.equal(inventoryCount(arena.bot, "arrow"), 16, "no arrow was loosed");
      // It walks off the line a moment after the bot starts waiting: then the arrows fly.
      const shooting = shoot(ctx(), husk, { shots: 3, waitForLineMs: 6000 });
      await sleep(1500);
      await h.run(`tp @e[tag=between] ${between.x + 6.5} ${between.y} ${between.z + 0.5}`);
      const result = await shooting;
      assert.ok(result.hits >= 1, JSON.stringify(result));
    } finally {
      arena.bot.removeListener("entityHurt", onHurt);
    }
    assert.equal(piglinHurt, 0, "the piglin was never hit");
    assert.equal(nearbyEntities(arena.bot, { name: "zombified_piglin" })[0]?.kind, "neutral");
  });

  test("a neutral mob that walks into the line at every draw: attack gives up as out of reach, with no arrow counted", async () => {
    await h.give("iron_sword");
    await h.give("bow");
    await h.give("arrow", 16);
    const spot = arena.at(3, 5, 0);
    await h.run(`summon minecraft:husk ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,NoGravity:1b}`);
    // Halfway along the line while the bot draws, off to the side otherwise. It hovers, moved by command.
    const aside = arena.at(1, 2, 7);
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: NoAI, moved by command across the shot's line; its hand plays no part).
    await summonArmed(h.run, `summon minecraft:zombified_piglin ${aside.x + 0.5} ${aside.y} ${aside.z + 0.5} {NoAI:1b,NoGravity:1b,IsBaby:0b,Tags:["walker"]}`);
    await eventually(() => entityNamed("husk") !== undefined && entityNamed("zombified_piglin") !== undefined, "the husk and the piglin");
    const husk = entityNamed("husk") as Entity;
    let placedInLine = false;
    let draws = 0;
    const walker = setInterval(() => {
      const drawing = arena.bot.usingHeldItem;
      if (drawing === placedInLine) return;
      placedInLine = drawing;
      if (drawing) draws += 1;
      // The bot follows the husk while it fights: the line is wherever the bot is now.
      const b = arena.bot.entity.position;
      const mid = { x: (b.x + husk.position.x) / 2, y: (b.y + 1.52 + husk.position.y + 0.975) / 2 - 0.975, z: (b.z + husk.position.z) / 2 };
      const to = drawing ? mid : { x: aside.x + 0.5, y: aside.y, z: aside.z + 0.5 };
      void h.run(`tp @e[tag=walker] ${to.x.toFixed(2)} ${to.y.toFixed(2)} ${to.z.toFixed(2)}`).catch(() => undefined);
    }, 50);
    const started = Date.now();
    try {
      await assert.rejects(attack(ctx(), husk.id, { timeoutMs: 40000 }), (e: unknown) => e instanceof ActionError && e.code === "unreachable");
    } finally {
      clearInterval(walker);
    }
    assert.ok(draws >= 1, "a draw was started");
    assert.ok(Date.now() - started < 25000, `gave up after ${Math.round((Date.now() - started) / 1000)} s, not at the time limit`);
    assert.equal(inventoryCount(arena.bot, "arrow"), 16, "no arrow flew");
  });

  test("a mob behind a glass wall, within arm's length, is not hit", async () => {
    await h.give("iron_sword");
    // The bot shut in by glass (solid, seen through), a husk two blocks east behind it.
    const feet = arena.at(0, 0, 0);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) await h.fill(arena.at(dx, 0, dz), arena.at(dx, 1, dz), "glass");
    await h.setBlock(arena.at(0, 2, 0), "glass");
    await h.run(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5}`);
    const spot = arena.at(2, 0, 0);
    await h.run(`summon minecraft:husk ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => entityNamed("husk") !== undefined && h.nameAt(arena.at(1, 1, 0)) === "glass", "the husk behind the glass");
    const health = async (): Promise<number> => Number((await arena.cmd(`execute in minecraft:overworld run data get entity @e[type=minecraft:husk,limit=1,sort=nearest,x=${spot.x},y=${spot.y},z=${spot.z}] Health`)).replace(/^.*entity data: /, "").replace(/f$/, ""));
    const before = await health();
    // At the lowest level: the swing itself is refused.
    assert.throws(() => arena.bot.attack(entityNamed("husk") as Entity), (e: unknown) => e instanceof ActionError && /glass at .* is in the way/.test(e.message));
    await assert.rejects(attack(ctx(), (entityNamed("husk") as Entity).id, { timeoutMs: 9000, heal: false }), (e: unknown) => e instanceof ActionError);
    assert.equal(await health(), before, "not hurt through the glass");
  });

  test("attack shoots at a target that stays out of reach when a bow is carried", async () => {
    await h.give("iron_sword");
    await h.give("bow");
    await h.give("arrow", 16);
    // Five up: out of melee reach even from right below.
    const spot = arena.at(3, 5, 0);
    await h.run(`summon minecraft:husk ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,NoGravity:1b}`);
    await eventually(() => entityNamed("husk") !== undefined, "the floating husk");
    const result = await attack(ctx(), (entityNamed("husk") as Entity).id, { timeoutMs: 40000 });
    assert.equal(result.killed, "husk");
    assert.ok((result.arrowsShot ?? 0) >= 2, JSON.stringify(result));
  });
});

describe("a line to the target (4m)", () => {
  test("a blaze whose middle is hidden behind a wall is shot at the part that shows, from where the bot stands", async () => {
    await toSouthEnd();
    await h.give("bow");
    await h.give("arrow", 16);
    // A wall 3 high two blocks before the blaze: the line from the eyes to its middle meets the
    // wall's top at about 2.7, the line to its upper part passes over it (5e: 13 to 28 "no clear
    // shot" per Nether run, a blaze in sight).
    await h.fill(arena.at(-2, 0, -4), arena.at(2, 2, -4), "stone");
    const spot = arena.at(0, 0, -6);
    await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y + 2.1} ${spot.z + 0.5} {NoAI:1b,NoGravity:1b,PersistenceRequired:1b}`);
    await eventually(() => entityNamed("blaze") !== undefined && h.nameAt(arena.at(0, 2, -4)) === "stone", "the blaze behind the wall");
    const blaze = entityNamed("blaze") as Entity;
    assert.equal(clearShot(arena.bot, blaze), false, "the straight line to its middle is blocked");
    const from = arena.bot.entity.position.clone();
    const result = await shoot(ctx(), blaze, { shots: 6, waitForLineMs: 3000, moveForLine: false });
    assert.ok(result.hits >= 1, JSON.stringify(result));
    assert.ok(arena.bot.entity.position.distanceTo(from) < 0.5, "shot from where it stood");
  });

  test("a target behind a wall right before the bot: it steps to a spot with a line and shoots from there", async () => {
    await toSouthEnd();
    await h.give("bow");
    await h.give("arrow", 16);
    // A wall 3 wide and 3 high one block before the bot: no line from where it stands (5e: the block
    // in the way was within 2 blocks of the eyes in 55 of 156 "no clear shot"s).
    await h.fill(arena.at(-1, 0, 7), arena.at(1, 2, 7), "stone");
    const spot = arena.at(0, 0, -6);
    await h.run(`summon minecraft:husk ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => entityNamed("husk") !== undefined && h.nameAt(arena.at(0, 2, 7)) === "stone", "the husk beyond the wall");
    const husk = entityNamed("husk") as Entity;
    const from = arena.bot.entity.position.clone();
    const result = await shoot(ctx(), husk, { shots: 10, waitForLineMs: 3000 });
    assert.ok(result.hits >= 1, JSON.stringify(result));
    assert.ok(arena.bot.entity.position.distanceTo(from) >= 1, `stepped: from ${from} to ${arena.bot.entity.position}`);
    for (let dx = -1; dx <= 1; dx++) for (let dy = 0; dy <= 2; dy++) assert.equal(h.nameAt(arena.at(dx, dy, 7)), "stone", "walked round the wall, not through it");
  });

  test("with no spot within reach that has a line, it says so instead of walking off", async () => {
    await toSouthEnd();
    await h.give("bow");
    await h.give("arrow", 4);
    // Walled in on all four sides, 3 high, with a roof: nothing around has a line.
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) await h.fill(arena.at(dx, 0, 8 + dz), arena.at(dx, 2, 8 + dz), "stone");
    await h.setBlock(arena.at(0, 2, 8), "stone");
    const spot = arena.at(0, 0, -6);
    await h.run(`summon minecraft:husk ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,PersistenceRequired:1b}`);
    await eventually(() => entityNamed("husk") !== undefined, "the husk");
    await assert.rejects(shoot(ctx(), entityNamed("husk") as Entity, { shots: 2, waitForLineMs: 2000 }), (e: unknown) => e instanceof ActionError && /no clear shot at husk .* no spot within 6 blocks (has one either|with a line can be walked to)/.test(e.message));
    assert.equal(inventoryCount(arena.bot, "arrow"), 4, "no arrow into the wall");
  });
});

describe("end crystals and the dragon", () => {
  test("an end crystal high above is shot from below: one arrow destroys it, and attack refuses it", async () => {
    await h.give("iron_sword");
    await h.give("bow");
    await h.give("arrow", 16);
    // Over the open roof, 25 up and 8 off: as steep as the crystals on their pillars, beyond the 40 degrees of a long shot.
    await h.fill(arena.at(-12, 9, -12), arena.at(12, 9, 12), "air");
    const spot = arena.at(0, 25, -8);
    await h.run(`summon minecraft:end_crystal ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {ShowBottom:0b}`);
    await eventually(() => entityNamed("end_crystal") !== undefined, "the crystal");
    const crystal = entityNamed("end_crystal") as Entity;
    // Hit at arm's length it would explode beside the bot.
    await assert.rejects(attack(ctx(), crystal.id), (e: unknown) => e instanceof ActionError && e.code === "invalid_argument" && /explodes/.test(e.message));
    const result = await shoot(ctx(), crystal, { shots: 6 });
    assert.equal(result.killed, true, JSON.stringify(result));
    assert.ok(result.hits >= 1 && result.shots <= 6, JSON.stringify(result));
    assert.equal(entityNamed("end_crystal"), undefined, "gone");
  });

  test("after a crystal is shot, nothing is walked to: what lies there is what its explosion blew off", async () => {
    await h.give("bow");
    await h.give("arrow", 16);
    // A crystal in a ring of cobblestone, as in its cage of bars: the explosion blows some of it
    // off, and some of that drops. g1 4e: mc.shoot walked 28 blocks to the cage's bars on the
    // pillar top, the model dug down into the pillar from there, and a cloud killed the bot.
    const spot = arena.at(0, 0, -6);
    await h.fill(arena.at(-2, 0, -8), arena.at(2, 2, -4), "cobblestone");
    await h.fill(arena.at(-1, 0, -7), arena.at(1, 2, -5), "air");
    await h.fill(arena.at(0, 1, -4), arena.at(0, 2, -4), "air");
    await h.run(`summon minecraft:end_crystal ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {ShowBottom:0b}`);
    const from = arena.at(0, 0, 8);
    await h.run(`tp {bot} ${from.x + 0.5} ${from.y} ${from.z + 0.5} 180 0`);
    await eventually(() => entityNamed("end_crystal") !== undefined && Math.abs(arena.bot.entity.position.z - (from.z + 0.5)) < 0.3, "the crystal, and the bot 14 blocks off");
    const before = arena.bot.entity.position.clone();
    const result = await shootTarget(ctx(), (entityNamed("end_crystal") as Entity).id, { shots: 4, waitForLineMs: 2000 });
    assert.equal(result.killed, true, JSON.stringify(result));
    await sleep(1500);
    const drops = nearbyEntities(arena.bot, { name: "item", maxDistance: 40 }).length;
    assert.ok(arena.bot.entity.position.distanceTo(before) < 1, `stayed where it shot from: moved ${arena.bot.entity.position.distanceTo(before).toFixed(1)}, ${drops} drops about, ${JSON.stringify(result)}`);
  });

  test("a crystal on top of a pillar whose edge hides it from below is hit with a lobbed arrow", async () => {
    await h.give("bow");
    await h.give("arrow", 16);
    await h.fill(arena.at(-12, 9, -12), arena.at(12, 9, 12), "air");
    // A pillar of radius 2, 15 high, the crystal on bedrock on top, as on the main island.
    await h.fill(arena.at(-2, 0, -10), arena.at(2, 14, -6), "obsidian");
    await h.setBlock(arena.at(0, 15, -8), "bedrock");
    const spot = arena.at(0, 16, -8);
    await h.run(`summon minecraft:end_crystal ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {ShowBottom:0b}`);
    const from = arena.at(0, 0, 8);
    await h.run(`tp {bot} ${from.x + 0.5} ${from.y} ${from.z + 0.5} 180 0`);
    await eventually(() => entityNamed("end_crystal") !== undefined && Math.abs(arena.bot.entity.position.z - (from.z + 0.5)) < 0.3, "the crystal, and the bot 16 blocks off");
    const crystal = entityNamed("end_crystal") as Entity;
    // The straight line from the bow to the crystal's middle runs into the pillar's top edge.
    assert.equal(clearShot(arena.bot, crystal), false, "hidden from a straight shot");
    const result = await shoot(ctx(), crystal, { shots: 6, waitForLineMs: 2000 });
    assert.equal(result.killed, true, JSON.stringify(result));
  });

  test("a crystal shut in all round is no clear shot, and the block in the way is named", async () => {
    await h.give("bow");
    await h.give("arrow", 16);
    const spot = arena.at(0, 0, -8);
    // Glass all round and over it. (A roof of iron bars has gaps a lobbed arrow may pass.)
    await h.fill(arena.at(-2, 0, -10), arena.at(2, 3, -6), "glass");
    await h.fill(arena.at(-1, 0, -9), arena.at(1, 2, -7), "air");
    await eventually(() => h.nameAt(arena.at(0, 1, -6)) === "glass" && h.nameAt(arena.at(0, 3, -8)) === "glass", "the glass at the client");
    await h.run(`summon minecraft:end_crystal ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {ShowBottom:0b}`);
    await eventually(() => entityNamed("end_crystal") !== undefined, "the caged crystal");
    await assert.rejects(
      shoot(ctx(), entityNamed("end_crystal") as Entity, { shots: 2, waitForLineMs: 1500 }),
      (e: unknown) => e instanceof ActionError && e.code === "unreachable" && /in the arrow's way, glass at \(-?\d+, -?\d+, -?\d+\)/.test(e.message)
    );
    assert.equal(inventoryCount(arena.bot, "arrow"), 16, `no arrow into the glass: ${inventoryCount(arena.bot, "arrow")} arrows`);
  });

  test("a crystal in a cage of iron bars on its pillar: shoot names every bar on the arrow's way, and with those mined one arrow does it", async () => {
    await h.give("bow");
    await h.give("arrow", 16);
    // As the game builds a guarded pillar, scaled down: obsidian of radius 2, bedrock and the
    // crystal on top, bars in the four rows from the top up with the last row a roof, each bar
    // joined to its neighbours the way the game sets them. The pillar here is the full 5 by 5,
    // its corners too (4l): the game leaves the corner columns open, and through the quarter of a
    // corner cell inside the L shoot finds a way from below; with them shut it has none, and names
    // the bars in the arrow's way.
    const c = { x: 0, z: -9 };
    const top = 6;
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) await h.fill(arena.at(c.x + dx, 0, c.z + dz), arena.at(c.x + dx, top - 1, c.z + dz), "obsidian");
    await h.setBlock(arena.at(c.x, top, c.z), "bedrock");
    for (let l = -2; l <= 2; l++) {
      for (let m = -2; m <= 2; m++) {
        for (let n = 0; n <= 3; n++) {
          const roof = n === 3;
          if (Math.abs(l) !== 2 && Math.abs(m) !== 2 && !roof) continue;
          const ns = l === -2 || l === 2 || roof;
          const ew = m === -2 || m === 2 || roof;
          await h.setBlock(arena.at(c.x + l, top + n, c.z + m), `iron_bars[north=${ns && m !== -2},south=${ns && m !== 2},west=${ew && l !== -2},east=${ew && l !== 2}]`);
        }
      }
    }
    const spot = arena.at(c.x, top + 1, c.z);
    await h.run(`summon minecraft:end_crystal ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {ShowBottom:0b}`);
    // Close enough that the straight line meets the cage lower than the arrow's arc does.
    const from = arena.at(0, 0, c.z + 13);
    await h.run(`tp {bot} ${from.x + 0.5} ${from.y} ${from.z + 0.5} 180 0`);
    await eventually(() => entityNamed("end_crystal") !== undefined && h.nameAt(arena.at(c.x, top + 3, c.z)) === "iron_bars" && Math.abs(arena.bot.entity.position.z - (from.z + 0.5)) < 0.3, "the caged crystal, and the bot 13 blocks off");
    let error: ActionError | null = null;
    await shoot(ctx(), entityNamed("end_crystal") as Entity, { shots: 2, waitForLineMs: 1500 }).catch((e: unknown) => {
      error = e as ActionError;
    });
    assert.ok(error, "no clear shot through the cage");
    const message = (error as ActionError | null)?.message ?? "";
    const named = [...message.matchAll(/([a-z_]+) at \((-?\d+), (-?\d+), (-?\d+)\)/g)].map((m) => ({ name: m[1], x: Number(m[2]), y: Number(m[3]), z: Number(m[4]) }));
    assert.ok(named.length >= 1 && named.every((b) => b.name === "iron_bars"), `bars named: ${message}`);
    assert.equal(inventoryCount(arena.bot, "arrow"), 16, "no arrow into the bars");
    // Mined as the bot would, from a tower beside the cage: exactly the bars named, nothing more.
    for (const b of named) await h.setBlock(b, "air");
    await eventually(() => named.every((b) => h.nameAt(b) === "air"), "the named bars gone at the client");
    const result = await shoot(ctx(), entityNamed("end_crystal") as Entity, { shots: 3, waitForLineMs: 1500 }).catch((e: unknown) => (e as Error).message);
    assert.equal(typeof result === "object" && result.killed, true, `after mining ${named.length} named bars (${message}): ${JSON.stringify(result)}`);
  });

  test("hit by the dragon from afar, the reflexes neither chase it, nor hide from it, nor shoot back", async () => {
    await h.give("iron_sword");
    await h.give("bow");
    await h.give("arrow", 16);
    const spot = arena.at(9, 3, 0);
    await h.run(`summon minecraft:ender_dragon ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b}`);
    await eventually(() => entityNamed("ender_dragon") !== undefined, "the dragon");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await arena.cmd(`execute in minecraft:overworld positioned ${spot.x} ${spot.y} ${spot.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:ender_dragon,limit=1,sort=nearest,distance=..8]`);
    await sleep(4000);
    const reflexes = arena.body.events.since(cursor).filter((e) => e.type === "reflex");
    assert.equal(reflexes.length, 0, JSON.stringify(reflexes));
    assert.ok(!arena.body.activity.fighting, "not fighting it");
  });
});

describe("shooting back", () => {
  test("shot at by a blaze from afar, a bot with a bow shoots back instead of taking cover", async () => {
    await h.give("iron_sword");
    await h.give("bow");
    await h.give("arrow", 32);
    await h.wearIron();
    const spot = arena.at(10, 3, 0);
    const summoned = Date.now();
    await h.run(`summon minecraft:blaze ${spot.x} ${spot.y} ${spot.z}`);
    await eventually(() => entityNamed("blaze") !== undefined, "the blaze");
    // chk3c (docs/phases/chk3c.md): the case is a bot the far blaze's fireball hit: then shoot_back (below). A salvo that missed is
    // 20c2's (farBlaze.ts walkOnKnobs.afterSalvo; the owner's word of 2026-12-04: after a far blaze's first salvo the
    // bot does not stand and get shot, it gets out of the blaze's sight): take_cover, the rule as it stands, and the test went red
    // so in 10 of 44 reps (chk3b, section 8). So the reflexes start at the blaze's first hit; a salvo that missed before it is
    // the blaze's own, and it fires again until one hits. Its first salvo hit in 5 of chk3c's 8 reps (c05), the others' hit came
    // 31, 49 and 57 s on: when none has come within COMBAT_FIRST_HIT_MS, its fireball's hit is dealt by command (the damage
    // type `fireball` by the blaze, 10 off: the hit the reflexes read as from a real one, chk3b section 2), until applied.
    const hitByBlaze = (): boolean => {
      const hit = lastAttacker(arena.bot);
      return hit !== null && hit.name === "blaze" && hit.t >= summoned;
    };
    const firstHitMs = Number(process.env.COMBAT_FIRST_HIT_MS ?? 60000);
    const real = await eventually(hitByBlaze, "a hit of the blaze's on the bot", firstHitMs).then(() => true, () => false);
    for (let i = 0; i < 10 && !real && !hitByBlaze(); i++) {
      await arena.cmd(`execute in minecraft:overworld positioned ${spot.x} ${spot.y} ${spot.z} run damage {bot} 5 minecraft:fireball by @e[type=minecraft:blaze,limit=1,sort=nearest,distance=..16]`);
      await eventually(hitByBlaze, "the blaze's fireball by command", 1000).catch(() => undefined);
    }
    assert.ok(hitByBlaze(), "a hit of the blaze's on the bot");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    const reaction = () => arena.body.events.since(cursor).find((e) => e.type === "reflex" && ["shoot_back", "take_cover", "defend"].includes(e.name));
    await eventually(() => reaction() !== undefined, "a reaction to the blaze", 45000);
    const first = reaction();
    if (!first || first.type !== "reflex") return assert.fail("no reflex");
    if (first.name === "defend") {
      // It came within reach before it shot: fought in melee, as the rules say.
      assert.doesNotMatch(first.detail, /from \d+(\.\d+)? blocks/, first.detail);
      return;
    }
    assert.equal(first.name, "shoot_back", first.detail);
    assert.match(first.detail, /shot at by blaze .* with \d+ hits of \d+ arrows/);
    assert.ok(inventoryCount(arena.bot, "arrow") < 32, "arrows were shot");
  });
});

describe("shooting back, at low health", () => {
  test("a shoot_back that is being lost is broken off, and the bot takes cover instead of shooting again", async () => {
    await h.give("bow");
    await h.give("arrow", 32);
    // A blaze that never shoots or moves, and does not die of a few arrows; it "attacks" by command.
    const spot = arena.at(10, 0, 0);
    await h.run(`summon minecraft:blaze ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}]}`);
    await eventually(() => entityNamed("blaze") !== undefined, "the blaze");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    await arena.cmd(`execute in minecraft:overworld positioned ${spot.x} ${spot.y} ${spot.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:blaze,limit=1,sort=nearest,distance=..4]`);
    await eventually(() => arena.bot.usingHeldItem || arena.body.activity.fighting || inventoryCount(arena.bot, "arrow") < 32, "the bot shooting back", 8000);
    // Down to about 4 (the arena's saturation heals some 2 a second): well under 8 for the next hit.
    await arena.cmd("damage {bot} 15 minecraft:generic");
    await sleep(400);
    await arena.cmd(`execute in minecraft:overworld positioned ${spot.x} ${spot.y} ${spot.z} run damage {bot} 1 minecraft:mob_attack by @e[type=minecraft:blaze,limit=1,sort=nearest,distance=..4]`);
    await eventually(() => arena.body.events.since(cursor).some((e) => e.type === "reflex" && e.name === "take_cover"), "cover after the shooting was broken off", 15000);
    const names = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [e.name] : []));
    assert.deepEqual(names.slice(0, 2), ["shoot_back", "take_cover"], JSON.stringify(arena.body.events.since(cursor)));
    assert.match(JSON.stringify(arena.body.events.since(cursor).find((e) => e.type === "reflex" && e.name === "shoot_back")), /health [1-8]\/20/);
  });
});

describe("hard targets", () => {
  test("a target that teleports is followed, and one that teleports far away ends the fight without a kill", async () => {
    await h.give("wooden_sword");
    const spot = arena.at(3, 0, 0);
    await h.run(`summon minecraft:husk ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Tags:["jumper"],Health:200f,attributes:[{id:"minecraft:max_health",base:200.0}]}`);
    await eventually(() => entityNamed("husk") !== undefined, "the husk");
    const husk = entityNamed("husk") as Entity;
    const fight = attack(ctx(), husk.id, { timeoutMs: 60000 });
    fight.catch(() => undefined);
    await sleep(1500);
    // A short hop across the arena: the bot goes after it.
    const hop = arena.at(-8, 0, -8);
    await h.run(`tp @e[tag=jumper] ${hop.x + 0.5} ${hop.y} ${hop.z + 0.5}`);
    await eventually(() => arena.bot.entity.position.distanceTo(husk.position) < 3.5, "the bot next to the husk again", 15000);
    // Far away, out of sight: the fight ends, and not as a kill.
    await h.run(`tp @e[tag=jumper] ${hop.x + 400} ${hop.y} ${hop.z}`);
    await assert.rejects(fight, (e: unknown) => e instanceof ActionError && e.code === "not_found" && /out of sight/.test(e.message));
  });

  test("attacking an enderman out of reach, the bot looks it in the eye, and the angry enderman comes down to it", async () => {
    await h.give("iron_sword");
    await h.wearIron();
    // On a platform four up: walking cannot get there (a fight builds nothing); only an angry enderman comes down.
    await h.fill(arena.at(-8, 3, -8), arena.at(-6, 3, -6), "stone");
    const spot = arena.at(-7, 4, -7);
    await h.run(`summon minecraft:enderman ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5}`);
    await eventually(() => entityNamed("enderman") !== undefined, "the enderman");
    const enderman = entityNamed("enderman") as Entity;
    let closest = Number.POSITIVE_INFINITY;
    const watch = setInterval(() => {
      closest = Math.min(closest, arena.bot.entity.position.distanceTo(enderman.position));
    }, 100);
    try {
      // Killed, or teleported off somewhere in the sky arena (the roof): what matters is that it came.
      await attack(ctx(), enderman.id, { timeoutMs: 25000 }).catch(() => undefined);
    } finally {
      clearInterval(watch);
    }
    assert.ok(closest < 3.5, `the enderman came within ${closest.toFixed(1)} blocks`);
  });

  test("in a carved pumpkin the bot can look an enderman in the eye and it stays calm; without one it turns angry", async () => {
    // Metadata 17 is the enderman's angry scream, 18 that it was stared at.
    const angryAfterAStare = async (pumpkin: boolean): Promise<boolean> => {
      await arena.reset();
      if (pumpkin) await arena.cmd("item replace entity {bot} armor.head with minecraft:carved_pumpkin");
      const spot = arena.at(0, 0, -8);
      await h.run(`summon minecraft:enderman ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {PersistenceRequired:1b}`);
      await eventually(() => entityNamed("enderman") !== undefined, "the enderman");
      const enderman = entityNamed("enderman") as Entity;
      const started = Date.now();
      let angry = false;
      while (Date.now() - started < 5000 && !angry) {
        await arena.bot.lookAt(enderman.position.offset(0, 2.55, 0), true);
        angry = (enderman.metadata as unknown[])[17] === true;
        await sleep(100);
      }
      return angry;
    };
    assert.equal(await angryAfterAStare(true), false, "calm under the pumpkin's gaze");
    assert.equal(await angryAfterAStare(false), true, "angry when stared at without one");
  });

  test("an enderman is left alone and not fled from, until the bot's own program attacks it", async () => {
    const spot = arena.at(3, 0, 0);
    await h.run(`summon minecraft:enderman ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} {NoAI:1b,Health:40f}`);
    await eventually(() => entityNamed("enderman") !== undefined, "the enderman");
    assert.equal(nearbyEntities(arena.bot, { name: "enderman" })[0].kind, "neutral");
    const cursor = arena.body.events.cursor();
    arena.body.reflexes.start();
    // Unarmed: a hostile this close would be run from.
    await sleep(3000);
    await h.give("iron_sword");
    // Armed: a hostile this close would be fought.
    await sleep(3000);
    const reflexes = arena.body.events.since(cursor).filter((e) => e.type === "reflex" && (e.name === "flee" || e.name === "defend"));
    assert.equal(reflexes.length, 0, JSON.stringify(reflexes));
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    // The program attacks: from then on the reflexes treat it as hostile.
    const enderman = entityNamed("enderman") as Entity;
    const fight = attack(ctx(), enderman.id, { timeoutMs: 2500 });
    fight.catch(() => undefined);
    await sleep(500);
    assert.equal(nearbyEntities(arena.bot, { name: "enderman" })[0]?.kind, "hostile");
    await fight.catch(() => undefined);
  });
});
