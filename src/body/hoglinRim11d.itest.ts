// Round 11d on the server (docs/phases/11d.md): z10s-s5's death (the line 7f184d0, server 5, 192.2 min, "tried to swim in
// lava"). In the Nether, full iron with a golden helmet, a diamond sword, 3 shields, no pearls, mc.findFortress walked the
// bot up a slope of single jumps onto a ledge at y 54 (about -1472, 54, -2258.5); a hoglin heard for 5 s struck it there
// from 2.8 blocks (the first blow, no reaction before it) mid-jump: up to y 57.2 and about 7 across to the north-east, 26
// down into the lava lake (its top at y 31). escape_lava found no face to wall off and swam for a shore 15 off: dead in 4 s.
// The fixture 11d-z10s-ledge (read on server 5, the run's own world, after the run).
//
// Cases (HOGLIN11D names them, a comma list, all by default; HOGLIN11D_REPS the reps of each, default 2):
//   push-<kind>[-shield|-jump]  the push of one blow measured in the arena (flat stone, barriers round): the bot standing
//             still (reflexes off), facing the mob, its shield down (or up toward it, or jumping in place as up the run's
//             slope); the mob summoned with its AI 2.5 west (a ravager 3.5), killed at the blow. kind: zombie, hoglin,
//             ravager. One MEASURE line a rep: the across from the blow to where the body rests, the peak, the packet.
//   walk      the run's approach on the fixture: the bot at the slope's foot (-1466.5, 50, -2257.5), a program walking it
//             up the slope and over the ledge toward the search's pick (-1476, 50, -2262) as findFortress's leg did; a
//             hoglin on the ledge's plateau south-west of the ledge (-1476.5, 55, -2255.5), its AI on, the bot not seen yet.
//   stand     the bot standing on the ledge where the blow came (-1472.3, 54, -2258.5) in a program (mc.wait), a hoglin
//             summoned 7 off to the south-west on the plateau (-1477.5, 55, -2254.5), its AI on: it charges.
//   plateau   (16d, docs/phases/16d.md; only when named) the bot on the plateau 1.7 inside its north rim over the slope and the
//             lake (-1473.5, 55, -2256.5) in a program (mc.wait), beside where the run's hoglin struck from, a hoglin at hand 2.5
//             west (-1476, 55, -2256.5), its AI on 0.6 s on: the defend's step out of its push (edge.ts stepOutOfThePush, reach
//             2), where 11d's stand (by its blocked blow) is two north toward the rim, over which its open blow carries.
// One MEASURE line a rep. Asserted (HOGLIN11D_ASSERT, default on) for walk and stand: alive, no fall into the lava. Needs a
// running server (MC_SERVER, under lockrun); the place is laid from the fixture at its own coordinates in the Nether.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { recordFalls, type FallRecord } from "./fallLog";
import { inLavaNow } from "./lavaEscape";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, siteCells, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const ONLY = (process.env.HOGLIN11D ?? "").split(",").filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.HOGLIN11D_REPS ?? 2);
const CHECK = process.env.HOGLIN11D_ASSERT !== "0";
const TREE = process.env.HOGLIN11D_TREE ?? "fix";
const TAG = "hoglin11d";

let arena: Arena;
const h = arenaHelpers(() => arena);
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
const r2 = (n: number): number => Math.round(n * 100) / 100;
const falls: FallRecord[] = [];
let deaths = 0;
/** The bot's own velocity packets, read raw (blocks a tick). */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];
/** The explosions' pushes of the bot (a ghast's fireball from outside the box), read raw. */
const explosions: Array<{ t: number; x: number; y: number; z: number }> = [];

const LEDGE = readSite("11d-z10s-ledge");
/** 11d: ghasts and their fireballs within 100 of the ledge (the open lake: a burst from outside the box lifted the bot off the rim after the fight in a rep on each tree). */
const GHASTS = "x=-1572,y=0,z=-2362,dx=200,dy=128,dz=200";
const boxOf = (f: typeof LEDGE): string => `x=${f.kept.x0},y=${f.kept.y0},z=${f.kept.z0},dx=${f.kept.x1 - f.kept.x0},dy=${f.kept.y1 - f.kept.y0 + 20},dz=${f.kept.z1 - f.kept.z0}`;

