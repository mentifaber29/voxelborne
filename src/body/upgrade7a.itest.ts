// Server tests of round 7a (docs/phases/7a.md), z1m-s1's death at 86.4 min (the line 52b6d4d):
//   - "shooter": the creeper through the shield. At y -52 in full iron with a shield, "4 shooters in sight", a
//     creeper fusing 2.5 off; the run out (4 blocks, 3 jumps up a stair) stalled at once, the shield went up with
//     1.3 s left, facing it, for 1.4 s, and the blast took 6.8 (10 to 3). The reflexes' shield guard (shieldBeside)
//     ran beside the creeper's reaction: it turned the bot to a skeleton's draw, sent its own raise with that look
//     (the server keeps a use packet's rotation; mineflayer, its own look unchanged, sends none again) and lowered
//     the shield half a second after the shot. Built: a 1-wide deepslate passage, the bot at the foot of a stair of
//     three steps up to the west, a skeleton drawing at it through a window in the passage's north wall, entity
//     events nearby (UP7A_NOISE), full iron, a shield; a lit creeper 2.5 east (its fuse begun as the skeleton's draw
//     begins, 2 s); the reflexes on the moment it fuses. "stairs" and "deadend": the same without the skeleton (the
//     run up the stair; the shield at once).
//     Measured: what the blast itself took, what the reaction did, and the server's side of it (the bot's rotation
//     by RCON, its own use flag from the server's metadata, the packets the client wrote; UP7A_TRACE=1 prints them).
//   - "sword": the better sword between programs (betterSword.ts): the death's 36 stacks (no free slot) make an iron
//     sword of 2 of its 11 iron; diamonds over an iron sword the diamond one; bare with 30 iron, no sword (the kit first:
//     since 7p the body makes the kit's iron things of it itself, ironBudget.ts).
// UP7A (a comma list of shooter, stairs, deadend, sword) picks the cases, UP7A_REPS the creeper's reps (default 3).
// Run with: MC_SERVER=<n> tsx --test src/body/upgrade7a.itest.ts
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { bowKitKnobs } from "./bowKit";
import { diamondGearKnobs } from "./diamondPlan";
import { roomKitKnobs, setRoomAdvisor, type RoomAdvisor, type RoomRequest } from "./roomChoice";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins older rounds' cases on their own inventories (bones,
// spider eyes, plain blocks between the kit's 32 and 192, string and no bow in the End run), so room1's rules are at their line
// here; room1.itest.ts measures them against it.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;
bowKitKnobs.bow = false;

let arena: Arena;
const h = arenaHelpers(() => arena);
const ONLY = (process.env.UP7A ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.UP7A_REPS ?? 3);
/** UP7A_TRACE=1: the packets and the server's rotation printed per rep. */
const TRACE = (process.env.UP7A_TRACE ?? "") === "1";
const SKELETONS = Number(process.env.UP7A_SKELETONS ?? 1);
/**
 * UP7A_NOISE=0: no entity events beside the fuse. By default, in "shooter", a chicken in a closed pocket nearby
 * killed every 300 ms from the fuse on: each death is an entity event (status 3), and mineflayer clears its
 * usingHeldItem on every entity event of every entity (the death's cave: four shooters, two zombies, a spider, a
 * skeleton killed 10 s before; any mob's event does it).
 */
const NOISE = (process.env.UP7A_NOISE ?? "1") !== "0";

