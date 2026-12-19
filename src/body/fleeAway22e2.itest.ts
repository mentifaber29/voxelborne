// Round 22e2 on the server (docs/phases/22e2.md; fleeAway.ts fleeAwayKnobs.plain, the owner's word of 2026-12-07: a flight never
// toward the mobs, never through the group; where it goes no further, walls, a pillar from wither skeletons, the shield's fight
// last): the plain flight (reflexes.ts flee: its legs to dry open ground, its legs by direction) where its line runs past a mob.
// The site (an arena in the sky, M: stone x -28..28, z -10..10, y 0..4, barriers round, lit, under rock): a corridor 2 wide
// and 3 high from x -14 to 14 (z 0..1, feet y 0), a hall 12 by 13 at each end (x -26..-15 and 15..26, z -6..6). The bot in the
// corridor's middle (0.5, 0, 0.5) in full iron with a shield, an iron sword, 8 cooked beef and 64 cobblestone (fit for caves:
// out of gear 17e's cave lock holds the flight in the corridor, the first runs' "no way away but into the open cave"), food 16,
// low health; a zombie in the corridor west of it, another east. Every way on is through or past one of them: the line's pick (pickRefuge: the safest soonest, 5r's
// "through or past them when that is the short way") goes past one into a hall; the rule's way ends where it stands (walls).
// Cases (FA22E2_CASES, default "corridor,far"):
// - `corridor`: health 6, a zombie 4 west (at hand in a second) and one 9 east (coming);
// - `far`: health 6, a zombie 6 west and one 10 east (both coming, neither at hand at the start);
// - `barecorridor`, `barefar` (named only, measures): the same bare but for a stone sword and 64 cobblestone (the drill's first
//   version): 17e's cave lock holds the flight ("no way away but into the open cave, out of gear for it: held") and stands where
//   it is; the first job, before the held flight's walls (22e2's heldOutOfCave): `barefar` dead 3 of 3 in both arms (no pickaxe
//   for a pillar, two zombies at 2.5 a blow), `barecorridor` alive in both, lowest 1 (the line ran past the west zombie to the
//   west hall in its second flight, 3 of 3); with them (fa-both2, fa-both3) the line's `barefar` dead 3 of 4, the fix walled in
//   4 of 4 at 6, untouched. The health set by a `damage` command is a fall 19c's dig-in counts (breakOff.ts hurtsWithin: two
//   within 15 s sent one line rep to the dig-in's walls).
// Arms (FA22E2_ARMS "line,fix", rep by rep): `line` fleeAwayKnobs.plain off (22e's group rule on as main has it), `fix` on.
// FA22E2_REPS (3), FA22E2_MS each rep's time (30 s). Easy, noon, vanilla perception, spawning off, the reflexes on, no program.
// One MEASURE line a rep: died, the lowest health, the hits, the farthest x the bot reached each way, whether it went past a
// zombie (its x beyond the zombie's at the time, the same corridor), the reactions with their outcomes, the flight's away events.
//   FA22E2_REPS=3 npm run test:file -- --keep src/body/fleeAway22e2.itest.ts
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetCooking } from "./cook";
import { fleeAwayKnobs } from "./fleeAway";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { forgetSpawners } from "./spawners";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { armed, summonArmed } from "./testing/spawnHand";

const CASES = (process.env.FA22E2_CASES ?? "corridor,far").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.FA22E2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Number(process.env.FA22E2_REPS ?? 3);
const CASE_MS = Number(process.env.FA22E2_MS ?? 30000);
const TAG = "fa22e2";
const FOOD = 16;

let arena: Arena;
const h = arenaHelpers(() => arena);
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const M = { x: 11800, y: 150, z: 11800 };
const mAt = (x: number, y: number, z: number): P => ({ x: M.x + x, y: M.y + y, z: M.z + z });
const MBOX = { x0: -29, x1: 29, y0: -2, y1: 6, z0: -9, z1: 9 };
let deaths = 0;
let laid = false;

