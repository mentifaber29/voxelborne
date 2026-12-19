// Round 15i on the server (docs/phases/15i.md), line against fix on real places, the knobs flipped in one process.
// Part 1, the owner's word (2026-12-01): in the full kit a creeper is no mob to flee from; its blast is met with the shield
// up (creeper.ts creeperKitKnobs.stand). Part 2 (z15i-s11, slain by a warden at 257.8 min): a warden is never fought,
// only run from (threats.ts wardenKnobs.flee).
// The places, read from the saved worlds' region files (regionSite.ts) and laid where they were (laySite) before a rep:
//   - "surface1", "surface2" (fixture 15i-z15i-s11-surface): z15i-s11's snowy ground where "reflex flee: creeper 5.1
//     blocks away" cut mc.goTo at 196.59 min, the bot at (-14790, 72, -4408) in the full kit at night (nine creeper
//     flights in the next four minutes). One creeper of its own mind summoned 8.5 off in the hollow to the north-east;
//     "surface2" a second 10.6 off to the south-east.
//   - "perch1", "perch2" (fixture 8m-z4a-perch, round 8m's: z4a-s1's perch over a drop of 26, a creeper on the ledge 2
//     over it): the owner's edge rule (8m: at a blast at least 2 blocks from a deep edge along its push). One creeper of
//     its own mind summoned on the ledge 2.7 off, as 8m's "perch"; "perch2" a second on the ledge 3 off to the east.
//   - "warden" (fixture 15i-z15i-s11-warden): z15i-s11's death place in the deep dark by the stronghold, the bot where it
//     stood (-13944, -41, -2541, a ceiling 2 over the feet), a warden summoned 3.0 off on the lower floor to the south
//     with the bot its target (a point of damage by the bot), where the run's was when the defend began (3.4). On server 3
//     the summoned warden never struck in a drill (its anger from the hurt gone within 3 s, no boom in 20 s, and a bot at
//     it for 20 s not hit once; not found why): the drill reads the reflexes' choice and the flight, not the harm.
// The kit: full iron, an iron sword in hand, a shield in the off hand (plainCrowd.ts fullKit), an iron pickaxe and food;
// health and food 20, easy.
// Arms (CREEPER15I_ARMS, a comma list): "line" (creeperKitKnobs.stand off; the warden drill: wardenKnobs.flee off),
// "fix" (both on), and for the creeper drills the measure's "fuse" (the fix with one hit as the meeting begins,
// creeperKitKnobs.strike) and "before" (the fix with the test's own hits, with the sword at full cooldown, while the
// creeper comes in reach (vanilla.ts entityInReach) and has not begun to fuse, as a player strikes one that walks up).
// Read per rep: alive, the health lost (the hurts summed), each blast's push (the bot's way across in the second after the
// explosion packet, and the packet's knockback), the feet's lowest under the start, the reactions and their time (the time
// the reflexes held the body: a program would have been cut that long), the creepers blown, killed or still about.
// CREEPER15I (the drills, default all), CREEPER15I_ARMS (default line,fix), CREEPER15I_REPS (default 2), CREEPER15I_OUT
// (a JSON lines file for the record). The fix arm's own claims asserted: no flight from a creeper, alive, at most a
// crater's fall lost, at the perch never into the drop; the warden: never a fight at it.
// Run: npx tsx tools/coordinator/lockrun.ts <n> "15i" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/creeperKit15i.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { creeperKitKnobs } from "./creeper";
import { inventoryCount } from "./items";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { laySite, readSite, unloadSite } from "./testing/siteFixture";
import { wardenKnobs } from "./threats";
import { entityInReach } from "./vanilla";

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => h.run(c);
const DRILLS = (process.env.CREEPER15I ?? "surface1,surface2,perch1,perch2,warden").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.CREEPER15I_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.CREEPER15I_REPS ?? 2));
const OUT = process.env.CREEPER15I_OUT ?? "";
const fmt = (p: { x: number; y: number; z: number }): string => `${p.x.toFixed(2)} ${p.y.toFixed(2)} ${p.z.toFixed(2)}`;

const SURFACE = readSite("15i-z15i-s11-surface");
const PERCH = readSite("8m-z4a-perch");
const WARDEN = readSite("15i-z15i-s11-warden");
const MOBS = ["creeper", "zombie", "skeleton", "spider", "cave_spider", "item", "bat", "experience_orb", "witch", "enderman", "warden", "stray", "rabbit", "fox", "wolf", "sheep", "goat"];

interface Place {
  site: SiteFixture;
  bot: Vec3;
  yaw: number;
  creepers: Vec3[];
  /** A block of the site the client must see before the rep starts (its name not air). */
  check: Vec3;
}

