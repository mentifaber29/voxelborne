// Server test of round dive1 (docs/phases/dive1.md): the dragon's charge at a bot in its hole, inside blocks round its
// stand, or walled on a pillar, with a shield; the look turned to the dragon through the blocks (the line,
// diveKnobs.seenOnly off) against the look turned to it only while the eyes see it (the fix). The drill is 11r's
// (dragonCharge11r.itest.ts): a dragon with no crystals, the bot 30 to 40 out, the dragon sent down from away; its
// sitting's scan finds no one within 20 and at its end it charges the bot.
//
// DIVE1_PLACE:
//   hole    (default) on the island's ground: the reaction digs the hole (charge_hole) and holds in it.
//   pad     obsidian under the stand: no hole to be had, the reaction sets blocks round the stand and holds there.
//   pillar  on a column of end stone up high (DIVE1_PILLAR_Y, default 77: the feet at 78), blocks round the feet and
//           the head set by command before the dragon comes, the top open: the reaction (leave_height) holds there.
//           With DIVE1_PILLAR_Y=74 (the feet at 75) the charging dragon passes 3 to 5 below and its boxes reach the
//           bot; DIVE1_FACE=away sets the look away from the portal at the start instead of toward it.
// DIVE1_REPS reps an arm (default 4), line and fix in turn on the same spots (DIVE1_NSPOTS of them, default 4);
// DIVE1_ARMS (default "line,fix").
//
// Counted in each rep, while the charge's reaction runs and the dragon is within the shield's 30:
// - turnsUnseen / turnsSeen: the looks sent (bot.look) that point at the dragon's place, the dragon not seen / seen at
//   that moment (dragonSeen.ts, as the instrument). The order: line > 0, fix 0.
// - facingUnseen / unseen and facingSeen / seen: the samples (50 ms) in which the look as it stands points within 3
//   degrees at the dragon's place, of the samples with the dragon not seen / seen.
// - blocked: the blows the shield took (each one wears it: the off hand's damage going up), with the dragon seen or not.
// - hurts and the health lost (no resistance: the blows count), and of them the ones the server names the dragon's
//   (damage_event: mob_attack by it; a fall after a throw up and in_wall are named too, and many of the dragon's blows
//   at its closest come with no damage event at all), pushes (the bot's own motion packets, 1 a tick or more
//   across: a wing's throw), thrown (more than 6 from where the charge found it, more than 3 over its stand, or below
//   50), deaths; and each blow's line: the dragon seen or not, and how far off the look it was across.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { DAMAGE_TYPES } from "../eval/hits";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { dragonPhase, isDragon } from "./dragon";
import { diveKnobs, dragonSeen } from "./dragonSeen";
import { dragonSightKnobs } from "./dragonSight";
import { reactingOf } from "./reacting";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const SITTING = new Set([5, 6, 7]);
const r1 = (v: number): number => Math.round(v * 10) / 10;
const REACTIONS = new Set(["charge_hole", "leave_height"]);
/** The shield's range (dragonCharge.ts SHIELD_WITHIN). */
const SHIELD_WITHIN = 30;
const OFF_HAND = 45;
let deaths = 0;
/** The bot's hurts as the server named them (damage_event): the type and the entity that caused it. */
const damages: Array<{ t: number; type: string; by: string }> = [];
/** The bot's own motion packets (blocks a tick), as sent. */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];

before(async () => {
  // show_to_dragon would walk the bot into the scan's 20 (11r's drill runs with it off as well).
  dragonSightKnobs.workaround = false;
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "DiveTestBot" });
  bot.on("error", () => undefined);
  bot.on("death", () => {
    deaths += 1;
  });
  (bot as unknown as { _client: { on(e: string, f: (p: { entityId: number; velocity?: { x: number; y: number; z: number } }) => void): void } })._client.on("entity_velocity", (p) => {
    if (!bot.entity || p.entityId !== bot.entity.id || !p.velocity) return;
    pushes.push({ t: Date.now(), x: p.velocity.x, y: p.velocity.y, z: p.velocity.z });
  });
  (bot as unknown as { _client: { on(e: string, f: (p: { entityId: number; sourceTypeId: number; sourceCauseId: number }) => void): void } })._client.on("damage_event", (p) => {
    if (!bot.entity || p.entityId !== bot.entity.id) return;
    damages.push({ t: Date.now(), type: String(DAMAGE_TYPES[p.sourceTypeId] ?? p.sourceTypeId), by: p.sourceCauseId > 0 ? (bot.entities[p.sourceCauseId - 1]?.name ?? "?") : "" });
  });
});