before(async () => {
  arena = await openArena("UpgradeBot7a");
  await arena.cmd("difficulty easy");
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

// ---- the creeper ---------------------------------------------------------------------------------

type Place = "shooter" | "stairs" | "deadend";

/**
 * A 1-wide passage along x under a roof 5 up, deepslate; the bot at the centre, the creeper to come 2.5 east.
 * "shooter" (the death): the stair of "stairs" (the run out up it, 3 jumps), and north of the bot a chamber behind
 * the passage's wall, the wall open at head height over the stair's foot (a window 3 long), a skeleton in the
 * chamber 6 off drawing at the bot through it (z1m-s1's "4 shooters in sight"; 130 degrees from the creeper,
 * UP7A_SKELETONS of them, 1 by default), and chickens in a closed pocket (UP7A_NOISE); "stairs": three steps
 * up to the west (the first right beside the bot) and a floor 3 up beyond; "deadend": deepslate a block west.
 * East of the bot 6 blocks of the passage, closed.
 */
async function buildPassage(place: Place): Promise<void> {
  const o = arena.origin;
  await h.fill({ x: o.x - 10, y: o.y, z: o.z - 7 }, { x: o.x + 7, y: o.y + 5, z: o.z + 1 }, "deepslate");
  await h.fill({ x: o.x - 9, y: o.y, z: o.z }, { x: o.x + 6, y: o.y + 4, z: o.z }, "air");
  if (place === "shooter") {
    await h.fill({ x: o.x - 9, y: o.y, z: o.z - 6 }, { x: o.x + 1, y: o.y + 2, z: o.z - 2 }, "air");
    await h.fill({ x: o.x - 1, y: o.y + 1, z: o.z - 1 }, { x: o.x + 1, y: o.y + 1, z: o.z - 1 }, "air");
    // The chickens' pocket, closed: 2 by 2 by 2, east of the chamber.
    await h.fill({ x: o.x + 4, y: o.y, z: o.z - 5 }, { x: o.x + 5, y: o.y + 1, z: o.z - 4 }, "air");
  }
  if (place === "stairs" || place === "shooter") {
    await h.fill({ x: o.x - 1, y: o.y, z: o.z }, { x: o.x - 1, y: o.y, z: o.z }, "deepslate");
    await h.fill({ x: o.x - 2, y: o.y, z: o.z }, { x: o.x - 2, y: o.y + 1, z: o.z }, "deepslate");
    await h.fill({ x: o.x - 9, y: o.y, z: o.z }, { x: o.x - 3, y: o.y + 2, z: o.z }, "deepslate");
  } else {
    await h.fill({ x: o.x - 9, y: o.y, z: o.z }, { x: o.x - 1, y: o.y + 4, z: o.z }, "deepslate");
  }
  const westOpen = "deepslate";
  await eventually(() => arena.bot.blockAt(new Vec3(o.x - 1, o.y, o.z))?.name === westOpen && arena.bot.blockAt(new Vec3(o.x + 3, o.y, o.z))?.name === "air", "the passage at the client", 5000);
}

interface CreeperRep {
  place: Place;
  rep: number;
  lost: number;
  /** What the blast itself took (the health just before it less the least just after). */
  blastLost: number | null;
  died: boolean;
  exploded: boolean;
  atBlast: number | null;
  reflexes: string[];
  /** At the blast: the angle between the server's facing and the creeper (degrees), and the server's use flag. */
  serverAngle: number | null;
  serverUsing: boolean | null;
  /** The use flag's ticks raised before the blast, as the server told the client. */
  usingMs: number | null;
  packets: string[];
}

const DEG = 180 / Math.PI;

async function creeperRep(place: Place, rep: number): Promise<CreeperRep> {
  const { bot } = arena;
  await buildPassage(place);
  await h.give("stone_sword");
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.inventory.slots[6]?.name === "iron_chestplate", "the shield and the armour");
  const o = arena.origin;
  // Facing west, along the way out (as in the death: met while it fled).
  await h.run(`tp ${bot.username} ${o.x + 0.5} ${o.y} ${o.z + 0.5} 90 0`);
  await sleep(600);
  const cursor = arena.body.events.cursor();
  let died = false;
  const onDeath = (): void => {
    died = true;
  };
  bot.once("death", onDeath);
  let minHealth = bot.health;
  // The health over time: what the blast took is read off it (an arrow beside it counts apart).
  const healths: Array<[number, number]> = [[Date.now(), bot.health]];
  const onHealth = (): void => {
    if (bot.health < minHealth) minHealth = bot.health;
    healths.push([Date.now(), bot.health]);
  };
  bot.on("health", onHealth);
  const onDamage = (p: { entityId: number; sourceTypeId: number }): void => {
    if (p.entityId === bot.entity?.id) packets.push(`${stamp()} damage_event type ${p.sourceTypeId}`);
  };
  bot._client.on("damage_event", onDamage);
  const health0 = bot.health;
  let creeper: Entity | null = null;
  let fuseAt: number | null = null;
  let started = false;
  const t0 = Date.now();
  const packets: string[] = [];
  const stamp = (): string => `${Date.now() - (fuseAt ?? t0)}`;
  // The client's own use flag as the server sends it (living_entity_flags bit 1).
  const keys = (bot.registry.entitiesByName as Record<string, { metadataKeys?: string[] }>).player?.metadataKeys ?? [];
  const flagsAt = keys.indexOf("living_entity_flags");
  let usingSince: number | null = null;
  let usingNow = false;
  const onSelf = (e: Entity): void => {
    if (e !== bot.entity || flagsAt < 0) return;
    const flags = (e.metadata as unknown[] | undefined)?.[flagsAt];
    const using = typeof flags === "number" && (flags & 1) === 1;
    if (using !== usingNow) {
      usingNow = using;
      usingSince = using ? Date.now() : null;
      packets.push(`${stamp()} server use flag ${using ? "on" : "off"}${typeof flags === "number" && flags & 2 ? " (off hand)" : ""}`);
    }
  };
  bot.on("entityUpdate", onSelf);
  const onUpdate = (e: Entity): void => {
    if (e.name !== "creeper") return;
    creeper = e;
    const meta = e.metadata as unknown[] | undefined;
    if ((meta?.[16] === 1 || meta?.[18] === true) && fuseAt === null) {
      fuseAt = Date.now();
      if (!started) {
        started = true;
        arena.body.reflexes.start();
      }
    }
  };
  bot.on("entityUpdate", onUpdate);
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const write = client.write;
  client.write = (name: string, params: Record<string, unknown>): void => {
    if (fuseAt !== null) {
      if (name === "use_item") packets.push(`${stamp()} use_item hand ${String(params.hand)} yaw ${Number((params.rotation as { x: number }).x).toFixed(0)}`);
      else if (name === "block_dig") packets.push(`${stamp()} block_dig status ${String(params.status)}`);
      else if (name === "look" || name === "position_look") packets.push(`${stamp()} ${name} yaw ${Number(params.yaw).toFixed(0)}`);
      else if (name === "entity_action" || name === "held_item_slot" || name === "window_click" || name === "arm_animation") packets.push(`${stamp()} ${name} ${JSON.stringify(params).slice(0, 60)}`);
    }
    write.call(client, name, params);
  };
  let atBlast: number | null = null;
  let exploded = false;
  let serverYaw: number | null = null;
  let serverAngle: number | null = null;
  let serverUsing: boolean | null = null;
  let usingMs: number | null = null;
  let lastCreeperPos: Vec3 | null = null;
  let goneAt: number | null = null;
  const onGone = (e: Entity): void => {
    if (e.name !== "creeper") return;
    exploded = true;
    goneAt = Date.now();
    const c = lastCreeperPos ?? e.position;
    atBlast = Math.round(c.distanceTo(bot.entity.position) * 100) / 100;
    serverUsing = usingNow;
    usingMs = usingSince !== null ? Date.now() - usingSince : null;
    if (serverYaw !== null) {
      // The server's view (yaw only, as vanilla's blocking reads it): 0 faces +z, 90 faces -x.
      const vx = -Math.sin(serverYaw / DEG);
      const vz = Math.cos(serverYaw / DEG);
      const dx = c.x - bot.entity.position.x;
      const dz = c.z - bot.entity.position.z;
      const n = Math.hypot(dx, dz) || 1;
      serverAngle = Math.round(Math.acos(Math.max(-1, Math.min(1, (vx * dx + vz * dz) / n))) * DEG);
    }
    packets.push(`${stamp()} blast: ${atBlast} off, server yaw ${serverYaw?.toFixed(0)}, angle ${serverAngle}, use flag ${usingNow} for ${usingMs} ms; bot at ${bot.entity.position.x.toFixed(2)},${bot.entity.position.y.toFixed(2)}`);
  };
  bot.on("entityGone", onGone);
  const tracker = setInterval(() => {
    if (creeper?.position) lastCreeperPos = creeper.position.clone();
  }, 25);
  try {
    // The shooters first, the creeper as one begins to draw its bow at the bot (a draw is 20 ticks, then 40 to the
    // next on Easy): lit (flint and steel's fuse, 2 s here), so that its fuse and the draw begin together.
    let lit = false;
    let lastNoise = 0;
    if (place === "shooter") {
      // No NBT: with one, /summon skips the spawn's equipment and a skeleton comes without its bow (it then walks up to strike).
      await summonArmed(h.run, `summon minecraft:skeleton ${o.x - 3.5} ${o.y} ${o.z - 4.5}`);
      if (SKELETONS >= 2) await summonArmed(h.run, `summon minecraft:skeleton ${o.x - 1.5} ${o.y} ${o.z - 5.5}`);
      const drawing = (): boolean => Object.values(bot.entities).some((e) => e.name === "skeleton" && typeof (e.metadata as unknown[] | undefined)?.[8] === "number" && (((e.metadata as unknown[])[8] as number) & 1) === 1);
      const skeletons = (): string =>
        Object.values(bot.entities)
          .filter((e) => e.name === "skeleton")
          .map((e) => `${e.position.x.toFixed(1)},${e.position.y.toFixed(1)},${e.position.z.toFixed(1)} flags ${String((e.metadata as unknown[] | undefined)?.[8])}`)
          .join("; ");
      await eventually(drawing, "a skeleton drawing at the bot", 10000).catch((error: unknown) => {
        throw new Error(`${String(error)}: skeletons ${skeletons()}, health ${bot.health}`);
      });
      // Its next draw's start: the end of this one, then the start of the next.
      await eventually(() => !drawing(), "the draw's end", 4000);
      await eventually(drawing, "the next draw", 6000);
      packets.push(`${Date.now() - t0} a skeleton begins to draw (the creeper now)`);
      lit = true;
      if (NOISE) for (let i = 0; i < 8; i++) await h.run(`summon minecraft:chicken ${o.x + 5} ${o.y} ${o.z - 4}`);
    }
    await h.run(`summon minecraft:creeper ${o.x + 3.0} ${o.y} ${o.z + 0.5}${lit ? " {ignited:1b,Fuse:40}" : ""}`);
    while (Date.now() - t0 < 12000 && !exploded && !died) {
      if (fuseAt !== null && Date.now() - fuseAt > 6000) break;
      // The server's rotation of the bot while the fuse runs (one RCON connection, one command at a time).
      if (fuseAt !== null) {
        if (lit && NOISE && Date.now() - lastNoise >= 300) {
          lastNoise = Date.now();
          await h.run(`kill @e[type=minecraft:chicken,limit=1,x=${o.x + 4},y=${o.y},z=${o.z - 5},dx=2,dy=2,dz=2]`);
        }
        const out = await arena.cmd(`data get entity ${bot.username} Rotation`);
        const m = /\[(-?[\d.]+)f, (-?[\d.]+)f\]/.exec(out);
        if (m) {
          const yaw = Number(m[1]);
          if (serverYaw === null || Math.abs(yaw - serverYaw) >= 1) packets.push(`${stamp()} server rotation ${yaw.toFixed(0)}`);
          serverYaw = yaw;
        }
      } else await sleep(25);
    }
    await sleep(800);
  } finally {
    clearInterval(tracker);
    client.write = write;
    bot.removeListener("entityUpdate", onUpdate);
    bot.removeListener("entityUpdate", onSelf);
    bot.removeListener("entityGone", onGone);
    bot.removeListener("health", onHealth);
    bot._client.removeListener("damage_event", onDamage);
    bot.removeListener("death", onDeath);
  }
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  const reflexes = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 260)] : []));
  if (died) await eventually(() => bot.health > 0, "the respawn", 15000).catch(() => undefined);
  // The blast's loss: the health before it (the last reading 300 ms or more before the creeper was gone) less the least within 600 ms after.
  let blastLost: number | null = null;
  if (goneAt !== null) {
    const g = goneAt;
    const before = healths.filter(([t]) => t <= g - 300).pop()?.[1] ?? health0;
    const afterMin = Math.min(before, ...healths.filter(([t]) => t > g - 300 && t <= g + 600).map(([, hp]) => hp));
    blastLost = Math.round((before - (died ? 0 : afterMin)) * 10) / 10;
  }
  return { place, rep, lost: Math.round((health0 - (died ? 0 : minHealth)) * 10) / 10, blastLost, died, exploded, atBlast, reflexes, serverAngle, serverUsing, usingMs, packets };
}

