// Round 6a on the server: zombies that follow the bot down its own mc.digDown stair at night and hit it
// from behind (r1 on the merged line, R187, server 1: 20 to 0 in 25 s in full iron, 18 hits of
// 1.1, no reflex at all).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { Vec3 } from "vec3";
import { nearbyEntities } from "./observe";
import { sealedIn } from "./reflexes";
import { readyShield } from "./shield";
import { entityInSight, lineOfSight } from "./sight";
import { lastAttacker } from "./threats";
import { boxSight, entityInReach } from "./vanilla";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { buildStairSite, clearStairSite, stairAt } from "./testing/stairSite";

let arena: Arena;
const h = arenaHelpers(() => arena);

/** The site: stone 11 wide, 30 deep and 33 long, open sky over it, barriers round it. The stair starts at its south end. */
const S = { x: 7800, top: 150, z: 7800 };
const LO = { x: S.x - 5, y: S.top - 30, z: S.z - 20 };
const HI = { x: S.x + 5, y: S.top + 10, z: S.z + 12 };
const START = { x: S.x, y: S.top, z: S.z + 10 };

async function fillSite(lo: { x: number; y: number; z: number }, hi: { x: number; y: number; z: number }, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await h.run(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} ${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

async function buildSite(): Promise<void> {
  await h.run(`forceload add ${LO.x - 1} ${LO.z - 1} ${HI.x + 1} ${HI.z + 1}`);
  await fillSite({ x: LO.x - 1, y: LO.y - 1, z: LO.z - 1 }, { x: HI.x + 1, y: HI.y + 1, z: HI.z + 1 }, "minecraft:barrier outline");
  await fillSite({ x: LO.x, y: LO.y, z: LO.z }, { x: HI.x, y: S.top - 1, z: HI.z }, "minecraft:stone");
  await fillSite({ x: LO.x, y: S.top, z: LO.z }, { x: HI.x, y: HI.y, z: HI.z }, "minecraft:air");
  // The open sky over it all (barriers only round it): a roof of barriers would not be a roof to the game's light.
  await fillSite({ x: LO.x - 1, y: HI.y + 1, z: LO.z - 1 }, { x: HI.x + 1, y: HI.y + 1, z: HI.z + 1 }, "minecraft:air");
}

async function clearSite(): Promise<void> {
  await h.run(`kill @e[type=!minecraft:player,x=${LO.x - 1},y=${LO.y - 1},z=${LO.z - 1},dx=${HI.x - LO.x + 2},dy=${HI.y - LO.y + 12},dz=${HI.z - LO.z + 2}]`).catch(() => undefined);
  await fillSite({ x: LO.x - 1, y: LO.y - 1, z: LO.z - 1 }, { x: HI.x + 1, y: HI.y + 1, z: HI.z + 1 }, "minecraft:air").catch(() => undefined);
  await h.run(`forceload remove ${LO.x - 1} ${LO.z - 1} ${HI.x + 1} ${HI.z + 1}`).catch(() => undefined);
}

before(async () => {
  arena = await openArena("StairFightBot");
});

after(async () => {
  arena?.body.reflexes.stop();
  await clearSite().catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
});

/** r1's kit: iron armour with a golden helmet, a shield in the off hand, a sword, a diamond pickaxe, blocks, steak, a water bucket. */
async function kit(): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("iron_sword");
  await h.give("diamond_pickaxe");
  await h.give("shield", 3);
  await h.give("cobblestone", 64);
  await h.give("cooked_beef", 32);
  await h.give("water_bucket");
  await readyShield(arena.bot);
}

/** The rest of what r1's bot carried at 14.4 min, the bow in the hand, the hunger bar at 19 with no saturation. */
async function asInR1(): Promise<void> {
  const bot = arena.bot;
  for (const [item, n] of [["cobblestone", 36], ["arrow", 54], ["oak_planks", 14], ["sand", 7], ["gravel", 6], ["bone", 5], ["bow", 5], ["raw_copper", 4], ["rotten_flesh", 4], ["leaf_litter", 3], ["bucket", 2], ["coal", 2], ["oak_boat", 2], ["flint", 1], ["flint_and_steel", 1], ["iron_axe", 1], ["iron_helmet", 1], ["spider_eye", 1], ["string", 1]] as const) {
    if (n === 1 || !["bow", "oak_boat", "bucket"].includes(item)) await h.give(item, n);
    else for (let k = 0; k < n; k++) await h.give(item, 1);
  }
  const bow = bot.inventory.items().find((i) => i.name === "bow");
  if (bow) await bot.equip(bow, "hand");
  await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
  await eventually(() => bot.food <= 19, "the hunger bar at 19", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

interface Sample {
  t: number;
  kind: "hurt" | "tick";
  bot: string;
  yaw: number;
  health: number;
  reacting: string | null;
  sealed: boolean;
  acting: boolean;
  fall: boolean;
  zombies: string[];
  attacker?: string;
}

const r1 = (v: number): number => Math.round(v * 10) / 10;

interface StairRun {
  start: { x: number; y: number; z: number };
  targetY: number;
  direction?: string;
  /** Waves of zombies: each summoned at its cells once the bot is `after` below the start. */
  waves: Array<{ after: number; at: Array<{ x: number; y: number; z: number }> }>;
  /** How long the digging goes on, run again after each interruption as the model does. */
  ms?: number;
  /** r1's inventory, the bow in the hand, the hunger bar at 19. */
  asInR1?: boolean;
  /** The waves' zombies as chicken jockeys (a baby zombie riding a chicken). */
  jockeys?: boolean;
  /** "off": no reflexes (as in r1, where none answered); "held": the tick kept quiet, so none of its reflexes starts (a stand-in for whatever held r1's). */
  reflexes?: "on" | "off" | "held";
}

interface StairOutcome {
  health: number;
  died: boolean;
  reactions: string[];
  hurts: number;
  /** The reflex events, "name: detail". */
  lines: string[];
  /** Each program's end: status and value or error. */
  programs: string[];
}

async function stairRun(t: { diagnostic(s: string): void }, run: StairRun): Promise<StairOutcome> {
  const START = run.start;
  {
    const bot = arena.bot;
    const cursor = arena.body.events.cursor();
    await kit();
    if (run.asInR1) await asInR1();
    await arena.cmd("time set midnight");
    await h.run(`tp {bot} ${START.x + 0.5} ${START.y} ${START.z + 0.5} 180 0`);
    await eventually(() => Math.abs(bot.entity.position.z - (START.z + 0.5)) < 0.3 && bot.entity.onGround, "the bot at the stair's top", 8000);
    const samples: Sample[] = [];
    const t0 = Date.now();
    const zombieLines = (): string[] =>
      Object.values(bot.entities)
        .filter((e) => e.name === "zombie" && e.position && e.position.distanceTo(bot.entity.position) < 12)
        .map((e) => {
          const p = e.position;
          return `#${e.id}@${r1(p.x)},${r1(p.y)},${r1(p.z)} d${r1(p.distanceTo(bot.entity.position))} reach ${entityInReach(bot, e).ok ? 1 : 0} sight ${entityInSight(bot, e) ? 1 : 0}`;
        });
    const reflexState = (): { acting: boolean; fall: boolean } => {
      const r = arena.body.reflexes as unknown as { acting: boolean; fall: { active: boolean } };
      return { acting: r.acting, fall: r.fall.active };
    };
    const sample = (kind: "hurt" | "tick", attacker?: string): void => {
      const p = bot.entity.position;
      samples.push({ t: Date.now() - t0, kind, bot: `${r1(p.x)},${r1(p.y)},${r1(p.z)}`, yaw: r1(bot.entity.yaw), health: r1(bot.health), reacting: arena.body.reflexes.reacting, sealed: sealedIn(bot), ...reflexState(), zombies: zombieLines(), ...(attacker ? { attacker } : {}) });
    };
    const onDamage = (packet: { entityId: number; sourceCauseId: number }): void => {
      if (packet.entityId !== bot.entity.id) return;
      const id = packet.sourceCauseId - 1;
      const e = bot.entities[id];
      sample("hurt", e ? `${e.name}#${id}` : `#${id}`);
    };
    bot._client.on("damage_event", onDamage);
    const reactions: string[] = [];
    const onStart = (data: { name: string; why: string }): void => {
      reactions.push(`${Date.now() - t0} ${data.name}: ${data.why}`);
    };
    bot.on("reaction_start" as never, onStart as never);
    const ticker = setInterval(() => sample("tick"), 500);
    let waves = 0;
    const summoner = setInterval(() => {
      const wave = run.waves[waves];
      if (!wave || bot.health <= 0 || bot.entity.position.y > START.y - wave.after) return;
      waves += 1;
      samples.push({ t: Date.now() - t0, kind: "tick", bot: "wave", yaw: 0, health: bot.health, reacting: null, sealed: false, acting: false, fall: false, zombies: [] });
      for (const z of wave.at) {
        if (run.jockeys) {
          // Out of the bot's sight, so set on it by a hit "by" the bot (a zombie takes as its target only one it sees, or one that hurt it).
          void h.run(`summon minecraft:chicken ${z.x + 0.5} ${z.y} ${z.z + 0.5} {PersistenceRequired:1b,Tags:["jockey"],Passengers:[{id:"minecraft:zombie",IsBaby:1b,PersistenceRequired:1b,Tags:["jockey"]}]}`).then(() =>
            h.run(`damage @e[type=minecraft:zombie,tag=jockey,limit=1,sort=nearest,x=${z.x},y=${z.y},z=${z.z}] 1 minecraft:player_attack by {bot}`)
          );
        } else void h.run(`summon minecraft:zombie ${z.x + 0.5} ${z.y} ${z.z + 0.5} {PersistenceRequired:1b,IsBaby:0b}`);
      }
    }, 100);
    const died = (): boolean => arena.body.events.since(cursor).some((e) => e.type === "death");
    const mode = run.reflexes ?? "on";
    if (mode !== "off") arena.body.reflexes.start();
    // "held": the tick kept quiet (as after each reaction, but without end), so no reflex of the tick acts.
    const holder = mode === "held" ? setInterval(() => {
      const r = arena.body.reflexes as unknown as { quietUntil: number };
      if (!arena.body.reflexes.reacting) r.quietUntil = Date.now() + 500;
    }, 20) : null;
    let result: Awaited<ReturnType<typeof arena.body.runProgram>> | null = null;
    const programs: string[] = [];
    try {
      const until = Date.now() + (run.ms ?? 90000);
      while (Date.now() < until && !died()) {
        result = await arena.body.runProgram(`return await mc.digDown(${run.targetY}${run.direction ? `, { direction: "${run.direction}" }` : ""});`, { timeoutMs: Math.max(1000, until - Date.now()) });
        programs.push(`${Date.now() - t0} ${result.status} ${JSON.stringify(result.value ?? result.error).slice(0, 700)}`);
        const value = result.value as { reached?: boolean; stoppedBecause?: string } | undefined;
        if (result.status === "ok" && (value?.reached || value?.stoppedBecause)) break;
        if (result.status === "error") break;
        await sleep(1000);
      }
      // What the reflexes do after the digging, for 10 s more while zombies are near.
      const more = Date.now() + (mode === "off" ? 0 : 25000);
      while (Date.now() < more && !died() && (arena.body.reflexes.reacting !== null || Object.values(bot.entities).some((e) => e.name === "zombie" && e.position.distanceTo(bot.entity.position) < 8))) await sleep(250);
    } finally {
      clearInterval(ticker);
      clearInterval(summoner);
      if (holder) clearInterval(holder);
      bot._client.removeListener("damage_event", onDamage);
      bot.removeListener("reaction_start" as never, onStart as never);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    const hurts = samples.filter((s) => s.kind === "hurt");
    const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
    const zombiesLeft = Object.values(bot.entities).filter((e) => e.name === "zombie").length;
    t.diagnostic(`health ${r1(bot.health)}; died ${died()}; hurts ${hurts.length}; zombies left ${zombiesLeft}; waves ${waves}; programs: ${programs.join(" | ")}`);
    t.diagnostic(`reactions: ${reactions.join(" | ")}`);
    t.diagnostic(`reflex lines: ${lines.map((l) => l.slice(0, 220)).join(" | ")}`);
    for (const s of samples) if (s.kind === "hurt" || s.zombies.length) t.diagnostic(JSON.stringify(s));
    // The stair's profile in the plane x = the start's (north to the left), open cells as dots.
    for (let y = START.y + 1; y >= run.targetY - 1; y--) {
      let row = "";
      for (let z = START.z - 14; z <= START.z + 3; z++) {
        const b = bot.blockAt(new Vec3(START.x, y, z));
        row += !b ? "?" : b.name === "air" || b.name === "cave_air" ? "." : b.name === "water" ? "w" : "#";
      }
      t.diagnostic(`profile y ${y} z ${START.z - 14}..: ${row}`);
    }
    assert.equal(waves, run.waves.length, "every wave summoned");
    return { health: bot.health, died: died(), reactions, hurts: hurts.length, lines, programs };
  }
}

/** r1: one zombie at the stair's top as the bot went down (the defend reflex killed it), then more from the top. */
function r1Waves(start: { x: number; y: number; z: number }): StairRun["waves"] {
  const top = (dx: number): { x: number; y: number; z: number } => ({ x: start.x + dx, y: start.y, z: start.z + 1 });
  return [{ after: 3, at: [top(0)] }, { after: 6, at: [top(0), top(1)] }, { after: 10, at: [top(-1), top(1)] }];
}

describe("zombies behind the bot in its digDown stair at night (6a)", () => {
  test("a straight stair (stone), three zombies on the steps behind the bot: it answers them and lives", async (t) => {
    await buildSite();
    try {
      const out = await stairRun(t, { start: START, targetY: START.y - 20, direction: "north", waves: [{ after: 4, at: [1, 2, 3].map((k) => ({ x: START.x, y: START.y - k + 1, z: START.z - k + 1 })) }] });
      assert.ok(!out.died, "the bot lived");
      assert.ok(out.reactions.length > 0, "a reflex answered");
    } finally {
      await clearSite();
    }
  });

  test("r1's place (sand over stone, the aquifer turning the stair twice), three zombies following from the top: it answers them and lives", async (t) => {
    await buildStairSite((c) => arena.cmd(c));
    try {
      const start = stairAt({ x: 6210, y: 63, z: -7423 });
      const out = await stairRun(t, { start, targetY: stairAt({ x: 0, y: 41, z: 0 }).y, waves: r1Waves(start), asInR1: true });
      assert.ok(!out.died, "the bot lived");
      assert.ok(out.reactions.length > 0, "a reflex answered");
      assert.ok(!out.lines.some((l) => l.startsWith("hit_unanswered")), out.lines.join(" | "));
    } finally {
      await clearStairSite((c) => arena.cmd(c));
    }
  });

  test("geometry: in r1's stair as dug, wherever a zombie could hit the bot by the game's rule, the bot sees it", async (t) => {
    const bot = arena.bot;
    await buildStairSite((c) => arena.cmd(c));
    try {
      await kit();
      const start = stairAt({ x: 6210, y: 63, z: -7423 });
      await h.run(`tp {bot} ${start.x + 0.5} ${start.y} ${start.z + 0.5} 180 0`);
      await eventually(() => Math.abs(bot.entity.position.z - (start.z + 0.5)) < 0.3 && bot.entity.onGround, "the bot at the stair's top", 8000);
      const trail: Vec3[] = [];
      const onTick = (): void => {
        const p = bot.entity.position;
        const last = trail[trail.length - 1];
        if (bot.entity.onGround && (!last || last.distanceTo(p) >= 0.25)) trail.push(p.clone());
      };
      bot.on("physicsTick", onTick);
      const out = await arena.body.runProgram(`return await mc.digDown(${stairAt({ x: 0, y: 41, z: 0 }).y});`, { timeoutMs: 120000 });
      bot.removeListener("physicsTick", onTick);
      t.diagnostic(`dug: ${out.status} ${JSON.stringify(out.value ?? out.error).slice(0, 300)}; ${trail.length} spots`);
      const open = (x: number, y: number, z: number): boolean => {
        const b = bot.blockAt(new Vec3(x, y, z));
        return !!b && b.boundingBox === "empty";
      };
      const unseen: string[] = [];
      let pairs = 0;
      const sealedAt = trail.filter((p) => sealedIn({ entity: { position: p } as never, blockAt: (q: Vec3) => bot.blockAt(q) } as never));
      t.diagnostic(`spots sealed in by the reflexes' rule: ${sealedAt.length} of ${trail.length}: ${sealedAt.slice(0, 20).map((p) => `${r1(p.x)},${r1(p.y)},${r1(p.z)}`).join(" ")}`);
      const overlap = (a: { min: Vec3; max: Vec3 }, b: { min: Vec3; max: Vec3 }): boolean =>
        a.min.x < b.max.x && a.max.x > b.min.x && a.min.y < b.max.y && a.max.y > b.min.y && a.min.z < b.max.z && a.max.z > b.min.z;
      for (const p of trail) {
        const botBox = { min: new Vec3(p.x - 0.3, p.y, p.z - 0.3), max: new Vec3(p.x + 0.3, p.y + 1.8, p.z + 0.3) };
        const eye = p.offset(0, 1.62, 0);
        const fx = Math.floor(p.x);
        const fy = Math.floor(p.y);
        const fz = Math.floor(p.z);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -2; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) {
          const cx = fx + dx;
          const cy = fy + dy;
          const cz = fz + dz;
          // A zombie stands on a floor with two cells of air (its 1.95).
          if (!open(cx, cy, cz) || !open(cx, cy + 1, cz) || open(cx, cy - 1, cz)) continue;
          for (const ox of [-0.2, 0, 0.2]) for (const oz of [-0.2, 0, 0.2]) {
            const zp = new Vec3(cx + 0.5 + ox, cy, cz + 0.5 + oz);
            const zBox = { min: new Vec3(zp.x - 0.3, zp.y, zp.z - 0.3), max: new Vec3(zp.x + 0.3, zp.y + 1.95, zp.z + 0.3) };
            if (overlap(zBox, botBox)) continue;
            const attackBox = { min: zBox.min.offset(-0.828, 0, -0.828), max: zBox.max.offset(0.828, 0, 0.828) };
            if (!overlap(attackBox, botBox)) continue;
            if (!lineOfSight(bot, zp.offset(0, 1.74, 0), eye)) continue;
            pairs += 1;
            const reach = boxSight(bot.world as never, eye, zBox).ok;
            const fake = { position: zp, height: 1.95, width: 0.6 } as never;
            const sight = entityInSight(bot, fake, eye);
            if (!reach && !sight) unseen.push(`bot ${r1(p.x)},${r1(p.y)},${r1(p.z)} zombie ${r1(zp.x)},${zp.y},${r1(zp.z)}`);
          }
        }
      }
      t.diagnostic(`pairs where a zombie could hit: ${pairs}; unseen by the bot: ${unseen.length}`);
      for (const u of unseen.slice(0, 40)) t.diagnostic(u);
      assert.equal(unseen.length, 0, unseen.slice(0, 5).join("; "));
    } finally {
      await clearStairSite((c) => arena.cmd(c));
    }
  });

  test("hungry and hurt (health 11, food 17) in the stair: a zombie that comes up behind during the meal ends the meal and is fought at once", async (t) => {
    const bot = arena.bot;
    await buildSite();
    try {
      await kit();
      await arena.cmd("time set midnight");
      await h.run(`tp {bot} ${START.x + 0.5} ${START.y} ${START.z + 0.5} 180 0`);
      await eventually(() => Math.abs(bot.entity.position.z - (START.z + 0.5)) < 0.3 && bot.entity.onGround, "the bot at the stair's top", 8000);
      await arena.cmd("effect give {bot} minecraft:hunger 10 255 true");
      await eventually(() => bot.food <= 17, "the hunger bar at 17", 15000);
      await arena.cmd("effect clear {bot} minecraft:hunger");
      await arena.cmd(`damage {bot} ${Math.round(bot.health - 11)} minecraft:generic`);
      await eventually(() => bot.health <= 11.5, "health 11");
      const t0 = Date.now();
      const cursor = arena.body.events.cursor();
      const reactions: string[] = [];
      const onStart = (data: { name: string; why: string }): void => {
        reactions.push(`${Date.now() - t0} ${data.name}: ${data.why}`);
      };
      bot.on("reaction_start" as never, onStart as never);
      const hits: number[] = [];
      const onDamage = (packet: { entityId: number; sourceCauseId: number }): void => {
        if (packet.entityId === bot.entity.id && packet.sourceCauseId > 0) hits.push(Date.now() - t0);
      };
      bot._client.on("damage_event", onDamage);
      let summonedAt = -1;
      const r = arena.body.reflexes as unknown as { acting: boolean };
      const watcher = setInterval(() => {
        // The zombie two steps behind once the meal is under way (the reflexes busy, no reaction named).
        // old3 (docs/phases/old3.md): since 21b (the owner's word of 2026-12-06: low health is healed where no mob is near, K1) the
        // meal at 11 with none within 12 is heal_up's, a reaction with a name: its meal counts too (the bot eating in it).
        const meal = (r.acting && arena.body.reflexes.reacting === null) || (arena.body.reflexes.reacting === "heal_up" && bot.usingHeldItem);
        if (summonedAt >= 0 || !meal) return;
        summonedAt = Date.now() - t0;
        const p = bot.entity.position.floored();
        void h.run(`summon minecraft:zombie ${p.x + 0.5} ${p.y + 1} ${p.z + 1.5} {PersistenceRequired:1b,IsBaby:0b}`);
      }, 50);
      arena.body.reflexes.start();
      try {
        const program = arena.body.runProgram(`return await mc.digDown(${START.y - 20}, { direction: "north" });`, { timeoutMs: 60000 });
        const until = Date.now() + 40000;
        while (Date.now() < until && bot.health > 0 && !(reactions.some((x) => / defend: /.test(x)) && !Object.values(bot.entities).some((e) => e.name === "zombie" && e.position.distanceTo(bot.entity.position) < 6))) await sleep(250);
        arena.body.interrupt("the test is over");
        await program;
      } finally {
        clearInterval(watcher);
        bot.removeListener("reaction_start" as never, onStart as never);
        bot._client.removeListener("damage_event", onDamage);
        arena.body.reflexes.stop();
        await arena.body.reflexes.settled();
      }
      const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
      const answered = reactions.map((x) => Number(x.split(" ")[0])).find((ms) => ms >= summonedAt) ?? -1;
      t.diagnostic(`zombie at ${summonedAt} ms; hits at ${hits.join(", ")}; reactions ${reactions.join(" | ")}; health ${r1(bot.health)}; ${lines.map((l) => l.slice(0, 200)).join(" | ")}`);
      assert.ok(summonedAt >= 0, "the meal began");
      assert.ok(bot.health > 0, "alive");
      // Before 6a the meal held the reflexes: the defend reflex 3.0 s after the zombie came (the meal's own time), after its first hit.
      assert.ok(answered >= 0 && answered - summonedAt <= 1500, `answered ${answered - summonedAt} ms after the zombie came`);
      // old3: the meal stopped by the zombie, the tick's own meal's line (6a) or heal_up's (21b K1: given way to it at hand or to its
      // blow, gearDanger.ts choreCut; or its own step's end for a hostile within 8 or a mob's hit, healFirst.ts healHoldStep).
      const mealStopped = (l: string): boolean =>
        /^eat: the meal stopped: (hit by zombie|zombie [\d.]+ blocks away, in reach)/.test(l) || /^heal_up: .*(stopped: given way: (hurt [\d.]+ s ago|zombie [\d.]+ blocks away)|: a hostile came within [\d.]+|: struck by zombie)/.test(l);
      assert.ok(lines.some(mealStopped), lines.join(" | "));
    } finally {
      await clearSite();
    }
  });

  test("r1's place with no reflexes (as in r1, where none answered): digDown stops under the zombies' hits and says who hit from where", async (t) => {
    await buildStairSite((c) => arena.cmd(c));
    try {
      const start = stairAt({ x: 6210, y: 63, z: -7423 });
      const out = await stairRun(t, { start, targetY: stairAt({ x: 0, y: 41, z: 0 }).y, waves: r1Waves(start).slice(0, 1), asInR1: true, reflexes: "off", ms: 60000 });
      const last = out.programs[out.programs.length - 1] ?? "";
      assert.ok(!out.died, "the bot lived");
      // Behind, or beside when it has pressed into the bot (0.3 off).
      assert.match(last, /under attack: [23] hits by zombie in [\d.]+ s, the last one [\d.]+ off, (behind|beside)/, last);
      assert.ok(out.hurts <= 4, `${out.hurts} hits before the stop`);
    } finally {
      await clearStairSite((c) => arena.cmd(c));
    }
  });

  test("r1's place with the tick's reflexes held quiet: the unanswered hits are named with the reflexes' state, and the bot turns to the zombie and fights it", async (t) => {
    await buildStairSite((c) => arena.cmd(c));
    try {
      const start = stairAt({ x: 6210, y: 63, z: -7423 });
      const out = await stairRun(t, { start, targetY: stairAt({ x: 0, y: 41, z: 0 }).y, waves: r1Waves(start).slice(0, 1), asInR1: true, reflexes: "held", ms: 30000 });
      const unanswered = out.lines.find((l) => l.startsWith("hit_unanswered"));
      assert.ok(!out.died, "the bot lived");
      assert.ok(unanswered && /3 hits in [\d.]+ s by zombie #\d+ with no reflex answering; the last one at .* in reach/.test(unanswered) && /quiet for \d+ ms/.test(unanswered), unanswered ?? out.lines.join(" | "));
      assert.ok(out.reactions.some((r) => / answer_hit: 3 hits by zombie/.test(r)), out.reactions.join(" | "));
      assert.ok(out.lines.some((l) => /^answer_hit: .*turned to it and fought it: killed zombie/.test(l)), out.lines.join(" | "));
    } finally {
      await clearStairSite((c) => arena.cmd(c));
    }
  });

  test("a chicken jockey (a baby zombie riding a chicken) is where the server has it, on its chicken, and the defend reflex answers it (before 6a the client kept it at its spawn)", async (t) => {
    const bot = arena.bot;
    await kit();
    await arena.cmd("time set midnight");
    const o = arena.at(0, 0, 0);
    await h.run(`summon minecraft:chicken ${o.x + 6.5} ${o.y} ${o.z + 0.5} {PersistenceRequired:1b,Passengers:[{id:"minecraft:zombie",IsBaby:1b,PersistenceRequired:1b}]}`);
    await eventually(() => Object.values(bot.entities).some((e) => e.name === "zombie"), "the jockey", 5000);
    const lines: string[] = [];
    const off: number[] = [];
    const reactions: string[] = [];
    const onStart = (data: { name: string; why: string }): void => {
      reactions.push(`${data.name}: ${data.why}`);
    };
    bot.on("reaction_start" as never, onStart as never);
    const hits: string[] = [];
    const onDamage = (packet: { entityId: number; sourceCauseId: number }): void => {
      if (packet.entityId === bot.entity.id) hits.push(bot.entities[packet.sourceCauseId - 1]?.name ?? `#${packet.sourceCauseId - 1}`);
    };
    bot._client.on("damage_event", onDamage);
    arena.body.reflexes.start();
    try {
      for (let i = 0; i < 12 && bot.health > 0; i++) {
        await sleep(1000);
        const z = Object.values(bot.entities).find((e) => e.name === "zombie");
        const c = Object.values(bot.entities).find((e) => e.name === "chicken");
        const server = await h.run(`data get entity @e[type=minecraft:zombie,limit=1,sort=nearest,x=${o.x},y=${o.y},z=${o.z},distance=..30] Pos`);
        const pos = /\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]/.exec(server);
        if (z && pos) off.push(Math.hypot(z.position.x - Number(pos[1]), z.position.z - Number(pos[3])));
        lines.push(`${i}s: client zombie ${z ? `${r1(z.position.x)},${r1(z.position.y)},${r1(z.position.z)} vehicle ${z.vehicle?.name ?? "none"}` : "none"}; chicken ${c ? `${r1(c.position.x)},${r1(c.position.y)},${r1(c.position.z)}` : "none"}; server zombie ${server.replace(/^.*data: /, "")}; health ${r1(bot.health)}`);
      }
    } finally {
      bot.removeListener("reaction_start" as never, onStart as never);
      bot._client.removeListener("damage_event", onDamage);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
    }
    for (const l of lines) t.diagnostic(l);
    t.diagnostic(`hits: ${hits.join(", ")}; reactions: ${reactions.join(" | ")}`);
    assert.ok(off.length >= 2, "the jockey seen on the server and the client");
    assert.ok(Math.max(...off) <= 1, `the client's rider ${off.map(r1).join(", ")} off the server's`);
    assert.ok(reactions.some((r) => /^defend: .*zombie/.test(r)), reactions.join(" | "));
  });

});
