// Round 20d2 on the server (docs/phases/20d2.md): 20d's drill (helmetAhead20d.itest.ts) again on z20g-s8's places with the run's
// kit at 170.82, now with the owner's answers of 2026-12-04 to 20d's questions: (a) with the helmet due the nether gold ore in
// sight beyond the watch's 16, up to 48, is walked to before the strip (helmetAheadKnobs.far); (c) some of the overworld's
// cobblestone kept in the Nether for spare stone pickaxes (pickaxePlan.ts cobbleKeepKnobs); Q3 the old helmet thrown out after
// the swap (helmetAheadKnobs.toss). 20d's own fix (ahead, room, hold) is on in both arms (main has it).
//
// The places (fixture 20d-z20g-s8-forest, laid in place as 20d's):
//  - forest: the bot at (1190.5, 69, -1710.5), where the formula came due in the run (170.83). Its own nether gold ore within 48
//            is in the rock or in a ceiling beyond 12, none the watch takes; `ores` puts 10 (a vein of the vanilla feature's
//            size, ore_gold_nether 10; the probe's 6 gave 22 nuggets, 1 short of 45 with the 22 carried) in the warped nylium's
//            top 20 to 28 blocks off in sight ("place some within 48 if the site has none in sight", the coordinator's brief).
//  - break:  the bot at (1238.5, 36, -1672.5), where it broke (194.23): the site's own ore within 48 the watch does not take (the
//            probe: none in sight within 48 by goldOreLook's rules); `ores` puts 10 in the warped nylium's top 18 to 22 off east,
//            in sight from the eyes, at the feet's level or one up.
// The kit: 20d's (z20g-s8 at 170.82: the golden helmet at 12 uses, 22 nuggets, a stone pickaxe at half, 12 blackstone, 0
// cobblestone, 2 iron ingots, all 36 slots full). The fix's kit carries COBBLE cobblestone in the bone's slot (what the reserve
// would have kept: at 128.6 the run's mc.pillar took 8 to 4 with 7 blackstone and 8 iron carried, cobbleKept holds there); the
// line's the run's own.
// Arms (HELMET20D2_ARMS, default "line,fix", the order turned every other rep):
//   line  20d2's knobs off (far, toss, goldFirst, cobbleKeep): 20d's fix as merged;
//   fix   all on, the kit with its cobblestone.
// The model's programs as 20d's: a cuttable wait begun at once and the next the moment one ends, until the window ends
// (HELMET20D2_MS, default 600 s: "within 10 minutes") or 5 s after a new helmet went on. Every 2 s the stone, the pickaxes, the
// gold and the golden helmets carried are read; a change is logged with the reaction steering then. One HELMET20D2 line a rep:
// when the new helmet went on and how (the far walk, the ore in sight, the strip), the old helmet thrown or carried, the
// pickaxes made and of what, the stone left, the reactions. Env: HELMET20D2_PLACES (default forest,break), HELMET20D2_REPS
// (default 4).
// Run: npx tsx tools/coordinator/lockrun.ts 9 "20d2 helmet" --limit 240 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/helmetAhead20d2.itest.ts
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { bowKitKnobs } from "./bowKit";
import { forgetCaution } from "./caution";
import { pickaxeUses } from "./castFind";
import { forgetHelmetAhead, helmetAheadKnobs, helmetAheadNow } from "./helmetAhead";
import { forgetRoom } from "./makeRoom";
import { farOreAt, forgetNetherGold, goldOreAt } from "./netherGold";
import { OPEN, VANILLA, setPerception } from "./perception";
import { cobbleKeepKnobs } from "./pickaxePlan";
import { reactingOf, setReacting } from "./reacting";
import { roomKitKnobs, setRoomAdvisor, type RoomAdvisor, type RoomRequest } from "./roomChoice";
import { stopNavigation } from "./nav";
import { openArena, type Arena } from "./testing/arena";
import { inDim, useArena } from "./testing/falls";
import { eventually, sleep } from "./testing/helpers";
import type { SiteFixture } from "./testing/fixtures/dumpSite";
import { readSite, unloadSite } from "./testing/siteFixture";
import { keepNetherPortal, resetWarpedForest } from "./warpedForest";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins older rounds' cases on their own inventories (bones,
// spider eyes, plain blocks between the kit's 32 and 192, string and no bow in the End run), so room1's rules are at their line
// here; room1.itest.ts measures them against it.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;
bowKitKnobs.bow = false;

