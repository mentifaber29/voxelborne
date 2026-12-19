// 14d, the owner's word (2026-11-29, translated): "the reserve need not be refilled, it is meant for the start; still, on
// the way to the stronghold he should gather 4 logs or so, so that he can craft things: a crafting table, sticks, a
// pickaxe, arrows." z13i-s3 (df303ec1): 0 logs and 3 to 7 planks on the overworld leg to the stronghold (279.8 to 299
// min), the WOOD line in 58 of its 65 results and no log gathered (the body restocks no wood, woodReserve.ts only keeps
// what is carried from being spent); it went into the End with 1 oak, 1 crimson and 1 warped plank and no stick.
//
// So, narrowly, as a player takes a few logs off a tree he passes:
// - What: the End run (bowLock.ts isEndRun), in the overworld, an eye of ender carried (the leg to the stronghold: the
//   eyes are the rods' and the pearls', made before it), and fewer than LEG_LOGS logs' worth of wood carried (a log, or
//   4 planks); then up to LEG_LOGS of it.
// - Where: the trunk of an overworld tree (a log, not stripped) in sight within LOG_SIGHT of the eyes, its lowest log at
//   the feet's level to LOG_ABOVE over them; its logs taken from the bottom up while the eyes reach them from where the
//   body stands (no climbing); not a trunk a take failed at lately (LOGS_SKIP_MS).
// - When: the body free and nothing near (the chores' rule, gearDanger.ts, as bucketFill.ts), between programs or cutting
//   a program's walk or wait (goTo, wait) once, not again within LOGS_CUT_AGAIN_MS; never a program about logs or wood.
// - How: a walk of LOGS_WAY at most to the trunk (walk only: no dig, no block placed: killLoot.ts pickupMovements), then
//   mine of each log in reach. LEG_LOGS=off for the line.
// 18j (shieldWood.ts, docs/phases/18j.md; z18b-s2: one shield of the kit's three, no wood for the next, warped stems in sight
// for ten minutes, none taken, the last shield broken by the fortress): in the Nether the same take of a crimson or warped
// trunk's stems while the kit's shields are short and the wood carried makes no shield and its table (judgeShieldStems,
// shieldWoodKnobs.stems).
// 20f (docs/phases/20f.md, the owner's word of 2026-12-04; z20d-s5): the leg to the stronghold is one call,
// mc.findStronghold, and the take above cuts only a goTo or a wait, so it never acted on the legs: z20d-s5 walked its leg at
// the surface from 399.7 min with 3 sticks and no log, past an oak 4.3 blocks off (400.8) and acacias within 7 (400.0), and
// from 403.6 on no log within 64; its pickaxe broke at 404.9 and the next came of a dead bush's sticks at 425.0. So, narrowly:
// - On the leg (legLogsKnobs.leg, LEG_LOGS_LEG=off: the line): the search's own walk (strongholdSearch.ts walkTo, a leg) looks
//   every LOOK_MS as this watcher does (the same wood, eyes and safety) and stops for a tree in sight, takes its logs
//   (fetchLegLogs), then walks on toward the same end; at most LEG_LOG_TAKES takes a walk. The findStronghold call itself is
//   not cut by the chore (14d's rule stays).
// - Wider (legLogsKnobs.far, LEG_LOGS_FAR=off: the line): with no trunk within LOG_SIGHT, the nearest one in sight within
//   LOG_FAR (any of its lowest logs seen), its lowest log LOG_FAR_BELOW under the feet to LOG_FAR_ABOVE over them, the walk
//   there LOGS_FAR_WALK_MS at most (walk only, as before). The leg's take and this watcher's alike.
// - fetchLogsNear: the same take for another caller (a restock before the descent, 20g), the tree within a bound.
// 20f2 (docs/phases/20f2.md), the owner's word of 2026-12-04 on 20f's third and fifth questions (translated): "yes,
// he may keep 2 spare pickaxes [of wood against the model's crafts], but he should still always have some wood in the
// inventory"; and the leg's take with no free slot makes room first. So, narrowly, with what is here:
// - Always (legLogsKnobs.always, LEG_LOGS_ALWAYS=off: the line): "some wood" is this watcher's LEG_LOGS, 4 logs' worth (a log,
//   or 4 planks: the owner's own number of 14d for "a table, sticks, a pickaxe, arrows"; 6c's 32 he called the start's, "need
//   not be refilled"). In the End run's overworld the watcher takes it at any stage, not only on the leg with an eye carried:
//   under 4 logs' worth, a trunk in sight (within 12, else 20f's wider look to 32), between programs or cutting a walk or a
//   wait, the same safety. z20d-s5 was under it in the overworld with no eye at 20.0, 217.5 to 238.7 and 283.6 min.
// - Room first (legLogsKnobs.room, LEG_LOGS_ROOM=off): a take (fetchLegLogs: the leg's, this watcher's, fetchLogsNear's) with no
//   slot for the tree's logs (no free slot, no stack of them with room) makes room before the walk: the room request
//   (makeRoom.ts, the model asked what can go; its answer failing or naming nothing, the body's own throw: makeRoomKnobs.net).
//   No room made: that tree is left as a failed take's.
// 20f3 (docs/phases/20f3.md), the owner's word of 2026-12-04 on 20f2's questions ("Yes, adopt all the
// recommendations as they are"), narrowly with this watcher:
// - Everywhere (legLogsKnobs.everywhere, LEG_LOGS_EVERYWHERE=off: 20f2's line, the End run only): "some wood" (LEG_LOGS) holds
//   in the overworld in every task, not only the End run, once the stone pickaxe stands: from the first pickaxe of stone or
//   better carried on (stonePickaxeStood, marked once a bot and kept, as 20g2's stronghold mark; before it the run's early wood
//   gathering brings wood anyway). The End run keeps 20f2's rule (any stage) and 14d's leg.
// - Stems (legLogsKnobs.stems, LEG_LOGS_STEMS=off: the line, 18j's shield stems only): crimson and warped stems count as the End
//   run's wood (a table, sticks, a pickaxe; logsWorth always counted them). In the End run's Nether, under LEG_LOGS logs' worth,
//   the stems of a trunk in sight are taken as 18j takes a shield's (judgeEndStems), after 18j's own want. Boats stay of
//   overworld wood (woodReserve.ts boatKinds): nothing here counts the boat's wood.
// 20f4 (docs/phases/20f4.md), the owner's word of 2026-12-05 on 20f3's questions (the coordinator's 122 to 125),
// narrowly with this watcher:
// - The stage after a death (legLogsKnobs.deathStage, LEG_LOGS_DEATH_STAGE=off: 20f3's line, the mark kept): "yes, stone
//   pickaxe stage reset at death". A death forgets the stone pickaxe's stage (stonePickaxeStood's mark, the book's
//   stoneAt): after the respawn the "everywhere" rule waits again until a pickaxe of stone or better is carried.
// - Not in a building task (legLogsKnobs.building, LEG_LOGS_BUILDING=off: the line): the "everywhere" rule holds in no task the
//   brain marks as building (setBuildingTask: the task router's building group, else the goal's words, src/build/goals.ts
//   isBuildingGoal, the same test the build tools and the packs read; set at each task's start as the End run's mode is).
// - Not near a foreign player (legLogsKnobs.players, LEG_LOGS_PLAYERS=off: the line): the "everywhere" rule takes no trunk whose
//   lowest log is within PLAYER_KEEP_OFF (32) of a player the client knows of (its entities: players in the loaded area) who
//   is not this bot, not a bot of this process (noteOwnBot, Body's constructor) and not a teammate (setTeammates): the logs of
//   a player's house. A trunk farther from every such player is still taken.
// - The End run's Nether stems wider (legLogsKnobs.stemsFar, LEG_LOGS_STEMS_FAR=off: the line, 18j's look within 12): with no
//   trunk within LOG_SIGHT, the End run's stems (judgeEndStems) are looked for in sight within LOG_FAR (32), with 20f's wider
//   band and its longer walk, as the overworld's wider look. 18j's shield stems keep their look within 12.
// - Q122: the End run keeps 20f2's wood rule in every phase, unchanged (no stage, no building or player rule).
// 20f5 (docs/phases/20f5.md), the owner's word of 2026-12-05 on 20f4's questions (the coordinator's 145 to 147):
// - The End run's own takes keep off players' logs too (legLogsKnobs.endPlayers, LEG_LOGS_END_PLAYERS=off: the line, Q122's
//   no player rule): Q146, "yes", by 20f4's rule: no trunk whose lowest log is within PLAYER_KEEP_OFF (32) of a foreign player,
//   measured from the trunk (Q145 stays). The three takes the owner named: the leg (logsOnTheWay, the stronghold search's
//   walk), 20f2's any stage (this watcher in the End run's overworld) and the restock before the descent (descentKit.ts
//   woodUpTop); each looks past such a trunk to the next one (playersKept's keep), as the "everywhere" rule does. The End
//   run's Nether stems (judgeEndStems) and 18j's shield stems are none of the three: unchanged.
// - A build of its own running in the background into a next task that is no building task (Q147, "yes": no take while that
//   build runs) needs no change here: the build tools hold the idle routines while a build runs (holds.ts holdIdle, "a build
//   runs", from build_structure to the job's end), and the reflexes' tick (reflexes.ts) returns before every chore between
//   programs while that hold is on, this watcher's leg_logs among them, whatever the task's mark (setBuildingTask). Measured
//   on the server (legLogs20f5.itest.ts, build): no take while the build runs, the take once it ended.
// 26e (docs/phases/26e.md; z26f, line 94a8e02d, test server 6, alive at 352 min): the spare pickaxe in the Nether of its stems,
// the owner's word of 2026-11-24 (9f: "the spare-pickaxe rule also in the Nether, with blackstone and stems"). z26f went into
// the Nether at 120.9 min with 2 iron pickaxes, 13 iron ingots and 6 logs' worth of wood; the fortress and pearl searches'
// tunnels and the model's walks back through the netherrack wore about 1,900 uses by 192 (all its iron and 5 wooden pickaxes),
// and from 191.9 it dug by hand: 68 minutes in the Nether, then up from its portal at y -54 in the overworld. From 155.7 on it
// carried one pickaxe and no spare (the status said so: 7 ingots under the iron reserve, 1 cobbled deepslate), and in sight
// 2 to 5 blocks off between programs stood crimson trunks (159.4, 159.5, 166.2: 52 to 59 stems in sight); 20f3's take of the
// End run's Nether stems wanted none, the wood (4 oak logs and 9 spruce planks) being over its LEG_LOGS. So, narrowly, with
// this watcher (spareStemsKnobs.on, SPARE_STEMS=off: the line): in the End run's Nether, while the spare pickaxe is short of
// stone or better (earlyGear.ts spareStoneShort: fewer than 2 of stone or better with their uses, none of iron beyond the
// reserve or of stone to be made), the End run's stems (judgeEndStems) are wanted up to SPARE_STEMS_LOGS logs' worth, not
// LEG_LOGS: the wood of the wooden pickaxes to come. The same trunk look, moment, safety and walk as 20f3's.
import type { Bot } from "mineflayer";
import { goals, type Movements } from "mineflayer-pathfinder";
import { Vec3 } from "vec3";
import { normalizeDimension, type Vec3Like } from "../core/worldState";
import { mine } from "./blocks";
import { makeRoom, roomForItem, roomWords, withRoomPurpose } from "./makeRoom";
import { isEndRun } from "./bowLock";
import { eyesInWater } from "./breathing";
import { callsInFlight, programCode } from "./calls";
import { throwIfAborted, type ActionContext } from "./context";
import { armouredNow, choreCut, gatherDanger } from "./gearDanger";
import { pickupMovements } from "./killLoot";
import { runGoal } from "./nav";
import { blockInSight, eyePosition } from "./sight";
import { safetyOf } from "./tidy";
import { shieldWoodKnobs, shieldWoodShort, stemsWanted } from "./shieldWood";
import { spareStoneShortOf } from "./earlyGear";
import { tierRank } from "./tools";

