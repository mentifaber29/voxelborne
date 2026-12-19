// Round held1 on the server (docs/phases/held1.md): the open flight held by 17e's cave lock while a shooter shoots the bot
// (heldShooter.ts). HELD1_CASES names the cases (a comma list), HELD1_ARMS the arms ("line,fix", the order alternating rep by
// rep), HELD1_REPS the reps an arm:
//   review, review-sword  the coordinator's review of zone1 (zone1.itest.ts site17a, its rep 2: the south start): on the tests'
//            seed 17a's outpost (the fixture 17a-z17b-s2-outpost laid in place), its spawning emulated (a pillager with a
//            crossbow every HELD1_SPAWN_S (15) s on the ground in the structure's box while fewer than 6 are known within 80 of
//            the tower), the bot started at the south start (71.5, 14152.5) 32 off the tower facing north, the morning, vanilla
//            perception, easy; zone1's switches on (main's). The model's rhythm of a whole run's first minutes: HELD1_IDLE_S (60)
//            standing, then mc.collect("*_log", 24, {maxDistance: 40}) after each cut (3 s a turn), to HELD1_REP_S (180) or a
//            death. `review` with the empty inventory (the review's), `review-sword` with a stone sword and 16 cobblestone.
//   treetop  the review's hold itself: the same place, the bot on the birch's top where it was held (feet y 82 on its leaves at
//            (116, 81, 14189)), the empty inventory, one pillager with a crossbow on the ground 7.3 off at (109.7, 78, 14185.4),
//            no other spawning; the reflexes alone (no program), HELD1_TREE_S (60) s or a death. The outpost's zone known as in
//            the review (out of it by 11 s, the pillagers come out after the bot): four pillagers' first sightings noted at the
//            tower (outpost.ts noteSighting, MANY_AT_ONCE), the summoned one's among them, so the zone is the tower's (radius 64,
//            the tree 81.8 off its middle) and not one round the pillager at the tree (zone1's first days' rule would make one).
//   ledge    a skeleton shooting at the bot held at 17e's drill place (caveFlight17e.itest.ts, the fixture 17e-z17d-s5-stair):
//            the cave mouth's ledge (-7890.2, 48, 13580.5) facing east, 17e2's `noblocks` kit (the run's kit with no block a
//            pillar takes and no weapon: the flight from a mob in sight is the no-weapon one), full health and food, the night
//            (16300), spawning off; a skeleton (its bow) in the cave below where z17d-s5's zombie stood (-7885.2, 45, 13579.2);
//            the reflexes alone, no trail known (17e's `notrail`), HELD1_LEDGE_S (30) s or a death.
// Arms: "line" heldShooterKnobs.sight off (HELD1=off), "fix" on.
// One MEASURE line a rep: died, the lowest health, the arrows (all, and those taken while held), the holds (the flights whose
// words end "held": how many; the seconds held, from a held flight's start until the bot is HELD_WITHIN (2) off where it began,
// their union; of those the seconds a walking shooter saw the bot within its reach, climbRule.ts shooterSeeing), how each hold
// ended (the bot off the place by which reaction, or dead, or the rep's end), held1's words (the fix's), the reactions.
//   npm run test:file -- --keep src/body/held1.itest.ts   (HELD1_CASES=treetop,ledge HELD1_REPS=6 ...)
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { DAMAGE_TYPES } from "../eval/hits";
import { forgetBastions } from "./bastion";
import { WALKING_SHOOTERS, forgetCaution } from "./caution";
import { forgetCave, forgetCaveCues } from "./caves";
import { HELD_WITHIN } from "./caveFlight";
import { shooterSeeing } from "./climbRule";
import { heldShooterKnobs } from "./heldShooter";
import { stopNavigation } from "./nav";
import { forgetOutposts, noteSighting } from "./outpost";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { laySite, patchSite, readSite } from "./testing/siteFixture";
import { withCells } from "./testing/stair16o";
import { summonArmed } from "./testing/spawnHand";
import { walledCells } from "./breakOff";

