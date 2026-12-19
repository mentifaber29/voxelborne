// Round 20d on the server (docs/phases/20d.md): z20g-s8 (main 58b554ce, server 8, z1-dragon-from-nothing, vanilla perception)
// wore its golden helmet down in a warped forest of the Nether, 7 rods and 2 to 5 pearls carried, 22 gold nuggets, the inventory
// full; nothing made a new one before it broke at 194.23 (the watch acts only with none worn); after the break the watch's
// strips stopped on the full inventory (194.6, 200.6, 202.6) or 20 s in for the model's next program (196.8, 198.8), and
// piglins killed it at 205.4 without gold. The owner's word (2026-12-04): a new one in time, by the formula of its uses left
// against the Nether time still expected (helmetAhead.ts).
//
// The places are laid from server 8's world saved at the death, read offline with regionSite.ts from world.z20g-s8-death/DIM-1
// (fixture 20d-z20g-s8-forest, x 1150..1260, y 25..85, z -1735..-1650), in place (the server's own Nether round it is the same
// seed's):
//  - forest: where the formula comes due in the run (170.83, the helmet at 13 uses, its own wear 0.92 a minute): the bot at
//            (1190.5, 69, -1710.5) on the warped nylium, nether gold ore 5 off in the rock (not in sight: the watch strips).
//  - break:  where it broke (194.23): the bot at (1238.5, 36, -1672.5) on the nylium, no ore in sight (the run's watch went for
//            strips here), ores 8 to 10 under the floor.
// The kit: z20g-s8's at 170.82 (the trace's state, hotbar and equipment): iron armour worn and the shield, the golden helmet at
// 12 uses (the formula's mark at the runs' median wear of 0.8 a minute: 15 minutes left; the test has no 10 minutes to read its
// own), 22 gold nuggets, 7 blaze rods, 2 ender pearls, a stone pickaxe at half, a crafting table, all 36 slots full. The visit's
// portal kept at the run's (496, 68, -1002): 991 blocks back. Health and food 20; natural spawning off; easy; vanilla
// perception. A scripted room advisor names what the run's model named (the Nether's plants and blocks, glowstone dust).
// The model's programs: a wait (cuttable, as its pearlHunt was) begun at once, and the next program begun the moment one ends
// (the run's model's turns), until the rep's window ends (HELMET20D_MS, default 600 s, the 12 uses' 15 minutes cut short; the
// line's HELMET20D_LINE_MS, default 120 s: nothing acts on it) or 5 s after a new helmet went on; then two blows of 48
// (mob_attack, 12 uses of armour each; the bot under Resistance V) show what the helmet worn would have met.
// Arms (HELMET20D_ARMS, default "line,nohold,fix"; the order turned every other rep):
//   line    helmetAheadKnobs all off: the watch as at 58b554ce (nothing while a golden helmet is worn);
//   nohold  ahead and room on, hold off: the new helmet in time, the next program stops it after 20 s (Body.settled);
//   fix     all on: the next program waits for the gold to the reaction's end.
// One HELMET20D line a rep: when the new helmet went on, the helmet worn after the blows (broken or its uses), the nuggets, the
// reactions, the programs' starts and how long each waited, the room thrown. Env: HELMET20D_PLACES (default forest,break),
// HELMET20D_REPS (default 3).
// Run: npx tsx tools/coordinator/lockrun.ts 8 "20d helmet" --limit 120 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/helmetAhead20d.itest.ts
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { bowKitKnobs } from "./bowKit";
import { forgetCaution } from "./caution";
import { forgetHelmetAhead, helmetAheadKnobs, helmetAheadNow } from "./helmetAhead";
import { forgetRoom } from "./makeRoom";
import { forgetNetherGold } from "./netherGold";
import { OPEN, VANILLA, setPerception } from "./perception";
import { setReacting } from "./reacting";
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
/** The golden helmet's uses (77) and its damage at the rep's start: 12 uses left. */
const HELMET_USES = 77;
const HELMET_DAMAGE = 65;
/** The blows after the window: 2 of 48 (12 uses of armour each). */
const BLOWS = [48, 48];

