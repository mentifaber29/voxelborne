// Round 5r on the server: one mob that strikes at hand is fought with the shield; from a dangerous group
// the bot runs first, through or past the mobs if that is the way, and walls in only where the terrain
// leaves no way out (the owner's direction); and the next shield on at once when the one in the off
// hand breaks (the owner's three shields).
// Needs a running server (npm run server:up).
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";
import { walledCells } from "./breakOff";
import { placedBlocks } from "./placed";
import { readyShield } from "./shield";
import { openArena, type Arena } from "./testing/arena";
import { fillIn, inDim, useArena } from "./testing/falls";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";
import { summonArmed } from "./testing/spawnHand";
import type { Vec3 } from "vec3";

let arena: Arena;
const h = arenaHelpers(() => arena);

before(async () => {
  arena = await openArena("MeleeRuleBot");
  useArena(arena);
  // old3 (docs/phases/old3.md): natural spawning off (set back after), as in most server tests. The Nether site at (1100, 40, 1000)
  // is spawnable ground, dark under its barriers: a piglin on it failed breakOff's cleanup at its start (F1), and wither skeletons
  // spawned on it during meleeRule's corridors (F2: 7 at the open corridor's start where 5 were summoned, 8 by its pillar, 10 in
  // the sealed one).
  await arena.cmd("gamerule spawn_mobs false");
});

after(async () => {
  await arena?.cmd("gamerule spawn_mobs true").catch(() => undefined);
  // The corridor's mobs gone (the arena's reset clears only the overworld's box).
  await inDim("the_nether", `kill @e[type=!minecraft:player,x=${W.x - W.half - 1},y=${W.top - 2},z=${W.z - W.half - 1},dx=${2 * W.half + 2},dy=12,dz=${2 * W.half + 2}]`).catch(() => undefined);
  arena?.body.reflexes.stop();
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

beforeEach(async () => {
  arena.body.reflexes.stop();
  await arena.body.reflexes.settled();
  await arena.reset();
  walledCells(arena.bot).length = 0;
  placedBlocks(arena.bot).length = 0;
});

const reflexLines = (cursor: number): string[] => arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`] : []));
const alive = (name: string): boolean => Object.values(arena.bot.entities).some((e) => e.name === name && (e as { health?: number }).health !== 0);

/** The full kit as the runs carry it: iron armour, a sword, three shields (one in the off hand), blocks and food. */
async function kit(): Promise<void> {
  await h.wearIron();
  await h.give("iron_sword");
  await h.give("shield", 3);
  await h.give("cobblestone", 40);
  await h.give("cooked_beef", 16);
  await readyShield(arena.bot);
}

/** Health down to `to` with the hunger bar below 18 (no regeneration meanwhile). */
async function lowHealth(to: number): Promise<void> {
  await arena.cmd("effect give {bot} minecraft:hunger 4 255 true");
  await eventually(() => arena.bot.food <= 15, "food down", 15000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd(`damage {bot} ${Math.round(arena.bot.health - to)} minecraft:generic`);
  await eventually(() => arena.bot.health <= to + 0.5, `health ${to}`);
}

/** Runs the reflexes for up to `ms` or until `done`, the reactions they start recorded. */
async function withReflexes(ms: number, done: () => boolean): Promise<{ started: string[]; lines: string[] }> {
  const bot = arena.bot;
  const started: string[] = [];
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${data.name}: ${data.why}`);
  };
  bot.on("reaction_start" as never, onStart as never);
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    const until = Date.now() + ms;
    while (Date.now() < until && !done() && bot.health > 0) await sleep(250);
    // The reaction under way ends first, for its line (a break-off waits in its walls until 8 s quiet, at most 40 s).
    await eventually(() => arena.body.reflexes.reacting === null || bot.health <= 0, "the reaction over", 45000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return { started, lines: reflexLines(cursor) };
}

