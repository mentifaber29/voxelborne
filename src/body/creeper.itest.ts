// Server tests of round 6j: a creeper brought to fuse beside the bot, with and without a shield, in the
// open, with the bot's back to a wall and in a pocket open only toward the creeper; health lost, deaths,
// what the reflexes did. The creeper is summoned 2 blocks from the bot with the reflexes off; they are
// started the moment its swell begins (its metadata 16 at the client), as when a creeper comes on the bot
// unseen. The file imports nothing of round 6j, so the same file measures the line (a snapshot of the line
// with this file copied in) and the round. CREEPER_EXPECT=after adds the round's assertions.
// Run with: MC_SERVER=<n> tsx --test src/body/creeper.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const expectAfter = (process.env.CREEPER_EXPECT ?? "").trim() === "after";
const REPS = Number(process.env.CREEPER_REPS ?? 3);

before(async () => {
  arena = await openArena("CreeperTestBot");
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

type Place = "open" | "wall" | "pocket" | "tunnel";
/** CREEPER_PLACES=tunnel,wall: only those. */
const PLACES = ((process.env.CREEPER_PLACES ?? "").trim() ? (process.env.CREEPER_PLACES as string).split(",").map((p) => p.trim()) : ["open", "wall", "pocket", "tunnel"]) as Place[];

/** The stone round the bot (at the arena's centre, the creeper to come 2 east). */
async function build(place: Place): Promise<void> {
  const o = arena.origin;
  if (place === "wall") await h.fill({ x: o.x - 1, y: o.y, z: o.z - 8 }, { x: o.x - 1, y: o.y + 2, z: o.z + 8 }, "stone");
  if (place === "pocket") {
    await h.fill({ x: o.x - 1, y: o.y, z: o.z - 1 }, { x: o.x - 1, y: o.y + 2, z: o.z + 1 }, "stone");
    await h.fill({ x: o.x - 1, y: o.y, z: o.z - 1 }, { x: o.x + 1, y: o.y + 2, z: o.z - 1 }, "stone");
    await h.fill({ x: o.x - 1, y: o.y, z: o.z + 1 }, { x: o.x + 1, y: o.y + 2, z: o.z + 1 }, "stone");
  }
  if (place === "tunnel") {
    // A dead end 1 wide and 2 high under a roof, 11 long, open east: the creeper comes into it 2 east of the bot.
    await h.fill({ x: o.x - 1, y: o.y, z: o.z - 1 }, { x: o.x + 10, y: o.y + 2, z: o.z + 1 }, "stone");
    await h.fill({ x: o.x, y: o.y, z: o.z }, { x: o.x + 10, y: o.y + 1, z: o.z }, "air");
  }
  if (place !== "open") await eventually(() => arena.bot.blockAt(new Vec3(o.x - 1, o.y + 1, o.z))?.name === "stone", "the stone at the client", 5000);
}

interface Rep {
  place: Place;
  shield: boolean;
  rep: number;
  lost: number;
  died: boolean;
  /** Distance from the creeper when it went off (or the last seen), and how far the blast moved the bot. */
  atBlast: number | null;
  pushed: number | null;
  fuseSeenMs: number | null;
  exploded: boolean;
  reflexes: string[];
}

async function oneRep(place: Place, shield: boolean, rep: number): Promise<Rep> {
  const { bot } = arena;
  await build(place);
  await h.give("stone_sword");
  if (shield) await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  if (shield) await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand");
  const o = arena.origin;
  await h.run(`tp {bot} ${o.x + 0.5} ${o.y} ${o.z + 0.5} -90 0`.replace("{bot}", bot.username));
  await sleep(500);
  const cursor = arena.body.events.cursor();
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  let minHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health < minHealth) minHealth = bot.health;
  };
  bot.on("health", onHealth);
  const health0 = bot.health;
  let creeper: Entity | null = null;
  let fuseAt: number | null = null;
  let started = false;
  const onUpdate = (e: Entity): void => {
    if (e.name !== "creeper") return;
    creeper = e;
    const meta = e.metadata as unknown[] | undefined;
    if (meta?.[16] === 1 && fuseAt === null) {
      fuseAt = Date.now();
      // The reflexes the moment the swell begins.
      if (!started) {
        started = true;
        arena.body.reflexes.start();
      }
    }
  };
  bot.on("entityUpdate", onUpdate);
  let lastPos = bot.entity.position.clone();
  let lastDistance: number | null = null;
  let pushed: number | null = null;
  let atBlast: number | null = null;
  let exploded = false;
  const onGone = (e: Entity): void => {
    if (e.name !== "creeper") return;
    exploded = true;
    atBlast = lastDistance;
    const before = bot.entity.position.clone();
    setTimeout(() => {
      pushed = Math.round(bot.entity.position.distanceTo(before) * 10) / 10;
    }, 400);
  };
  bot.on("entityGone", onGone);
  const tracker = setInterval(() => {
    if (creeper?.position) lastDistance = Math.round(creeper.position.distanceTo(bot.entity.position) * 100) / 100;
    lastPos = bot.entity.position.clone();
  }, 25);
  try {
    await h.run(`summon minecraft:creeper ${o.x + 2.5} ${o.y} ${o.z + 0.5}`);
    // Its fuse within a few seconds (the target goal, then the swell within 3); the blast 1.5 s after.
    const t0 = Date.now();
    while (Date.now() - t0 < 12000 && !exploded && !died) {
      if (fuseAt !== null && Date.now() - fuseAt > 6000) break;
      await sleep(50);
    }
    await sleep(800);
  } finally {
    clearInterval(tracker);
    bot.removeListener("entityUpdate", onUpdate);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
  }
  void lastPos;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 220)] : []));
  if (died) await eventually(() => bot.health > 0, "the respawn", 15000).catch(() => undefined);
  return { place, shield, rep, lost: Math.round((health0 - (died ? 0 : minHealth)) * 10) / 10, died, atBlast, pushed, fuseSeenMs: fuseAt !== null ? 0 : null, exploded, reflexes };
}

