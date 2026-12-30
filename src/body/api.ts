import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import type { Vec3Like } from "../core/worldState";
import { countInventory, normalizeDimension } from "../core/worldState";
import { collect, mine, mineAndFell, place, placeNearby, type CollectOptions, type CollectResult, type MineOptions, type MineResult, type PlaceResult } from "./blocks";
import { sleep as sleepInBed, type SleepResult } from "./bed";
import { creakingAttackRefusal, heartShown } from "./creaking";
import { attack, chooseWeapon, resolveTarget, type AttackOptions, type AttackResult, type ShootTargetResult } from "./combat";
import { dragonFromServer } from "./dragonFight";
import { shootOrSmash, smashCrystal, type SmashCrystalOptions, type SmashCrystalResult } from "./crystalHand";
import { endStoneHoldOf } from "./endStoneHold";
import { endermanTarget, killEnderman } from "./endermen";
import type { ShootOptions } from "./archery";
import { sleep as pause, throwIfAborted, type ActionContext } from "./context";
import { craft, keepTablesFirst, placeKept, smelt, type CraftResult, type SmeltOptions, type SmeltResult, type TableKeep } from "./crafting";
import { digDown, type DigDownOptions, type DigDownResult } from "./descend";
import { pillar, type PillarResult } from "./pillar";
import { ActionError } from "./errors";
import { eat, type EatResult } from "./food";
import { equip, wearArmor, type EquipResult, type EquipSlot, type WearArmorResult } from "./items";
import { recipesFor, toolsForBlock, type RecipeInfo, type ToolInfo } from "./knowledge";
import { goTo, requirePos, roundPos, runGoal, type GoToOptions, type GoToResult } from "./nav";
import { bridgeTo } from "./lavaBridge";
import { makeObsidian, type ObsidianResult } from "./obsidian";
import { castPortal, type CastPortalResult } from "./castPortal";
import { type FindFortressOptions } from "./fortressSearch";
import { findFortressOrForest, type FortressOrForest } from "./forestFirst";
import { boatDown, type BoatDownOptions, type BoatDownResult } from "./boatDrop";
import { blazeCage, type BlazeCageOptions, type BlazeCageResult } from "./blazeCage";
import { gatherFood, type GatherFoodOptions, type GatherFoodResult } from "./gatherFood";
import { exploreCave, withCaveCue, type ExploreCaveOptions, type ExploreCaveResult } from "./caves";
import { stripMine, type StripMineOptions, type StripMineResult } from "./stripMine";
import { findSpawner, type FindSpawnerOptions, type FindSpawnerResult } from "./spawnerSearch";
import { findStronghold, useItemChecked, type FindStrongholdOptions, type FindStrongholdResult } from "./strongholdSearch";
import { fortressLeaveKnobs, leaveFortress, pearlHunt, type PearlHuntOptions, type PearlHuntResult } from "./pearlHunt";
import { exitWordOf, markExitWord, netherPortalOf, noteNetherArrival, pearlReminder } from "./warpedForest";
import { exitRefusalOf, goToPortalRefusal } from "./netherExit";
import { breathe, waitAfloat, type DoorAir } from "./underwater";
import { nearestLandOf } from "./landScan";
import { refuseIntoNest } from "./nest";
import { refuseIntoOutpost, withOutpostAllowed } from "./outpost";
import { fortressFoodLeaving, portalWalkZones, refuseIntoBastion, withBastionAllowed, withFortressAllowed } from "./bastion";
import { ancientCityKnobs, cityZoneOn, withCityAllowed } from "./ancientCity";
import { cityPassKnobs, headedFor, passCities } from "./cityPass";
import { whileSafe } from "./tidy";
import { caveWalkGuard, stairCaveGuard } from "./bareCave";
import { ceilingCollectSkip, ceilingGoldRefusal, walkUnderCeilingGold } from "./ceilingGold";
import { webMineRefusal } from "./cobweb";
import { refuseRockCollect, rockDigCounter } from "./oreSearch";
import { keepSpawner } from "./spawners";
import { enterPortal, insidePortal, stepOut, type PortalResult } from "./portal";
import { secureArrival, stepOutAnyway } from "./arrival";
import { walkOutOfPocket } from "./pocketWalk";
import { pocketKnobs } from "./portalPocket";
import type { BlockAtResult, BlockInfo, EntityInfo, EntityKind, Observation } from "./observe";
import { describeEntity } from "./observe";
import { boundedByWeakness, weakAttackRefusal, weakFleesFrom, weaknessLeftMs, weaknessOf } from "./parched";
import { inSightOnly, nearestBlockInSight, nearestEntityInSight, observeAs, perceivedBlockAt, perceivedFindBlocks, perceivedNearbyEntities, perceptionOf, seenNow } from "./perception";
import { fightGolem, type FightGolemOptions, type FightGolemResult } from "./golemFight";
import { buryWarden, type BuryOptions, type BuryResult } from "./sandTrap";
import { fightWither, type FightWitherOptions, type FightWitherResult } from "./witherFight";
import { sneakTo, type SneakOptions, type SneakResult } from "./sneakWalk";
import { chestContents, deposit, withdraw, type ChestInfo, type ChestOptions, type DepositResult, type ItemAmounts, type WithdrawResult } from "./storage";
import { useOn, type UseItemResult, type UseOnResult } from "./use";
import { chat, whisper, type ChatResult } from "./talk";
import { give, type GiveResult } from "./give";
import { dismount, mount, offSeatFirst, seatedNow, steerOf, type DismountOptions, type DismountResult, type MountOptions, type MountResult } from "./mount";
import { steerTo } from "./steer";
import { programTimeLeft, trackCalls } from "./calls";
import { cookingWait, foodAsked, packFirst } from "./cook";
import { trade, trades, type TradeOptions, type TradeResult, type TradesResult } from "./trade";
import { waiting } from "./cosmetics";
import { waitingOnPurpose } from "./standstill";
import { waitOutOfGhastSight } from "./ghastAway";
import { buildingsGuarded, guardedAt, guardedSite, keptClearAt, nearSite, sitesKnown, type KeptSite } from "./keepClear";
import { GATHER_MARGIN, STORE_REACH, chestRefusal, codeChests, digStartRefusal, gatherHolds, gatherLeftOut, isStoreKind, leftOutWords, offTheSite, siteRulesKnobs, storeOnTop, waterAt, type LeftOut, type SiteLook } from "./siteRules";
import { isBuildingTask } from "./legLogs";
import { siteTidy } from "./placed";
import { chestKeptShut } from "./storage";
import { takeBlind } from "./craftWindow";
import { descentPastIron, fitSeconds, topUpBeforeLava, type TopUpDone } from "./ironTopUp";

/**
 * Everything a program can do, available to it as the global `mc`.
 *
 * Actions return what happened. When an action cannot do what was asked it throws an
 * ActionError with a `code` and a message that says why; a program that does not catch
 * it stops there, and the error is reported back.
 */
export interface McApi {
  // --- looking (instant, no side effects) ---
  /** Position, health, hunger, inventory, nearby block types and entities. */
  observe(): Observation;
  /** Item name -> count of everything carried. */
  inventory(): Record<string, number>;
  /** Nearest blocks whose name matches ("*" wildcard), closest first. Options: maxDistance (32), count (10). */
  findBlocks(name: string, options?: { maxDistance?: number; count?: number }): BlockInfo[];
  /** The block at a position (name, and whether it is solid), or null if that chunk is not loaded. */
  blockAt(position: Vec3Like): BlockAtResult | null;
  /** The nearest dry land among the loaded columns (4o): to tell a shore near from open ocean. */
  nearestLand(options?: { maxDistance?: number }): { position: Vec3Like; distance: number } | null;
  /** Entities nearest first. Options: maxDistance (32), name ("zombie", "item", "*" wildcard), kind. In the vanilla profile those in sight (12j: through iron bars too); the End's crystals out of sight are in the CRYSTALS line. */
  nearbyEntities(options?: { maxDistance?: number; name?: string; kind?: EntityKind }): EntityInfo[];
  /** Every way to craft an item: ingredients per craft, yield, and whether a crafting table is needed. */
  recipes(item: string): RecipeInfo[];
  /** Whether a block needs a tool to drop anything, and which tools work (weakest first). */
  toolsFor(block: string): ToolInfo;

