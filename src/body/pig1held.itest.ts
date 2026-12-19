// Round pig1 on the server, the held way (docs/phases/pig1.md; shooterFight.ts heldWayKnobs): tobycm1 run 07-r5 (the Nether, a
// basalt delta). A crossbow piglin #23528 stood at (66, 91, 101.4), 6 off the bot's stand (65.5, 92, 95) and one below, lava in
// the cell between (65, 91, 96). fight_shooters' kill phase had a way to it and a guard of the walk held its step there
// ("sprinting it would miss its landing; walked", again and again at one spot): 43 s at one spot, the pathfinder "moving", each
// kill phase its 8 s with the shield down, six bolts in it (15.7 to 8.5), two of the model's programs held up.
// The place: the fixture pig1-07r5-delta (replaySite.ts: the run's recording read at 560 s of its piece R170, the box x 54..78,
// y 84..100, z 86..108), laid where it lies in the test server's Nether once, under a lid of netherrack one over its box, and
// patched back before every rep.
// The case: the bot at the run's stand facing south with 07-r5's kit (iron armour with an iron helmet, a shield, an iron sword in
// the hand), health 16 (the run's at the cycle's start), food 17; a crossbow piglin (summonArmed) at the run's place, angered by a
// blow of 0.5 "by" the bot; the reflexes on; a program standing (mc.wait, again when cut, as the model's); PIG1H_MS (40 s).
// Arms (PIG1H_ARMS, default "line,fix"; the first turned every other rep): "line" heldWayKnobs.cycle off, "fix" on. PIG1H_REPS (3).
// Measured a rep (one PIG1H line): died, the lowest health, the bolts hit with the shield up or down, the blocked ones, the time
// fight_shooters ran and how its rounds ended, the reactions and their ends, the piglin killed or not.
// Run: npm run test:file -- src/body/pig1held.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { forgetBastions } from "./bastion";
import { forgetCaution } from "./caution";
import { soundName } from "./hearing";
import { forgetMobs } from "./mobKnown";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { heldWayKnobs } from "./shooterFight";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";
import { summonArmed } from "./testing/spawnHand";

