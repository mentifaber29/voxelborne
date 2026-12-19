// Server tests of round 11r: the dragon's charge at the bot (phase 8) and the hole against its throw (dragonCharge.ts),
// line against fix. The file imports nothing of dragonCharge.ts or dragonWalks.ts, so it runs on a tree without them (the
// line) as well; DRAGON_CHARGE_HOLE=off and DRAGON_WALK_TIMING=off turn the fix off on a tree with it.
//
// Each rep: a fresh dragon (no crystals), the bot placed on the island's ground 30 to 40 out in the open, the dragon
// sent down from away; its first sitting's scan finds no one within 20, and at its end it charges the bot (its look at
// 150 in the open: 11h's "fresh, in the open 30 out: 6 8"). DRAGON_SIGHT_WORKAROUND=off for both trees (show_to_dragon
// would walk the bot into the scan's 20). Counted: the charges, the dragon's blows (the bot's own motion packets: a push
// of 1 a tick or more across), the throws (the bot more than 6 from its stand across, or below 50), the deaths (out of
// the world), the holes (charge_hole's outcome).
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { RconClient } from "../server/rcon";
import { loadEvalConfig } from "../eval/config";
import { connectBot, disconnect } from "../eval/runner";
import { prepareBot } from "../eval/setup";
import { Body } from "./body";
import { dragonPhase, isDragon } from "./dragon";

let bot: Bot;
let rcon: RconClient;
const trace = (): void => undefined;
const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
const inEnd = (c: string): Promise<string> => rcon.send(`execute in minecraft:the_end run ${c}`);
const SITTING = new Set([5, 6, 7]);
const r1 = (v: number): number => Math.round(v * 10) / 10;
let deaths = 0;
/** The bot's own motion packets (blocks a tick), as sent. */
const pushes: Array<{ t: number; x: number; y: number; z: number }> = [];

before(async () => {
  const config = loadEvalConfig();
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
  bot = await connectBot({ ...config, botUsername: "ChargeTestBot" });
  bot.on("error", () => undefined);
  bot.on("death", () => {
    deaths += 1;
  });
  (bot as unknown as { _client: { on(e: string, f: (p: { entityId: number; velocity?: { x: number; y: number; z: number } }) => void): void } })._client.on("entity_velocity", (p) => {
    if (!bot.entity || p.entityId !== bot.entity.id || !p.velocity) return;
    pushes.push({ t: Date.now(), x: p.velocity.x, y: p.velocity.y, z: p.velocity.z });
  });
});