  // --- acting ---
  /** Walks to a position, or to a column ({x, z} without y) at whatever height its ground has. Options: range (1), timeoutMs. */
  goTo(position: Vec3Like | { x: number; z: number }, options?: GoToOptions & { outpost?: boolean; bastion?: boolean; fortress?: boolean; city?: boolean }): Promise<GoToResult>;
  /**
   * mode2 (sneakWalk.ts), a task mode's skill (the deep dark's; the model reads of it in that mode's pack only): walks there
   * with the sneak key held, on the quiet movements (no sprint, no jump over a gap; nothing dug and no block placed where a
   * way leads on as it is, and with none, since mode11, wool carried set for steps and bridges and digs where no sculk sensor
   * hears them) and on no sculk sensor or shrieker. Options: range (1), timeoutMs. The body stays crouched after it, until a call that is not
   * one of sneakWalk.ts's CROUCH_KEEPS (the storage calls at a chest in reach keep it too: CROUCH_CLICKS); `standUp`
   * says whether standing up here may be heard.
   */
  sneakTo(position: Vec3Like | { x: number; z: number }, options?: SneakOptions): Promise<SneakResult>;
  /**
   * mode3 (sandTrap.ts), a task mode's skill (the deep dark's; the model reads of it in that mode's pack only): from a
   * sculk shrieker within 6 blocks (`shrieker`, default the nearest) it calls a warden, walls it in with wool where it
   * comes out, buries it in sand, holds it from out of its boom's reach until it is dead and picks up its sculk
   * catalyst. Needs 12 wool and 4 sand (red sand, gravel). A call cut while the warden is buried is taken up by the next.
   */
  buryWarden(options?: BuryOptions): Promise<BuryResult>;
  /**
   * golem1 (golemFight.ts), a task mode's skill (`iron_golem`; the model reads of it in that mode's pack only): builds an
   * iron golem (`at`: where it is to stand; 4 iron blocks or 36 ingots, and a carved pumpkin or a pumpkin and shears) and
   * kills it, or kills one that is there (`golem`: its entity id), and picks up what it drops. `fight: false` builds the
   * golem and leaves it standing.
   */
  fightGolem(options?: FightGolemOptions): Promise<FightGolemResult>;
  /**
   * wither1 (witherFight.ts), a task mode's skill (the wither's; the model reads of it in that mode's pack only): deep below
   * ground it digs a room out of solid rock, builds an iron golem in it, summons the wither beside it, keeps it alive
   * with iron ingots until the wither is dead and picks up the nether star. `golems`: how many are built first, 1 or 2 (1).
   */
  fightWither(options?: FightWitherOptions): Promise<FightWitherResult>;
  bridge(target: Vec3Like | { x: number; z: number }): Promise<{ bridged: number; length: number; from: Vec3Like; to: Vec3Like }>;
  obsidian(count: number): Promise<ObsidianResult>;
  castPortal(options?: { maxSeconds?: number }): Promise<CastPortalResult>;
  /** In the Nether: from vantage to vantage in sight, at a fortress's height, in an expanding square, until fortress blocks are in sight (5p). 9g: stops for a warped forest met in it while the pearls are short and no fortress was found first (forestFirst.ts). 10a: a fortress the eyes saw on this visit, whatever ran then, is walked back to first (fortressSight.ts; `fresh` searches anew). */
  findFortress(options?: FindFortressOptions): Promise<FortressOrForest>;
  /** Down a drop in a boat (5t): off an edge within reach of a short walk, when the landing is safe (in sight in the vanilla profile, no lava within 1); the boat picked up again. */
  boatDown(options?: BoatDownOptions): Promise<BoatDownResult>;
  /** At a fortress (6b): brings a spawner into sight, by the pie chart, the blazes seen and heard and the fortress's own floors, walking there by the usual way. */
  findSpawner(options?: FindSpawnerOptions): Promise<FindSpawnerResult>;
  /** 12e: in the overworld, the nearest stronghold's portal room: the eyes' throws (two for the crossing, one at it when not sure), the walk, a staircase down at its start (the eye's point, 4 and 4 into its chunk), its corridors by sight until the frames are in sight; or in from where the eyes saw it on any walk (strongholdSearch.ts, strongholdSight.ts). */
  findStronghold(options?: FindStrongholdOptions): Promise<FindStrongholdResult>;
  /** At a blaze spawner (5w): a closed cage of blocks built round it from inside (the roof first, the entrance last), then the blazes it spawns inside killed in melee and their rods picked up until enough are carried. */
  blazeCage(options?: BlazeCageOptions): Promise<BlazeCageResult>;
  /** 8g: a monster spawner of the overworld the body is to leave be (a farm): it neither mines nor lights it (spawners.ts). */
  keepSpawner(position: Vec3Like): Promise<{ kept: boolean; text: string }>;
  /** 7t: in the Nether after the rods (9g: or at once for a forest met in the fortress search), the pearls: to a warped forest (seen, else searched for as the fortress is), its endermen one at a time by 6k's rules, eating between, until the pearls (14), the time, or food, health or gear short; then back to the portal (with the pearls, only once the rods are done). */
  pearlHunt(options?: PearlHuntOptions): Promise<PearlHuntResult>;
  /** The food for the Nether in one go (6n): by day at the surface (climbing up first), the grown animals and the cheap food in sight taken, on outward to ground not looked over, the meat cooked; until the meals (default 24: the gate's 16 and a margin, 6o), the time, the dusk or danger. */
  gatherFood(options?: GatherFoodOptions): Promise<GatherFoodResult>;
  /** Through the cave the bot is in (or the first one a stair down meets), open space to open space by what the eyes saw, taking the ore wanted in sight with its vein, until it is carried, a lava lake fit for the cast is found, or the time, low health or danger (6q). */
  exploreCave(options?: ExploreCaveOptions): Promise<ExploreCaveResult>;
  /** 9k: the strip mine at the level of what is wanted: a main tunnel and shafts one high at the eyes' height left and right every 4 cells (none with lava alone looked for, strip1), the ore in sight taken with its vein, lava and water sealed (or, lava wanted, a stand one over it), the tunnel turned where its way ends (stripMine.ts). */
  stripMine(options?: StripMineOptions): Promise<StripMineResult>;
  /** Digs the block at a position with the best carried tool and picks up the drop; an ore's vein with it, the rest in sight (6c; vein: false for one block). */
  mine(position: Vec3Like, options?: MineOptions): Promise<MineResult>;
  /** Under water: a door carried placed at the feet, its air breathed until full, the door dug again (4o); without a door, back to the last air or a pocket dug (4o2). */
  breathe(): Promise<DoorAir>;
  /**
   * Mines `count` blocks matching a name ("*" wildcard), nearest first, within maxDistance (48) of where it started.
   * `count` is blocks mined, not items gained: a drop can fall out of reach (`missedDrops`), so check `collected`.
   * An ore's vein is mined whole with each block (6c), so the count is a minimum; vein: false keeps to it.
   */
  collect(block: string, count?: number, options?: CollectOptions): Promise<CollectResult>;
  /** Places a carried block at an exact position; a solid block must touch that position. */
  place(item: string, position: Vec3Like): Promise<PlaceResult>;
  /** Places a carried block on the ground somewhere within reach and returns where (craft and smelt set down their own table or furnace since 6s). */
  placeNearby(item: string): Promise<PlaceResult>;
  /** Crafts until at least `count` were made; a recipe that needs a crafting table uses one near, else one the body sets down and takes back (6s), after the last craft in a row (9i). */
  craft(item: string, count?: number): Promise<CraftResult>;
  /** Smelts `count` items in a furnace at hand or a short walk off, else one set down or made on the spot and dug back (6s); about 10 s each. Options: fuel. */
  smelt(item: string, count?: number, options?: SmeltOptions): Promise<SmeltResult>;
  /** Holds an item, or wears it with slot "head" | "torso" | "legs" | "feet" | "off-hand". */
  equip(item: string, slot?: EquipSlot): Promise<EquipResult>;
  /** Eats one item; without a name, the most fitting safe food carried. */
  eat(item?: string): Promise<EatResult>;
  /** Fights an entity (id, or {name} for the nearest of that kind) until it is dead and collects its drops; shoots when it stays out of reach and a bow is carried. 12j: the ender dragon only once every pillar of the End is cleared of its crystal (crystalBook.ts), else the open pillars (failed). */
  attack(target: number | { name: string; maxDistance?: number }, options?: AttackOptions): Promise<AttackResult>;
  /** Shoots at an entity with the bow (aimed with the arc, leading a moving target) until it dies; collects its drops. Options: shots (8), timeoutMs. 11f: an end crystal with no arrows (or once they ran out) by hand (`byHand`, smashCrystal). 12j: the ender dragon as attack. */
  shoot(target: number | { name: string; maxDistance?: number }, options?: ShootOptions): Promise<ShootTargetResult & { byHand?: SmashCrystalResult }>;
  /** 11f: an end crystal broken by hand from cover (the owner's two ways): up a tower beside its pillar, or onto its top behind two blocks; down again. Options: timeoutMs, down. */
  smashCrystal(target: number | { name: string; maxDistance?: number }, options?: SmashCrystalOptions): Promise<SmashCrystalResult>;
  /** Does nothing for a while. */
  wait(ms: number): Promise<void>;