const REPS = Math.max(1, Number(process.env.PIG1H_REPS ?? 3));
const ARMS = (process.env.PIG1H_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const CASE_MS = Number(process.env.PIG1H_MS ?? 40_000);
const TAG = "pig1h";

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const r1 = (n: number): number => Math.round(n * 10) / 10;
let deaths = 0;

const SITE = readSite("pig1-07r5-delta");
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 12},dz=${K.z1 - K.z0}`;
const LID_Y = K.y1 + 1;
/** Where the bot waits while the place is patched: on the lid over the place, in a room of glass. */
const PARK = { x: 65.5, y: LID_Y + 1, z: 95.5 };
const ROOM = `63 ${LID_Y} 93 68 ${LID_Y + 4} 98`;
/** Cells that tell the place is laid: the stand's floor and air, the lava between, the piglin's floor and air. */
const LAID: Array<[number, number, number, string]> = [[65, 91, 95, "basalt"], [65, 92, 95, "air"], [65, 91, 96, "lava"], [66, 90, 101, "basalt"], [66, 91, 101, "air"]];
/** The run's stand during the cycle, and the piglin's place. */
const START = { x: 65.5, y: 92, z: 95.3 };
const PIGLIN = { x: 66.5, y: 91, z: 101.4 };

function applyArm(arm: string): void {
  heldWayKnobs.cycle = arm !== "line";
}

before(async () => {
  arena = await openArena("Pig1HeldBot");
  useArena(arena);
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  for (let tries = 0; ; tries++) {
    const out = await nether(`fill ${K.x0} ${LID_Y} ${K.z0} ${K.x1} ${LID_Y} ${K.z1} minecraft:netherrack`).catch((e: unknown) => String(e));
    if (!/not loaded|unloaded/i.test(out) || tries >= 60) break;
    await sleep(1000);
  }
  await nether(`fill ${ROOM} minecraft:glass hollow`);
  const t0 = Date.now();
  await laySite(nether, SITE);
  console.log(`${TAG}: laid run 07-r5's delta in ${Math.round((Date.now() - t0) / 1000)} s`);
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) {
    stopHits(arena.bot);
    setPerception(arena.bot, OPEN);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await unloadSite(nether, SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function toPlace(p: { x: number; y: number; z: number }, yaw: number): Promise<void> {
  const bot = arena.bot;
  await nether(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.x - p.x) < 0.05 && Math.abs(bot.entity.position.z - p.z) < 0.05, "at the place", 30000);
}

async function patchThePlace(): Promise<void> {
  const bot = arena.bot;
  await toPlace(PARK, 0);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z)) && !!bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 30000);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await sleep(1000);
  const set = await patchSite(nether, SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await eventually(() => LAID.every(([x, y, z, name]) => bot.blockAt(new Vec3(x, y, z))?.name === name), "the place laid", 8000);
}

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** 07-r5's kit (its hotbar and armour at 7742 s): iron armour with an iron helmet, a shield, an iron sword in hand; health 16, food 17. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item, left] of [["head", "iron_helmet", 0.84], ["chest", "iron_chestplate", 0.89], ["legs", "iron_leggings", 0.88], ["feet", "iron_boots", 0.87]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with ${worn(item, left)}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.68)}`);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the off hand's shield at the client", 5000);
  await arena.cmd(`give {bot} ${worn("iron_sword", 0.64)}`);
  for (const [item, n] of [["cobblestone", 95], ["netherrack", 33], ["cooked_porkchop", 26], ["cooked_beef", 5], ["water_bucket", 1], ["stone_pickaxe", 1], ["crafting_table", 1], ["oak_log", 7]] as Array<[string, number]>) await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  await readyShield(bot).catch(() => false);
  await eventually(() => bot.inventory.items().some((i) => i.name === "iron_sword"), "the sword", 5000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= 17, "food down", 15000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  await arena.cmd("damage {bot} 4 minecraft:magic");
  await eventually(() => bot.health <= 16.5, "health 16", 3000).catch(() => undefined);
}