/** Logs' worth of wood the leg wants carried (a log, or 4 planks, each): a table, sticks, a pickaxe's head, arrows. */
export const LEG_LOGS = 4;
/** A trunk this near the eyes and in sight is taken from. */
export const LOG_SIGHT = 12;
/** The trunk's lowest log from the feet's level to this many over them. */
export const LOG_ABOVE = 2;
/** The walk to the trunk at most this long. */
export const LOGS_WAY = 16;
/** The eyes reach a log within this (the player's 4.5, a margin for the aim). */
export const LOG_REACH = 4.3;
/** The whole take at most this long. */
export const LEG_LOGS_MS = 45_000;
/** A trunk a take failed at is left this long. */
export const LOGS_SKIP_MS = 180_000;
/** A program cut for the logs not again within this. */
export const LOGS_CUT_AGAIN_MS = 60_000;
/** 20f: the leg's take and the wider look (LEG_LOGS_LEG=off, LEG_LOGS_FAR=off: the line). 20f2: always, room (LEG_LOGS_ALWAYS, LEG_LOGS_ROOM). */
export const legLogsKnobs = {
  leg: (process.env.LEG_LOGS_LEG ?? "on").trim().toLowerCase() !== "off",
  far: (process.env.LEG_LOGS_FAR ?? "on").trim().toLowerCase() !== "off",
  /** 20f2: in the End run's overworld some wood (LEG_LOGS) at any stage, no eye needed. */
  always: (process.env.LEG_LOGS_ALWAYS ?? "on").trim().toLowerCase() !== "off",
  /** 20f2: a take with no slot for the logs makes room first. */
  room: (process.env.LEG_LOGS_ROOM ?? "on").trim().toLowerCase() !== "off",
  /** 20f3: some wood in the overworld in every task, once the stone pickaxe stands (stonePickaxeStood). */
  everywhere: (process.env.LEG_LOGS_EVERYWHERE ?? "on").trim().toLowerCase() !== "off",
  /** 20f3: in the End run's Nether the stems of a trunk in sight for some wood (judgeEndStems). */
  stems: (process.env.LEG_LOGS_STEMS ?? "on").trim().toLowerCase() !== "off",
  /** 20f4: a death forgets the stone pickaxe's stage (stageAfterDeath). */
  deathStage: (process.env.LEG_LOGS_DEATH_STAGE ?? "on").trim().toLowerCase() !== "off",
  /** 20f4: the "everywhere" rule holds in no building task (setBuildingTask). */
  building: (process.env.LEG_LOGS_BUILDING ?? "on").trim().toLowerCase() !== "off",
  /** 20f4: the "everywhere" rule takes no trunk within PLAYER_KEEP_OFF of a foreign player (nearPlayer). */
  players: (process.env.LEG_LOGS_PLAYERS ?? "on").trim().toLowerCase() !== "off",
  /** 20f4: the End run's Nether stems looked for within LOG_FAR, not only LOG_SIGHT (endStemsSight). */
  stemsFar: (process.env.LEG_LOGS_STEMS_FAR ?? "on").trim().toLowerCase() !== "off",
  /** 20f5 (Q146): the End run's own takes (the leg, 20f2's any stage, the restock) take no trunk within PLAYER_KEEP_OFF of a foreign player. */
  endPlayers: (process.env.LEG_LOGS_END_PLAYERS ?? "on").trim().toLowerCase() !== "off"
};
/**
 * 26e: the End run's Nether wood while the spare pickaxe is short of stone or better: logs' worth (a stem, or 4 planks, each
 * about one wooden pickaxe with its sticks: 59 uses). 16, about an hour of z26f's wear with wooden pickaxes (5 of them, 295
 * uses, in 18 minutes from 174 to 192), one stack of stems.
 */