  // --- storage, beds, deep mining ---
  /** What a chest (or barrel) holds; the nearest within 16 blocks unless a position is given. Walks to it. */
  chestContents(position?: Vec3Like): Promise<ChestInfo>;
  /** Puts items into a chest: { cobblestone: 32, dirt: "all" }. Options: position. */
  deposit(items: ItemAmounts, options?: ChestOptions): Promise<DepositResult>;
  /** Takes items out of a chest: { iron_ingot: 3, coal: "all" }. Options: position. */
  withdraw(items: ItemAmounts, options?: ChestOptions): Promise<WithdrawResult>;
  /** Sleeps in a bed within 16 blocks (or at a position) until morning; this sets the respawn point. Night or thunderstorm only. */
  sleep(position?: Vec3Like): Promise<SleepResult>;
  /** Digs a staircase down until the feet are at targetY, stopping with the reason at lava, water or a drop. Options: direction, maxSteps. */
  digDown(targetY: number, options?: DigDownOptions): Promise<DigDownResult>;
  /** A pillar under the bot by jump and place, `height` blocks (a block over the head dug first, as mc.mine digs); a negative height digs back down under the feet. */
  pillar(height: number): Promise<PillarResult>;

  // --- items on blocks, armour, portals ---
  /** Uses a carried item on a block: fills or empties a bucket, lights a fire or a portal; says what changed. */
  useOn(item: string, position: Vec3Like): Promise<UseOnResult>;
  /** Puts on the best armour carried for every slot; with { gold: true } one golden piece (piglins). */
  wearArmor(options?: { gold?: boolean }): Promise<WearArmorResult>;
  /**
   * Walks into the nearest nether or end portal (or the one at a position), goes through and steps out on the other side.
   * Arriving in the Nether it covers lava next to the way out with carried stone or netherrack, puts on a carried golden piece when piglins are about, and says what waits there (`arrival`).
   * 7t: out of the Nether with the rods and under 14 pearls (12 before pearl1) it says so once a visit (missing_kit, the pearl hunt's call); never when the bot must get out.
   */
  enterPortal(position?: Vec3Like): Promise<PortalResult & { arrival?: string; note?: string }>;
  /** Uses a carried item in the air (an eye of ender, an ender pearl); for an eye, says which way it flew and picks it up again. Options: toward. */
  useItem(item: string, options?: { toward?: Vec3Like }): Promise<UseItemResult>;

  // --- talking and handing over ---
  /** Says a line in public chat, as a player types it (at most 256 characters, no commands); waits out the server's rate limit. */
  chat(text: string): Promise<ChatResult>;
  /** Whispers a line to one online player (/msg); only they see it. */
  whisper(player: string, text: string): Promise<ChatResult>;
  /** Walks up to an online player in view and drops count (default 1, or "all") of a carried item toward them. */
  give(player: string, item: string, count?: number | "all"): Promise<GiveResult>;

  // --- villagers (6h) ---
  /**
   * Trades for `count` more of an item with a villager in sight that sells it, paying with emeralds and,
   * when they are short, selling it sticks made from wood beyond the reserve; for arrows with no fletcher
   * in sight an unemployed villager is made one with a carried fletching table placed near it. Without an
   * item: the offers on the screen of a villager in sight (options.villager, or the nearest with a
   * profession): walks up to it, opens the screen, reads, closes.
   */
  trade(item?: string | TradeOptions, count?: number, options?: TradeOptions): Promise<TradeResult | TradesResult>;
  /**
   * mount1 (mount.ts): into or onto something that is there, as a player gets on: a boat, a minecart, a horse or another
   * animal. `target`: an entity's id, a name ("boat" any boat or raft, "minecart", "horse", an entity's own name, "*" a
   * wildcard) or a player's name (what that player rides). Walks within reach and sight of it, looks at it and clicks it
   * (an animal with the empty hand). In a second seat, a cart and on a bare animal the bot rides along; from a boat's
   * first seat on the water and on a saddled horse goTo steers it (mount2, steer.ts). mount4: a saddle the bot carries is
   * put on a tame, bare horse, donkey or mule first (a click with the saddle in the hand), also when the bot sits on it
   * already (off, the saddle on, on again); one that is not tame takes none. Seated, a program's wait, eat, equip,
   * wearArmor, chat and whisper are answered in the seat; every other action gets off first. Throws not_found (nothing
   * of that name in view; that player rides nothing), unreachable, failed (the click seated it nowhere: full, too
   * young, needs a saddle).
   */
  mount(target: number | string, options?: MountOptions): Promise<MountResult>;
  /**
   * mount1: off what the bot rides, by the sneak key, as a player gets off; the game sets it down beside the vehicle. Rides
   * nothing: `left` is null. follow1d, `{ take: true }`: a boat or raft nobody else sits in is broken and its item picked up
   * (`took`); the option is the follow order's (orders.ts) and is not in the model's reference.
   */
  dismount(options?: DismountOptions): Promise<DismountResult>;
}

/**
 * Binds the actions to one context, so everything started through this object stops with its signal. 9i: with
 * `tables` (a program's run, body.ts), crafts in a row keep the table set down for them standing; any other call
 * takes it back first (crafting.ts keepTablesFirst), the program's end too (body.ts).
 */
/** 17c2: a living entity's health in its metadata (1.21: the entity's 0 to 7, the living one's hand 8, health 9). */
const LIVING_HEALTH = 9;

/**
 * 20e2 (cobweb.ts webMineRefusal): the model's mc.mine of a cobweb with neither a sword nor shears carried, refused before any
 * walk (missing_tool, the tools named); null for any other block, a bad position (mine's own error) or a block not loaded.
 */
function mineWebRefusal(bot: Bot, position: unknown): ActionError | null {
  let pos: Vec3;
  try {
    pos = requirePos(position as Vec3Like, "mine position").floored();
  } catch {
    return null;
  }
  const carried = [...bot.inventory.items().map((i) => i.name), bot.inventory.slots[45]?.name ?? ""];
  const words = webMineRefusal(bot.blockAt(pos)?.name, carried, pos);
  if (!words) return null;
  const tools = Object.keys(bot.registry.blocksByName.cobweb?.harvestTools ?? {}).map((id) => bot.registry.items[Number(id)]?.name).filter((n): n is string => !!n);
  return new ActionError("missing_tool", words, { block: "cobweb", tools });
}