/** The program the bot stands in (the model's), again whenever it is cut and the body is free, until `until`. */
async function standing(until: number): Promise<void> {
  while (Date.now() < until - 500 && arena.bot.health > 0) {
    const left = until - Date.now();
    await arena.body.runProgram(`await mc.wait(${Math.max(500, left - 300)}); return "waited";`, { timeoutMs: left + 2000 }).catch(() => undefined);
    await sleep(300);
  }
}

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.interrupt("pig1h: the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

const sums = new Map<string, Array<{ died: boolean; lowest: number; down: number; up: number; blocked: number; cycleMs: number; killed: boolean }>>();

async function heldCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await patchThePlace();
  await kit();
  await toPlace(START, 0);
  await eventually(() => bot.entity.onGround, "on the ground", 5000).catch(() => undefined);
  forgetCaution(bot);
  forgetMobs(bot);
  forgetBastions(bot);
  setPerception(bot, VANILLA);
  const since = arena.body.msSinceDamage();
  if (since < 3500) await sleep(3500 - since);
  applyArm(arm);
  const out = await summonArmed(nether, `summon minecraft:piglin ${PIGLIN.x} ${PIGLIN.y} ${PIGLIN.z} {PersistenceRequired:1b,CanPickUpLoot:0b,IsImmuneToZombification:1b,Tags:["${TAG}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "piglin"), "the piglin at the client", 8000);
  const piglin = Object.values(bot.entities).find((e) => e.name === "piglin")!;
  await nether(`execute as @e[type=minecraft:piglin,${BOX}] run damage @s 0.5 minecraft:player_attack by ${bot.username}`);
  const t0 = Date.now();
  const sec = (): string => ((Date.now() - t0) / 1000).toFixed(1);
  const m = { died: false, lowest: bot.health, start: bot.health, down: 0, up: 0, blocked: 0, cycleMs: 0, killed: false };
  const reactions: string[] = [];
  const ends: string[] = [];
  const cycleFrom = new Map<string, number>();
  const onStart = (d: { name: string; why?: string }): void => {
    reactions.push(`${sec()} ${d.name}: ${String(d.why ?? "").slice(0, 80)}`);
    if (d.name === "fight_shooters") cycleFrom.set("c", Date.now());
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    ends.push(`${sec()} ${d.name} -> ${String(d.outcome ?? "").slice(0, 200)}`);
    const from = cycleFrom.get("c");
    if (d.name === "fight_shooters" && from) {
      m.cycleMs += Date.now() - from;
      cycleFrom.delete("c");
    }
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const d = data as { damage: string; shield: string };
    if (d.damage === "arrow") m[d.shield === "up" ? "up" : "down"] += 1;
  });
  const client = bot._client as unknown as { on(e: string, f: (p: Record<string, unknown>) => void): void; removeListener(e: string, f: (p: Record<string, unknown>) => void): void };
  const onSound = (p: Record<string, unknown>): void => {
    if (!bot.entity) return;
    const s = (soundName(bot, p.sound as never, p.soundId as number | undefined) ?? "").replace(/^minecraft:/, "");
    if (/shield\.block/.test(s) && Math.hypot(Number(p.x) / 8 - bot.entity.position.x, Number(p.z) / 8 - bot.entity.position.z) <= 2) m.blocked += 1;
  };
  client.on("sound_effect", onSound);
  const onTick = (): void => {
    if (bot.entity) m.lowest = Math.min(m.lowest, bot.health);
  };
  bot.on("physicsTick", onTick);
  const deaths0 = deaths;
  const until = Date.now() + CASE_MS;
  try {
    arena.body.reflexes.start();
    const stand = standing(until);
    while (Date.now() < until && deaths === deaths0 && piglin.isValid !== false) await sleep(250);
    arena.body.interrupt("pig1h: time up");
    await stand.catch(() => undefined);
    const from = cycleFrom.get("c");
    if (from) m.cycleMs += Date.now() - from;
  } finally {
    bot.removeListener("physicsTick", onTick);
    stopHits(bot);
    client.removeListener("sound_effect", onSound);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    await quiet();
  }
  m.died = deaths > deaths0;
  if (m.died) m.lowest = 0;
  m.killed = piglin.isValid === false && !m.died;
  console.log(`PIG1H ${arm} rep ${rep}: ${m.died ? "DIED" : "alive"}; health ${r1(m.start)}, lowest ${r1(m.lowest)}; bolts hit ${m.up + m.down} (shield up ${m.up}, down ${m.down}), blocked ${m.blocked}; fight_shooters ${r1(m.cycleMs / 1000)} s; piglin ${m.killed ? "killed" : "alive"}; reactions ${reactions.length}: ${reactions.join(" | ").slice(0, 1200)} || ends: ${ends.join(" | ").slice(0, 2000)}`);
  sums.set(arm, [...(sums.get(arm) ?? []), m]);
  await nether(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
}

for (let rep = 1; rep <= REPS; rep++) {
  test(`pig1 held ${rep}: 07-r5's delta, a crossbow piglin 6 off and one below past the lava, the reflexes on, a program standing`, { timeout: 600_000 }, async () => {
    for (const arm of rep % 2 === 1 ? ARMS : [...ARMS].reverse()) await heldCase(arm, rep);
  });
}

test("pig1 held: the sums", () => {
  for (const [arm, ms] of sums) {
    const sum = (f: (m: { down: number; up: number; blocked: number; cycleMs: number }) => number): number => r1(ms.reduce((a, m) => a + f(m), 0));
    console.log(`PIG1H SUM ${arm} (${ms.length} reps): died ${ms.filter((m) => m.died).length}; lowest ${ms.map((m) => r1(m.lowest)).join(",")}; bolts hit ${sum((m) => m.up + m.down)} (down ${sum((m) => m.down)}), blocked ${sum((m) => m.blocked)}; fight_shooters ${sum((m) => m.cycleMs / 1000)} s; killed ${ms.filter((m) => m.killed).length}`);
  }
});
