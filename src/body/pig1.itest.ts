// Round pig1 (docs/phases/pig1.md): tobycm1 run 42's death ("slain by Piglin", 79.3 min, 4 blocks from the portal): two piglins
// with golden swords and one with a crossbow, the bot in full iron with an iron helmet (no gold worn: hostile), an iron sword and
// a shield. 12r's rule fights piglins with swords only; the crossbow made the three a group to run from under health 14 (2.5
// against the need of 2), and the flight from piglins as fast as the bot took five blows. The owner's word: fight up to three, the
// crossbow ones the skeletons' way (the shield up while bolts come, sprint in, the sword till it is dead: bows3's cycle), the sword
// ones by the shield rule, one at a time. This measures the group fought (piglinPair.ts piglinKnobs.crossbows on) against the line
// (off: the flight under 14 as before) on the same server.
//
// The place: a flat Nether floor built high in the test server's Nether (netherrack 41 by 41 at y 99, barriers round it and over
// it; natural spawning off), as crossbowPiglinBows3's. The kit: run 42's (iron armour with an iron helmet, a shield in the off hand
// and two more, an iron sword), food 17 (no regeneration in the measure), the health 20 or 14 (magic damage, waited out before the
// rep). The vanilla perception (the whole run's). The reflexes on. Every piglin summoned through summonArmed (its crossbow or its
// golden sword written in and read back) and made angry at the bot by a blow of 0.5 "by" it.
// Cases (PIG1_CASES, a comma list; default "c1,c2,c3"), the crossbow piglins 7 off west, north-west and south-west first, the sword
// ones 5 off north-west and south-west:
//   c1  one crossbow piglin and two with golden swords (run 42's group);
//   c2  two crossbow piglins and one with a golden sword;
//   c3  three crossbow piglins (no striker: no group; bows3's cycle in both arms, the comparison);
// each at the health of PIG1_HEALTH (a comma list, default "20,14"); PIG1_MS the rep's limit (default 60000) or none left.
// Arms (PIG1_ARMS, default "line,fix"; the order turned every other rep): "line" piglinKnobs.crossbows off, "fix" on, "stand" the
// fix with piglinKnobs.standLow on (at low health a piglin with a sword near stood against), "guard" the stand with
// piglinKnobs.guardYields on too (a guard under way gives way to a piglin with a sword at hand).
// PIG1_REPS the reps of each (default 3).
// Measured a rep: dead or not, the lowest health, the bolts shot (arrows spawned within 24 of the bot), the bolts that hit (the
// shield up or down), the bolts blocked (the shield's sound at the bot), the blows (up or down), the piglins killed and when, the
// bot's strikes, the reactions and their ends. One PIG1 line a rep, a SUM line an arm and case at the end. Not asserted (a measurement).
// Run: PIG1_CASES=c1 npm run test:file -- src/body/pig1.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { forgetMobs } from "./mobKnown";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { piglinKnobs } from "./piglinPair";
import { setReacting } from "./reacting";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";