describe("one mob that strikes at hand against a group (5r)", () => {
  test("one alone at hand at low health (a hoglin, no shooter about): fought with the shield, not run from nor walled in", async () => {
    await kit();
    await lowHealth(7);
    const o = arena.at(0, 0, 0);
    await h.run(`summon minecraft:hoglin ${o.x + 0.5} ${o.y} ${o.z - 1.5} {PersistenceRequired:1b,IsImmuneToZombification:1b}`);
    await eventually(() => alive("hoglin"), "the hoglin");
    const { started, lines } = await withReflexes(20000, () => !alive("hoglin"));
    console.log(`ONE ALONE health ${Math.round(arena.bot.health)}; hoglin ${alive("hoglin") ? "alive" : "dead"}; started ${JSON.stringify(started)}; ${lines.map((l) => l.slice(0, 200)).join(" | ")}`);
    assert.ok(started.length > 0, "no reaction");
    assert.match(started[0], /^fight_close: .*hoglin/, JSON.stringify(started));
    assert.ok(!started.some((s) => s.startsWith("flee") || s.startsWith("break_off") || s.startsWith("take_cover")), JSON.stringify(started));
    assert.ok(lines.some((l) => /fight_close: .*(the shield between its swings|hits)/.test(l)), lines.join(" | "));
    assert.ok(arena.bot.health > 0, "alive");
  });

});

/**
 * A walled-in Nether site (as breakOff.itest's): a netherrack floor 41 across at `top`-1, air above it
 * to top+8, barriers round it and over it.
 */
async function wideNetherSite(x: number, z: number, top: number, half: number): Promise<void> {
  await inDim("the_nether", `forceload add ${x - half - 1} ${z - half - 1} ${x + half + 1} ${z + half + 1}`);
  await fillIn("the_nether", { x: x - half - 1, y: top - 2, z: z - half - 1 }, { x: x + half + 1, y: top + 9, z: z + half + 1 }, "minecraft:barrier");
  await fillIn("the_nether", { x: x - half, y: top, z: z - half }, { x: x + half, y: top + 8, z: z + half }, "minecraft:air");
  await fillIn("the_nether", { x: x - half, y: top - 1, z: z - half }, { x: x + half, y: top - 1, z: z + half }, "minecraft:netherrack");
}

// breakOff.itest's site: its mobs killed at each corridor's start and at the file's end (the five
// skeletons left there once failed two breakOff tests after this file; at 1300 the Nether's own
// piglins spawned into the pens).
const W = { x: 1100, z: 1000, top: 40, half: 20 };

/**
 * The corridor (a fortress's is 3 wide inside): the site's south part solid netherrack 4 high, a
 * corridor 3 wide and 3 high cut into it from the open ground north of it (z 995 and less) to the bot's
 * end at z 1003. `behind`: "closed" (the corridor ends at the bot), "open" (it goes on south to a second
 * open ground at z 1012 to 1019), "sealed" (its north end closed too: no way out through the terrain).
 */