describe("7a: a creeper fusing 2.5 off, full iron and a shield", () => {
  for (const place of ["shooter", "stairs", "deadend"] as Place[]) {
    test(`${place}: the shield blocks the blast or the run gets out (${REPS} reps)`, { skip: !want(place), timeout: REPS * 45000 + 30000 }, async (t) => {
      const reps: CreeperRep[] = [];
      for (let rep = 1; rep <= REPS; rep++) {
        if (rep > 1) {
          arena.body.reflexes.stop();
          await arena.body.reflexes.settled();
          await arena.reset();
        }
        const r = await creeperRep(place, rep);
        reps.push(r);
        const { packets, ...rest } = r;
        t.diagnostic(JSON.stringify(rest));
        if (TRACE) for (const p of packets) t.diagnostic(`  ${p}`);
      }
      t.diagnostic(`${place}: lost ${reps.map((r) => r.lost).join(", ")}, by the blast ${reps.map((r) => r.blastLost).join(", ")}; exploded ${reps.filter((r) => r.exploded).length}; angles ${reps.map((r) => r.serverAngle).join("/")}`);
      for (const r of reps) {
        assert.equal(r.died, false, `no death: ${JSON.stringify({ ...r, packets: undefined })}`);
        if (r.exploded && (r.atBlast ?? 99) < 6) assert.ok((r.blastLost ?? 0) <= 2, `the blast blocked or outrun: ${JSON.stringify({ ...r, packets: r.packets.slice(-25) })}`);
      }
    });
  }
});

