// Round bows1 on the server (docs/phases/bows1.md): the finding of 20a2 (its record section 6 point 6) and the drills' helper
// (testing/spawnHand.ts). A /summon with any NBT skips the mob's spawn setup: no spawn equipment, a skeleton with no bow. Here:
// - hands: each kind of SPAWN_WEAPONS summoned held still (NoAI) three ways: with NBT and nothing else (its hand empty), with
//   NBT through armed() (the spawn's weapon in its hand), and a skeleton with no NBT at all (the game's own bow);
// - shots: a live skeleton 10 off the bot at midnight (resistance V: the bot takes no harm) for 10 s, bare and armed: the bare
//   one shoots no arrow and walks up, the armed one shoots.
// - wither approach: a live wither skeleton 6 off at midnight as survival.itest.ts's climb tests set it (hurt to 7, then hit once
//   "by" it), bare and armed, its distance from the summon on (a measure for the record, no assertion on the arms' difference).
// Round bows2 (docs/phases/bows2.md), the proof at run time: summonArmed reads the hand back from the server after the summon
// (an execute if entity at the summon's spot, the hand's NBT test) and throws for a bare mob; here against the real server: a
// bare summon (the plain command) fails the proof, summonArmed's passes, without NBT a skeleton's and a wither skeleton's own
// gear passes, a piglin's dice made explicit (the crossbow, the owner's question 89), a hand given by item replace (proveHands).
// The hands test also proves every kind of SPAWN_WEAPONS through summonArmed, NoAI and not.
// Run with: npx tsx tools/coordinator/lockrun.ts 4 "bows1 hands" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/spawnHand.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { SPAWN_WEAPONS, armed, parseSummon, proveHands, proveSummoned, spawnHandKnobs, summonArmed, unproven } from "./testing/spawnHand";

let arena: Arena;
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const TAG = "bows1";

before(async () => {
  arena = await openArena("SpawnHandBot");
});

after(async () => {
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  await arena.reset();
});

/** Summons `kind` at `p` with the NBT `nbt` ("" for none), waits for it at the client and returns it. */
async function summonAt(kind: string, p: { x: number; y: number; z: number }, nbt: string): Promise<Entity> {
  const bot = arena.bot;
  const before = new Set(Object.values(bot.entities).filter((e) => e.name === kind).map((e) => e.id));
  const out = await ow(`summon minecraft:${kind} ${p.x + 0.5} ${p.y} ${p.z + 0.5}${nbt ? ` ${nbt}` : ""}`);
  assert.match(out, /Summoned/, out);
  let found: Entity | undefined;
  await eventually(() => !!(found = Object.values(bot.entities).find((e) => e.name === kind && !before.has(e.id))), `the ${kind} at the client`, 8000);
  return found!;
}

/** The item in the entity's main hand as the client has it, after its equipment packet had a moment to come. */
async function mainHand(e: Entity): Promise<string> {
  await sleep(600);
  return (e.equipment?.[0] as { name?: string } | undefined)?.name ?? "";
}

test("bows1 hands: with NBT a summoned mob holds nothing; armed() gives the spawn's weapon; a skeleton without NBT holds its bow", async (t) => {
  assert.ok(spawnHandKnobs.on, "SPAWN_HAND=off: this test measures the helper itself");
  const lines: string[] = [];
  let i = 0;
  for (const [kind, weapon] of Object.entries(SPAWN_WEAPONS)) {
    const spot = arena.at(-8 + 2 * (i++ % 9), 0, 6);
    const bare = await summonAt(kind, spot, `{NoAI:1b,PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`);
    const bareHand = await mainHand(bare);
    await ow(`kill @e[tag=${TAG}]`);
    const withHand = await summonAt(kind, spot, armed(kind, `{NoAI:1b,PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`));
    const armedHand = await mainHand(withHand);
    await ow(`kill @e[tag=${TAG}]`);
    lines.push(`${kind}: bare "${bareHand}", armed "${armedHand}" (the spawn's ${weapon})`);
    assert.equal(bareHand, "", `${kind} summoned with NBT holds nothing`);
    assert.equal(armedHand, weapon, `${kind} armed holds its ${weapon}`);
  }
  const plain = await summonAt("skeleton", arena.at(0, 0, 8), "");
  const plainHand = await mainHand(plain);
  await ow(`kill @e[type=minecraft:skeleton,distance=..30]`).catch(() => undefined);
  lines.push(`skeleton without NBT: "${plainHand}"`);
  t.diagnostic(lines.join("; "));
  console.log(`BOWS1 hands: ${lines.join("; ")}`);
  assert.equal(plainHand, "bow", "a skeleton summoned without NBT holds the game's own bow");
});