type P = { x: number; y: number; z: number };
const r1 = (v: number): number => Math.round(v * 10) / 10;
const fmt = (p: P): string => `(${r1(p.x)},${r1(p.y)},${r1(p.z)})`;

const SITE = "20d-z20g-s8-forest";
const PORTAL = { x: 496, y: 68, z: -1002 };
const HELMET_USES = 77;
const HELMET_DAMAGE = 65;
/** The fix's kit: the cobblestone the reserve would have kept (z20g-s8 at 128.6: 8). */
const COBBLE = Number(process.env.HELMET20D2_COBBLE ?? 8);

interface Place {
  name: string;
  bot: P;
  yaw: number;
  /** Nether gold ore set in place after the site is laid (in sight from the bot, beyond 16). */
  ores: P[];
}
const PLACES: Place[] = [
  {
    name: "forest",
    bot: { x: 1190.5, y: 69, z: -1710.5 },
    yaw: 0,
    ores: [
      { x: 1208, y: 68, z: -1721 },
      { x: 1209, y: 68, z: -1721 },
      { x: 1209, y: 68, z: -1722 },
      { x: 1209, y: 68, z: -1723 },
      { x: 1210, y: 68, z: -1723 },
      { x: 1210, y: 68, z: -1724 },
      { x: 1211, y: 68, z: -1724 },
      { x: 1211, y: 68, z: -1725 },
      { x: 1211, y: 68, z: -1726 },
      { x: 1212, y: 68, z: -1726 }
    ]
  },
  {
    name: "break",
    bot: { x: 1238.5, y: 36, z: -1672.5 },
    yaw: 0,
    ores: [
      { x: 1255, y: 36, z: -1667 },
      { x: 1255, y: 36, z: -1666 },
      { x: 1256, y: 36, z: -1666 },
      { x: 1257, y: 36, z: -1667 },
      { x: 1257, y: 36, z: -1666 },
      { x: 1258, y: 36, z: -1667 },
      { x: 1258, y: 36, z: -1666 },
      { x: 1259, y: 36, z: -1667 },
      { x: 1256, y: 35, z: -1668 },
      { x: 1257, y: 35, z: -1668 }
    ]
  }
];
const WINDOW_MS = Number(process.env.HELMET20D2_MS ?? 600_000);
const AFTER_NEW_MS = 5000;
const ONLY = (process.env.HELMET20D2_PLACES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.HELMET20D2_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.HELMET20D2_REPS ?? 4));

const knobsWere = { ...helmetAheadKnobs };
const cobbleWas = { ...cobbleKeepKnobs };
let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let laid = false;

/** 20d's stub of the run's model when asked for room: the Nether's plants and blocks, glowstone dust, magma, quartz. */
const JUNK = ["warped_roots", "crimson_roots", "warped_nylium", "crimson_nylium", "twisting_vines", "weeping_vines", "nether_sprouts", "warped_fungus", "crimson_fungus", "glowstone_dust", "magma_block", "quartz"];
const asked: string[] = [];
const advisor: RoomAdvisor = {
  async advise(request: RoomRequest) {
    asked.push(`${request.asking} (free ${request.free}, wants ${request.slotsWanted})`);
    const items = request.slots.filter((s) => JUNK.includes(s.name)).map((s) => ({ item: s.name, count: s.count }));
    return { answer: { items, reason: "the Nether's plants and blocks are not needed (the stub)" }, ms: 5, inputTokens: 0, outputTokens: 0 };
  }
};

