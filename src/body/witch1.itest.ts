// Round witch1 on the server (docs/phases/witch1.md, unnamedHarm.ts, ownCell.ts): tobycm10's run 12 (5659.7 s, "Toby was slain
// by Witch using magic"). A witch came down after the bot into its shaft at night, the walls closed the cell over both (a
// block of cobbled deepslate over the head), and its potions killed the bot there: poison at 5638.1 (741 ticks), Weakness at
// 5641.1, the bot's blows of 2 from 5643.5 (the bunker's fight inside, weakened), the witch drinking its healing seven
// times, the last harming splash at 5659.1. cell1's fight in the own cell did not begin: a potion's hurt names no one, so
// the witch in the cell "attacked" the bot by cell1's read of the hits (recentHits) never, and the low-health flight ran,
// stalled and walled in where it stood.
//
// The drill, in the arena in the sky: ground of cobbled deepslate three thick round the bot (its top three above the bot's
// feet), the bot on the arena's floor in a hole one wide in it, night, easy. The bot in iron armour with a shield, an iron
// sword in the hand, an iron pickaxe, 8 cooked beef, 32 cobbled deepslate; health 17, food 17. A witch with its AI summoned
// into the bot's own cell. The run's two potions (the witch's first two throws there) given by command in their order and
// spacing: poison for 37 s (the run's 741 ticks) at once, Weakness I for 90 s 2.95 s after it; then the reflexes started. The
// drill so begins where the run's bot was: in a flight (the poison counted as lost puts the low-health flight's line over 17,
// and that branch comes before the defend in the tick) with the witch in its cell and an unnamed harm just taken. The witch
// throws its own potions from about 3 s after its summon (poisoned and weakened: harming, which names it) and drinks when
// hurt, as the run's did. Measured from the poison for WITCH1_WATCH_MS (default 45 s), one MEASURE line a rep: dead or alive
// and when, the lowest health and the end's, the effects the bot was given with their times, the hurts (named or not), the
// bot's strikes at the witch and those that landed with its health after each, when the witch was dead, the reactions with
// their outcomes, the fights of the own cell.
// Cases (WITCH1_CASES, a comma list; default "run,shaft,rim"; not WITCH1, which is the knob of unnamedHarm.ts):
//   run:    the run's cell: the hole two deep with a block over the head (the recording at the low flight's start, 5639.6:
//           the four sides at the feet and the head and the roof cobbled deepslate).
//   shaft:  the hole three deep, open above (the task's words: the bot's shaft).
//           Arms (WITCH1_ARMS; default "line,fix"): "line", unnamedHarmKnobs.on off (the witch's harm counts for nothing);
//           "fix", the round's. WITCH1_REPS reps an arm (default 2), the arms in turn. Only "fix" asserts (the fight of the
//           own cell begun, the witch struck at and dead, the bot alive); WITCH1_ASSERT=0 only measures.
//   rim:    the narrowing kept (only a mob in the bot's own cell): the shaft, the witch on its rim (beside the hole, a block
//           over the bot's head), the run's potions, the knob on: no fight of the own cell begins. One rep, the fix arm only.
//   idle:   (not in the default list) the run's cell with no potion given: the witch summoned into the cell of a bot that is
//           in no reaction. The first measure of the round: the defend answers it at once ("attacked by witch", its first
//           blow 0.3 s after the summon) and kills it in 3 s in both arms, before its first throw. Measured only.
// Run: npm run test:file -- src/body/witch1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { forgetCaution } from "./caution";
import { stopNavigation } from "./nav";
import { ownCellKnobs } from "./ownCell";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { unnamedHarmKnobs } from "./unnamedHarm";
import { setWallDrops } from "./wallHold";
import { forgetHeldWalls } from "./wallsBeside";

const ONLY = (process.env.WITCH1_CASES ?? "run,shaft,rim").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = ONLY.length > 0 ? ONLY : ["run", "shaft", "rim"];
const ARMS = (process.env.WITCH1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "fix");
const REPS = Math.max(1, Number(process.env.WITCH1_REPS ?? 2));
const WATCH_MS = Number(process.env.WITCH1_WATCH_MS ?? 45_000);
const CHECK = process.env.WITCH1_ASSERT !== "0";
const r1 = (n: number): number => Math.round(n * 10) / 10;

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const knobsWere = { ...unnamedHarmKnobs };
const cellKnobsWere = { ...ownCellKnobs };
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const everything = (): string => {
  const lo = arena.at(-12, -1, -12);
  return `@e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=24,dy=12,dz=24]`;
};