after(async () => {
  diveKnobs.seenOnly = true;
  await prepareBot(bot, rcon, undefined, { x: 512, z: 512 }, trace).catch(() => undefined);
  await disconnect(bot);
  rcon?.close();
});

function dragonEntity(): Entity | null {
  return Object.values(bot.entities).find((e) => isDragon(e) && !!e.position) ?? null;
}

const send = (phase: number): Promise<string> => inEnd(`data merge entity @e[type=minecraft:ender_dragon,limit=1] {DragonPhase:${phase}}`);
const phaseNow = (): number | null => {
  const d = dragonEntity();
  return d ? dragonPhase(bot, d) : null;
};

/** The feet's height on the island's ground at (x, z), from the client: the highest solid block below 80 with air over it. */
function groundFeet(x: number, z: number): number {
  for (let y = 80; y > 40; y--) {
    const below = bot.blockAt(new Vec3(x, y - 1, z));
    const feet = bot.blockAt(new Vec3(x, y, z));
    if (below && below.boundingBox === "block" && feet?.boundingBox === "empty") return y;
  }
  return 0;
}

/** Puts the bot at (x, feet, z), facing `face` when given, and waits until it stands there. */
async function placeBot(x: number, feet: number, z: number, face?: { x: number; y: number; z: number }): Promise<void> {
  await inEnd(`tp ${bot.username} ${x} ${feet} ${z}${face ? ` facing ${face.x} ${face.y} ${face.z}` : ""}`);
  const until = Date.now() + 8000;
  while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.x - x) < 0.3 && Math.abs(bot.entity.position.z - z) < 0.3 && Math.abs(bot.entity.position.y - feet) < 0.6)) await sleep(100);
}

/** A fresh dragon (no crystals) and the kit: iron armour, a sword, a diamond pickaxe, end stone, food; no water bucket (no drop off a pillar). */
async function freshDragon(): Promise<void> {
  await prepareBot(
    bot,
    rcon,
    {
      end: { crystals: false },
      give: [
        { item: "minecraft:iron_sword", count: 1 },
        { item: "minecraft:diamond_pickaxe", count: 1 },
        { item: "minecraft:end_stone", count: 32 },
        { item: "minecraft:cooked_beef", count: 12 }
      ]
    },
    undefined,
    trace
  );
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
}

/** Before each rep: a new shield in the off hand, the end stone again, full health and food (the blows count: no resistance). */
async function readyBot(): Promise<void> {
  await rcon.send(`item replace entity ${bot.username} weapon.offhand with minecraft:shield`);
  await rcon.send(`clear ${bot.username} minecraft:end_stone`);
  await rcon.send(`give ${bot.username} minecraft:end_stone 32`);
  await rcon.send(`effect clear ${bot.username}`);
  await rcon.send(`effect give ${bot.username} minecraft:instant_health 1 10 true`);
  await rcon.send(`effect give ${bot.username} minecraft:saturation 2 20 true`);
  await rcon.send(`effect give ${bot.username} minecraft:fire_resistance 900 0 true`);
  await sleep(600);
}

/** Waits until it is away from the portal in flight (more than 35 out), then sends it down (phase 2). */
async function sendDownFromAway(limitMs = 90000): Promise<void> {
  const until = Date.now() + limitMs;
  while (Date.now() < until) {
    const d = dragonEntity();
    const ph = phaseNow();
    if (d && ph !== null && !SITTING.has(ph) && ph !== 2 && ph !== 3 && ph !== 4 && Math.hypot(d.position.x, d.position.z) > 35) break;
    await sleep(250);
  }
  await send(2);
}

function spotAt(bearing: number, out: number): { x: number; z: number; feet: number } {
  const b = (bearing * Math.PI) / 180;
  const x = Math.floor(Math.cos(b) * out) + 0.5;
  const z = Math.floor(Math.sin(b) * out) + 0.5;
  return { x, z, feet: groundFeet(Math.floor(x), Math.floor(z)) };
}

/** The off hand's shield: how much it is worn (each blow it takes wears it). */
function shieldWorn(): number | null {
  const item = bot.inventory.slots[OFF_HAND] as unknown as { name?: string; durabilityUsed?: number } | null;
  if (!item || item.name !== "shield") return null;
  try {
    return item.durabilityUsed ?? 0;
  } catch {
    return 0;
  }
}

