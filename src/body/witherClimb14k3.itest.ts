// Round 14k3 on the server (docs/phases/14k3.md): 14k2's rule for a wither skeleton coming at the bot at low health (witherClimb.ts
// witherClimbKnobs: `coming`, no climb from one coming within WITHER_CLIMB_CLEAR 6; `afterFlight`, the low-health flight, then 4
// up at its end where it has gained 6) measured on fortress places where the flight can be short. The owner's question 166 of
// 2026-12-05 (14k2's question 4: "yes, the measure"): the place a recorded bridge or corridor of 13u, 14o or z20f-s7; the case
// one wither skeleton coming at the bot within 6, bare (no shield), at low health; the rule the flight first, then 4 up once it
// has gained 6. 14k2 measured it only in the open arena (docs/phases/14k2.md section 8, open point 1).
//
// The places, laid where they lie in the test server's own Nether before each rep (14o's laySite: the server's lava round the
// box kept out, the fixture's differences set until it settles; its spawners as nether bricks), natural spawning off, easy,
// the vanilla perception (the runs'):
//  - "bridge": 13u's bridge (14k3-z13a-s1-bridge: z13a-s1's world read offline, x 425 to 500, y 28 to 62, z -3745 to -3650; 13u's
//    own box was too small for the flight, which fell out of it): three wide between one-high rims, open air either side, the
//    lava sea at y 31 and a crimson forest's crowns east of the crossing; the bot at 13u's "lone" case (the deck's middle, x
//    459.5, z -3706.5), the wither skeleton coming from the south along the deck: the way off is north, 11 to the crossing (z
//    -3721 to -3717, its arms 12 to 15 long, their ends open air) and its stub beyond (to z -3728, open at its end).
//  - "corridor": 14o's corridor (14k3-z14e-s5-corridor: z14e-s5's world read offline, x 1296 to 1366, y 44 to 82, z 466 to 600;
//    14o's own box ended at z 550, the flight ran out of it): the north-south fortress corridor at x 1332 to 1334, its floor y
//    65, three high under a roof of basalt at y 69 (a pillar of 4 does not go up in it); the bot at (1333.5, 66, 516.5), the
//    wither skeleton coming from the north: the way off is south, past the east-west corridor (z 532 to 534, the same roof) on
//    to z 581, where the corridor opens on the delta's cliff.
// The case (14k2's "walk45", W14K3_AT sets the 4.5): the wither skeleton (live, its spawn's stone sword: summonArmed) summoned
// 9.5 off on the place's floor, health 20 and the reflexes on while the bot watches it come; as it passes 4.5 + 0.6 the bot is
// hurt to 7 (generic): the low-health look falls with it about 4.5 off and coming. 14k2's bare kit: an iron sword, an iron
// pickaxe, 8 cobblestone, no armour, no shield, no food. W14K3_SAT: "little" (default; no saturation left, a point of health
// back every 4 s, as in a run after a fight: 14k2's W14K2_SAT=little) or "full" (the bar and its saturation full: 2 a second).
// Arms (W14K3_ARMS, default "line,fix,tree", the order turned every other rep): "line" (witherClimbKnobs all off: 5f's climb_away
// at once from one beyond 4), "fix" (14k2's `coming` and `afterFlight`, 14k3's off), "leg" (14k3's `atLeg` on, `roof` off: the
// flight's legs end at the first leg's end where the climb comes), "tree" (all on: `roof` too, the pillar with the ceiling dug
// first where the climb has no room above), "flee" (`coming` only: the flight and its rest).
// One MEASURE line a rep: dead (and by what), the lowest health, the wither skeleton's blows on the bot, the wither's hurts, the
// other hurts (a fall among them), the first answer and its distance, the climbs begun (a climb_away, or the fix's "then up from"
// at the flight's end) with the wither skeleton's distance then and whether the bot stood 4 up, "no room above" (the climb
// under the roof), the flight (the ground walked in the reactions before a climb; the straight gain from the start; the wither
// skeleton's distance at the first flight's end), off the place (the feet a block or more under the floor: off the bridge),
// the wither skeleton killed, the reactions' words. W14K3_LOG=<file>: a line every 100 ms and every reaction besides.
// Env: W14K3_PLACES (default "bridge,corridor"), W14K3_REPS (default 1), W14K3_MS (a rep's time after the hurt, default 25 s),
// W14K3_AT, W14K3_SAT, W14K3_ARMS, W14K3_LOG, W14K3_STOP (a file whose presence skips the reps left).
// Run: MC_SERVER=9 npx tsx tools/coordinator/lockrun.ts 9 "14k3 drill" --limit 60 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/witherClimb14k3.itest.ts
import fs from "node:fs";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { Vec3 } from "vec3";
import { forgetBastions } from "./bastion";
import { walledCells } from "./breakOff";
import { forgetCaution } from "./caution";
import { forgetFortressSightings } from "./fortressSight";
import { forgetMobs, howKnown } from "./mobKnown";
import { noteNightFlights } from "./nightBelow";
import { OPEN, VANILLA, setPerception } from "./perception";
import { placedBlocks } from "./placed";
import { reactingOf } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { eventually, sleep } from "./testing/helpers";
import { readSite, unloadSite } from "./testing/siteFixture";
import { armed, summonArmed } from "./testing/spawnHand";
import { witherClimbKnobs } from "./witherClimb";

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

