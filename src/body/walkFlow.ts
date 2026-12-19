import type { Bot } from "mineflayer";
import type { goals } from "mineflayer-pathfinder";
import { sprintFoodAllows } from "./sprintPacket";
import { lavaGuardOf } from "./lavaGuard";

/**
 * Round walk1 (docs/phases/walk1.md), the owner's word of 2026-12-08 on the bot's ordinary walk (translated): "it sprints for
 * a short time, lets go of the sprint key and sprints on again; a stop to change direction or for another program is fine,
 * but it does this nearly all the time". And: "it can sometimes walk over gaps one block wide as if there were no gap, without
 * jumping, also where it has never been before". Mend what a survival player would not do.
 *
 * The sprint. Measured on a server (walk1.itest.ts, every key's writer traced): on six ordinary ways (flat, turns, a forest, a
 * hill, steps, a cave's floor) every stop of the sprint but the plugin's stops for a block to dig was the plugin's own stop at
 * the end of a stage of nav.ts's staged walk (stagedGoto: a walk further than 24 across goes in stages of 8 moves, each the
 * plugin's goto to a point on the whole way). At a goal the plugin's fullStop (mineflayer-pathfinder index.js 330 to 345, from
 * 594) lets go of every key, sets the speed across to nothing at once and puts the bot onto its cell's middle; the next stage's
 * goal then lets go of the keys again (setGoal, resetPath). So every 8 moves, 8 to 12 times a 100 m, the sprint stopped and
 * began again and the bot stood for a tick. The plugin's own choice of keys holds the sprint through turns, diagonals and
 * steps (index.js 606 to 629: its simulated sprint reaches the next node there); a turn does not end a sprint in the game
 * either (the game's client ends a sprint for the food rule, no forward input, or a real collision sideways).
 *
 * The change (`stages`): a stage of a staged walk hands on to the next one at its last moves (walkStage, the nav.ts hook on the
 * stage's goto): when the plugin heads for one of the stage's last two nodes, on the ground, with no block to dig or place and
 * no jump over a gap left, out of water and with the lava guard not holding the keys, the stage counts as walked, and the next
 * stage's goal keeps the keys the plugin chose for the coming tick until its own plan chooses again (installWalkFlow). The walk's end
 * keeps the plugin's stop, as do its stops for a block to dig or place, every stop of the walk (stopNavigation) and a walk
 * stopped between its stages.
 *
 * The gap. A 1.21 player crosses a gap of one at a sprint without a jump in about half the phases, and at a walk in some: the
 * step up of the game's collision step needs the entity on the ground at the end of its
 * last move, so a box over the gap for one tick, its front then at the far block 0.08 lower, steps up onto it (a villager
 * pushed over a gap on the server did the same where testing/vanillaStep.ts said, walk1.itest.ts). prismarine-physics takes
 * the same step (its moveEntity reads the onGround of the last tick), and the plugin runs over only where its simulated sprint
 * reaches the far side. That is the game's move and is kept. What was not: with food 6 or less the body walks (16c,
 * sprintPacket.ts), and the plugin still planned and previewed at a sprint (`foodPreview`): a jump over a gap of two or three
 * planned for a sprint and taken at a walk falls in (the round's lab, the plugin's walk emulated at food 6: a third of the
 * jumps over two, every one over three). With the knob every preview on the bot's physics walks as the body does at that
 * food, and every search of the plugin plans as it does for a walk (its movements' allowSprinting off on a copy: movements.js
 * 577: a parkour move over a gap of one only, the jumps that land at a walk).
 */
export const walkKnobs = {
  /** A staged walk's stage handed on to the next one at its last move, the keys kept into the next stage's plan (walkStage). */
  stages: true,
  /** At food 6 or less every preview of the body's moves walks as the body does, and every search plans for a walk (installWalkFlow). */
  foodPreview: true
};

/** A move of the plugin's plan as walkStage reads it. */
export interface StageMove {
  toBreak?: readonly unknown[];
  toPlace?: readonly unknown[];
  parkour?: boolean;
}

/** What walkStage reads each tick for the hand-on (stageHandsOn). */
export interface StageRead {
  /** The stage's plan is whole (the plugin's "success"), not a slice of a search still under way. */
  complete: boolean;
  /** The plan's moves still to walk, the live list of the plugin (it shifts a move off as it is reached). */
  left: readonly StageMove[];
  onGround: boolean;
  inWater: boolean;
  inLava: boolean;
  /** The forward key held for the coming tick. */
  forward: boolean;
  /** The plugin digs or places now. */
  working: boolean;
  /** The lava guard holds the walk's keys back. */
  guardHolds: boolean;
}

/** A stage hands on within this many moves of its end (the ticks on the ground among them: a step up is jumped). */
export const HAND_ON_LEFT = 2;

/**
 * walk1 (pure): whether a stage of a staged walk is walked here and hands on to the next stage: its plan whole, the bot running
 * on the ground (forward held) out of water and lava, within HAND_ON_LEFT moves of the stage's end, none of them a jump over a
 * gap, a dig or a block placed; nothing digs or places and the lava guard holds nothing back. Else the stage ends at the
 * plugin's own stop, as before.
 */