interface Place {
  name: string;
  bot: P;
  yaw: number;
  ms: number;
}
const PLACES: Place[] = [
  { name: "forest", bot: { x: 1190.5, y: 69, z: -1710.5 }, yaw: 0, ms: 600_000 },
  { name: "break", bot: { x: 1238.5, y: 36, z: -1672.5 }, yaw: 0, ms: 600_000 }
];
const LINE_MS = Number(process.env.HELMET20D_LINE_MS ?? 120_000);
/** After a new helmet went on, the window ends this much later. */
const AFTER_NEW_MS = 5000;

const ONLY = (process.env.HELMET20D_PLACES ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const ARMS = (process.env.HELMET20D_ARMS ?? "line,nohold,fix").split(",").map((s) => s.trim()).filter(Boolean);
const REPS = Math.max(1, Number(process.env.HELMET20D_REPS ?? 3));

const knobsWere = { ...helmetAheadKnobs };
let arena: Arena;
const nether = (c: string): Promise<string> => inDim("the_nether", c);
let laid = false;

/** What the run's model threw out when asked (194.67, 198.86): the Nether's plants and blocks, glowstone dust, magma. */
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
  arena = await openArena("Helmet20d");
  useArena(arena);
  setPerception(arena.bot, VANILLA);
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  arena?.body.reflexes.stop();
  arena?.bot.clearControlStates();
  Object.assign(helmetAheadKnobs, knobsWere);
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

/** Every mob and item of the box and round it. */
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

/** The fixture's cells the client sees otherwise, set (solids first, liquids last) (15b's layDiff). */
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

/** The site laid in place (the bot on the Nether's roof over it meanwhile, its chunks at the client). */
async function layPlace(): Promise<string> {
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
  await clearBox(site);
  return passes.join(",");
}

/** z20g-s8's kit at 170.82 (state, hotbar, equipment of the trace), the golden helmet at 12 uses: all 36 slots full. */
async function kit(): Promise<void> {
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
    "minecraft:arrow 34", "minecraft:gold_nugget 22", "minecraft:cooked_beef 11", "minecraft:bow", "minecraft:jungle_planks 2", "minecraft:raw_iron 4", "minecraft:iron_helmet", "minecraft:water_bucket", "minecraft:bone 5"
  ];
  for (let i = 0; i < rest.length; i++) await arena.cmd(`item replace entity {bot} inventory.${i} with ${rest[i]}`);
  await eventually(() => bot.inventory.slots[5]?.name === "golden_helmet" && bot.inventory.slots[45]?.name === "shield" && bot.inventory.items().some((i) => i.name === "bone") && bot.inventory.items().some((i) => i.name === "gold_nugget"), "the kit", 10000);
  bot.setQuickBarSlot(0);
}