// ---- the better sword ----------------------------------------------------------------------------

/** What the bot carries, by name (armour and off hand too). */
function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (let i = 5; i < arena.bot.inventory.slots.length; i++) {
    const item = arena.bot.inventory.slots[i];
    if (item) out[item.name] = (out[item.name] ?? 0) + item.count;
  }
  return out;
}

function freeOf36(): number {
  let free = 0;
  for (let i = 9; i <= 44; i++) if (!arena.bot.inventory.slots[i]) free += 1;
  return free;
}

/** Gives the items in order (one stack each, as /give lays them), waiting for each at the client. */
async function giveAll(items: Array<[string, number]>): Promise<void> {
  for (const [item, n] of items) {
    const had = carried()[item] ?? 0;
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
    await eventually(() => (carried()[item] ?? 0) >= had + n, `${n} ${item}`, 5000);
  }
}

/** The reflexes on, no program, until `done` or `ms`; the reflex events meanwhile. */
async function quietWhile(done: () => boolean, ms: number): Promise<string[]> {
  const cursor = arena.body.events.cursor();
  arena.body.reflexes.start();
  const until = Date.now() + ms;
  while (Date.now() < until && !done()) await sleep(100);
  // The reaction's end and its event (the table taken back after the craft).
  await sleep(1500);
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  return arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 400)] : []));
}