/** nest1 (nest.ts refuseIntoNest): mc.mine of a block in a nest of cave spider spawners, refused with the reason; null: not in one, or dug from outside its reach. */
function nestMineRefusal(bot: Bot, position: unknown): ActionError | null {
  try {
    const pos = requirePos(position as Vec3Like, "mine position").floored();
    refuseIntoNest(bot, pos, `mine (${pos.x}, ${pos.y}, ${pos.z})`, false);
    return null;
  } catch (error) {
    // A position that is none is the dig's own error.
    return error instanceof ActionError && error.code === "unreachable" ? error : null;
  }
}

export function createApi(ctx: ActionContext, tables?: TableKeep): McApi {
  const { bot } = ctx;
  const look = <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A): R => {
    throwIfAborted(ctx);
    return fn(...args);
  };
  // In sight only (the vanilla profile, phase 5g): what an action would pick itself through walls, the
  // nearest of a kind, is picked among what the bot sees; none in sight is an error, as for a player.
  const sighted = (): boolean => inSightOnly(perceptionOf(bot));
  // w17: a program keeps its hands off a settlement's buildings (keepClear.ts): they are built by their work packages
  // (the build hands' own clicks, which do not come through here) and entered by their doors.
  const offBuildings = async (code: "cannot_dig" | "cannot_place", position: Vec3Like): Promise<void> => {
    const site = position && typeof position.x === "number" && typeof position.y === "number" && typeof position.z === "number" ? guardedSite(position) : null;
    // w23: nor off its roads: a road's gravel is the road, not a place to fetch gravel from.
    if (site?.road) {
      throw new ActionError(code, `(${position.x}, ${position.y}, ${position.z}) is of the road ${site.name} of the settlement: a road is built by its work package only and stays as it lies; ${code === "cannot_dig" ? "dig" : "set the block"} somewhere else (what a road needs comes from ground away from the village's roads and buildings)`, { road: site.name });
    }
    // ct19: nor off a town's wall, and no way is dug through it: it has gates.
    if (site?.wall) {
      throw new ActionError(code, `(${position.x}, ${position.y}, ${position.z}) is of the town wall (${site.name}): the wall is built by its work packages only and stays as it stands; ${code === "cannot_dig" ? "dig" : "set the block"} somewhere else, and pass the wall through one of its gates`, { wall: site.name });
    }
    // site3: an agent's own build is closed as a settlement's building is; build_structure changes it.
    if (site?.own) {
      const building = site.name;
      throw new ActionError(code, `(${position.x}, ${position.y}, ${position.z}) is in the building ${building} an agent built: it is changed by build_structure and taken down by build_take_down (of the agent that built it) only, and entered by its door; ${code === "cannot_dig" ? "dig" : "set the block"} somewhere else`, { building });
    }
    if (site) {
      const building = site.name;
      throw new ActionError(code, `(${position.x}, ${position.y}, ${position.z}) is in the building ${building} of the settlement: it is built by its work packages only and entered by its door; ${code === "cannot_dig" ? "dig" : "set the block"} somewhere else`, { building });
    }
  };
  type Cell = Parameters<NonNullable<CollectOptions["seenBy"]>>[0];
  const notOfABuilding = (seen: ((cell: Cell) => boolean) | null): { seenBy?: (cell: Cell) => boolean } =>
    buildingsGuarded() ? { seenBy: (cell) => guardedAt(cell) === null && (seen ? seen(cell) : true) } : seen ? { seenBy: seen } : {};
  // site1 (siteRules.ts, the owner's rules for a building site): building work is a task that builds or a part of one.
  const siteWork = (): boolean => siteTidy(bot) || isBuildingTask(bot);
  const siteLook: SiteLook = (p) => bot.blockAt(p);
  const nearASite = (x: number, z: number): KeptSite | null => (sitesKnown() ? nearSite(x, z, GATHER_MARGIN) : null);
  // mc.collect leaves a site's ground as it is, and in building work what water touches (asked inside its search).
  // chk3 (siteRules.ts gatherBuildingOnly, the owner's word): the site's ground and margin in building work only.
  const offTheSites = (): Pick<CollectOptions, "leaveOut"> => {
    const building = siteWork();
    if (!(gatherHolds(building) && sitesKnown()) && !(siteRulesKnobs.water && building)) return {};
    const start = bot.entity.position.clone();
    const columns = new Map<string, KeptSite | null>();
    let named: string | null = null;
    const near = (x: number, z: number): KeptSite | null => {
      const key = `${Math.floor(x)},${Math.floor(z)}`;
      let site = columns.get(key);
      if (site === undefined) columns.set(key, (site = nearASite(x, z)));
      if (site) named ??= site.name;
      return site;
    };
    return {
      leaveOut: {
        test: (cell) => gatherLeftOut(cell, { near, wet: (c) => waterAt(siteLook, c), building }),
        words: (left) => leftOutWords(left as Partial<Record<LeftOut, number>>, named, left.site ? offTheSite(start, nearASite) : null)
      }
    };
  };
  // No shaft and no mine begins on a site's ground (chk3: in building work).
  const offSiteDig = async (what: string): Promise<void> => {
    const why = sitesKnown() ? digStartRefusal(bot.entity.position, nearASite, what, siteWork()) : null;
    if (why) throw new ActionError("cannot_dig", why, { site: true });
  };
  // iron1 (ironTopUp.ts, the owner's word of 2026-12-16; iron1b: in an End run only): before the lava search, once a bot, the iron reserve topped up to its
  // 10 by the strip mine's own iron mining (the model's mc.stripMine as bound below); the call then goes on, its time fitted to
  // what the program has left, and a strip mine for lava starts its own stair from the iron's tunnel (fresh).
  const topUp = (entry: string): Promise<TopUpDone | null> => topUpBeforeLava(ctx, entry, (o) => offSiteDig("mine").then(() => stripMine(caveWalkGuard(ctx), o)));
  const lavaWanted = (options: unknown): boolean => (options as { want?: { lava?: unknown } } | null | undefined)?.want?.lava === true;
  const fitted = <T extends { maxSeconds?: number }>(options: T, done: TopUpDone | null, fallback: number): T => {
    if (!done || options === null || typeof options !== "object") return options;
    const s = fitSeconds(options.maxSeconds, fallback, programTimeLeft(bot));
    return s === options.maxSeconds ? options : { ...options, maxSeconds: s };
  };
  // A chest or barrel set in building work: dry, on top, off what is planned, beside the store that stands (not the
  // code's own leaving chest, stash.ts).
  const storeIds = ["chest", "trapped_chest", "barrel"].map((n) => bot.registry.blocksByName[n]?.id).filter((id): id is number => typeof id === "number");
  const storesNear = (cell: Vec3Like): Vec3Like[] =>
    bot
      .findBlocks({ point: new Vec3(cell.x, cell.y, cell.z), matching: storeIds, maxDistance: STORE_REACH + 8, count: 32 })
      .filter((p) => Math.hypot(p.x - cell.x, p.z - cell.z) <= STORE_REACH && Math.abs(p.y - cell.y) <= 6)
      .filter((p) => guardedAt(p) === null && storeOnTop(siteLook, p) && chestKeptShut((c) => bot.blockAt(c), p) === null);
  /** The rule for a chest set round `around` (the stores near read once, at the first spot asked), or null when none holds. */
  const chestRule = (item: unknown, around: () => Vec3Like): ((cell: Vec3Like) => string | null) | null => {
    if (!siteRulesKnobs.chests || !isStoreKind(item) || !siteWork() || codeChests.has(bot)) return null;
    const name = String(item).replace(/^minecraft:/, "");
    let stores: Vec3Like[] | null = null;
    return (cell) => chestRefusal(cell, name, { look: siteLook, planned: keptClearAt, stores: (stores ??= storesNear(around())) });
  };
  const chestHeld = async (item: unknown, position: Vec3Like): Promise<void> => {
    if (!position || typeof position.x !== "number" || typeof position.y !== "number" || typeof position.z !== "number") return;
    const why = chestRule(item, () => position)?.(position) ?? null;
    if (why) throw new ActionError("cannot_place", why, { site: true });
  };
  // 17c2: the attack's target when it is one a fight is with (a hostile, a neutral one), else null (an animal, none found: attack's own errors).
  const weakFoeOf = (target: number | { name: string; maxDistance?: number }): { id: number; name: string } | null => {
    let entity;
    try {
      entity = resolveTarget(bot, target);
    } catch {
      return null;
    }
    const info = describeEntity(bot, entity);
    return info.kind === "hostile" || info.kind === "neutral" ? { id: entity.id, name: info.name } : null;
  };
  const inSight = (target: number | { name: string; maxDistance?: number }, options?: AttackOptions): number | { name: string; maxDistance?: number } =>
    // Within 16 unless told otherwise, as the open profile's own search for { name } (5i, review).
    // 21g (dragonFight.ts dragonFromServer): the portal fight at the dragon by name, from the server's data in the vanilla profile too.
    typeof target === "object" && target !== null && sighted() && !dragonFromServer(target, options) ? nearestEntityInSight(bot, target.name, target.maxDistance ?? 16).id : target;
  const nearestOf = (patterns: string[], maxDistance: number): Vec3Like | undefined =>
    patterns
      .map((pattern) => perceivedFindBlocks(bot, pattern, { maxDistance, count: 1 })[0])
      .filter((b): b is BlockInfo => !!b)
      .sort((a, b) => a.distance - b.distance)[0]?.position;
  const containerInSight = (): Vec3Like | undefined => {
    if (!sighted()) return undefined;
    const found = nearestOf(["chest", "trapped_chest", "barrel"], 16);
    if (!found) throw new ActionError("not_found", "no chest or barrel in sight within 16 blocks");
    return found;
  };
  const portalInSight = (): Vec3Like => {
    const found = nearestOf(["nether_portal", "end_portal"], 16);
    if (!found) throw new ActionError("not_found", "no portal in sight within 16 blocks");
    return found;
  };
  // 9w: an ore search by hand (oreSearch.ts): this program's mc.mine of plain rock counted for the note.
  const rockDug = rockDigCounter(bot);
  const noteRock = <T extends MineResult>(r: T): T => {
    const note = rockDug(r?.mined?.name);
    if (note) ctx.report?.({ type: "reflex", name: "ore_search", detail: note });
    return r;
  };
  // 6f: each call counted while it runs (calls.ts), for what may cut into a program (chickens.ts).
  // 6l: a call that takes the bot away packs the body's cooking first (cook.ts packFirst).
  const api = packFirst<McApi>(ctx, {
    observe: look(() => observeAs(bot)),
    inventory: look(() => countInventory(bot.inventory.slots)),
    findBlocks: look((name, options) => perceivedFindBlocks(bot, name, options)),
    blockAt: look((position) => perceivedBlockAt(bot, position)),
    nearbyEntities: look((options) => perceivedNearbyEntities(bot, options)),
    recipes: look((item) => recipesFor(bot, item)),
    toolsFor: look((block) => toolsForBlock(bot, block)),
    // 6w: under a roof (a flooded cave) the land beyond its rock, not the rock 20 over the bot (landScan.ts).
    nearestLand: look((options) => nearestLandOf(bot, options?.maxDistance ?? 160)),

    // 6q: after the model's own mining below ground, a cave it opened is said (caves.ts caveCue), with the call to explore it.
    // 7w: no walk is refused for a death or a flight at a place any more (the owner, 2026-11-22: where it is too
    // dangerous the reflexes take care of it; docs/phases/7w.md). Async, so that a refusal is a rejection as every
    // other error of the call.
    goTo: async (position, options) => {
      // 7q: not into a pillager outpost (outpost.ts) unless the program says it means to ({outpost: true}).
      const meant = (options as { outpost?: unknown } | undefined)?.outpost === true;
      if (position && typeof position.x === "number" && typeof position.z === "number") refuseIntoOutpost(bot, { x: position.x, ...(typeof (position as Vec3Like).y === "number" ? { y: (position as Vec3Like).y } : {}), z: position.z }, `goTo (${position.x}, ${position.z})`, meant);
      // nest1: nor into a nest of cave spider spawners (nest.ts): the body leaves it at once.
      if (position && typeof position.x === "number" && typeof (position as Vec3Like).y === "number" && typeof position.z === "number") refuseIntoNest(bot, position as Vec3Like, `goTo (${position.x}, ${(position as Vec3Like).y}, ${position.z})`);
      // 14e: nor into a bastion remnant (bastion.ts), nor deeper into one from inside it, unless it says so ({bastion: true}).
      // 14l: with all the rods carried nor into a nether fortress, unless it says so ({fortress: true}).
      // 14r, the owner's word (a portal in a zone is not blocked): a walk to the visit's nether portal (within AT_PORTAL of its
      // cell) is one meant into the zones the portal lies in (bastion.ts portalWalkZones).
      const toPortal = position && typeof position.x === "number" && typeof position.z === "number" ? portalWalkZones(bot, netherPortalOf(bot), position) : null;
      const intoBastion = (options as { bastion?: unknown } | undefined)?.bastion === true || toPortal?.bastion === true;
      const intoFortress = (options as { fortress?: unknown } | undefined)?.fortress === true || toPortal?.fortress === true;
      // 15k: nor into an ancient city (ancientCity.ts), nor deeper into one from inside it, unless it says so ({city: true}); a
      // goal with no height at the bot's own (a walk at the surface over a city is none into it).
      // pass1 (cityPass.ts headedFor): or the place a walk of the bot was sneaking toward through a city's zone already.
      const headed = (): boolean => cityPassKnobs.quiet && !!position && typeof position.x === "number" && typeof position.z === "number" && headedFor(bot, { x: position.x, z: position.z });
      const intoCity = (options as { city?: unknown } | undefined)?.city === true || headed();
      const goalY = typeof (position as Vec3Like | undefined)?.y === "number" ? (position as Vec3Like).y : bot.entity?.position?.y;
      if (position && typeof position.x === "number" && typeof position.z === "number") refuseIntoBastion(bot, { x: position.x, ...(typeof goalY === "number" ? { y: goalY } : {}), z: position.z }, `goTo (${position.x}, ${position.z})`, { bastion: intoBastion, fortress: intoFortress, city: intoCity });
      // 13h: in the End run no walk into a nether portal out of the Nether while mc.enterPortal refuses the way out (netherExit.ts).
      const portalRefusal = goToPortalRefusal(bot, position, (options as { range?: number } | undefined)?.range ?? 1);
      if (portalRefusal) throw new ActionError("missing_kit", portalRefusal, { netherStep: true });
      // 17f (ceilingGold.ts, the owner's word): in the Nether no walk to a nether_gold_ore in a ceiling (a build up to it).
      const ceilingRefusal = ceilingGoldRefusal(bot, position, "walked to");
      if (ceilingRefusal) throw ceilingRefusal;
      // 8u: bare or with no food, no walk into an open cave (bareCave.ts).
      // 15k: and while it walks, an ancient city's zone seen on the way with the goal in it stops the walk (walkWatchedForCities).
      const goalAt = { x: position.x, ...(typeof goalY === "number" ? { y: goalY } : {}), z: position.z };
      // mount2 (steer.ts): from a boat's first seat on the water, or on a saddled horse, the way is the vehicle's: rowed or
      // ridden there, the bot still on it. Every other seat was left before this call began (offSeatFirst below).
      if (steerOf(bot)) return steerTo(ctx, { x: position.x, z: position.z }, options ?? {});
      // 17f2 (ceilingGold.ts walkUnderCeilingGold): to a nether_gold_ore in a ceiling within 12 with a floor under it, along the floor under it first.
      // pass1: `under` is the context a leg of the walk runs under (cityPass.ts stops a leg where a city's zone begins).
      let under = ctx;
      const plainWalk = (): Promise<GoToResult> =>
        walkWatchedForCities(under, goalAt, `goTo (${position.x}, ${position.z})`, (c) => {
          const guarded = caveWalkGuard(c);
          return withCaveCue(c, walkUnderCeilingGold(guarded, position).then(() => goTo(guarded, position, options)));
        });
      // 19e (bastion.ts fortressFoodLeaving, fortressFoodKnobs.leave, off: the measured way into the fortress's unseen parts, see
      // bastion.ts's head): at FOOD OUT, from inside a fortress whose zone does not act yet, to a place outside it: out of it first
      // (the hunt's walk out with all the rods, pearlHunt.ts leaveFortress), then on with its zone acting (round it). Not a walk
      // meant into it (or to a portal in it).
      const leaving = intoFortress ? [] : fortressFoodLeaving(bot, goalAt);
      const timeoutMs = (options as { timeoutMs?: number } | undefined)?.timeoutMs;
      const walk =
        leaving.length === 0
          ? plainWalk
          : async (): Promise<GoToResult> => {
              const out = await leaveFortress(ctx, leaving, Date.now() + Math.min(fortressLeaveKnobs.timeoutMs, typeof timeoutMs === "number" && timeoutMs > 0 ? timeoutMs : fortressLeaveKnobs.timeoutMs) + 1000);
              // The zone acts once the bot stands out of it (bastion.ts fortressZonesOn, read every 250 ms): read before the plan.
              await pause(ctx, 300);
              fortressFoodLeaving(bot, goalAt);
              return { ...(await plainWalk()), outOfFortress: out };
            };
      const walkPass = (c: ActionContext): Promise<GoToResult> => {
        under = c;
        return walkMeant().finally(() => {
          under = ctx;
        });
      };
      const walkBastion = intoBastion ? (): Promise<GoToResult> => withBastionAllowed(bot, walk) : walk;
      const walkFortress = intoFortress ? (): Promise<GoToResult> => withFortressAllowed(bot, walkBastion) : walkBastion;
      // pass1: read at each leg (a walk that sneaked through a zone is headed for its goal from then on).
      const walkMeant = (): Promise<GoToResult> => (intoCity || headed() ? withCityAllowed(bot, walkFortress) : walkFortress());
      if (meant) return withOutpostAllowed(bot, walkMeant);
      // pass1 (cityPass.ts): in an ancient city's zone the walk is sneaked, and a walk that comes into one goes on sneaking.
      if (cityPassKnobs.quiet && cityZoneOn(bot) && normalizeDimension(bot.game?.dimension) === "overworld") return passCities(ctx, goalAt, (options as { range?: number } | undefined)?.range ?? 1, timeoutMs, walkPass);
      return walkMeant();
    },
    sneakTo: (position, options) => sneakTo(ctx, position, options ?? {}),
    buryWarden: (options) => buryWarden(ctx, options ?? {}),
    fightGolem: (options) => fightGolem(ctx, options ?? {}),
    fightWither: (options) => fightWither(ctx, options ?? {}),
    bridge: (target) => bridgeTo(ctx, target, (c, g, t, w) => runGoal(c, g, t, w).then(() => 0)),
    obsidian: (count) => makeObsidian(ctx, count),
    // iron1: the lava search's first call tops the iron reserve up first (ironTopUp.ts), once a bot.
    castPortal: (options) => topUp("mc.castPortal").then((t) => castPortal(ctx, fitted(options ?? {}, t, 480))),
    // 14l: the fortress's own calls keep no fortress zone (bastion.ts withFortressAllowed): the rods' place is never kept off.
    findFortress: (options) => withFortressAllowed(bot, () => findFortressOrForest(ctx, options)),
    boatDown: (options) => boatDown(ctx, options),
    findSpawner: (options) => withFortressAllowed(bot, () => findSpawner(ctx, options)),
    findStronghold: (options) => findStronghold(ctx, options ?? {}),
    blazeCage: (options) => withFortressAllowed(bot, () => blazeCage(ctx, options)),
    keepSpawner: async (position) => keepSpawner(bot, requirePos(position, "spawner position")),
    pearlHunt: (options) => pearlHunt(ctx, options ?? {}),
    // peace1 (cook.ts foodAsked): the model's call cooks what it hunts on peaceful too, where the body cooks nothing by itself.
    gatherFood: (options) => foodAsked(ctx.bot, () => gatherFood(ctx, options ?? {})),
    // iron1: with lava wanted, the iron reserve topped up first (ironTopUp.ts), once a bot.
    exploreCave: (options) => (lavaWanted(options) ? topUp("mc.exploreCave") : Promise.resolve(null)).then((t) => exploreCave(ctx, fitted(options ?? {}, t, 300))),
    // 9k: its walks judged as mine's (bareCave.ts), the cue after it as after any mining call (a cave it opened).
    // site1: not from a building site's ground (siteRules.ts digStartRefusal).
    // iron1: with lava wanted, the iron reserve topped up first (ironTopUp.ts), once a bot; the lava's own stair then starts
    // from where the iron's tunnel left the bot (fresh: not on in the iron's tunnel at y 16).
    stripMine: (options) =>
      withCaveCue(
        ctx,
        offSiteDig("mine")
          .then(() => (lavaWanted(options) ? topUp("mc.stripMine") : null))
          .then((t) => stripMine(caveWalkGuard(ctx), t ? { ...fitted(options ?? {}, t, 300), fresh: true } : (options ?? {})))
      ),
    breathe: () => breathe(ctx),
    // An ore's whole vein unless the program says vein: false (6c, the owner's rule). 8u: bare or with no food, their walks into no open cave (bareCave.ts).
    // 9w: plain rock dug by hand while the step looks for ore and 128 stone or more are carried: a note naming mc.stripMine (oreSearch.ts).
    // 17f (ceilingGold.ts, the owner's word): in the Nether no dig of a nether_gold_ore in a ceiling (a build up to it), said as a dig's error.
    mine: (position, options) => {
      const ceilingRefusal = ceilingGoldRefusal(bot, position, "dug");
      if (ceilingRefusal) return digTraced(bot, "mine", Promise.reject(ceilingRefusal));
      // 20e2 (cobweb.ts webMineRefusal, cobwebKnobs.mineCutter; the owner's word): a cobweb is mined only with a sword or shears.
      const webRefusal = mineWebRefusal(bot, position);
      if (webRefusal) return digTraced(bot, "mine", Promise.reject(webRefusal));
      // nest1 (nest.ts): nor a block in a nest of cave spider spawners.
      const nestRefusal = nestMineRefusal(bot, position);
      if (nestRefusal) return digTraced(bot, "mine", Promise.reject(nestRefusal));
      // 17f2 (ceilingGold.ts walkUnderCeilingGold): one in a ceiling within 12 with a floor under it: along the floor under it first.
      const guarded = caveWalkGuard(ctx);
      // w17: off a settlement's buildings, roads and wall first (keepClear.ts); w15: a log takes its trunk with it (mineAndFell).
      return withCaveCue(ctx, digTraced(bot, "mine", offBuildings("cannot_dig", position).then(() => walkUnderCeilingGold(guarded, position)).then(() => mineAndFell(guarded, position, { ...options, vein: options?.vein !== false })).then(noteRock)));
    },
    // 17f: and mc.collect of it skips the ceiling's (ceilingCollectSkip), the floor's first. 17f2: the ceiling's it takes walked under first.
    collect: (block, count, options) => {
      // tower1 (endStoneHold.ts, the owner's word): in the End run while crystals stand, no end stone dug while the towers' blocks carried do.
      const hold = endStoneHoldOf(bot, String(block));
      if (hold) return Promise.reject(new ActionError("cannot_dig", hold, { endStoneHold: true }));
      const guarded = caveWalkGuard(ctx);
      const skip = ceilingCollectSkip(bot, block);
      const skipCell = skip ? { ...skip, before: (cell: Vec3Like) => walkUnderCeilingGold(guarded, cell) } : null;
      return withCaveCue(ctx, digTraced(bot, "collect", collect(guarded, block, count, { ...options, vein: options?.vein !== false, ...notOfABuilding(sighted() ? seenNow(bot) : null), ...offTheSites(), ...(skipCell ? { skipCell } : {}) }), { block: String(block), count: count ?? 1 }));
    },
    // 19g (tableKit.ts, crafting.ts placeKept): a crafting table the program places is the run's kept table, taken back after its use.
    // 20b (flammableFloor.ts): the model's block that burns is refused as a floor lava sets alight.
    // w17 (keepClear.ts): and none into a settlement's buildings, roads and wall.
    // site1 (siteRules.ts): and in building work a chest only on top, dry, beside the site's store.
    place: (item, position) => offBuildings("cannot_place", position).then(() => chestHeld(item, position)).then(() => placeKept(ctx, tables, "mc.place", item, (c) => place(c, item, position, { floorCheck: true }))),
    placeNearby: (item) => {
      const refuse = chestRule(item, () => bot.entity.position);
      return placeKept(ctx, tables, "mc.placeNearby", item, (c) => placeNearby(c, item, refuse ? { refuse } : {}));
    },
    // 14s3 (craftWindow.ts, the owner's word): what the body made of the item since the model's last view is left out. 20f
    // (woodReserve.ts cutsPickaxeWood): the program's craft (true) keeps two pickaxes' wood.
    craft: async (item, count) => {
      const name = bot.registry.itemsByName[String(item).replace(/^minecraft:/, "")]?.name;
      const want = count ?? 1;
      const blind = name && Number.isInteger(want) && want >= 1 ? takeBlind(bot, name, want, countInventory(bot.inventory.slots)[name] ?? 0) : null;
      if (!blind || !name) return craft(ctx, item, count, tables, true);
      ctx.report?.({ type: "reflex", name: "craft", detail: blind.words });
      const skipped = { count: blind.skip, words: blind.words };
      if (blind.skip >= want) return { crafted: { name, count: 0 }, usedTable: false, skipped };
      return { ...(await craft(ctx, item, want - blind.skip, tables, true)), skipped };
    },
    smelt: (item, count, options) => smelt(ctx, item, count, options),
    equip: (item, slot) => equip(ctx, item, slot),
    eat: (item) => eat(ctx, item),
    // 6k: an enderman the watcher's way (the look, the boat trap, the shield), not while another mob is hostile (endermen.ts).
    // 17c2 (parched.ts weakAttackRefusal, parchedKnobs.weakFlee, the owner's word: weakened a hit under 2 is no use, flee): weakened
    // so that the weapon's hit is 2 or less, at a hostile (or a neutral one: a fight once struck), refused with the reason; a fight
    // under way ended so once the Weakness comes (boundedByWeakness: a parched's arrow in it), the same words. Not at the kinds the
    // owner has fought whatever (WEAK_STILL_FOUGHT), nor at an animal.
    attack: async (target, options) => {
      const resolved = inSight(target, options);
      const foe = weakFoeOf(resolved);
      const words = (ended: boolean): string => {
        const e = foe ? bot.entities[foe.id] : undefined;
        const health = (e?.metadata as unknown[] | undefined)?.[LIVING_HEALTH];
        const text = weakAttackRefusal({ weapon: chooseWeapon(bot), level: weaknessOf(bot), leftMs: weaknessLeftMs(bot), target: foe?.name ?? "mob", ...(typeof health === "number" ? { health } : {}) });
        return ended ? `the fight ended: ${text}` : text;
      };
      if (foe && weakFleesFrom(foe.name, chooseWeapon(bot), weaknessOf(bot))) throw new ActionError("failed", words(false), { weakness: weaknessOf(bot), target: foe.name });
      // 26a (creaking.ts creakingAttackRefusal, docs/phases/26a.md): a creaking bound to its heart is hurt by nothing a player does
      // (z26e: the blows wore two stone swords to nothing). Its heart's place only where the profile may use it (open, or vanilla
      // once a blow of the bot's showed it: the owner's word of 2026-12-11).
      const bound = foe?.name === "creaking" ? creakingAttackRefusal(bot.entities[foe.id], perceptionOf(bot).mode, heartShown(bot, foe.id)) : null;
      if (bound) throw new ActionError("failed", bound, { target: "creaking" });
      const weak = foe ? boundedByWeakness(ctx, { target: foe.name, weapon: () => chooseWeapon(bot) }) : null;
      const fight = weak?.ctx ?? ctx;
      try {
        const enderman = options?.atPortal ? null : endermanTarget(bot, resolved);
        return enderman !== null ? await killEnderman(fight, enderman, options) : await attack(fight, resolved, options);
      } catch (error) {
        if (weak?.why() && !ctx.signal.aborted) throw new ActionError("failed", words(true), { weakness: weaknessOf(bot), target: foe?.name });
        throw error;
      } finally {
        weak?.stop();
      }
    },
    shoot: async (target, options) => shootOrSmash(ctx, inSight(target), options),
    smashCrystal: async (target, options) => smashCrystal(ctx, inSight(target), options),
    chestContents: async (position) => chestContents(ctx, position ?? containerInSight()),
    deposit: async (items, options) => deposit(ctx, items, options?.position || !sighted() ? options : { ...options, position: containerInSight() }),
    withdraw: async (items, options) => withdraw(ctx, items, options?.position || !sighted() ? options : { ...options, position: containerInSight() }),
    sleep: async (position) => sleepInBed(ctx, position ?? (sighted() ? nearestBlockInSight(bot, "*_bed", 16) : undefined)),
    // 13n2 (the owner's word): out of full gear the stair stops before an open cave (bareCave.ts stairCaveGuard).
    // iron1: a stair down past the iron's band (below y -24, the way to the lakes) tops the iron reserve up first (ironTopUp.ts),
    // once a bot: the strip mine's own stair to y 16 and its tunnel there, then this stair on down from where that left the bot.
    digDown: (targetY, options) =>
      withCaveCue(
        ctx,
        offSiteDig("shaft")
          .then(() => (descentPastIron(normalizeDimension(bot.game?.dimension), targetY) ? topUp("mc.digDown") : null))
          .then(() => digDown(ctx, targetY, options, stairCaveGuard(bot)))
      ),
    // 12p: a block over the head dug as mc.mine digs it, the pillar on (z11j-s4: "a block above the head stops the pillar").
    pillar: (height) => pillar(ctx, requireNumberArg(height, "pillar height"), { digCaps: true }),
    useOn: (item, position) => useOn(ctx, item, position),
    wearArmor: (options) => wearArmor(ctx, options),
    enterPortal: async (position) => {
      // 13h, the owner's word ("portal refused", translated; netherExit.ts): in the End run, out of the Nether refused while its step
      // is open (rods or pearls short) and the kit and food are fine; the words say what to do instead.
      const refusal = exitRefusalOf(bot);
      if (refusal) throw new ActionError("missing_kit", refusal, { netherStep: true });
      // 7t: out of the Nether with the rods and under 14 pearls (12 before pearl1): said once a visit, never when the bot must get out (warpedForest.ts).
      const reminder = pearlReminder(bot);
      if (reminder) throw new ActionError("missing_kit", reminder, { pearls: true });
      // 12o: out of the Nether with the kit fine and the rods or pearls short: the same portal leads back to the same place
      // (a word in the result, once a visit; in the End run 13h refuses that case before the trip).
      const exitWord = exitWordOf(bot);
      const trip = await enterPortal(ctx, position ?? (sighted() ? portalInSight() : undefined));
      if (exitWord && trip.from.dimension === "the_nether" && trip.to.dimension !== "the_nether") {
        markExitWord(bot);
        return { ...trip, note: exitWord };
      }
      if (trip.to.dimension !== "the_nether") return trip;
      noteNetherArrival(bot, trip.to.position);
      // The arrival (5i): lava next to the way out covered, gold on with piglins about, what waits said.
      const arrival = await secureArrival(ctx);
      let walked: string | null = null;
      if (insidePortal(bot) && !(await stepOut(ctx))) {
        // 22c (pocketWalk.ts, pocketKnobs.way): out on foot past the lava falls round the portal, where the pathfinder takes no
        // step beside running lava (z22c: 51 minutes in the portal), before a step into a cell with lava beside it.
        if (pocketKnobs.way) walked = await walkOutOfPocket(ctx);
        if (insidePortal(bot)) await stepOutAnyway(ctx);
      }
      const still = insidePortal(bot) ? "; still standing in the portal: no cell to step out to" : "";
      return { ...trip, position: roundPos(bot.entity.position), arrival: arrival.text + (walked ? `; ${walked}` : "") + still };
    },
    useItem: (item, options) => useItemChecked(ctx, item, options),
    chat: (text) => chat(ctx, text),
    whisper: (player, text) => whisper(ctx, player, text),
    give: (player, item, count) => give(ctx, player, item, count),
    // 6h: with no item (or only { villager }) the offers are read, nothing traded.
    trade: async (item, count, options) => {
      if (item === undefined || item === null) return trades(ctx, options?.villager);
      if (typeof item === "object") return trades(ctx, (item as TradeOptions).villager);
      // Each trade with what it came to, as an "mc_trade" event on the bot for the trace (6h, as mc_dig).
      const t0 = Date.now();
      const emit = (data: Record<string, unknown>): void => {
        try {
          (bot.emit as (event: string, data: unknown) => boolean)("mc_trade", { item, count: count ?? 1, seconds: Math.round((Date.now() - t0) / 100) / 10, ...data });
        } catch {
          // a listener's trouble is not the program's
        }
      };
      return trade(ctx, item, count ?? 1, options ?? {}).then(
        (r) => {
          emit({ trades: r.trades, gave: r.gave, got: r.got, have: r.have, ...(r.made ? { made: r.made } : {}), ...(r.crafted ? { crafted: r.crafted } : {}), ...(r.short ? { short: r.short } : {}) });
          return r;
        },
        (error: unknown) => {
          const e = error as { code?: string; message?: string; data?: Record<string, unknown> };
          emit({ error: e?.code ?? "error", message: String(e?.message ?? error).slice(0, 300), ...(e?.data?.made ? { made: e.data.made } : {}) });
          throw error;
        }
      );
    },
    mount: (target, options) => mount(ctx, target, options),
    dismount: (options) => dismount(ctx, options),
    wait: async (ms) => {
      if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) {
        throw new ActionError("invalid_argument", `wait needs milliseconds >= 0, got ${JSON.stringify(ms)}`);
      }
      // mount1 (mount.ts): seated on something, the wait is only the wait (what it does beside on foot, the cooking, walks).
      if (seatedNow(ctx.bot)) return waitingOnPurpose(ctx.bot, "mc.wait", () => pause(ctx, ms));
      // 6g: while a program waits, the bot looks round (cosmetics.ts; the sent look only);
      // 6i: in the water afloat meanwhile (underwater.ts); 6l: on land the body cooks raw food carried (cook.ts cookingWait).
      // 10k: the model's own wait: never cut by the standstill watch (standstill.ts).
      // 12b: with a ghast firing at the bot in its sight, out of its sight first (ghastAway.ts waitOutOfGhastSight), said in
      // the program's events.
      await waitingOnPurpose(ctx.bot, "mc.wait", () => waiting(ctx.bot, () => waitOutOfGhastSight(ctx, ms, (c, rest) => waitAfloat(c, rest, cookingWait))));
    }
  });
  // mount1 (mount.ts): seated on something, every call that may walk gets off first (SEATED_CALLS: the ones answered in the seat).
  const out = trackCalls<McApi>(bot, offSeatFirst(ctx, tables ? keepTablesFirst(ctx, tables, api) : api, (name) => name === "goTo" && steerOf(bot) !== null));
  // 9w: plain rock collected while the step looks for ore and 128 stone or more are carried: refused before anything of
  // the call (the cooking packed, coal along the way, the table taken back), the refusal in the trace as a dig's error
  // (oreSearch.ts).
  const collectAsked = out.collect;
  out.collect = async (block, count, options) => {
    try {
      refuseRockCollect(bot, block, count);
    } catch (error) {
      return digTraced(bot, "collect", Promise.reject(error), { block: String(block), count: count ?? 1 });
    }
    return collectAsked(block, count, options);
  };
  return out;
}

