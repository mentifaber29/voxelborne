// Round 5w on the server: the blaze cage (mc.blazeCage) at the bisect fortress's spawners, on the
// fortress arena's ground (5u: the fixture laid at a place of its own and reset before each test, the
// spawners set to blazes or left empty). The reflexes on, as in a run, to show what stands back. Every
// result line is printed (CAGE ...). Needs a pool server, under the server's lock.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { Vec3 } from "vec3";
import type { Entity } from "prismarine-entity";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { readyShield } from "./shield";
import { chooseCage, closedKind, inBox, key, kindOf, roomClosed, type Box, type V3 } from "./cagePlan";
import { countLeftBehind, placeOf, resetArena, setSpawners, toWorld } from "../eval/arena/ground";
import { SPAWNERS } from "../eval/arena/knobs";
import { summonArmed } from "./testing/spawnHand";

let arena: Arena;
const place = placeOf("copy");
const nether = (command: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${command}`);
const FAR = toWorld(SPAWNERS[1], place);
const NEAR = toWorld(SPAWNERS[0], place);
/** Below the far spawner's stairs, on its bridge (the way up from the west). */
const FAR_FOOT = { x: FAR.x - 5 + 0.5, y: 60, z: FAR.z + 0.5 };
/** On the bridge east of the near spawner's steps. */
const NEAR_FOOT = { x: NEAR.x + 9 + 0.5, y: 60, z: NEAR.z + 0.5 };

before(async () => {
  arena = await openArena("BlazeCageBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await arena?.cmd("gamemode survival {bot}").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The ground reset (spawners as asked), the bot in survival with the run's kit at `feet`. */
async function setUp(spawners: "blaze" | "off", feet: { x: number; y: number; z: number }, cobblestone = 128): Promise<void> {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  await resetArena(arena.cmd, place, spawners);
  const bot = arena.bot;
  await nether(`forceload add ${Math.floor(feet.x) - 24} ${Math.floor(feet.z) - 24} ${Math.floor(feet.x) + 24} ${Math.floor(feet.z) + 24}`);
  await nether(`tp ${bot.username} ${feet.x} ${feet.y} ${feet.z} 90 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.distanceTo(new Vec3(feet.x, feet.y, feet.z)) < 1 && bot.entity.onGround, "the bot at the spawner's foot", 30000);
  await eventually(() => bot.blockAt(new Vec3(FAR.x, FAR.y, FAR.z))?.name === "spawner" || bot.blockAt(new Vec3(NEAR.x, NEAR.y, NEAR.z))?.name === "spawner", "the fortress at the client", 15000);
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  // The run kits' bow and 64 arrows too (5y: the cage shoots a few blazes from range before it builds).
  for (const [item, n] of [["iron_sword", 1], ["shield", 3], ["iron_pickaxe", 1], ["bow", 1], ["arrow", 64], ["cooked_beef", 24], ["cobblestone", Math.min(64, cobblestone)], ["cobblestone", cobblestone - Math.min(64, cobblestone)]] as const) if (n > 0) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "cobblestone"), "the kit", 8000);
  await readyShield(bot);
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await sleep(500);
}

interface Watch {
  stop(): void;
  /** Wither skeletons (or any mob but blazes) seen inside the room. */
  intruders: string[];
  /** Blazes seen first inside the room. */
  blazesInside: number;
  hurts: number;
  lost: number;
  deaths: number;
  reactions: string[];
}

/** While the skill runs: who comes into the room, the bot's hurts, the reactions the reflexes start. */
function watch(interior: () => Box | null): Watch {
  const bot = arena.bot;
  const w: Watch = { stop: () => undefined, intruders: [], blazesInside: 0, hurts: 0, lost: 0, deaths: 0, reactions: [] };
  const seenBlazes = new Set<number>();
  let health = bot.health;
  const onHealth = (): void => {
    if (bot.health < health) {
      w.hurts++;
      w.lost += health - bot.health;
    }
    health = bot.health;
  };
  const onDeath = (): void => {
    w.deaths++;
  };
  const onReaction = (data: { name: string; why: string }): void => void w.reactions.push(`${data.name}: ${data.why}`.slice(0, 160));
  const timer = setInterval(() => {
    const b = interior();
    if (!b) return;
    for (const e of Object.values(bot.entities) as Entity[]) {
      if (!e.position || e === bot.entity || e.type === "player") continue;
      const cell = { x: Math.floor(e.position.x), y: Math.floor(e.position.y + 0.1), z: Math.floor(e.position.z) };
      if (!inBox(cell, b)) continue;
      if (e.name === "blaze") {
        if (!seenBlazes.has(e.id)) {
          seenBlazes.add(e.id);
          w.blazesInside++;
        }
      } else if (e.name !== "item" && e.name !== "small_fireball" && e.name !== "experience_orb" && !w.intruders.includes(`${e.name} ${e.id}`)) w.intruders.push(`${e.name} ${e.id}`);
    }
  }, 250);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("reaction_start" as never, onReaction as never);
  w.stop = () => {
    clearInterval(timer);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("reaction_start" as never, onReaction as never);
  };
  return w;
}