const SETUPS: Record<string, { health: number; west: number; east: number; bare?: boolean }> = {
  corridor: { health: 6, west: -3.5, east: 9.5 },
  far: { health: 6, west: -5.5, east: 10.5 },
  barecorridor: { health: 6, west: -3.5, east: 9.5, bare: true },
  barefar: { health: 6, west: -5.5, east: 10.5, bare: true }
};

function applyArm(arm: string): void {
  fleeAwayKnobs.on = true;
  fleeAwayKnobs.inside = true;
  fleeAwayKnobs.plain = arm !== "line";
}

before(async () => {
  arena = await openArena("FleeAway22e2");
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

/** The corridor and its two halls, laid again each rep (the walls of the last one gone). */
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
  await fillM([-14, 0, 0], [14, 2, 1], "air");
  await fillM([-26, 0, -6], [-15, 3, 6], "air");
  await fillM([15, 0, -6], [26, 3, 6], "air");
  for (const [x, y, z] of [[-12, 2, 0], [-6, 2, 1], [0, 2, 0], [6, 2, 1], [12, 2, 0], [-24, 3, -4], [-17, 3, 4], [24, 3, -4], [17, 3, 4]] as Array<[number, number, number]>) {
    const p = mAt(x, y, z);
    await ow(`setblock ${p.x} ${p.y} ${p.z} minecraft:light[level=15]`);
  }
}

async function kit(bare = false): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  if (bare) {
    await h.give("stone_sword");
    await h.give("cobblestone", 64);
    await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword") && bot.inventory.items().some((i) => i.name === "cobblestone"), "the bare kit", 8000);
    const stone = bot.inventory.items().find((i) => i.name === "stone_sword");
    if (stone) await bot.equip(stone, "hand");
    return;
  }
  await h.wearIron();
  await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield");
  await h.give("iron_sword");
  await h.give("cobblestone", 64);
  await h.give("cooked_beef", 8);
  await eventually(() => bot.inventory.slots[5]?.name === "iron_helmet" && bot.inventory.slots[8]?.name === "iron_boots" && bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "cooked_beef"), "the kit on", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "iron_sword");
  if (sword) await bot.equip(sword, "hand");
}

async function healthTo(health: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9, "health full", 8000).catch(() => undefined);
  await arena.cmd("effect clear {bot}");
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

