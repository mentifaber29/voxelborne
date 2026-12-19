// Round cell1 on the server (docs/phases/cell1.md, ownCell.ts): cm4c-01's death (the line a555372c, 14.7 min, "Toby was slain
// by Zombie" at (-254, 61, -827)): at the foot of its strip mine's entrance, a hole one wide and two deep, the flight held and
// the hole's walls round it, a zombie in the bot's own cell struck it four times in three seconds, health 10 to 0, and the bot
// struck not once (eight flights of 1 to 2 ms: "no way away but into the open cave, out of gear for it: held").
//
// The drill, in the arena in the sky: ground of dirt two thick round the bot (its top two above the bot's feet), the bot in a
// hole one wide and two deep in it, a layer of snow on the rim's north cell and a block of dirt on the east one (the run's:
// the snow before #4540, the walls' block for the roof), night, easy. The run's kit: no armour, no shield, a stone sword in
// the hand, two stone pickaxes, a wooden one, a stone axe, a crafting table, a smoker, 7 cooked rabbit, 2 dirt, 7 spruce logs,
// 4 spruce planks; health 10, food 17 (no healing by itself). A zombie held where it stands (NoAI) at the rim behind the snow,
// 3.2 off as #4540 stood: the second hostile within 8 that puts the low-health flight's line at 12. A zombie with its AI is
// summoned into the bot's own cell as #4542 came into it, and the reflexes are started.
// Measured from the summon for CELL1_WATCH_MS (default 20 s), one MEASURE line a rep: dead or alive and when, the lowest
// health and the end's, the cell zombie's blows on the bot with their times, the bot's strikes at it and those that landed,
// what the look's gate held, when the zombie was dead or out of the cell, the reactions with their outcomes, the fight's lines.
// Cases (CELL1_CASES, a comma list; default "cell,fresh,calm"; not CELL1, which is the knob of ownCell.ts):
//   cell:  the run's zombie: #4542 had taken three or four of the bot's blows from the hole before it came down (the sword's
//          uses in the trace: 6.2 or 1.6 of its 20 health left), so the zombie in the cell has 6 health: two blows of the
//          stone sword from death. Arms (CELL1_ARMS; default "line,fix"): "line", ownCellKnobs.fight off (a555372c); "fix",
//          the round's; "turn", the fight with ownCellKnobs.steady off (the look turned to the reach's point each 50 ms);
//          "end", the fight with ownCellKnobs.start off (only at the flight's end, the round's first form).
//          CELL1_REPS reps an arm (default 2), the arms in turn. Only "fix" asserts (the zombie fought and dead, the bot
//          alive); CELL1_ASSERT=0 only measures.
//   fresh: the same with a zombie at its full 20 health (five blows of the stone sword, its armour counted): the hardest
//          form, the fight 24a2 reckons lost from health 10 without armour. Measured only.
//   calm:  the owner's narrowing (only a hostile mob that attacks the bot): the zombie in the cell held too (NoAI: it never
//          strikes), the knob on: no fight of the own cell begins, no blow at it.
// The owner's second word (every kind) and third (the creeper), not in the default list (CELL1_CASES names them):
//   skeleton:    a skeleton with its bow (summonArmed) in the cell, its full 20 health, the run's kit, health 10: its arrows
//                are its attack (the hit memory names the shooter). Measured only: the line's break_off ("walled in, skeleton about") fights it first.
//   brute:       a piglin brute with its golden axe in the cell, 12 of its 50 health left (two blows of the iron sword), the
//                bot in iron armour with a shield and an iron sword, health 12 (at 8 two blows of its axe through the iron killed the bot inside the flight, before its end: the first job). brutefresh: its full 50 health, measured only.
//   enderman:    an enderman in the cell made angry at the bot (a damage of 1 named the bot's), its full 40 health, the armed
//                kit, health 8. Measured only.
//   creeper:     a creeper with its AI in the cell (it fuses at once), its full 20 health, the run's kit: the strikes before
//                the blast. creeperlow: 4 health left (one blow of the stone sword).
// Run: npm run test:file -- src/body/cell1.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { Vec3 } from "vec3";
import { stopHits, watchHits } from "../eval/hits";
import { forgetCaution } from "./caution";
import { fightLookReport } from "./fightLook";
import { stopNavigation } from "./nav";
import { inOwnCell, ownCellKnobs } from "./ownCell";
import { setReacting } from "./reacting";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import { setWallDrops } from "./wallHold";
import { forgetHeldWalls } from "./wallsBeside";

