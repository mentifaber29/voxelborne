import type { McApi } from "../body/api";
import type { ActionErrorCode } from "../body/errors";

/**
 * The `mc` API as the model reads it. Typed by the interface's keys, so the compiler refuses
 * a method of McApi that has no entry here; apiReference.test.ts checks the text as well.
 * Keep each entry in step with the doc comments in src/body/api.ts.
 */
export const LOOKING: Pick<Record<keyof McApi, string>, "observe" | "inventory" | "findBlocks" | "blockAt" | "nearbyEntities" | "recipes" | "toolsFor" | "nearestLand"> = {
  observe:
    "mc.observe() -> { position, dimension, time: {ticks, phase}, health, food, oxygen, inWater, burning, onGround, heldItem, armor: {head, chest, legs, feet, offhand}, inventory: {item: count}, freeSlots, tools: [{name, usesLeft, maxUses}], blocks: [{name, count, nearest, distance}], entities: [entity] }. The same picture you get after every program; blocks covers 16 blocks around and 8 up and down. In the vanilla perception profile (the observation says \"Perception vanilla\") blocks and entities are only those in sight, with three more fields: heard: [{ what, sound, direction, distance, height?, secondsAgo }] (the last 10 s, through walls), f3: { facing, biome, light, entities: { inSight, loaded } }, pieChart: { sectors: { north: n, ... }, total, range, farRange } (block entities the game draws within 64 blocks, through walls; end portals and beacons within farRange); and every action that picks \"the nearest\" itself (collect, attack and shoot by name (within 16), chestContents, deposit, withdraw, sleep and enterPortal without a position) picks among those in sight and throws not_found when none is.",
  inventory: "mc.inventory() -> { item: count } of everything carried (armor and off-hand included).",
  findBlocks:
    'mc.findBlocks(name, { maxDistance = 32, count = 10 }) -> [{ name, position: {x, y, z}, distance }], nearest first. "*" is a wildcard: "*_log", "*iron_ore" (matches iron_ore and deepslate_iron_ore). maxDistance up to 128, count up to 200. Open profile: sees through walls, so a match may be buried. Vanilla profile: only blocks in sight from the eyes, within the view distance; a common block far off is found by a look round from the eyes (coarse beyond 64).',
  blockAt:
    "mc.blockAt({x, y, z}) -> { name, position, solid, properties? } or null when that chunk is not loaded. solid: a full block to stand on or place against. properties: the block's state when it has one, e.g. { eye: false, facing: \"north\" } for an end_portal_frame, { level: 0 } for a liquid source. In the vanilla profile a block out of sight comes back as { name: \"unseen\", solid: false, unseen: true }.",
  nearbyEntities:
    'mc.nearbyEntities({ maxDistance = 32, name, kind }) -> [{ id, name, kind, position, distance, health?, item?, inSight?, charging?, perched? }], nearest first; open profile: hostile mobs carry inSight (a line for an arrow). kind: "player" | "hostile" | "neutral" (see Reflexes) | "animal" | "item" | "other". name "item" lists dropped items; their item is {name, count}. In the vanilla profile only entities in sight, within the distance the game draws them (a zombie about 67 blocks, a dropped item 16); other players within 64 always (their name tags).',
  recipes: "mc.recipes(item) -> [{ ingredients: {item: count per craft}, yields, needsTable }]: every way to craft the item, whether or not you have the ingredients. [] means it cannot be crafted.",
  toolsFor: "mc.toolsFor(block) -> { needsTool, tools: [weakest first] }: which tools make the block drop anything when mined.",
  nearestLand: "mc.nearestLand({ maxDistance = 160 }) -> { position, distance } | null: the nearest dry ground among the loaded columns (out on the water: how far the shore is; null: none in sight)."
};

/**
 * mode2: the functions that are a task mode's skill (src/core/taskModes.ts). They are no part of the reference every task
 * reads: the model is told of each in its mode's knowledge pack, which only a task of that mode gets. The line here is what
 * that pack says of the call, held to it by a test (apiReference.test.ts), so that the compiler still refuses a function
 * with no line anywhere.
 */