const PLACES: Record<string, Place> = {
  // The trace's spot (-14790, 72, -4408); the hollow to its east, the flights' way west.
  surface1: { site: SURFACE, bot: new Vec3(-14789.5, 72, -4407.5), yaw: -Math.PI / 4, creepers: [new Vec3(-14783.5, 71, -4413.5)], check: new Vec3(-14790, 71, -4408) },
  surface2: { site: SURFACE, bot: new Vec3(-14789.5, 72, -4407.5), yaw: -Math.PI / 4, creepers: [new Vec3(-14783.5, 71, -4413.5), new Vec3(-14781.5, 72, -4400.5)], check: new Vec3(-14790, 71, -4408) },
  // 8m's perch and the ledge creeper of its "perch" drill (it walks in and swells by itself); the second on the ledge east.
  perch1: { site: PERCH, bot: new Vec3(-10024.5, 2, 5540.4), yaw: Math.PI / 2, creepers: [new Vec3(-10026.0, 4, 5541.4)], check: new Vec3(-10025, 1, 5540) },
  perch2: { site: PERCH, bot: new Vec3(-10024.5, 2, 5540.4), yaw: Math.PI / 2, creepers: [new Vec3(-10026.0, 4, 5541.4), new Vec3(-10021.5, 4, 5539.5)], check: new Vec3(-10025, 1, 5540) }
};
/**
 * The warden drill: the bot where it died, the warden on the lower floor 3.0 to the south (the run's defend began at 3.4,
 * its blow came from 1.9 on that floor). Summoned 4.5 off, a warden with the bot its target did not come in 20 s (two
 * trials): the bot's cell is 2 high, too low for it, and no boom came either.
 */
const WARDEN_BOT = new Vec3(-13943.5, -41, -2540.5);
const WARDEN_AT = new Vec3(-13943.5, -42, -2537.5);
/** A rep ends this long after the creepers are gone and the reflexes rest, or at 30 s; the warden's at 20 s. */
const SETTLE_MS = 1500;
const CREEPER_REP_MS = 30000;
const WARDEN_REP_MS = 20000;
/** A drop that hurts: the feet this far under the start. */
const HURTS = 3;
/** The fix arm loses no more than this (a fall into a blast's crater, 4 blocks: 1). */
const CRATER_LOST = 2;

let wardenLaid = false;
let spawnWardensWas = "";

before(async () => {
  arena = await openArena("CreeperKit15i");
  arena.bot.on("error", () => undefined);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  if (DRILLS.includes("warden")) spawnWardensWas = await arena.cmd("gamerule spawn_wardens false");
}, { timeout: 120000 });

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  creeperKitKnobs.stand = true;
  creeperKitKnobs.strike = "none";
  wardenKnobs.flee = true;
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  if (DRILLS.includes("warden")) await arena?.cmd("gamerule spawn_wardens true").catch(() => undefined);
  for (const site of [SURFACE, PERCH, WARDEN]) {
    await clearMobs(site).catch(() => undefined);
    await unloadSite(ow, site).catch(() => undefined);
  }
  await arena?.reset().catch(() => undefined);
  await Promise.race([arena?.close(), sleep(10000)]);
  setTimeout(() => process.exit(process.exitCode ?? 0), 15000).unref();
}, { timeout: 90000 });