async function corridor(behind: "closed" | "open" | "sealed"): Promise<void> {
  await wideNetherSite(W.x, W.z, W.top, W.half);
  // The last test's mobs gone (the arena's reset clears only the overworld's box).
  // old3b (docs/phases/old3b.md, open points): killed with the bot in the Nether, in the site's far corner, until neither the server
  // nor the client knows one. Killed while the bot was in the overworld (beforeEach's reset), the last case's mobs were not all
  // gone: back at the corridor's end the bot met them again where they had stood, with their old ids, as the five were summoned or
  // a moment after (job T3: "client 10" at the five's count, the server's 5 and the last case's five ids at their last places; job
  // T4: the server's 5 and the client's 5 at the count, then the flight's "9 wither_skeleton (nearest 0.2)" where the last case had
  // killed the bot). The flight counted them (the open corridor's 6, 8 and 9 where 5 were summoned, on both arms of old3b's knobs),
  // and one in the walls' north cell left it open ("north a wither_skeleton in it", the bot dead).
  const bot = arena.bot;
  await inDim("the_nether", `tp ${bot.username} ${W.x + W.half - 1.5} ${W.top} ${W.z - W.half + 1.5}`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.z - (W.z - W.half + 1.5)) < 0.6 && bot.entity.onGround, "in the site's far corner", 20000);
  // Two looks in a row with none, 1.5 s apart (they came back a moment after the bot); the health full again after.
  const until = Date.now() + 30000;
  let clean = 0;
  for (let round = 1; clean < 2; round++) {
    await inDim("the_nether", `kill @e[type=!minecraft:player,${siteBox()}]`);
    await sleep(1500);
    const left = String(await inDim("the_nether", `execute if entity @e[type=!minecraft:player,${siteBox()}]`).catch((e: unknown) => String(e))).trim();
    // The client's look over the server's box (T9: a sphere of twice the half wider than it read a mob outside the box on a kept server).
    const seen = Object.values(bot.entities).filter((e) => e !== bot.entity && e.type !== "player" && inSiteBox(e.position));
    clean = !/passed/i.test(left) && seen.length === 0 ? clean + 1 : 0;
    if (round > 2 && clean === 2) console.log(`CLEARED after ${round} kills`);
    if (clean < 2 && Date.now() > until) {
      const what = seen.map((e) => `${e.name ?? e.type}@(${e.position.x.toFixed(1)}, ${e.position.y.toFixed(1)}, ${e.position.z.toFixed(1)})`).join(" ");
      throw new Error(`the last case's mobs still in the site after ${round} kills: the server "${left}", the client ${seen.length} ${what}`);
    }
  }
  await arena.cmd("effect give {bot} minecraft:instant_health 1 10 true");
  const y0 = W.top;
  await fillIn("the_nether", { x: W.x - W.half, y: y0, z: W.z - 4 }, { x: W.x + W.half, y: y0 + 3, z: W.z + W.half }, "minecraft:netherrack");
  await fillIn("the_nether", { x: W.x - 1, y: y0, z: W.z - 4 }, { x: W.x + 1, y: y0 + 2, z: W.z + 3 }, "minecraft:air");
  if (behind === "open") {
    await fillIn("the_nether", { x: W.x - 1, y: y0, z: W.z + 4 }, { x: W.x + 1, y: y0 + 2, z: W.z + 11 }, "minecraft:air");
    await fillIn("the_nether", { x: W.x - W.half, y: y0, z: W.z + 12 }, { x: W.x + W.half, y: y0 + 3, z: W.z + W.half }, "minecraft:air");
  }
  if (behind === "sealed") await fillIn("the_nether", { x: W.x - 1, y: y0, z: W.z - 5 }, { x: W.x + 1, y: y0 + 2, z: W.z - 5 }, "minecraft:netherrack");
}

