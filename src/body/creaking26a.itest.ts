// Round 26a on the server (docs/phases/26a.md): z26e's creaking (snap-94a8e02d, 2026-12-11, 73.9 to 78.9 min). In a pale garden at
// night a creaking bound to its heart at (984, 118, -1390) came at the bot in its strip mine at (979.5, 104, -1416.1); the defend
// reflex struck it nine times for 20 s each, two stone swords broke, arm_up made one again, every program was cut, and the hits came
// while the bot looked away; the flight at health 11 was caught and the bot died.
// The place: fixtures/sites/26a-z26e-pale-garden (read offline from the run's world, saved after the death; its fires taken out), laid
// in the test server's overworld where it lies. Night (time 14000), easy, vanilla perception, the reflexes and the standstill watch
// on. The heart spawns its creaking (spawn_mobs on until it is there, then off; every other mob in the box killed), which is put
// 2.8 blocks from the bot (at 982.5, 104, -1417.5: the run's was 3.3 off) and looked at by the bot once for 1.5 s (the run's two
// turns to its sounds 6 off). The bot on the moss at (980.5, 104, -1416.5) (the run's cell is dug out in the saved world), the
// run's kit (iron chestplate, leggings, boots, a shield in the off hand, a stone sword, an iron pickaxe, a stone axe), food 15. The
// model's program, `mc.stripMine({ want: { iron: 9 } })`, is run again 1 s after it ends (the run's model ran it again and again)
// until CREAKING26A_MS (default 120000).
// CREAKING26A_ARM "line" or "fix" (default fix): creaking.ts creakingKnobs (on, noTurn, heart) off or on. CREAKING26A_REPS (default 3).
// creakingKnobs.shown (the owner's word of 2026-12-11) from CREAKING26A_SHOWN as everywhere: on, the vanilla bot here uses no heart's
// place (it never strikes the creaking, so no blow shows it): the way back has no heart's cost; off, the round's first form.
// Measured (one MEASURE line a rep): died, the health lost and its lowest, the creaking's blows, the reactions by name with their
// outcomes, the programs run and how they ended, the seconds a program ran, the sword's uses left, where the bot and the creaking
// ended, whether it was awake then. Run with: CREAKING26A_ARM=line npm run test:file -- --keep src/body/creaking26a.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { creakingActive, creakingHome, creakingKnobs, heartShown } from "./creaking";
import { stopNavigation } from "./nav";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite, unloadSite } from "./testing/siteFixture";

const ARM = process.env.CREAKING26A_ARM ?? "fix";
const REPS = Number(process.env.CREAKING26A_REPS ?? 3);
const REP_MS = Number(process.env.CREAKING26A_MS ?? 120000);
const TAG = "c26a";
const HEART = { x: 984, y: 118, z: -1390 };
const START = { x: 980.5, y: 104, z: -1416.5 };
const CREAKING_AT = { x: 982.5, y: 104, z: -1417.5 };
const PROGRAM = "const r = await mc.stripMine({ want: { iron: 9 } });\nreturn r;";

/** The fixture without its fires (the run's later blocks: the bot's place at 74 min had none near). */
function withoutFire(site: SiteFixture): SiteFixture {
  return { ...site, palette: site.palette.map((s) => (/^minecraft:(soul_)?fire\b/.test(s) ? "minecraft:air" : s)) };
}

const SITE = withoutFire(readSite("26a-z26e-pale-garden"));
const K = SITE.kept;
const BOX = `x=${K.x0},y=${K.y0 - 16},z=${K.z0},dx=${K.x1 - K.x0},dy=${K.y1 - K.y0 + 32},dz=${K.z1 - K.z0}`;