export const SPARE_STEMS_LOGS = 16;
/** 26e: the spare pickaxe's stems (SPARE_STEMS=off: the line, 20f3's LEG_LOGS only). */
export const spareStemsKnobs = { on: (process.env.SPARE_STEMS ?? "on").trim().toLowerCase() !== "off" };

/** 26e: the logs' worth the End run's Nether stems are taken up to (pure): SPARE_STEMS_LOGS while the spare is short, else LEG_LOGS. */
export function endStemsWanted(spareShort: boolean, on = spareStemsKnobs.on): number {
  return on && spareShort ? SPARE_STEMS_LOGS : LEG_LOGS;
}

/** 20f4: no trunk of the "everywhere" rule this near (its lowest log's middle to the player's feet) a foreign player. */
export const PLAYER_KEEP_OFF = 32;
/** 20f: the wider look: a trunk in sight this near the eyes when none is within LOG_SIGHT. */
export const LOG_FAR = 32;
/** 20f: the far trunk's lowest log from this many under the feet to LOG_FAR_ABOVE over them (the land rises and falls). */
export const LOG_FAR_BELOW = 3;
export const LOG_FAR_ABOVE = 6;
/** 20f: the walk to a far trunk at most this long (the near one's 15 s). */
export const LOGS_FAR_WALK_MS = 30_000;
/** 20f: a leg's takes at most this many a walk. */
export const LEG_LOG_TAKES = 4;
/** The trees looked for at most this often. */
const LOOK_MS = 2000;
/** The calls a take may cut into (a walk or a wait); never a collect: it may be the model's own wood. */
const CUT_CALLS: ReadonlySet<string> = new Set(["goTo", "wait"]);
/** A program about logs or wood: the model's own, never cut. */
const OWN_WOOD_PROGRAM = /_log|_planks|planks|wood|stick/;

/** The leg's logs (LEG_LOGS=off: the line, no wood taken by the body). */
export const legLogsOn = (): boolean => (process.env.LEG_LOGS ?? "on").trim().toLowerCase() !== "off";

/** Overworld logs (a planks recipe takes them); crimson and warped stems are the Nether's. */
const LOG = /^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|pale_oak)_log$/;
/** 18j: the Nether's stems (shieldWood.ts), taken as the logs are. */
const STEM = /^(crimson|warped)_stem$/;

/** The wood carried in logs' worth (pure): logs and stems of every kind, planks by 4. */
export function logsWorth(carried: Readonly<Record<string, number>>): number {
  let logs = 0;
  let planks = 0;
  for (const [name, n] of Object.entries(carried)) {
    if (/_(log|stem|wood|hyphae)$/.test(name) && !name.startsWith("stripped_") && name !== "mushroom_stem") logs += n;
    else if (/_planks$/.test(name)) planks += n;
  }
  return logs + Math.floor(planks / 4);
}

/** What the watcher weighs (pure, for the tests); the costly reads last. */
export interface LegLogsWatch {
  endRun: boolean;
  dimension: string;
  carried: Readonly<Record<string, number>>;
  busy: boolean;
  calls: readonly string[];
  ownWood: boolean;
  free: boolean;
  fighting: boolean;
  now: number;
  cutQuietUntil: number;
  unsafe: () => string | null;
  trunk: () => { at: Vec3Like; name: string; distance: number; far?: boolean } | null;
  /** 20f2 (legLogsKnobs.always): the End run's overworld at any stage, no eye needed. */
  anyStage?: boolean;
  /** 20f3 (legLogsKnobs.everywhere): outside the End run too, in the overworld, once the stone pickaxe stands (stoneStood). */
  everywhere?: boolean;
  /** 20f3: a pickaxe of stone or better carried at some time (stonePickaxeStood). */
  stoneStood?: boolean;
  /** 20f4 (legLogsKnobs.building): the task is a building task: the "everywhere" rule holds not. */
  building?: boolean;
  /** 20f4 (legLogsKnobs.players): where the foreign players stand: the "everywhere" rule takes no trunk within PLAYER_KEEP_OFF of one. */
  foreign?: readonly Vec3Like[];
  /** 20f5 (legLogsKnobs.endPlayers): the End run's takes keep off the trunks near a foreign player too. */
  endPlayers?: boolean;
  /** 26e (spareStemsKnobs.on): the spare pickaxe short of stone or better (earlyGear.ts spareStoneShort): the End run's Nether stems up to SPARE_STEMS_LOGS. */
  spareShort?: boolean;
}