/**
 * One call of the cage as the model makes it; `again`: called again after that many interruptions (a life-saving reflex, the
 * flight from a group: the call ends, the model calls again, as the goal's advice says), each named in `interrupted`.
 */
async function cage(options: Record<string, unknown>, timeoutMs = 590000, again = 0): Promise<Record<string, unknown>> {
  const interrupted: string[] = [];
  for (let call = 0; ; call++) {
    const out = await arena.body.runProgram(`return await mc.blazeCage(${JSON.stringify(options)});`, { timeoutMs });
    const error = (out.error as { message?: string } | undefined)?.message ?? String(out.error);
    if (out.status === "ok") return { ...(out.value as Record<string, unknown>), ...(interrupted.length ? { interrupted } : {}) };
    if (out.status !== "interrupted" || call >= again) return { status: out.status, error, ...(interrupted.length ? { interrupted } : {}) };
    interrupted.push(error.slice(0, 160));
    await arena.body.reflexes.settled();
  }
}

/** The room as the client sees it now: closed (no way of open cells out of it), and where not. */
function closedNow(spawner: V3, height: number): { closed: boolean; leak?: V3; interior: Box } {
  const bot = arena.bot;
  const interior: Box = { x0: spawner.x - 2, x1: spawner.x + 2, y0: spawner.y, y1: spawner.y + height - 1, z0: spawner.z - 2, z1: spawner.z + 2 };
  const r = roomClosed(interior, (p) => {
    const b = bot.blockAt(new Vec3(p.x, p.y, p.z));
    if (!b) return true;
    const full = b.boundingBox === "block" && (b as unknown as { shapes: number[][] }).shapes.length === 1;
    return closedKind(kindOf({ name: b.name, full }));
  });
  return { ...r, interior };
}

/** The order the cage's blocks went in (cobblestone appearing in the room's shell), by role. */
function placements(spawner: V3): { stop(): void; order: string[] } {
  const bot = arena.bot;
  const lookup = (x: number, y: number, z: number) => {
    const b = bot.blockAt(new Vec3(x, y, z));
    return b ? { name: b.name, full: b.boundingBox === "block" && (b as unknown as { shapes: number[][] }).shapes.length === 1 } : null;
  };
  // 9r: with the middle wall as the skill plans it (its cells "middle", after the room's own).
  const plan = chooseCage(lookup, spawner, bot.entity.position, { blocks: bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0) - 5, split: true }).plan;
  const roles = new Map(plan.cells.map((c) => [key(c.pos), c.role] as const));
  const order: string[] = [];
  const seen = new Set<string>();
  const onUpdate = (_old: unknown, now: { name: string; position: Vec3 } | null): void => {
    if (!now || now.name !== "cobblestone" || seen.has(key(now.position))) return;
    const role = roles.get(key(now.position));
    if (!role) return;
    seen.add(key(now.position));
    order.push(role);
  };
  bot.world.on("blockUpdate", onUpdate as never);
  return { stop: () => bot.world.removeListener("blockUpdate", onUpdate as never), order };
}

function blazesNear(p: V3, r: number): number {
  return Object.values(arena.bot.entities).filter((e) => e.name === "blaze" && e.position && e.position.distanceTo(new Vec3(p.x + 0.5, p.y, p.z + 0.5)) <= r).length;
}

