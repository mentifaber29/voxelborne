import type { Bot } from "mineflayer";
import { createApi, type McApi } from "./api";
import { releaseTable, tableKeep } from "./crafting";
import { deathLoss } from "./deathLoss";
import { Mutex, type ActionContext } from "./context";
import { EventLog, type BodyEvent } from "./events";
import { countInventory, normalizeDimension, type Vec3Like } from "../core/worldState";
import { roundPos, setupNavigation, stopNavigation } from "./nav";
import type { Observation } from "./observe";
import { observeAs, perceptionOf } from "./perception";
import { listenForSounds } from "./hearing";
import { DEFAULT_PROGRAM_TIMEOUT_MS, MAX_PROGRAM_TIMEOUT_MS, executeProgram, type HelperSource, type ProgramOutcome } from "./program";
import { Reflexes, type ReflexHost } from "./reflexes";
import { noteOwnBot } from "./legLogs";
import { fixPhysicsRounding, liftOutOfLiquidsAsTheGame } from "./physicsFix";
import { installBambooShapes } from "./bamboo";
import { installDripstoneShapes } from "./dripstone";
import { installSprintPacket } from "./sprintPacket";
import { installWalkFlow } from "./walkFlow";
import { installUseSlow } from "./useSlow";
import { installBlockSpeed } from "./blockSpeed";
import { installCrouch } from "./crouch";
import { installSpeedAttribute } from "./speedAttribute";
import { readMotionAsSent } from "./motionFix";
import { giveListenersRoom } from "./listenerRoom";
import { guardDroppedItems } from "./droppedItemGuard";
import { trackAir } from "./airPocket";
import { useFastBlockSearch } from "./findBlocks";
import { enableSwimming, ownAirOnly, treadWater } from "./underwater";
import { enforcePlayerReach } from "./vanilla";
import { recordPlacements } from "./placed";
import { watchLoot } from "./loot";
import { watchRoomAhead } from "./makeRoom";
import { watchOwnArrows } from "./ownArrows";
import { noteProgram } from "./calls";
import { watchSafety } from "./tidy";
import { watchPushOut } from "./pushOut";
import { trackAttackers } from "./threats";
import { watchCreakingBlows } from "./faceCreaking";
import { followVehicles } from "./riders";
import { watchSeat } from "./mount";
import { avoidBreathInPaths, trackPaths } from "./breath";
import { listenToChat } from "./talk";
import { pillarHandBack } from "./pillarUp";
import { settleWithin } from "./settle";
import { reportBowLockTo } from "./bowLock";
import { cookHoldLeftMs } from "./cook";
import { wallHoldLeftMs } from "./wallHold";
import { Vec3 } from "vec3";
import { HELD_END_SAID_MS, HELD_WAIT_MS, heldWallsActive, heldWallsOf, takeHeldWords } from "./wallsBeside";
import { watchVillages } from "./villageWatch";
import { RUN_HOLD_SLACK_MS, runHoldLeftMs } from "./wardenRun";
import { watchWarpedForests } from "./warpedForest";
import { watchLavaLakes } from "./lavaLakes";
import { watchFortresses } from "./fortressSight";
import { watchTrails } from "./trailWalk";
import { watchStrongholds } from "./strongholdSight";
import { watchCrystals } from "./crystalBook";
import { watchEndEntry } from "./pearlsKept";
import { installCosmetics, programStarts } from "./cosmetics";
import { lookDanger, watchNetherLooks } from "./netherLook";
import { keptCells, spawnPointOf } from "./spawnCell";
import { keepWanderOff } from "./wander";
import { idleHeld } from "./holds";
import { forgetWindowsAtDeath } from "./windows";
import { alignSlotAfterDeath } from "./respawnSlot";
import { LOW_HOLD_MS, watchRespawns } from "./respawnNight";
import { keepPathsOutOfOutposts, watchOutposts } from "./outpost";
import { keepPathsOutOfBastions, watchBastions } from "./bastion";
import { keepPathsOutOfNests, watchNests } from "./nest";
import { watchCities } from "./ancientCity";
import { watchShriekers } from "./deepDark";
import { watchNightFlights } from "./nightBelow";
import { watchSpawners } from "./spawners";
import { StandstillWatch, standstillOn, standstillWords, type StandstillReport } from "./standstill";
import { callsInFlight } from "./calls";
import { homeHoldLeftMs, watchEndVisits, watchWinGame } from "./endExit";
import { goldHoldLeftMs } from "./netherGold";
import { noteView } from "./craftWindow";
import { watchUnnamedHarm } from "./unnamedHarm";