export interface LegLogsCall {
  why: string;
  cut: boolean;
  at: Vec3Like;
  name: string;
  want: number;
  /** 18j: the Nether's stems for the shield's wood (shieldWood.ts), and what they are for (fetchLegLogs's words). */
  stems?: boolean;
  forWhat?: string;
  /** 20f: a trunk of the wider look (beyond LOG_SIGHT): the longer walk. */
  far?: boolean;
}

/** Whether logs are to be taken now, and where; null when not (pure). */
export function judgeLegLogs(s: LegLogsWatch): LegLogsCall | null {
  if (s.dimension !== "overworld") return null;
  const leg = s.endRun && (s.carried.ender_eye ?? 0) > 0;
  // 20f2: the End run at any stage (anyStage). 20f3: every other task once the stone pickaxe stands (everywhere, stoneStood);
  // 20f4: not in a building task.
  const some = s.endRun ? !!s.anyStage : !!s.everywhere && !!s.stoneStood && !s.building;
  if (!leg && !some) return null;
  const worth = logsWorth(s.carried);
  if (worth >= LEG_LOGS) return null;
  if (s.fighting || !s.free) return null;
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil || s.ownWood) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => CUT_CALLS.has(c))) return null;
    cut = true;
  }
  if (s.unsafe()) return null;
  const t = s.trunk();
  if (!t) return null;
  // 20f4: the "everywhere" rule takes no trunk near a foreign player (the logs of a player's house); 20f5 (endPlayers): the End
  // run's neither (the line: the End run's as before).
  if ((!s.endRun || s.endPlayers) && s.foreign && nearPlayer(t.at, s.foreign)) return null;
  const want = LEG_LOGS - worth;
  const where = leg ? "on the way to the stronghold" : s.endRun ? "in the End run" : "in the overworld";
  // 20f3: outside the End run the words name the stone pickaxe's stage and no arrows.
  const uses = s.endRun ? "a table, sticks, a pickaxe, arrows" : "a table, sticks, a pickaxe";
  return {
    why: `${where} with ${worth} logs' worth of wood (${LEG_LOGS} wanted${leg ? "" : s.endRun ? " always" : " always once a stone pickaxe was made"}: ${uses}): ${t.name} in sight at (${t.at.x}, ${t.at.y}, ${t.at.z}), ${Math.round(t.distance)} blocks away${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`,
    cut,
    at: t.at,
    name: t.name,
    want,
    ...(t.far ? { far: true } : {}),
    // 20f2: off the leg, the take's words say what the wood is for.
    ...(leg ? {} : { forWhat: s.endRun ? "some wood always carried in the End run (a table, sticks, a pickaxe, arrows)" : "some wood always carried (a table, sticks, a pickaxe)" })
  };
}

/** 20f3: the moment of a take (pure, judgeLegLogs's and judgeShieldStems's rule): null when not now, else whether it cuts the program's walk or wait. */
function takeMoment(s: Pick<LegLogsWatch, "fighting" | "free" | "busy" | "now" | "cutQuietUntil" | "ownWood" | "calls" | "unsafe">): { cut: boolean } | null {
  if (s.fighting || !s.free) return null;
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil || s.ownWood) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => CUT_CALLS.has(c))) return null;
    cut = true;
  }
  if (s.unsafe()) return null;
  return { cut };
}

/**
 * 20f3 (legLogsKnobs.stems): whether the stems of a Nether trunk are to be taken now as the End run's wood, and where; null when
 * not (pure). The End run in the Nether under LEG_LOGS logs' worth (crimson and warped stems and their planks counted, as
 * logsWorth always did), the moment as judgeLegLogs's, a crimson or warped trunk in sight (18j's look); the want the logs' worth
 * short. 18j's shield want (judgeShieldStems) goes first.
 */
export function judgeEndStems(s: LegLogsWatch): LegLogsCall | null {
  if (!s.endRun || s.dimension !== "the_nether") return null;
  const worth = logsWorth(s.carried);
  // 26e: while the spare pickaxe is short of stone or better, up to SPARE_STEMS_LOGS (the wooden pickaxes to come).
  const wanted = endStemsWanted(!!s.spareShort);
  if (worth >= wanted) return null;
  const moment = takeMoment(s);
  if (!moment) return null;
  const t = s.trunk();
  if (!t) return null;
  const want = wanted - worth;
  const wantedWords = wanted > LEG_LOGS ? `${wanted} wanted while the spare pickaxe is short: no second one of stone or better and no iron or stone for one, so wooden ones of the stems` : `${LEG_LOGS} wanted always, crimson and warped stems as good as logs: a table, sticks, a pickaxe`;
  return {
    why: `in the End run's Nether with ${worth} logs' worth of wood (${wantedWords}): ${t.name} in sight at (${t.at.x}, ${t.at.y}, ${t.at.z}), ${Math.round(t.distance)} blocks away, ${want} of it${moment.cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`,
    cut: moment.cut,
    at: t.at,
    name: t.name,
    want,
    stems: true,
    // 20f4 (legLogsKnobs.stemsFar): a trunk of the wider look: the longer walk.
    ...(t.far ? { far: true } : {}),
    forWhat: wanted > LEG_LOGS ? "the wood of the wooden pickaxes to come in the End run's Nether (no iron or stone for a spare)" : "some wood always carried in the End run (a table, sticks, a pickaxe; boats only of overworld wood)"
  };
}

/** 18j: what the Nether's watcher weighs (pure, for the tests): LegLogsWatch's, the off hand (a shield there counts) and the stem's want. */
export interface ShieldStemsWatch extends Omit<LegLogsWatch, "endRun"> {
  offHand: string | null;
  stemsOn: boolean;
}

/**
 * 18j (shieldWood.ts): whether the stems of a Nether trunk are to be taken now for the shield's wood, and where; null when not
 * (pure). As judgeLegLogs: free and not fighting, between programs or cutting a walk or a wait (once in LOGS_CUT_AGAIN_MS,
 * never the model's own wood), safe, a trunk in sight; the want the stems that make a shield and its table.
 */