before(async () => {
  arena = await openArena("Helmet20d2");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(helmetAheadKnobs, knobsWere);
  Object.assign(cobbleKeepKnobs, cobbleWas);
  if (arena) {
    setRoomAdvisor(arena.bot, null);
    setPerception(arena.bot, OPEN);
    resetWarpedForest(arena.bot);
  }
  if (laid) {
    await clearBox(readSite(SITE)).catch(() => undefined);
    await unloadSite(nether, readSite(SITE)).catch(() => undefined);
  }
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await arena?.cmd("execute in minecraft:overworld run tp {bot} 8200.5 200 8200.5").catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function clearBox(site: SiteFixture): Promise<void> {
  const K = site.kept;
  await nether(`kill @e[type=!minecraft:player,x=${K.x0 - 24},y=${K.y0 - 30},z=${K.z0 - 24},dx=${K.x1 - K.x0 + 48},dy=${K.y1 - K.y0 + 60},dz=${K.z1 - K.z0 + 48}]`).catch(() => undefined);
}

function stateString(b: { name: string; getProperties?: () => Record<string, unknown> } | null): string | null {
  if (!b) return null;
  const props = Object.entries((b.getProperties?.() ?? {}) as Record<string, unknown>)
    .map(([k, v]) => `${k}=${String(v)}`)
    .sort();
  return `minecraft:${b.name}${props.length ? `[${props.join(",")}]` : ""}`;
}
const liquidOf = (s: string): string | null => (/^minecraft:(lava|water)/.test(s) ? s.replace(/\[.*$/, "") : null);
const vineOf = (s: string): string | null => (/^minecraft:(weeping|twisting)_vines/.test(s) ? s.replace(/_plant/, "").replace(/\[.*$/, "") : null);

/** The fixture's cells the client sees otherwise, set (solids first, liquids last) (20d's). */
async function layDiff(site: SiteFixture): Promise<number> {
  const bot = arena.bot;
  const K = site.kept;
  const solids: string[] = [];
  const liquids: string[] = [];
  let cells = 0;
  for (const [y, z, runs] of site.rows) {
    for (const [dx, length, i] of runs) {
      for (let k = 0; k < length; k++) {
        const x = K.x0 + dx + k;
        const want = site.palette[i];
        const have = stateString(bot.blockAt(new Vec3(x, y, z)) as never);
        if (have === null) throw new Error(`the site is not loaded at the client at ${x},${y},${z}`);
        const same = liquidOf(want) ? liquidOf(want) === liquidOf(have) : vineOf(want) ? vineOf(want) === vineOf(have) : want === have || (/^minecraft:(cave_)?air$/.test(want) && /^minecraft:(cave_)?air$/.test(have));
        if (same) continue;
        cells++;
        (liquidOf(want) ? liquids : solids).push(`setblock ${x} ${y} ${z} ${want}`);
      }
    }
  }
  let n = 0;
  for (const cmd of [...solids, ...liquids]) {
    await nether(cmd);
    if (++n % 400 === 0) await new Promise((r) => setImmediate(r));
  }
  return cells;
}

/** The site laid in place (20d's), then the place's own ores set. */
async function layPlace(place: Place): Promise<string> {
  const bot = arena.bot;
  const site = readSite(SITE);
  const K = site.kept;
  const cx = Math.floor((K.x0 + K.x1) / 2);
  const cz = Math.floor((K.z0 + K.z1) / 2);
  await arena.cmd("effect give {bot} minecraft:resistance 600 4 true");
  await nether(`forceload add ${K.x0} ${K.z0} ${K.x1} ${K.z1}`);
  laid = true;
  await nether(`tp {bot} ${cx + 0.5} 128 ${cz + 0.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && bot.entity.position.y > 127 && Math.abs(bot.entity.position.x - cx - 0.5) < 2, "the bot on the Nether's roof", 30000);
  await sleep(1000);
  await eventually(() => !!bot.blockAt(new Vec3(K.x0, K.y0, K.z0)) && !!bot.blockAt(new Vec3(K.x1, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x0, K.y1, K.z1)) && !!bot.blockAt(new Vec3(K.x1, K.y0, K.z0)), "the site at the client", 60000);
  const passes: number[] = [];
  for (let pass = 0; pass < 6; pass++) {
    const n = await layDiff(site);
    passes.push(n);
    if (n === 0) break;
    await sleep(1500);
  }
  for (const o of place.ores) await nether(`setblock ${o.x} ${o.y} ${o.z} minecraft:nether_gold_ore`);
  await clearBox(site);
  return passes.join(",");
}

/** 20d's kit (z20g-s8 at 170.82), with `cobble` cobblestone in the bone's slot when more than 0. */
async function kit(cobble: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  const max = (name: string, d: number): number => bot.registry.itemsByName[name]?.maxDurability ?? d;
  const dmg = (name: string, share: number, d: number): string => `minecraft:${name}[minecraft:damage=${Math.round(max(name, d) * (1 - share))}]`;
  const worn: Array<[string, string]> = [
    ["head", `minecraft:golden_helmet[minecraft:damage=${HELMET_DAMAGE}]`],
    ["chest", dmg("iron_chestplate", 0.68, 240)],
    ["legs", dmg("iron_leggings", 0.66, 225)],
    ["feet", dmg("iron_boots", 0.61, 195)]
  ];
  for (const [slot, item] of worn) await arena.cmd(`item replace entity {bot} armor.${slot} with ${item}`);
  await arena.cmd(`item replace entity {bot} weapon.offhand with ${dmg("shield", 0.23, 336)}`);
  const hotbar = ["minecraft:melon_slice 4", dmg("iron_sword", 0.03, 250), dmg("stone_pickaxe", 0.5, 131), "minecraft:jungle_boat", dmg("iron_sword", 0.9, 250), "minecraft:crafting_table", "minecraft:crimson_roots 2", "minecraft:netherrack 64", "minecraft:netherrack 64"];
  for (let i = 0; i < hotbar.length; i++) await arena.cmd(`item replace entity {bot} hotbar.${i} with ${hotbar[i]}`);
  const rest = [
    "minecraft:shield", "minecraft:shield", "minecraft:cooked_porkchop 12", "minecraft:stick 3", "minecraft:coal 18", "minecraft:blackstone 12", "minecraft:oak_door 3", "minecraft:ender_pearl 2", "minecraft:flint_and_steel",
    "minecraft:feather 6", "minecraft:jungle_log 13", "minecraft:warped_nylium 1", "minecraft:iron_ingot 2", "minecraft:jungle_boat", "minecraft:gravel 16", "minecraft:warped_roots 2", "minecraft:blaze_rod 7", "minecraft:glowstone_dust 3",
    "minecraft:arrow 34", "minecraft:gold_nugget 22", "minecraft:cooked_beef 11", "minecraft:bow", "minecraft:jungle_planks 2", "minecraft:raw_iron 4", "minecraft:iron_helmet", "minecraft:water_bucket", cobble > 0 ? `minecraft:cobblestone ${cobble}` : "minecraft:bone 5"
  ];
  for (let i = 0; i < rest.length; i++) await arena.cmd(`item replace entity {bot} inventory.${i} with ${rest[i]}`);
  const last = cobble > 0 ? "cobblestone" : "bone";
  await eventually(() => bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === last) && bot.inventory.items().some((i) => i.name === "gold_nugget"), "the kit", 10000);
  bot.setQuickBarSlot(0);
}

const headNow = (bot: Bot): { name: string; uses: number } | null => {
  const h = bot.inventory.slots[5] as unknown as { name: string; durabilityUsed?: number; maxDurability?: number } | null;
  return h ? { name: h.name, uses: (h.maxDurability ?? HELMET_USES) - (h.durabilityUsed ?? 0) } : null;
};
const countOf = (bot: Bot, name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
const freeNow = (bot: Bot): number => bot.inventory.slots.slice(9, 45).filter((s) => !s).length;
/** What the drill follows every 2 s. */
const TRACKED = ["cobblestone", "blackstone", "netherrack", "furnace", "raw_iron", "stone_pickaxe", "wooden_pickaxe", "iron_pickaxe", "iron_ingot", "gold_nugget", "gold_ingot", "golden_helmet", "crafting_table", "jungle_planks", "jungle_log", "stick"];

interface Rep {
  place: string;
  arm: string;
  newAt: number | null;
  how: string;
  oldHelmet: string;
  after: string;
  pickaxesMade: number;
  stoneLeft: string;
  goldReactions: number;
  stripStops: string[];
  died: boolean;
}
const reps: Rep[] = [];

async function runRep(place: Place, arm: string, n: number): Promise<Rep> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.body.busy) arena.body.interrupt("20d2 rep start");
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  forgetCaution(bot);
  forgetNetherGold(bot);
  forgetHelmetAhead(bot);
  forgetRoom(bot);
  const passes = await layPlace(place);
  await kit(arm === "fix" ? COBBLE : 0);
  await nether(`tp {bot} ${place.bot.x} ${place.bot.y} ${place.bot.z} ${place.yaw} 10`);
  await eventually(() => bot.entity.position.distanceTo(new Vec3(place.bot.x, place.bot.y, place.bot.z)) < 0.8 && bot.entity.onGround, "the bot in its place", 20000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:saturation 1 20 true");
  await eventually(() => bot.health >= 20 && bot.food >= 20, "full health and food", 8000);
  await clearBox(readSite(SITE));
  resetWarpedForest(bot);
  keepNetherPortal(bot, PORTAL);
  setRoomAdvisor(bot, advisor);
  asked.length = 0;
  await sleep(1500);
  // The arm: 20d's knobs on in both; 20d2's off in the line.
  Object.assign(helmetAheadKnobs, knobsWere);
  Object.assign(cobbleKeepKnobs, cobbleWas);
  helmetAheadKnobs.ahead = "on";
  helmetAheadKnobs.room = "on";
  helmetAheadKnobs.hold = "on";
  const on = arm === "fix" ? "on" : "off";
  helmetAheadKnobs.far = on;
  helmetAheadKnobs.toss = on;
  helmetAheadKnobs.goldFirst = on;
  cobbleKeepKnobs.nether = on;
  const reading = helmetAheadNow(bot);
  const startReading = reading ? `worn ${reading.worn}, rest ${r1(reading.restMin)} min, due ${reading.due}` : "none";
  const near = goldOreAt(bot, new Map());
  const far = farOreAt(bot, new Map());
  const seen = `ore in sight within 16 ${near ? fmt(near) : "none"}, within 48 ${far ? `${fmt(far)} ${r1(bot.entity.position.distanceTo(new Vec3(far.x + 0.5, far.y + 0.5, far.z + 0.5)))} off` : "none"}`;

  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const counts = (): Record<string, number> => Object.fromEntries(TRACKED.map((k) => [k, countOf(bot, k)]));
  const start = counts();
  let last = start;
  const changes: string[] = [];
  let pickaxesMade = 0;
  const pickaxes = (c: Record<string, number>): number => c.stone_pickaxe + c.wooden_pickaxe + c.iron_pickaxe;
  const tracker = setInterval(() => {
    if (!bot.entity) return;
    const now = counts();
    const diff = TRACKED.filter((k) => now[k] !== last[k]).map((k) => `${k} ${last[k]}->${now[k]}`);
    if (diff.length > 0) changes.push(`${sec().toFixed(0)} [${reactingOf(bot) ?? (arena.body.busy ? "program" : "-")}] ${diff.join(", ")} (uses ${pickaxeUses(bot)})`);
    if (pickaxes(now) > pickaxes(last)) pickaxesMade += pickaxes(now) - pickaxes(last);
    last = now;
  }, 2000);
  let newAt: number | null = null;
  let died = false;
  const onDeath = (): void => void (died = true);
  const onTick = (): void => {
    const h = headNow(bot);
    if (newAt === null && h?.name === "golden_helmet" && h.uses > HELMET_USES - HELMET_DAMAGE) newAt = sec();
  };
  const reactions: string[] = [];
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${sec().toFixed(1)} ${d.name}${d.name === "nether_gold" ? ` (${String(d.why ?? "").slice(0, 300)})` : ""}`);
  const outcomes: string[] = [];
  const onEnd = (d: { name: string; outcome?: string }): void => {
    reactions.push(`${sec().toFixed(1)} ${d.name} -> ${String(d.outcome ?? "").slice(0, 600)} (at ${fmt(bot.entity.position)})`);
  };
  const gold: string[] = [];
  const onGold = (d: Record<string, unknown>): void => {
    // The make's words in full (the trace's reaction_end keeps 200 characters of the outcome).
    if (typeof d.made === "string") outcomes.push(d.made);
    gold.push(`${sec().toFixed(1)} ${JSON.stringify(d).slice(0, 360)}`);
  };
  const thrown: string[] = [];
  const onSpawn = (e: { name?: string; id: number; position?: Vec3 }): void => {
    if (e.name !== "item" || !e.position || !bot.entity || e.position.distanceTo(bot.entity.position) > 4) return;
    setTimeout(() => {
      const meta = (bot.entities[e.id] as unknown as { getDroppedItem?: () => { name: string } | null } | undefined)?.getDroppedItem?.();
      if (meta?.name === "golden_helmet") thrown.push(`${sec().toFixed(1)} at ${fmt(e.position as Vec3)}`);
    }, 200);
  };
  bot.on("death", onDeath);
  bot.on("physicsTick", onTick);
  bot.on("entitySpawn", onSpawn as never);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("nether_gold" as never, onGold as never);
  const programs: string[] = [];
  let stop = false;
  const loop = (async (): Promise<void> => {
    let k = 0;
    while (!stop && sec() * 1000 < WINDOW_MS && newAt === null) {
      const asked0 = Date.now();
      const left = Math.max(1000, WINDOW_MS - sec() * 1000);
      const out = await arena.body.runProgram(`await mc.wait(${Math.round(left)}); return "waited";`, { timeoutMs: Math.min(600_000, left + 30_000) }).catch((e: unknown) => ({ status: "threw", error: String(e) }) as never);
      const o = out as unknown as { status: string; error?: unknown };
      programs.push(`#${++k} ${((asked0 - t0) / 1000).toFixed(1)} s: ${o.status}`);
      if (died) break;
    }
  })();
  try {
    arena.body.reflexes.start();
    while (sec() * 1000 < WINDOW_MS && !died && !(newAt !== null && sec() > newAt + AFTER_NEW_MS / 1000)) await sleep(250);
  } finally {
    stop = true;
    if (arena.body.busy) arena.body.interrupt("20d2 window over");
    await loop.catch(() => undefined);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    if (arena.body.busy) arena.body.interrupt("20d2 window over");
    clearInterval(tracker);
    bot.removeListener("death", onDeath);
    bot.removeListener("physicsTick", onTick);
    bot.removeListener("entitySpawn", onSpawn as never);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("nether_gold" as never, onGold as never);
  }
  const end = counts();
  if (pickaxes(end) > pickaxes(last)) pickaxesMade += pickaxes(end) - pickaxes(last);
  const h = headNow(bot);
  const how = newAt === null ? "-" : gold.some((g) => /"farOre"/.test(g)) ? "far walk" : gold.some((g) => /"strip"/.test(g)) ? "strip" : "ore in sight";
  // The swap's words in full (the reaction's outcome), what the throw said, the golden helmets carried at the end and the items seen.
  const outcome = outcomes.find((o) => /put on over the worn one/.test(o)) ?? "";
  const said = /put on over the worn one \(([^)]*\)?)\)/.exec(outcome)?.[1] ?? "";
  const oldHelmet = newAt === null ? "-" : `${said || "said nothing"}; carried at the end ${end.golden_helmet}, thrown items seen ${thrown.length}${thrown.length > 0 ? ` (${thrown.join(", ")})` : ""}`;
  const stripStops = gold.filter((g) => /"strip":"[a-z]+","rackOnly"/.test(g)).map((g) => (/"stopped":"([^"]{0,90})/.exec(g)?.[1] ?? "?"));
  const rep: Rep = {
    place: place.name,
    arm,
    newAt,
    how,
    oldHelmet,
    after: h ? `${h.name} ${h.uses} uses` : "nothing",
    pickaxesMade,
    stoneLeft: `cobblestone ${start.cobblestone}->${end.cobblestone}, blackstone ${start.blackstone}->${end.blackstone}`,
    goldReactions: reactions.filter((r) => / nether_gold \(/.test(r)).length,
    stripStops,
    died
  };
  const at = (t: number | null): string => (t === null ? "never" : `${t.toFixed(1)} s`);
  console.log(
    `HELMET20D2 ${arm} ${place.name} ${n}: new helmet ${at(newAt)} (${how}); old helmet ${oldHelmet}; head now ${rep.after}; pickaxes made ${pickaxesMade}, uses now ${pickaxeUses(bot)}; ${rep.stoneLeft}; nuggets ${start.gold_nugget}->${end.gold_nugget}; free slots ${freeNow(bot)}; gold reactions ${rep.goldReactions}; strips ${stripStops.length}: ${stripStops.join(" / ")}${died ? "; DIED" : ""}; at the start: ${startReading}; ${seen}; laid ${passes} || programs: ${programs.join(" | ")} || room asked: ${asked.join(" | ") || "never"} || carried: ${changes.join(" | ").slice(0, 2500)} || reactions: ${reactions.join(" | ").slice(0, 3000)} || gold: ${gold.join(" | ").slice(0, 2500)}`
  );
  reps.push(rep);
  return rep;
}

test("20d2: z20g-s8's places with the run's kit: the line's 20d against the far ore, the cobblestone kept and the old helmet thrown out", { timeout: 8 * 3_600_000 }, async () => {
  const places = PLACES.filter((p) => ONLY.length === 0 || ONLY.includes(p.name));
  for (let i = 0; i < REPS; i++) {
    for (const place of places) {
      const arms = i % 2 === 0 ? ARMS : [...ARMS].reverse();
      for (const arm of arms) await runRep(place, arm, i + 1);
    }
  }
  for (const place of places) {
    for (const arm of ARMS) {
      const rs = reps.filter((r) => r.place === place.name && r.arm === arm);
      const t = (v: number | null): string => (v === null ? "-" : v.toFixed(1));
      console.log(
        `HELMET20D2 SUM ${place.name} ${arm}: ${rs.length} reps; new helmet within ${WINDOW_MS / 1000} s ${rs.filter((r) => r.newAt !== null).length} of ${rs.length} (at ${rs.map((r) => t(r.newAt)).join(",")} s; ${rs.map((r) => r.how).join(",")}); old helmet ${rs.map((r) => r.oldHelmet).join(" / ")}; pickaxes made ${rs.map((r) => r.pickaxesMade).join(",")}; ${rs.map((r) => r.stoneLeft).join(" / ")}; gold reactions ${rs.map((r) => r.goldReactions).join(",")}; dead ${rs.filter((r) => r.died).length}`
      );
    }
  }
});