const headNow = (bot: Bot): { name: string; uses: number } | null => {
  const h = bot.inventory.slots[5] as unknown as { name: string; durabilityUsed?: number; maxDurability?: number } | null;
  return h ? { name: h.name, uses: (h.maxDurability ?? HELMET_USES) - (h.durabilityUsed ?? 0) } : null;
};
const countOf = (bot: Bot, name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((n, i) => n + i.count, 0);
const freeNow = (bot: Bot): number => bot.inventory.slots.slice(9, 45).filter((s) => !s).length;

interface Rep {
  place: string;
  arm: string;
  newAt: number | null;
  after: string;
  broke: boolean;
  nuggets: string;
  waits: number[];
  heldUp: number;
  goldReactions: number;
  died: boolean;
  lowest: number;
}
const reps: Rep[] = [];

async function runRep(placeIn: Place, arm: string, n: number): Promise<Rep> {
  const bot = arena.bot;
  const place = arm === "line" ? { ...placeIn, ms: LINE_MS } : placeIn;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  if (arena.body.busy) arena.body.interrupt("20d rep start");
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  if (bot.health <= 0) await eventually(() => bot.health > 0, "the respawn", 20000);
  forgetCaution(bot);
  forgetNetherGold(bot);
  forgetHelmetAhead(bot);
  forgetRoom(bot);
  const passes = await layPlace();
  await kit();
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
  // The arm.
  Object.assign(helmetAheadKnobs, knobsWere);
  helmetAheadKnobs.ahead = arm === "line" ? "off" : "on";
  helmetAheadKnobs.room = arm === "line" ? "off" : "on";
  helmetAheadKnobs.hold = arm === "fix" ? "on" : "off";
  const reading = helmetAheadNow(bot);
  const startReading = reading ? `worn ${reading.worn}, need ${reading.needUses}, rest ${r1(reading.restMin)} min, way ${reading.way}, due ${reading.due}` : "none";

  const t0 = Date.now();
  const sec = (): number => (Date.now() - t0) / 1000;
  const nuggets0 = countOf(bot, "gold_nugget");
  const free0 = freeNow(bot);
  let newAt: number | null = null;
  let died = false;
  let lowest = bot.health;
  const onDeath = (): void => void (died = true);
  const onTick = (): void => {
    if (bot.health > 0) lowest = Math.min(lowest, bot.health);
    const h = headNow(bot);
    if (newAt === null && h?.name === "golden_helmet" && h.uses > HELMET_USES - HELMET_DAMAGE) newAt = sec();
  };
  const reactions: string[] = [];
  const onStart = (d: { name: string; why?: string }): void => void reactions.push(`${sec().toFixed(1)} ${d.name}${d.name === "nether_gold" ? ` (${String(d.why ?? "").slice(0, 260)})` : ""}`);
  const onEnd = (d: { name: string; outcome?: string }): void => void reactions.push(`${sec().toFixed(1)} ${d.name} -> ${String(d.outcome ?? "").slice(0, 500)} (at ${fmt(bot.entity.position)})`);
  const gold: string[] = [];
  const onGold = (d: Record<string, unknown>): void => void gold.push(`${sec().toFixed(1)} ${JSON.stringify(d).slice(0, 400)}`);
  bot.on("death", onDeath);
  bot.on("physicsTick", onTick);
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  bot.on("nether_gold" as never, onGold as never);
  // The programs: each begun the moment the one before ends; its wait for the body (Body.settled) measured by its start.
  const programs: string[] = [];
  const waits: number[] = [];
  let stop = false;
  const loop = (async (): Promise<void> => {
    let k = 0;
    while (!stop && sec() * 1000 < place.ms && newAt === null) {
      const asked0 = Date.now();
      let began: number | null = null;
      const watch = setInterval(() => {
        if (began === null && arena.body.busy) began = Date.now();
      }, 50);
      const left = Math.max(1000, place.ms - sec() * 1000);
      const out = await arena.body.runProgram(`await mc.wait(${Math.round(left)}); return "waited";`, { timeoutMs: Math.min(600_000, left + 30_000) }).catch((e: unknown) => ({ status: "threw", error: String(e) }) as never);
      clearInterval(watch);
      const waited = ((began ?? Date.now()) - asked0) / 1000;
      if (k > 0) waits.push(waited);
      const o = out as unknown as { status: string; error?: unknown };
      programs.push(`#${++k} asked ${((asked0 - t0) / 1000).toFixed(1)} s, began after ${waited.toFixed(1)} s: ${o.status}${o.status !== "ok" ? ` (${String((o.error as { message?: string } | undefined)?.message ?? o.error ?? "").slice(0, 140)})` : ""}`);
      if (died) break;
    }
  })();
  try {
    arena.body.reflexes.start();
    while (sec() * 1000 < place.ms && !died && !(newAt !== null && sec() > newAt + AFTER_NEW_MS / 1000)) await sleep(250);
  } finally {
    stop = true;
    if (arena.body.busy) arena.body.interrupt("20d window over");
    await loop.catch(() => undefined);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
    if (arena.body.busy) arena.body.interrupt("20d window over");
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("nether_gold" as never, onGold as never);
  }
  const before = headNow(bot);
  // The blows: what the helmet worn would have met (Resistance V: no harm to the bot, the armour worn down as by a mob).
  await arena.cmd("effect give {bot} minecraft:resistance 30 4 true");
  await sleep(500);
  for (const b of BLOWS) {
    await arena.cmd(`damage {bot} ${b} minecraft:mob_attack`);
    await sleep(1500);
  }
  await sleep(500);
  bot.removeListener("physicsTick", onTick);
  bot.removeListener("death", onDeath);
  if (died) await eventually(() => bot.health > 0, "the respawn", 20000).catch(() => undefined);
  const h = headNow(bot);
  const broke = h?.name !== "golden_helmet";
  const heldUp = reactions.filter((r) => /nether_gold -> stopped: it held up the next program/.test(r)).length;
  const goldReactions = reactions.filter((r) => / nether_gold \(/.test(r)).length;
  const rep: Rep = {
    place: place.name,
    arm,
    newAt,
    after: h ? `${h.name} ${h.uses} uses` : "nothing",
    broke,
    nuggets: `${nuggets0} -> ${countOf(bot, "gold_nugget")}`,
    waits,
    heldUp,
    goldReactions,
    died,
    lowest
  };
  const at = (t: number | null): string => (t === null ? "never" : `${t.toFixed(1)} s`);
  console.log(
    `HELMET20D ${arm} ${place.name} ${n}: new helmet ${at(newAt)}; before the blows ${before ? `${before.name} ${before.uses} uses` : "nothing"}, after ${rep.after}${broke ? " (BROKE)" : ""}; golden helmets carried ${countOf(bot, "golden_helmet")}; nuggets ${rep.nuggets}, gold_ingot ${countOf(bot, "gold_ingot")}; free slots ${free0} -> ${freeNow(bot)}; gold reactions ${goldReactions}, held up ${heldUp}; lowest health ${lowest.toFixed(1)}${died ? ", DIED" : ""}; bot now ${fmt(bot.entity.position)}; reading at the start: ${startReading}; laid ${passes} || programs: ${programs.join(" | ")} || room asked: ${asked.join(" | ") || "never"} || reactions: ${reactions.join(" | ").slice(0, 2400)} || gold: ${gold.join(" | ").slice(0, 1600)}`
  );
  reps.push(rep);
  return rep;
}

test("20d: z20g-s8's worn golden helmet in its warped forest: the line goes on to break, the fix makes a new one in time", { timeout: 6 * 3_600_000 }, async () => {
  const places = PLACES.filter((p) => ONLY.length === 0 || ONLY.includes(p.name)).map((p) => (process.env.HELMET20D_MS ? { ...p, ms: Number(process.env.HELMET20D_MS) } : p));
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
        `HELMET20D SUM ${place.name} ${arm}: ${rs.length} reps; new helmet at ${rs.map((r) => t(r.newAt)).join(",")} s (${rs.filter((r) => r.newAt !== null).length} of ${rs.length}); after the blows ${rs.map((r) => r.after).join(", ")}; broke ${rs.filter((r) => r.broke).length} of ${rs.length}; nuggets ${rs.map((r) => r.nuggets).join(", ")}; gold reactions ${rs.map((r) => r.goldReactions).join(",")}; held up ${rs.map((r) => r.heldUp).join(",")}; next programs waited max ${rs.map((r) => Math.max(0, ...r.waits).toFixed(1)).join(",")} s; dead ${rs.filter((r) => r.died).length}; lowest ${rs.map((r) => r.lowest.toFixed(1)).join(",")}`
      );
    }
  }
});
