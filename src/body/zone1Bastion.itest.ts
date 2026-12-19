// Round zone1 on the server (docs/phases/zone1.md): the bot arriving through a nether portal inside a bastion's zone, the line
// (zoneLeaveKnobs off: nothing walks it out, the zone's other rules hold) against the fix (leave_bastion, bastion.ts).
// The place is 14e's z13o-s4 bastion (fixture 14e-z13o-s4-bastion, laid in place by its differences as 14e's drill lays it):
// the arrival portal built at the run's first look at the bastion, (-366, 69, -1033), 44 from its middle (-381, -992), from where
// the run's eyes saw 24 to 40 of its bricks 26 to 37 off (14e's record). Its plane runs north-south (axis z): the step out
// (portal.ts stepOutCell, the nearest free cell in its order) is to the west, toward the bastion. Along x (the drill's first
// two reps, 2026-12-08) the step out was to the north and the frame stood between the eyes and the bastion: no zone in the
// line's 150 s, the fix's at 131 s from elsewhere. The trip is real: mc.enterPortal (Body.runProgram, the
// api's binding: the trip, noteNetherArrival, secureArrival, the step out) from a sky platform in the overworld at
// (-2928, 200, -8264), whose portal links to the Nether's at x / 8, z / 8 (the Nether's search: 16 round). Natural spawning off;
// the brute that killed z13o-s4's bot at its home (-394, 74, -1019) (its home memory, as 14e), two piglins at two of the other
// brutes' homes (a golden sword, a crossbow); easy; vanilla perception. The kit is 15a's (the iron set and a shield, 8 rods and
// 11 pearls, the gate's iron) with a golden helmet worn. After the arrival: ZONE1B_TURN_S (20) with no program (the model's turn),
// then z13o-s4's own call, mc.pearlHunt({ pearls: 14, minutes: 8 }), again 2 s after each cut, to ZONE1B_MS (150 s after the
// arrival) or a death.
// One MEASURE line a rep: the arm, when the zone was known (s after the arrival), its middle and radius, the leaves, when the bot
// was out of every bastion zone (outAt), the seconds in one, the brute's meetings (within 8; an episode ends past 12) and hits,
// the nearest it came, the piglins' blows, the lowest health, a death, the reactions.
// ZONE1B_BACK=1: one rep of the fix that, once out, walks back to the portal by mc.goTo (14r: a walk to the visit's portal is a
// meant one), stands there 20 s (no leave_bastion is asserted) and goes through it (mc.enterPortal) to the overworld.
// Env: ZONE1B_REPS (pairs, default 4), ZONE1B_ARMS (default "line,fix", alternating which comes first), ZONE1B_LOG (a log).
// Run (the tests' seed): npm run test:file -- --keep src/body/zone1Bastion.itest.ts
import fs from "node:fs";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { normalizeDimension } from "../core/worldState";
import { bastionZones, forgetBastions, zoneAt, type BastionZone } from "./bastion";
import { forgetCaution } from "./caution";
import { resetEndermanWatch } from "./endermen";
import { forgetSearch } from "./fortressSearch";
import { stopNavigation } from "./nav";
import { forgetNetherGold } from "./netherGold";
import { zoneLeaveKnobs } from "./outpost";
import { forgetPearlHunt } from "./pearlHunt";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";
import { netherPortalOf, resetWarpedForest } from "./warpedForest";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;
const REPS = Math.max(1, Number(process.env.ZONE1B_REPS ?? 4));
const ARMS = (process.env.ZONE1B_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const TURN_S = Number(process.env.ZONE1B_TURN_S ?? 20);
const REP_MS = Number(process.env.ZONE1B_MS ?? 150_000);
const BACK = process.env.ZONE1B_BACK === "1";
const LOG = process.env.ZONE1B_LOG ?? "";
const TAG = "z1b";
const SITE = "14e-z13o-s4-bastion";
const MIDDLE = { x: -381, z: -992 };
const BRUTE_HOME = { x: -394, y: 74, z: -1019 };
const PIGLIN_HOMES: Array<{ p: P; hand: string }> = [
  { p: { x: -393, y: 74, z: -1014 }, hand: "golden_sword" },
  { p: { x: -396, y: 81, z: -980 }, hand: "crossbow" }
];
/** The Nether's portal: along z at x -366, the opening z -1033..-1032, y 69..71 (the frame z -1034..-1031, y 68..72). */
const N = { x: -366, y: 69, z: -1033 };
/**
 * The walk back's goal: a cell west of it (the step out's side), 2 off its opening so that a goTo's range of 1 does not end in
 * the portal (the walk ended in it once, and the bot was carried to the overworld while it stood there).
 */
const FRONT = { x: N.x - 2, y: N.y, z: N.z };
/** The overworld's portal: the opening x O.x..O.x + 1 at z O.z (O / 8: the Nether's portal). */
const O = { x: N.x * 8, y: 201, z: N.z * 8 };
const O_AREA = `x=${O.x - 8},y=${O.y - 4},z=${O.z - 8},dx=16,dy=16,dz=16`;

let arena: Arena;
let deaths = 0;
const knobsWere = { ...zoneLeaveKnobs };
const inNether = (c: string): Promise<string> => arena.cmd(`execute in minecraft:the_nether run ${c}`);
const inOver = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};