function result(name: string, rep: number, data: Record<string, unknown>): void {
  console.log(`MEASURE ${TAG} ${TREE} ${name} ${rep} ${JSON.stringify(data)}`);
}

before(async () => {
  arena = await openArena("HoglinRimBot");
  useArena(arena);
  recordFalls(arena.bot, (fall) => falls.push(fall));
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("entity_velocity", (p) => {
    const v = p.velocity as { x: number; y: number; z: number } | undefined;
    if (!arena.bot.entity || p.entityId !== arena.bot.entity.id || !v) return;
    if (Math.hypot(v.x, v.z) >= 0.05) pushes.push({ t: Date.now(), x: v.x, y: v.y, z: v.z });
  });
  client.on("explosion", (p) => {
    const k = p.playerKnockback as { x: number; y: number; z: number } | undefined;
    if (k && Math.hypot(k.x, k.y, k.z) > 0.01) explosions.push({ t: Date.now(), x: k.x, y: k.y, z: k.z });
  });
});

after(async () => {
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[type=!minecraft:player,${boxOf(LEDGE)}]`).catch(() => undefined);
  await unloadSite((c) => nether(c), LEDGE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(arena.bot, null);
  arena.bot.clearControlStates();
  if (arena.bot.health <= 0) await eventually(() => arena.bot.health > 0 && !!arena.bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
});

/** z10s-s5's kit: a golden helmet, iron, a diamond sword, shields (one in the off hand), blocks, food. */
async function kit(shield = true): Promise<void> {
  for (const [slot, item] of [["head", "golden_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) {
    await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  }
  await h.give("diamond_sword");
  await h.give("diamond_pickaxe");
  await h.give("cobblestone", 8);
  await h.give("netherrack", 64);
  await h.give("cooked_beef", 6);
  if (shield) {
    await h.give("shield", 3);
    await readyShield(arena.bot);
    await eventually(() => arena.bot.inventory.slots[45]?.name === "shield", "the shield on");
  }
  await eventually(() => arena.bot.inventory.slots[6]?.name === "iron_chestplate", "the armour on");
}

/** Full health and food. */
async function heal(): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  await eventually(() => arena.bot.health >= 19.9 && arena.bot.food >= 20, "full health and food", 5000).catch(() => undefined);
}

// ---- the push of one blow, measured in the arena ------------------------------------------------------------------

const KINDS = { zombie: 2.5, hoglin: 2.5, ravager: 3.5 } as const;
const SUMMON_NBT: Record<keyof typeof KINDS, string> = {
  zombie: "CanPickUpLoot:0b,IsBaby:0b",
  hoglin: "IsImmuneToZombification:1b,Age:0",
  ravager: ""
};

for (const kind of Object.keys(KINDS) as Array<keyof typeof KINDS>) {
  for (const how of ["", "-shield", "-jump"] as const) {
    const name = `push-${kind}${how}`;
    for (let rep = 1; rep <= REPS; rep++) {
      test(`${name} ${rep}: one blow's push on flat ground, measured`, { skip: !want(name), timeout: 120_000 }, async () => {
        const bot = arena.bot;
        await kit(how === "-shield");
        await heal();
        const o = arena.origin;
        const from = { x: o.x + 0.5 - KINDS[kind], y: o.y, z: o.z + 0.5 };
        await h.run(`kill @e[type=!minecraft:player,x=${o.x - 13},y=${o.y - 2},z=${o.z - 13},dx=26,dy=12,dz=26]`);
        await sleep(300);
        const start = bot.entity.position.clone();
        await bot.lookAt(new Vec3(from.x, from.y + 1.2, from.z), true);
        if (how === "-shield") bot.activateItem(true);
        if (how === "-jump") bot.setControlState("jump", true);
        const pushes0 = pushes.length;
        const health0 = bot.health;
        const ticks: Array<{ t: number; p: Vec3; ground: boolean }> = [];
        const onTick = (): void => void ticks.push({ t: Date.now(), p: bot.entity.position.clone(), ground: bot.entity.onGround });
        bot.on("physicsTick", onTick);
        let blowAt = 0;
        let blowPos: Vec3 | null = null;
        let blowGround = true;
        let mobAt: Vec3 | null = null;
        const onHealth = (): void => {
          if (!blowAt && bot.health < health0 - 0.01) {
            blowAt = Date.now();
            blowPos = bot.entity.position.clone();
            blowGround = bot.entity.onGround;
            mobAt = Object.values(bot.entities).find((e) => e.name === kind)?.position.clone() ?? null;
          }
        };
        bot.on("health", onHealth);
        let shieldHit = false;
        const onSound = (s: string): void => {
          if (/shield\.block/.test(String(s))) shieldHit = true;
        };
        bot.on("soundEffectHeard" as never, onSound as never);
        try {
          await summonArmed(h.run, `summon minecraft:${kind} ${from.x} ${from.y} ${from.z} {${SUMMON_NBT[kind] ? `${SUMMON_NBT[kind]},` : ""}PersistenceRequired:1b,Tags:["${TAG}"],Rotation:[-90f,0f]}`);
          // The blow: a hurt, or the bot's own velocity packet (a blocked blow hurts nothing).
          const deadline = Date.now() + 8000;
          while (Date.now() < deadline && !blowAt && pushes.length === pushes0) {
            if (how === "-shield") {
              const mob = Object.values(bot.entities).find((e) => e.name === kind);
              if (mob) await bot.lookAt(mob.position.offset(0, 1, 0), true);
            }
            await sleep(20);
          }
          if (!blowAt && pushes.length > pushes0) {
            blowAt = pushes[pushes0].t;
            blowPos = ticks.length > 0 ? ticks[ticks.length - 1].p.clone() : bot.entity.position.clone();
            blowGround = bot.entity.onGround;
            mobAt = Object.values(bot.entities).find((e) => e.name === kind)?.position.clone() ?? null;
          }
          await h.run(`kill @e[type=minecraft:${kind},tag=${TAG}]`);
          bot.setControlState("jump", false);
          if (how === "-shield") bot.deactivateItem();
          // The bot's own velocity packet (it comes a tick after the hurt), then at rest: on the ground and still for 4 ticks,
          // 4 s at most.
          await eventually(() => pushes.length > pushes0, "the bot's own velocity packet", 1000).catch(() => undefined);
          await sleep(300);
          const until = Date.now() + 4000;
          for (;;) {
            await sleep(50);
            const last = ticks.slice(-5);
            const still = last.length === 5 && last.every((s) => s.ground) && Math.hypot(last[4].p.x - last[0].p.x, last[4].p.z - last[0].p.z) < 0.01;
            if (still || Date.now() > until) break;
          }
        } finally {
          bot.removeListener("physicsTick", onTick);
          bot.removeListener("health", onHealth);
          bot.removeListener("soundEffectHeard" as never, onSound as never);
          bot.clearControlStates();
          bot.deactivateItem();
        }
        const own = pushes.slice(pushes0);
        const at = blowPos as Vec3 | null;
        const rest = bot.entity.position.clone();
        const after = ticks.filter((s) => s.t >= blowAt);
        const peak = after.length > 0 ? Math.max(...after.map((s) => s.p.y)) - (at?.y ?? start.y) : 0;
        const farthest = at && after.length > 0 ? Math.max(...after.map((s) => Math.hypot(s.p.x - at.x, s.p.z - at.z))) : 0;
        const airTicks = after.filter((s) => !s.ground).length;
        // The push's way against the way from the mob through the bot (degrees; 0 is straight away from it).
        const m = mobAt as Vec3 | null;
        const awayDeg = at && m && Math.hypot(rest.x - at.x, rest.z - at.z) > 0.05 ? Math.round((Math.abs(Math.atan2(rest.z - at.z, rest.x - at.x) - Math.atan2(at.z - m.z, at.x - m.x)) * 180) / Math.PI) % 360 : null;
        // The jump's own hops after the blow are the bot's, not the push's: the across is to where it rests (no keys after the kill).
        result(name, rep, {
          blow: blowAt > 0,
          lost: r2(health0 - bot.health),
          shieldHit,
          onGroundAtBlow: blowGround,
          across: at ? r2(Math.hypot(rest.x - at.x, rest.z - at.z)) : null,
          acrossFromStart: r2(Math.hypot(rest.x - start.x, rest.z - start.z)),
          way: at ? `(${r2(rest.x - at.x)},${r2(rest.z - at.z)})` : null,
          farthest: r2(farthest),
          awayDeg: awayDeg === null ? null : awayDeg > 180 ? 360 - awayDeg : awayDeg,
          mobFrom: at && m ? r2(Math.hypot(at.x - m.x, at.z - m.z)) : null,
          airTicks,
          peak: r2(peak),
          packets: own.slice(0, 3).map((p) => `+${p.t - blowAt}ms (${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)}) across ${Math.hypot(p.x, p.z).toFixed(3)}`)
        });
      });
    }
  }
}