/** The bot at the corridor's south end, five wither skeletons (stone swords) between it and the open ground north (`back` blocks farther north). */
async function botAndFive(back = 0): Promise<void> {
  const bot = arena.bot;
  // 12m: facing the five (north; the game's yaw 180): the reflexes know the mobs in view, heard with an open line or hitting
  // (mobKnown.ts); with its back to them the bot knew only those it had heard by then (the flight the same, its why "3").
  await inDim("the_nether", `tp ${bot.username} ${W.x + 0.5} ${W.top} ${W.z + 3.5} 180 0`);
  await eventually(() => String(bot.game.dimension).includes("nether") && Math.abs(bot.entity.position.z - (W.z + 3.5)) < 0.6 && bot.entity.onGround, "at the corridor's end", 20000);
  await eventually(() => bot.blockAt(bot.entity.position.offset(0, -1, 0))?.name === "netherrack", "the corridor at the client", 8000);
  for (const [dx, dz] of [[-1, -1], [1, -1], [0, -2], [-1, -3], [1, -3]]) {
    await summonArmed((command) => inDim("the_nether", command), `summon minecraft:wither_skeleton ${W.x + dx + 0.5} ${W.top} ${W.z + dz - back + 0.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
  }
  await eventually(() => Object.values(bot.entities).filter((e) => e.name === "wither_skeleton" && e.position.distanceTo(bot.entity.position) <= 8).length === 5, "the five", 8000);
  // old3b (docs/phases/old3b.md, open points): the wither skeletons the server and the client know once the five stand.
  const server = await inDim("the_nether", `execute if entity @e[type=minecraft:wither_skeleton,${siteBox()}]`).catch((e: unknown) => String(e));
  const seen = Object.values(bot.entities).filter((e) => e.name === "wither_skeleton").map((e) => `${e.id}@(${e.position.x.toFixed(1)}, ${e.position.y.toFixed(1)}, ${e.position.z.toFixed(1)})`);
  console.log(`FIVE server "${String(server).trim()}"; client ${seen.length}: ${seen.join(" ")}`);
}

/** old3b: the site's box as a selector's part (corridor's kill). */
function siteBox(): string {
  return `x=${W.x - W.half - 1},y=${W.top - 2},z=${W.z - W.half - 1},dx=${2 * W.half + 2},dy=12,dz=${2 * W.half + 2}`;
}
/** old3b: whether a place is in `siteBox()`'s box (its cells from the corner to the corner plus dx, dy, dz). */
function inSiteBox(p: Vec3): boolean {
  const x0 = W.x - W.half - 1;
  const z0 = W.z - W.half - 1;
  const y0 = W.top - 2;
  return p.x >= x0 && p.x < x0 + 2 * W.half + 3 && p.z >= z0 && p.z < z0 + 2 * W.half + 3 && p.y >= y0 && p.y < y0 + 13;
}

/** The reflexes on for up to `ms`: each reaction's start, where the bot was then, the farthest north it got, the blocks it placed. */
async function flight(ms: number, done: () => boolean): Promise<{ started: string[]; lines: string[]; minZ: number; placed: number; holdsDuringFlight: string[]; plans: string[]; deadEnds: string[]; pillars: string[]; walls: string[] }> {
  const bot = arena.bot;
  const started: string[] = [];
  const holds: string[] = [];
  let flying = false;
  const onStart = (data: { name: string; why: string }): void => {
    started.push(`${data.name}: ${data.why}`);
    if (data.name === "flee_group") flying = true;
    else if (flying && ["defend", "fight_close", "guard", "shoot_back", "take_cover", "break_off", "climb_away"].includes(data.name)) holds.push(data.name);
  };
  const cobble = (): number => bot.inventory.items().filter((i) => i.name === "cobblestone").reduce((n, i) => n + i.count, 0);
  const before = cobble();
  // A death empties the inventory: blocks placed are counted up to it.
  let atDeath: number | null = null;
  const onDeath = (): void => {
    atDeath ??= cobble();
  };
  bot.on("death", onDeath);
  const plans: string[] = [];
  const onPlan = (p: { cells: number; refuge: { x: number; y: number; z: number; steps: number } | null; group: number }): void => {
    plans.push(p.refuge ? `${p.cells} cells, to (${p.refuge.x}, ${p.refuge.z}) ${p.refuge.steps} steps` : `${p.cells} cells, no way out`);
  };
  bot.on("flight_plan" as never, onPlan as never);
  // old3: 13u's dead end read (its far end the plan's refuge, the walls there after: reflexes.ts fleeGroup, deadEnd.ts).
  const deadEnds: string[] = [];
  const onDeadEnd = (d: { why?: string }): void => void deadEnds.push(String(d?.why ?? ""));
  bot.on("flight_dead_end" as never, onDeadEnd as never);
  // old3: 14u's pillar (pillarUp.ts: its `pillar` events) and the walls (walls.ts: its `walls` events), told apart.
  const pillars: string[] = [];
  const walls: string[] = [];
  const onPillar = (text: unknown): void => void pillars.push(String(text));
  const onWalls = (text: unknown): void => void walls.push(String(text));
  bot.on("pillar" as never, onPillar as never);
  bot.on("walls" as never, onWalls as never);
  let minZ = bot.entity.position.z;
  bot.on("reaction_start" as never, onStart as never);
  const cursor = arena.body.events.cursor();
  try {
    arena.body.reflexes.start();
    const until = Date.now() + ms;
    while (Date.now() < until && !done() && bot.health > 0) {
      minZ = Math.min(minZ, bot.entity.position.z);
      await sleep(100);
    }
    await eventually(() => arena.body.reflexes.reacting === null || bot.health <= 0, "the reaction over", 45000).catch(() => undefined);
  } finally {
    bot.removeListener("reaction_start" as never, onStart as never);
    bot.removeListener("flight_plan" as never, onPlan as never);
    bot.removeListener("flight_dead_end" as never, onDeadEnd as never);
    bot.removeListener("pillar" as never, onPillar as never);
    bot.removeListener("walls" as never, onWalls as never);
    bot.removeListener("death", onDeath);
    arena.body.reflexes.stop();
    await arena.body.reflexes.settled();
  }
  return { started, lines: reflexLines(cursor), minZ, placed: before - (atDeath ?? cobble()), holdsDuringFlight: holds, plans, deadEnds, pillars, walls };
}

describe("away first from a dangerous group (5r, the owner's direction)", () => {
  // old3 (docs/phases/old3.md): 5r's "through or past them" (the owner's word of 2026-11-18) is replaced by the owner's word of
  // 2026-12-07 (22e, docs/phases/22e.md): a flight never runs toward the danger nor through the group; where the way away runs
  // out (a dead end: 13u, its far end then the walls), the walls, a pillar (4 high against wither skeletons) or the fight with
  // the shield up. So here: the group's flight first, a dead end read, never north toward the five, the walls (or the pillar, or
  // the shield's fight) at its end, alive.
  test("five wither skeletons in the corridor between the bot and the open ground, the corridor behind it closed: a dead end (22e: never toward or through them): the group's flight, then the walls at its far end; alive", async () => {
    await corridor("closed");
    await kit();
    await botAndFive();
    const r = await flight(30000, () => false);
    const at = arena.bot.entity.position;
    console.log(`THROUGH health ${Math.round(arena.bot.health)}; farthest north z ${r.minZ.toFixed(1)} (the start ${W.z + 3.5}); now (${at.x.toFixed(1)}, ${at.z.toFixed(1)}); placed ${r.placed}; plans ${JSON.stringify(r.plans.slice(0, 4))}; dead ends ${JSON.stringify(r.deadEnds.slice(0, 2))}; holds during the flight ${JSON.stringify(r.holdsDuringFlight)}; started ${JSON.stringify(r.started)}; ${r.lines.map((l) => l.slice(0, 300)).join(" | ")}`);
    assert.match(r.started[0] ?? "", /^flee_group: 5 wither_skeleton/, JSON.stringify(r.started));
    assert.ok(r.deadEnds.length > 0 || /no way out/.test(r.plans[0] ?? ""), `a dead end: ${JSON.stringify(r.plans)}`);
    assert.ok(r.minZ >= W.z + 2, `toward them: z ${r.minZ}`);
    assert.deepEqual(r.holdsDuringFlight, [], "a reaction held it on the way");
    assert.ok(r.placed > 0 || r.lines.some((l) => /pillar|stood against with the shield/.test(l)), `no walls, pillar or shield's fight at the dead end: ${r.lines.join(" | ")}`);
    assert.ok(arena.bot.health > 0, "alive");
  });

  test("the same with the corridor behind it open: it runs, never stands to fight, and places no wall", async () => {
    await corridor("open");
    await kit();
    await botAndFive();
    const far = (): boolean => Object.values(arena.bot.entities).filter((e) => e.name === "wither_skeleton").every((e) => e.position.distanceTo(arena.bot.entity.position) >= 12);
    const r = await flight(30000, far);
    const at = arena.bot.entity.position;
    console.log(`BEHIND OPEN health ${Math.round(arena.bot.health)}; now (${at.x.toFixed(1)}, ${at.z.toFixed(1)}); far from them ${far()}; placed ${r.placed}; pillar ${JSON.stringify(r.pillars.slice(0, 2))}; walls ${JSON.stringify(r.walls.slice(0, 2))}; plans ${JSON.stringify(r.plans.slice(0, 4))}; holds ${JSON.stringify(r.holdsDuringFlight)}; started ${JSON.stringify(r.started)}; ${r.lines.map((l) => l.slice(0, 300)).join(" | ")}`);
    assert.match(r.started[0] ?? "", /^flee_group: 5 wither_skeleton/, JSON.stringify(r.started));
    assert.deepEqual(r.holdsDuringFlight, [], "a reaction held it on the way");
    // old3 (docs/phases/old3.md): no wall. Since 14u (witherThree.ts, the owner's word of 2026-11-30 on wither skeletons: "4 blocks
    // up and fight from there", else run, in a dead end the walls) the flight goes up a pillar 4 high at a leg's end clear of them
    // (the open ground south, 9 to 12 off them in the probe's three reps): its blocks are no walls. 5r's "places no wall" counted
    // every cobblestone gone.
    assert.deepEqual(r.walls, [], `walled in: ${r.walls.join(" | ")}`);
    assert.ok(r.placed === 0 || r.pillars.length > 0, `placed ${r.placed} with no pillar: ${r.lines.join(" | ")}`);
    assert.ok(Math.abs(at.z - (W.z + 3.5)) >= 6, "it did not run");
  });

  test("every way closed by the terrain (the corridor shut at both ends, the five 5 to 7 off): no way out, it walls in", async () => {
    await corridor("sealed");
    await kit();
    // 5 to 7 off: time for the walls before they are at hand.
    await botAndFive(1);
    const r = await flight(20000, () => false);
    console.log(`SEALED health ${Math.round(arena.bot.health)}; placed ${r.placed}; plans ${JSON.stringify(r.plans)}; started ${JSON.stringify(r.started)}; ${r.lines.map((l) => l.slice(0, 300)).join(" | ")}`);
    assert.match(r.started[0] ?? "", /^flee_group: /, JSON.stringify(r.started));
    // The decision (the walls may not save it among five in a shut corridor): no way out, walls. old3 (docs/phases/old3.md): since
    // 13u (docs/phases/13u.md) a shut place of fewer than 300 cells with the group on one side is a dead end, its far end the plan's
    // refuge ("24 cells, to (1100, 1003) 0 steps": where the bot stands), the walls there after.
    assert.ok(/no way out/.test(r.plans[0] ?? "") || r.deadEnds.length > 0, JSON.stringify(r.plans));
    assert.ok(r.placed > 0, `no wall placed: ${r.lines.join(" | ")}`);
  });
});

