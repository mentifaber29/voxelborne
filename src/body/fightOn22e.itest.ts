// Round 22e, part two on the server (docs/phases/22e.md; fightOn.ts): a melee fight already under way in full iron, an iron sword
// and a shield, at low health, the line (FIGHTON22E's knob off: the low mark cuts the fight, the flight, the pillar or the walls)
// against the fix (the fight goes on where the cautious estimate leaves the need under the health). 8p's open hall (x -14..14,
// z -14..14, 4 high, lit, under rock, barriers round), the mobs summoned at hand west of the bot, a fight marked under way at the
// start (the run's bot had been fighting for 10 s); easy (the test servers' and the whole runs' difficulty), noon, vanilla
// perception, the reflexes on, no program. Food FIGHTON22E_FOOD (16, the run's), no saturation: no natural regeneration in the
// fight (it needs 18), as in the run.
// Cases (FIGHTON22E_CASES, default "one,two,three,skel,five"):
// - `one`: one zombie, health 7.5 (under the line's mark with one foe, 8);
// - `two`: two zombies, health 11 (the line's mark with two or more within 8 is 12; the fix's need 8.5);
// - `three`: three zombies, health 11 (the fix's need 13 at the measured pace since fighton3: the fix must keep the line);
// - `skel`: three zombies and a skeleton 8 off, health 11: the fix must keep the line (a shooter about);
// - `five`: five zombies, health 11: the fix must keep the line (more than three).
// Arms (FIGHTON22E_ARMS "line,fix", rep by rep), FIGHTON22E_REPS (3), FIGHTON22E_MS each rep's time (30 s). One MEASURE line a
// rep: died, the lowest health, the hits, the last hit's second, all dead (s) or the mobs left, the reactions.
//   FIGHTON22E_REPS=3 npm run test:file -- --keep src/body/fightOn22e.itest.ts
// Round 22e9 (docs/phases/22e9.md; 22e7's open point 5): the read that opens the next defend just after a kill, before the next
// mark (fightOn.ts fightCredit). Its cases set that moment up: the fight under way with all the zombies at hand for
// FOUGHT_MS (marked at the reflexes' pace, a mark each 250 ms; 22e7's heldC rep 3 killed its first in 5.5 s), then the nearest
// killed (by command: the drill cannot time the bot's own kill against the health) and the reflexes on at once, in 19c's kit
// (z19c-s3's: an iron chestplate, a stone sword, the shield; the kit 22e7 read the defect in), with the health in the band where
// the stale credit decides (between the need with the dead one's strikes credited and the need with none, under the line's bar):
// - `kill3`: three zombies, the first killed, health 10 against the two left (needs 8.7 and 14.1, the bar 12);
// - `kill2`: two zombies, the first killed, health 6 against the one left (needs 4.7 and 7.4, the bar 8);
// - `kill3i`, `kill2i`: the same in the drill's full iron, health 7.5 (needs 6.3 and 8.5) and 5 (4.4 and 5.5).
// The arms `e9line` and `e9fix`: fight-on on, fightOnKnobs.freshCredit off (the stale credit) and on (FRESHCREDIT22E9); the
// other arms the module's default. The MEASURE adds `start` (both reads, stale and fresh, before the reflexes start), `first`
// (the first reaction and its why), `defends` (each defend's start: the health, the zombies known within 8, the time since the
// last zombie died, both reads; its end: the outcome, the health, how long), `kit`.
//   FIGHTON22E_CASES=kill3,kill2 FIGHTON22E_ARMS=e9line,e9fix FIGHTON22E_REPS=8 npm run test:file -- --keep src/body/fightOn22e.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { difficultyOf } from "./difficulty";
import { fightOnKnobs, fightOnNow, forgetFight, markFight, type FightOnRead } from "./fightOn";
import { fleeAwayKnobs } from "./fleeAway";
import { heldCellKnobs } from "./heldCell";
import { knownHostiles } from "./mobKnown";
import { nearbyEntities } from "./observe";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { armed, summonArmed } from "./testing/spawnHand";