let arena: Arena;
let deaths = 0;
const damages: Array<{ t: number; cause: number }> = [];
const r1 = (v: number): number => Math.round(v * 10) / 10;
const overworld = (command: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${command}`);

function applyArm(): void {
  const on = ARM !== "line";
  creakingKnobs.on = on;
  creakingKnobs.noTurn = on;
  creakingKnobs.heart = on;
}

before(async () => {
  arena = await openArena("Creaking26a");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("damage_event", (p) => {
    if (p.entityId !== arena.bot.entity?.id) return;
    damages.push({ t: Date.now(), cause: Number(p.sourceCauseId ?? 0) - 1 });
  });
  const t = Date.now();
  const n = await laySite((c) => overworld(c), SITE);
  console.log(`${TAG}: laid the place in ${r1((Date.now() - t) / 1000)} s (${n} commands)`);
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  applyArm();
  creakingKnobs.on = creakingKnobs.noTurn = creakingKnobs.heart = creakingKnobs.shown = true;
  await overworld(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set day").catch(() => undefined);
  await unloadSite((c) => overworld(c), SITE).catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function toPlace(p: Vec3Like, yaw: number): Promise<void> {
  const bot = arena.bot;
  await overworld(`tp ${bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => !!bot.entity && Math.abs(bot.entity.position.x - p.x) < 0.1 && Math.abs(bot.entity.position.z - p.z) < 0.1, "at the place", 30000);
}