before(async () => {
  arena = await openArena("WitchBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`WITCH1 difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  Object.assign(unnamedHarmKnobs, knobsWere);
  Object.assign(ownCellKnobs, cellKnobsWere);
  arena?.body.reflexes.stop();
  if (arena) stopHits(arena.bot);
  arena?.bot.clearControlStates();
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  await ow(`kill ${everything()}`).catch(() => undefined);
  await sleep(1000);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

async function quiet(): Promise<void> {
  const bot = arena.bot;
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  setReacting(bot, null);
  stopNavigation(bot);
  bot.clearControlStates();
  forgetHeldWalls(bot);
  setWallDrops(bot, null);
  if (bot.health <= 0 || !bot.entity) await eventually(() => bot.health > 0 && !!bot.entity, "respawned", 20_000).catch(() => undefined);
}

const BLOCK = "cobbled_deepslate";

/**
 * The place: cobbled deepslate three thick (y 0 to 2) round the bot's column, which stays open (a hole one wide and three
 * deep, the bot on the arena's floor in it); `roofed`: the column's top cell (y 2) shut too, a block over the bot's head.
 */
async function site(roofed: boolean): Promise<void> {
  const bot = arena.bot;
  const fills: Array<[number, number, number, number]> = [[-5, -5, -1, 5], [1, -5, 5, 5], [0, -5, 0, -1], [0, 1, 0, 5]];
  for (const [x0, z0, x1, z1] of fills) {
    const lo = arena.at(x0, 0, z0);
    const hi = arena.at(x1, 2, z1);
    await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:${BLOCK}`);
  }
  if (roofed) {
    const roof = arena.at(0, 2, 0);
    await ow(`setblock ${roof.x} ${roof.y} ${roof.z} minecraft:${BLOCK}`);
  }
  const name = (dx: number, dy: number, dz: number): string | undefined => {
    const p = arena.at(dx, dy, dz);
    return bot.blockAt(new Vec3(p.x, p.y, p.z))?.name;
  };
  await eventually(() => name(0, 2, 1) === BLOCK && name(-1, 0, 0) === BLOCK && name(0, 0, 0) === "air" && name(0, 1, 0) === "air" && name(0, 2, 0) === (roofed ? BLOCK : "air"), "the hole at the client", 10_000);
  const feet = arena.at(0, 0, 0);
  await ow(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - (feet.x + 0.5)) < 0.1 && Math.abs(bot.entity.position.z - (feet.z + 0.5)) < 0.1 && Math.abs(bot.entity.position.y - feet.y) < 0.1, "the bot in the hole", 10_000);
}

/**
 * The kit: food brought to `food` and the health to `health` first (a generic damage, no armour on yet: a magic one would be
 * a harm that names no one, which the fix reads), then iron armour, a shield in the off hand, an iron sword in the hand, an
 * iron pickaxe, 8 cooked beef, 32 cobbled deepslate.
 */
async function kit(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= food, "food down", 15_000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:generic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.3) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"], ["hotbar.0", "iron_sword"], ["hotbar.1", "iron_pickaxe"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => bot.inventory.slots.filter((i) => i && /^iron_|^shield$/.test(i.name)).length >= 7, "the armed kit", 8000);
  bot.setQuickBarSlot(0);
  await h.give("cooked_beef", 8);
  await h.give(BLOCK, 32);
  forgetCaution(bot);
}

const IN_CELL = "witch1in";
const witchIds = (): Set<number> => new Set(Object.values(arena.bot.entities).filter((e) => e.name === "witch").map((e) => e.id));

/** A witch with its AI summoned at (x, y, z), tagged IN_CELL; its entity id at the client. */
async function summonWitch(x: number, y: number, z: number): Promise<number> {
  const bot = arena.bot;
  const before = witchIds();
  const out = await ow(`summon minecraft:witch ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} {PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${IN_CELL}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "witch" && !before.has(e.id)), "the witch at the client", 5000);
  const witch = Object.values(bot.entities).find((e) => e.name === "witch" && !before.has(e.id));
  if (!witch) throw new Error("no witch seen");
  return witch.id;
}

interface Measured {
  died: boolean;
  strikesAtIt: number;
  /** The fights of the own cell that began (the body's `own_cell` event). */
  begun: number;
  dead: boolean;
  lowest: number;
}

/** The run's second throw came this long after its first (the recording: poison 5638.11, weakness 5641.06). */
const WEAKNESS_AFTER_MS = 2950;

/**
 * One rep: the place, the kit, the witch in the cell (`rim`: on the hole's rim), the run's two potions by command (`potions`),
 * the reflexes; measured.
 */
async function rep(label: string, arm: string, roofed: boolean, rim: boolean, potions = true): Promise<Measured> {
  const bot = arena.bot;
  Object.assign(unnamedHarmKnobs, knobsWere, { on: arm !== "line" });
  Object.assign(ownCellKnobs, cellKnobsWere);
  await quiet();
  await arena.reset();
  await ow(`kill ${everything()}`);
  await site(roofed);
  await kit(17, 17);
  await arena.cmd("time set 18000");
  const feet = arena.at(0, 0, 0);
  await ow(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5} 180 0`);
  await sleep(300);
  setReacting(bot, null);
  forgetCaution(bot);
  const deaths0 = deaths;
  const health0 = bot.health;

  const reactions: Array<{ name: string; at: number; why: string; ms?: number; outcome?: string }> = [];
  const onStart = (d: { name: string; why?: string }): void => void reactions.push({ name: d.name, at: Date.now(), why: String(d.why ?? "") });
  const onEnd = (d: { name: string; outcome?: string }): void => {
    const open = [...reactions].reverse().find((r) => r.name === d.name && r.outcome === undefined);
    if (open) {
      open.ms = Date.now() - open.at;
      open.outcome = String(d.outcome ?? "");
    }
  };
  bot.on("reaction_start" as never, onStart as never);
  bot.on("reaction_end" as never, onEnd as never);
  let witchId = -1;
  let t0 = 0;
  const hurts: string[] = [];
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const health = (data as { health?: number[] }).health;
    hurts.push(`${r1((Date.now() - t0) / 1000)}:${String((data as { damage?: unknown }).damage)}${(data as { cause?: unknown }).cause ? "(named)" : ""}${health ? `>${health[1]}` : ""}`);
  });
  const effects: string[] = [];
  const onEffect = (entity: { id?: number } | undefined, effect: { id: number; amplifier?: number; duration?: number }): void => {
    if (!bot.entity || entity?.id !== bot.entity.id || t0 === 0) return;
    const name = (bot.registry as unknown as { effects?: Record<number, { name?: string }> }).effects?.[effect.id]?.name ?? String(effect.id);
    effects.push(`${r1((Date.now() - t0) / 1000)}:${name}${effect.amplifier ? ` ${effect.amplifier + 1}` : ""}/${effect.duration ?? "?"}`);
  };
  bot.on("entityEffect" as never, onEffect as never);
  const strikes: number[] = [];
  let otherStrikes = 0;
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: { id?: number }, ...more: never[]) => {
    if (target?.id === witchId) strikes.push(Date.now() - t0);
    else otherStrikes += 1;
    return (attack as (...a: unknown[]) => unknown)(target, ...more);
  }) as typeof bot.attack;
  let deadAt = -1;
  const onDead = (e: { id: number }): void => {
    if (e.id === witchId && deadAt < 0) deadAt = Date.now() - t0;
  };
  bot.on("entityDead" as never, onDead as never);
  const begun: string[] = [];
  const onOwnCell = (what: unknown): void => void begun.push(`${r1((Date.now() - t0) / 1000)} ${String(what).slice(0, 200)}`);
  bot.on("own_cell" as never, onOwnCell as never);
  const landed: number[] = [];
  const hp: string[] = [];
  const onHurt = (e: { id: number }): void => {
    if (e.id !== witchId) return;
    const at = Date.now() - t0;
    landed.push(at);
    setTimeout(() => hp.push(`${r1(at / 1000)}:${typeof bot.entities[witchId]?.health === "number" ? r1(bot.entities[witchId].health as number) : "?"}`), 120);
  };
  bot.on("entityHurt" as never, onHurt as never);
  let lowest = bot.health;
  let diedAt = -1;
  let weakness: ReturnType<typeof setTimeout> | null = null;
  const sample = setInterval(() => {
    if (!bot.entity) return;
    lowest = Math.min(lowest, bot.health);
    if (deaths > deaths0 && diedAt < 0) diedAt = Date.now() - t0;
  }, 50);
  try {
    const p = bot.entity.position;
    // rim: beside the hole on the ground's top (y 3), a block over the bot's head, the witch with a clear look down at it.
    const spot = rim ? arena.at(0, 3, -1) : null;
    witchId = spot ? await summonWitch(spot.x + 0.5, spot.y, spot.z + 0.5) : await summonWitch(p.x, p.y, p.z);
    if (potions) {
      // The witch's first throw of the run (poison, 741 ticks), and its second (Weakness I, 90 s) 2.95 s after it.
      t0 = Date.now();
      await arena.cmd("effect give {bot} minecraft:poison 37 0");
      const poisonId = (bot.registry as unknown as { effectsByName?: Record<string, { id: number }> }).effectsByName?.Poison?.id;
      await eventually(() => poisonId !== undefined && !!(bot.entity.effects as unknown as Record<number, unknown>)[poisonId], "the poison at the client", 3000).catch(() => undefined);
      const given = Date.now();
      weakness = setTimeout(() => void arena.cmd("effect give {bot} minecraft:weakness 90 0").catch(() => undefined), Math.max(0, WEAKNESS_AFTER_MS - (given - t0)));
    } else t0 = Date.now();
    arena.body.reflexes.start();
    const until = t0 + WATCH_MS;
    while (Date.now() < until && deaths === deaths0) {
      if (deadAt >= 0 && Date.now() - t0 > deadAt + 3000) break;
      await sleep(100);
    }
    await sleep(300);
  } finally {
    clearInterval(sample);
    if (weakness) clearTimeout(weakness);
    bot.attack = attack;
    stopHits(bot);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("entityDead" as never, onDead as never);
    bot.removeListener("own_cell" as never, onOwnCell as never);
    bot.removeListener("entityHurt" as never, onHurt as never);
    bot.removeListener("entityEffect" as never, onEffect as never);
    arena.body.interrupt("the rep's end");
    await quiet();
  }
  const died = deaths > deaths0;
  const said = reactions.map((r) => `${r1((r.at - t0) / 1000)} ${r.name} ${r.ms ?? "?"}ms [${r.why.slice(0, 80)}] -> ${(r.outcome ?? "(cut)").slice(0, 300)}`);
  const shown = said.length > 8 ? [...said.slice(0, 5), `(${said.length - 7} more)`, ...said.slice(-2)] : said;
  console.log(
    `MEASURE witch1 ${label} died=${died}${died ? ` diedAt=${r1(diedAt / 1000)}s` : ""} health=${r1(health0)} lowest=${died ? 0 : r1(lowest)} end=${died ? 0 : r1(bot.health)} effects=[${effects.join(",")}] hurts=${hurts.length} [${hurts.join(",")}] strikesAtIt=${strikes.length} [${strikes.map((b) => r1(b / 1000)).join(",")}] landed=${landed.length} hp=[${hp.join(",")}] otherStrikes=${otherStrikes} begun=${begun.length} witchDeadAt=${deadAt < 0 ? "-" : `${r1(deadAt / 1000)}s`} reactions=${reactions.length} | ${shown.join(" || ")}`
  );
  if (begun.length > 0) console.log(`MEASURE witch1 ${label} own_cell: ${begun.join(" || ")}`);
  await ow(`kill ${everything()}`).catch(() => undefined);
  return { died, strikesAtIt: strikes.length, begun: begun.length, dead: deadAt >= 0, lowest: died ? 0 : lowest };
}

for (const which of ["run", "shaft"] as const) {
  if (!CASES.includes(which)) continue;
  for (let n = 1; n <= REPS; n++) {
    for (const arm of ARMS) {
      test(`witch1 ${which} ${arm} rep ${n}: a witch in the bot's own cell ${which === "run" ? "under the block over its head (the run's)" : "in its shaft three deep"}, the run's poison and weakness, the bot in iron at 17: fought or not, alive or not`, { timeout: 240_000 }, async () => {
        const m = await rep(`case=${which} arm=${arm} rep=${n}`, arm, which === "run", false);
        if (CHECK && arm === "fix") {
          assert.ok(m.begun > 0, "the fight in the own cell began");
          assert.ok(m.strikesAtIt > 0, "the witch in the bot's own cell struck at");
          assert.ok(m.dead, "the witch in the bot's own cell dead");
          assert.equal(m.died, false, "alive");
        }
      });
    }
  }
}

if (CASES.includes("idle")) {
  for (const arm of ARMS) {
    test(`witch1 idle ${arm}: a witch summoned into the run's cell of a bot in no reaction, no potion given: measured only`, { timeout: 240_000 }, async () => {
      await rep(`case=idle arm=${arm} rep=1`, arm, true, false, false);
    });
  }
}

if (CASES.includes("rim")) {
  test("witch1 rim: a witch on the shaft's rim, not in the bot's own cell, the run's potions, the knob on: no fight of the own cell", { timeout: 240_000 }, async () => {
    const m = await rep("case=rim arm=fix rep=1", "fix", false, true);
    if (CHECK) assert.equal(m.begun, 0, "no fight of the own cell against a mob outside it");
  });
}