const CASES = (process.env.FIGHTON22E_CASES ?? "one,two,three,skel,five").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.FIGHTON22E_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.FIGHTON22E_REPS ?? 3);
const CASE_MS = Number(process.env.FIGHTON22E_MS ?? 30000);
const TAG = "fo22e";
const FOOD = Number(process.env.FIGHTON22E_FOOD ?? 16);

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const M = { x: 11400, y: 150, z: 11400 };
const mAt = (x: number, y: number, z: number): P => ({ x: M.x + x, y: M.y + y, z: M.z + z });
const MBOX = { x0: -22, x1: 22, y0: -2, y1: 8, z0: -22, z1: 22 };
let deaths = 0;
let laid = false;
/** 22e9: when the last zombie near the bot died (the harness's kill or the bot's). */
let lastKill: number | null = null;

const SETUPS: Record<string, { health: number; zombies: number; skeleton: boolean; kit?: "iron" | "19c"; killFirst?: boolean }> = {
  one: { health: 7.5, zombies: 1, skeleton: false },
  two: { health: 11, zombies: 2, skeleton: false },
  three: { health: 11, zombies: 3, skeleton: false },
  skel: { health: 11, zombies: 3, skeleton: true },
  five: { health: 11, zombies: 5, skeleton: false },
  // 22e9: the first killed, the health in the band where the stale credit decides.
  kill3: { health: 10, zombies: 3, skeleton: false, kit: "19c", killFirst: true },
  kill2: { health: 6, zombies: 2, skeleton: false, kit: "19c", killFirst: true },
  kill3i: { health: 7.5, zombies: 3, skeleton: false, kit: "iron", killFirst: true },
  kill2i: { health: 5, zombies: 2, skeleton: false, kit: "iron", killFirst: true }
};
/** 22e9: how long the fight was under way with all of them at hand before the first was killed (22e7's heldC rep 3: 5.5 s). */
const FOUGHT_MS = 5000;
/** 22e9: the arms of the stale credit (`e9line`) and the fresh (`e9fix`), fight-on on in both. */
const E9_ARMS: ReadonlySet<string> = new Set(["e9line", "e9fix"]);
const FRESHCREDIT0 = fightOnKnobs.freshCredit;

function applyArm(arm: string): void {
  fightOnKnobs.on = arm !== "line";
  // 22e9: `e9line` the stale credit, `e9fix` the fresh; every other arm the module's default.
  fightOnKnobs.freshCredit = E9_ARMS.has(arm) ? arm === "e9fix" : FRESHCREDIT0;
  // Part one's knobs and the away rule as the round's defaults in both arms (not measured here).
  fleeAwayKnobs.on = true;
  heldCellKnobs.nookBlows = true;
  heldCellKnobs.noWallsHeld = true;
  heldCellKnobs.heldFirst = true;
}