export const MODE_SKILLS: Pick<Record<keyof McApi, string>, "sneakTo" | "buryWarden" | "fightGolem" | "fightWither"> = {
  sneakTo: "await mc.sneakTo({x, y, z}, { range = 1, timeoutMs }) -> { position, distance, seconds, sneaking, standUp }",
  buryWarden: "await mc.buryWarden({ shrieker }) -> { killed, catalyst, cell, seconds, said }",
  fightGolem: "await mc.fightGolem({ at, golem, fight = true }) -> { killed, own, golem, stand, healthLost, seconds, collected }",
  fightWither: "await mc.fightWither({ golems }) -> { killed, star, golems, ingots, healthLost, lowest, fightSeconds, seconds, said }"
};

export const ACTING: Omit<Record<keyof McApi, string>, keyof typeof LOOKING | keyof typeof MODE_SKILLS> = {
  goTo: "await mc.goTo({x, y, z}, { range = 1, timeoutMs }) -> { position, distance }. Walks there, digging or bridging when it must. range 0 means stand in exactly that block. Leave out y ({x, z}) to go to that column at any height: use that for far places whose height you do not know. Under water or across water (8 or more across) it swims and takes its air on the way (at the surface, from a door, from pockets dug with a pickaxe; its underWater options: the pack \"underwater\"); without the air for it, it throws unreachable saying what is needed. Crosses lava or a deadly drop only by mc.bridge's routine when safe, keeps a step back from a drop of 20 or more. Refused into a bastion's zone unless {bastion: true}, with 7 rods into a fortress's unless {fortress: true}. Throws unreachable or stuck.",
  breathe: "await mc.breathe() -> { breathed, text }. Under water: air from a carried door set at the feet (3 s, the door dug again); without one, back to the last air or from an air pocket it digs (the pack \"underwater\").",
  mine:
    "await mc.mine({x, y, z}, { allowNoDrop = false, allowLava = false, pickUp = true, vein = true }) -> { mined: {name, position}, collected: {item: count}, missedDrops?, dropsLeft?, dropsNote?, vein?, madeRoom? }. A tree's log takes its whole trunk with it: mine no other log of it. Walks within reach (a block within 4.5 of the eyes is dug from where the bot stands), then digs what lies between its eyes and the block until it is in sight, digs with the fastest carried tool that makes the block drop, picks up the drop; an ore over a shaft or a cave gets a carried block under it first, and a drop that fell out of reach is said in dropsLeft (where it lies; the body takes it only within a short walk). A block that drops nothing with what you carry is broken all the same (snow), but not stone with no pickaxe nor an ore or block a better pickaxe harvests: missing_tool (allowNoDrop: true digs anyway); a cobweb only with a sword or shears. Throws lava_nearby when lava touches the block; allowLava: true digs it unless the lava would run onto the bot. pickUp: false leaves the drop where it falls (from a pillar it falls far below). An ore comes with its vein: the ore of its kind next to it that the dig brings into sight, up to 16 more blocks (vein: {mined, blocks, stoppedBecause}); vein: false digs the one block. A drop with no slot for it: the body asks the model what the task can spare and throws that out first (madeRoom: what and why).",
  collect:
    "await mc.collect(block, count = 1, { maxDistance = 48, allowLava = false, vein = true }) -> { mined, collected: {item: count}, missedDrops?, madeRoom? }. Mines `count` blocks matching the name (\"*\" wildcard), nearest first but dry before under water, within maxDistance of where it started, skipping blocks it cannot reach and blocks that lava touches. `mined` counts blocks, not items: a drop can fall out of reach, so check mc.inventory(). Throws not_found (data: {mined, collected}) when it runs out of blocks. An ore's vein comes whole, so count is a minimum (vein: false keeps to it). Not to look for ore (it digs a room round you): mc.stripMine.",
  place: "await mc.place(item, {x, y, z}) -> { placed: {name, position} }. Places a carried block at exactly that position. A solid block must touch the position, with its face towards it in sight from where the bot stands (it walks to such a spot): never the underside of the block under the bot's feet.",
  placeNearby: "await mc.placeNearby(item) -> { placed: {name, position} }. Puts a carried block on free ground within 3 blocks.",
  craft:
    "await mc.craft(item, count = 1) -> { crafted: {name, count}, usedTable, table? }. Crafts until at least `count` were made. A recipe that needs a crafting table uses one at hand or a short walk away; with none it sets down the carried one or makes one (4 planks or a log beyond the recipe's), and takes it back after the last craft in a row, as one you place. With no table carried the last 4 planks stay for one. 2x2 recipes (planks, sticks, crafting_table) need none.",
  smelt:
    "await mc.smelt(item, count = 1, { fuel }) -> { smelted: {item: count}, fuelUsed: {name, count}, furnace? }. item: what goes in or what comes out (raw_iron or iron_ingot). Smelts in a furnace at hand or a short walk away, else in the carried one or one made of 8 cobblestone, set down and taken back; count at most 64. Without fuel it burns what fits from the inventory (coal or charcoal: 8 items each, planks or logs: 1.5, stick: 0.5). Pass a timeout_seconds that covers 10 s per item.",
  equip: 'await mc.equip(item, slot = "hand") -> { equipped, slot }. slot: "hand" | "off-hand" | "head" | "torso" | "legs" | "feet". Mining and fighting pick the best tool or weapon by themselves.',
  eat: "await mc.eat(item?) -> { ate, food }. Eats one item; without a name the most fitting safe food carried. Throws failed when the hunger bar is full.",
  attack:
    "await mc.attack(idOrTarget, { timeoutMs = 60000 }) -> { killed, collected }. Target: an entity id from nearbyEntities, or { name, maxDistance = 16 } for the nearest of that kind. Fights in melee with the best sword or axe carried until it is dead, then picks up its drops. It places no blocks to get there. With a shield carried it blocks by the mob's kind (the pack \"nether\"). A target that stays out of reach (a blaze hovering high) is shot at when a bow and arrows are carried; without them it throws unreachable after 8 s. Throws not_found when the target goes out of sight. Below health 14, against a target that is not on the bot yet, it first eats and waits up to 40 s to heal (healedFirst). The ender dragon (its crystals first; { atPortal: true }): the pack \"end_fight\"; an enderman: \"endermen\".",
  shoot:
    "await mc.shoot(idOrTarget, { shots = 8, timeoutMs = 60000 }) -> { target, shots, hits, arrowsUsed, killed, collected }. Shoots arrows with the bow (aimed with the arc, leading a moving target, a full draw each) until the target dies or `shots` arrows are gone, then picks up its drops. Needs a bow and arrows. Waits for a clear line instead of shooting into a wall (with no line from where it stands it may first step up to 6 blocks to a spot that has one; { moveForLine: false } keeps it where it is), or past a neutral mob near the line (a stray arrow angers a whole group of zombified piglins); throws unreachable after 6 s without one or beyond 40 blocks, naming what stands in the arrow's way. Heals first below health 14 like attack (healedFirst). End crystals and the dragon: the pack \"end_fight\".",
  smashCrystal: 'await mc.smashCrystal(id) -> { killed, way, damage, down }. An end crystal by hand from cover when no arrows are left (mc.shoot does it then): the pack "end_fight".',
  wait: "await mc.wait(ms). Does nothing for ms milliseconds.",
  chestContents: "await mc.chestContents(position?) -> { position, block, items: {item: count}, freeSlots }. Walks to the chest (or barrel) and looks in; the nearest within 16 blocks unless a position is given.",
  deposit:
    'await mc.deposit({ cobblestone: 32, dirt: "all" }, { position }) -> { deposited: {item: count}, chest }. Puts carried items into the chest. Throws missing_item before moving anything if you carry too few, inventory_full when the chest fills up.',
  withdraw:
    'await mc.withdraw({ iron_ingot: 3, coal: "all" }, { position }) -> { withdrew: {item: count}, chest }. Takes items out of the chest. Throws missing_item before moving anything if the chest holds too few.',
  sleep:
    "await mc.sleep(position?) -> { bed, spawnSet, nightSkipped, time }. Lies down in a bed within 16 blocks and sleeps until morning. This sets the respawn point to the bed. Throws cannot_sleep (saying why) or not_found without a bed.",
  digDown:
    'await mc.digDown(targetY, { direction, maxSteps = 200 }) -> { position, reached, steps, direction, dug: {block: count}, lost?: {block: count}, fixes?: {sealedWater, floorsLaid}, tried?: [{direction, problem}], stoppedBecause? }. Digs a staircase down, one block per step, until the feet are at targetY; you can walk back up it. Needs a pickaxe. It checks every step first: it seals a single water face and lays a floor over a deep hole with a carried block (cobblestone, dirt, netherrack...), walks down into a cave whose floor is at most 3 below, and turns to another direction when one is blocked. Lava is never dug next to. When every direction is blocked it stops, and tried says what each direction showed; move a few blocks and call it again. Drops are picked up on the way; a block that no carried tool can harvest is dug through and listed in lost. In the overworld targetY must be -58 or higher. With no iron carried and no armour it stops at y 0 (stoppedBecause says why; from below y 0 it is refused); { deep: true } digs on.',
  pillar:
    "await mc.pillar(height) -> { from, to, placed, dug }. Builds a pillar under the bot, height blocks, jumping and placing a carried block under its feet each time; a block over the head is dug first (as mc.mine digs). A negative height digs back down under its feet, one block per drop; out on a bridge (air under the block under its feet) it first walks back to the nearest solid column on its level. Throws when a block over the head cannot be dug, the blocks run out, or the block under the feet cannot be dug. Up to 30 at a time.",
  useOn:
    'await mc.useOn(item, {x, y, z}) -> { used, position, before, after, item: {before, after}, changed: {"lava -> obsidian": 6, ...} }. Uses a carried item on a block, walking within reach and sight first. "bucket" at a water or lava source fills it (flowing liquid cannot be taken). "water_bucket" or "lava_bucket" pours into the open cell at the position (a solid block must touch it); lava is not poured where it would flow onto the bot (cannot_place). "flint_and_steel" lights a fire in the open cell (a nether portal at the bottom of its frame\'s opening). changed counts every block within 4 that changed. Throws failed when nothing changed. A water_bucket carried anywhere breaks the bot\'s falls by itself (a break_fall event says how it went; not in the_nether, not onto leaves, iron bars or fences, not into lava or the void); when the event says the bucket is empty, fill it at a water source: useOn("bucket", source).',
  wearArmor:
    "await mc.wearArmor({ gold = false }) -> { worn: {head, torso, legs, feet}, changed: [item] }. Puts on the best armour carried for every slot. gold: true wears one golden piece (helmet first) so that piglins leave the bot alone; throws missing_item without one.",
  castPortal:
    'await mc.castPortal({ maxSeconds = 480 }) -> { lit, at, steps, lava, water, found, dug }. A Nether portal cast at a lava lake with one water bucket, no obsidian mined: it finds a site at the still lava of a lake in sight (a fall or a stream is none), along its shore or, deep down, towards lava heard one over the lakes\' top at y -55, digs it out (or a room beside the lake), casts and lights it; not_found says what it did (the pack "obsidian"). timeout_seconds 600.',
  findFortress: 'await mc.findFortress({ maxSeconds = 110 }) -> { found, at, distance, stoppedBecause, signs, next? }. Nether: back to a fortress seen on this visit first (the FORTRESS line), else searches the open caverns until nether bricks are in sight (the pack "nether"); a warped forest met in it with under 14 pearls, no fortress found yet, stops it once (stoppedBecause "warped forest", next says how).',
  boatDown: 'await mc.boatDown({ toward, maxDistance = 10 }) -> { height, landedAt, healthBefore, healthAfter, boatBack }. Down a drop of 4 or more in a carried boat, off an edge near you, never onto or by lava (the pack "nether"); goTo does it itself to a goal 4 or more below that no walk reaches (way: "boat"). Throws not_found, failed (why).',
  findSpawner: 'await mc.findSpawner({ maxSeconds = 120 }) -> { found, spawner, distance, throughLava, lead, stoppedBecause, searched, next }. At a fortress: onto its walkways (up beside its brick columns, through the rock or down), then every corridor walked from inside, where it has been never again, until a spawner is in sight (or made out through lava within 20: throughLava); searched: where it looked in all calls; next: the cage\'s call, or how it goes on (a fortress seen always has a spawner: call it again).',
  findStronghold: 'await mc.findStronghold({ maxSeconds = 540 }) -> { stage, found, throws, next }. By eyes of ender (or where they saw it) to the portal room (the pack "stronghold"); timeout_seconds 600, again until found.',
  mount: 'await mc.mount(target) -> { riding, id, with }. Onto a boat, minecart or animal as a player does (the pack "riding"); target: id, name or rider.',
  dismount: "await mc.dismount() -> { left }.",
  gatherFood: 'await mc.gatherFood({ meals = 64 }) -> { meals, stoppedBecause, next }. Food for the Nether in one go, by day at the surface (the pack "food"); meals by food points, 5 a meal (a berry 0.4); timeout_seconds 600.',
  exploreCave: 'await mc.exploreCave({ want = { iron: 20 }, maxSeconds = 300 }) -> { short, got, lava?, stoppedBecause, next }. Through a cave your mining opened (in it or at its mouth), for what want counts (iron, gold, coal, diamond; lava: true: a lake to cast at, one seen before: at once); only in full gear, food and a sword carried (the pack "caves"); timeout_seconds 360.',
  stripMine: 'await mc.stripMine({ want = { iron: 20 } }) -> { short, got, lava?, stoppedBecause, next }. Ore or lava at depth: a tunnel with shafts at its level, ore in sight taken with its vein, lava sealed (lava: true: stops one over the still lava of a lake for mc.castPortal; one seen before: at once); the pack "caves"; timeout_seconds 360.',
  keepSpawner: "await mc.keepSpawner({x, y, z}) -> { kept, text }. The body puts a dungeon's or a mineshaft's spawner it comes near out of action itself (mined with a pickaxe, else its room lit with torches), never one fought beside, never a blaze spawner; this one it leaves be (one you mean to farm).",
  blazeCage: 'await mc.blazeCage({ spawner, rods = 7, minutes = 7 }) -> { ready, height, built, killed, rods, stoppedBecause, why?, next? }. At a blaze spawner (none in sight: it searches first): a few blazes shot from range, then it walls it in from inside and farms its blazes in melee (the pack "nether"). timeout_seconds 600.',
  pearlHunt: 'await mc.pearlHunt({ pearls = 14, minutes = 8 }) -> { pearls, stoppedBecause, back, next }. Nether: a warped forest (seen, else searched for), its endermen one at a time, back to the portal once the rods are done too (the pack "endermen"). timeout_seconds 600.',
  bridge:
    'await mc.bridge({x, z}) -> { bridged, length, from, to }. Across the lava gap on the straight way, when it is safe (the pack "nether"); goTo bridges by itself. Throws not_found, failed (why).',
  obsidian:
    'await mc.obsidian(n) -> { obsidian, mined, pours, waterKept, stopped? }. Makes and mines n obsidian at still lava in sight (the pack "obsidian").',
  enterPortal:
    "await mc.enterPortal(position?) -> { from: {dimension, position}, to: {dimension, position}, position, arrival? }. Walks into the nearest lit nether_portal or end_portal within 16 blocks (or the one at position), waits until the bot is in the other dimension and steps out of the arrival portal (the packs \"nether\" and \"stronghold\" say more). missing_kit: into the Nether without the full set, or (a dragon run) out of it short of rods or pearls, or into the End short of its kit. Throws not_found without a portal (saying how many end_portal_frames lack an eye), failed if the bot stayed where it was.",
  useItem:
    'await mc.useItem(item, { toward }) -> { used, item: {before, after}, eye?, gained, lost }. Throws a carried eye of ender (the pack "stronghold") or ender pearl, looking at toward first. Pearls are for the eyes (14), never thrown to get somewhere; in a dragon run one leaving under 14 (eyes counted) is refused until the End.',
  chat: "await mc.chat(text) -> { said, to: null, waitedMs }. Says one line in public chat, as a player types it: at most 256 characters, no commands (a line starting with / is refused). Lines faster than about one a second wait their turn (waitedMs). To talk to one player use whisper.",
  whisper: "await mc.whisper(player, text) -> { said, to, waitedMs }. Whispers a line to one online player (/msg); only they read it; not_found when they are not online. Same limits as chat.",
  trade: 'await mc.trade(item, count = 1, { villager }) -> { got, have, short? }: count more of item from a villager; mc.trade() reads its offers (the pack "villagers").',
  give: 'await mc.give(player, item, count = 1) -> { given: {item: count}, to, distance }. Hands carried items to a player as a player does: walks to within 2 blocks of them (online, within 64 blocks), drops the items toward them (count or "all"), and they pick them up. Only to the agent\'s owners and teammates: anyone else is refused (invalid_argument). Throws missing_item when you carry too few, not_found when the player is not in view.'
};