interface Place {
  name: string;
  site: string;
  /** The bot's feet, facing the wither skeleton. */
  bot: P;
  /** Where the wither skeleton is summoned, 9.5 off on the place's floor, the way it comes at the bot. */
  wither: P;
}
const PLACES: Place[] = [
  { name: "bridge", site: "14k3-z13a-s1-bridge", bot: { x: 459.5, y: 53, z: -3706.5 }, wither: { x: 459.5, y: 53, z: -3697 } },
  { name: "corridor", site: "14k3-z14e-s5-corridor", bot: { x: 1333.5, y: 66, z: 516.5 }, wither: { x: 1333.5, y: 66, z: 507 } }
];
const ONLY = (process.env.W14K3_PLACES ?? "bridge,corridor").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.W14K3_ARMS ?? "line,fix,tree").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.W14K3_REPS ?? 1));
const REP_MS = Number(process.env.W14K3_MS ?? 25000);
const AT = Number(process.env.W14K3_AT ?? 4.5);
const SAT = process.env.W14K3_SAT === "full" ? "full" : "little";
const LOG = process.env.W14K3_LOG ?? "";
const STOP = process.env.W14K3_STOP ?? "";
const TAG = "w14k3";
const knobsWere = { ...witherClimbKnobs };

let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
const log = (line: string): void => {
  if (LOG) fs.appendFileSync(LOG, `${line}\n`);
};
let deaths = 0;

before(async () => {
  arena = await openArena("Climb14k3");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  if (LOG) fs.writeFileSync(LOG, "");
});