for (const arm of ["bare", "armed"] as const) {
  test(`bows1 shots (${arm}): a live skeleton 10 off for 10 s: ${arm === "bare" ? "no arrow, it walks up" : "it shoots"}`, async (t) => {
    const bot = arena.bot;
    await arena.cmd("effect give {bot} minecraft:resistance 30 4 true");
    // Midnight (a skeleton keeps out of the sun by day: the bare one stopped at a roof's edge in the first probe).
    await arena.cmd("time set midnight");
    const nbt = `{PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`;
    const skeleton = await summonAt("skeleton", arena.at(0, 0, 10), arm === "armed" ? armed("skeleton", nbt) : nbt);
    const arrows = new Set<number>();
    const onSpawn = (e: Entity): void => {
      if (e.name === "arrow") arrows.add(e.id);
    };
    bot.on("entitySpawn", onSpawn);
    let hurts = 0;
    const onHurt = (e: Entity): void => {
      if (e === bot.entity) hurts++;
    };
    bot.on("entityHurt", onHurt as never);
    let nearest = Infinity;
    const t0 = Date.now();
    try {
      while (Date.now() - t0 < 10000) {
        nearest = Math.min(nearest, bot.entity.position.distanceTo(skeleton.position));
        await sleep(100);
      }
    } finally {
      bot.removeListener("entitySpawn", onSpawn);
      bot.removeListener("entityHurt", onHurt as never);
    }
    const hand = (skeleton.equipment?.[0] as { name?: string } | undefined)?.name ?? "";
    await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
    await arena.cmd("effect clear {bot} minecraft:resistance");
    await arena.cmd("time set day");
    const line = `${arm}: hand "${hand}", ${arrows.size} arrows, ${hurts} hurts, nearest ${nearest.toFixed(1)}`;
    t.diagnostic(line);
    console.log(`BOWS1 shots ${line}`);
    if (arm === "bare") {
      assert.equal(arrows.size, 0, line);
      assert.ok(nearest < 3, `it walked up: ${line}`);
    } else {
      assert.ok(arrows.size >= 1, line);
    }
  });
}

for (const arm of ["bare", "armed"] as const) {
  test(`bows1 wither approach (${arm}): 6 off at midnight, hurt to 7 and hit once by it, as the climb tests of survival.itest.ts`, async (t) => {
    const bot = arena.bot;
    const lines: string[] = [];
    for (let rep = 1; rep <= 3; rep++) {
      await arena.reset();
      await arena.cmd("time set midnight");
      const nbt = `{PersistenceRequired:1b,Tags:["${TAG}"]}`;
      const t0 = Date.now();
      const wither = await summonAt("wither_skeleton", arena.at(6, 0, 0), arm === "armed" ? armed("wither_skeleton", nbt) : nbt);
      const seenAt = Date.now() - t0;
      const off = (): number => bot.entity.position.distanceTo(wither.position);
      const track: string[] = [];
      let moved = -1;
      const watch = setInterval(() => {
        const d = off();
        if (moved < 0 && d < 5.7) moved = Date.now() - t0;
      }, 25);
      try {
        await arena.cmd(`damage {bot} ${Math.max(1, Math.round(bot.health - 7))} minecraft:generic`);
        await eventually(() => bot.health <= 7.5, "health 7");
        const hurtAt = Date.now() - t0;
        await arena.cmd(`damage {bot} 1 minecraft:mob_attack by @e[tag=${TAG},limit=1,sort=nearest]`);
        const hitAt = Date.now() - t0;
        // Resistance V only now (with it on the hurts above do nothing): the bot outlives the second it is watched.
        await arena.cmd("effect give {bot} minecraft:resistance 30 4 true");
        // The climb tests start the reflexes here; their climb began 1.5 to 2 s later (health 6 back at 9 to 10 by then).
        track.push(`at the hit (${hitAt} ms) ${off().toFixed(1)}`);
        for (const wait of [250, 500, 1000, 1500, 2000, 2500, 3000]) {
          await sleep(wait - (Date.now() - t0 - hitAt));
          track.push(`+${wait} ${off().toFixed(1)}`);
        }
        lines.push(`rep ${rep}: seen ${seenAt} ms, hurt to 7 at ${hurtAt}, first under 5.7 at ${moved < 0 ? "-" : moved} ms; ${track.join(", ")}`);
      } finally {
        clearInterval(watch);
        await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
        await arena.cmd("effect clear {bot} minecraft:resistance");
        await arena.cmd("time set day");
      }
    }
    t.diagnostic(`${arm}: ${lines.join(" | ")}`);
    console.log(`BOWS1 wither ${arm}: ${lines.join(" | ")}`);
  });
}