const CASES = (process.env.HELD1_CASES ?? "treetop").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.HELD1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.HELD1_REPS ?? 1));
const IDLE_S = Number(process.env.HELD1_IDLE_S ?? 60);
const REP_S = Number(process.env.HELD1_REP_S ?? 180);
const TREE_S = Number(process.env.HELD1_TREE_S ?? 60);
const LEDGE_S = Number(process.env.HELD1_LEDGE_S ?? 30);
const SPAWN_S = Number(process.env.HELD1_SPAWN_S ?? 15);
const SPAWN_CAP = 6;
const TAG = "held1";
const COLLECT = `await mc.collect("*_log", 24, { maxDistance: 40 });\nreturn mc.inventory();`;
const r1 = (v: number): number => Math.round(v * 10) / 10;

function setArm(arm: string): void {
  if (arm !== "line" && arm !== "fix") throw new Error(`no arm ${arm}`);
  heldShooterKnobs.sight = arm === "fix";
}

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const damages: Array<{ t: number; type: string; cause: number }> = [];
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);

before(async () => {
  arena = await openArena("Held1Bot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  const client = (arena.bot as unknown as { _client: { on(e: string, f: (p: Record<string, unknown>) => void): void } })._client;
  client.on("damage_event", (p) => {
    if (p.entityId !== arena.bot.entity?.id) return;
    damages.push({ t: Date.now(), type: DAMAGE_TYPES[p.sourceTypeId as number] ?? String(p.sourceTypeId), cause: Number(p.sourceCauseId ?? 0) - 1 });
  });
  await arena.cmd("difficulty easy");
  setPerception(arena.bot, VANILLA);
});

after(async () => {
  setArm("fix");
  arena?.body.reflexes.stop();
  if (arena) setPerception(arena.bot, OPEN);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("time set 1000").catch(() => undefined);
  await ow(`forceload remove ${K17.x0} ${K17.z0} ${K17.x1} ${K17.z1}`).catch(() => undefined);
  await ow(`forceload remove ${KE.x0} ${KE.z0} ${KE.x1} ${KE.z1}`).catch(() => undefined);
  await arena?.cmd("tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1500);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.interrupt("the case's end");
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
}

async function toPlace(p: { x: number; y: number; z: number }, yaw = 0): Promise<void> {
  await ow(`tp ${arena.bot.username} ${p.x} ${p.y} ${p.z} ${yaw} 0`);
  await eventually(() => Math.abs(arena.bot.entity.position.x - p.x) < 1 && Math.abs(arena.bot.entity.position.z - p.z) < 1, "at the place", 30000);
}

async function boxLoaded(K: SiteFixture["kept"]): Promise<void> {
  await eventually(() => [[K.x0, K.z0], [K.x1, K.z0], [K.x0, K.z1], [K.x1, K.z1], [(K.x0 + K.x1) >> 1, (K.z0 + K.z1) >> 1]].every(([x, z]) => !!arena.bot.blockAt(new Vec3(x, K.y0, z)) && !!arena.bot.blockAt(new Vec3(x, K.y1, z))), "the place's chunks at the client", 120000);
}

async function freshPlayer(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.inventory.items().length === 0 && bot.health >= 19.9, "an empty inventory, full health", 10000);
}

// ---- 17a's place (the review, the tree's top) ----------------------------------------------------------------------------

const SITE17A = readSite("17a-z17b-s2-outpost");
const K17 = SITE17A.kept;
const TOWER = { x: 71.5, z: 14120.5 };
const SPAWN_BOX = { x0: 48, x1: 95, z0: 14097, z1: 14144 };
const SOUTH = { x: 71.5, z: 14152.5, yaw: 180 };
/** The review's hold A: the bot at (116.2, 82, 14188.7) on the birch's leaves at (116, 81, 14189). */
const TREETOP = { x: 116.5, y: 82, z: 14189.5 };
/** A pillager 7.3 off the hold on the ground, seeing the bot there (heldShooter.test.ts: the fixture's rays). */
const TREE_PILLAGER = { x: 109.7, y: 78, z: 14185.4 };
const MOBS = ["pillager", "zombie", "skeleton", "spider", "creeper", "witch", "enderman", "zombie_villager", "husk", "stray", "drowned", "slime", "item", "arrow"];

async function sweep17a(): Promise<void> {
  for (const m of MOBS) await ow(`kill @e[type=minecraft:${m},x=${TOWER.x},y=80,z=${TOWER.z},distance=..200]`).catch(() => undefined);
}

async function prepare17a(): Promise<void> {
  await ow(`forceload add ${K17.x0} ${K17.z0} ${K17.x1} ${K17.z1}`);
  await arena.cmd("effect give {bot} minecraft:slow_falling 60 0 true");
  await arena.cmd("effect give {bot} minecraft:resistance 60 4 true");
  await toPlace({ x: 108.5, y: 100, z: 14150.5 });
  await boxLoaded(K17);
  await sleep(1000);
  const set = await patchSite(ow, SITE17A, (q) => arena.bot.blockAt(q), 3, 1500);
  if (set.some((n) => n > 0)) console.log(`held1: 17a's place patched, ${set.join("+")} cells`);
}

/** The ground's top at a column as the client has it (not a tree's). */
function groundAt(x: number, z: number): number {
  for (let y = 130; y > 40; y--) {
    const b = arena.bot.blockAt(new Vec3(Math.floor(x), y, Math.floor(z)));
    if (b && b.boundingBox === "block" && !/leaves|_log$/.test(b.name)) return y + 1;
  }
  return 70;
}

// ---- 17e's place (the ledge) ---------------------------------------------------------------------------------------------

const SITE17E = readSite("17e-z17d-s5-stair");
/** caveFlight17e.itest.ts: the place as the flight met it, the flight's one tower block out. */
const LEDGE_SITE: SiteFixture = withCells(SITE17E, [{ x: -7891, y: 48, z: 13580, state: "minecraft:air" }]);
const KE = SITE17E.kept;
const AREA_E = `x=${KE.x0 - 16},y=${KE.y0 - 8},z=${KE.z0 - 16},dx=${KE.x1 - KE.x0 + 32},dy=${KE.y1 - KE.y0 + 24},dz=${KE.z1 - KE.z0 + 32}`;
const LEDGE = { x: -7890.2, y: 48, z: 13580.5 };
const LEDGE_YAW = -94.2;
const SKELETON_AT = { x: -7885.2, y: 45, z: 13579.2 };
/** 17e2's `noblocks`: every block a pillar takes, the swords, and what makes a sword. */
const NO_BLOCKS_OUT = ["cobblestone", "andesite", "diorite", "stone_sword", "wooden_sword", "oak_planks", "oak_log", "stick"];
let ledgeLaid = false;

function worn(item: string, left: number, max: number): string {
  return `minecraft:${item}[minecraft:damage=${max - left}]`;
}

async function prepareLedge(): Promise<void> {
  const bot = arena.bot;
  await ow(`forceload add ${KE.x0} ${KE.z0} ${KE.x1} ${KE.z1}`);
  await arena.cmd("effect give {bot} minecraft:resistance 120 255 true");
  await ow(`tp {bot} -7886.5 ${KE.y1 + 25} 13560.5 0 0`);
  await eventually(() => bot.game?.dimension?.includes("overworld") === true && bot.blockAt(new Vec3(KE.x0, KE.y0, KE.z0)) !== null && bot.blockAt(new Vec3(KE.x1, KE.y1, KE.z1)) !== null, "the box seen", 120000);
  if (!ledgeLaid) {
    await laySite(ow, LEDGE_SITE);
    ledgeLaid = true;
    await sleep(2500);
  }
  await ow(`kill @e[type=!minecraft:player,${AREA_E}]`);
  await patchSite(ow, LEDGE_SITE, (p) => bot.blockAt(p));
  await ow(`kill @e[type=!minecraft:player,${AREA_E}]`);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
}

/** z17d-s5's kit (caveFlight17e.itest.ts atStart) less NO_BLOCKS_OUT, at the ledge, full health and food. */
async function ledgeKit(): Promise<void> {
  const bot = arena.bot;
  await ow(`tp {bot} ${LEDGE.x} ${LEDGE.y} ${LEDGE.z} ${LEDGE_YAW} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - LEDGE.x) < 0.1 && Math.abs(bot.entity.position.z - LEDGE.z) < 0.1, "at the start", 10000);
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await h.give("crafting_table", 1);
  await h.give("oak_door", 2);
  await h.give("rabbit_hide", 2);
  await arena.cmd(`give {bot} ${worn("stone_pickaxe", 27, 131)}`);
  const rest: Array<[string, number]> = [
    ["terracotta", 54], ["sand", 53], ["sandstone", 44], ["orange_terracotta", 27], ["gravel", 21], ["light_gray_terracotta", 17],
    ["red_sand", 9], ["white_terracotta", 8], ["brown_terracotta", 4], ["flint", 3], ["yellow_terracotta", 3], ["coal", 2],
    ["rabbit_foot", 2], ["bow", 1], ["red_terracotta", 1]
  ];
  for (const [item, n] of rest) await h.give(item, n);
  await arena.cmd(`give {bot} ${worn("wooden_pickaxe", 36, 59)}`);
  await eventually(() => bot.inventory.items().some((i) => i.name === "wooden_pickaxe"), "the kit", 8000);
  if (bot.inventory.items().some((i) => NO_BLOCKS_OUT.includes(i.name))) throw new Error("the kit has a block for a pillar or a weapon");
  if (bot.quickBarSlot === 5) bot.setQuickBarSlot(4);
  bot.setQuickBarSlot(5);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9 && bot.food >= 20, "health and food full", 8000).catch(() => undefined);
  forgetCaution(bot);
  forgetCave(bot);
  forgetCaveCues(bot);
  await ow(`tp {bot} ${LEDGE.x} ${LEDGE.y} ${LEDGE.z} ${LEDGE_YAW} 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - LEDGE.x) < 0.1, "back at the start", 5000);
  await sleep(300);
}

// ---- the measure ---------------------------------------------------------------------------------------------------------

interface Sample {
  t: number;
  p: Vec3;
  seen: boolean;
}

interface Measure {
  t0: number;
  lines: string[];
  stop(): Record<string, unknown>;
}

/** The rep's watch: the reactions, the hurts, the samples (every 250 ms: where, a walking shooter's sight); `stop` the summary. */
function measure(): Measure {
  const bot = arena.bot;
  const t0 = Date.now();
  const deaths0 = deaths;
  const damages0 = damages.length;
  const sec = (t = Date.now()): number => r1((t - t0) / 1000);
  const where = (): string => (bot.entity?.position ? `(${r1(bot.entity.position.x)},${r1(bot.entity.position.y)},${r1(bot.entity.position.z)})` : "?");
  const lines: string[] = [];
  const samples: Sample[] = [];
  const starts: Array<{ name: string; t: number; p: Vec3 }> = [];
  const held: Array<{ t: number; p: Vec3; end: number; words: string }> = [];
  const fix: string[] = [];
  let minHealth = bot.health;
  let lastHealth = bot.health;
  let deathAt: number | null = null;
  const offs: Array<() => void> = [];
  const on = <T>(event: string, f: (d: T) => void): void => {
    bot.on(event as never, f as never);
    offs.push(() => bot.removeListener(event as never, f as never));
  };
  on<{ name: string; why: string }>("reaction_start", (d) => {
    starts.push({ name: d.name, t: Date.now(), p: bot.entity.position.clone() });
    lines.push(`${sec()} start ${d.name} ${where()} h${r1(bot.health)}: ${String(d.why).slice(0, 200)}`);
  });
  on<{ name: string; outcome: string }>("reaction_end", (d) => {
    const outcome = String(d.outcome);
    lines.push(`${sec()} end ${d.name} ${where()} h${r1(bot.health)}: ${outcome.slice(0, 500)}`);
    const start = [...starts].reverse().find((s) => s.name === d.name);
    const m = /no way away but into the open cave, out of gear for it: held(.*)$/.exec(outcome);
    if (start && m) held.push({ t: start.t, p: start.p, end: Date.now(), words: m[1].slice(0, 300) });
    const f = /in the fire of [^;]*(; [^;]*)?/.exec(outcome);
    if (f) fix.push(`${sec()} ${f[0].slice(0, 300)}`);
  });
  on<{ leg: number; spot: { x: number; y: number; z: number } | null; cells: number; allowed: number }>("held_fire", (d) => void lines.push(`${sec()} held_fire leg ${d.leg} at ${where()}: ${d.cells} cells (${d.allowed} allowed), spot ${d.spot ? `${d.spot.x},${d.spot.y},${d.spot.z}` : "none"}`));
  on<{ cells: number; refuge: { x: number; y: number; z: number } | null }>("flight_plan", (d) => {
    if (!d.refuge) lines.push(`${sec()} flight_plan at ${where()}: ${d.cells} cells, refuge none`);
  });
  on<unknown>("health", () => {
    if (bot.health > 0) minHealth = Math.min(minHealth, bot.health);
    if (bot.health < lastHealth - 0.01) {
      const d = damages.length > damages0 ? damages[damages.length - 1] : null;
      const by = d && Date.now() - d.t < 300 ? `${d.type}${bot.entities[d.cause]?.name ? ` by ${bot.entities[d.cause].name}` : ""}` : "?";
      lines.push(`${sec()} hurt ${r1(lastHealth)} to ${r1(bot.health)} (${by}) at ${where()}`);
    }
    lastHealth = bot.health;
  });
  on<unknown>("death", () => {
    deathAt ??= Date.now();
  });
  const sample = setInterval(() => {
    if (!bot.entity?.position || bot.health <= 0) return;
    samples.push({ t: Date.now(), p: bot.entity.position.clone(), seen: shooterSeeing(bot, (n) => WALKING_SHOOTERS.has(n)) !== null });
  }, 250);
  return {
    t0,
    lines,
    stop: () => {
      clearInterval(sample);
      for (const off of offs) off();
      const tEnd = Date.now();
      // Each hold: from its flight's start until the bot is HELD_WITHIN off where it began (a death, the rep's end).
      const periods = held.map((h0) => {
        const off = samples.find((s) => s.t >= h0.t && s.p.distanceTo(h0.p) >= HELD_WITHIN);
        const until = Math.min(off?.t ?? tEnd, deathAt ?? tEnd);
        // What took it off: the reaction running then (or the program).
        const by = off ? ([...starts].reverse().find((s) => s.t <= off.t)?.name ?? "program") : null;
        const how = off && (deathAt === null || off.t < deathAt) ? `off by ${by} at ${sec(off.t)} s` : deathAt !== null ? `dead at ${sec(deathAt)} s` : "the rep's end";
        return { from: h0.t, until, how, words: h0.words };
      });
      // Their union.
      const sorted = periods.map((p) => [p.from, p.until] as [number, number]).sort((a, b) => a[0] - b[0]);
      const union: Array<[number, number]> = [];
      for (const [a, b] of sorted) {
        const last = union[union.length - 1];
        if (last && a <= last[1] + 300) last[1] = Math.max(last[1], b);
        else union.push([a, b]);
      }
      const inUnion = (t: number): boolean => union.some(([a, b]) => t >= a && t <= b);
      const heldS = union.reduce((n, [a, b]) => n + (b - a) / 1000, 0);
      const heldSightS = samples.filter((s) => s.seen && inUnion(s.t)).length * 0.25;
      const mine = damages.slice(damages0);
      const arrows = mine.filter((d) => d.type === "arrow");
      // Each stretch of holds, how it ended (its last hold's).
      const ends = union.map(([a, b]) => {
        const last = periods.filter((p) => p.from >= a && p.from <= b).at(-1);
        return `${sec(a)}-${sec(b)} s: ${last?.how ?? "?"}`;
      });
      return {
        died: deaths > deaths0,
        minHealth: r1(minHealth),
        arrows: arrows.length,
        arrowsHeld: arrows.filter((d) => inUnion(d.t)).length,
        holds: held.length,
        heldS: r1(heldS),
        heldSightS: r1(heldSightS),
        ends,
        holdWords: [...new Set(held.map((h0) => h0.words.slice(0, 160)))].slice(0, 6),
        fix,
        end: where()
      };
    }
  };
}

// ---- the cases -----------------------------------------------------------------------------------------------------------

async function reviewCase(arm: string, rep: number, sword: boolean): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setArm(arm);
  await arena.cmd("weather clear");
  await arena.cmd("gamerule spawn_mobs true");
  await prepare17a();
  await sweep17a();
  await freshPlayer();
  if (sword) {
    await arena.cmd("give {bot} minecraft:stone_sword 1");
    await h.give("cobblestone", 16);
    await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword") && bot.inventory.items().some((i) => i.name === "cobblestone"), "the sword and the cobblestone", 8000);
  }
  await arena.cmd("time set 300");
  await toPlace({ x: SOUTH.x, y: groundAt(SOUTH.x, SOUTH.z), z: SOUTH.z }, SOUTH.yaw);
  await sweep17a();
  forgetOutposts(bot);
  forgetBastions(bot);
  forgetCaution(bot);
  await sleep(500);
  const m = measure();
  arena.body.reflexes.start();
  let spawned = 0;
  const spawner = setInterval(() => {
    const near = (Object.values(bot.entities) as Entity[]).filter((e) => e.name === "pillager" && e.position && Math.hypot(e.position.x - TOWER.x, e.position.z - TOWER.z) <= 80).length;
    if (near >= SPAWN_CAP) return;
    for (let tries = 0; tries < 8; tries++) {
      const x = SPAWN_BOX.x0 + Math.floor(Math.random() * (SPAWN_BOX.x1 - SPAWN_BOX.x0 + 1));
      const z = SPAWN_BOX.z0 + Math.floor(Math.random() * (SPAWN_BOX.z1 - SPAWN_BOX.z0 + 1));
      let y: number | null = null;
      for (let yy = 110; yy > 40; yy--) {
        const at = bot.blockAt(new Vec3(x, yy, z));
        if (!at) break;
        if (at.boundingBox !== "block" || /leaves|log|fence|banner/.test(at.name)) continue;
        const free = [1, 2].every((dy) => bot.blockAt(new Vec3(x, yy + dy, z))?.boundingBox === "empty");
        y = free ? yy + 1 : null;
        break;
      }
      if (y === null) continue;
      spawned += 1;
      const n = spawned;
      void summonArmed(ow, `summon minecraft:pillager ${x + 0.5} ${y} ${z + 0.5} {PersistenceRequired:1b}`)
        .then(() => void m.lines.push(`${r1((Date.now() - m.t0) / 1000)} spawn ${n}: a pillager at (${x},${y},${z})`))
        .catch((e: unknown) => void m.lines.push(`spawn failed: ${String(e).slice(0, 120)}`));
      return;
    }
  }, SPAWN_S * 1000);
  const deaths0 = deaths;
  const programs: string[] = [];
  let summary: Record<string, unknown> = {};
  try {
    while (Date.now() - m.t0 < IDLE_S * 1000 && bot.health > 0 && deaths === deaths0) await sleep(200);
    while (Date.now() - m.t0 < REP_S * 1000 && bot.health > 0 && deaths === deaths0) {
      const left = REP_S * 1000 - (Date.now() - m.t0);
      const r = await arena.body.runProgram(COLLECT, { timeoutMs: Math.max(5000, Math.min(left, 120_000)), standstill: false });
      programs.push(`${r1((Date.now() - m.t0) / 1000)} ${r.status}${r.error ? `: ${String(r.error.message).slice(0, 120)}` : ""}`);
      await sleep(3000);
    }
  } finally {
    clearInterval(spawner);
    await quiet();
    summary = m.stop();
  }
  console.log(`MEASURE ${TAG} ${sword ? "review-sword" : "review"} ${arm} ${rep} ${JSON.stringify({ ...summary, programs, lines: m.lines })}`);
  await sweep17a();
}