/** How long a program waits for the reflexes and a death's recovery to let go (5m). */
const SETTLE_LIMIT_MS = 20000;
/** A hold in walls with the group round them is waited for this much longer before the next program (5x). */
const WALL_HOLD_SETTLE_MS = 45000;
/** 11m: the flight's hold in its walls (wallHold.ts wallHoldLeftMs: longer with two or more that strike at them) is waited for to its end, and this much past it. */
const WALL_HOLD_SLACK_MS = 5000;
/** 10g: a whole load the body waits for at its station (cook.ts cookHoldLeftMs) holds the next program this much past its end. */
const COOK_HOLD_SLACK_MS = 15000;
/** 7r: the low dig-in's hold (until healed, else till the day: respawnNight.ts) is waited for to its end, up to this. */
const LOW_HOLD_SETTLE_MS = LOW_HOLD_MS + 60000;
/** 14m: the way home through the End's exit portal (endExit.ts) is waited for to its limit, and this much past it. */
const HOME_HOLD_SLACK_MS = 5000;
/** 20d: the golden helmet's gold (netherGold.ts goldHoldLeftMs, helmetAheadKnobs.hold) is waited for to its limit, and this much past it. */
const GOLD_HOLD_SLACK_MS = 5000;

export interface ProgramResult extends ProgramOutcome {
  durationMs: number;
  /** What happened to the bot while the program ran (damage, death, chat, reflexes). */
  events: BodyEvent[];
  /** The situation right after the program ended (after the respawn, if the bot died). */
  observation: Observation;
  /** Set when the bot died while the program ran. */
  death?: DeathReport;
  /** 10k: set when the standstill watch cut the program (standstill.ts): the bot stood with no wait declared. */
  standstill?: StandstillReport;
}

export interface DeathReport {
  position: Vec3Like;
  dimension: string;
  /** What the bot carried shortly before; it lies at `position` for about five minutes. */
  carried: Record<string, number>;
  respawnedAt?: Vec3Like;
  /** Differs from `dimension` after a death in the Nether or the End: the items lie in the other one. */
  respawnedIn?: string;
  /** The server's death line, e.g. "EvalBot tried to swim in lava". */
  message?: string;
  /** Dead in the lava itself (the death event's look at the death cell, 5i). */
  inLava?: boolean;
}

/**
 * What became of the things at once: the one rule of deathLoss.ts (5i; 5j, the README review: here
 * a fire block still counted as burned, so after a fire death the program's error and the death
 * notice disagreed). Burned only in the lava itself, lost in the void; null when they lie there.
 */
export function lossByDeathLine(message: string | undefined, inLava?: boolean): "burned" | "void" | null {
  return deathLoss(message, inLava);
}

/** How long a respawn may take before a program runs anyway. */
const RESPAWN_TIMEOUT_MS = 15000;
/** The emptied inventory arrives in several updates; it counts as settled once quiet this long. */
const INVENTORY_QUIET_MS = 600;
const INVENTORY_SETTLE_TIMEOUT_MS = 5000;

const fmt = (p: Vec3Like): string => `(${p.x}, ${p.y}, ${p.z})`;

function describeItems(items: Record<string, number>): string {
  const entries = Object.entries(items);
  return entries.length === 0 ? "nothing" : entries.map(([name, count]) => `${name} ${count}`).join(", ");
}

/** The plain words for a death, used in the interrupted program's error. */
export function describeDeath(death: DeathReport): string {
  const elsewhere = death.respawnedIn && death.respawnedIn !== death.dimension ? ` in ${death.respawnedIn}` : "";
  const respawn = death.respawnedAt ? ` and respawned at ${fmt(death.respawnedAt)}${elsewhere}` : "";
  const how = death.message ? ` (${death.message})` : "";
  const loss = lossByDeathLine(death.message, death.inLava);
  const carried = Object.keys(death.carried).length > 0 ? describeItems(death.carried) : null;
  // In lava what it carried burns at once, in the void it is gone (4m; it said five minutes either way).
  const items = !carried
    ? "It carried nothing."
    : loss === "burned"
      ? `What it carried (${carried}) burned in the lava at ${fmt(death.position)}: gone.`
      : loss === "void"
        ? `What it carried (${carried}) fell into the void: gone.`
        : `What it carried (${carried}) lies at ${fmt(death.position)} for about five minutes.`;
  return `the bot died at ${fmt(death.position)} in ${death.dimension}${how}${respawn}. ${items}`;
}

/** The server's line for this death: the bot's own system line within 5 s of it, nearest first. */
function deathLine(events: readonly BodyEvent[], name: string, at: number): string | undefined {
  const rest = /^(has made the advancement |has reached the goal |has completed the challenge |joined the game$|left the game$)/;
  const lines = events.filter((e): e is Extract<BodyEvent, { type: "chat" }> => e.type === "chat" && e.source === "system" && e.message.startsWith(`${name} `) && !rest.test(e.message.slice(name.length + 1)) && Math.abs(e.t - at) <= 5000);
  return lines.sort((a, b) => Math.abs(a.t - at) - Math.abs(b.t - at))[0]?.message;
}