test("bows2 proof: a bare summon fails the reading back, summonArmed's passes, the game's own gear passes, a piglin made explicit, an item replace", async (t) => {
  assert.ok(spawnHandKnobs.on, "SPAWN_HAND=off: this test measures the helper itself");
  const lines: string[] = [];
  const kinds = Object.entries(SPAWN_WEAPONS);
  // Each kind three ways: with NBT and no hand (the plain command, as the drills before bows1: the proof must fail), through
  // summonArmed with NBT (armed, proven), through summonArmed NoAI (the statues).
  for (const [i, [kind, weapon]] of kinds.entries()) {
    const spot = arena.at(-10 + 2 * (i % 10), 0, 4 + 3 * Math.floor(i / 10));
    const nbt = `{PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`;
    const command = `summon minecraft:${kind} ${spot.x + 0.5} ${spot.y} ${spot.z + 0.5} ${nbt}`;
    assert.match(await ow(command), /Summoned/);
    const bare = await proveSummoned(ow, parseSummon(`execute in minecraft:overworld run ${command}`)!, weapon).then(
      () => "passed",
      (error: Error) => error.message
    );
    await ow(`kill @e[tag=${TAG}]`);
    assert.match(bare, new RegExp(`a ${kind} summoned by the drill holds nothing, not its ${weapon}`), `${kind} bare`);
    await summonArmed(ow, command);
    await ow(`kill @e[tag=${TAG}]`);
    await summonArmed(ow, command.replace("{PersistenceRequired:1b", "{NoAI:1b,PersistenceRequired:1b"));
    await ow(`kill @e[tag=${TAG}]`);
    lines.push(`${kind}: bare read as bare, armed proven ${weapon}`);
  }
  // Without NBT: the game's own bow and stone sword (the spawn setup's), proven; a piglin gets its crossbow written in.
  const before = unproven.length;
  for (const [i, kind] of ["skeleton", "wither_skeleton", "piglin"].entries()) {
    const p = arena.at(-4 + 4 * i, 0, -6);
    const reply = await summonArmed(ow, `summon minecraft:${kind} ${p.x + 0.5} ${p.y} ${p.z + 0.5}`);
    assert.match(reply, /Summoned/, reply);
    lines.push(`${kind} without NBT: proven`);
  }
  await ow("kill @e[type=minecraft:skeleton,distance=..40]");
  await ow("kill @e[type=minecraft:wither_skeleton,distance=..40]");
  await ow("kill @e[type=minecraft:piglin,distance=..40]");
  // A piglin that means the golden sword names it.
  const g = arena.at(0, 0, -9);
  await summonArmed(ow, `summon minecraft:piglin ${g.x + 0.5} ${g.y} ${g.z + 0.5} {IsImmuneToZombification:1b,Tags:["${TAG}"]}`, "golden_sword");
  await ow(`kill @e[tag=${TAG}]`);
  // A drowned's trident by item replace after the summon, then proven; the same drowned with its hand emptied fails it.
  const d = arena.at(6, 0, -9);
  await ow(`summon minecraft:drowned ${d.x + 0.5} ${d.y} ${d.z + 0.5} {IsBaby:0b,PersistenceRequired:1b,Tags:["${TAG}","${TAG}d"]}`);
  await ow(`item replace entity @e[tag=${TAG}d,limit=1] weapon.mainhand with minecraft:trident`);
  await proveHands(ow, `@e[tag=${TAG}d]`, "trident");
  await ow(`item replace entity @e[tag=${TAG}d,limit=1] weapon.mainhand with minecraft:air`);
  const emptied = await proveHands(ow, `@e[tag=${TAG}d]`, "trident").then(
    () => "passed",
    (error: Error) => error.message
  );
  await ow(`kill @e[tag=${TAG}]`);
  assert.match(emptied, /1 of 1 mobs of @e\[tag=bows1d\] hold no trident/);
  assert.equal(unproven.length, before, unproven.slice(before).join(" | "));
  lines.push("piglin golden_sword named: proven; drowned trident by item replace: proven, emptied: read as bare");
  t.diagnostic(lines.join("; "));
  console.log(`BOWS2 proof: ${lines.join("; ")}`);
});