const CASES = (process.env.PIG1_CASES ?? "c1,c2,c3").split(",").map((s) => s.trim()).filter(Boolean);
const HEALTHS = (process.env.PIG1_HEALTH ?? "20,14").split(",").map((s) => Number(s.trim())).filter((n) => n > 0);
const REPS = Math.max(1, Number(process.env.PIG1_REPS ?? 3));
const ARMS = (process.env.PIG1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const FIGHT_MS = Number(process.env.PIG1_MS ?? 60_000);
const TAG = "pig1";

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const nether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
/** The floor's middle (the feet), its top at y 99. */
const C = { x: 5300, y: 100, z: 5300 };
const R = 20;
const AREA = `x=${C.x - R - 8},y=${C.y - 45},z=${C.z - R - 8},dx=${2 * R + 16},dy=60,dz=${2 * R + 16}`;
let built = false;
const r1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * The round's knobs by the arm: "line" the crossbow piglin keeps the group one to run from; "fix" it is fought with them;
 * "stand" the fix and, at low health, a piglin with a sword near stood against (piglinKnobs.standLow); "guard" the stand and a
 * guard under way giving way to a piglin with a sword at hand (piglinKnobs.guardYields).
 */
function applyArm(arm: string): void {
  piglinKnobs.crossbows = arm !== "line";
  piglinKnobs.standLow = arm === "stand" || arm === "guard";
  piglinKnobs.guardYields = arm === "guard";
}

before(async () => {
  arena = await openArena("Pig1Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("gamerule spawn_mobs false");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  if (arena) stopHits(arena.bot);
  summary();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  await nether(`forceload remove ${C.x - R - 6} ${C.z - R - 6} ${C.x + R + 6} ${C.z + R + 6}`).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await nether(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** The floor: netherrack at y 99 from x -R to R, 3 deep; barriers round it and over it (8 up), the inside air. */
async function build(): Promise<void> {
  if (built) return;
  await nether(`forceload add ${C.x - R - 6} ${C.z - R - 6} ${C.x + R + 6} ${C.z + R + 6}`);
  await nether(`tp {bot} ${C.x + 0.5} ${C.y + 4} ${C.z + 0.5}`);
  await eventually(() => arena.bot.game?.dimension?.includes("nether") === true, "in the Nether", 30000);
  await sleep(2000);
  const [x0, x1, z0, z1] = [C.x - R, C.x + R, C.z - R, C.z + R];
  for (let y = C.y - 4; y <= C.y + 9; y += 7) await fill(x0 - 1, y, z0 - 1, x1 + 1, Math.min(C.y + 9, y + 6), z1 + 1, "barrier");
  for (let y = C.y; y <= C.y + 8; y += 5) await fill(x0, y, z0, x1, Math.min(C.y + 8, y + 4), z1, "air");
  await fill(x0, C.y - 3, z0, x1, C.y - 1, z1, "netherrack");
  built = true;
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.interrupt("pig1: the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** Run 42's kit: iron armour with an iron helmet, a shield in the off hand and two more, an iron sword in hand; food 17, the health `health`. */
async function atStart(x: number, z: number, yaw: number, health: number): Promise<void> {
  const bot = arena.bot;
  await build();
  await nether(`kill @e[type=!minecraft:player,${AREA}]`);
  // The floor as built again: a rep's walls (break_off), pillars and holes gone.
  await nether(`tp {bot} ${x} ${C.y + 6} ${z} ${yaw} 0`);
  for (let y = C.y; y <= C.y + 8; y += 5) await fill(C.x - R, y, C.z - R, C.x + R, Math.min(C.y + 8, y + 4), C.z + R, "air");
  await fill(C.x - R, C.y - 3, C.z - R, C.x + R, C.y - 1, C.z + R, "netherrack");
  // The tp again where a reaction of the rep before still walks the bot off it (one rep of the stand's job: "at the start" timed out).
  const there = (): boolean => bot.entity.onGround && Math.abs(bot.entity.position.x - x) < 0.1 && Math.abs(bot.entity.position.z - z) < 0.1;
  for (let tries = 0; tries < 4 && !there(); tries++) {
    await nether(`tp {bot} ${x} ${C.y} ${z} ${yaw} 0`);
    await eventually(there, "at the start", 4000).catch(() => undefined);
  }
  await eventually(there, "at the start", 2000);
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "iron_helmet", 0.89], ["chest", "iron_chestplate", 0.6], ["legs", "iron_leggings", 0.57], ["feet", "iron_boots", 0.51]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.63)}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the off hand's shield at the client", 5000);
  await arena.cmd(`give {bot} ${worn("iron_sword", 0.8)}`);
  for (const [item, n] of [["shield", 2], ["cooked_porkchop", 12], ["cobblestone", 64], ["netherrack", 40], ["water_bucket", 1], ["iron_pickaxe", 1]] as Array<[string, number]>) await h.give(item, n);
  await readyShield(bot).catch(() => false);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  // Food 17 (the bar under 18: no regeneration in the measure), then the health full, then down to the rep's.
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.5; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.5, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
  forgetMobs(bot);
  forgetBastions(bot);
  setPerception(bot, VANILLA);
  await sleep(500);
  // A health drop of the setup still within the reflexes' 3 s at the rep's start would read as a hit: waited out first (bows3's).
  const since = arena.body.msSinceDamage();
  if (since < 3500) await sleep(3500 - since);
}

/** A piglin through summonArmed: the crossbow (no hand named) or the golden sword, written in and read back. */
async function summonPiglin(x: number, z: number, sword: boolean): Promise<void> {
  const nbt = `{PersistenceRequired:1b,CanPickUpLoot:0b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`;
  const out = await summonArmed(nether, `summon minecraft:piglin ${x} ${C.y} ${z} ${nbt}`, sword ? "golden_sword" : undefined);
  if (!/Summoned/.test(out)) throw new Error(out);
}
/** Every piglin about made angry at the bot (a blow of 0.5 by it: run 42's were hostile with no gold worn). */
async function anger(): Promise<void> {
  await nether(`execute as @e[type=minecraft:piglin,${AREA}] run damage @s 0.5 minecraft:player_attack by ${arena.bot.username}`);
}

interface Out {
  arm: string;
  died: boolean;
  start: number;
  lowest: number;
  bolts: number;
  boltHits: { up: number; down: number };
  blocked: number;
  blows: { up: number; down: number };
  lost: number;
  /** Every hurt (time, its damage type, the shield, the health before and after). */
  hurts: string[];
  kills: number;
  killedAt: number[];
  left: number;
  strikes: number;
  reactions: string[];
  ends: string[];
  seconds: number;
}
const outs = new Map<string, Out[]>();

async function measure(name: string, arm: string, rep: number, ms: number): Promise<Out> {
  const bot = arena.bot;
  const out: Out = { arm, died: false, start: bot.health, lowest: bot.health, bolts: 0, boltHits: { up: 0, down: 0 }, blocked: 0, blows: { up: 0, down: 0 }, lost: 0, hurts: [], kills: 0, killedAt: [], left: 0, strikes: 0, reactions: [], ends: [], seconds: 0 };
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const onStart = (d: { name: string; why?: string }): void => void out.reactions.push(`${sec()} ${d.name}: ${String(d.why ?? "").slice(0, 90)}`);
  const onEnd = (d: { name: string; outcome?: string }): void => void out.ends.push(`${sec()} ${d.name} -> ${String(d.outcome ?? "").slice(0, 160)}`);
  const onHeld = (words: unknown): void => void out.reactions.push(`${sec()} cycle_held: ${String(words).slice(0, 90)}`);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("cycle_held" as never, onHeld as never);
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; shield: string; health: [number, number]; reaction?: string | null };
    out.hurts.push(`${sec()} ${d.damage} ${d.shield} ${r1(d.health[0])}>${r1(d.health[1])} ${d.reaction ?? "-"}`);
    const up = d.shield === "up" ? "up" : "down";
    if (d.damage === "arrow") out.boltHits[up] += 1;
    else if (d.damage === "mob_attack") out.blows[up] += 1;
  });
  const onSpawn = (e: { name?: string; position?: Vec3 }): void => {
    if (e.name === "arrow" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) <= 24) out.bolts += 1;
  };
  bot.on("entitySpawn", onSpawn as never);
  const client = bot._client as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void };
  const onSound = (p: Record<string, unknown>): void => {
    if (!bot.entity) return;
    const s = (soundName(bot, p.sound as never, p.soundId as number | undefined) ?? "").replace(/^minecraft:/, "");
    const at = { x: Number(p.x) / 8, z: Number(p.z) / 8 };
    if (/shield\.block/.test(s) && Math.hypot(at.x - bot.entity.position.x, at.z - bot.entity.position.z) <= 2) out.blocked += 1;
  };
  client.on("sound_effect", onSound);
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: never, ...rest: never[]) => {
    out.strikes += 1;
    return (attack as (...a: unknown[]) => unknown)(target, ...rest);
  }) as typeof bot.attack;
  const piglinIds = new Set<number>();
  const onDead = (e: { id: number }): void => {
    if (!piglinIds.has(e.id)) return;
    out.kills += 1;
    out.killedAt.push(r1((Date.now() - t0) / 1000));
  };
  bot.on("entityDead" as never, onDead as never);
  // The health lost, read from the health itself (a hurt's own record reads it 150 ms after and misses a second hit within that).
  let was = bot.health;
  const onTick = (): void => {
    if (!bot.entity?.position) return;
    if (bot.health < was) out.lost += was - bot.health;
    was = bot.health;
    out.lowest = Math.min(out.lowest, bot.health);
    for (const e of Object.values(bot.entities)) if (e.name === "piglin") piglinIds.add(e.id);
  };
  bot.on("physicsTick", onTick);
  const deaths0 = deaths;
  const alive = (): number => Object.values(bot.entities).filter((e) => e.name === "piglin" && e.isValid !== false && e.position && bot.entity && e.position.distanceTo(bot.entity.position) < 48 && (e.health ?? 1) > 0).length;
  try {
    arena.body.reflexes.start();
    while (Date.now() - t0 < ms && deaths === deaths0) {
      await sleep(250);
      if (alive() === 0) break;
    }
    await sleep(500);
  } finally {
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("cycle_held" as never, onHeld as never);
    bot.attack = attack;
    stopHits(bot);
    client.removeListener("sound_effect", onSound);
    bot.removeListener("entitySpawn", onSpawn as never);
    for (const [e, f] of [["reaction_start", onStart], ["reaction_end", onEnd], ["entityDead", onDead]] as const) bot.removeListener(e as never, f as never);
    await quiet();
  }
  out.died = deaths > deaths0;
  if (out.died) out.lowest = 0;
  out.left = out.died ? -1 : alive();
  out.seconds = Math.round((Date.now() - t0) / 1000);
  console.log(`PIG1 ${name} ${arm} rep ${rep}: ${out.died ? "DIED" : "alive"}; health ${r1(out.start)}, lowest ${r1(out.lowest)}, lost ${r1(out.lost)}; bolts ${out.bolts}, hit ${out.boltHits.up + out.boltHits.down} (shield up ${out.boltHits.up}, down ${out.boltHits.down}), blocked ${out.blocked}; blows ${out.blows.up + out.blows.down} (up ${out.blows.up}, down ${out.blows.down}); killed ${out.kills} (at ${out.killedAt.join(",") || "-"} s), left ${out.left}; strikes ${out.strikes}; ${out.seconds} s; reactions ${out.reactions.length}: ${out.reactions.join(" | ").slice(0, 1200)} || ends: ${out.ends.join(" | ").slice(0, 1800)} || hurts: ${out.hurts.join(" | ")}`);
  if (out.died) await eventually(() => bot.health > 0, "respawned", 20000).catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${AREA}]`).catch(() => undefined);
  outs.set(`${name} ${arm}`, [...(outs.get(`${name} ${arm}`) ?? []), out]);
  return out;
}

function summary(): void {
  for (const [k, os] of outs) {
    const sum = (f: (o: Out) => number): number => r1(os.reduce((a, o) => a + f(o), 0));
    const whole = os.filter((o) => !o.died && o.left === 0);
    console.log(`PIG1 SUM ${k} (${os.length} reps): died ${os.filter((o) => o.died).length}; lowest ${os.map((o) => r1(o.lowest)).join(",")}; lost ${sum((o) => o.lost)}; bolts ${sum((o) => o.bolts)}, hit ${sum((o) => o.boltHits.up + o.boltHits.down)} (up ${sum((o) => o.boltHits.up)}), blocked ${sum((o) => o.blocked)}; blows ${sum((o) => o.blows.up + o.blows.down)} (up ${sum((o) => o.blows.up)}); killed ${sum((o) => o.kills)}, all killed in ${whole.length} (at ${whole.map((o) => o.killedAt[o.killedAt.length - 1] ?? "-").join(",")} s); strikes ${sum((o) => o.strikes)}`);
  }
}

/** The arms of a rep, the first one turned every other rep. */
const armsOf = (rep: number): string[] => (rep % 2 === 1 ? ARMS : [...ARMS].reverse());
const piglinsAt = (): number => Object.values(arena.bot.entities).filter((e) => e.name === "piglin").length;

/** The crossbow piglins' spots first (7 off west, north-west, south-west), then the sword ones' (5 off north-west, south-west). */
const XBOW_SPOTS: Array<[number, number]> = [[-7, 0], [-6, -3.5], [-6, 3.5]];
const SWORD_SPOTS: Array<[number, number]> = [[-4.5, -2.5], [-4.5, 2.5]];
const GROUPS: Record<string, number> = { c1: 1, c2: 2, c3: 3 };

for (let rep = 1; rep <= REPS; rep++) {
  for (const [name, xbows] of Object.entries(GROUPS)) {
    for (const health of HEALTHS) {
      const label = `${name}-h${health}`;
      test(`pig1 ${label} ${rep}: ${xbows} crossbow piglin${xbows === 1 ? "" : "s"} and ${3 - xbows} with golden swords, angered, run 42's kit, health ${health}, the reflexes on`, { skip: !CASES.includes(name), timeout: 900_000 }, async () => {
        for (const arm of armsOf(rep)) {
          await atStart(C.x + 0.5, C.z + 0.5, 90, health);
          applyArm(arm);
          for (const [dx, dz] of XBOW_SPOTS.slice(0, xbows)) await summonPiglin(C.x + 0.5 + dx, C.z + 0.5 + dz, false);
          for (const [dx, dz] of SWORD_SPOTS.slice(0, 3 - xbows)) await summonPiglin(C.x + 0.5 + dx, C.z + 0.5 + dz, true);
          await eventually(() => piglinsAt() >= 3, "the piglins at the client", 8000);
          await anger();
          await measure(label, arm, rep, FIGHT_MS);
        }
      });
    }
  }
}