/** The kit beside the sword: full iron, a shield in the off hand and two carried, the cast portal's buckets, flint and steel, an iron pickaxe. */
async function kit(): Promise<void> {
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await eventually(() => arena.bot.inventory.slots[45]?.name === "shield" && arena.bot.inventory.slots[8]?.name === "iron_boots", "the armour and the shield");
}

/**
 * old2 (docs/phases/old2.md): the stand-in for the brain's room advisor (roomChoice.ts), as descentKit20g.itest.ts has it: the plain
 * spoil, the fewest first, two kinds a request. In a run the brain sets one; without it the body throws nothing (8j). Since 20f2
 * (earlyGear.ts sparePickaxeKnobs.room) the spare pickaxe is not refused for room: here its craft takes the slot the table left when
 * it was set down, and the table's drop asks for room at its pickup (blocks.ts roomForDrop): the model's answer in a run, none
 * in this test before: the table left lying, and no sword without it.
 */
const SPOIL = ["rotten_flesh", "bone", "wheat_seeds", "clay_ball"];
const roomAdvisor: RoomAdvisor = {
  advise: async (request: RoomRequest) => {
    const items = request.slots
      .filter((s) => SPOIL.includes(s.name))
      .sort((a, b) => a.count - b.count)
      .slice(0, 2)
      .map((s) => ({ item: s.name, count: s.count }));
    return { answer: { items, reason: "spoil" }, ms: 0, inputTokens: 0, outputTokens: 0 };
  }
};