async function fillWith(run: (c: string) => Promise<string>, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, block: string): Promise<void> {
  let reply = "";
  for (let attempt = 0; attempt < 100; attempt++) {
    reply = await run(`fill ${x0} ${y0} ${z0} ${x1} ${y1} ${z1} minecraft:${block}`);
    if (/^Successfully filled|^No blocks were filled/.test(reply)) return;
    await sleep(100);
  }
  throw new Error(`fill answered "${reply}"`);
}

before(async () => {
  arena = await openArena("Zone1Bast");
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) fs.writeFileSync(LOG, "");
  // The overworld's platform and portal (barriers round it).
  await inOver(`forceload add ${O.x - 6} ${O.z - 6} ${O.x + 6} ${O.z + 6}`);
  await fillWith(inOver, O.x - 6, O.y - 2, O.z - 6, O.x + 7, O.y + 7, O.z + 6, "barrier");
  await fillWith(inOver, O.x - 5, O.y, O.z - 5, O.x + 6, O.y + 6, O.z + 5, "air");
  await fillWith(inOver, O.x - 5, O.y - 1, O.z - 5, O.x + 6, O.y - 1, O.z + 5, "stone");
  await fillWith(inOver, O.x - 1, O.y - 1, O.z, O.x + 2, O.y + 3, O.z, "obsidian");
  await fillWith(inOver, O.x, O.y, O.z, O.x + 1, O.y + 2, O.z, "nether_portal[axis=x]");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(zoneLeaveKnobs, knobsWere);
  if (arena) setPerception(arena.bot, OPEN);
  await inNether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await unloadSite(inNether, readSite(SITE)).catch(() => undefined);
  await inOver(`forceload remove ${O.x - 6} ${O.z - 6} ${O.x + 6} ${O.z + 6}`).catch(() => undefined);
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

// ---- the place: 14e's lay (bastion14e.itest.ts layDiff, laySite), the fixture's differences in runs of fills ----

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);

async function layDiff(site: SiteFixture): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    let run: { x0: number; x1: number; state: string } | null = null;
    const flush = (): void => {
      if (!run) return;
      const cmd = run.x0 === run.x1 ? `setblock ${run.x0} ${y} ${z} ${run.state}` : `fill ${run.x0} ${y} ${z} ${run.x1} ${y} ${z} ${run.state}`;
      (liquidOf(run.state) ? liquids : solids).push(cmd);
      run = null;
    };
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : want === have || (want === "minecraft:air" && have === "minecraft:cave_air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (run && run.state === want && run.x1 === x - 1) run.x1 = x;
        else {
          flush();
          run = { x0: x, x1: x, state: want };
        }
      }
    }
    flush();
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await inNether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

