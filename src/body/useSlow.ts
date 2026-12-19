import type { Bot } from "mineflayer";

/**
 * 15l: a player who uses an item moves at a fifth of its pace (the owner's word of 2026-12-01: "fix the vanilla movement with
 * the slowdown"). Round 15f found it: its stand step against two wither skeletons and the flights "with the shield up" walked at
 * full pace, which no player can (AGENTS.md: only what a survival player can do). prismarine-physics has no such slowdown.
 *
 * The game's client, as 1.21.11 behaves (docs/phases/15l.md):
 * - The input: the keys' vector (normalized) times 0.98; with an item in use (the client's own flag of a use) and not a
 *   passenger, times the used item's use_effects speed_multiplier (the component's default: can_sprint false,
 *   interact_vibrations true, speed_multiplier 0.2: every item the bot uses, a shield, food, a potion, a bow); sneaking, times
 *   the sneaking speed; then the game's step for movement on a square.
 *   prismarine's input is the keys times 0.98 (times 0.3 sneaking), a diagonal brought to 1 only above 1: a held key at 0.2
 *   instead of 1 gives the client's vector for every key held, a diagonal and sneaking too (usePaceKeys).
 * - The sprint: no sprint begins while an item without can_sprint is in use; a sprint begun before the use goes on (its stop:
 *   no forward key, the food, a wall ahead; the use is not among them), at the slow pace with the sprint's 30 % on it.
 * - The client's flag of a use: set at the click when the item's use begins, cleared at the release, when the
 *   use completes (a meal's 32 ticks), when the hand's item changes, and synced from the server's
 *   living-entity flags (entity data 8, bit 1 using, bit 2 the off hand).
 *
 * mineflayer's `bot.usingHeldItem` is not that: it is set by any activateItem (a bucket, a pearl, a block), and cleared by any
 * entity's status event, whatever the entity (its entity_status listener): then the flag read "down" with the shield still
 * up, and a reaction's end that lowers it only `if (bot.usingHeldItem)` left it up on the server. So the body
 * keeps the client's flag itself (installUseSlow): the use's start predicted at the click as the client does (startsUse: the
 * item's own rule), the server's flags synced, the hand's item watched; and with the knob on `bot.usingHeldItem` reads it
 * (mineflayer's own writes kept aside: with the knob off they are read as before). Without that, a shield left up by such a
 * reaction would now hold the next flight at a fifth of its pace.
 *
 * Where: bot.physics.simulatePlayer, wrapped per bot, so mineflayer's own tick and every preview the body runs on it (lavaGuard's
 * ways, nav's previews, the fall reflex's) move at the pace alike, whoever pressed the keys: programs, reflexes, the pathfinder,
 * the body's own steps. And bot.setControlState for the sprint: pressed while an item is in use, it is held back (the client
 * would not begin it, so neither the physics nor the server's sprint flag has it) and begins when the use ends.
 *
 * Off (`useSlowKnobs.on` false) the line's movement, unchanged. With it on, two adjustments where the body counted on the full
 * pace with an item in use (`steps`, `jumps`): the fights' positioning steps with the shield up given the time of their way at
 * the pace (paceStepMs), and a parkour take-off held on the rim while an item is in use (jumps.ts holdJumps).
 */
export const useSlowKnobs = {
  on: true,
  /** The fights' positioning steps by the keys given the time of their way at the pace (paceStepMs). */
  steps: true,
  /** A parkour take-off waits on the rim while an item is in use (jumps.ts holdJumps). */
  jumps: true,
  /**
   * 16h (docs/phases/16h.md): 13d's step back into the cell's middle at the pace (rimFence.ts centre): walked, no sneak in its
   * last 0.3 (centreKeys); and in the shield fight's rim guard the shield kept up through its end and the fight after it
   * (rimFence.ts guardTheRim, shield.ts rimGuardKeptUp).
   */
  centre: true
};

/** The use_effects component's default speed multiplier (1.21.11): the input's factor while an item is in use. */
export const USE_PACE = 0.2;

/** The living entity's flags in the entity data (1.21.11 `living_entity_flags`): bit 1 an item in use, bit 2 in the off hand. */
export const LIVING_FLAGS_KEY = 8;

/** A use predicted at the click and not seen in the server's flags by then is dropped (the server did not begin it). */
export const CONFIRM_MS = 1500;

/** The movement keys (prismarine's control object), any of them held as true or as a number. */
export type MoveKeys = { forward?: unknown; back?: unknown; left?: unknown; right?: unknown };