/** Degrees between a look (mineflayer's yaw and pitch) and the direction from `eye` to `to`. */
function degreesOff(look: { yaw: number; pitch: number }, eye: Vec3, to: Vec3): number {
  const d = to.minus(eye);
  const n = Math.hypot(d.x, d.y, d.z) || 1;
  const fx = -Math.sin(look.yaw) * Math.cos(look.pitch);
  const fy = Math.sin(look.pitch);
  const fz = -Math.cos(look.yaw) * Math.cos(look.pitch);
  const cos = (fx * d.x + fy * d.y + fz * d.z) / n;
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
}

interface Rep {
  arm: string;
  label: string;
  charged: boolean;
  turnsUnseen: number;
  turnsSeen: number;
  unseen: number;
  facingUnseen: number;
  seen: number;
  facingSeen: number;
  blockedSeen: number;
  blockedUnseen: number;
  hurts: number;
  hurtsUnseen: number;
  /** Of the hurts, the dragon's own blows (the server's damage_event: a mob's attack, its cause the dragon) and the health they took. */
  blowHurts: number;
  blowLost: number;
  lost: number;
  pushes: number;
  maxPush: number;
  /** The most the bot's own motion packets carried upward (blocks a tick), and how far over its stand the bot got. */
  maxUp: number;
  lifted: number;
  thrown: boolean;
  /** Each blow that hurt and each the shield took: when, the dragon seen or not, how far, and how far off the look across. */
  blows: string[];
  died: boolean;
  closest: string;
  phases: string;
  reaction: string;
}