async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["chest", "iron_chestplate"], ["legs", "iron_leggings"], ["feet", "iron_boots"]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with minecraft:${item}`);
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  for (const [item, n] of [["stone_sword[damage=97]", 1], ["iron_pickaxe", 1], ["stone_pickaxe", 1], ["stone_axe", 1], ["cobblestone", 40], ["stick", 6], ["crafting_table", 1], ["bread", 8], ["torch", 16], ["oak_planks", 8]] as const) {
    await arena.cmd(`give {bot} minecraft:${item} ${n}`);
  }
  await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword"), "the kit", 8000);
}

async function vitals(food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:hunger 20 255 true");
  await eventually(() => bot.food <= food, `food ${food}`, 30000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
}

function creakingAtClient(): Entity | undefined {
  return Object.values(arena.bot.entities).find((e) => e.name === "creaking" && !!e.position);
}

async function rep(n: number): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  await arena.reset();
  applyArm();
  await kit();
  await overworld(`kill @e[type=!minecraft:player,${BOX}]`).catch(() => undefined);
  await toPlace(START, 0);
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1]].every(([x, z]) => !!bot.blockAt(new Vec3(x, K.y0, z))), "the place's chunks at the client", 30000);
  await sleep(1000);
  const set = await patchSite((c) => overworld(c), SITE, (p) => bot.blockAt(p), 3, 1500);
  if (set.some((k) => k > 0)) console.log(`${TAG}: patched ${set.join("+")} cells`);
  await toPlace(START, 0);
  await vitals(15);
  // The heart's creaking: night, mobs on until it is there, then off and the rest of the box's mobs killed.
  await arena.cmd("time set 14000");
  await arena.cmd("gamerule spawn_mobs true");
  await arena.cmd("gamerule spawn_monsters true").catch(() => "");
  let found: Entity | undefined;
  const spawnedIn = Date.now();
  await eventually(() => !!(found = creakingAtClient()), "the heart's creaking", 60000);
  await arena.cmd("gamerule spawn_mobs false");
  await overworld(`kill @e[type=!minecraft:player,type=!minecraft:creaking,${BOX}]`).catch(() => undefined);
  await overworld(`tp @e[type=minecraft:creaking,${BOX}] ${CREAKING_AT.x} ${CREAKING_AT.y} ${CREAKING_AT.z}`);
  await eventually(() => !!found && found.position.distanceTo(new Vec3(CREAKING_AT.x, CREAKING_AT.y, CREAKING_AT.z)) < 0.6, "the creaking beside the bot", 10000);
  const c = found as Entity;
  const homeSeen = creakingHome(c);
  // The run's turn to its sound: the bot looks at it for 1.5 s (a look within 12 wakes it).
  for (const end = Date.now() + 1500; Date.now() < end; ) {
    await bot.lookAt(c.position.offset(0, 1.15, 0), true);
    await sleep(100);
  }
  const awakeAtStart = creakingActive(c);
  const t0 = Date.now();
  const lines: string[] = [];
  const reactions: Record<string, number> = {};
  const outcomes: string[] = [];
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  let minHealth = bot.health;
  let lost = 0;
  let last = bot.health;
  const deaths0 = deaths;
  const damages0 = damages.length;
  const on = <T>(event: string, f: (d: T) => void): (() => void) => {
    bot.on(event as never, f as never);
    return () => bot.removeListener(event as never, f as never);
  };
  const offs = [
    on<{ name: string; why: string }>("reaction_start", (d) => {
      reactions[d.name] = (reactions[d.name] ?? 0) + 1;
      lines.push(`${at()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
    }),
    on<{ name: string; outcome: string }>("reaction_end", (d) => {
      const text = `${at()} end ${d.name} ${where()} h${r1(bot.health)}: ${String(d.outcome).slice(0, 520)}`;
      lines.push(text);
      if (outcomes.length < 12) outcomes.push(text);
    }),
    on<unknown>("health", () => {
      if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
      if (bot.health < last - 0.01) {
        lost += last - bot.health;
        lines.push(`${at()} hurt ${r1(last)} to ${r1(bot.health)} at ${where()}`);
      }
      last = bot.health;
    })
  ];
  arena.body.reflexes.start();
  let programs = 0;
  const ended: Record<string, number> = {};
  let programMs = 0;
  while (Date.now() - t0 < REP_MS && bot.health > 0 && deaths === deaths0) {
    programs += 1;
    const started = Date.now();
    const result = await arena.body.runProgram(PROGRAM, { timeoutMs: Math.max(5000, REP_MS - (Date.now() - t0)) }).catch((e: unknown) => ({ status: `threw ${String(e).slice(0, 60)}` }) as { status: string });
    const status = (result as { status?: string }).status ?? "?";
    ended[status] = (ended[status] ?? 0) + 1;
    programMs += Date.now() - started;
    await sleep(1000);
  }
  arena.body.interrupt("the rep's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  stopNavigation(bot);
  bot.clearControlStates();
  for (const off of offs) off();
  const creakingNow = bot.entities[c.id];
  const blows = damages.slice(damages0).filter((d) => d.cause === c.id).length;
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  const data = {
    died: deaths > deaths0,
    healthLost: r1(lost),
    minHealth: r1(minHealth),
    creakingBlows: blows,
    seconds: r1((Date.now() - t0) / 1000),
    reactions,
    programs,
    ended,
    programS: r1(programMs / 1000),
    swordUsesLeft: sword ? 131 - Number((sword as unknown as { durabilityUsed?: number }).durabilityUsed ?? 0) : null,
    heart: homeSeen,
    shownKnob: creakingKnobs.shown,
    heartShown: heartShown(bot, c.id),
    spawnS: r1((t0 - spawnedIn) / 1000),
    awakeAtStart,
    end: where(),
    creaking: creakingNow ? { at: `(${r1(creakingNow.position.x)},${r1(creakingNow.position.y)},${r1(creakingNow.position.z)})`, off: r1(creakingNow.position.distanceTo(bot.entity.position)), awake: creakingActive(creakingNow) } : "gone",
    outcomes,
    lines: lines.slice(0, 80)
  };
  console.log(`MEASURE ${TAG} ${ARM} loop ${n} ${JSON.stringify(data)}`);
  await overworld(`kill @e[type=minecraft:creaking,${BOX}]`).catch(() => undefined);
  if (deaths > deaths0) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  assert.equal(typeof data.healthLost, "number");
}

for (let n = 1; n <= REPS; n++) {
  test(`26a: z26e's creaking at night by the strip mine, ${ARM}, rep ${n}`, { timeout: REP_MS + 240000 }, async () => {
    await rep(n);
  });
}