/** Every ActionError code with what it means for the next move. */
export const ERROR_CODES: Record<ActionErrorCode, string> = {
  aborted: "the program was stopped (interrupt, time limit, end of run); every later action fails the same way",
  timeout: "an action ran out of time (walking far, a fight, a furnace)",
  invalid_argument: "a wrong name or argument; the message lists similar names",
  not_found: "nothing matching was found (block, entity, item); look further away or elsewhere",
  unreachable: "no path to the target; pick another target",
  stuck: "navigation stopped making progress; try another target or approach",
  missing_item: "a required item is not carried (also: no fuel)",
  missing_tool: "the block drops nothing without a better tool; the message names the tools that work",
  no_recipe: "the item cannot be crafted; it must be mined, smelted or found",
  missing_ingredients: "not enough ingredients; the message says what one craft needs and what you have",
  needs_crafting_table: "no crafting table near, none carried, and no 4 planks or a log beyond the recipe's to make one",
  needs_furnace: "no furnace near, none carried, and no 8 cobblestone beyond the smelt's to make one",
  cannot_place: "the position is occupied, nothing solid touches it, or no face to place against can be seen from where the bot stands (the message says which)",
  cannot_dig: "the block cannot be dug (liquid, bedrock, unbreakable), another block is in the way between the eyes and it, or the dig would drop the bot a fall that hurts; the message says how to get down instead",
  cannot_use: "the block (chest, table, furnace, frame) cannot be clicked from where the bot stands: out of reach, or a block in the way",
  lava_nearby: "lava touches the block; the message says whether it would run onto the bot (then not dug at all) and where to dig to look at it instead",
  cannot_sleep: "the bed cannot be used now: it is day, monsters are near, or the bed is blocked; the message says which",
  inventory_full: "no free slot in the inventory, or the chest is full",
  missing_kit: "the Nether or a cave (bare), or a digDown into the deepslate bare with no iron, refused without the kit; the message says what to make",
  failed: "the action ran but the world did not end up as expected; the message says how"
};

function bullets(entries: Record<string, string>): string {
  return Object.values(entries)
    .map((line) => `- ${line}`)
    .join("\n");
}

export const API_REFERENCE = `Looking (instant, no await needed):
${bullets(LOOKING)}

Acting (always await):
${bullets(ACTING)}

Positions are plain objects {x, y, z}. Item and block names are Minecraft ids without "minecraft:".`;

export const ERROR_REFERENCE = `A failing action throws an ActionError with a stable code, a message that says why, and sometimes data. Codes:
${Object.entries(ERROR_CODES)
  .map(([code, meaning]) => `- ${code}: ${meaning}`)
  .join("\n")}
Mistakes in the code itself come back as program_error (a JavaScript exception, with its line) or syntax_error.`;