describe("7a: the better sword from what is carried, between programs", () => {
  test("z1m-s1's inventory at 86 min, no free slot: the iron sword of 2 of its 11 iron, the table carried set down and taken back", { skip: !want("sword"), timeout: 240000 }, async (t) => {
    setRoomAdvisor(arena.bot, roomAdvisor);
    t.after(() => setRoomAdvisor(arena.bot, null));
    await kit();
    // The 36 slots as the death's state record had them (a tipped arrow is a plain one here).
    await giveAll([
      ["stone_sword", 1],
      ["iron_pickaxe", 1],
      ["crafting_table", 1],
      ["iron_ingot", 11],
      ["stick", 1],
      ["spruce_planks", 3],
      ["spruce_log", 8],
      ["shield", 1],
      ["shield", 1],
      ["coal", 5],
      ["arrow", 6],
      ["light_gray_wool", 1],
      ["bone_meal", 1],
      ["cobbled_deepslate", 9],
      ["cooked_porkchop", 8],
      ["calcite", 6],
      ["raw_copper", 13],
      ["clay_ball", 48],
      ["gravel", 16],
      ["flint", 14],
      ["bone", 6],
      ["rabbit_hide", 2],
      ["wheat_seeds", 1],
      ["smoker", 1],
      ["rotten_flesh", 11],
      ["copper_ingot", 1],
      ["string", 4],
      ["cooked_beef", 5],
      ["amethyst_block", 1],
      ["leather", 3],
      ["cooked_rabbit", 2],
      ["raw_gold", 4],
      ["torch", 3],
      ["smooth_basalt", 4],
      ["cobblestone", 64],
      ["cobblestone", 32]
    ]);
    // The two shields given apart lie in two slots (they do not stack): 36 stacks, no free slot.
    await eventually(() => freeOf36() === 0, "no free slot", 5000).catch(() => undefined);
    t.diagnostic(`free slots before: ${freeOf36()}`);
    // old2: the quiet moments before the sword as a run has them now, each the owner's rule after 7a wrote this case: the room
    // asked of the model at no free slot (20f2), the kit's water bucket of 3 ingots and the spare pickaxe (7p, earlyGear.ts,
    // before the better sword in the tick; the bucket is in 7a's own "kit still missing", BUCKETS_KEPT), the raw gold smelted
    // (11s): the sword comes after them (the wait took 88 s alone), so up to 150 s, and the sword's 2 counted beside what the
    // kit's iron things took.
    const q0 = Date.now();
    const events = await quietWhile(() => (carried().iron_sword ?? 0) > 0 && (carried().crafting_table ?? 0) > 0, 150000);
    const inv = carried();
    const kitIron = 3 * ((inv.bucket ?? 0) + (inv.water_bucket ?? 0)) + (inv.flint_and_steel ?? 0);
    t.diagnostic(JSON.stringify({ events, quietMs: Date.now() - q0, iron: inv.iron_ingot, kitIron, sword: inv.iron_sword, stone: inv.stone_sword, table: inv.crafting_table, stick: inv.stick ?? 0, free: freeOf36() }));
    assert.equal(inv.iron_sword, 1, `an iron sword: ${JSON.stringify(events)}`);
    assert.equal(inv.iron_ingot, 11 - 2 - kitIron, "the sword of 2 of the 11, beside the kit's iron things");
    assert.equal(inv.crafting_table, 1, "the table taken back");
    // old2: since 12x (ironBudget.ts item 9, 82d2da7c) the iron budget's quiet moment (early_gear, before better_sword in the
    // tick) makes the iron sword once all the rest of the kit is there, as here: 7a's sword from iron to spare, by either chore.
    assert.ok(events.some((e) => e.startsWith("better_sword:") || /^early_gear: .*an? iron_sword \(2\) made/.test(e)), JSON.stringify(events));
  });

  test("diamonds beyond a diamond pickaxe's 3 over an iron sword: the diamond sword", { skip: !want("sword"), timeout: 60000 }, async (t) => {
    // dia1 (docs/phases/dia1.md): 7a's own rule measured, the diamond gear off (on, the 5 diamonds become the boots first:
    // diamondGearDia1.itest.ts has that).
    diamondGearKnobs.make = false;
    t.after(() => {
      diamondGearKnobs.make = true;
    });
    await kit();
    await giveAll([
      ["iron_sword", 1],
      ["iron_pickaxe", 1],
      ["diamond", 5],
      ["stick", 2],
      ["crafting_table", 1],
      ["shield", 1],
      ["shield", 1],
      ["water_bucket", 1],
      ["bucket", 1],
      ["flint_and_steel", 1]
    ]);
    const events = await quietWhile(() => (carried().diamond_sword ?? 0) > 0 && (carried().crafting_table ?? 0) > 0, 20000);
    const inv = carried();
    t.diagnostic(JSON.stringify({ events, diamond: inv.diamond, sword: inv.diamond_sword }));
    assert.equal(inv.diamond_sword, 1, JSON.stringify(events));
    assert.equal(inv.diamond, 3);
  });

  test("the kit first: bare with 30 iron and a stone sword, no sword made (7p: the kit's iron things instead)", { skip: !want("sword"), timeout: 60000 }, async (t) => {
    await giveAll([
      ["stone_sword", 1],
      ["iron_ingot", 30],
      ["stick", 4],
      ["crafting_table", 1]
    ]);
    const events = await quietWhile(() => (carried().iron_sword ?? 0) > 0, 12000);
    t.diagnostic(JSON.stringify(events));
    assert.equal(carried().iron_sword ?? 0, 0, JSON.stringify(events));
    // 7p: the iron budget's things (the iron pickaxe, the armour pieces) are made of it instead.
    assert.ok((carried().iron_ingot ?? 0) < 30, JSON.stringify(events));
  });
});