export function stageHandsOn(r: StageRead): boolean {
  if (!r.complete || r.left.length < 1 || r.left.length > HAND_ON_LEFT) return false;
  if (r.left.some((m) => (m.toBreak?.length ?? 0) > 0 || (m.toPlace?.length ?? 0) > 0 || m.parkour === true)) return false;
  return r.onGround && !r.inWater && !r.inLava && r.forward && !r.working && !r.guardHolds;
}

/** The keys a stage's hand-on keeps into the next stage's plan: the ones the plugin chooses each tick (index.js 606 to 629). */
export const KEPT_KEYS = ["forward", "sprint", "jump"] as const;
export type Kept = (typeof KEPT_KEYS)[number];

/** walk1 (pure): the sprint a preview of the body's moves may have at this food: none at 6 or less (16c's rule), with the knob. */
export function previewSprint(sprint: boolean, food: number, creative: boolean, on = walkKnobs.foodPreview): boolean {
  return sprint && (!on || sprintFoodAllows(food, creative));
}

/**
 * walk1 (pure): whether a search of the plugin plans for a walk: its movements sprint (allowSprinting) and the body does not at
 * this food (previewSprint), with the knob.
 */
export function planAtAWalk(allowSprinting: boolean, food: number, creative: boolean, on = walkKnobs.foodPreview): boolean {
  return allowSprinting && !previewSprint(true, food, creative, on);
}

/** A copy of the plugin's movements with the sprint off (the copies' way of the body's other walks, deepDarkWalk.ts). */
export function walkingCopy<M extends object>(m: M): M {
  return Object.assign(Object.create(Object.getPrototypeOf(m) as object) as M, m, { allowSprinting: false });
}

/**
 * The ticks after a hand-on in which the next stage's goal keeps the keys: the next goal is set at once (between two ticks), but
 * mineflayer's physics runs two ticks in one turn of the event loop when it is behind, and the old stage walks on in those.
 */
export const HAND_ON_TICKS = 2;

interface Flow {
  /** Physics ticks seen (installWalkFlow's own listener). */
  ticks: number;
  /** The tick of the last hand-on (or -1): a goal set within HAND_ON_TICKS of it keeps the keys, unless the plugin stopped. */
  handedOnAt: number;
  /** The keys kept at a hand-on's next goal and the tick count then (null: none): looked at once after the plugin's next tick. */
  kept: { keys: Kept[]; at: number } | null;
}

/**
 * walk1 (pure): the kept keys let go after the plugin's first tick on the new goal: those it did not take up because it had no
 * plan to walk yet (a search over several ticks, a plan held back), so the bot never runs on with no plan for more than the one
 * tick a hand-on is for. With a plan the plugin chose its keys itself and nothing is let go.
 */
export function keptToLetGo(kept: readonly Kept[], moving: boolean): Kept[] {
  return moving ? [] : [...kept];
}

/** walk1 (pure): whether a goal set now keeps the keys of a hand-on made at `handedOnAt` (the tick count now `ticks`). */
export function keepsHandOn(handedOnAt: number, ticks: number, goalSet: boolean): boolean {
  return goalSet && handedOnAt >= 0 && ticks - handedOnAt <= HAND_ON_TICKS;
}
const flows = new WeakMap<Bot, Flow>();

type PlanUpdate = { status?: string; path?: StageMove[] };

/**
 * walk1: a stage of a staged walk (nav.ts stagedGoto), the plugin's goto to `goal` that also ends at the stage's last move when
 * stageHandsOn says so (then the plugin's goto, left behind, ends with the next goal: its GoalChanged is let go). With the knob
 * off, or no installWalkFlow on the bot, the plugin's goto as before.
 */