/**
 * Each mc.mine and mc.collect a program makes, with what it brought, as a "mc_dig" event on the bot for
 * the trace (6c: the raw iron per call, before and after the vein). Nothing reads it in the body.
 */
function digTraced<T extends MineResult | CollectResult>(bot: ActionContext["bot"], call: "mine" | "collect", run: Promise<T>, args: Record<string, unknown> = {}): Promise<T> {
  const emit = (data: Record<string, unknown>): void => {
    try {
      (bot.emit as (event: string, data: unknown) => boolean)("mc_dig", { call, ...args, ...data });
    } catch {
      // a listener's trouble is not the program's
    }
  };
  return run.then(
    (r) => {
      const mineResult = r as MineResult;
      const collectResult = r as CollectResult;
      emit({
        ...(mineResult.mined && typeof mineResult.mined === "object" ? { block: mineResult.mined.name } : { mined: collectResult.mined }),
        collected: r.collected,
        ...(mineResult.vein ? { vein: { mined: mineResult.vein.mined, stoppedBecause: mineResult.vein.stoppedBecause } } : {}),
        // 7w: the drops that fell out of reach, where they lie, and the blocks set under ores to catch them.
        ...(r.missedDrops ? { missedDrops: r.missedDrops } : {}),
        ...(r.dropsLeft ? { dropsLeft: r.dropsLeft } : {}),
        ...(mineResult.caughtDrops ? { caughtDrops: mineResult.caughtDrops } : {})
      });
      return r;
    },
    (error: unknown) => {
      const e = error as { code?: string; data?: { collected?: unknown; mined?: unknown } };
      emit({ error: e?.code ?? "error", ...(e?.data?.collected ? { collected: e.data.collected, mined: e.data.mined } : {}) });
      throw error;
    }
  );
}