after(async () => {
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

/** Puts the bot at (x, feet, z) and waits until it stands there. */
async function placeBot(x: number, feet: number, z: number): Promise<void> {
  await inEnd(`tp ${bot.username} ${x} ${feet} ${z}`);
  const until = Date.now() + 8000;
  while (Date.now() < until && !(bot.entity.onGround && Math.abs(bot.entity.position.x - x) < 0.3 && Math.abs(bot.entity.position.z - z) < 0.3 && Math.abs(bot.entity.position.y - feet) < 0.6)) await sleep(100);
}

/** The g3 kit (11h's fight test's, end stone for the way out of a hole), iron armour, resistance (the blows hurt nothing; the void kills). */
async function freshDragon(): Promise<void> {
  await prepareBot(bot, rcon, {
    end: { crystals: false },
    give: [
      { item: "minecraft:iron_sword", count: 1 },
      { item: "minecraft:diamond_pickaxe", count: 1 },
      // CHARGE_ENDSTONE=0: no blocks to build a cover of (the shield alone).
      ...(process.env.CHARGE_ENDSTONE === "0" ? [] : [{ item: "minecraft:end_stone", count: 32 }]),
      { item: "minecraft:cooked_beef", count: 12 },
      // CHARGE_BUCKET=0: no water bucket (no drop); CHARGE_SHIELD=1: a shield in the off hand.
      ...(process.env.CHARGE_BUCKET === "0" ? [] : [{ item: "minecraft:water_bucket", count: 1 }])
    ]
  }, undefined, trace);
  if (process.env.CHARGE_SHIELD === "1") await rcon.send(`item replace entity ${bot.username} weapon.offhand with minecraft:shield`);
  for (const [slot, item] of [["head", "iron_helmet"], ["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]]) await rcon.send(`item replace entity ${bot.username} armor.${slot} with minecraft:${item}`);
  // CHARGE_RESIST=0: no resistance, the blows' damage counted (the tower case).
  const effects = process.env.CHARGE_RESIST === "0" ? ["fire_resistance 900 0"] : ["resistance 900 4", "fire_resistance 900 0"];
  for (const e of effects) await rcon.send(`effect give ${bot.username} minecraft:${e} true`);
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

/** The stands: on the island's ground at a bearing (degrees from east, north negative) and a distance from the middle. */
function spotAt(bearing: number, out: number): { x: number; z: number; feet: number } {
  const b = (bearing * Math.PI) / 180;
  const x = Math.floor(Math.cos(b) * out) + 0.5;
  const z = Math.floor(Math.sin(b) * out) + 0.5;
  return { x, z, feet: groundFeet(Math.floor(x), Math.floor(z)) };
}

interface Rep {
  label: string;
  charged: boolean;
  blows: number;
  maxPush: number;
  maxUp: number;
  thrown: boolean;
  died: boolean;
  farthest: number;
  lowest: number;
  hole: string;
  closest: string;
  phases: string;
  secondsToContact: string;
  /** The health the bot started the rep at, and the least it fell to. */
  health: string;
}

/**
 * One charge: the bot on its stand with a program holding it (started again 3 s after a cut, as the model's turn), or the
 * portal fight started 2 s into the scan (`fight`, g3few8-2's walk in); the dragon sent down; watched from its first
 * sitting to 8 s after the charge's end (or the bot's death).
 */
async function oneCharge(label: string, spot: { x: number; z: number; feet: number }, program: "hold" | "fight"): Promise<Rep> {
  deaths = 0;
  pushes.length = 0;
  await placeBot(spot.x, spot.feet, spot.z);
  const body = new Body(bot);
  body.reflexes.start();
  const cursor = body.events.cursor();
  const stand = bot.entity.position.clone();
  const phases: Array<{ t: number; phase: number | null }> = [];
  let lastPhase: number | null | undefined;
  let farthest = 0;
  let lowest = stand.y;
  const health0 = bot.health;
  let leastHealth = bot.health;
  let closest = Infinity;
  let closestAt = "";
  let chargeAt = 0;
  let scanAt = 0;
  /** Where the bot was as the charge began: the throw is measured from there. */
  let atCharge: Vec3 | null = null;
  let stop = false;
  let fightStarted = false;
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
      if (ph === 6 && !scanAt) scanAt = Date.now();
    }
    if (!bot.entity || deaths > 0) return;
    leastHealth = Math.min(leastHealth, bot.health);
    const p = bot.entity.position;
    lowest = Math.min(lowest, p.y);
    if (atCharge) farthest = Math.max(farthest, Math.hypot(p.x - atCharge.x, p.z - atCharge.z));
    if (d && chargeAt) {
      const dist = d.position.distanceTo(p);
      if (dist < closest) {
        closest = dist;
        closestAt = `${r1(dist)} at ${r1((Date.now() - chargeAt) / 1000)} s, the dragon at y ${r1(d.position.y)}, the bot's feet ${r1(p.y)}`;
      }
    }
  }, 50);
  const programs: string[] = [];
  const holder = (async () => {
    while (!stop && deaths === 0) {
      if (program === "fight") {
        // The portal fight, started 2 s into the scan (the death's program came 2.1 s in).
        if (!fightStarted && scanAt && Date.now() - scanAt >= 2000) {
          fightStarted = true;
          const r = await body.runProgram(`const d = mc.nearbyEntities({ name: "ender_dragon", maxDistance: 300 })[0]; return await mc.attack(d.id, { atPortal: true, timeoutMs: 60000 });`, { timeoutMs: 70000 });
          programs.push(`fight ${r.status}${r.status !== "ok" ? `: ${(r.error?.message ?? "").slice(0, 160)}` : ""}`);
        } else await sleep(50);
        continue;
      }
      const r = await body.runProgram("await mc.wait(170000); return 'held';", { timeoutMs: 180000 });
      programs.push(`hold ${r.status}${r.status !== "ok" ? `: ${(r.error?.message ?? "").slice(0, 160)}` : ""}`);
      if (!stop) await sleep(3000);
    }
  })();
  try {
    await sendDownFromAway();
    const until = Date.now() + 150000;
    // Until 8 s after the charge's end (or a sitting over with no charge), or the death.
    while (Date.now() < until && deaths === 0) {
      const done = chargeAt && phases.some((p) => p.t > chargeAt && p.phase !== 8);
      const end = done ? phases.find((p) => p.t > chargeAt && p.phase !== 8)!.t : 0;
      if (done && Date.now() - end > 8000) break;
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
  }
  const blows = pushes.filter((p) => Math.hypot(p.x, p.z) >= 1);
  const maxPush = pushes.reduce((m, p) => Math.max(m, Math.hypot(p.x, p.z)), 0);
  const maxUp = pushes.reduce((m, p) => Math.max(m, p.y), 0);
  const events = body.events.since(cursor).filter((e) => e.type === "reflex") as Array<{ name: string; detail: string }>;
  const holes = events.filter((e) => e.name === "charge_hole" || e.name === "leave_height").map((e) => `${e.name}: ${e.detail.slice(0, 900)}`);
  const firstBlow = blows[0];
  const rep: Rep = {
    label,
    charged: chargeAt > 0,
    blows: blows.length,
    maxPush: r1(maxPush),
    maxUp: r1(maxUp),
    thrown: farthest > 6 || lowest < 50 || deaths > 0,
    died: deaths > 0,
    farthest: r1(farthest),
    lowest: r1(lowest),
    hole: holes.join(" || ") || "none",
    closest: closestAt || "none",
    phases: phases.map((p) => `${p.phase}`).join(" "),
    health: `${r1(health0)} to ${deaths > 0 ? "dead" : r1(leastHealth)}`,
    secondsToContact: firstBlow && chargeAt ? `${r1((firstBlow.t - chargeAt) / 1000)} s (push ${r1(Math.hypot(firstBlow.x, firstBlow.z))} across, ${r1(firstBlow.y)} up)` : "no blow"
  };
  (rep as unknown as { programs: string[] }).programs = programs;
  (rep as unknown as { others: string }).others = events.filter((e) => e.name !== "charge_hole" && e.name !== "leave_height").map((e) => `${e.name}: ${e.detail.slice(0, 100)}`).join(" | ").slice(0, 600);
  return rep;
}

/**
 * Line against fix: the bot standing 30 to 40 out (CHARGE_SPOTS: "bearing:out" pairs; the default the west's high
 * ground, g3few8-2's), each spot CHARGE_REPS times (default 1), the program "hold" or "fight" (CHARGE_PROGRAM).
 * CHARGE_PLACE=tower: on top of a column of end stone 1 wide at the spot up to CHARGE_TOWER_Y (default 88), g3few8-3's
 * height; CHARGE_HEALTH: the bot's max health (default 20; 11 for the tower at low health).
 */
test("measured 11r: the dragon's charge at the bot 30 to 40 out, line or fix", async (t) => {
  let spots: Array<[number, number]> = [];
  const reps = Number(process.env.CHARGE_REPS ?? 1);
  const program = (process.env.CHARGE_PROGRAM ?? "hold") === "fight" ? "fight" : "hold";
  const tower = process.env.CHARGE_PLACE === "tower";
  const towerTop = Number(process.env.CHARGE_TOWER_Y ?? 88);
  const health = Number(process.env.CHARGE_HEALTH ?? 20);
  const results: Rep[] = [];
  // A fresh dragon at the start and after a death (the respawned bot is a new entity: its first look again); else the
  // same one, which has seen the bot: its later scans' ends are charges foreseen (the hole ahead of the charge).
  let fresh = true;
  await freshDragon();
  fresh = false;
  // CHARGE_SPOTS: "bearing:out" pairs, or "auto" (default): the highest ground 30 to 40 out (g3few8-2's blows came at
  // feet 66 and 66.5; at 64 the wings' box, 2 below a dragon flying at 68, passes over a standing bot), 5 spots 30
  // degrees apart at least.
  const asked = process.env.CHARGE_SPOTS ?? "auto";
  if (asked === "auto") {
    await sleep(1500);
    const all: Array<{ bearing: number; out: number; feet: number }> = [];
    for (let bearing = 0; bearing < 360; bearing += 10) for (let out = 30; out <= 40; out += 2) all.push({ bearing, out, feet: spotAt(bearing, out).feet });
    all.sort((a, b) => b.feet - a.feet || b.out - a.out);
    for (const c of all) {
      if (spots.length >= Number(process.env.CHARGE_NSPOTS ?? 5)) break;
      if (spots.some(([b]) => Math.abs(((b - c.bearing + 540) % 360) - 180) < 30)) continue;
      spots.push([c.bearing, c.out]);
    }
    t.diagnostic(`spots (bearing:out feet): ${spots.map(([b, o]) => `${b}:${o} ${spotAt(b, o).feet}`).join(", ")}`);
  } else spots = asked.split(",").map((s) => s.split(":").map(Number) as [number, number]);
  for (let k = 0; k < reps; k++) {
    for (const [bearing, out] of spots) {
      if (fresh || process.env.CHARGE_FRESH === "1") await freshDragon();
      fresh = false;
      await rcon.send(`effect give ${bot.username} minecraft:fire_resistance 900 0 true`);
      if (process.env.CHARGE_RESIST !== "0") await rcon.send(`effect give ${bot.username} minecraft:resistance 900 4 true`);
      let spot = spotAt(bearing, out);
      for (let i = 0; i < 20 && spot.feet <= 55; i++) {
        await sleep(250);
        spot = spotAt(bearing, out);
      }
      assert.ok(spot.feet > 55, `ground at bearing ${bearing}, ${out} out: ${spot.feet}`);
      const ground = spot.feet;
      const cx = Math.floor(spot.x);
      const cz = Math.floor(spot.z);
      if (tower) {
        await inEnd(`fill ${cx} ${ground} ${cz} ${cx} ${towerTop} ${cz} minecraft:end_stone`);
        spot = { ...spot, feet: towerTop + 1 };
      }
      // CHARGE_PAD=1: a pad of obsidian 5 by 5 under the stand (no hole to be had): the shield's own measure.
      const pad = process.env.CHARGE_PAD === "1";
      if (pad) await inEnd(`fill ${cx - 2} ${ground - 1} ${cz - 2} ${cx + 2} ${ground - 1} ${cz + 2} minecraft:obsidian`);
      if (health !== 20) await rcon.send(`attribute ${bot.username} minecraft:max_health base set ${health}`);
      let rep: Rep;
      try {
        rep = await oneCharge(`${program} ${tower ? `tower to ${towerTop} ` : ""}health ${health} ${bearing}deg ${out} out (${spot.x}, ${spot.feet}, ${spot.z})`, spot, program);
      } finally {
        if (health !== 20) await rcon.send(`attribute ${bot.username} minecraft:max_health base set 20`);
        if (tower) await inEnd(`fill ${cx} ${ground} ${cz} ${cx} ${towerTop} ${cz} minecraft:air`);
        if (pad) await inEnd(`fill ${cx - 2} ${ground - 1} ${cz - 2} ${cx + 2} ${ground - 1} ${cz + 2} minecraft:end_stone`);
      }
      (rep as unknown as { cameDown: boolean }).cameDown = tower && rep.lowest < towerTop - 5 && !rep.died;
      if (rep.died) fresh = true;
      results.push(rep);
      t.diagnostic(JSON.stringify(rep));
    }
  }
  const charged = results.filter((r) => r.charged);
  t.diagnostic(
    `SUMMARY ${program}${tower ? " tower" : ""} health ${health}: ${results.length} reps, ${charged.length} charged, ${charged.filter((r) => r.blows > 0).length} with blows, ${results.filter((r) => r.thrown).length} thrown, ${results.filter((r) => r.died).length} died, ${results.filter((r) => /dug 2 down/.test(r.hole)).length} holes of 2, ${results.filter((r) => (r as unknown as { cameDown?: boolean }).cameDown).length} came down off the tower`
  );
  assert.ok(results.length > 0);
});