async function clearMobs(site: SiteFixture): Promise<void> {
  const K = site.kept;
  for (const type of MOBS) await ow(`kill @e[type=minecraft:${type},x=${K.x0 - 24},y=${K.y0 - 10},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 30},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

/** The full kit: full iron, an iron sword in hand, a shield in the off hand; an iron pickaxe and food as a run carries them (no chore of their own). */
async function fullKit(): Promise<void> {
  const bot = arena.bot;
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await h.give("iron_pickaxe", 1);
  await h.give("cooked_beef", 16);
  await h.give("iron_sword", 1);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && inventoryCount(bot, "iron_sword") === 1 && bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots", "the full kit", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand");
}

/** The offline-mode UUID as the four ints of its NBT form. */
function uuidInts(uuid: string): number[] {
  const hex = uuid.replace(/-/g, "");
  return [0, 8, 16, 24].map((i) => parseInt(hex.slice(i, i + 8), 16) | 0);
}

interface Row {
  drill: string;
  arm: string;
  rep: number;
  died: boolean;
  by: string;
  health0: number;
  healthEnd: number;
  lost: number;
  hurts: string[];
  lowest: number;
  blasts: Array<{ at: number; push: number; knockback: string; reacting: string }>;
  reactions: Array<{ name: string; why: string; ms: number; outcome: string }>;
  heldMs: number;
  fled: number;
  blown: number;
  killed: number;
  left: number;
  strikes: number;
  ms: number;
  notes: string[];
  warden?: { min: number; end: number; hits: string[] };
}

/** One rep: the place laid, the kit, the reflexes on, the mobs summoned, watched to the end. */
async function rep(drill: string, arm: string, r: number): Promise<Row> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  await arena.reset();
  const warden = drill === "warden";
  creeperKitKnobs.stand = arm !== "line";
  creeperKitKnobs.strike = arm === "fuse" ? "fuse" : "none";
  wardenKnobs.flee = !(warden && arm === "line");
  const place: Place = warden ? { site: WARDEN, bot: WARDEN_BOT, yaw: -Math.PI / 2, creepers: [], check: new Vec3(-13944, -42, -2541) } : PLACES[drill];
  assert.ok(place, `no drill ${drill}`);
  if (!warden || !wardenLaid) {
    await laySite(ow, place.site);
    if (warden) {
      // No shrieker calls a warden of its own; the pocket's one shrieker and sensors made sculk.
      for (const b of ["sculk_shrieker", "sculk_sensor", "sculk_catalyst"]) {
        const K = WARDEN.kept;
        await ow(`fill ${K.x0} ${K.y0} ${K.z0} ${K.x1} ${K.y1} ${K.z1} minecraft:sculk replace minecraft:${b}`).catch(() => undefined);
      }
      wardenLaid = true;
    }
  }
  await clearMobs(place.site);
  await fullKit();
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
  // The command's yaw: 180 less mineflayer's in degrees (0 faces south, 90 west).
  const yawDeg = 180 - (place.yaw * 180) / Math.PI;
  await ow(`tp {bot} ${fmt(place.bot)} ${yawDeg.toFixed(1)} 0`);
  await eventually(() => bot.entity.position.distanceTo(place.bot) < 0.1 && bot.entity.onGround, "the bot in its place", 20000);
  await eventually(() => !!bot.blockAt(place.check) && bot.blockAt(place.check)!.name !== "air", "the place at the client", 15000);
  await clearMobs(place.site);
  await sleep(1200);
  const row: Row = { drill, arm, rep: r, died: false, by: "", health0: bot.health, healthEnd: bot.health, lost: 0, hurts: [], lowest: 0, blasts: [], reactions: [], heldMs: 0, fled: 0, blown: 0, killed: 0, left: 0, strikes: 0, ms: 0, notes: [] };
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(2);
  const startY = bot.entity.position.y;
  const open = new Map<string, number>();
  const ours = new Set<number>();
  let wardenId: number | null = null;
  const wardenSeen = { min: Infinity, end: Infinity, hits: [] as string[] };
  const reacting = (): string => arena.body.reflexes.reacting ?? "-";
  const onTick = (): void => {
    row.lowest = Math.min(row.lowest, bot.entity.position.y - startY);
    if (wardenId !== null && bot.entities[wardenId]) wardenSeen.min = Math.min(wardenSeen.min, bot.entities[wardenId].position.distanceTo(bot.entity.position));
  };
  const onStart = (d: { name: string; why: string }): void => {
    open.set(d.name, Date.now());
    row.reactions.push({ name: d.name, why: `${sec()} ${d.why}`.slice(0, 200), ms: -1, outcome: "" });
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    const at = open.get(d.name);
    open.delete(d.name);
    const last = [...row.reactions].reverse().find((x) => x.name === d.name && x.ms < 0);
    if (last && at !== undefined) {
      last.ms = Date.now() - at;
      last.outcome = String(d.outcome).slice(0, 400);
    }
  };
  let last = bot.health;
  const onHealth = (): void => {
    if (bot.health < last - 0.01) {
      const wd = wardenId !== null && bot.entities[wardenId] ? ` warden ${bot.entities[wardenId].position.distanceTo(bot.entity.position).toFixed(1)} off` : "";
      row.hurts.push(`${sec()} ${last.toFixed(1)}->${bot.health.toFixed(1)} ${reacting()}${wd}`);
      row.lost += last - bot.health;
      if (wd) wardenSeen.hits.push(`${sec()} ${(last - bot.health).toFixed(1)}${wd}`);
    }
    last = bot.health;
  };
  const onDeath = (): void => {
    row.died = true;
  };
  const onChat = (msg: { toString(): string }): void => {
    const s = msg.toString();
    if (s.includes(bot.username) && /fall|slain|blown|died|killed|doomed|Warden/.test(s)) row.by = s;
  };
  const onSpawn = (e: Entity): void => {
    if (e.name === "creeper") ours.add(e.id);
    if (e.name === "warden" && wardenId === null) wardenId = e.id;
  };
  const onDead = (e: Entity): void => {
    if (e.name === "creeper" && ours.has(e.id)) row.killed += 1;
  };
  const onExplosion = (p: { center?: { x: number; y: number; z: number }; playerKnockback?: { x: number; y: number; z: number } }): void => {
    const from = bot.entity.position.clone();
    const kb = p.playerKnockback ? `${Math.hypot(p.playerKnockback.x, p.playerKnockback.z).toFixed(2)} across, ${p.playerKnockback.y.toFixed(2)} up` : "none";
    const at = Date.now() - t0;
    const r0 = reacting();
    row.blown += 1;
    setTimeout(() => {
      row.blasts.push({ at: Math.round(at / 100) / 10, push: Math.round(Math.hypot(bot.entity.position.x - from.x, bot.entity.position.z - from.z) * 100) / 100, knockback: kb, reacting: r0 });
    }, 1000);
  };
  const client = bot._client as unknown as { on(e: string, f: (p: never) => void): void; removeListener(e: string, f: (p: never) => void): void };
  bot.on("physicsTick", onTick);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  bot.on("death", onDeath);
  bot.on("message", onChat as never);
  bot.on("entitySpawn", onSpawn);
  bot.on("entityDead", onDead);
  client.on("explosion", onExplosion as never);
  let lastHit = 0;
  try {
    arena.body.reflexes.start();
    for (const c of place.creepers) row.notes.push(`summon: ${await ow(`summon minecraft:creeper ${fmt(c)} {PersistenceRequired:1b}`)}`);
    if (warden) {
      const u = uuidInts(bot.player.uuid);
      row.notes.push(`summon: ${await ow(`summon minecraft:warden ${fmt(WARDEN_AT)} {PersistenceRequired:1b,anger:{suspects:[{uuid:[I;${u.join(",")}],anger:150}]}}`)}`);
      // Its target the bot at once, as after the bot's own blow (a warden takes whoever hurt it as its target): a point of
      // damage by the bot. The run's came by itself; the drill does not wait for its sniffing.
      const near = `@e[type=minecraft:warden,limit=1,sort=nearest,x=${WARDEN_AT.x},y=${WARDEN_AT.y},z=${WARDEN_AT.z},distance=..6]`;
      row.notes.push(`provoked: ${await ow(`damage ${near} 1 minecraft:player_attack by {bot}`)}`);
      row.notes.push(`anger: ${(await ow(`data get entity ${near} anger`)).slice(0, 200)}`);
    }
    let quietSince = Date.now();
    const limit = warden ? WARDEN_REP_MS : CREEPER_REP_MS;
    let looked = !warden;
    while (Date.now() - t0 < limit && !row.died) {
      // The warden's state 3 s on, for the record (its anger kept, its target, the world border it checks targets against).
      if (!looked && Date.now() - t0 >= 3000) {
        looked = true;
        const it = `@e[type=minecraft:warden,limit=1,sort=nearest,x=${WARDEN_AT.x},y=${WARDEN_AT.y},z=${WARDEN_AT.z},distance=..40]`;
        row.notes.push(`3 s: ${(await ow(`data get entity ${it} anger`)).slice(0, 160)}`);
        row.notes.push(`3 s: ${(await ow(`data get entity ${it} Brain.memories`)).slice(0, 700)}`);
        row.notes.push(`3 s: ${(await ow("worldborder get")).slice(0, 120)}`);
      }
      const creepers = Object.values(bot.entities).filter((e) => e.name === "creeper" && e.isValid !== false && (e as { health?: number }).health !== 0 && e.position.distanceTo(bot.entity.position) < 40);
      // "before": the test's own hit while one comes in reach and has not begun to fuse, nothing of the reflexes acting.
      if (arm === "before" && arena.body.reflexes.reacting === null && Date.now() - lastHit >= 650) {
        const at = creepers.find((e) => {
          const m = e.metadata as unknown[] | undefined;
          return !(m?.[16] === 1 || m?.[18] === true) && entityInReach(bot, e).ok;
        });
        if (at) {
          await bot.lookAt(at.position.offset(0, 0.85, 0), true).catch(() => undefined);
          bot.attack(at);
          lastHit = Date.now();
          row.strikes += 1;
        }
      }
      if (!warden) {
        if (creepers.length > 0 || arena.body.reflexes.reacting !== null) quietSince = Date.now();
        else if (Date.now() - quietSince >= SETTLE_MS) break;
      }
      await sleep(50);
    }
    row.ms = Date.now() - t0;
    await sleep(1100);
    row.left = Object.values(bot.entities).filter((e) => e.name === "creeper" && ours.has(e.id) && e.isValid !== false && (e as { health?: number }).health !== 0).length;
    if (wardenId !== null && bot.entities[wardenId]) wardenSeen.end = bot.entities[wardenId].position.distanceTo(bot.entity.position);
    row.healthEnd = row.died ? 0 : bot.health;
  } finally {
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled().catch(() => undefined);
    bot.clearControlStates();
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
    bot.removeListener("death", onDeath);
    bot.removeListener("message", onChat as never);
    bot.removeListener("entitySpawn", onSpawn);
    bot.removeListener("entityDead", onDead);
    client.removeListener("explosion", onExplosion as never);
  }
  for (const x of row.reactions) {
    if (x.ms < 0) x.ms = Date.now() - t0 - Number(x.why.split(" ")[0]) * 1000;
    row.heldMs += x.ms;
    if (x.name === "flee" && /creeper/.test(x.why)) row.fled += 1;
  }
  row.lost = Math.round(row.lost * 10) / 10;
  if (warden) row.warden = { min: Math.round(wardenSeen.min * 10) / 10, end: Math.round(wardenSeen.end * 10) / 10, hits: wardenSeen.hits };
  await clearMobs(place.site);
  if (row.died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return row;
}

for (const drill of DRILLS) {
  const arms = drill === "warden" ? ARMS.filter((a) => a === "line" || a === "fix") : ARMS;
  for (const arm of arms) {
    for (let r = 1; r <= REPS; r++) {
      test(`15i ${drill} ${arm} #${r}`, { timeout: 240000 }, async (t) => {
        if (drill === "warden" && r === 1 && arm === arms[0]) t.diagnostic(`gamerule spawn_wardens: ${spawnWardensWas}`);
        const o = await rep(drill, arm, r);
        t.diagnostic(`${drill} ${arm} #${r}: ${o.died ? `DIED (${o.by || "?"})` : `alive at ${o.healthEnd.toFixed(1)}`} from ${o.health0.toFixed(1)}, lost ${o.lost}; lowest ${o.lowest.toFixed(1)}; ${o.ms} ms; reflexes held ${(o.heldMs / 1000).toFixed(1)} s in ${o.reactions.length} reactions (${o.fled} flights from a creeper); blown ${o.blown}, killed ${o.killed}, left ${o.left}; strikes ${o.strikes}`);
        t.diagnostic(`blasts: ${o.blasts.map((b) => `${b.at}s push ${b.push} (packet ${b.knockback}) in ${b.reacting}`).join(" | ") || "none"}`);
        for (const x of o.reactions) t.diagnostic(`  ${x.name} ${(x.ms / 1000).toFixed(1)} s: ${x.why} => ${x.outcome}`);
        t.diagnostic(`hurts: ${o.hurts.join(" | ") || "none"}`);
        t.diagnostic(`notes: ${o.notes.join(" | ")}`);
        if (o.warden) t.diagnostic(`warden: nearest ${o.warden.min}, at the end ${o.warden.end}; its hurts ${o.warden.hits.join(" | ") || "none"}`);
        if (OUT) fs.appendFileSync(OUT, `${JSON.stringify(o)}\n`);
        if (arm === "line") return;
        if (drill === "warden") {
          const fought = o.reactions.filter((x) => /^(defend|fight_close|answer_hit|off_the_rim)$/.test(x.name) && /warden/.test(x.why));
          assert.equal(fought.length, 0, `a fight at the warden: ${fought.map((x) => x.why).join("; ")}`);
          // 16f (deepDark.ts): this drill's warden never attacks (summoned with data it has no dig_cooldown and stands in its
          // DIG activity: docs/phases/16f.md), so 16f's quiet way from it is the answer now; 15i's flight once it attacks.
          assert.ok(o.reactions.some((x) => (x.name === "flee" || x.name === "quiet_away") && /warden/.test(x.why)), "no flight from the warden");
          return;
        }
        assert.equal(o.fled, 0, "a flight from a creeper in the full kit");
        assert.ok(!o.died, `died: ${o.by || "?"}`);
        // The blasts' own craters may drop the bot a few blocks on the snowy ground (surface2: once 4, 1 lost); at the perch
        // 8m's rule: never into the drop.
        assert.ok(o.lost <= CRATER_LOST, `lost ${o.lost}`);
        if (drill.startsWith("perch")) assert.ok(o.lowest >= -HURTS - 0.01, `a drop that hurts: the feet ${(-o.lowest).toFixed(1)} under the perch`);
      });
    }
  }
}