/** A program passes JSON: a number argument that came as anything else is refused, not guessed. */
/**
 * 15k: the model's mc.goTo watched while it walks for an ancient city's zone seen since it began (a city is seen from inside its
 * cavity, mostly on the way there): its goal in the zone (or deeper in it from inside) stops the walk where the bot is, with
 * the refusal's words, as at the call (bastion.ts refuseIntoBastion: the city zones only). None while a walk meant into one
 * runs ({city: true}: no zones then), out of the overworld or with the knob off.
 */
async function walkWatchedForCities<T>(ctx: ActionContext, goal: { x: number; y?: number; z: number }, what: string, walk: (c: ActionContext) => Promise<T>): Promise<T> {
  if (!ancientCityKnobs.zone || normalizeDimension(ctx.bot.game?.dimension) !== "overworld") return walk(ctx);
  let refusal: ActionError | null = null;
  const r = await whileSafe(ctx, walk, (bot) => {
    if (refusal) return refusal.message;
    try {
      refuseIntoBastion(bot, goal, what, { bastion: true, fortress: true });
      return null;
    } catch (error) {
      if (!(error instanceof ActionError)) return null;
      refusal = error;
      return error.message;
    }
  });
  if (r.stopped !== undefined) throw refusal ?? new ActionError("unreachable", r.stopped);
  return r.value as T;
}

function requireNumberArg(value: unknown, what: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) throw new ActionError("invalid_argument", `${what} must be a number, got ${JSON.stringify(value)}`);
  return value;
}