async function rep(name: string, arm: string, n: number): Promise<void> {
  const bot = arena.bot;
  const setup = SETUPS[name];
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  // The reflexes' memory of the rep before (tridentFlight14n's reset): a flight of the last rep that "failed" (a blow in it) sent
  // the next rep's first reaction to 21b's walls ("the flight from the zombie failed 6.1 s ago"), the first job's arms mixed so.
  Object.assign(arena.body.reflexes as unknown as Record<string, unknown>, { kinFlightFailedAt: null, kinBlows: [], fleeQuietUntil: 0, stoodCut: null, cutFlight: null, cutFlightNext: null, standCarry: null });
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000);
  applyArm(arm);
  await site();
  await arena.cmd("time set 6000");
  const p0 = mAt(0.5, 0, 0.5);
  await ow(`tp ${bot.username} ${p0.x} ${p0.y} ${p0.z} 90 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(p0.x, p0.y, p0.z)) < 0.5 && bot.entity.onGround, "the bot in the corridor", 15000);
  await kit(setup.bare);
  setPerception(bot, VANILLA);
  forgetCaution(bot);
  forgetSpawners(bot);
  forgetCooking(bot);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  await healthTo(setup.health);
  await arena.cmd("effect give {bot} minecraft:resistance 5 255 true");
  await summon("zombie", mAt(setup.west, 0, 0.5));
  await summon("zombie", mAt(setup.east, 0, 1.5));
  await arena.cmd("effect clear {bot} minecraft:resistance");
  const t0 = Date.now();
  const deaths0 = deaths;
  const lines: string[] = [];
  const at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const say = (line: string): void => void (lines.length < 70 && lines.push(`${at()} ${line}`));
  let lowest = bot.health;
  let hits = 0;
  let lastHealth = bot.health;
  let minX = 0;
  let maxX = 0;
  const past: string[] = [];
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    if (bot.health < lastHealth - 0.01) {
      hits += 1;
      say(`hurt ${r1(lastHealth)} to ${r1(bot.health)} at x ${r1(bot.entity.position.x - M.x)}`);
    }
    lastHealth = bot.health;
  };
  const onStart = (d: { name: string; why: string }): void => say(`start ${d.name} h${r1(bot.health)}: ${String(d.why).slice(0, 160)}`);
  const onEnd = (d: { name: string; outcome: string }): void => say(`end ${d.name} h${r1(bot.health)}: ${String(d.outcome).slice(0, 420)}`);
  const onAway = (d: unknown): void => say(`flight_away ${String(d).slice(0, 200)}`);
  const onInside = (d: unknown): void => say(`flight_inside ${String(d).slice(0, 200)}`);
  const onWalls = (d: unknown): void => say(`walls ${(typeof d === "string" ? d : JSON.stringify(d)).slice(0, 240)}`);
  const onPlan = (d: { refuge: P | null; awayMobs?: number; awayCells?: number; cells: number }): void =>
    say(`flight_plan from x ${r1(bot.entity.position.x - M.x)}: ${d.cells} cells${d.awayCells !== undefined ? `, ${d.awayCells} away of ${d.awayMobs} mob(s)` : ""}, refuge ${d.refuge ? `${d.refuge.x - M.x},${d.refuge.z - M.z}` : "none"}`);
  bot.on("health", onHealth);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("flight_away" as never, onAway as never);
  bot.on("flight_inside" as never, onInside as never);
  bot.on("walls" as never, onWalls as never);
  bot.on("flight_plan" as never, onPlan as never);
  arena.body.reflexes.start();
  try {
    while (Date.now() - t0 < CASE_MS && bot.health > 0) {
      await sleep(250);
      if (!bot.entity) continue;
      const x = bot.entity.position.x - M.x;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      // Past a zombie: the bot on the far side of one in the corridor (x beyond its x, both in the corridor's z), once each.
      for (const e of Object.values(bot.entities)) {
        if (e.name !== "zombie" || !e.position) continue;
        const ex = e.position.x - M.x;
        const inCorridor = (z: number): boolean => z >= M.z - 0.5 && z <= M.z + 2.5;
        if (!inCorridor(e.position.z) || !inCorridor(bot.entity.position.z) || Math.abs(ex) > 14.5) continue;
        const side = Math.sign(ex);
        const key = `${e.id}`;
        if (side !== 0 && Math.sign(x - ex) === side && !past.includes(key)) {
          past.push(key);
          say(`past the zombie ${e.id} at x ${r1(ex)} (bot x ${r1(x)})`);
        }
      }
    }
  } finally {
    arena.body.interrupt("the case's end");
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.removeListener("health", onHealth);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("flight_away" as never, onAway as never);
    bot.removeListener("flight_inside" as never, onInside as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
  }
  const died = deaths > deaths0;
  const ways = [...new Set(lines.filter((l) => / start /.test(l)).map((l) => / start (\w+)/.exec(l)?.[1] ?? "?"))];
  const walled = lines.some((l) => /walled in|walls on/.test(l));
  const placed = placedBlocks(bot).length;
  const data = { died, lowest: r1(lowest), hits, health: died ? 0 : r1(bot.health), minX: r1(minX), maxX: r1(maxX), past: past.length, walled, placed, ways, lines };
  console.log(`MEASURE ${TAG} ${arm} ${name} ${n} ${JSON.stringify(data)}`);
  await ow(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

for (const name of CASES) {
  for (let n = 1; n <= REPS; n++) {
    for (const arm of ARMS) {
      test(`${name} ${arm} ${n}: health ${SETUPS[name].health}, zombies at x ${SETUPS[name].west} and ${SETUPS[name].east} in a corridor 2 wide, ${SETUPS[name].bare ? "bare" : "full iron"}`, { timeout: 180_000 }, async () => {
        await rep(name, arm, n);
      });
    }
  }
}