export function judgeShieldStems(s: ShieldStemsWatch): LegLogsCall | null {
  const short = shieldWoodShort({ on: s.stemsOn, dimension: s.dimension, carried: s.carried, offHand: s.offHand });
  if (!short) return null;
  if (s.fighting || !s.free) return null;
  let cut = false;
  if (s.busy) {
    if (s.now < s.cutQuietUntil || s.ownWood) return null;
    if (s.calls.length === 0 || !s.calls.every((c) => CUT_CALLS.has(c))) return null;
    cut = true;
  }
  if (s.unsafe()) return null;
  const t = s.trunk();
  if (!t) return null;
  const want = stemsWanted(s.carried, t.name);
  if (!want) return null;
  return {
    why: `in the Nether with ${short}: ${t.name} in sight at (${t.at.x}, ${t.at.y}, ${t.at.z}), ${Math.round(t.distance)} blocks away, ${want} of it${cut ? `, cutting into the program's ${s.calls.join(", ")}` : ""}`,
    cut,
    at: t.at,
    name: t.name,
    want,
    stems: true,
    forWhat: "the shield's wood (6 planks of one kind and a table)"
  };
}

interface Book {
  skip: Map<string, number>;
  cutQuietUntil: number;
  lookAt: number;
  /** 20f: the leg's own look, at most every LOOK_MS. */
  legLookAt: number;
  /** 20f3: when a pickaxe of stone or better was first seen carried (the stone pickaxe's stage), kept. */
  stoneAt?: number;
}
const books = new WeakMap<Bot, Book>();
function bookOf(bot: Bot): Book {
  let b = books.get(bot);
  if (!b) {
    const book: Book = { skip: new Map(), cutQuietUntil: 0, lookAt: 0, legLookAt: 0 };
    books.set(bot, (b = book));
    // 20f4 (legLogsKnobs.deathStage): a death forgets the stone pickaxe's stage; the respawn is a fresh start.
    if (typeof bot.on === "function") bot.on("death", () => {
      book.stoneAt = stageAfterDeath(book.stoneAt);
    });
  }
  return b;
}

/** 20f4: the stone pickaxe's stage after a death (pure): forgotten with legLogsKnobs.deathStage, else kept (20f3's line). */
export function stageAfterDeath(stoneAt: number | undefined, on = legLogsKnobs.deathStage): number | undefined {
  return on ? undefined : stoneAt;
}

/** 20f4: the task is a building task (the brain's word at each task's start, as the End run's mode: brainBody.ts setBuildingTask). */
const buildingTasks = new WeakMap<object, boolean>();
export function setBuildingTask(bot: object, on: boolean): void {
  buildingTasks.set(bot, on);
}
export function isBuildingTask(bot: object): boolean {
  return buildingTasks.get(bot) ?? false;
}

/** 20f4: the bots this process runs (Body's constructor), lower case: never foreign to one another (a team, sub-agents). */
const ownBots = new Set<string>();
export function noteOwnBot(name: string | undefined): void {
  if (name) ownBots.add(name.toLowerCase());
}
/** 20f4: a bot's teammates (the agent's team, its bots elsewhere too), lower case: not foreign. */
const teammates = new WeakMap<object, Set<string>>();
export function setTeammates(bot: object, names: readonly string[]): void {
  teammates.set(bot, new Set(names.map((n) => n.toLowerCase())));
}

/** 20f4: whether a player of this name is foreign to the bot named `self` (pure): not itself, not one of `own` (lower case). */
export function foreignName(name: string, self: string, own: ReadonlySet<string>): boolean {
  const n = name.toLowerCase();
  return n !== self.toLowerCase() && !own.has(n);
}

/** 20f4: whether a trunk whose lowest log is at `at` is within `keepOff` of one of the players (pure; the log's middle to the feet). */
export function nearPlayer(at: Vec3Like, players: readonly Vec3Like[], keepOff = PLAYER_KEEP_OFF): boolean {
  return players.some((p) => Math.hypot(p.x - (at.x + 0.5), p.y - (at.y + 0.5), p.z - (at.z + 0.5)) <= keepOff);
}

/** 20f4: where the foreign players stand: the players among the client's entities (the loaded area) foreign to the bot. */
export function foreignPlayers(bot: Bot): Vec3Like[] {
  const own = new Set([...ownBots, ...(teammates.get(bot) ?? [])]);
  const out: Vec3Like[] = [];
  for (const e of Object.values(bot.entities ?? {})) {
    if (e === bot.entity || e.type !== "player" || !e.position) continue;
    const name = (e as unknown as { username?: string }).username;
    if (!name || !foreignName(name, bot.username, own)) continue;
    out.push({ x: e.position.x, y: e.position.y, z: e.position.z });
  }
  return out;
}

/**
 * 20f4/20f5: for a take under a player rule that is `on` (legLogsKnobs.players for the "everywhere" rule, .endPlayers for the End
 * run's takes): the foreign players and the look's keep (the trunks not within PLAYER_KEEP_OFF of one); none when off or alone.
 */
export function playersKept(bot: Bot, on: boolean): { foreign: Vec3Like[]; keep?: (p: Vec3Like) => boolean } {
  const foreign = on ? foreignPlayers(bot) : [];
  return foreign.length > 0 ? { foreign, keep: (p: Vec3Like): boolean => !nearPlayer(p, foreign) } : { foreign };
}

/** 20f4 (legLogsKnobs.stemsFar): how far the End run's Nether look for stems reaches (pure): LOG_FAR, the line LOG_SIGHT. */
export function endStemsSight(on = legLogsKnobs.stemsFar): number {
  return on ? LOG_FAR : LOG_SIGHT;
}
const key = (p: Vec3Like): string => `${p.x},${p.z}`;

/** 20f3: a pickaxe of stone or better (copper counted as stone, tools.ts tierRank) among the carried (pure). */
export function stonePickaxeIn(carried: Readonly<Record<string, number>>): boolean {
  return Object.entries(carried).some(([name, n]) => n > 0 && name.endsWith("_pickaxe") && tierRank(name) >= 1);
}

/**
 * 20f3: whether the stone pickaxe stands for this bot: a pickaxe of stone or better carried now or once before (marked at the
 * first look that sees one, and kept: a broken or lost pickaxe or another task do not undo it, as 20g2's stronghold mark;
 * 20f4: a death does, legLogsKnobs.deathStage). `carried`, the inventory now when the caller has it.
 */
export function stonePickaxeStood(bot: Bot, carried?: Readonly<Record<string, number>>): boolean {
  const book = bookOf(bot);
  if (book.stoneAt !== undefined) return true;
  if (!stonePickaxeIn(carried ?? carriedOf(bot))) return false;
  book.stoneAt = Date.now();
  return true;
}

/** 20f3, for the tests: the stone pickaxe's stage marked (a drill with a run's later inventory) or forgotten (a fresh start). */
export function noteStonePickaxeStood(bot: Bot): void {
  bookOf(bot).stoneAt ??= Date.now();
}
export function forgetStonePickaxeStood(bot: Bot): void {
  bookOf(bot).stoneAt = undefined;
}