/**
 * The movement keys at the pace of an item in use: each held key at `pace` (prismarine then takes 0.98 and the sneak's 0.3 as
 * the client does). A key already at the pace stays at it (a held key is `pace`, not a product): a caller that scaled the keys
 * itself (round 15f's atRaisedShieldPace) and this rule together give the pace once, not its square.
 */
export function usePaceKeys<T extends MoveKeys>(control: T, pace = USE_PACE): T & { forward: number; back: number; left: number; right: number } {
  return { ...control, forward: control.forward ? pace : 0, back: control.back ? pace : 0, left: control.left ? pace : 0, right: control.right ? pace : 0 };
}

/** What the use's rule reads of the bot. */
export interface UseView {
  /** The item in the hand clicked. */
  item: string | null;
  food: number;
  creative: boolean;
  /** Arrows of any kind carried (a bow draws only with them). */
  arrows: boolean;
  /** The item is a food (the registry's foods). */
  isFood: boolean;
}

/** Foods a player eats with the bar full (the food component's can_always_eat). */
const ALWAYS_EATEN = new Set(["golden_apple", "enchanted_golden_apple", "chorus_fruit", "suspicious_stew"]);
/** Items whose use begins at a click, whatever the bar. */
const ALWAYS_USED = new Set(["shield", "spyglass", "goat_horn", "trident", "potion", "milk_bucket", "ominous_bottle"]);

/**
 * Whether a click with this item begins a use the client counts (its flag of a use), as the item's rule decides: a shield, a spyglass, a
 * horn, a trident, a drink always; a bow or a crossbow with arrows (a charged crossbow shoots at once, the server's flags then
 * say so); a food when the bar is not full or it is eaten anyway. Not a bucket, a pearl, an eye, a block, a boat: their use is
 * at once.
 */
export function startsUse(v: UseView): boolean {
  const name = v.item;
  if (!name) return false;
  if (ALWAYS_USED.has(name)) return true;
  if (name === "bow" || name === "crossbow") return v.arrows || v.creative;
  if (v.isFood) return v.food < 20 || v.creative || ALWAYS_EATEN.has(name);
  return false;
}

/** A player's walk on flat ground (blocks a second) with an item in use: vanilla's 4.317 at USE_PACE. */
export const USE_WALK_SPEED = 4.317 * USE_PACE;
/** What a step from standing takes besides its way (the pace's few ticks to its speed, a step up). */
export const STEP_SETTLE_MS = 400;

/**
 * 15l: the time a step by the keys is given: its own `ms` (made for the full pace), and with an item in use (`using`: the shield
 * up through it) at least its way at USE_WALK_SPEED and STEP_SETTLE_MS. The fights' positioning steps go with the shield up (a
 * blocked blow pushes nothing): at a fifth of the pace their 1.5 s ended them short of a stand two off (10z's step out of a
 * blow's push, 11y's off a blaze's rim, 11p's and 13d's into the cell's middle).
 */
export function paceStepMs(ms: number, metres: number, using: boolean, on = useSlowKnobs.on && useSlowKnobs.steps): number {
  if (!on || !using) return ms;
  return Math.max(ms, Math.round(STEP_SETTLE_MS + (Math.max(0, metres) / USE_WALK_SPEED) * 1000));
}

/** A positioning step's arrival, across from the stand's middle: the line's 0.3 at full pace. */
export const STEP_ARRIVAL = 0.3;
/** 15l: the same with an item in use (the shield up): the stand's middle itself. */
export const STEP_ARRIVAL_PACED = 0.12;

/**
 * 15l: how near the stand's middle a positioning step by the keys ends. At full pace the step's own 0.3 left the body past
 * the middle by its run-on (10z's step on 14q's rail: from the rail's edge to (1461.4..1461.6, 1366.6..1366.7)); at a fifth
 * there is next to no run-on, and the step ended 0.22 short of the middle on the rim's side, where the reading of the stand
 * (the push from its middle) does not hold: a blow's push from there still carried the bot over (the drill's "at the rim",
 * the whole fight long). With an item in use it ends at the middle, as the stand was read.
 */
export function stepArrival(using: boolean, on = useSlowKnobs.on && useSlowKnobs.steps): number {
  return on && using ? STEP_ARRIVAL_PACED : STEP_ARRIVAL;
}

/** The pace of the input as the client has it: the factor while an item is in use and the bot rides nothing, else 1. */
export function inputPace(using: boolean, riding: boolean, on = useSlowKnobs.on): number {
  return on && using && !riding ? USE_PACE : 1;
}

/**
 * Whether a sprint pressed now begins (the client's rule for a sprint's start, the use's part): not while an item is in use. A sprint
 * already on goes on.
 */