export interface BodyOptions {
  /** Start the survival reflexes right away. Default true. */
  reflexes?: boolean;
}

export interface RunProgramOptions {
  /** Default 120 s, at most 600 s. */
  timeoutMs?: number;
  /** Functions the program can call as `helpers.<name>(...)`. */
  helpers?: HelperSource[];
  /**
   * 10k: the standstill watch (standstill.ts): the program is cut once the bot stood STANDSTILL_MS with no wait declared
   * and no work in place. The brain loop's programs ask for it; MC_STANDSTILL=on|off overrides.
   */
  standstill?: boolean;
}

/**
 * The agent's body: one bot plus everything that acts through it.
 * Create it once after the bot has spawned.
 */
export class Body implements ReflexHost {
  readonly hand = new Mutex();
  readonly activity: { fighting: boolean; atDragonHead?: number; portalFight?: boolean; breathSprintUntil?: number } = { fighting: false };
  readonly events: EventLog;
  readonly reflexes: Reflexes;
  private program: { controller: AbortController; interruptReason: string | null } | null = null;
  /** Set from a death until the bot has respawned and its emptied inventory has arrived. */
  private recovering: Promise<void> | null = null;

  constructor(readonly bot: Bot, options: BodyOptions = {}) {
    // lis1: room for the body's listeners before the first of them (listenerRoom.ts).
    giveListenersRoom(bot);
    // 10n: every entity's motion (the bot's own knockback too) as 1.21.9+ sends it, not 8000 times too short (motionFix.ts).
    readMotionAsSent(bot as never);
    // n6gold-1: an item entity seen before its metadata no longer throws out of every getDroppedItem (droppedItemGuard.ts).
    guardDroppedItems(bot);
    fixPhysicsRounding();
    // 19f: a bamboo stalk's post where its column puts it, as the game has it, for the physics, the plugin and every ray (bamboo.ts).
    installBambooShapes();
    // drip1: a pointed dripstone's boxes where its column puts them (dripstone.ts), the same way.
    installDripstoneShapes();
    // 6d: the lift out of water or lava at a wall where mineflayer's test of the raised box misses it.
    liftOutOfLiquidsAsTheGame(bot);
    // 16c: the sprint told to the server by 1.21.11's own action ids (mineflayer's 3 and 4 are a riding jump there), and none
    // with food 6 or less, as the game's client has it (sprintPacket.ts); below 15l's hold, which calls it as its raw key.
    installSprintPacket(bot);
    // 15l: an item in use (the shield up, a meal, a drawn bow) moves at a fifth of the pace and begins no sprint, as the game's
    // client has it (useSlow.ts); before the pathfinder's and the lava guard's key wrappers, which call it as their raw key.
    installUseSlow(bot);
    // 16s: soul sand's and honey's speed factor (0.4) and the open trapdoor over a ladder climbable, as 1.21.11 has them;
    // prismarine-physics' own stop at 1.20 (blockSpeed.ts). On the same simulatePlayer: the tick and every preview alike.
    // 16w: the weeping, twisting and cave vines climbable too (1.21.11's #climbable; prismarine climbs three of its nine).
    installBlockSpeed(bot);
    // crouch1: the crouching box (1.5) with shift held, and where only it fits with shift let go, as 1.21.11's pose (crouch.ts).
    installCrouch(bot);
    // 16w: the movement speed attribute as 1.21.11 sends it (Speed, Slowness, Soul Speed's bonus) read by the physics, which
    // looked for it under another name; the sprint's own modifier by the client's sprint (speedAttribute.ts).
    installSpeedAttribute(bot);
    // Swimming as the game's client does it: shift down, sprinting under water the swimming pose (4o).
    enableSwimming(bot);
    // The air as the bot's own entity has it, not any entity's (4o).
    ownAirOnly(bot);
    // Where the eyes were last out of water: the way back to air under a ceiling (4o2).
    trackAir(bot);
    // The block search without mineflayer's look at every block of a section of one kind (air, water,
    // stone): it held the event loop 200 ms to seconds at an ocean (4o2).
    useFastBlockSearch(bot);
    // A player places, digs and uses only what its eyes see, within its reach.
    enforcePlayerReach(bot);
    // 6t: a screen left open at a death is forgotten (the server's die with the player; windows.ts).
    forgetWindowsAtDeath(bot);
    // 18f: after a death the hotbar slot the new player holds (0) on both sides, as the game's client has it (respawnSlot.ts).
    alignSlotAfterDeath(bot);
    // 6t: the respawns, for the bare night respawn's rules (respawnNight.ts).
    watchRespawns(bot);
    // 20f4: a bot of this process, never a foreign player to another of them (legLogs.ts: a team, sub-agents).
    noteOwnBot(bot.username);
    // Every block the body places, with the reaction that steered it: the cleanup after a fight (5l).
    recordPlacements(bot);
    // The items worth picking up it sees on the ground, with when it first saw each (5l, loot.ts).
    watchLoot(bot);
    // 8t: the request for room asked ahead, before the inventory is full (makeRoom.ts roomAhead).
    watchRoomAhead(bot);
    // 6f: the arrows the bot shot itself, the only ones a player picks up (ownArrows.ts).
    watchOwnArrows(bot);
    // Each hurt, for the safety rule of the cleanup and the gathering (5l, tidy.ts).
    watchSafety(bot);
    // 8e: out of a wall the box stands in, as the game's client does it (a pearl's landing; pushOut.ts).
    watchPushOut(bot);
    setupNavigation(bot);
    // walk1: a staged walk's stages handed on without the plugin's stop at each, and no sprint in a preview at a food the body
    // walks at (walkFlow.ts).
    installWalkFlow(bot);
    // Paths keep out of the dragon's breath, and the breath reflex can see where a program walks.
    avoidBreathInPaths(bot);
    // 7q: and round a pillager outpost while the bot is outside it (outpost.ts).
    keepPathsOutOfOutposts(bot);
    // 14e: and round a bastion remnant of the Nether while the bot is outside it, not deeper into it from inside (bastion.ts).
    keepPathsOutOfBastions(bot);
    // nest1: and round a nest of cave spider spawners (nest.ts).
    keepPathsOutOfNests(bot);
    trackPaths(bot);
    trackAttackers(bot);
    // witch1 (unnamedHarm.ts): the harms the server names no one for (a witch's splashes, poison's and wither's ticks), for the
    // rule of the own cell (ownCell.ts attacksTheBot).
    watchUnnamedHarm(bot);
    // 26a (faceCreaking.ts, docs/phases/26a.md): the creakings whose heart a blow of the bot's showed (its own bot.attack, after the
    // reach rule above, and the creaking's twitch), for the vanilla profile's use of the heart's place.
    watchCreakingBlows(bot);
    // A rider (a chicken jockey's baby zombie) where it rides, as a player sees it (6a, riders.ts).
    followVehicles(bot);
    // What the bot hears, for the vanilla perception profile (5g).
    listenForSounds(bot);
    this.events = new EventLog(bot);
    listenToChat(bot, this.events);
    // mount1 (mount.ts): the bot's own seat in or on something it got onto, kept up while it sits (its place, its look), and an
    // end of the ride that nothing of the body asked for said in the events.
    watchSeat(bot, (detail) => this.events.add({ type: "reflex", name: "ride", detail }));
    // 6h: a shot the bow lock held back is said (bowLock.ts); villages in sight are told once (villageWatch.ts).
    reportBowLockTo(bot, (detail) => this.events.add({ type: "reflex", name: "bow_locked", detail }));
    watchVillages(bot, (event) => this.events.add(event));
    // 7q: a pillager outpost (pillagers met over and over in one area, or its blocks) told once (outpost.ts); the night's
    // flights at the surface counted for the way below (nightBelow.ts).
    watchOutposts(bot, (detail) => this.events.add({ type: "reflex", name: "outpost", detail }));
    // 14e: a bastion remnant (its blocks or a piglin brute in sight) told once (bastion.ts).
    // 14l: and with all the rods carried a nether fortress's zone, told once ("fortress").
    watchBastions(bot, (detail, zone) => this.events.add({ type: "reflex", name: zone.kind === "fortress" ? "fortress" : "bastion", detail }));
    // 15k: an ancient city (its deepslate bricks and tiles in sight below y 0) told once (ancientCity.ts); its zone is one of
    // the bastion zones' in the overworld (bastion.ts bastionZones), the paths' cost above with them.
    watchCities(bot, (detail) => this.events.add({ type: "reflex", name: "ancient_city", detail }));
    // 16f: a sculk shrieker's warning heard (its shriek within its reach, the reply's level) told each time (deepDark.ts); while
    // the warnings are up the shriekers' reach is kept out of as a city's zone (ancientCity.ts cityZones).
    watchShriekers(bot, (detail) => this.events.add({ type: "reflex", name: "shrieker", detail }));
    watchNightFlights(bot);
    // 8g: a monster spawner of the overworld in sight told once (spawners.ts); the reflexes put it out of action.
    watchSpawners(bot, (detail) => this.events.add({ type: "reflex", name: "spawner", detail }));
    // nest1: several cave spider spawners in sight near each other told once as what they are (nest.ts).
    watchNests(bot, (detail) => this.events.add({ type: "reflex", name: "nest", detail }));
    // 7t: the warped forests the eyes see in the Nether, for the pearl hunt and the reminder at the portal (warpedForest.ts).
    watchWarpedForests(bot);
    // 9c: the lava lakes the eyes see in the overworld, for mc.castPortal and the observation (lavaLakes.ts).
    watchLavaLakes(bot, () => perceptionOf(bot));
    // 10a: the fortresses the eyes see in the Nether, whatever runs, for mc.findFortress and the observation (fortressSight.ts).
    watchFortresses(bot, () => perceptionOf(bot));
    // 25e: the cells the feet stand on in the Nether, kept as the known way (trailWalk.ts), whatever moves the bot.
    watchTrails(bot);
    // 12e: the stronghold the eyes see in the overworld (or Eye Spy: the bot inside it), whatever runs, for mc.findStronghold and the observation (strongholdSight.ts).
    watchStrongholds(bot, () => perceptionOf(bot));
    // 9g: the End entered, for good: the pearls' floor of an End run lapses then (pearlsKept.ts).
    watchEndEntry(bot);
    // 14m: the credits after the End's exit portal answered as the client does, the respawn asked for; each change of world a
    // new visit to the End, the dragon to be seen in it before its death sends the bot home (endExit.ts).
    watchWinGame(bot);
    watchEndVisits(bot);
    // 12j: the End's ten pillars and what the eyes saw at each top, for the gate on the dragon fight and the CRYSTALS line (crystalBook.ts).
    watchCrystals(bot, () => perceptionOf(bot));
    this.reflexes = new Reflexes(this);
    if (options.reflexes !== false) this.reflexes.start();
    // 6g: what a watcher sees of the bot's looks (cosmetics.ts), outside the gaze guard: smoothed on a
    // walk, a look round while it waits, the exact look at every action; nothing else changes.
    // 6g with 6e: the wander keeps off the spawn point's cells as every placement does (spawnCell.ts).
    keepWanderOff(bot, (x, y, z) => {
      const spawn = spawnPointOf(bot);
      if (!spawn) return false;
      const { free, whole } = keptCells(spawn);
      return [...free, ...whole].some((c) => Math.floor(c.x) === x && Math.floor(c.y) === y && Math.floor(c.z) === z);
    });
    installCosmetics(bot, {
      // A build in the background works as a program does: no look round while its hands act.
      programRunning: () => this.busy || idleHeld(bot) !== null,
      reflexActive: () => this.reflexBusy() || this.reflexes.reacting !== null || (this.reflexes as unknown as { acting?: boolean }).acting === true,
      fighting: () => this.activity.fighting,
      // 10f: no look round, no gaze toward a fortress while a danger is at hand (netherLook.ts).
      danger: () => lookDanger(bot, this.events.msSince("damage"))
    });
    // 10f: the look round on entering the Nether and the gaze toward a fortress recognised, by the presenter (netherLook.ts).
    watchNetherLooks(bot);
    // 6i: afloat at the surface while nothing steers it (no program, no reaction), as a player holds jump.
    // Not while a build in the background steers the bot (its hands swim themselves; src/body/holds.ts).
    // 7e: a reaction that takes the bot keeps the keys it pressed (the air reflex's jump up).
    treadWater(bot, () => !this.busy && this.reflexes.running && this.reflexes.reacting === null && idleHeld(bot) === null, () => this.reflexes.reacting !== null);

    // After a death the program's picture of the world is wrong: the bot is elsewhere with an empty inventory.
    bot.on("death", () => {
      const where = roundPos(bot.entity.position);
      this.interrupt(`the bot died at ${fmt(where)} in ${normalizeDimension(bot.game?.dimension)}`);
      const recovering = this.settleAfterDeath().finally(() => {
        if (this.recovering === recovering) this.recovering = null;
      });
      this.recovering = recovering;
    });
    bot.on("end", () => this.reflexes.stop());
  }