before(async () => {
  arena = await openArena("FightOn22e");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  applyArm("fix");
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  const a = mAt(MBOX.x0, 0, MBOX.z0);
  const b = mAt(MBOX.x1, 0, MBOX.z1);
  await ow(`forceload remove ${a.x} ${a.z} ${b.x} ${b.z}`).catch(() => undefined);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function fillM(lo: [number, number, number], hi: [number, number, number], block: string): Promise<void> {
  const a = mAt(...lo);
  const b = mAt(...hi);
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await ow(`fill ${a.x} ${a.y} ${a.z} ${b.x} ${b.y} ${b.z} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

/** 8p's open hall (zombieDungeon8p.itest.ts measureSite "open"), laid again each rep (the walls and pillars of the last one gone). */
async function site(): Promise<void> {
  const a = mAt(MBOX.x0, 0, MBOX.z0);
  const b = mAt(MBOX.x1, 0, MBOX.z1);
  if (!laid) {
    await ow(`forceload add ${a.x} ${a.z} ${b.x} ${b.z}`);
    laid = true;
  }
  const { x0, x1, y0, y1, z0, z1 } = MBOX;
  for (const [lo, hi] of [
    [[x0, y0, z0], [x1, y0, z1]],
    [[x0, y1, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x0, y1, z1]],
    [[x1, y0, z0], [x1, y1, z1]],
    [[x0, y0, z0], [x1, y1, z0]],
    [[x0, y0, z1], [x1, y1, z1]]
  ] as Array<[[number, number, number], [number, number, number]]>) await fillM(lo, hi, "barrier");
  await fillM([x0 + 1, y0 + 1, z0 + 1], [x1 - 1, y1 - 1, z1 - 1], "stone");
  await ow(`kill @e[type=!minecraft:player,x=${a.x},y=${M.y + y0},z=${a.z},dx=${b.x - a.x},dy=${y1 - y0},dz=${b.z - a.z}]`).catch(() => undefined);
  await fillM([-14, 0, -14], [14, 3, 14], "air");
  for (let x = -12; x <= 12; x += 6)
    for (let z = -12; z <= 12; z += 6) {
      const p = mAt(x, 3, z);
      await ow(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
    }
}

async function kit(kind: "iron" | "19c" = "iron"): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0 && !bot.inventory.slots[5] && !bot.inventory.slots[6], "empty inventory", 8000);
  // 22e9: 19c's kit (z19c-s3's: an iron chestplate worn, a stone sword, the shield), else full iron and an iron sword.
  if (kind === "19c") await arena.cmd("item replace entity {bot} armor.chest with minecraft:iron_chestplate");
  else await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  const swordName = kind === "19c" ? "stone_sword" : "iron_sword";
  await h.give(swordName);
  await h.give("iron_pickaxe");
  await h.give("cobblestone", 64);
  await h.give("cooked_beef", 16);
  await eventually(
    () => bot.inventory.slots[6]?.name === "iron_chestplate" && (kind === "19c" || (bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots")) && bot.inventory.slots[45]?.name === "shield",
    "the kit on",
    8000
  );
  const sword = bot.inventory.items().find((i) => i.name === swordName);
  if (sword) await bot.equip(sword, "hand");
}

/** 22e9: the need of a read (on: its need; off under it: the need its words name), else null. */
function needOf(r: FightOnRead): number | null {
  if (r.on) return r.need;
  const m = /under the ([\d.]+) the fight needs/.exec(r.why);
  return m ? Number(m[1]) : null;
}

/** 22e9: fight-on's read now with the stale credit and with the fresh (the knob flipped for the two reads, in one turn). */
function bothReads(): { stale: string; fresh: string; staleNeed: number | null; freshNeed: number | null } {
  const keep = fightOnKnobs.freshCredit;
  try {
    fightOnKnobs.freshCredit = false;
    const stale = fightOnNow(arena.bot);
    fightOnKnobs.freshCredit = true;
    const fresh = fightOnNow(arena.bot);
    const words = (r: FightOnRead): string => (r.on ? `on need ${r.need}` : `off (${r.why})`);
    return { stale: words(stale), fresh: words(fresh), staleNeed: needOf(stale), freshNeed: needOf(fresh) };
  } finally {
    fightOnKnobs.freshCredit = keep;
  }
}

async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9, "health full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  // The food down to FOOD with its saturation gone (the hunger effect takes the saturation first).
  await arena.cmd("effect give {bot} minecraft:hunger 30 255 true");
  await eventually(() => bot.food <= FOOD, `food ${FOOD}`, 40000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.5) await sleep(600);
  }
}

async function summon(kind: string, p: P): Promise<void> {
  const out = await summonArmed(ow, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,CanPickUpLoot:0b,IsBaby:0b,Tags:["${TAG}"]}`)}`);
  if (!/Summoned/.test(out)) throw new Error(out);
}

/** The zombies at hand in an arc of 100 degrees west of the bot, 2.2 off (8p's open spots). */
function spots(n: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const angle = Math.PI + (n === 1 ? 0 : (-50 + (100 * i) / (n - 1)) * (Math.PI / 180));
    out.push(mAt(0.5 + 2.2 * Math.cos(angle), 0, 0.5 + 2.2 * Math.sin(angle)));
  }
  return out;
}

async function rep(name: string, arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  const setup = SETUPS[name];
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000);
  applyArm(arm);
  await site();
  await arena.cmd("time set 6000");
  const p0 = mAt(0.5, 0, 0.5);
  await ow(`tp ${bot.username} ${p0.x} ${p0.y} ${p0.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p0.x, p0.y, p0.z)) < 0.5 && bot.entity.onGround, "the bot in the hall", 15000);
  await kit(setup.kit);
  setPerception(bot, VANILLA);
  forgetCaution(bot);
  forgetSpawners(bot);
  // 22e2 (docs/phases/22e2.md, part C; 22e's open question 9): nothing of an earlier rep's furnace (the cook reflex's loads: z22b's
  // `full` line rep 3 walked in to the furnace an earlier rep had left).
  forgetCooking(bot);
  forgetFight(bot);
  lastKill = null;
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  await healthTo(setup.health);
  await arena.cmd("effect give {bot} minecraft:resistance 5 255 true");
  for (const p of spots(setup.zombies)) await summon("zombie", p);
  if (setup.skeleton) await summon("skeleton", mAt(-7.5, 0, 0.5));
  if (setup.killFirst) {
    // 22e9: the fight under way with all of them at hand for FOUGHT_MS (the reflexes' marks, a mark each 250 ms), then the nearest
    // killed and the reflexes on before any mark sees the kill: the moment between the defend that killed and the next.
    await eventually(() => nearbyEntities(bot, { kind: "hostile", name: "zombie", maxDistance: 8 }).length === setup.zombies, "the zombies at hand", 5000);
    const tm = Date.now();
    for (let t = tm - FOUGHT_MS; t <= tm; t += 250) markFight(bot, t, setup.zombies);
    await ow(`execute at ${bot.username} run kill @e[tag=${TAG},type=zombie,limit=1,sort=nearest]`);
    await eventually(() => nearbyEntities(bot, { kind: "hostile", name: "zombie", maxDistance: 8 }).length === setup.zombies - 1, "the first dead", 3000);
    lastKill = Date.now();
  } else {
    // The fight under way (the run's bot had fought for 10 s; the reflexes' own mark takes over at the first tick of the defend).
    markFight(bot);
  }
  await arena.cmd("effect clear {bot} minecraft:resistance");
  const t0 = Date.now();
  const deaths0 = deaths;
  const lines: string[] = [];
  // 22e9: the first reaction, each defend's start and end with both reads, the time since the last zombie died.
  let first: string | null = null;
  const defends: Array<{ at: number; h: number; known8: string; sinceKill: number | null; stale: string; fresh: string; staleNeed: number | null; freshNeed: number | null; end?: string; endH?: number; took?: number }> = [];
  // 22e9: each zombie's hurt and death as the client sees them, where it was from the bot (the first series' zombies all died
  // in 7 to 10 s with no defend: struck from above in the flight, the bot two blocks over them).
  const zlog: string[] = [];
  const zwhere = (e: { position?: Vec3 }): string => {
    if (!e.position || !bot.entity) return "?";
    const d = e.position.minus(bot.entity.position);
    return `dx ${r1(d.x)} dy ${r1(d.y)} dz ${r1(d.z)}`;
  };
  const onDead = (e: { name?: string; position?: Vec3 }): void => {
    if (e.name === "zombie" && e.position && bot.entity && e.position.distanceTo(bot.entity.position) <= 16) lastKill = Date.now();
    if (e.name === "zombie" && zlog.length < 30) zlog.push(`${at()} zombie dead at ${zwhere(e)}`);
  };
  const onEntHurt = (e: { name?: string; position?: Vec3 }): void => {
    if (e.name === "zombie" && zlog.length < 30) zlog.push(`${at()} zombie hurt at ${zwhere(e)}`);
  };
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  let lowest = bot.health;
  let hits = 0;
  let lastHit: number | null = null;
  let lastHealth = bot.health;
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health < lastHealth - 0.01) {
      hits += 1;
      lastHit = r1((Date.now() - t0) / 1000);
      if (lines.length < 60) lines.push(`${at()} hurt ${r1(lastHealth)} to ${r1(bot.health)}`);
    }
    lastHealth = bot.health;
  };
  const onStart = (d: { name: string; why: string }): void => {
    if (first === null) first = `${at()} ${d.name} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`;
    if (d.name === "defend" && bot.entity) {
      const known8 = knownHostiles(bot, 8).map((e) => `${e.name} ${e.distance}`).join(", ");
      const reads = bothReads();
      defends.push({ at: r1((Date.now() - t0) / 1000), h: r1(bot.health), known8, sinceKill: lastKill === null ? null : r1((Date.now() - lastKill) / 1000), ...reads });
      if (lines.length < 60) lines.push(`${at()} defend read: stale ${reads.stale}; fresh ${reads.fresh}`);
    }
    if (lines.length < 60) lines.push(`${at()} start ${d.name} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
  };
  const onEnd = (d: { name: string; outcome: string }): void => {
    const open = d.name === "defend" ? defends.find((x) => x.end === undefined) : undefined;
    if (open) {
      open.end = String(d.outcome).slice(0, 120);
      open.endH = r1(bot.health);
      open.took = r1((Date.now() - t0) / 1000 - open.at);
    }
    if (lines.length < 60) lines.push(`${at()} end ${d.name} h${r1(bot.health)}: ${String(d.outcome).slice(0, 300)}`);
  };
  bot.on("health", onHealth);
  bot.on("entityDead", onDead);
  bot.on("entityHurt", onEntHurt);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  // The fight-on read at the start and in the first seconds (why it holds or not).
  const readOn = (): void => {
    const r = fightOnNow(bot);
    if (lines.length < 60) lines.push(`${at()} fight on: ${r.on ? `on, need ${r.need}` : `off`}: ${r.why} (difficulty ${difficultyOf(bot) ?? "unknown"}, mineflayer's ${String(bot.game?.difficulty)})`);
  };
  readOn();
  // 22e9: both reads at the start (the stale credit's and the fresh's).
  const start = setup.killFirst ? { ...bothReads(), sinceKill: lastKill === null ? null : r1((Date.now() - lastKill) / 1000) } : null;
  arena.body.reflexes.start();
  let allDead: number | null = null;
  let reads = 0;
  try {
    while (Date.now() - t0 < CASE_MS && bot.health > 0) {
      await sleep(500);
      if (reads++ < 3) readOn();
      const out = await ow(`execute if entity @e[tag=${TAG},type=zombie]`).catch(() => "passed");
      if (!/passed/i.test(out)) {
        allDead = r1((Date.now() - t0) / 1000);
        await sleep(1500);
        break;
      }
    }
  } finally {
    arena.body.interrupt("the case's end");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("health", onHealth);
    bot.removeListener("entityDead", onDead);
    bot.removeListener("entityHurt", onEntHurt);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
  }
  const leftOut = await ow(`execute if entity @e[tag=${TAG},type=zombie]`).catch(() => "");
  const left = /passed/i.test(leftOut) ? Number(/(\d+)/.exec(leftOut)?.[1] ?? 0) : 0;
  const died = deaths > deaths0;
  const ways = [...new Set(lines.filter((l) => / start /.test(l)).map((l) => / start (\w+)/.exec(l)?.[1] ?? "?"))];
  const data = { died, lowest: r1(lowest), hits, lastHit, allDead, left, health: died ? 0 : r1(bot.health), ways, kit: setup.kit ?? "iron", start, first, defends, zlog, lines };
  console.log(`MEASURE ${TAG} ${arm} ${name} ${n} ${JSON.stringify(data)}`);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

for (const name of CASES) {
  for (let n = 1; n <= REPS; n++) {
    for (const arm of ARMS) {
      const s = SETUPS[name];
      test(`${name} ${arm} ${n}: ${s.zombies} zombie(s)${s.skeleton ? " and a skeleton" : ""} at hand${s.killFirst ? ", the first killed" : ""}, health ${s.health}, ${s.kit === "19c" ? "19c's kit" : "full iron"}, a fight under way`, { timeout: 180_000 }, async () => {
        await rep(name, arm, n);
      });
    }
  }
}