export function walkStage(bot: Bot, goal: goals.Goal): Promise<void> {
  const flow = flows.get(bot);
  if (!walkKnobs.stages || !flow) return bot.pathfinder.goto(goal);
  return new Promise<void>((resolve, reject) => {
    let plan: StageMove[] | null = null;
    let complete = false;
    let done = false;
    const onPlan = (results: PlanUpdate): void => {
      plan = results.path ?? null;
      complete = results.status === "success";
    };
    const onReset = (): void => {
      plan = null;
      complete = false;
    };
    const finish = (): void => {
      done = true;
      bot.removeListener("path_update" as never, onPlan as never);
      bot.removeListener("path_reset" as never, onReset as never);
      bot.removeListener("path_stop" as never, onReset as never);
      bot.removeListener("physicsTick", onTick);
    };
    const onTick = (): void => {
      if (done || !plan || bot.pathfinder.goal !== goal) return;
      const e = bot.entity as (Bot["entity"] & { isInWater?: boolean; isInLava?: boolean }) | undefined;
      if (!e) return;
      const handsOn = stageHandsOn({
        complete,
        left: plan,
        onGround: e.onGround === true,
        inWater: e.isInWater === true,
        inLava: e.isInLava === true,
        forward: bot.getControlState("forward"),
        working: bot.pathfinder.isMining() || bot.pathfinder.isBuilding(),
        guardHolds: lavaGuardOf(bot)?.blocking() != null
      });
      if (!handsOn) return;
      finish();
      flow.handedOnAt = flow.ticks;
      bot.emit("stage_handed_on" as never, `at ${e.position.x.toFixed(2)},${e.position.y.toFixed(2)},${e.position.z.toFixed(2)}` as never);
      resolve();
    };
    bot.on("path_update" as never, onPlan as never);
    bot.on("path_reset" as never, onReset as never);
    bot.on("path_stop" as never, onReset as never);
    bot.on("physicsTick", onTick);
    bot.pathfinder.goto(goal).then(
      () => {
        if (done) return;
        finish();
        resolve();
      },
      (error: unknown) => {
        // Left behind at a hand-on: the next stage's goal ends it (GoalChanged), nothing to tell.
        if (done) return;
        finish();
        reject(error);
      }
    );
  });
}

/**
 * walk1: installs the walk's flow on `bot` (once, after setupNavigation): the plugin's setGoal keeps the keys of a stage's
 * hand-on (walkStage) into the next goal's plan; the bot's physics (the tick and every preview on it) sprints at no food the
 * body does not, and the plugin's searches plan for a walk then (`foodPreview`).
 */
export function installWalkFlow(bot: Bot): void {
  if (flows.has(bot)) return;
  const flow: Flow = { ticks: 0, handedOnAt: -1, kept: null };
  flows.set(bot, flow);
  // After the plugin's own listener (setupNavigation loaded it first): its choice of keys for the coming tick is made.
  bot.on("physicsTick", () => {
    flow.ticks++;
    const kept = flow.kept;
    if (!kept || kept.at >= flow.ticks) return;
    flow.kept = null;
    for (const c of keptToLetGo(kept.keys, bot.pathfinder?.isMoving() === true)) bot.setControlState(c, false);
  });
  // The plugin stopped since the hand-on (the old stage walked to its end in a tick of catching up, or the walk was stopped):
  // its stop stands.
  const stopped = (): void => {
    flow.handedOnAt = -1;
  };
  bot.on("goal_reached" as never, stopped as never);
  bot.on("path_stop" as never, stopped as never);
  const pf = bot.pathfinder as (Bot["pathfinder"] & { setGoal: (goal: goals.Goal | null, dynamic?: boolean) => void }) | undefined;
  if (pf && typeof pf.setGoal === "function") {
    const setGoal = pf.setGoal.bind(pf);
    pf.setGoal = (goal: goals.Goal | null, dynamic?: boolean): void => {
      // The next goal of a hand-on: the keys the plugin chose stand until it chooses on the new goal's plan.
      const keep = walkKnobs.stages && keepsHandOn(flow.handedOnAt, flow.ticks, goal != null) ? KEPT_KEYS.filter((c) => bot.getControlState(c)) : [];
      flow.handedOnAt = -1;
      flow.kept = null;
      setGoal(goal, dynamic);
      for (const c of keep as Kept[]) bot.setControlState(c, true);
      if (keep.length > 0) flow.kept = { keys: keep as Kept[], at: flow.ticks };
    };
  }
  const b = bot as unknown as { physics?: { simulatePlayer?: (state: { control?: { sprint?: boolean } }, world: unknown) => unknown }; game?: { gameMode?: string } };
  const food = (): number => (typeof bot.food === "number" ? bot.food : 20);
  const creative = (): boolean => b.game?.gameMode === "creative";
  const physics = b.physics;
  const simulate = physics?.simulatePlayer;
  if (physics && typeof simulate === "function") {
    physics.simulatePlayer = (state, world) => {
      const c = state?.control;
      if (!c?.sprint || previewSprint(true, food(), creative())) return simulate.call(physics, state, world);
      state.control = { ...c, sprint: false };
      try {
        return simulate.call(physics, state, world);
      } finally {
        state.control = c;
      }
    };
  }
  // Every search (the plugin's own each tick through getPathTo, and every planning loop's) at a food the body walks at: on a copy
  // of its movements with the sprint off, so no jump the body cannot make at a walk is planned (the plan's movements stay as
  // they are: the copy is the search's alone).
  type Search = (movements: unknown, start: unknown, goal: unknown, options?: unknown) => unknown;
  const planner = pf as unknown as { getPathFromTo?: Search } | undefined;
  const search = planner?.getPathFromTo;
  if (planner && typeof search === "function") {
    planner.getPathFromTo = (movements, start, goal, options) => {
      const m = movements as { allowSprinting?: boolean } | null | undefined;
      const walk = m != null && typeof m === "object" && planAtAWalk(m.allowSprinting === true, food(), creative());
      return search.call(planner, walk ? walkingCopy(m) : movements, start, goal, options);
    };
  }
}