describe("a creeper fusing beside the bot", () => {
  const all: Rep[] = [];
  for (const place of PLACES) {
    for (const shield of [true, false]) {
      test(`${place}, ${shield ? "a shield" : "no shield"}: ${REPS} reps`, { timeout: REPS * 40000 + 30000 }, async (t) => {
        const reps: Rep[] = [];
        for (let rep = 1; rep <= REPS; rep++) {
          if (rep > 1) {
            arena.body.reflexes.stop();
            await arena.body.reflexes.settled();
            await arena.reset();
          }
          const r = await oneRep(place, shield, rep);
          reps.push(r);
          all.push(r);
          t.diagnostic(JSON.stringify(r));
        }
        const lost = reps.map((r) => r.lost);
        t.diagnostic(`${place} ${shield ? "shield" : "bare"}: lost ${lost.join(", ")}; deaths ${reps.filter((r) => r.died).length} of ${reps.length}; exploded ${reps.filter((r) => r.exploded).length}`);
        if (expectAfter) {
          assert.equal(reps.filter((r) => r.died).length, 0, "no death");
          if (shield) for (const r of reps) if (r.exploded && (r.atBlast ?? 99) < 6) assert.ok(r.lost <= 2, `the shield blocked the blast: ${JSON.stringify(r)}`);
        }
      });
    }
  }
  test("the table", () => {
    const rows = new Map<string, Rep[]>();
    for (const r of all) rows.set(`${r.place} ${r.shield ? "shield" : "bare"}`, [...(rows.get(`${r.place} ${r.shield ? "shield" : "bare"}`) ?? []), r]);
    for (const [k, rs] of rows) {
      const mean = rs.reduce((n, r) => n + r.lost, 0) / rs.length;
      console.log(`TABLE ${k}: mean lost ${mean.toFixed(1)}, max ${Math.max(...rs.map((r) => r.lost))}, deaths ${rs.filter((r) => r.died).length}/${rs.length}, exploded ${rs.filter((r) => r.exploded).length}, blast at ${rs.map((r) => r.atBlast).join("/")}`);
    }
  });
});

describe("never a hit on a fusing creeper", () => {
  test("mc.attack on a creeper that fuses is refused (after only)", { timeout: 30000, skip: !expectAfter }, async () => {
    const { bot } = arena;
    await h.give("stone_sword");
    const o = arena.origin;
    // Ignited: it fuses whatever the bot does; the program asks to hit it.
    await h.run(`summon minecraft:creeper ${o.x + 2.5} ${o.y} ${o.z + 0.5} {ignited:1b,Fuse:60}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "creeper" && (e.metadata as unknown[])?.[18] === true), "the ignited creeper at the client", 5000);
    const out = await arena.body.runProgram(`const c = mc.nearbyEntities({ name: "creeper", maxDistance: 8 })[0]; return await mc.attack(c.id);`, { timeoutMs: 10000 });
    assert.equal(out.status, "error", JSON.stringify(out));
    assert.match(JSON.stringify(out.error), /the creeper is fusing/);
  });
});