describe("the blaze cage at the bisect fortress's spawners (5w)", () => {
  test("the far spawner, quiet (its spawner empty), 128 blocks: a cage 3 high (5y's default) closed from inside, the way in last, the top row's slits closed; then, the spawner on and two wither skeletons on its stairs, blazes spawn inside and are killed, no other mob comes in", async () => {
    await setUp("off", FAR_FOOT);
    const order = placements(FAR);
    arena.body.reflexes.start();
    let room: Box | null = null;
    const w = watch(() => room);
    let first: Record<string, unknown> = {};
    try {
      first = await cage({ minutes: 0.2, rods: 1 });
    } finally {
      order.stop();
    }
    const c = closedNow(FAR, Number(first.height ?? 2));
    room = c.interior;
    console.log(`CAGE quiet build ${JSON.stringify(first)}; closed ${c.closed}${c.leak ? ` (open at ${key(c.leak)})` : ""}; order ${order.order.join(",")}`);
    assert.equal(first.ready, true, JSON.stringify(first));
    assert.equal(c.closed, true, JSON.stringify(c.leak));
    assert.ok(order.order.length >= 45, `${order.order.length} placements seen`);
    assert.equal(first.height, 3, JSON.stringify(first));
    assert.equal(order.order.filter((r) => r !== "swap" && r !== "cap" && r !== "middle").pop(), "entrance", "the way in last (the slits and the middle wall after it)");
    // 9r: the middle wall after the room is closed, whole.
    const middle = (first.built as { middle?: { open: number; closed: number } } | undefined)?.middle;
    assert.ok(middle && middle.open === 0 && middle.closed >= 10, JSON.stringify(first.built));
    assert.ok(order.order.lastIndexOf("entrance") < order.order.indexOf("middle"), order.order.join(","));
    assert.equal((first.built as { slits?: { open: number } } | undefined)?.slits?.open ?? 0, 0, "no slit left open");
    // The spawner on, two wither skeletons on the stairs below the way in.
    await setSpawners(arena.cmd, place, "blaze");
    for (const dz of [-1, 1]) await summonArmed(nether, `summon minecraft:wither_skeleton ${FAR.x - 4 + 0.5} 61 ${FAR.z + dz + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
    const second = await cage({ minutes: 3, rods: 2 });
    w.stop();
    const still = closedNow(FAR, Number(first.height ?? 2));
    console.log(`CAGE quiet farm ${JSON.stringify(second)}; blazes seen inside ${w.blazesInside}; intruders ${JSON.stringify(w.intruders)}; hurts ${w.hurts} (${w.lost.toFixed(1)}); deaths ${w.deaths}; reactions ${JSON.stringify(w.reactions)}; closed ${still.closed}`);
    await nether(`kill @e[type=minecraft:wither_skeleton,x=${FAR.x - 20},y=40,z=${FAR.z - 20},dx=40,dy=40,dz=40]`);
    assert.equal(w.deaths, 0);
    assert.deepEqual(w.intruders, []);
    assert.ok(w.blazesInside >= 2, `${w.blazesInside} blazes inside`);
    assert.ok(Number(second.killed ?? 0) >= 1, JSON.stringify(second));
    // 18m (rodsEndKnobs.leave, the owner's word): the rods done, the cage is left at once through its wall, foes with the bot or
    // not (before: only with foes, 9r); closed otherwise (the farm's time).
    assert.ok(still.closed || (second.stoppedBecause === "rods" && /^left the cage through its wall/.test(String(second.left))), JSON.stringify({ closed: still.closed, stoppedBecause: second.stoppedBecause, left: second.left }));
    assert.ok(!w.reactions.some((r) => /^(flee|flee_group|break_off|defend|fight_close|take_cover|guard|shoot_back|climb_away|clean_up|gather)/.test(r)), JSON.stringify(w.reactions));
  });

  test("the far spawner under fire (its spawner on, two blazes there already): built closed, then farmed to 3 rods with the sword, the shield down", async () => {
    await setUp("blaze", FAR_FOOT);
    for (const [dx, dz] of [[1, -1], [-1, 1]]) await nether(`summon minecraft:blaze ${FAR.x + dx + 0.5} ${FAR.y + 1} ${FAR.z + dz + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => blazesNear(FAR, 8) >= 2, "the two blazes", 8000);
    arena.body.reflexes.start();
    let room: Box | null = { x0: FAR.x - 2, x1: FAR.x + 2, y0: FAR.y, y1: FAR.y + 2, z0: FAR.z - 2, z1: FAR.z + 2 };
    const w = watch(() => room);
    const t0 = Date.now();
    const out = await cage({ minutes: 8, rods: 3 }, 590000, 2);
    w.stop();
    const c = closedNow(FAR, Number(out.height ?? 2));
    room = null;
    console.log(`CAGE under fire ${JSON.stringify(out)}; ${((Date.now() - t0) / 1000).toFixed(0)} s; closed ${c.closed}; blazes inside ${w.blazesInside}; hurts ${w.hurts} (${w.lost.toFixed(1)}); deaths ${w.deaths}; intruders ${JSON.stringify(w.intruders)}`);
    assert.equal(w.deaths, 0);
    assert.equal(out.ready, true, JSON.stringify(out));
    // 9r: closed as built; the rods' end among blazes, hurt, leaves through the cage's wall (z9q-s7): open by that alone.
    assert.ok(/: built: [^"]*, closed/.test(JSON.stringify(out.log ?? [])), JSON.stringify(out.log));
    assert.ok(c.closed || /^left the cage through its wall/.test(String(out.left)), JSON.stringify({ closed: c.closed, left: out.left }));
    assert.ok(Number(out.rods) >= 3, JSON.stringify(out));
  });

  test("the near spawner under fire (its spawner on, two blazes in its room, the bot up its steps from the bridge): closed, then 3 rods, no death", async () => {
    await setUp("blaze", NEAR_FOOT);
    for (const [dx, dz] of [[-1, -1], [1, 1]]) await nether(`summon minecraft:blaze ${NEAR.x + dx + 0.5} ${NEAR.y + 1} ${NEAR.z + dz + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => blazesNear(NEAR, 10) >= 2, "the two blazes", 8000);
    arena.body.reflexes.start();
    let room: Box | null = { x0: NEAR.x - 2, x1: NEAR.x + 2, y0: NEAR.y, y1: NEAR.y + 2, z0: NEAR.z - 2, z1: NEAR.z + 2 };
    const w = watch(() => room);
    const t0 = Date.now();
    const out = await cage({ minutes: 6, rods: 3 }, 590000, 2);
    w.stop();
    room = null;
    const c = closedNow(NEAR, Number(out.height ?? 3));
    console.log(`CAGE near under fire ${JSON.stringify(out)}; ${((Date.now() - t0) / 1000).toFixed(0)} s; closed ${c.closed}; blazes inside ${w.blazesInside}; hurts ${w.hurts} (${w.lost.toFixed(1)}); deaths ${w.deaths}; intruders ${JSON.stringify(w.intruders)}`);
    assert.equal(w.deaths, 0);
    assert.equal(out.ready, true, JSON.stringify(out));
    // 9r: closed as built; the rods' end among blazes, hurt, leaves through the cage's wall (z9q-s7): open by that alone.
    assert.ok(/: built: [^"]*, closed/.test(JSON.stringify(out.log ?? [])), JSON.stringify(out.log));
    assert.ok(c.closed || /^left the cage through its wall/.test(String(out.left)), JSON.stringify({ closed: c.closed, left: out.left }));
    assert.ok(Number(out.rods) >= 3, JSON.stringify(out));
  });

  test("the emergency: at health 7 in the closed cage, the spawner on, walled in, healed to 16, the inner walls dug back", async () => {
    await setUp("off", FAR_FOOT);
    arena.body.reflexes.start();
    const built = await cage({ minutes: 0.1, rods: 1 });
    assert.equal(built.ready, true, JSON.stringify(built));
    const height = Number(built.height ?? 2);
    await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
    await eventually(() => arena.bot.food <= 16, "food down", 15000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    await arena.cmd(`damage {bot} ${Math.round(arena.bot.health - 7)} minecraft:generic`);
    await eventually(() => arena.bot.health <= 7.5, "health 7");
    await setSpawners(arena.cmd, place, "blaze");
    const low = arena.bot.health;
    const out = await cage({ minutes: 1.2, rods: 5 });
    const c = closedNow(FAR, height);
    // The room's air back: no cobblestone inside it (9r: but the middle wall's, its opening's two cells open).
    const middle = (built.built as { middle?: { axis: "x" | "z"; at: number; opening: V3 } } | undefined)?.middle;
    const wallCell = (x: number, y: number, z: number): boolean => !!middle && (middle.axis === "x" ? x === middle.at : z === middle.at) && !(x === middle.opening.x && z === middle.opening.z && y <= middle.opening.y + 1);
    let inside = 0;
    for (let x = c.interior.x0; x <= c.interior.x1; x++) for (let y = c.interior.y0; y <= c.interior.y1; y++) for (let z = c.interior.z0; z <= c.interior.z1; z++) if (!wallCell(x, y, z) && arena.bot.blockAt(new Vec3(x, y, z))?.name === "cobblestone") inside++;
    console.log(`CAGE emergency from health ${low}: ${JSON.stringify(out)}; cobblestone inside the room after ${inside}; health ${arena.bot.health}; closed ${c.closed}`);
    assert.ok(Number(out.emergencies) >= 1, JSON.stringify(out));
    assert.ok(inside <= (height === 2 ? 1 : 0), `${inside} cobblestone inside: the inner walls dug back (the block on the spawner stays in a room 2 high)`);
    // Healed in the walls (the line: "health 5.1 to 16.7 in 20 s"), alive at the end.
    const healed = /emergency[^"]*health [\d.]+ to ([\d.]+)/.exec(JSON.stringify(out.log ?? []));
    assert.ok(healed && Number(healed[1]) >= 15, JSON.stringify(out.log));
    assert.ok(arena.bot.health > 0);
  });

  // 5y: takeDown stays off by default (5w part 5c: the cage stays). Its last run on 5w's final tree burned to death digging the
  // cage down with the spawner on (37 hurts, 40 cobblestone left by the spawner): the take-down has no emergency of its own and is
  // not for use among a spawning spawner. Kept for the record, not run.
  test.skip("taken down when done (takeDown: true), the spawner on: how long, the hits, the blocks left by the spawner (the evidence for leaving the cage or not)", async () => {
    await setUp("off", FAR_FOOT);
    arena.body.reflexes.start();
    const built = await cage({ minutes: 0.1, rods: 1 });
    assert.equal(built.ready, true, JSON.stringify(built));
    await setSpawners(arena.cmd, place, "blaze");
    let room: Box | null = { x0: FAR.x - 2, x1: FAR.x + 2, y0: FAR.y, y1: FAR.y + 2, z0: FAR.z - 2, z1: FAR.z + 2 };
    const w = watch(() => room);
    const t0 = Date.now();
    const out = await cage({ minutes: 1.5, rods: 9, takeDown: true });
    w.stop();
    room = null;
    const seconds = (Date.now() - t0) / 1000;
    const left = await countLeftBehind(arena.cmd, place);
    console.log(`CAGE take down ${JSON.stringify(out)}; ${seconds.toFixed(0)} s in all; hurts ${w.hurts} (${w.lost.toFixed(1)}); deaths ${w.deaths}; cobblestone left in the box ${left.box}, by the spawners ${JSON.stringify(left.spawners)}`);
    assert.equal(w.deaths, 0);
    assert.ok(Number(out.takenDown ?? 0) >= 25, JSON.stringify(out));
  });

  test("the far spawner with the run kits' 64 blocks: 3 high, the roof first (after one block over the back fence)", async () => {
    await setUp("off", FAR_FOOT, 64);
    const order = placements(FAR);
    arena.body.reflexes.start();
    const out = await cage({ minutes: 0.1, rods: 1 });
    order.stop();
    const c = closedNow(FAR, Number(out.height ?? 3));
    console.log(`CAGE far 64 ${JSON.stringify(out)}; closed ${c.closed}${c.leak ? ` (open at ${key(c.leak)})` : ""}; order ${order.order.join(",")}`);
    assert.equal(out.ready, true, JSON.stringify(out));
    assert.equal(out.height, 3);
    assert.equal(c.closed, true);
    assert.ok(order.order.slice(0, 26).filter((r) => r === "roof" || r === "rim").length >= 24, order.order.join(","));
  });

  test("the near spawner (under the rock): the rock's roof kept, closed from inside", async () => {
    await setUp("off", NEAR_FOOT);
    const order = placements(NEAR);
    arena.body.reflexes.start();
    const out = await cage({ minutes: 0.2, rods: 1 });
    order.stop();
    const c = closedNow(NEAR, Number(out.height ?? 3));
    console.log(`CAGE near ${JSON.stringify(out)}; closed ${c.closed}${c.leak ? ` (open at ${key(c.leak)})` : ""}; order ${order.order.join(",")}`);
    assert.equal(out.ready, true, JSON.stringify(out));
    assert.equal(out.clear, 3, "the rock 3 above the floor");
    assert.equal(c.closed, true);
  });

  test("5y, defect 1: the near spawner under its low roof, a room 4 high asked, a wall's cell held by a mob that cannot be moved: no stand on the spawner (the basalt over the head), no loop without a wait, the bot not dropped; it answers that the cage cannot be closed and names the cell", async () => {
    await setUp("off", NEAR_FOOT);
    const bot = arena.bot;
    const lookup = (x: number, y: number, z: number) => {
      const b = bot.blockAt(new Vec3(x, y, z));
      return b ? { name: b.name, full: b.boundingBox === "block" && (b as unknown as { shapes: number[][] }).shapes.length === 1 } : null;
    };
    const plan = chooseCage(lookup, NEAR, bot.entity.position, { height: 4 }).plan;
    // A wall's cell at the room's highest open row (not the way in) that leaves the room open when it alone stays open (some
    // of the near room's top row are pockets in the rock), held by a zombified piglin that neither moves nor dies nor is fought
    // (neutral): 5w's n3-cage run (a mob in a wall's cell, given up on twice, then the block on the spawner without end).
    const closing = plan.cells.filter((c) => c.role === "wall" || c.role === "roof" || c.role === "floor" || c.role === "entrance");
    const leaks = (c: (typeof closing)[number]): boolean => {
      const filled = new Set(closing.filter((o) => o !== c).map((o) => key(o.pos)));
      return !roomClosed(plan.interior, (p) => filled.has(key(p)) || closedKind(kindOf(lookup(p.x, p.y, p.z)))).closed;
    };
    const held = closing.filter((c) => c.role === "wall" && leaks(c)).sort((a, b) => b.pos.y - a.pos.y)[0];
    assert.ok(held, "a wall's cell to hold");
    // bows2 (docs/phases/bows2.md): armed as a real one and proven, the owner's question 84 (bows1 kept it bare: a NoAI holder of a wall's cell, no fighter: its hand plays no part).
    await summonArmed(nether, `summon minecraft:zombified_piglin ${held.pos.x + 0.5} ${held.pos.y} ${held.pos.z + 0.5} {NoAI:1b,NoGravity:1b,Invulnerable:1b,Silent:1b,PersistenceRequired:1b}`);
    arena.body.reflexes.start();
    let lines = 0;
    const onLine = (): void => void lines++;
    bot.on("blaze_cage" as never, onLine as never);
    let dropped = false;
    const onEnd = (): void => void (dropped = true);
    bot.once("end", onEnd);
    // The event loop's lag while it runs (5w's kick: 31 s of it).
    let lag = 0;
    let tick = Date.now();
    const lagTimer = setInterval(() => {
      lag = Math.max(lag, Date.now() - tick - 100);
      tick = Date.now();
    }, 100);
    let out: Record<string, unknown> = {};
    try {
      out = await cage({ minutes: 0.2, rods: 1, height: 4 }, 300000);
    } finally {
      clearInterval(lagTimer);
      bot.removeListener("blaze_cage" as never, onLine as never);
      bot.removeListener("end", onEnd);
      await nether(`kill @e[type=minecraft:zombified_piglin,x=${NEAR.x},y=${NEAR.y},z=${NEAR.z},distance=..12]`).catch(() => undefined);
    }
    console.log(`CAGE low roof ${JSON.stringify(out)}; held cell ${key(held.pos)}; ${lines} lines; the loop's lag at most ${lag} ms; dropped ${dropped}`);
    assert.equal(dropped, false, "the bot was dropped by the server");
    assert.ok(lag < 2000, `the loop lagged ${lag} ms`);
    assert.ok(lines < 60, `${lines} cage lines`);
    assert.ok(!JSON.stringify(out.log ?? []).includes("up onto the spawner"), "no climb onto the spawner under the basalt");
    assert.equal(out.ready, false, JSON.stringify(out));
    assert.equal(out.stoppedBecause, "not closed", JSON.stringify(out));
    assert.ok(String(out.why).includes(`(${held.pos.x}, ${held.pos.y}, ${held.pos.z})`), String(out.why));
  });

  test("5y, item 4: the far spawner, a wither skeleton coming up its stairs while it builds: fought with the shield at hand (no reaction cuts the build: one alone is no group), the cage closed, no death", async () => {
    await setUp("off", FAR_FOOT);
    arena.body.reflexes.start();
    let room: Box | null = { x0: FAR.x - 2, x1: FAR.x + 2, y0: FAR.y, y1: FAR.y + 2, z0: FAR.z - 2, z1: FAR.z + 2 };
    const w = watch(() => room);
    const run = cage({ minutes: 0.2, rods: 1 });
    // Once the build is under way: a wither skeleton at the stairs' foot below the way in. (Two at hand once the bot is hurt
    // below 14 are a group the reflexes run from: the first run of this test, 9 hurts, then "flee_group: 2 wither_skeleton
    // (nearest 1.5); weight 2 of 2" cut the call, as the owner's rule says.)
    await eventually(() => inBox({ x: Math.floor(arena.bot.entity.position.x), y: Math.floor(arena.bot.entity.position.y + 0.2), z: Math.floor(arena.bot.entity.position.z) }, room!), "the bot in the room", 30000);
    await summonArmed(nether, `summon minecraft:wither_skeleton ${FAR.x - 6 + 0.5} 60 ${FAR.z + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
    const out = await run;
    w.stop();
    const c = closedNow(FAR, Number(out.height ?? 3));
    room = null;
    await nether(`kill @e[type=minecraft:wither_skeleton,x=${FAR.x - 20},y=40,z=${FAR.z - 20},dx=40,dy=40,dz=40]`);
    console.log(`CAGE fended ${JSON.stringify(out)}; closed ${c.closed}; hurts ${w.hurts} (${w.lost.toFixed(1)}); deaths ${w.deaths}; reactions ${JSON.stringify(w.reactions)}; intruders ${JSON.stringify(w.intruders)}`);
    assert.equal(w.deaths, 0);
    // Nothing cuts the build (one alone is no group); the skeleton fought with the shield at hand, or dead by the sword.
    assert.equal(out.status, undefined, JSON.stringify(out));
    assert.ok(!w.reactions.some((r) => /^(flee|flee_group|break_off|defend|fight_close|take_cover|guard|shoot_back|climb_away|clean_up|gather)/.test(r)), JSON.stringify(w.reactions));
    assert.equal(out.ready, true, JSON.stringify(out));
    assert.equal(c.closed, true);
    assert.ok(JSON.stringify(out.log ?? []).includes("wither_skeleton at hand") || Number((out.fended as { fights?: number } | undefined)?.fights ?? 0) >= 1 || w.intruders.length === 0, JSON.stringify(out));
  });

  test("5y, item 3: the far spawner on, three blazes about it, the bot at its stairs' foot: a spot outside its 16 in sight of it found on foot (the deltas north of the bridge), some shot from there first, then in, built closed, no death", async () => {
    await setUp("blaze", FAR_FOOT);
    for (const [dx, dz] of [[1, -2], [-1, 2], [0, 0]]) await nether(`summon minecraft:blaze ${FAR.x + dx + 0.5} ${FAR.y + 2} ${FAR.z + dz + 0.5} {PersistenceRequired:1b}`);
    await eventually(() => blazesNear(FAR, 8) >= 3, "the three blazes", 8000);
    arena.body.reflexes.start();
    let room: Box | null = { x0: FAR.x - 2, x1: FAR.x + 2, y0: FAR.y, y1: FAR.y + 2, z0: FAR.z - 2, z1: FAR.z + 2 };
    const w = watch(() => room);
    const t0 = Date.now();
    const out = await cage({ minutes: 3, rods: 2, spawner: FAR }, 590000, 2);
    w.stop();
    room = null;
    const c = closedNow(FAR, Number(out.height ?? 3));
    console.log(`CAGE thinned ${JSON.stringify(out)}; ${((Date.now() - t0) / 1000).toFixed(0)} s; closed ${c.closed}; hurts ${w.hurts} (${w.lost.toFixed(1)}); deaths ${w.deaths}; reactions ${JSON.stringify(w.reactions)}`);
    assert.equal(w.deaths, 0);
    const thinned = out.thinned as { killed: number; arrows: number; from: number } | undefined;
    assert.ok(thinned && thinned.arrows > 0, JSON.stringify(out.thinned));
    assert.ok(thinned.from > 16, `shot from ${thinned.from} off the spawner's middle`);
    assert.equal(out.ready, true, JSON.stringify(out));
    // 9r: closed as built; the rods' end among blazes, hurt, leaves through the cage's wall (z9q-s7): open by that alone.
    assert.ok(/: built: [^"]*, closed/.test(JSON.stringify(out.log ?? [])), JSON.stringify(out.log));
    assert.ok(c.closed || /^left the cage through its wall/.test(String(out.left)), JSON.stringify({ closed: c.closed, left: out.left }));
  });
});
