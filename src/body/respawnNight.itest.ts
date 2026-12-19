// Round 6t on the server: the bare night respawn (respawnNight.ts, nightBed.ts). z1j's s6b run (fc68548): a
// death in lava at 110.9 min, the respawn at night with nothing, then a skeleton and a spider, two more
// deaths within 10 minutes. Here: the bot killed at night with its bed as the respawn point, and
// - no monster near: back to bed at once, the night skipped;
// - a skeleton and a spider about (the spider 5 from the bed): no bed (the game refuses with a monster
//   within 8), into a hole dug by hand for the moment, sealed, alive.
// The ground round the bed is grass on dirt (the hand digs it), as at z1j's spruce coast.
// Run with: npx tsx tools/coordinator/lockrun.ts <1|2> 6t -- npx tsx --test --test-concurrency=1 src/body/respawnNight.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { forgetCaution } from "./caution";
import { forgetBeds } from "./nightBed";
import { sealedIn } from "./reflexes";
import { setSpawnPoint } from "./spawnCell";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("RespawnNightBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearGround().catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.cmd("weather clear");
  await clearGround();
  await arena.reset();
  forgetCaution(arena.bot);
  forgetBeds(arena.bot);
  setSpawnPoint(arena.bot, null);
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
const living = (name: string): number =>
  Object.values(arena.bot.entities).filter((e) => e.name === name && (e as { health?: number }).health !== 0 && e.position && Math.abs(e.position.y - arena.origin.y) <= 12 && Math.abs(e.position.x - arena.origin.x) <= 14 && Math.abs(e.position.z - arena.origin.z) <= 14).length;

/** The arena's whole floor grass on three of dirt over stone (the hand digs it), as at z1j's spruce coast. */
async function grassGround(): Promise<void> {
  await h.fill(arena.at(-12, -5, -12), arena.at(12, -1, 12), "dirt");
  await h.fill(arena.at(-12, -5, -12), arena.at(12, -5, 12), "stone");
  await h.fill(arena.at(-12, -1, -12), arena.at(12, -1, 12), "grass_block");
  await eventually(() => h.nameAt(arena.at(-2, -1, 0)) === "grass_block" && h.nameAt(arena.at(11, -1, 11)) === "grass_block", "the grass", 5000);
}

/** What grassGround laid under the arena's floor taken away again (the box's own floor is rebuilt by reset). */
async function clearGround(): Promise<void> {
  await h.fill(arena.at(-12, -5, -12), arena.at(12, -3, 12), "air");
}

/** A bed 2 east of the centre, its head east, as the respawn point (the server's and the body's). */
async function bedAsSpawn(): Promise<{ x: number; y: number; z: number }> {
  const foot = arena.at(-2, 0, 0);
  const head = arena.at(-1, 0, 0);
  await h.run(`setblock ${head.x} ${head.y} ${head.z} minecraft:red_bed[part=head,facing=east]`);
  await h.run(`setblock ${foot.x} ${foot.y} ${foot.z} minecraft:red_bed[part=foot,facing=east]`);
  await eventually(() => h.nameAt(foot) === "red_bed" && h.nameAt(head) === "red_bed", "the bed", 5000);
  await h.run(`spawnpoint ${arena.bot.username} ${foot.x} ${foot.y} ${foot.z}`);
  setSpawnPoint(arena.bot, { cell: foot, dimension: "overworld", kind: "bed", from: "the bed slept in" });
  return foot;
}

async function night(ticks = 14000): Promise<void> {
  await arena.cmd(`time set ${ticks}`);
  await eventually(() => Math.abs(arena.bot.time.timeOfDay - ticks) < 200, `time ${ticks} at the client`, 5000);
  forgetCaution(arena.bot);
}

/** Killed and back: the respawn at the bed, with nothing. */
async function dieAndRespawn(): Promise<void> {
  const respawned = new Promise<void>((resolve) => arena.bot.once("spawn", () => resolve()));
  await arena.cmd("kill {bot}");
  await respawned;
  await eventually(() => arena.bot.health > 0 && arena.bot.inventory.items().length === 0, "alive again with nothing", 8000);
}

describe("the bare night respawn (6t)", () => {
  test("by its bed, no monster near: to bed again at once, the night skipped", async (t) => {
    await grassGround();
    const bed = await bedAsSpawn();
    await night();
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const t0 = Date.now();
    try {
      await dieAndRespawn();
      const p = arena.bot.entity.position;
      t.diagnostic(`respawned at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), the bed at (${bed.x}, ${bed.y}, ${bed.z})`);
      await eventually(() => arena.bot.time.timeOfDay < 12000 && arena.body.reflexes.reacting === null, "the morning", 60000);
    } finally {
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const lines = reflexLines(cursor);
    t.diagnostic(`${((Date.now() - t0) / 1000).toFixed(1)} s; ${JSON.stringify(lines.map((l) => l.slice(0, 220)))}`);
    assert.ok(lines.some((l) => l.startsWith("sleep: ") && /the night skipped/.test(l)), lines.join(" | "));
    assert.ok(arena.bot.health > 0);
  });

  test("by its bed, a skeleton and a spider about: no bed, into a hole dug by hand, sealed, alive", async (t) => {
    await grassGround();
    await bedAsSpawn();
    await night();
    const o = arena.at(0, 0, 0);
    // The spider 5 east of the bed's foot, the skeleton 9 north-east; both after the player. Summoned with no
    // data, as the game spawns them (a skeleton summoned with data gets no bow and walks up to strike).
    await h.run(`summon minecraft:spider ${o.x + 3.5} ${o.y} ${o.z + 0.5}`);
    await summonArmed(h.run, `summon minecraft:skeleton ${o.x + 6.5} ${o.y} ${o.z - 5.5}`);
    await eventually(() => living("spider") === 1 && living("skeleton") === 1, "the spider and the skeleton", 5000);
    arena.body.reflexes.start();
    const cursor = arena.body.events.cursor();
    const started: string[] = [];
    const onStart = (data: { name: string; why: string }): void => {
      started.push(`${data.name}: ${data.why}`);
    };
    arena.bot.on("reaction_start" as never, onStart as never);
    let deaths = 0;
    const onDeath = (): void => {
      deaths += 1;
    };
    let lowest = 20;
    let sealedAt: number | null = null;
    // What hurt it: the server's damage event names the source and its entity.
    const hurtBy: string[] = [];
    let serverRoof: Promise<string> | null = null;
    const onDamage = (packet: { entityId: number; sourceTypeId: number; sourceCauseId: number; sourceDirectId: number }): void => {
      if (packet.entityId !== arena.bot.entity?.id) return;
      const by = arena.bot.entities[packet.sourceCauseId - 1];
      const cause = by ? `${by.name} at (${by.position.x.toFixed(1)}, ${by.position.y.toFixed(1)}, ${by.position.z.toFixed(1)})` : "none";
      const p = arena.bot.entity.position;
      const cells = [0, 1, 2].map((dy) => h.nameAt({ x: Math.floor(p.x), y: Math.floor(p.y) + dy, z: Math.floor(p.z) }));
      hurtBy.push(`type ${packet.sourceTypeId} by ${cause} at (${p.x.toFixed(1)}, ${p.y.toFixed(2)}, ${p.z.toFixed(1)}) [${cells.join(",")}]`);
      if (cells[2] === "dirt" && !serverRoof) {
        const roof = { x: Math.floor(p.x), y: Math.floor(p.y) + 2, z: Math.floor(p.z) };
        serverRoof = h.run(`execute if block ${roof.x} ${roof.y} ${roof.z} minecraft:dirt`).catch((e: unknown) => String(e));
      }
    };
    arena.bot._client.on("damage_event", onDamage as never);
    const t0 = Date.now();
    try {
      await dieAndRespawn();
      arena.bot.on("death", onDeath);
      const until = Date.now() + 40000;
      while (Date.now() < until) {
        lowest = Math.min(lowest, arena.bot.health);
        if (sealedAt === null && sealedIn(arena.bot)) sealedAt = Date.now() - t0;
        await sleep(250);
      }
    } finally {
      arena.bot.removeListener("reaction_start" as never, onStart as never);
      arena.bot.removeListener("death", onDeath);
      arena.bot._client.removeListener("damage_event", onDamage as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const lines = reflexLines(cursor);
    const hurts = arena.body.events.since(cursor).flatMap((e) => (e.type === "damage" ? [JSON.stringify(e).slice(0, 160)] : []));
    t.diagnostic(`damage ${JSON.stringify(hurts)}`);
    t.diagnostic(`hurt by ${JSON.stringify(hurtBy)}`);
    t.diagnostic(`the server's roof: ${serverRoof ? await serverRoof : "not asked"}`);
    const p = arena.bot.entity.position;
    t.diagnostic(`deaths ${deaths}, lowest health ${lowest.toFixed(1)}, sealed at ${sealedAt === null ? "never" : `${(sealedAt / 1000).toFixed(1)} s`}, at (${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}), spider ${living("spider")}, skeleton ${living("skeleton")}`);
    t.diagnostic(`started ${JSON.stringify(started.map((s) => s.slice(0, 200)))}`);
    t.diagnostic(`lines ${JSON.stringify(lines.map((l) => l.slice(0, 260)))}`);
    assert.equal(deaths, 0, "no death after the respawn");
    assert.ok(started.some((s) => s.startsWith("dig_in: ")), JSON.stringify(started));
    assert.ok(sealedAt !== null, "sealed in a hole");
    assert.ok(p.y < arena.origin.y - 1, "below the ground");
  });
});