export function sprintBegins(using: boolean, sprinting: boolean, on = useSlowKnobs.on): boolean {
  return sprinting || !on || !using;
}

type Hand = "main" | "off";
interface Use {
  hand: Hand;
  item: string;
  since: number;
  /** The server's flags said so. */
  confirmed: boolean;
}
interface Tracker {
  use: Use | null;
  /** The sprint key as pressed (it may be held back from the physics while an item is in use). */
  wantSprint: boolean;
  rawSet: (c: string, s: boolean) => void;
  rawGet: (c: string) => boolean;
}
const trackers = new WeakMap<Bot, Tracker>();

const OFF_HAND_SLOT = 45;
/** What mineflayer's consume eats with the bar full (its ALWAYS_CONSUMABLES); anything else it refuses before the click. */
const MINEFLAYER_ANY_BAR = new Set(["potion", "milk_bucket", "enchanted_golden_apple", "golden_apple"]);

function itemIn(bot: Bot, hand: Hand): string | null {
  const it = hand === "off" ? bot.inventory?.slots?.[OFF_HAND_SLOT] : bot.heldItem;
  return it?.name ?? null;
}

const ARROW = /(^|_)arrow$/;

function viewOf(bot: Bot, hand: Hand): UseView {
  const item = itemIn(bot, hand);
  const items = typeof bot.inventory?.items === "function" ? bot.inventory.items() : [];
  return {
    item,
    food: typeof bot.food === "number" ? bot.food : 20,
    creative: bot.game?.gameMode === "creative",
    arrows: items.some((i) => ARROW.test(i.name)) || ARROW.test(bot.inventory?.slots?.[OFF_HAND_SLOT]?.name ?? ""),
    isFood: !!item && !!bot.registry?.foodsByName?.[item]
  };
}

/** Whether an item is in use as the game's client counts it (its flag of a use), as this body keeps it (installUseSlow). */
export function usingItem(bot: Bot): boolean {
  return trackers.get(bot)?.use != null;
}

/**
 * old3 (docs/phases/old3.md, fallBreak.ts waterBackKnobs.freeHand): `fn` (synchronous) with the use let go in this bot's simulations:
 * a preview of a move the body makes after lowering what it holds (the fall reflex's steer back into the water, which lowers a raised
 * shield as it takes over, as a player lets go of the use to steer). The use is as it was after `fn`.
 */
export function simulatedFree<T>(bot: Bot, fn: () => T): T {
  const t = trackers.get(bot);
  const use = t?.use ?? null;
  if (!t || !use) return fn();
  t.use = null;
  try {
    return fn();
  } finally {
    if (t.use === null) t.use = use;
  }
}

/** The hand of the use under way, or null. */
export function usedHand(bot: Bot): Hand | null {
  return trackers.get(bot)?.use?.hand ?? null;
}

type Sim = { simulatePlayer?: (state: { control?: Record<string, unknown> }, world: unknown) => unknown };
type MetaPacket = { entityId?: number; metadata?: Array<{ key: number; value: unknown }> };

/**
 * Installs the client's flag and the slowdown on `bot` (once per bot): wraps bot.activateItem, deactivateItem and consume (the
 * click's prediction and the release), reads the server's living-entity flags of the bot's own entity, watches the used hand's
 * item each physics tick; wraps bot.physics.simulatePlayer (the pace, and no sprint begun under a use) and bot.setControlState
 * (the sprint pressed under a use held back until it ends). Before the pathfinder's and the lava guard's wrappers, which call
 * this one as their own raw key.
 */