/**
 * The trunk to take from: the nearest overworld log in sight within LOG_SIGHT whose column's lowest log is at the feet to
 * LOG_ABOVE over; or null. 15e: `sight` for the boat's wood (boatCraft.ts). 18j: `log`, the Nether's stems (STEM). 20f: `far`,
 * the wider look's band (LOG_FAR_BELOW to LOG_FAR_ABOVE) and a trunk seen by any of its lowest logs (trunkNear).
 */
export function trunkInSight(bot: Bot, now = Date.now(), sight = LOG_SIGHT, log: RegExp = LOG, far = false, keep?: (p: Vec3Like) => boolean): { at: Vec3Like; name: string; distance: number } | null {
  if (!bot.entity) return null;
  const ids = Object.values(bot.registry.blocksByName)
    .filter((b) => log.test(b.name))
    .map((b) => b.id);
  if (ids.length === 0) return null;
  const feet = bot.entity.position.floored();
  const eye = eyePosition(bot);
  const skip = bookOf(bot).skip;
  const found = bot
    .findBlocks({ matching: ids, maxDistance: sight + 2, count: far ? 256 : 64 })
    .filter((p) => (far ? p.y >= feet.y - LOG_FAR_BELOW && p.y <= feet.y + LOG_FAR_ABOVE : p.y >= feet.y && p.y <= feet.y + LOG_ABOVE))
    .filter((p) => !log.test(bot.blockAt(p.offset(0, -1, 0))?.name ?? ""))
    .map((p) => ({ p, distance: eye.distanceTo(p.offset(0.5, 0.5, 0.5)) }))
    .filter((c) => c.distance <= sight && (skip.get(key(c.p)) ?? 0) <= now)
    // 20f4: a trunk the caller keeps off (near a foreign player) is not one to take.
    .filter((c) => !keep || keep(c.p))
    .sort((a, b) => a.distance - b.distance);
  for (const { p, distance } of found) {
    if (!blockInSight(bot, p, eye, sight) && !(far && seenUp(bot, p, eye, sight, log))) continue;
    return { at: { x: p.x, y: p.y, z: p.z }, name: bot.blockAt(p)?.name ?? "log", distance };
  }
  return null;
}

/** 20f: a far trunk seen by one of its logs over the lowest (grass or a rise hides the foot of a tree further off). */
function seenUp(bot: Bot, p: Vec3, eye: Vec3, sight: number, log: RegExp): boolean {
  for (let dy = 1; dy <= 4; dy++) {
    const q = p.offset(0, dy, 0);
    if (!log.test(bot.blockAt(q)?.name ?? "")) return false;
    if (blockInSight(bot, q, eye, sight + dy)) return true;
  }
  return false;
}

/**
 * 20f: the trunk to take from with the wider look: trunkInSight's within LOG_SIGHT, else (legLogsKnobs.far) the nearest in sight
 * within `bound` (LOG_FAR), marked far; or null. 20f4: `keep`, the trunks that may be taken (none near a foreign player).
 */
export function trunkNear(bot: Bot, now = Date.now(), bound = LOG_FAR, keep?: (p: Vec3Like) => boolean): { at: Vec3Like; name: string; distance: number; far?: boolean } | null {
  const near = trunkInSight(bot, now, Math.min(bound, LOG_SIGHT), LOG, false, keep);
  if (near || !legLogsKnobs.far || bound <= LOG_SIGHT) return near;
  const t = trunkInSight(bot, now, bound, LOG, true, keep);
  return t ? { ...t, far: true } : null;
}

/** Why a take of logs is not safe now (the chores' rule, gearDanger.ts), or null. 15e: also the boat's wood (boatCraft.ts). */
export function legUnsafe(bot: Bot): string | null {
  if (!bot.entity) return "not in the world";
  const s = safetyOf(bot);
  return gatherDanger(s, armouredNow(bot)) ?? choreCut(s);
}