/** One charge (11r's oneCharge), a program holding the bot (mc.wait, started again 3 s after a cut, as the model's turn). */
async function oneCharge(arm: string, label: string, place: () => Promise<void>): Promise<Rep> {
  deaths = 0;
  pushes.length = 0;
  damages.length = 0;
  await place();
  const body = new Body(bot);
  body.reflexes.start();
  const cursor = body.events.cursor();
  const phases: Array<{ t: number; phase: number | null }> = [];
  let lastPhase: number | null | undefined;
  let farthest = 0;
  let lowest = bot.entity.position.y;
  const startY = bot.entity.position.y;
  let highest = startY;
  const blowLog: string[] = [];
  /** The hurts as they were seen in the health, named at the rep's end (the server's damage_event comes after the health). */
  const hurtLog: Array<{ t: number; lost: number; at: number }> = [];
  /** A blow's line: the dragon's bearing off the look, across (the shield blocks a source in the half before the look). */
  const blowLine = (what: string): string => {
    const d = dragonEntity();
    if (!d || !bot.entity) return what;
    const to = d.position.minus(bot.entity.position);
    const bearing = Math.atan2(-to.x, -to.z);
    const off = Math.abs(((((bearing - bot.entity.yaw) * 180) / Math.PI + 540) % 360) - 180);
    return `${what} at ${chargeAt ? r1((Date.now() - chargeAt) / 1000) : "?"} s: the dragon ${lastSeen ? "seen" : "not seen"}, ${r1(Math.hypot(to.x, to.z))} across and ${r1(to.y)} up, ${Math.round(off)} deg off the look across`;
  };
  let closest = Infinity;
  let closestAt = "";
  let chargeAt = 0;
  let atCharge: Vec3 | null = null;
  let stop = false;
  const count = { turnsUnseen: 0, turnsSeen: 0, unseen: 0, facingUnseen: 0, seen: 0, facingSeen: 0, blockedSeen: 0, blockedUnseen: 0, hurts: 0, hurtsUnseen: 0, blowHurts: 0, blowLost: 0, lost: 0 };
  /** The dragon within the shield's range while the charge's reaction runs: what the counts are about. */
  const guarding = (): Entity | null => {
    const d = dragonEntity();
    if (!d || !bot.entity || !REACTIONS.has(reactingOf(bot) ?? "")) return null;
    return bot.entity.position.distanceTo(d.position) <= SHIELD_WITHIN ? d : null;
  };
  const eyes = (): Vec3 => bot.entity.position.offset(0, 1.62, 0);
  // The looks sent: one that points at the dragon's place (the guard's aim, 1.5 over its feet) is a turn to it.
  const look0 = bot.look;
  bot.look = ((yaw: number, pitch: number, force?: boolean) => {
    const d = guarding();
    if (d && degreesOff({ yaw, pitch }, eyes(), d.position.offset(0, 1.5, 0)) < 1.5) {
      if (dragonSeen(bot, d)) count.turnsSeen += 1;
      else count.turnsUnseen += 1;
    }
    return look0.call(bot, yaw, pitch, force);
  }) as typeof bot.look;
  let lastSeen = false;
  let worn = shieldWorn();
  let health = bot.health;
  const watch = setInterval(() => {
    const d = dragonEntity();
    const ph = d ? dragonPhase(bot, d) : null;
    if (ph !== lastPhase) {
      lastPhase = ph;
      phases.push({ t: Date.now(), phase: ph });
      if (ph === 8 && !chargeAt) {
        chargeAt = Date.now();
        atCharge = bot.entity?.position.clone() ?? null;
      }
    }
    if (!bot.entity || deaths > 0) return;
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    highest = Math.max(highest, p.y);
    if (atCharge) farthest = Math.max(farthest, Math.hypot(p.x - atCharge.x, p.z - atCharge.z));
    if (d && chargeAt) {
      const dist = d.position.distanceTo(p);
      if (dist < closest) {
        closest = dist;
        closestAt = `${r1(dist)} at ${r1((Date.now() - chargeAt) / 1000)} s, the dragon at y ${r1(d.position.y)}, the feet ${r1(p.y)}`;
      }
    }
    if (d) lastSeen = dragonSeen(bot, d);
    const g = guarding();
    if (g) {
      const facing = degreesOff({ yaw: bot.entity.yaw, pitch: bot.entity.pitch }, eyes(), g.position.offset(0, 1.5, 0)) < 3;
      if (lastSeen) {
        count.seen += 1;
        if (facing) count.facingSeen += 1;
      } else {
        count.unseen += 1;
        if (facing) count.facingUnseen += 1;
      }
    }
    const w = shieldWorn();
    if (w !== null && worn !== null && w > worn) {
      if (lastSeen) count.blockedSeen += 1;
      else count.blockedUnseen += 1;
      if (blowLog.length < 40) blowLog.push(blowLine("blocked"));
    }
    if (w !== null) worn = w;
    if (bot.health < health - 0.01) {
      count.hurts += 1;
      if (!lastSeen) count.hurtsUnseen += 1;
      count.lost += health - bot.health;
      hurtLog.push({ t: Date.now(), lost: health - bot.health, at: blowLog.length });
      blowLog.push(blowLine(`hurt ${r1(health - bot.health)}`));
    }
    health = bot.health;
  }, 50);
  const holder = (async () => {
    while (!stop && deaths === 0) {
      await body.runProgram("await mc.wait(170000); return 'held';", { timeoutMs: 180000 });
      if (!stop) await sleep(3000);
    }
  })();
  try {
    await sendDownFromAway();
    const until = Date.now() + 150000;
    while (Date.now() < until && deaths === 0) {
      const done = chargeAt && phases.some((p) => p.t > chargeAt && p.phase !== 8);
      const end = done ? phases.find((p) => p.t > chargeAt && p.phase !== 8)!.t : 0;
      if (done && Date.now() - end > 8000 && !REACTIONS.has(reactingOf(bot) ?? "")) break;
      const satAndLeft = phases.some((p) => p.phase !== null && SITTING.has(p.phase)) && lastPhase === 4;
      if (satAndLeft && !chargeAt) {
        await sleep(3000);
        break;
      }
      await sleep(200);
    }
  } finally {
    stop = true;
    body.interrupt("the test: the rep is over");
    await holder;
    clearInterval(watch);
    body.reflexes.stop();
    bot.look = look0;
  }
  // Each hurt's name: the damage event nearest in time, within 0.7 s either side (the sample is up to 50 ms late).
  for (const h of hurtLog) {
    const named = damages.filter((d) => Math.abs(d.t - h.t) <= 700).sort((a, b) => Math.abs(a.t - h.t) - Math.abs(b.t - h.t))[0];
    if (named && named.type === "mob_attack" && named.by === "ender_dragon") {
      count.blowHurts += 1;
      count.blowLost += h.lost;
    }
    blowLog[h.at] = blowLog[h.at].replace(/^hurt [\d.]+/, (m) => `${m} (${named ? `${named.type}${named.by ? ` by ${named.by}` : ""}` : "no damage event"})`);
  }
  const blows = pushes.filter((p) => Math.hypot(p.x, p.z) >= 1);
  const events = body.events.since(cursor).filter((e) => e.type === "reflex") as Array<{ name: string; detail: string }>;
  return {
    arm,
    label,
    charged: chargeAt > 0,
    ...count,
    lost: r1(count.lost),
    blowLost: r1(count.blowLost),
    pushes: blows.length,
    maxPush: r1(pushes.reduce((m, p) => Math.max(m, Math.hypot(p.x, p.z)), 0)),
    maxUp: r1(pushes.reduce((m, p) => Math.max(m, p.y), 0)),
    lifted: r1(highest - startY),
    thrown: farthest > 6 || highest - startY > 3 || lowest < 50 || deaths > 0,
    blows: blowLog,
    died: deaths > 0,
    closest: closestAt || "none",
    phases: phases.map((p) => `${p.phase}`).join(" "),
    reaction: events.filter((e) => REACTIONS.has(e.name)).map((e) => `${e.name}: ${e.detail.slice(0, 420)}`).join(" || ") || "none"
  };
}