async function treetopCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setArm(arm);
  await arena.cmd("weather clear");
  await arena.cmd("gamerule spawn_mobs false");
  await prepare17a();
  await sweep17a();
  await freshPlayer();
  await arena.cmd("time set 1000");
  await toPlace(TREETOP, 90);
  await eventually(() => bot.entity.onGround && bot.entity.position.y > 81.9, "on the tree's top", 10000);
  await sweep17a();
  forgetOutposts(bot);
  forgetBastions(bot);
  forgetCaution(bot);
  await sleep(300);
  const out = await summonArmed(ow, `summon minecraft:pillager ${TREE_PILLAGER.x} ${TREE_PILLAGER.y} ${TREE_PILLAGER.z} {PersistenceRequired:1b,Tags:["${TAG}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  // The review's zone: the tower's, the pillager first seen there (it came out after the bot).
  let pid: number | null = null;
  await eventually(() => {
    const e = (Object.values(bot.entities) as Entity[]).find((x) => x.name === "pillager" && x.position && x.position.distanceTo(new Vec3(TREE_PILLAGER.x, TREE_PILLAGER.y, TREE_PILLAGER.z)) < 4);
    pid = e?.id ?? null;
    return pid !== null;
  }, "the pillager at the client", 10000);
  const seenAt = Date.now() - 60_000;
  for (const id of [-1, -2, -3, pid as unknown as number]) noteSighting(bot, { id, x: TOWER.x + (id < 0 ? id : 0), y: 75, z: TOWER.z, at: seenAt, day: 0 });
  const m = measure();
  arena.body.reflexes.start();
  const deaths0 = deaths;
  let summary: Record<string, unknown> = {};
  try {
    while (Date.now() - m.t0 < TREE_S * 1000 && bot.health > 0 && deaths === deaths0) await sleep(200);
  } finally {
    await quiet();
    summary = m.stop();
  }
  console.log(`MEASURE ${TAG} treetop ${arm} ${rep} ${JSON.stringify({ ...summary, lines: m.lines })}`);
  await sweep17a();
}

async function ledgeCase(arm: string, rep: number): Promise<void> {
  const bot = arena.bot;
  await quiet();
  setArm(arm);
  await arena.cmd("gamerule spawn_mobs false");
  await arena.cmd("time set 16300");
  await prepareLedge();
  await ledgeKit();
  await ow(`kill @e[type=!minecraft:player,${AREA_E}]`).catch(() => undefined);
  arena.body.reflexes.start();
  // 17e's notrail: no way back known (the reflexes' start forgets the trail before).
  (arena.body.reflexes as unknown as { trail: unknown[] }).trail = [];
  const out = await summonArmed(ow, `summon minecraft:skeleton ${SKELETON_AT.x} ${SKELETON_AT.y} ${SKELETON_AT.z} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${TAG}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  const m = measure();
  const deaths0 = deaths;
  let summary: Record<string, unknown> = {};
  try {
    while (Date.now() - m.t0 < LEDGE_S * 1000 && bot.health > 0 && deaths === deaths0) await sleep(100);
  } finally {
    await quiet();
    summary = m.stop();
  }
  console.log(`MEASURE ${TAG} ledge ${arm} ${rep} ${JSON.stringify({ ...summary, lines: m.lines })}`);
  await ow(`kill @e[type=!minecraft:player,${AREA_E}]`).catch(() => undefined);
}

for (const name of ["treetop", "ledge", "review", "review-sword"]) {
  if (!CASES.includes(name)) continue;
  for (let rep = 1; rep <= REPS; rep++) {
    for (const [i, arm0] of ARMS.entries()) {
      const arm = rep % 2 === 0 ? ARMS[ARMS.length - 1 - i] : arm0;
      const limit = name === "treetop" ? TREE_S : name === "ledge" ? LEDGE_S : REP_S;
      test(`held1: ${name} ${arm} rep ${rep}`, { timeout: (limit + 240) * 1000 }, async () => {
        if (name === "treetop") await treetopCase(arm, rep);
        else if (name === "ledge") await ledgeCase(arm, rep);
        else await reviewCase(arm, rep, name === "review-sword");
      });
    }
  }
}