after(async () => {
  Object.assign(witherClimbKnobs, knobsWere);
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  if (arena) setPerception(arena.bot, OPEN);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  for (const place of PLACES.filter((p) => ONLY.includes(p.name))) {
    await clearSite(readSite(place.site)).catch(() => undefined);
    await unloadSite(nether, readSite(place.site)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** Every mob and item of the box and round it (a wither skeleton that followed a flight out of the box among them). */
async function clearSite(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 32},y=${K.y0 - 24},z=${K.z0 - 32},dx=${K.x1 - K.x0 + 64},dy=${K.y1 - K.y0 + 48},dz=${K.z1 - K.z0 + 64}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
/** The vines grow on their own (their age, the plant and tip swapping): one name for them whatever their state (13u's). */
const vineOf = (s: string): string | null => (/^minecraft:(weeping|twisting)_vines/.test(s) ? s.replace(/_plant/, "").replace(/\[.*$/, "") : null);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last): 14l's layDiff, the spawners as nether bricks. */
async function layDiff(site: SiteFixture, seen: string[] = []): Promise<number> {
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
        const want = /^minecraft:spawner/.test(site.palette[i]) ? "minecraft:nether_bricks" : site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want)
          ? liquidOf(want) === liquidOf(have)
          : vineOf(want)
            ? vineOf(want) === vineOf(have)
            : want === have || (want === "minecraft:air" && have === "minecraft:cave_air") || (want === "minecraft:cave_air" && have === "minecraft:air");
        if (same) {
          flush();
          continue;
        }
        cells++;
        if (seen.length < 12) seen.push(`${x},${y},${z} ${have.replace("minecraft:", "")} -> ${want.replace("minecraft:", "")}`);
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
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client): 14o's laySite. */
async function laySite(site: SiteFixture): Promise<void> {
  const bot = arena.bot;
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  // The server's own Nether's lava round the box kept out: the ring and the layer over the box, where they hold lava, netherrack.
  for (const [a, b] of [
    [{ x: K.x0 - 1, y: K.y1 + 1, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1 + 2, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z0 - 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z1 + 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x0 - 1, y: K.y0, z: K.z0 - 1 }, { x: K.x0 - 1, y: K.y1, z: K.z1 + 1 }],
    [{ x: K.x1 + 1, y: K.y0, z: K.z0 - 1 }, { x: K.x1 + 1, y: K.y1, z: K.z1 + 1 }]
  ] as Array<[P, P]>) {
    const area = (b.x - a.x + 1) * (b.z - a.z + 1);
    const dy = Math.max(1, Math.floor(32768 / area));
    for (let y = a.y; y <= b.y; y += dy) await nether(`fill ${a.x} ${y} ${a.z} ${b.x} ${Math.min(b.y, y + dy - 1)} ${b.z} minecraft:netherrack replace minecraft:lava`).catch(() => "");
  }
  const t = Date.now();
  const passes: number[] = [];
  let left: string[] = [];
  for (let pass = 0; pass < 8; pass++) {
    left = [];
    const n = await layDiff(site, left);
    passes.push(n);
    if (n === 0) break;
    await sleep(2000);
  }
  log(`laid ${site.name} in ${((Date.now() - t) / 1000).toFixed(1)} s (passes ${passes.join(", ")})${left.length ? `; the last pass: ${left.join(" | ")}` : ""}`);
  if (passes[passes.length - 1] > 400) throw new Error(`the place did not settle: ${passes.join(", ")} cells set in the passes`);
  await clearSite(site);
}

/** The registry's damage types in id order (12x's list). */
const DAMAGE_TYPES = ["arrow", "bad_respawn_point", "cactus", "campfire", "cramming", "dragon_breath", "drown", "dry_out", "ender_pearl", "explosion", "fall", "falling_anvil", "falling_block", "falling_stalactite", "fireball", "fireworks", "fly_into_wall", "freeze", "generic", "generic_kill", "hot_floor", "in_fire", "in_wall", "indirect_magic", "lava", "lightning_bolt", "mace_smash", "magic", "mob_attack", "mob_attack_no_aggro", "mob_projectile", "on_fire", "out_of_world", "outside_border", "player_attack", "player_explosion", "sonic_boom", "spear", "spit", "stalagmite", "starve", "sting", "sweet_berry_bush", "thorns", "thrown", "trident", "unattributed_fireball", "wind_charge", "wither", "wither_skull"];

/** The reactions that move the bot off at low health (the line's climb_away flees after a climb that failed). */
const FLIGHTS = new Set(["flee", "flee_group", "climb_away", "break_off", "take_cover"]);

interface Outcome {
  dead: boolean;
  by: string;
  lowest: number;
  end: number;
  witherBlows: number;
  witherHurts: number;
  other: string[];
  first: string;
  climbs: string[];
  top: boolean;
  /** When the feet first stood 4 up (s after the hurt) and the wither skeleton's distance then. */
  topAt: string;
  /** 14k3 (`roof`): the pillar's notes (pillarUp.ts's "pillar" events: its plan, the ceiling dug). */
  pillars: string[];
  noRoom: number;
  walked: number;
  gain: number;
  fledTo: string;
  off: string;
  killed: boolean;
  strikes: number;
  reactions: string[];
  setup: string;
}

async function runRep(place: Place, arm: string, rep: number): Promise<Outcome> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  walledCells(bot).length = 0;
  placedBlocks(bot).length = 0;
  forgetCaution(bot);
  forgetBastions(bot);
  forgetFortressSightings(bot);
  const site = readSite(place.site);
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  await laySite(site);
  // 14k2's bare kit.
  await arena.cmd("clear {bot}");
  await arena.cmd("give {bot} minecraft:iron_sword");
  await arena.cmd("give {bot} minecraft:iron_pickaxe");
  await arena.cmd("give {bot} minecraft:cobblestone 8");
  await eventually(() => bot.inventory.items().some((i) => i.name === "cobblestone") && bot.inventory.items().some((i) => i.name === "iron_pickaxe"), "the kit", 10000);
  const yaw = (Math.atan2(-(place.wither.x - place.bot.x), place.wither.z - place.bot.z) * 180) / Math.PI;
  await nether(`tp {bot} ${place.bot.x} ${place.bot.y} ${place.bot.z} ${yaw.toFixed(1)} 0`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(place.bot.x, place.bot.y, place.bot.z)) < 0.6 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  if (SAT === "little") {
    // 14k2's W14K2_SAT=little (survival.itest.ts's littleSaturation), exact: the saturation effect's last ticks over first (it
    // fills the bar every tick it runs), then hunger for 80 ticks at 0.005 x 205 exhaustion a tick (82: the saturation's 20
    // points and 2 over): the bar 20, the saturation 0, a point of health back every 4 s while the bar is 18 or more.
    await sleep(1200);
    await arena.cmd("effect clear {bot} minecraft:saturation");
    await arena.cmd("effect give {bot} minecraft:hunger 4 204 true");
    await sleep(4400);
    await eventually(() => (bot.foodSaturation ?? 1) === 0, "the saturation gone", 4000).catch(() => undefined);
  }
  await clearSite(site);
  for (const e of Object.values(bot.entities)) if (e !== bot.entity && e.name === "wither_skeleton") delete bot.entities[e.id];
  forgetMobs(bot);
  noteNightFlights(bot, []);
  witherClimbKnobs.coming = arm !== "line";
  witherClimbKnobs.afterFlight = arm === "fix" || arm === "leg" || arm === "tree";
  witherClimbKnobs.atLeg = arm === "leg" || arm === "tree";
  witherClimbKnobs.roof = arm === "tree";
  const setup = `food ${bot.food} saturation ${r1(bot.foodSaturation ?? -1)} health ${r1(bot.health)}`;
  await summonArmed(nether, `summon minecraft:wither_skeleton ${place.wither.x} ${place.wither.y} ${place.wither.z} ${armed("wither_skeleton", `{PersistenceRequired:1b,Tags:["${TAG}"]}`)}`);
  let wither: Entity | undefined;
  await eventually(() => {
    wither = Object.values(bot.entities).find((e) => e !== bot.entity && e.name === "wither_skeleton" && e.position && e.position.distanceTo(new Vec3(place.wither.x, place.wither.y, place.wither.z)) < 3);
    return !!wither;
  }, "the wither skeleton at the client", 8000);
  const w = wither as Entity;
  const flatOff = (): number => (w.position && bot.entity ? Math.hypot(w.position.x - bot.entity.position.x, w.position.z - bot.entity.position.z) : Infinity);
  const look = (): Promise<void> => bot.lookAt(w.position.offset(0, 1.6, 0), true);
  const cursor = arena.body.events.cursor();
  let t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const deathsBefore = deaths;
  let by = "";
  let witherBlows = 0;
  let witherHurts = 0;
  let strikes = 0;
  let killed = false;
  const other: string[] = [];
  const reactions: string[] = [];
  const pillars: string[] = [];
  const onPillar = (what: string): void => {
    pillars.push(`${sec().toFixed(1)} ${what.replace(/^from \([^)]*\): /, "")}`);
    log(`${sec().toFixed(2)} PILLAR ${what}`);
  };
  const onStart = (d: { name: string; why: string }): void => log(`${sec().toFixed(2)} START ${d.name}: ${d.why}`);
  const onEnd = (d: { name: string; outcome?: string }): void => log(`${sec().toFixed(2)} END ${d.name}: ${String(d.outcome ?? "")}`);
  const onDamage = (p: { entityId: number; sourceTypeId: number; sourceCauseId?: number }): void => {
    if (p.entityId !== bot.entity?.id) return;
    const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
    const type = DAMAGE_TYPES[p.sourceTypeId] ?? String(p.sourceTypeId);
    const at = bot.entity.position;
    if (type === "mob_attack" && cause?.name === "wither_skeleton") {
      witherBlows += 1;
      log(`${sec().toFixed(2)} BLOW at ${fmt(at)} y+${r1(at.y - place.bot.y)} from ${fmt(cause.position)} ${r1(flatOff())} off h${r1(bot.health)} ${reactingOf(bot) ?? "-"}`);
    } else if (type === "wither") witherHurts += 1;
    else if (type !== "generic" || sec() > 0.5) {
      other.push(`${sec().toFixed(1)} ${type}`);
      log(`${sec().toFixed(2)} HURT ${type} at ${fmt(at)}`);
    }
  };
  const onChat = (msg: { toString(): string }): void => {
    const text = msg.toString();
    if (text.includes(bot.username) && /slain|shot|fell|died|killed|doomed|hit the ground|blown|burn|lava|withered/.test(text)) by = text;
  };
  const onDead = (e: Entity): void => {
    if (e === w) killed = true;
  };
  const attack = bot.attack.bind(bot) as unknown as (...args: unknown[]) => unknown;
  (bot as unknown as { attack: (...args: unknown[]) => unknown }).attack = (...args: unknown[]): unknown => {
    if ((args[0] as { name?: string })?.name === "wither_skeleton") strikes += 1;
    return attack(...args);
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("message", onChat as never);
  bot.on("entityDead", onDead as never);
  bot.on("pillar" as never, onPillar as never);
  bot._client.on("damage_event", onDamage);
  log(`==== ${place.name} ${arm} rep ${rep} (coming ${witherClimbKnobs.coming}, afterFlight ${witherClimbKnobs.afterFlight}, atLeg ${witherClimbKnobs.atLeg}, roof ${witherClimbKnobs.roof}) ${setup}`);
  // Health 20 and the reflexes on while it comes (nothing answers a mob that far at full health); hurt as it passes AT + 0.6.
  arena.body.reflexes.start();
  const deadline = Date.now() + 15000;
  while (flatOff() > AT + 0.6 && Date.now() < deadline) {
    await look().catch(() => undefined);
    await sleep(25);
  }
  const atHurt = r1(flatOff());
  t0 = Date.now();
  await arena.cmd(`damage {bot} ${Math.max(1, Math.round(bot.health - 7))} minecraft:generic`);
  const start = bot.entity.position.clone();
  let lowest = bot.health;
  let walked = 0;
  let gain = 0;
  let last = start.clone();
  let top = false;
  let topAt = "-";
  let off = "";
  let fledTo = "";
  let wasFlight = false;
  let climbing = false;
  let lastLog = -1;
  try {
    while (sec() * 1000 < REP_MS && deaths === deathsBefore) {
      const p = bot.entity.position;
      const now = reactingOf(bot);
      if (bot.health > 0) lowest = Math.min(lowest, bot.health);
      if (bot.entity.onGround && p.y - place.bot.y >= 3.9 && !top) {
        top = true;
        topAt = `${sec().toFixed(1)}s it ${r1(flatOff())} off`;
      }
      // A climb: on the ground two or more over the place's floor (the bridge's rims are one).
      if (bot.entity.onGround && p.y - place.bot.y >= 1.9) climbing = true;
      const step = Math.hypot(p.x - last.x, p.z - last.z);
      if (now !== null && FLIGHTS.has(now) && !climbing && step < 2) walked += step;
      last = p.clone();
      gain = Math.max(gain, Math.hypot(p.x - start.x, p.z - start.z));
      // The first flight's end: its reaction over, or the climb at its end begun.
      if (now !== null && FLIGHTS.has(now)) wasFlight = true;
      if (wasFlight && !fledTo && (now === null || !FLIGHTS.has(now) || climbing)) fledTo = `${sec().toFixed(1)}s at ${fmt(p)} gain ${r1(Math.hypot(p.x - start.x, p.z - start.z))} it ${r1(flatOff())} off`;
      if (!off && p.y < place.bot.y - 1) off = `${sec().toFixed(1)}s at ${fmt(p)}`;
      if (LOG && sec() - lastLog >= 0.1) {
        lastLog = sec();
        log(`${sec().toFixed(2)} T ${fmt(p)} y+${(p.y - place.bot.y).toFixed(2)}${bot.entity.onGround ? "g" : "a"} h${r1(bot.health)} w${r1(flatOff())}${w.position ? ` ${fmt(w.position)}` : ""} ${now ?? "-"} k=${howKnown(bot, w) ?? "-"}`);
      }
      await sleep(20);
    }
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("message", onChat as never);
    bot.removeListener("entityDead", onDead as never);
    bot.removeListener("pillar" as never, onPillar as never);
    bot._client.removeListener("damage_event", onDamage);
    (bot as unknown as { attack: unknown }).attack = attack;
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    bot.clearControlStates();
  }
  const dead = deaths !== deathsBefore;
  const end = dead ? 0 : r1(bot.health);
  const events = arena.body.events.since(cursor);
  for (const e of events) if (e.type === "reflex") reactions.push(`${e.name}: ${e.detail}`);
  const first = reactions[0] ? `${reactions[0].split(":")[0]}@${/wither_skeleton ([\d.]+) blocks away/.exec(reactions[0])?.[1] ?? "-"}` : "none";
  // The climbs begun: a climb_away (the line's, at once), or the fix's at the flight's end ("then up from the wither_skeleton d
  // blocks away"), each with the wither skeleton's distance then and how it ended.
  const climbs: string[] = [];
  let noRoom = 0;
  for (const r of reactions) {
    if (/no room above to climb/.test(r)) noRoom += 1;
    if (r.startsWith("climb_away")) climbs.push(`climb_away@${/wither_skeleton ([\d.]+) blocks away/.exec(r)?.[1] ?? "-"} ${/climbed from y \d+ to \d+|climbed only from y \d+ to \d+|no room above to climb|it is on the bot, no time to climb|could not climb[^;]*/.exec(r)?.[0] ?? "?"}`);
    const after = /then up from the wither_skeleton ([\d.]+) blocks away: (climbed from y \d+ to \d+|climbed only from y \d+ to \d+|no room above to climb|could not climb[^;]*|no blocks to climb on)/.exec(r);
    if (after) climbs.push(`after_flight@${after[1]} ${after[2]}`);
  }
  await nether(`kill @e[tag=${TAG}]`).catch(() => undefined);
  if (dead) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  return { dead, by, lowest: dead ? 0 : r1(lowest), end, witherBlows, witherHurts, other, first, climbs, top, topAt, pillars, noRoom, walked: r1(walked), gain: r1(gain), fledTo: fledTo || "-", off: off || "no", killed, strikes, reactions, setup: `${setup}; hurt at ${atHurt} off` };
}

const results: Array<{ place: string; arm: string; o: Outcome }> = [];
for (let rep = 1; rep <= REPS; rep++) {
  for (const place of PLACES) {
    if (!ONLY.includes(place.name)) continue;
    const arms = rep % 2 === 0 ? [...ARMS].reverse() : ARMS;
    for (const arm of arms) {
      test(`14k3 wither climb on a fortress place: ${place.name} ${arm} rep ${rep}`, { timeout: REP_MS + 240_000 }, async (t) => {
        if (STOP && fs.existsSync(STOP)) {
          t.skip("the stop file is there");
          return;
        }
        const o = await runRep(place, arm, rep);
        results.push({ place: place.name, arm, o });
        const line = `MEASURE 14k3 sat=${SAT} place=${place.name} arm=${arm} rep=${rep} dead=${o.dead ? 1 : 0}${o.dead ? ` (${o.by})` : ""} lowest=${o.lowest} end=${o.end} witherBlows=${o.witherBlows} witherHurts=${o.witherHurts} other=[${o.other.join(" ")}] first=${o.first} climbs=[${o.climbs.join("; ")}] top=${o.top ? 1 : 0} topAt=${o.topAt} pillar=[${o.pillars.join("; ")}] noRoom=${o.noRoom} walked=${o.walked} gain=${o.gain} fled=${o.fledTo} offPlace=${o.off} killed=${o.killed ? 1 : 0} strikes=${o.strikes} setup=[${o.setup}]`;
        const words = `  reactions: ${o.reactions.map((r) => r.slice(0, 400)).join(" | ")}`;
        for (const l of [line, words]) {
          console.log(l);
          log(l);
        }
      });
    }
  }
}

test("14k3 summary", () => {
  for (const place of PLACES.filter((p) => ONLY.includes(p.name))) {
    for (const arm of ARMS) {
      const rs = results.filter((r) => r.place === place.name && r.arm === arm).map((r) => r.o);
      if (rs.length === 0) continue;
      const line = `SUMMARY 14k3 sat=${SAT} place=${place.name} arm=${arm} reps=${rs.length} dead=${rs.filter((o) => o.dead).length} top=${rs.filter((o) => o.top).length} climbs=${rs.reduce((n, o) => n + o.climbs.length, 0)} noRoom=${rs.reduce((n, o) => n + o.noRoom, 0)} witherBlows=${rs.reduce((n, o) => n + o.witherBlows, 0)} offPlace=${rs.filter((o) => o.off !== "no").length} lowest=[${rs.map((o) => o.lowest).join(", ")}] walked=[${rs.map((o) => o.walked).join(", ")}] gain=[${rs.map((o) => o.gain).join(", ")}]`;
      console.log(line);
      log(line);
    }
  }
});