test("measured dive1: the charge at a bot in its hole, in blocks round its stand or walled on a pillar: the look turned to the dragon not seen, line against fix", async (t) => {
  const kind = (process.env.DIVE1_PLACE ?? "hole").trim();
  assert.ok(["hole", "pad", "pillar"].includes(kind), `DIVE1_PLACE=${kind}`);
  const reps = Number(process.env.DIVE1_REPS ?? 4);
  const arms = (process.env.DIVE1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
  const pillarY = Number(process.env.DIVE1_PILLAR_Y ?? 77);
  const results: Rep[] = [];
  await freshDragon();
  await sleep(1500);
  // 11r's spots: the highest ground 30 to 40 out, 30 degrees apart at least; not a pillar's top (the first run took the
  // one at (40, 76, 0) for ground: up high in the open, where the dragon is seen all the while).
  const all: Array<{ bearing: number; out: number; feet: number }> = [];
  for (let bearing = 0; bearing < 360; bearing += 10) for (let out = 30; out <= 40; out += 2) all.push({ bearing, out, feet: spotAt(bearing, out).feet });
  all.sort((a, b) => b.feet - a.feet || b.out - a.out);
  const spots: Array<[number, number]> = [];
  for (const c of all) {
    if (spots.length >= Number(process.env.DIVE1_NSPOTS ?? 4)) break;
    if (c.feet <= 55 || c.feet > 70 || spots.some(([b]) => Math.abs(((b - c.bearing + 540) % 360) - 180) < 30)) continue;
    spots.push([c.bearing, c.out]);
  }
  t.diagnostic(`place ${kind}; spots (bearing:out feet): ${spots.map(([b, o]) => `${b}:${o} ${spotAt(b, o).feet}`).join(", ")}`);
  assert.ok(spots.length > 0, "no ground 30 to 40 out");

  /** One rep at a spot: the stand made the same for both arms (a level floor 5 by 5 of end stone, the air over it clear). */
  const runAt = async (arm: string, bearing: number, out: number): Promise<Rep> => {
    let spot = spotAt(bearing, out);
    for (let i = 0; i < 20 && spot.feet <= 55; i++) {
      await sleep(250);
      spot = spotAt(bearing, out);
    }
    assert.ok(spot.feet > 55, `ground at bearing ${bearing}, ${out} out: ${spot.feet}`);
    const ground = spot.feet;
    const cx = Math.floor(spot.x);
    const cz = Math.floor(spot.z);
    const level = async (): Promise<void> => {
      await inEnd(`fill ${cx - 2} ${ground} ${cz - 2} ${cx + 2} ${Math.max(ground + 5, pillarY + 4)} ${cz + 2} minecraft:air`);
      await inEnd(`fill ${cx - 2} ${ground - 5} ${cz - 2} ${cx + 2} ${ground - 1} ${cz + 2} minecraft:end_stone`);
    };
    await level();
    let feet = ground;
    if (kind === "pad") await inEnd(`fill ${cx - 2} ${ground - 1} ${cz - 2} ${cx + 2} ${ground - 1} ${cz + 2} minecraft:obsidian`);
    if (kind === "pillar") {
      await inEnd(`fill ${cx} ${ground} ${cz} ${cx} ${pillarY} ${cz} minecraft:end_stone`);
      feet = pillarY + 1;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) await inEnd(`fill ${cx + dx} ${feet} ${cz + dz} ${cx + dx} ${feet + 1} ${cz + dz} minecraft:end_stone`);
    }
    await readyBot();
    diveKnobs.seenOnly = arm === "fix";
    // On the pillar the look as the cover's own order leaves it: at the side toward the dragon (the portal), level.
    const face = kind === "pillar" ? (process.env.DIVE1_FACE === "away" ? { x: spot.x * 2, y: feet + 1.62, z: spot.z * 2 } : { x: 0.5, y: feet + 1.62, z: 0.5 }) : undefined;
    try {
      const rep = await oneCharge(arm, `${kind} ${bearing}deg ${out} out (${spot.x}, ${feet}, ${spot.z})`, () => placeBot(spot.x, feet, spot.z, face));
      results.push(rep);
      t.diagnostic(JSON.stringify(rep));
      return rep;
    } finally {
      diveKnobs.seenOnly = true;
      // Beside the stand's column: the next rep's pillar is set into that column before the bot is put on it (the first
      // pillar run: 1 of health lost twice inside it, the dragon still 50 to 80 away).
      await inEnd(`tp ${bot.username} ${spot.x + 2} ${ground + 0.1} ${spot.z}`).catch(() => undefined);
      await level().catch(() => undefined);
    }
  };

  // The dragon's first look at the bot (dragonSight.ts: cached for its life): a charge in the open first, not counted,
  // so that every counted rep has a dragon that sees the bot whatever stands round it; again after a death (a new entity).
  const warmUp = async (): Promise<void> => {
    const [bearing, out] = spots[0];
    const spot = spotAt(bearing, out);
    await readyBot();
    diveKnobs.seenOnly = true;
    const rep = await oneCharge("warm-up", "open ground", () => placeBot(spot.x, spot.feet, spot.z));
    t.diagnostic(`warm-up (the dragon's first look at the bot, in the open): charged ${rep.charged}, died ${rep.died}; ${rep.reaction.slice(0, 200)}`);
    if (rep.died) {
      await freshDragon();
      await sleep(1500);
    }
    const cx = Math.floor(spot.x);
    const cz = Math.floor(spot.z);
    await inEnd(`fill ${cx - 2} ${spot.feet} ${cz - 2} ${cx + 2} ${spot.feet + 5} ${cz + 2} minecraft:air`);
    await inEnd(`fill ${cx - 2} ${spot.feet - 5} ${cz - 2} ${cx + 2} ${spot.feet - 1} ${cz + 2} minecraft:end_stone`);
  };
  await warmUp();
  for (let k = 0; k < reps; k++) {
    for (const arm of arms) {
      const [bearing, out] = spots[k % spots.length];
      const rep = await runAt(arm, bearing, out);
      if (rep.died) {
        await freshDragon();
        await sleep(1500);
        await warmUp();
      }
    }
  }
  for (const arm of arms) {
    const rs = results.filter((r) => r.arm === arm);
    const sum = (f: (r: Rep) => number): number => r1(rs.reduce((a, r) => a + f(r), 0));
    t.diagnostic(
      `SUMMARY ${kind} ${arm}: ${rs.length} reps, ${rs.filter((r) => r.charged).length} charged; turns to the dragon not seen ${sum((r) => r.turnsUnseen)} (seen ${sum((r) => r.turnsSeen)}); facing it not seen ${sum((r) => r.facingUnseen)} of ${sum((r) => r.unseen)} samples, seen ${sum((r) => r.facingSeen)} of ${sum((r) => r.seen)}; blocked ${sum((r) => r.blockedSeen)} seen + ${sum((r) => r.blockedUnseen)} not seen; hurts ${sum((r) => r.hurts)} (${sum((r) => r.hurtsUnseen)} not seen), health lost ${r1(sum((r) => r.lost))}; of them named the dragon's by a damage event ${sum((r) => r.blowHurts)}, ${r1(sum((r) => r.blowLost))}; pushes ${sum((r) => r.pushes)}; thrown ${rs.filter((r) => r.thrown).length}; died ${rs.filter((r) => r.died).length}`
    );
  }
  const fix = results.filter((r) => r.arm === "fix");
  assert.ok(results.length > 0);
  assert.equal(fix.reduce((a, r) => a + r.turnsUnseen, 0), 0, "the fix turns the look to no dragon that is not seen");
});