export function installUseSlow(bot: Bot): void {
  if (trackers.has(bot)) return;
  const b = bot as unknown as { physics?: Sim; _client?: { on?: (event: string, fn: (packet: MetaPacket) => void) => void }; vehicle?: unknown };
  const rawSet = typeof bot.setControlState === "function" ? (bot.setControlState.bind(bot) as (c: string, s: boolean) => void) : (): void => undefined;
  const rawGet = typeof bot.getControlState === "function" ? (bot.getControlState.bind(bot) as (c: string) => boolean) : (): boolean => false;
  const sprintingRaw = (): boolean => {
    try {
      return Boolean(rawGet("sprint"));
    } catch {
      return false;
    }
  };
  const t: Tracker = { use: null, wantSprint: sprintingRaw(), rawSet, rawGet };
  trackers.set(bot, t);
  // bot.usingHeldItem: the client's flag with the knob on, mineflayer's own (its writes kept here) with it off.
  let mineflayerFlag = Boolean((bot as unknown as { usingHeldItem?: boolean }).usingHeldItem);
  Object.defineProperty(bot, "usingHeldItem", {
    configurable: true,
    enumerable: true,
    get: () => (useSlowKnobs.on ? t.use !== null : mineflayerFlag),
    set: (v: unknown) => {
      mineflayerFlag = Boolean(v);
    }
  });
  /** A sprint held back begins once nothing holds it (the use ended or the knob off). */
  const releaseSprint = (): void => {
    if (t.wantSprint && !sprintingRaw() && sprintBegins(t.use !== null, false)) t.rawSet("sprint", true);
  };
  const end = (): void => {
    if (!t.use) return;
    t.use = null;
    releaseSprint();
  };
  const begin = (hand: Hand, confirmed: boolean): void => {
    if (t.use) {
      if (confirmed) t.use.confirmed = true;
      return;
    }
    const item = itemIn(bot, hand);
    if (!item) return;
    t.use = { hand, item, since: Date.now(), confirmed };
  };

  // The click: the use predicted as the client begins it (the item's rule).
  if (typeof bot.activateItem === "function") {
    const activate = bot.activateItem.bind(bot) as (offHand?: boolean) => void;
    (bot as unknown as { activateItem: (offHand?: boolean) => void }).activateItem = (offHand?: boolean): void => {
      activate(offHand);
      const hand: Hand = offHand ? "off" : "main";
      if (!t.use && startsUse(viewOf(bot, hand))) begin(hand, false);
    };
  }
  if (typeof bot.deactivateItem === "function") {
    const deactivate = bot.deactivateItem.bind(bot) as () => void;
    (bot as unknown as { deactivateItem: () => void }).deactivateItem = (): void => {
      deactivate();
      end();
    };
  }
  // mineflayer's consume clicks by its own inner activateItem: the meal's use predicted here (it throws on a full bar first).
  if (typeof bot.consume === "function") {
    const consume = bot.consume.bind(bot) as () => Promise<void>;
    (bot as unknown as { consume: () => Promise<void> }).consume = (): Promise<void> => {
      const view = viewOf(bot, "main");
      // mineflayer refuses a full bar but for its own short list (and then clicks nothing).
      const clicks = view.food < 20 || view.creative || MINEFLAYER_ANY_BAR.has(view.item ?? "");
      const eating = consume();
      if (!t.use && clicks && startsUse(view)) begin("main", false);
      return eating;
    };
  }
  // The server's flags of the bot's own entity (sent when they change).
  b._client?.on?.("entity_metadata", (packet) => {
    if (packet.entityId === undefined || packet.entityId !== bot.entity?.id) return;
    const m = packet.metadata?.find((x) => x.key === LIVING_FLAGS_KEY);
    if (!m) return;
    const flags = Number(m.value) | 0;
    if (flags & 1) begin(flags & 2 ? "off" : "main", true);
    else end();
  });
  bot.on("death", end);
  bot.on("respawn", end);
  // Each tick: the used hand's item changed (the client checks it each tick), a prediction the server never confirmed; a sprint
  // held back that nothing holds any more.
  bot.on("physicsTick", () => {
    const u = t.use;
    if (u && (itemIn(bot, u.hand) !== u.item || (!u.confirmed && Date.now() - u.since > CONFIRM_MS))) end();
    if (t.wantSprint) releaseSprint();
  });

  // The sprint key: pressed under a use, held back from the physics and the server until the use ends.
  (bot as unknown as { setControlState: (c: string, s: boolean) => void }).setControlState = (c: string, s: boolean): void => {
    if (c === "sprint") {
      t.wantSprint = s;
      if (s && !sprintingRaw() && !sprintBegins(t.use !== null, false)) return;
    }
    t.rawSet(c, s);
  };
  (bot as unknown as { getControlState: (c: string) => boolean }).getControlState = (c: string): boolean => (c === "sprint" ? t.wantSprint || rawGet(c) : rawGet(c));

  // The pace in every simulation of this bot: mineflayer's tick and the body's previews.
  const physics = b.physics;
  const simulate = physics?.simulatePlayer;
  if (physics && typeof simulate === "function") {
    physics.simulatePlayer = (state, world) => {
      const pace = inputPace(t.use !== null, b.vehicle != null);
      const c = state.control;
      if (pace === 1 || !c) return simulate.call(physics, state, world);
      // A sprint the keys ask for counts only when it is on already (no sprint begins under a use).
      state.control = { ...usePaceKeys(c, pace), sprint: Boolean(c.sprint) && sprintingRaw() };
      try {
        return simulate.call(physics, state, world);
      } finally {
        state.control = c;
      }
    };
  }
}