async function clearSite(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await inNether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}]`).catch(() => undefined);
}

/** The site laid (the bot on the Nether's roof over it meanwhile), then the arrival portal built in it. */
async function laySite(site: SiteFixture): Promise<string> {
  const bot = arena.bot;
  const K = site.kept;
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await inNether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await inNether(`tp {bot} ${Math.floor((K.x0 + K.x1) / 2) + 0.5} 128 ${Math.floor((K.z0 + K.z1) / 2) + 0.5}`);
  await eventually(() => normalizeDimension(bot.game?.dimension) === "the_nether" && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  // The server's own Nether's lava round the box kept out (14e's ring and the layer over the box).
  for (const [a, b] of [
    [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
  ] as Array<[P, P]>) {
    const area = (b.x - a.x + 1) * (b.z - a.z + 1);
    const dy = Math.max(1, Math.floor(32768 / area));
    for (let y = a.y; y <= b.y; y += dy) await inNether(`fill ${a.x} ${y} ${a.z} ${b.x} ${Math.min(b.y, y + dy - 1)} ${b.z} minecraft:netherrack replace minecraft:lava`).catch(() => "");
  }
  const passes: number[] = [];
  for (let pass = 0; pass < 8; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  if (passes[passes.length - 1] > 1000) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  // The arrival portal: its frame, its opening, the cells before and behind it free for a step out.
  await fillWith(inNether, N.x - 1, N.y, N.z - 1, N.x + 1, N.y + 2, N.z + 2, "air");
  await fillWith(inNether, N.x - 1, N.y - 1, N.z - 1, N.x + 1, N.y - 1, N.z + 2, "netherrack");
  await fillWith(inNether, N.x, N.y - 1, N.z - 1, N.x, N.y + 3, N.z + 2, "obsidian");
  await fillWith(inNether, N.x, N.y, N.z, N.x, N.y + 2, N.z + 1, "nether_portal[axis=z]");
  await clearSite(site);
  return passes.join(",");
}

// ---- one rep ----

const h = arenaHelpers(() => arena);

function worn(item: string, left: number): string {
  const max = arena.bot.registry.itemsByName[item]?.maxDurability ?? 0;
  return `minecraft:${item}[minecraft:damage=${Math.max(0, Math.round(max * (1 - left)))}]`;
}

/** 15a's kit (netherGold15a.itest.ts), a golden helmet worn. */
async function kit(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  for (const [slot, item] of [["head", worn("golden_helmet", 0.9)], ["chest", worn("iron_chestplate", 0.8)], ["legs", worn("iron_leggings", 0.8)], ["feet", worn("iron_boots", 0.9)]] as const) await arena.cmd(`item replace entity {bot} armor.${slot} with ${item}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${worn("shield", 0.92)}`);
  await arena.cmd("give {bot} minecraft:diamond_sword");
  const items: Array<[string, number]> = [["iron_pickaxe", 1], ["iron_ingot", 10], ["iron_helmet", 1], ["shield", 2], ["dark_oak_planks", 6], ["dark_oak_log", 12], ["cooked_porkchop", 12], ["cooked_chicken", 6], ["furnace", 1], ["coal", 23], ["dark_oak_boat", 2], ["water_bucket", 1], ["ender_pearl", 11], ["blaze_rod", 8], ["flint_and_steel", 1], ["arrow", 13], ["netherrack", 64], ["cobblestone", 32]];
  for (const [item, n] of items) await h.give(item, n);
  await eventually(() => bot.inventory.items().some((i) => i.name === "cobblestone") && bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[45]?.name === "shield", "the kit", 8000);
  const sword = bot.inventory.items().find((i) => i.name === "diamond_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
}

async function summonTagged(kind: string, p: P, name: string, extra: string, item?: string): Promise<void> {
  const out = await summonArmed(inNether, `summon minecraft:${kind} ${p.x} ${p.y} ${p.z} ${armed(kind, `{PersistenceRequired:1b,IsImmuneToZombification:1b,Tags:["${TAG}","${TAG}${name}"]${extra ? `,${extra}` : ""}}`, item)}`, item);
  if (!/Summoned/.test(out)) log(`summon ${kind} ${name}: ${out}`);
}

const homeNbt = (p: P): string => `Brain:{memories:{"minecraft:home":{value:{dimension:"minecraft:the_nether",pos:[I;${p.x},${p.y},${p.z}]}}}}`;

interface Outcome {
  arm: string;
  arrival: string;
  zoneAt: number | null;
  zone: string;
  leaves: string[];
  outAt: number | null;
  inZoneS: number;
  meetings: number;
  bruteHits: number;
  nearestBrute: number;
  piglinBlows: number;
  lowest: number;
  died: boolean;
  nearestMiddle: number;
  end: string;
  reactions: string;
  back?: string;
}

async function rep(arm: string, n: number, back: boolean): Promise<Outcome | null> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  const site = readSite(SITE);
  await inNether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  const passes = await laySite(site);
  log(`==== rep ${n} ${arm}: laid (${passes})`);
  // The bot onto the overworld's platform, 3 south of the portal, facing it.
  await inOver(`tp {bot} ${O.x + 1} ${O.y} ${O.z + 3.5} 180 0`);
  await eventually(() => normalizeDimension(bot.game?.dimension) === "overworld" && Math.abs(bot.entity.position.z - (O.z + 3.5)) < 0.3 && bot.entity.onGround, "on the platform", 20000);
  await inOver(`kill @e[type=!minecraft:player,${O_AREA}]`);
  await kit();
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetPearlHunt(bot);
  forgetSearch(bot);
  resetWarpedForest(bot);
  resetEndermanWatch(bot);
  forgetNetherGold(bot);
  forgetBastions(bot);
  await summonTagged("piglin_brute", { x: BRUTE_HOME.x + 0.5, y: BRUTE_HOME.y, z: BRUTE_HOME.z + 0.5 }, "brute", homeNbt(BRUTE_HOME));
  for (const [i, pg] of PIGLIN_HOMES.entries()) await summonTagged("piglin", { x: pg.p.x + 0.5, y: pg.p.y, z: pg.p.z + 0.5 }, `piglin${i}`, `CanPickUpLoot:0b,${homeNbt(pg.p)}`, pg.hand);
  Object.assign(zoneLeaveKnobs, knobsWere);
  if (arm === "line") for (const k of Object.keys(zoneLeaveKnobs) as Array<keyof typeof zoneLeaveKnobs>) zoneLeaveKnobs[k] = false;
  else assert.equal(arm, "fix");

  let arrivedAt = 0;
  const sec = (): number => (arrivedAt > 0 ? r1((Date.now() - arrivedAt) / 1000) : 0);
  const deaths0 = deaths;
  let zoneAtS: number | null = null;
  let zoneText = "-";
  const leaves: string[] = [];
  const reactions: Record<string, number> = {};
  let outAt: number | null = null;
  let inZone = 0;
  let meetings = 0;
  let near = false;
  let bruteHits = 0;
  let piglinBlows = 0;
  let nearestBrute = 999;
  let nearestMiddle = 999;
  let lowest = bot.health;
  const onZone = (z: BastionZone): void => {
    if (arrivedAt > 0 && zoneAtS === null && z.kind === undefined) {
      zoneAtS = sec();
      zoneText = `(${z.x},${z.z}) r ${z.radius} (${z.blocks} blocks, ${z.brutes} brutes), the bot at ${fmt(bot.entity.position)}`;
    }
    log(`${sec()} ZONE ${JSON.stringify(z)}`);
  };
  const onStart = (d: { name: string; why: string }): void => {
    reactions[d.name] = (reactions[d.name] ?? 0) + 1;
    if (d.name === "leave_bastion") leaves.push(`${sec()} from ${fmt(bot.entity.position)}`);
    log(`${sec()} START ${d.name} at ${fmt(bot.entity.position)}: ${d.why}`);
  };
  const onEnd = (d: { name: string; outcome?: string }): void => {
    if (d.name === "leave_bastion") leaves.push(`${sec()} ${String(d.outcome ?? "").slice(0, 160)}`);
    log(`${sec()} END ${d.name} at ${fmt(bot.entity.position)}: ${String(d.outcome ?? "")}`);
  };
  const onHealth = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
  };
  const onDamage = (p: { entityId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    if (cause?.name === "piglin_brute") bruteHits += 1;
    if (cause?.name === "piglin") piglinBlows += 1;
    log(`${sec()} HURT by ${cause?.name ?? "-"} at ${fmt(bot.entity.position)} h ${r1(bot.health)}`);
  };
  bot.on("bastion_zone" as never, onZone as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("health", onHealth);
  bot._client.on("damage_event", onDamage);
  let arrival = "";
  let backText: string | undefined;
  let over = false;
  try {
    arena.body.reflexes.start();
    const trip = arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 120_000 });
    const t0 = Date.now();
    while (normalizeDimension(bot.game?.dimension) !== "the_nether" && Date.now() - t0 < 60_000) await sleep(50);
    if (normalizeDimension(bot.game?.dimension) !== "the_nether") {
      arena.body.interrupt("zone1 drill: no trip");
      const out = await trip;
      console.log(`MEASURE zone1b ${arm} ${n}: NO TRIP in 60 s: ${out.status} ${JSON.stringify(out.error ?? out.value).slice(0, 400)}`);
      return null;
    }
    arrivedAt = Date.now();
    const out = await trip;
    arrival = out.status === "ok" ? `ok at ${fmt(bot.entity.position)} in ${sec()} s: ${String((out.value as { arrival?: string })?.arrival ?? "").slice(0, 200)}` : `${out.status}: ${JSON.stringify(out.error).slice(0, 200)}`;
    log(`${sec()} ARRIVAL ${arrival}`);
    const model = (async (): Promise<void> => {
      while (!over && sec() < TURN_S && deaths === deaths0) await sleep(200);
      while (!over && deaths === deaths0 && !(back && outAt !== null)) {
        const r = await arena.body.runProgram("return await mc.pearlHunt({ pearls: 14, minutes: 8 });", { timeoutMs: 600_000 }).catch((error: unknown) => ({ status: "error", error: { message: String(error) } }));
        log(`${sec()} PROGRAM ${(r as { status: string }).status} ${JSON.stringify((r as { error?: unknown }).error ?? (r as { value?: unknown }).value ?? "").slice(0, 300)}`);
        if (over || deaths !== deaths0) break;
        await sleep(2000);
      }
    })();
    // The model's program cut until its loop has ended (a program called while a reaction ran waits in runProgram for the
    // body to settle and starts after a cut made meanwhile: cut again until it is over).
    const endModel = async (why: string): Promise<void> => {
      const t = Date.now();
      while (Date.now() - t < 30_000) {
        arena.body.interrupt(why);
        if (await Promise.race([model.then(() => true), sleep(500).then(() => false)])) return;
      }
    };
    while (Date.now() - arrivedAt < REP_MS && deaths === deaths0 && !(back && outAt !== null)) {
      const p = bot.entity.position;
      const zones = bastionZones(bot).filter((z) => z.kind === undefined);
      const inside = zones.length > 0 && zoneAt(zones, p) !== null;
      if (inside) inZone += 0.25;
      if (zoneAtS !== null && outAt === null && zones.length > 0 && !inside) {
        outAt = sec();
        log(`${outAt} OUT at ${fmt(p)}`);
      }
      nearestMiddle = Math.min(nearestMiddle, Math.hypot(p.x - MIDDLE.x, p.z - MIDDLE.z));
      const brute = Object.values(bot.entities).find((e) => e.name === "piglin_brute" && e.position);
      if (brute) {
        const d = brute.position.distanceTo(p);
        nearestBrute = Math.min(nearestBrute, d);
        if (!near && d <= 8) {
          near = true;
          meetings += 1;
          log(`${sec()} MEET the brute ${r1(d)} off at ${fmt(brute.position)}, the bot at ${fmt(p)}`);
        } else if (near && d > 12) near = false;
      }
      await sleep(250);
    }
    over = true;
    if (back && outAt !== null && deaths === deaths0) {
      // 14r: the walk back to the visit's portal, the stand there, the step in.
      await endModel("zone1 drill: the walk back");
      const portal = netherPortalOf(bot);
      const leaves0 = reactions.leave_bastion ?? 0;
      const walk = await arena.body.runProgram(`return await mc.goTo({ x: ${FRONT.x + 0.5}, y: ${FRONT.y}, z: ${FRONT.z + 0.5} }, { range: 1, timeoutMs: 90000 });`, { timeoutMs: 120_000 });
      const at = bot.entity.position.clone();
      await sleep(20_000);
      const held = (reactions.leave_bastion ?? 0) - leaves0;
      // 7t: out of the Nether with the rods and under 12 pearls, the first call is refused with a word (once a visit).
      let home = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 120_000 });
      if (home.status === "error" && /missing_kit|pearl/i.test(JSON.stringify(home.error))) home = await arena.body.runProgram("return await mc.enterPortal();", { timeoutMs: 120_000 });
      await sleep(1000);
      backText = `portal ${portal ? fmt(portal) : "-"}; the walk ${walk.status}${walk.error ? ` ${String(walk.error.message).slice(0, 200)}` : ""}, at ${fmt(at)} ${r1(at.distanceTo(new Vec3(N.x + 0.5, N.y, N.z + 0.5)))} off the portal; leave_bastion in the 20 s there: ${held}; the step in ${home.status}${home.error ? ` ${String(home.error.message).slice(0, 160)}` : ""}, now in ${normalizeDimension(bot.game?.dimension)}`;
      log(`BACK ${backText}`);
    }
    await endModel("the rep's end");
  } finally {
    over = true;
    arena.body.reflexes.stop();
    bot.removeListener("bastion_zone" as never, onZone as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("health", onHealth);
    bot._client.removeListener("damage_event", onDamage);
  }
  const died = deaths !== deaths0;
  const out: Outcome = {
    arm,
    arrival,
    zoneAt: zoneAtS,
    zone: zoneText,
    leaves,
    outAt,
    inZoneS: inZone,
    meetings,
    bruteHits,
    nearestBrute: r1(nearestBrute),
    piglinBlows,
    lowest: died ? 0 : r1(lowest),
    died,
    nearestMiddle: r1(nearestMiddle),
    end: bot.entity ? fmt(bot.entity.position) : "?",
    reactions: Object.entries(reactions)
      .map(([k, v]) => `${k} ${v}`)
      .join(", "),
    ...(backText ? { back: backText } : {})
  };
  console.log(`MEASURE zone1b ${arm} ${n} ${JSON.stringify(out)}`);
  log(`MEASURE ${JSON.stringify(out)}`);
  await inNether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (died) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20000).catch(() => undefined);
  return out;
}

if (BACK) {
  test("zone1: the bastion portal, the fix: out, then back to the portal (14r), no leave there, through it", { timeout: 900_000 }, async () => {
    const out = await rep("fix", 1, true);
    assert.ok(out, "the trip");
    assert.ok(out.outAt !== null, `out of the zone: ${JSON.stringify(out)}`);
    assert.match(out.back ?? "", /leave_bastion in the 20 s there: 0;/);
  });
} else {
  for (let n = 1; n <= REPS; n++) {
    for (const arm of n % 2 === 1 ? ARMS : [...ARMS].reverse()) {
      test(`zone1: the bastion portal ${arm} rep ${n}`, { timeout: 900_000 }, async () => {
        await rep(arm, n, false);
      });
    }
  }
}