// ---- z10s-s5's ledge: a hoglin at the bot on the rim over the lava lake ---------------------------------------------

/** The slope's foot where the run's last leg began, the ledge where the blow came, the search's pick past the ledge. */
const FOOT = { x: -1466.5, y: 50, z: -2257.5 };
const LEDGE_AT = { x: -1472.3, y: 54, z: -2258.5 };
const PICK = { x: -1476, y: 50, z: -2262 };
/** The hoglin on the plateau south-west of the ledge (heard "west ~5", "south-west ~5" before its blow). */
const HOGLIN_WALK = { x: -1475.5, y: 55, z: -2254.5 };
const HOGLIN_STAND = { x: -1477.5, y: 55, z: -2254.5 };
/** 16d: the bot on the plateau inside its north rim, the hoglin at hand west of it. */
const PLATEAU = { x: -1473.5, y: 55, z: -2256.5 };
const HOGLIN_PLATEAU = { x: -1476, y: 55, z: -2256.5 };

let laid = false;

/** The place as the fixture has it: laid once a file (the run's own world, so only what reps changed), patched before each rep. */
async function layTheLedge(): Promise<void> {
  const t0 = Date.now();
  if (!laid) {
    await laySite((c) => nether(c), LEDGE);
    laid = true;
  }
  await nether(`kill @e[type=!minecraft:player,${boxOf(LEDGE)}]`);
  console.log(`${TAG}: laid z10s's ledge in ${Math.round((Date.now() - t0) / 1000)} s`);
}