/** The tick's look (Reflexes.tick, with the chores): logs to take, or null. */
export function legLogsWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now = Date.now()): LegLogsCall | null {
  if (!legLogsOn() || !bot.entity || bot.health <= 0) return null;
  const endRun = isEndRun(bot);
  // 18j (shieldWood.ts): in the Nether the stems for the shield's wood, in any run; 20f3, the End run's wood after it.
  if (normalizeDimension(bot.game?.dimension) === "the_nether") return netherStemsWanted(bot, host, now, endRun);
  // 20f3 (legLogsKnobs.everywhere): every task's overworld once the stone pickaxe stands; the line, the End run's only.
  if (!endRun && !legLogsKnobs.everywhere) return null;
  if (normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  const carried: Record<string, number> = {};
  for (const item of bot.inventory.items()) carried[item.name] = (carried[item.name] ?? 0) + item.count;
  const stood = stonePickaxeStood(bot, carried);
  // 20f2 (legLogsKnobs.always): in the End run's overworld at any stage; the line, only with an eye carried (the leg). 20f3:
  // outside the End run once the stone pickaxe stands; 20f4: not in a building task.
  const leg = endRun && (carried.ender_eye ?? 0) > 0;
  const building = !endRun && legLogsKnobs.building && isBuildingTask(bot);
  const some = endRun ? legLogsKnobs.always : legLogsKnobs.everywhere && stood && !building;
  if ((!leg && !some) || logsWorth(carried) >= LEG_LOGS) return null;
  const calls = host.busy ? callsInFlight(bot) : [];
  if (host.busy && (calls.length === 0 || !calls.every((c) => CUT_CALLS.has(c)))) return null;
  const book = bookOf(bot);
  if (now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !eyesInWater(bot) && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !(bot as unknown as { vehicle?: unknown }).vehicle;
  // 20f4 (legLogsKnobs.players): outside the End run the trunks near a foreign player are kept off (the look takes another).
  // 20f5 (legLogsKnobs.endPlayers): in the End run too (20f2's any stage, the leg's eye carried).
  const { foreign, keep } = playersKept(bot, endRun ? legLogsKnobs.endPlayers : legLogsKnobs.players);
  const call = judgeLegLogs({
    anyStage: legLogsKnobs.always,
    everywhere: legLogsKnobs.everywhere,
    stoneStood: stood,
    building,
    ...(foreign.length > 0 ? { foreign } : {}),
    endPlayers: legLogsKnobs.endPlayers,
    endRun,
    dimension: "overworld",
    carried,
    busy: host.busy,
    calls,
    ownWood: host.busy && OWN_WOOD_PROGRAM.test(programCode(bot) ?? ""),
    free,
    fighting: host.fighting,
    now,
    cutQuietUntil: book.cutQuietUntil,
    unsafe: () => legUnsafe(bot),
    trunk: () => trunkNear(bot, now, LOG_FAR, keep)
  });
  if (call?.cut) book.cutQuietUntil = now + LOGS_CUT_AGAIN_MS;
  return call;
}

/** 20f: the body's state for a take (legLogsWanted's `free`): on the ground, eyes out of water, not digging or building, the hand and the bow idle, not riding. */
function freeForLogs(bot: Bot, handLocked: boolean): boolean {
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  return !!bot.entity.onGround && !eyesInWater(bot) && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !handLocked && !bot.usingHeldItem && !(bot as unknown as { vehicle?: unknown }).vehicle;
}

function carriedOf(bot: Bot): Record<string, number> {
  const carried: Record<string, number> = {};
  for (const item of bot.inventory.items()) carried[item.name] = (carried[item.name] ?? 0) + item.count;
  return carried;
}

/**
 * 20f: the leg's look (strongholdSearch.ts walkTo): logs to take on the way, or null. The watcher's rule (judgeLegLogs) for the
 * search's own walk: in the overworld with an eye carried and under LEG_LOGS logs' worth, free, safe, a trunk in sight (the
 * wider look too); at most every LOOK_MS unless `now` is the take's own look (throttle false).
 */
export function logsOnTheWay(bot: Bot, now = Date.now(), throttle = true): LegLogsCall | null {
  if (!legLogsKnobs.leg || !legLogsOn() || !bot.entity || bot.health <= 0) return null;
  if (normalizeDimension(bot.game?.dimension) !== "overworld") return null;
  const carried = carriedOf(bot);
  if ((carried.ender_eye ?? 0) === 0 || logsWorth(carried) >= LEG_LOGS) return null;
  const book = bookOf(bot);
  if (throttle) {
    if (now < book.legLookAt) return null;
    book.legLookAt = now + LOOK_MS;
  }
  // 20f5 (legLogsKnobs.endPlayers): the leg's look keeps off the trunks near a foreign player (it takes the next one).
  const { foreign, keep } = playersKept(bot, legLogsKnobs.endPlayers);
  return judgeLegLogs({
    endRun: true,
    dimension: "overworld",
    carried,
    busy: false,
    calls: [],
    ownWood: false,
    free: freeForLogs(bot, false),
    fighting: false,
    now,
    cutQuietUntil: 0,
    ...(foreign.length > 0 ? { foreign } : {}),
    endPlayers: legLogsKnobs.endPlayers,
    unsafe: () => legUnsafe(bot),
    trunk: () => trunkNear(bot, now, LOG_FAR, keep)
  });
}

/**
 * 20f: the leg's logs for one walk of the stronghold search (strongholdSearch.ts walkTo): `stop`, whileSafe's check during the
 * walk (a tree in sight: the walk stops, the call kept); `take`, before each walk, the logs of the tree the stop saw (or one in
 * sight now) with the search's step words; true when a take was made or tried.
 */
export function legLogsOnTheWay(): { stop: (bot: Bot) => string | null; take: (ctx: ActionContext, step: (line: string) => void) => Promise<boolean> } {
  let pending: LegLogsCall | null = null;
  return {
    stop: (bot) => {
      const c = logsOnTheWay(bot);
      if (!c) return null;
      pending = c;
      return `logs: a ${c.name} in sight`;
    },
    take: async (ctx, step) => {
      const c = pending ?? logsOnTheWay(ctx.bot, Date.now(), false);
      pending = null;
      if (!c) return false;
      const worth = logsWorth(carriedOf(ctx.bot));
      let words: string;
      try {
        words = await fetchLegLogs(ctx, c);
      } catch (error) {
        // A dig that failed (not the search's own stop) leaves the leg to go on, as a hunt that failed does.
        if (ctx.signal.aborted) throw error;
        bookOf(ctx.bot).skip.set(key(c.at), Date.now() + LOGS_SKIP_MS);
        words = `no logs taken at (${c.at.x}, ${c.at.y}, ${c.at.z}): ${error instanceof Error ? error.message.slice(0, 120) : String(error)}; that tree left for ${LOGS_SKIP_MS / 60000} min`;
      }
      step(`on the way, wood (${worth} logs' worth of the leg's ${LEG_LOGS}): ${words}`);
      return true;
    }
  };
}

/** 20f: overworld logs carried. */
function logsCarried(bot: Bot): number {
  return bot.inventory.items().reduce((n, i) => n + (LOG.test(i.name) ? i.count : 0), 0);
}

/**
 * 20f: the take for another caller (20g's restock of wood before the descent): the nearest tree in sight within `bound`
 * (within LOG_SIGHT first, then the wider look with legLogsKnobs.far), up to `want` of its logs, walked to and taken as the
 * leg takes them (fetchLegLogs: walk only, from the bottom up while in reach). The caller sees to the safety and the moment;
 * `taken`, the overworld logs it brought; `words`, what happened.
 */
export async function fetchLogsNear(ctx: ActionContext, want: number, forWhat: string, bound = LOG_FAR): Promise<{ taken: number; words: string }> {
  const t = trunkNear(ctx.bot, Date.now(), bound);
  if (!t) return { taken: 0, words: `no tree in sight within ${bound} blocks` };
  const before = logsCarried(ctx.bot);
  const words = await fetchLegLogs(ctx, { at: t.at, name: t.name, want, ...(t.far ? { far: true } : {}) }, forWhat);
  return { taken: Math.max(0, logsCarried(ctx.bot) - before), words };
}

/**
 * 18j: the Nether's watcher (legLogsWanted's): judgeShieldStems over what the bot carries and where it is. 20f3
 * (legLogsKnobs.stems): in the End run, when the shield wants none, judgeEndStems for the End run's wood on the same look (the
 * same trunk, read once).
 */
function netherStemsWanted(bot: Bot, host: { busy: boolean; fighting: boolean; hand: { locked: boolean } }, now: number, endRun: boolean): LegLogsCall | null {
  const endStems = legLogsKnobs.stems && endRun;
  if (!shieldWoodKnobs.stems && !endStems) return null;
  const carried: Record<string, number> = {};
  for (const item of bot.inventory.items()) carried[item.name] = (carried[item.name] ?? 0) + item.count;
  const offHand = bot.inventory.slots[45]?.name ?? null;
  const shieldShort = shieldWoodKnobs.stems && !!shieldWoodShort({ on: true, dimension: "the_nether", carried, offHand });
  const worth = logsWorth(carried);
  // 26e (spareStemsKnobs.on): under SPARE_STEMS_LOGS the spare pickaxe is read (after the moment's checks, once a look).
  const maybeSpare = endStems && spareStemsKnobs.on && worth < SPARE_STEMS_LOGS;
  if (!shieldShort && !(endStems && worth < LEG_LOGS) && !maybeSpare) return null;
  const calls = host.busy ? callsInFlight(bot) : [];
  if (host.busy && (calls.length === 0 || !calls.every((c) => CUT_CALLS.has(c)))) return null;
  const book = bookOf(bot);
  if (now < book.lookAt) return null;
  book.lookAt = now + LOOK_MS;
  const spareShort = maybeSpare && spareStoneShortOf(bot);
  const woodShort = endStems && worth < endStemsWanted(spareShort);
  if (!shieldShort && !woodShort) return null;
  const pf = bot.pathfinder as unknown as { isBuilding?: () => boolean; isMining?: () => boolean } | undefined;
  const free = !!bot.entity.onGround && !eyesInWater(bot) && !bot.targetDigBlock && !pf?.isBuilding?.() && !pf?.isMining?.() && !host.hand.locked && !bot.usingHeldItem && !(bot as unknown as { vehicle?: unknown }).vehicle;
  let looked = false;
  let seen: ReturnType<typeof trunkInSight> = null;
  const trunk = (): ReturnType<typeof trunkInSight> => {
    if (!looked) {
      looked = true;
      seen = trunkInSight(bot, now, LOG_SIGHT, STEM);
    }
    return seen;
  };
  // 20f4 (legLogsKnobs.stemsFar): the End run's wood with no trunk within LOG_SIGHT: the nearest in sight within endStemsSight
  // (LOG_FAR), 20f's wider band and its longer walk; read once, after the near look.
  let farLooked = false;
  let farSeen: (NonNullable<ReturnType<typeof trunkInSight>> & { far: true }) | null = null;
  const wide = (): ReturnType<typeof trunkNear> => {
    const near = trunk();
    const sight = endStemsSight();
    if (near || sight <= LOG_SIGHT) return near;
    if (!farLooked) {
      farLooked = true;
      const t = trunkInSight(bot, now, sight, STEM, true);
      farSeen = t ? { ...t, far: true } : null;
    }
    return farSeen;
  };
  const watch = {
    dimension: "the_nether",
    carried,
    busy: host.busy,
    calls,
    ownWood: host.busy && OWN_WOOD_PROGRAM.test(programCode(bot) ?? ""),
    free,
    fighting: host.fighting,
    now,
    cutQuietUntil: book.cutQuietUntil,
    unsafe: () => legUnsafe(bot),
    trunk
  };
  const call = (shieldShort ? judgeShieldStems({ ...watch, stemsOn: true, offHand }) : null) ?? (woodShort ? judgeEndStems({ ...watch, endRun: true, trunk: wide, spareShort }) : null);
  if (call?.cut) book.cutQuietUntil = now + LOGS_CUT_AGAIN_MS;
  return call;
}

/** A stand from which the trunk's lowest log is in the eyes' reach, beside the trunk (not in it). */
class GoalBesideTrunk extends goals.Goal {
  constructor(private readonly at: Vec3Like) {
    super();
  }
  heuristic(node: { x: number; y: number; z: number }): number {
    return Math.max(0, Math.hypot(this.at.x - node.x, this.at.y - node.y, this.at.z - node.z) - 2);
  }
  isEnd(node: { x: number; y: number; z: number }): boolean {
    if (node.x === this.at.x && node.z === this.at.z) return false;
    return Math.hypot(node.x + 0.5 - (this.at.x + 0.5), node.y + 1.62 - (this.at.y + 0.5), node.z + 0.5 - (this.at.z + 0.5)) <= LOG_REACH - 1;
  }
}

/** The take: the walk to the trunk (walk only), then its logs from the bottom up while in reach, up to the call's want. */
export async function fetchLegLogs(ctx: ActionContext, call: Pick<LegLogsCall, "at" | "want" | "name" | "stems" | "far">, forWhat = "the stronghold's leg (a table, sticks, a pickaxe, arrows)"): Promise<string> {
  const { bot } = ctx;
  // 18j: the Nether's stems taken as the logs are (shieldWood.ts).
  const log = call.stems ? STEM : LOG;
  const base = new Vec3(call.at.x, call.at.y, call.at.z);
  const where = `(${base.x}, ${base.y}, ${base.z})`;
  const leave = (why: string): string => {
    bookOf(bot).skip.set(key(base), Date.now() + LOGS_SKIP_MS);
    return `no logs taken at ${where}: ${why}; that tree left for ${LOGS_SKIP_MS / 60000} min`;
  };
  // 20f2 (legLogsKnobs.room): no slot for the logs: room first by the room request (the body's own throw after the model's
  // word), before the walk; none made, the tree is left as a failed take's.
  if (legLogsKnobs.room && !roomForItem(bot, call.name)) {
    throwIfAborted(ctx);
    const room = await withRoomPurpose(bot, { asking: `the logs of ${call.name} for ${forWhat}`, wanted: [call.name] }, () => makeRoom(ctx, { wanted: [call.name], net: true, away: [call.at] }));
    if (!roomForItem(bot, call.name)) {
      if (ctx.signal.aborted) throwIfAborted(ctx);
      return leave(`no slot for the logs (${roomWords(room)})`);
    }
  }
  const usual: Movements = bot.pathfinder.movements;
  bot.pathfinder.setMovements(pickupMovements(usual));
  let taken = 0;
  try {
    throwIfAborted(ctx);
    const reach = (p: Vec3): boolean => eyePosition(bot).distanceTo(p.offset(0.5, 0.5, 0.5)) <= LOG_REACH;
    if (!reach(base)) {
      const stop = legUnsafe(bot);
      if (stop) return `stopped before the walk to the tree: ${stop}`;
      try {
        await runGoal(ctx, new GoalBesideTrunk(base), call.far ? LOGS_FAR_WALK_MS : 15000, `walk to the tree at ${where}`);
      } catch (error) {
        if (ctx.signal.aborted) throw error;
        return leave(`no way there on foot (${error instanceof Error ? error.message.slice(0, 120) : String(error)})`);
      }
      if (bot.entity.position.distanceTo(base) > (call.far ? LOG_FAR : LOGS_WAY) + 4) return leave("the walk ended far from it");
    }
    for (let y = base.y; taken < call.want && y <= base.y + 6; y++) {
      const p = new Vec3(base.x, y, base.z);
      const b = bot.blockAt(p);
      if (!b || !log.test(b.name)) break;
      if (!reach(p)) break;
      const stop = legUnsafe(bot);
      if (stop) return `took ${taken} ${call.name} at ${where}, stopped: ${stop}`;
      const r = await mine(ctx, p, { vein: false });
      taken += Object.entries(r.collected).filter(([n]) => log.test(n)).reduce((a, [, n]) => a + n, 0);
    }
    if (taken === 0) return leave("none of its logs in reach");
    return `took ${taken} ${call.name} at ${where} for ${forWhat}`;
  } finally {
    bot.pathfinder.setMovements(usual);
  }
}