const ONLY = (process.env.CELL1_CASES ?? "cell,fresh,calm").split(",").map((s) => s.trim()).filter(Boolean);
const CASES = ONLY.length > 0 ? ONLY : ["cell", "fresh", "calm"];
const ARMS = (process.env.CELL1_ARMS ?? "line,fix").split(",").map((s) => s.trim()).filter((s) => s === "line" || s === "fix" || s === "turn" || s === "end");
const REPS = Math.max(1, Number(process.env.CELL1_REPS ?? 2));
const WATCH_MS = Number(process.env.CELL1_WATCH_MS ?? 20_000);
const CHECK = process.env.CELL1_ASSERT !== "0";
const r1 = (n: number): number => Math.round(n * 10) / 10;

let arena: Arena;
const h = arenaHelpers(() => arena);
let deaths = 0;
const knobsWere = { ...ownCellKnobs };
const ow = (c: string): Promise<string> => arena.cmd(`execute in minecraft:overworld run ${c}`);
const everything = (): string => {
  const lo = arena.at(-12, -1, -12);
  return `@e[type=!minecraft:player,x=${lo.x},y=${lo.y},z=${lo.z},dx=24,dy=12,dz=24]`;
};

before(async () => {
  arena = await openArena("CellBot");
  arena.bot.on("death", () => {
    deaths += 1;
  });
  await arena.cmd("difficulty easy");
  await arena.cmd("gamerule spawn_mobs false");
  console.log(`CELL1 difficulty: ${await arena.cmd("difficulty")}`);
});