async function patchTheLedge(): Promise<void> {
  const name = (state: string): string => state.replace(/^minecraft:/, "").replace(/\[.*$/, "");
  const differ = siteCells(LEDGE).filter(({ p, state }) => {
    const b = arena.bot.blockAt(p);
    return b && b.name !== name(state);
  });
  const set = await patchSite((c) => nether(c), LEDGE, (p) => arena.bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells; before: ${differ.slice(0, 8).map(({ p, state }) => `${p.x},${p.y},${p.z} ${arena.bot.blockAt(p)?.name}->${name(state)}`).join(" ")}`);
}

async function toPlace(p: Vec3Like, yaw = 90): Promise<void> {
  const bot = arena.bot;
  await arena.cmd(`execute in minecraft:the_nether run tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

interface Watch {
  t0: number;
  started: string[];
  ended: string[];
  programs: string[];
  falls: string[];
  fallTicks: string;
  lavaTicks: number;
  lowest: number;
  minHealth: number;
  died: boolean;
  pushes: string[];
  explosions: string[];
  /** At the first tick in the lava: the hoglin's distance then (or none alive). */
  lavaWith: string;
  /** The hoglin's blows: when, how far it was, the bot's place and whether a reaction was under way. */
  blows: string[];
  /** The first reaction: when, the hoglin's distance then, the blows before it. */
  firstReactionAt: string;
  stop(): void;
}

function watch(origin: Vec3Like): Watch {
  const bot = arena.bot;
  const t0 = Date.now();
  const falls0 = falls.length;
  const pushes0 = pushes.length;
  const explosions0 = explosions.length;
  const deaths0 = deaths;
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(2)}s`;
  const where = (): string => `(${r1(bot.entity.position.x - origin.x)},${r1(bot.entity.position.y - origin.y)},${r1(bot.entity.position.z - origin.z)})`;
  const hoglin = (): { d: number; p: Vec3 } | null => {
    const e = Object.values(bot.entities)
      .filter((x) => x.name === "hoglin" && x.position)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))[0];
    return e ? { d: r1(e.position.distanceTo(bot.entity.position)), p: e.position } : null;
  };
  let current: string | null = null;
  const w: Watch = { t0, started: [], ended: [], programs: [], falls: [], fallTicks: "", lavaTicks: 0, lowest: bot.entity.position.y, minHealth: bot.health, died: false, pushes: [], explosions: [], lavaWith: "", blows: [], firstReactionAt: "", stop: () => undefined };
  const onStart = (d: { name: string; why: string }): void => {
    current = d.name;
    const g = hoglin();
    if (!w.firstReactionAt) w.firstReactionAt = `${at()} ${d.name}, the hoglin ${g?.d ?? "?"} off, ${w.blows.length} blows before`;
    w.started.push(`${at()} ${d.name} ${where()} h${r1(bot.health)} hoglin ${g?.d ?? "?"}: ${String(d.why).slice(0, 170)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    current = null;
    w.ended.push(`${at()} ${d.name} ${where()}: ${String(d.outcome).slice(0, 200)}`);
  };
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01 && bot.health > 0) {
      const g = hoglin();
      const lava = !!(bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava;
      if (!lava && g && g.d < 5) w.blows.push(`${at()} from ${g.d} at ${where()} ${bot.entity.onGround ? "ground" : "air"} reaction ${current ?? "none"} shield ${bot.usingHeldItem ? "up" : "down"}`);
    }
    last = bot.health;
  };
  const onProgram = (): void => void w.programs.push(`${at()} start ${where()}${inLavaNow(bot) ? " IN LAVA" : ""}`);
  const onProgramEnd = (d: { status: string; ms: number }): void => void w.programs.push(`${at()} end ${d.status} after ${d.ms} ms ${where()}`);
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    w.lowest = Math.min(w.lowest, bot.entity.position.y);
    if (bot.health > 0) w.minHealth = Math.min(w.minHealth, bot.health);
    if ((bot.entity as typeof bot.entity & { isInLava?: boolean }).isInLava) {
      if (w.lavaTicks === 0) {
        const g = hoglin();
        w.lavaWith = `${at()} ${g ? `the hoglin ${g.d} off` : "no hoglin alive"}`;
      }
      w.lavaTicks += 1;
    }
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("program_start" as never, onProgram as never);
  bot.on("program_end" as never, onProgramEnd as never);
  bot.on("physicsTick", onTick);
  bot.on("health", onHealth);
  w.stop = () => {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("program_start" as never, onProgram as never);
    bot.removeListener("program_end" as never, onProgramEnd as never);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("health", onHealth);
    w.died = deaths > deaths0;
    w.falls = falls.slice(falls0).filter((f) => f.blocks >= 4).map((f) => `${f.blocks} from (${r1(f.from.x - origin.x)},${r1(f.from.y - origin.y)},${r1(f.from.z - origin.z)}) into ${f.landedIn}`);
    // The ticks before the first fall of 4 or more (the trace's fall event: "gap x y z g|a keys"), its start.
    const first = falls.slice(falls0).find((f) => f.blocks >= 4);
    const lastGround = first ? first.ticks.map((t) => t.split(" ")[4]).lastIndexOf("g") : -1;
    w.fallTicks = first ? first.ticks.slice(Math.max(0, lastGround - 24), lastGround + 6).join(" | ") : "";
    w.pushes = pushes.slice(pushes0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
    w.explosions = explosions.slice(explosions0).map((p) => `${((p.t - t0) / 1000).toFixed(2)}s (${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)})`);
  };
  return w;
}

/** The program the bot stands in until `until`; a cut one is followed by the model's next after `turnMs`. */
async function standing(until: number, turnMs: number): Promise<void> {
  while (Date.now() < until - 500) {
    const left = until - Date.now();
    const r = await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => null);
    if (r?.status === "interrupted") await sleep(turnMs);
    else await sleep(300);
    if (arena.bot.health <= 0) return;
  }
}

for (const kind of ["walk", "stand", "plateau"] as const) {
  for (let rep = 1; rep <= REPS; rep++) {
    const what = kind === "walk" ? "on the plateau as the bot walks up the slope" : kind === "stand" ? "charging the bot on the ledge" : "at hand on the plateau inside its rim";
    // 16d: "plateau" only when named.
    const skip = kind === "plateau" ? !ONLY.includes(kind) : !want(kind);
    test(`${kind} ${rep}: z10s's ledge over the lava lake, a hoglin ${what}: no fall`, { skip, timeout: 300_000 }, async () => {
      const bot = arena.bot;
      await layTheLedge();
      await kit();
      const startAt = kind === "walk" ? FOOT : kind === "stand" ? LEDGE_AT : PLATEAU;
      await toPlace(startAt, 90);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await patchTheLedge();
      await toPlace(startAt, 90);
      await eventually(() => bot.entity.onGround, "on the ground", 10000);
      await heal();
      await nether(`kill @e[type=!minecraft:player,${boxOf(LEDGE)}]`);
      await sleep(500);
      const hoglinAt = kind === "walk" ? HOGLIN_WALK : kind === "stand" ? HOGLIN_STAND : HOGLIN_PLATEAU;
      await nether(`summon minecraft:hoglin ${hoglinAt.x} ${hoglinAt.y} ${hoglinAt.z} {NoAI:1b,PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}"],Rotation:[-90f,0f]}`);
      await eventually(() => Object.values(bot.entities).some((e) => e.name === "hoglin"), "the hoglin seen", 5000);
      const sweepGhasts = (): void => {
        void nether(`kill @e[type=minecraft:ghast,${GHASTS}]`).catch(() => undefined);
        void nether(`kill @e[type=minecraft:fireball,${GHASTS}]`).catch(() => undefined);
      };
      sweepGhasts();
      const sweep = setInterval(() => {
        void nether(`kill @e[type=!minecraft:player,type=!minecraft:hoglin,type=!minecraft:item,${boxOf(LEDGE)}]`).catch(() => undefined);
        sweepGhasts();
      }, 1500);
      const wake = (): Promise<string> => nether(`execute as @e[type=minecraft:hoglin,tag=${TAG}] run data merge entity @s {NoAI:0b}`).catch(() => "");
      const w = watch(LEDGE_AT);
      arena.body.reflexes.start();
      const until = Date.now() + 20000;
      try {
        if (kind === "walk") {
          // The search's leg: up the slope and over the ledge toward its pick; the hoglin awake once the bot is near the top.
          let woke = false;
          const waker = setInterval(() => {
            if (!woke && bot.entity.position.x <= -1469.5) {
              woke = true;
              void wake();
            }
          }, 50);
          const r = await arena.body.runProgram(`await mc.goTo({x:${PICK.x},y:${PICK.y},z:${PICK.z}},{timeoutMs:15000}); return "there";`, { timeoutMs: 18000 }).catch(() => null);
          clearInterval(waker);
          if (!woke) void wake();
          if (r?.status === "interrupted") await sleep(4000);
        } else {
          setTimeout(() => void wake(), 600);
        }
        if (bot.health > 0) await standing(until, 4000);
      } finally {
        clearInterval(sweep);
      }
      await sleep(1500);
      arena.body.reflexes.stop();
      await arena.body.reflexes.settled();
      w.stop();
      const left = (await nether(`execute if entity @e[type=minecraft:hoglin,tag=${TAG},${boxOf(LEDGE)}]`).catch(() => "")).match(/Count: (\d+)/)?.[1] ?? "0";
      const p = bot.entity.position;
      result(kind, rep, {
        died: w.died,
        falls: w.falls,
        fallTicks: w.fallTicks,
        lavaTicks: w.lavaTicks,
        lavaWith: w.lavaWith,
        explosions: w.explosions,
        lowest: r1(w.lowest - LEDGE_AT.y),
        minHealth: r1(w.minHealth),
        at: `(${r1(p.x - LEDGE_AT.x)},${r1(p.y - LEDGE_AT.y)},${r1(p.z - LEDGE_AT.z)})`,
        hoglinLeft: left,
        firstReaction: w.firstReactionAt,
        blows: w.blows.slice(0, 6),
        pushes: w.pushes.slice(0, 6),
        started: w.started,
        ended: w.ended,
        programs: w.programs
      });
      await nether(`kill @e[type=!minecraft:player,${boxOf(LEDGE)}]`);
      if (w.died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
      if (CHECK) {
        assert.ok(!w.died, "alive");
        assert.ok(!w.falls.some((f) => / into lava$/.test(f)), `no fall into the lava: ${w.falls.join("; ")}`);
        assert.equal(w.lavaTicks, 0, "never in the lava");
      }
    });
  }
}