describe("the next shield on at once (5r)", () => {
  test("the shield in the off hand broken by a wither skeleton's blow: the next one on within a second, raised, and the fight goes on", async () => {
    await h.wearIron();
    await h.give("iron_sword");
    await h.give("shield", 2);
    await h.give("cooked_beef", 16);
    // One point of durability left (336): the first blow on it breaks it.
    await arena.cmd("item replace entity {bot} weapon.offhand with minecraft:shield[damage=335]");
    const bot = arena.bot;
    await eventually(() => bot.inventory.slots[45]?.name === "shield", "the worn shield in the off hand");
    const o = arena.at(0, 0, 0);
    await summonArmed(h.run, `summon minecraft:wither_skeleton ${o.x + 0.5} ${o.y} ${o.z - 2.5} {PersistenceRequired:1b,equipment:{mainhand:{id:"minecraft:stone_sword",count:1}}}`);
    await eventually(() => alive("wither_skeleton"), "the skeleton");
    let brokeAt = 0;
    let backAt = 0;
    const onSlot = (slot: number, old: { name?: string } | null, now: { name?: string } | null): void => {
      if (slot !== 45) return;
      if (old?.name === "shield" && now?.name !== "shield" && !brokeAt) brokeAt = Date.now();
      if (brokeAt && !backAt && now?.name === "shield") backAt = Date.now();
    };
    // Blows taken after the new one is on, and whether it blocks (its own durability spent).
    let hurtAfter = 0;
    const onDamage = (p: { entityId: number }): void => {
      if (p.entityId === bot.entity.id && backAt && Date.now() - backAt > 300) hurtAfter += 1;
    };
    bot.inventory.on("updateSlot" as never, onSlot as never);
    bot._client.on("damage_event", onDamage);
    let result: { started: string[]; lines: string[] };
    try {
      result = await withReflexes(25000, () => !alive("wither_skeleton"));
    } finally {
      bot.inventory.removeListener("updateSlot" as never, onSlot as never);
      bot._client.removeListener("damage_event", onDamage);
    }
    const shields = bot.inventory.items().filter((i) => i.name === "shield").length;
    let used = 0;
    try {
      used = (bot.inventory.slots[45] as unknown as { durabilityUsed?: number } | null)?.durabilityUsed ?? 0;
    } catch {
      used = -1;
    }
    console.log(`SHIELD BREAK broke ${brokeAt ? "yes" : "no"}, back ${backAt ? `${backAt - brokeAt} ms after` : "never"}; the new one's durability used ${used}; hurt after ${hurtAfter}; ${shields} more carried; skeleton ${alive("wither_skeleton") ? "alive" : "dead"}; health ${Math.round(bot.health)}; started ${JSON.stringify(result.started)}; ${result.lines.map((l) => l.slice(0, 200)).join(" | ")}`);
    assert.ok(brokeAt > 0, "the shield never broke");
    assert.ok(backAt > 0 && backAt - brokeAt <= 1000, `the next shield ${backAt ? `${backAt - brokeAt} ms` : "never"} after the break`);
    assert.ok(result.lines.some((l) => /^shield: the shield in the off hand broke; the next one put on in \d+ ms and raised/.test(l)), result.lines.join(" | "));
    assert.equal(shields, 1, "one more carried");
    assert.ok(!alive("wither_skeleton") || result.lines.some((l) => /defend|fight_close/.test(l)), "the fight went on");
    assert.ok(bot.health > 0, "alive");
  });
});