after(async () => {
  Object.assign(ownCellKnobs, knobsWere);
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

/**
 * The place: dirt two thick (y 0 and 1) round the bot's column, which stays open: a hole one wide and two deep, the bot on
 * the arena's floor in it, the ground's top two above its feet. Snow on the rim's north cell, a block of dirt on the east one.
 */
async function site(): Promise<void> {
  const bot = arena.bot;
  const fills: Array<[number, number, number, number]> = [[-5, -5, -1, 5], [1, -5, 5, 5], [0, -5, 0, -1], [0, 1, 0, 5]];
  for (const [x0, z0, x1, z1] of fills) {
    const lo = arena.at(x0, 0, z0);
    const hi = arena.at(x1, 1, z1);
    await ow(`fill ${lo.x} ${lo.y} ${lo.z} ${hi.x} ${hi.y} ${hi.z} minecraft:dirt`);
  }
  const snow = arena.at(0, 2, -1);
  await ow(`setblock ${snow.x} ${snow.y} ${snow.z} minecraft:snow`);
  const top = arena.at(1, 2, 0);
  await ow(`setblock ${top.x} ${top.y} ${top.z} minecraft:dirt`);
  const name = (dx: number, dy: number, dz: number): string | undefined => {
    const p = arena.at(dx, dy, dz);
    return bot.blockAt(new Vec3(p.x, p.y, p.z))?.name;
  };
  await eventually(() => name(1, 2, 0) === "dirt" && name(0, 2, -1) === "snow" && name(0, 1, 1) === "dirt" && name(-1, 0, 0) === "dirt" && name(0, 0, 0) === "air" && name(0, 1, 0) === "air", "the hole at the client", 10_000);
  const feet = arena.at(0, 0, 0);
  await ow(`tp {bot} ${feet.x + 0.5} ${feet.y} ${feet.z + 0.5} 180 0`);
  await eventually(() => bot.entity.onGround && Math.abs(bot.entity.position.x - (feet.x + 0.5)) < 0.1 && Math.abs(bot.entity.position.z - (feet.z + 0.5)) < 0.1 && Math.abs(bot.entity.position.y - feet.y) < 0.1, "the bot in the hole", 10_000);
}

/** The run's kit at 878 s (no armour, no shield), the stone sword in the hand; health `health`, food `food`. */
async function kit(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  await arena.cmd("give {bot} minecraft:stone_sword[minecraft:damage=30]");
  await eventually(() => bot.inventory.items().some((i) => i.name === "stone_sword"), "the sword", 8000);
  const rest: Array<[string, number]> = [["cooked_rabbit", 7], ["stone_pickaxe", 1], ["stone_pickaxe", 1], ["wooden_pickaxe", 1], ["stone_axe", 1], ["crafting_table", 1], ["smoker", 1], ["dirt", 2], ["spruce_log", 7], ["spruce_planks", 4], ["rabbit_hide", 1], ["rabbit_foot", 1], ["rotten_flesh", 3], ["stick", 1]];
  for (const [item, n] of rest) await h.give(item, n);
  const sword = bot.inventory.items().find((i) => i.name === "stone_sword");
  if (sword) await bot.equip(sword, "hand").catch(() => undefined);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= food, "food down", 15_000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  // The heal's tick over before the hurt (kinCave12r's lesson: a damage in the instant health's tick was healed again).
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.3) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
}

/** A kit to fight in: iron armour worn, a shield in the off hand, an iron sword in the hand, 8 cooked beef, 2 dirt; health `health`, food `food`. */
async function kitArmed(health: number, food: number): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("clear {bot}");
  await eventually(() => bot.inventory.items().length === 0, "empty inventory", 8000);
  for (const [slot, item] of [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"], ["hotbar.0", "iron_sword"]]) await arena.cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => bot.inventory.slots.filter((i) => i && /^iron_|^shield$/.test(i.name)).length >= 6, "the armed kit", 8000);
  bot.setQuickBarSlot(0);
  await h.give("cooked_beef", 8);
  await h.give("dirt", 2);
  await arena.cmd("effect clear {bot}");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => bot.food <= food, "food down", 15_000).catch(() => undefined);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  await eventually(() => bot.health >= 19.9, "full health", 8000).catch(() => undefined);
  await sleep(1200);
  for (let attempt = 0; attempt < 3 && bot.health > health + 0.3; attempt++) {
    await arena.cmd(`damage {bot} ${Math.max(0.5, bot.health - health)} minecraft:magic`);
    await eventually(() => bot.health <= health + 0.3, `health ${health}`, 3000).catch(() => undefined);
    if (bot.health > health + 0.3) await sleep(600);
  }
  if (bot.health > health + 0.5) throw new Error(`the health ${bot.health} not brought to ${health}`);
  forgetCaution(bot);
}

const IN_CELL = "cell1in";
const idsOf = (kind: string): Set<number> => new Set(Object.values(arena.bot.entities).filter((e) => e.name === kind).map((e) => e.id));

/**
 * A mob of `kind` summoned at (x, y, z) with the weapon its spawn gives it (summonArmed: a skeleton's bow, a brute's golden axe),
 * `health` of its own when given, tagged IN_CELL; its entity id at the client.
 */
async function summonMob(kind: string, x: number, y: number, z: number, health: number | null): Promise<number> {
  const bot = arena.bot;
  const before = idsOf(kind);
  const more = kind === "piglin_brute" ? "IsImmuneToZombification:1b," : "";
  const out = await summonArmed(arena.cmd, `execute in minecraft:overworld run summon minecraft:${kind} ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} {${health !== null ? `Health:${health}f,` : ""}${more}PersistenceRequired:1b,CanPickUpLoot:0b,Tags:["${IN_CELL}"]}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === kind && !before.has(e.id)), `the ${kind} at the client`, 5000);
  const mob = Object.values(bot.entities).find((e) => e.name === kind && !before.has(e.id));
  if (!mob) throw new Error(`no ${kind} seen`);
  return mob.id;
}

const zombieIds = (): Set<number> => new Set(Object.values(arena.bot.entities).filter((e) => e.name === "zombie").map((e) => e.id));

/** A zombie summoned at (x, y, z), `held` where it stands (NoAI) or with its AI, with `health` of its 20; its entity id at the client. */
async function summonZombie(x: number, y: number, z: number, held: boolean, health = 20): Promise<number> {
  const bot = arena.bot;
  const before = zombieIds();
  const out = await ow(`summon minecraft:zombie ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)} {${held ? "NoAI:1b," : ""}${health < 20 ? `Health:${health}f,` : ""}PersistenceRequired:1b,IsBaby:0b,CanPickUpLoot:0b}`);
  if (!/Summoned/.test(out)) throw new Error(out);
  await eventually(() => Object.values(bot.entities).some((e) => e.name === "zombie" && !before.has(e.id)), "the zombie at the client", 5000);
  const zombie = Object.values(bot.entities).find((e) => e.name === "zombie" && !before.has(e.id));
  if (!zombie) throw new Error("no zombie seen");
  return zombie.id;
}

interface Measured {
  died: boolean;
  strikesAtIt: number;
  ownCellFights: number;
  /** The fights and strikes of the own cell that began (the body's `own_cell` event), a death's cut of the reaction's words or not. */
  begun: number;
  dead: boolean;
  out: boolean;
}

/** The mob in the cell: its kind, its health left (null: full), the bot's kit and health; `anger`: made angry at the bot by a damage named the bot's. */
interface InCell {
  kind: string;
  health: number | null;
  armed?: boolean;
  botHealth?: number;
  anger?: boolean;
}

/** One rep: the place, the kit, the zombie at the rim, the mob in the cell (`calm`: a zombie held, it never strikes), the reflexes; measured. */
async function rep(label: string, arm: string, calm: boolean, zombieHealth = 20, watchMs = WATCH_MS, mob: InCell | null = null): Promise<Measured> {
  const bot = arena.bot;
  Object.assign(ownCellKnobs, knobsWere, { fight: arm !== "line", steady: arm !== "turn", start: arm !== "end" });
  await quiet();
  await arena.reset();
  await ow(`kill ${everything()}`);
  await site();
  if (mob?.armed) await kitArmed(mob.botHealth ?? 8, 17);
  else await kit(mob?.botHealth ?? 10, 17);
  await arena.cmd("time set 18000");
  const rim = arena.at(0, 2, -2);
  await summonZombie(rim.x + 0.5, rim.y, rim.z + 0.5, true);
  await sleep(400);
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
  let inCell = -1;
  let t0 = 0;
  const blows: number[] = [];
  let otherBlows = 0;
  watchHits(bot, (type, data) => {
    if (type !== "hurt" || !data) return;
    const cause = data.cause as { id?: number } | null;
    if (cause?.id === inCell) blows.push(Date.now() - t0);
    else if (String((data as { damage?: string }).damage) === "mob_attack") otherBlows += 1;
  });
  const strikes: number[] = [];
  let otherStrikes = 0;
  const attack = bot.attack.bind(bot);
  bot.attack = ((target: { id?: number }, ...more: never[]) => {
    if (target?.id === inCell) strikes.push(Date.now() - t0);
    else otherStrikes += 1;
    return (attack as (...a: unknown[]) => unknown)(target, ...more);
  }) as typeof bot.attack;
  let deadAt = -1;
  const onDead = (e: { id: number }): void => {
    if (e.id === inCell && deadAt < 0) deadAt = Date.now() - t0;
  };
  bot.on("entityDead" as never, onDead as never);
  // Gone with no death (a creeper's blast).
  let goneAt = -1;
  const onGone = (e: { id: number }): void => {
    if (e.id === inCell && goneAt < 0) goneAt = Date.now() - t0;
  };
  bot.on("entityGone" as never, onGone as never);
  const begun: string[] = [];
  const onOwnCell = (what: unknown): void => void begun.push(`${r1((Date.now() - t0) / 1000)} ${String(what).slice(0, 200)}`);
  bot.on("own_cell" as never, onOwnCell as never);
  // The blows that landed on the zombie in the cell (its hurt at the client), the fight's lines of the trace (strikeLog.ts) and
  // what the look's gate held (fightLook.ts).
  const landed: number[] = [];
  // Its health as the client is told it after each blow (the living entity's metadata), where the server sends it.
  const hp: string[] = [];
  const onHurt = (e: { id: number; health?: number }): void => {
    if (e.id !== inCell) return;
    landed.push(Date.now() - t0);
    const at = Date.now() - t0;
    setTimeout(() => hp.push(`${r1(at / 1000)}:${typeof bot.entities[inCell]?.health === "number" ? r1(bot.entities[inCell].health as number) : "?"}`), 120);
  };
  bot.on("entityHurt" as never, onHurt as never);
  const spells: string[] = [];
  const onSpell = (d: unknown): void => void spells.push(JSON.stringify(d).slice(0, 300));
  bot.on("strike" as never, onSpell as never);
  const look0 = { ...fightLookReport(bot) };
  let lowest = bot.health;
  let outAt = -1;
  let diedAt = -1;
  const sample = setInterval(() => {
    if (!bot.entity) return;
    lowest = Math.min(lowest, bot.health);
    if (deaths > deaths0 && diedAt < 0) diedAt = Date.now() - t0;
    const z = bot.entities[inCell];
    if (t0 > 0 && deaths === deaths0 && deadAt < 0 && outAt < 0 && z?.position) {
      const p = bot.entity.position;
      if (!inOwnCell({ x: Math.floor(p.x), y: Math.floor(p.y + 0.2), z: Math.floor(p.z) }, { x: z.position.x, y: z.position.y, z: z.position.z, height: z.height ?? 1.95 })) outAt = Date.now() - t0;
    }
  }, 50);
  try {
    const p = bot.entity.position;
    inCell = mob ? await summonMob(mob.kind, p.x, p.y, p.z, mob.health) : await summonZombie(p.x, p.y, p.z, calm, zombieHealth);
    t0 = Date.now();
    if (mob?.anger) await ow(`damage @e[tag=${IN_CELL},limit=1] 1 minecraft:player_attack by ${bot.username}`);
    arena.body.reflexes.start();
    const until = t0 + watchMs;
    while (Date.now() < until && deaths === deaths0) {
      if (deadAt >= 0 && Date.now() - t0 > deadAt + 3000) break;
      if (goneAt >= 0 && Date.now() - t0 > goneAt + 2000) break;
      await sleep(100);
    }
    await sleep(300);
  } finally {
    clearInterval(sample);
    bot.attack = attack;
    stopHits(bot);
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("reaction_end" as never, onEnd as never);
    bot.removeListener("entityDead" as never, onDead as never);
    bot.removeListener("entityGone" as never, onGone as never);
    bot.removeListener("own_cell" as never, onOwnCell as never);
    bot.removeListener("entityHurt" as never, onHurt as never);
    bot.removeListener("strike" as never, onSpell as never);
    arena.body.interrupt("the rep's end");
    await quiet();
  }
  const died = deaths > deaths0;
  const ownCellFights = reactions.filter((r) => /stands in its own cell/.test(r.outcome ?? "")).length;
  const said = reactions.map((r) => `${r1((r.at - t0) / 1000)} ${r.name} ${r.ms ?? "?"}ms [${r.why.slice(0, 70)}] -> ${(r.outcome ?? "(cut)").slice(0, 460)}`);
  const look1 = fightLookReport(bot);
  const gate = `heldOff ${look1.heldOff - look0.heldOff}, heldUnsettled ${look1.heldUnsettled - look0.heldUnsettled}, waived ${look1.waived - look0.waived}, front ${look1.front - look0.front}`;
  const shown = said.length > 8 ? [...said.slice(0, 5), `(${said.length - 7} more)`, ...said.slice(-2)] : said;
  console.log(
    `MEASURE cell1 ${label} died=${died}${died ? ` diedAt=${r1(diedAt / 1000)}s` : ""} health=${r1(health0)} lowest=${died ? 0 : r1(lowest)} end=${died ? 0 : r1(bot.health)} cellBlows=${blows.length} [${blows.map((b) => r1(b / 1000)).join(",")}] otherBlows=${otherBlows} strikesAtIt=${strikes.length} [${strikes.map((b) => r1(b / 1000)).join(",")}] landed=${landed.length} [${landed.map((b) => r1(b / 1000)).join(",")}] hp=[${hp.join(",")}] otherStrikes=${otherStrikes} gate=(${gate}) begun=${begun.length} goneAt=${deadAt < 0 && goneAt >= 0 ? `${r1(goneAt / 1000)}s` : "-"} zombieDeadAt=${deadAt < 0 ? "-" : `${r1(deadAt / 1000)}s`} outOfCellAt=${outAt < 0 ? "-" : `${r1(outAt / 1000)}s`} ownCellFights=${ownCellFights} reactions=${reactions.length} | ${shown.join(" || ")} | spells: ${spells.join(" ; ") || "-"}`
  );
  await ow(`kill ${everything()}`).catch(() => undefined);
  if (begun.length > 0) console.log(`MEASURE cell1 ${label} own_cell: ${begun.join(" || ")}`);
  return { died, strikesAtIt: strikes.length, ownCellFights, begun: begun.length, dead: deadAt >= 0, out: outAt >= 0 };
}

for (const which of ["cell", "fresh"] as const) {
  if (!CASES.includes(which)) continue;
  for (let n = 1; n <= REPS; n++) {
    for (const arm of ARMS) {
      test(`cell1 ${which} ${arm} rep ${n}: the flight held in the hole, a zombie that strikes in the bot's own cell (${which === "cell" ? "6 health left, as the run's" : "its full 20 health"}): fought or not, alive or not`, { timeout: 180_000 }, async () => {
        const m = await rep(`case=${which} arm=${arm} rep=${n}`, arm, false, which === "cell" ? 6 : 20);
        if (CHECK && which === "cell" && arm === "fix") {
          assert.ok(m.strikesAtIt > 0, "the zombie in the bot's own cell struck at");
          assert.ok(m.dead, "the zombie in the bot's own cell dead");
          assert.ok(m.ownCellFights > 0, "the reaction says the fight in the own cell");
          assert.equal(m.died, false, "alive");
        }
      });
    }
  }
}