  /** Context for a group of actions that are stopped together through `signal`. */
  context(signal: AbortSignal = new AbortController().signal): ActionContext {
    return { bot: this.bot, signal, hand: this.hand, activity: this.activity, report: (event) => this.events.add(event) };
  }

  /**
   * Resolves once the bot is the program's to steer: a death (if any) is over, with the bot
   * respawned and its inventory current, and no reflex is fighting, fleeing or escaping.
   */
  async settled(): Promise<void> {
    await this.settledFor();
  }

  /**
   * settled(); 25a2 (runProgram): with `handBackFrom`, the words a program waiting since then is handed back unrun with
   * (pillarUp.ts pillarHandBack), or null, read where the wait ends (before the settle limit's stop: the hold that stop ends was
   * under way in the wait).
   */
  private async settledFor(handBackFrom?: number): Promise<string | null> {
    const handBack = (): string | null => (handBackFrom === undefined ? null : pillarHandBack(this.bot, handBackFrom));
    // Within a limit (5m, settle.ts): a reaction that does not end is stopped and the program goes on.
    const late = await settleWithin(
      [
        { name: "a death's recovery", wait: () => this.recovering },
        // 10z: in the lava with no reaction yet, escape_lava first (Reflexes.lavaNext): no program starts in the lava.
        // gap1 (reflexes.ts handOverNext): a reaction that ended with the threat at the bot: the tick that reads it first.
        { name: "a reflex", wait: () => (this.reflexBusy() || this.reflexes.lavaNext() || this.reflexes.handOverNext() ? this.reflexes.settled() : null) },
        { name: "a death's recovery", wait: () => this.recovering }
      ],
      SETTLE_LIMIT_MS
    );
    // 5x: a hold in walls with mobs that strike round them goes on (up to WALL_HOLD_SETTLE_MS more): a
    // program started now walks out among them.
    // 7r: the low dig-in's hold to its end (the owner's word: until healed, else till the day).
    // 10g: a whole load the body waits for at its station (the owner: cooking waits until it is done), to its end.
    // 14m: the way home through the End's exit portal (endExit.ts), to its end: the run's own finish, not cut for a program.
    // 20d: the golden helmet's gold in the Nether (netherGold.ts goldHoldLeftMs), to its end: z20g-s8's strips were stopped 20 s in.
    // mode5 (wardenRun.ts runHoldLeftMs): the run from a warden that attacks, to its end: stopped 20 s in, the body stood in its reach.
    const holding = (): boolean => this.reflexes.holdingWalls() || this.reflexes.holdingLow() || cookHoldLeftMs(this.bot) > 0 || homeHoldLeftMs(this.bot) > 0 || goldHoldLeftMs(this.bot) > 0 || runHoldLeftMs(this.bot) > 0;
    if (late.length && holding()) {
      const cooking = cookHoldLeftMs(this.bot);
      const home = homeHoldLeftMs(this.bot);
      const gold = goldHoldLeftMs(this.bot);
      const run = runHoldLeftMs(this.bot);
      const until = Date.now() + (this.reflexes.holdingLow() ? LOW_HOLD_SETTLE_MS : cooking > 0 ? cooking + COOK_HOLD_SLACK_MS : home > 0 ? home + HOME_HOLD_SLACK_MS : gold > 0 ? gold + GOLD_HOLD_SLACK_MS : run > 0 ? run + RUN_HOLD_SLACK_MS : Math.max(WALL_HOLD_SETTLE_MS, wallHoldLeftMs(this.bot) + WALL_HOLD_SLACK_MS));
      while (this.reflexBusy() && holding() && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, 500));
      // 10g: the cook's hold over, its reaction ends a moment after (its words, the trace): not stopped for that moment (20d: the gold's too).
      if (cooking > 0 || gold > 0) for (const end = Date.now() + 2000; this.reflexBusy() && Date.now() < end; ) await new Promise((resolve) => setTimeout(resolve, 50));
      if (!this.reflexBusy()) return handBack();
    }
    if (late.length) {
      const back = handBack();
      const r = this.reflexes as unknown as { current?: { name: string; controller: AbortController } | null };
      const what = r.current?.name ?? late.join(", ");
      r.current?.controller.abort("it held up the next program");
      // 25a2: the program handed back is not said to start.
      this.events.add({ type: "reflex", name: "settle_limit", detail: `${what} did not let go within ${SETTLE_LIMIT_MS / 1000} s; stopped${back ? "" : ", the program starts anyway"}` });
      return back;
    }
    return handBack();
  }

  /**
   * wall3 (wallsBeside.ts; tobyclara1 run 13: the next program's walk dug the walls a wither skeleton stood at): the hold in the
   * bot's walls beside the reflexes is waited for to its end (HELD_WAIT_MS at most), the reflexes answering meanwhile; then the
   * reactions it left under way (the window shut). The words of the hold for the program, or null when there was none.
   */
  private async heldWallsWait(): Promise<string | null> {
    const solid = (c: { x: number; y: number; z: number }): boolean => this.bot.blockAt(new Vec3(c.x, c.y, c.z))?.boundingBox === "block";
    if (!this.bot.entity || !heldWallsOf(this.bot)?.holding) return null;
    const from = Date.now();
    const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
    // Until the tick has said its end (Reflexes.wallsBesideNow: the words, and the open window's shut begun as a reaction that the
    // settle below waits for). The tick says it when no reflex answers anything; a hold whose conditions are over is waited for
    // HELD_END_SAID_MS at most (the drill: 1.7 s after a window's fight, the tick's quiet and a sound's turn first; a program
    // started at 1.5 s was cut by the window's shut). Not with the reflexes stopped: nothing ends the hold then.
    let overSince = 0;
    while (this.bot.entity && heldWallsOf(this.bot)?.holding && this.reflexes.running && !this.recovering) {
      if (heldWallsActive(this.bot, solid)) {
        overSince = 0;
        if (Date.now() - from >= HELD_WAIT_MS) break;
      } else {
        overSince ||= Date.now();
        if (Date.now() - overSince >= HELD_END_SAID_MS) break;
      }
      await sleep(overSince ? 50 : 250);
    }
    await this.settledFor();
    const waited = Math.round((Date.now() - from) / 1000);
    const words = takeHeldWords(this.bot, from);
    if (words) return `the program waited ${waited} s for the hold in its walls: ${words}`;
    return heldWallsActive(this.bot, solid) ? `the program waited ${waited} s for the hold in its walls; it goes on beside it (the walls stay shut while they stand at them)` : null;
  }

  /** Whether a reflex reaction or a fall break is running. */
  private reflexBusy(): boolean {
    const r = this.reflexes as unknown as { takeover?: unknown; fall?: { active?: boolean } };
    return Boolean(r.takeover) || Boolean(r.fall?.active);
  }

  private async settleAfterDeath(): Promise<void> {
    const { bot } = this;
    // mineflayer respawns on its own; wait for the bot to be back in the world.
    await new Promise<void>((resolve) => {
      const timer = setTimeout(done, RESPAWN_TIMEOUT_MS);
      function done(): void {
        clearTimeout(timer);
        bot.removeListener("spawn", done);
        resolve();
      }
      bot.once("spawn", done);
    });
    // Then for the emptied inventory to stop changing.
    const deadline = Date.now() + INVENTORY_SETTLE_TIMEOUT_MS;
    let last = JSON.stringify(countInventory(bot.inventory.slots));
    let quietSince = Date.now();
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
      const now = JSON.stringify(countInventory(bot.inventory.slots));
      if (now !== last) {
        last = now;
        quietSince = Date.now();
      } else if (Date.now() - quietSince >= INVENTORY_QUIET_MS) {
        return;
      }
    }
  }

  addEvent(name: string, detail: string): void {
    this.events.add({ type: "reflex", name, detail });
  }

  msSinceDamage(): number {
    return this.events.msSince("damage");
  }

  /** The actions bound to a signal, for calling them from TypeScript. */
  api(signal?: AbortSignal): McApi {
    return createApi(this.context(signal));
  }

  /** True while a program is running. */
  get busy(): boolean {
    return this.program !== null;
  }

  /**
   * Runs a program written against `mc` and reports how it went, what it logged, what happened
   * meanwhile and what the world looks like afterwards. One program at a time.
   */
  async runProgram(code: string, options: RunProgramOptions = {}): Promise<ProgramResult> {
    if (this.program) {
      throw new Error("a program is already running; wait for it or interrupt it first");
    }
    // 6g: the idle wander lets go of the keys before anything else (wander.ts).
    programStarts(this.bot);
    // Right after a death the client still shows the old inventory, and a reflex that is still
    // fleeing would take the controls away from the program; wait for both.
    // 6f: a hunt of the chicken watcher's starts no new chicken for long once a program waits (chickens.ts).
    this.bot.emit("program_waiting" as never);
    // 25a2 (pillarUp.ts pillarHandBack, pillarBackKnobs.handBack; docs/phases/25a2.md): a program that waited while a pillar's hold
    // on top was under way, the bot still on that top with them below: handed back unrun, with where the bot is (z25d: the walk
    // sent during the flight took it down the pillar among three wither skeletons). The flight's own end first (its words in the
    // events the model reads), a moment at most.
    const handBack = await this.settledFor(Date.now());
    if (this.program) {
      throw new Error("a program is already running; wait for it or interrupt it first");
    }
    if (handBack) {
      for (const end = Date.now() + 1500; this.reflexBusy() && Date.now() < end; ) await new Promise((resolve) => setTimeout(resolve, 50));
      return { status: "interrupted", logs: [], error: { code: "aborted", message: handBack }, durationMs: 0, events: [], observation: observeAs(this.bot) };
    }
    // wall3 (wallsBeside.ts): the hold in its walls beside the reflexes to its end, as the flight's hold was waited for (5x, 11m).
    const heldWords = await this.heldWallsWait();
    if (this.program) {
      throw new Error("a program is already running; wait for it or interrupt it first");
    }
    const timeoutMs = Math.min(Math.max(1000, options.timeoutMs ?? DEFAULT_PROGRAM_TIMEOUT_MS), MAX_PROGRAM_TIMEOUT_MS);
    const controller = new AbortController();
    const state = { controller, interruptReason: null as string | null };
    this.program = state;
    // iron1 (calls.ts programTimeLeft): its time limit too, for a call that fits a step of its own into it (ironTopUp.ts).
    noteProgram(this.bot, code, Date.now() + timeoutMs);
    const cursor = this.events.cursor();
    // wall3: what the hold came to, among the program's events (it ended while the program waited, before its cursor).
    if (heldWords) this.events.add({ type: "reflex", name: "walls_hold", detail: heldWords });
    const startedAt = Date.now();
    // ov1: for the trace's overlay records (src/overlay/recorder.ts); nothing in the body listens.
    try {
      this.bot.emit("program_start" as never, code as never);
    } catch {
      // the trace's trouble only
    }
    let status: string = "error";
    // 9i: the program's crafts in a row share the table set down for them; it goes back before any other call (api.ts)
    // and with the program's end, here (cut, it is left standing and remembered: crafting.ts releaseTable).
    const tables = tableKeep();
    const programCtx = this.context(controller.signal);
    // 10k: the standstill watch, for the programs that ask (the brain loop's): cut once the bot stood with no wait declared.
    let stood: StandstillReport | null = null;
    let watch: StandstillWatch | null = null;
    try {
      if (standstillOn(options.standstill)) {
        watch = new StandstillWatch(this.bot, {
          programStart: startedAt,
          calls: () => callsInFlight(this.bot),
          reflexBusy: () => this.reflexBusy() || this.reflexes.reacting !== null || (this.reflexes as unknown as { acting?: boolean }).acting === true,
          onCut: (report) => {
            if (this.program !== state || controller.signal.aborted) return;
            stood = report;
            try {
              this.bot.emit("standstill" as never, report as never);
            } catch {
              // the trace's trouble only
            }
            this.interrupt(standstillWords(report));
          }
        }).start();
      }
      let outcome: ProgramOutcome;
      try {
        outcome = await executeProgram(code, createApi(programCtx, tables), {
          timeoutMs,
          controller,
          interruptReason: () => state.interruptReason,
          ...(options.helpers ? { helpers: options.helpers } : {})
        });
      } finally {
        watch?.stop();
      }
      await releaseTable(programCtx, tables, "the program's end").catch(() => undefined);
      // Only the death: a reflex that interrupted the program waits for it to let go, so waiting
      // for the reflex here would hold it up. The next program waits for reflexes before it starts.
      // A fall the reflex is breaking is over in a second or two; its report belongs in this result.
      // Both within a limit (5m): a result is never held up for good.
      await settleWithin(
        [
          { name: "a death's recovery", wait: () => this.recovering },
          // The fall only: a reaction that interrupted the program waits for the program to let go,
          // so waiting for it here held both up 4 s (5m, the breath-cloud test).
          { name: "a fall", wait: () => (this.reflexes.fall.active ? this.reflexes.fall.settled() : null) }
        ],
        SETTLE_LIMIT_MS
      );
      status = outcome.status;
      const events = this.events.since(cursor);
      const result: ProgramResult = { ...outcome, durationMs: Date.now() - startedAt, events, observation: observeAs(this.bot) };
      // 14s3 (craftWindow.ts): the state the model reads next.
      noteView(this.bot);
      // 10k: the program the watch cut (and nothing cut it before: a death, a reflex, the time) says so.
      const cut = stood as StandstillReport | null;
      if (cut && outcome.status === "interrupted" && state.interruptReason?.startsWith("standstill:")) result.standstill = cut;
      const died = events.find((e) => e.type === "death");
      if (died && died.type === "death") {
        const respawn = events.find((e) => e.type === "respawn" && e.t >= died.t);
        const message = deathLine(events, this.bot.username, died.t);
        const death: DeathReport = {
          position: died.position,
          dimension: died.dimension,
          carried: died.carried,
          ...(respawn && respawn.type === "respawn" ? { respawnedAt: respawn.position, respawnedIn: respawn.dimension } : {}),
          ...(message ? { message } : {}),
          ...(died.inLava ? { inLava: true } : {})
        };
        result.death = death;
        if (result.status === "interrupted") {
          result.error = { code: "aborted", message: `the program was interrupted: ${describeDeath(death)}` };
        }
      }
      return result;
    } finally {
      // Whatever the program left running must not outlive it.
      if (!controller.signal.aborted) controller.abort("program ended");
      stopNavigation(this.bot);
      this.program = null;
      noteProgram(this.bot, null);
      try {
        this.bot.emit("program_end" as never, { status, ms: Date.now() - startedAt } as never);
      } catch {
        // the trace's trouble only
      }
    }
  }

  /** Stops the running program, if any. Its result has status "interrupted" and carries the reason. */
  interrupt(reason: string): boolean {
    if (!this.program || this.program.controller.signal.aborted) return false;
    this.program.interruptReason = reason;
    this.program.controller.abort(reason);
    return true;
  }
}