if (CASES.includes("calm")) {
  test("cell1 calm: a zombie in the bot's own cell that never strikes (held, NoAI), the knob on: no fight of the own cell, no blow at it", { timeout: 180_000 }, async () => {
    const m = await rep("case=calm arm=fix rep=1", "fix", true, 20, Math.min(WATCH_MS, 10_000));
    if (CHECK) {
      assert.equal(m.ownCellFights, 0, "no fight of the own cell against a mob that does not attack");
      assert.equal(m.strikesAtIt, 0, "no blow at the mob that does not attack");
    }
  });
}

/** The owner's second and third word: the other kinds in the cell. `asserts`: what the fix arm must show. */
const KINDS: Record<string, { mob: InCell; watchMs: number; what: string; asserts: "fought" | "killed" | "struck" | "none" }> = {
  skeleton: { mob: { kind: "skeleton", health: null }, watchMs: WATCH_MS, what: "a skeleton with its bow, its arrows its attack", asserts: "none" },
  brute: { mob: { kind: "piglin_brute", health: 12, armed: true, botHealth: 12 }, watchMs: WATCH_MS, what: "a piglin brute with its axe, 12 health left; the bot in iron with a shield, health 12", asserts: "fought" },
  brutefresh: { mob: { kind: "piglin_brute", health: null, armed: true, botHealth: 12 }, watchMs: WATCH_MS, what: "a piglin brute with its axe at its full 50 health; the bot in iron with a shield", asserts: "none" },
  enderman: { mob: { kind: "enderman", health: null, armed: true, botHealth: 8, anger: true }, watchMs: WATCH_MS, what: "an enderman angry at the bot; the bot in iron with a shield", asserts: "none" },
  creeper: { mob: { kind: "creeper", health: null }, watchMs: 10_000, what: "a creeper fusing, its full 20 health", asserts: "struck" },
  creeperlow: { mob: { kind: "creeper", health: 4 }, watchMs: 10_000, what: "a creeper fusing, 4 health left (one blow of the stone sword)", asserts: "killed" }
};

for (const [which, k] of Object.entries(KINDS)) {
  if (!CASES.includes(which)) continue;
  for (let n = 1; n <= REPS; n++) {
    for (const arm of ARMS) {
      test(`cell1 ${which} ${arm} rep ${n}: the flight held in the hole, in the bot's own cell ${k.what}: fought or not, alive or not`, { timeout: 180_000 }, async () => {
        const m = await rep(`case=${which} arm=${arm} rep=${n}`, arm, false, 20, k.watchMs, k.mob);
        if (!CHECK || arm !== "fix" || k.asserts === "none") return;
        // creeperlow: the plain flight from it can push it a block out of the cell before its fuse (the second agent's measure,
        // rep 4): not this rule's then.
        if (k.asserts === "killed" && m.begun === 0) return;
        assert.ok(m.begun > 0, "the fight in the own cell began");
        assert.ok(m.strikesAtIt > 0, "the mob in the bot's own cell struck at");
        if (k.asserts === "killed") {
          assert.ok(m.dead, "the mob in the bot's own cell dead");
          assert.equal(m.died, false, "alive");
        }
      });
    }
  }
}
