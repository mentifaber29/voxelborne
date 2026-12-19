// Round strike1 (docs/phases/strike1.md): a fight's swings and the hits its gate held, as trace lines ("strike", runner.ts). Two of
// tobycm1's deaths were fights in which the bot struck nothing for seconds, and their traces said nothing about it. Run 25 was a
// defend against one zombie in a one-wide passage, no blow in 5.5 s. Run 56 was a shield fight against two zombies, 9.4 s without a
// blow. Only the server's recordings showed it: in run 25 the look stayed on the ceiling, where the pillar's cap dig went on; in run
// 56 a second zombie stood between the bot and the one fought. Only the bot's own hurts reached the trace.
//
// A spell is kept for each target, from its first swing or held hit until STRIKE_QUIET_MS pass without either. It writes two kinds
// of line:
// - "held": once a run of held hits reaches HELD_SAY_MS. It says what the look the server has met instead, so a death inside the run
//   still leaves its cause in the trace.
// - "spell": at the spell's end (also at a death). It says the swings, the blows that went to the one in front (28a2), the hits held
//   and why, and the longest run held.
// These lines go to the trace only; the model reads none of them.
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";

/** A spell ends after this long with no swing and no held hit at its target. */
export const STRIKE_QUIET_MS = 3000;
/** A run of held hits this long is said at once (a death may end it). */
export const HELD_SAY_MS = 2000;

/** Why the gate held a hit: the look the server has was not on the box (`off`), or not settled yet (`unsettled`). */
export type HeldKind = "off" | "unsettled";

interface Spell {
  target: string;
  start: number;
  last: number;
  swings: number;
  /** Blows that went to another than the target (28a2's one in front), by name. */
  onto: Record<string, number>;
  held: { off: number; unsettled: number };
  /** The run of held hits going on: its start, whether it was said, its last words. */
  runStart: number | null;
  runSaid: boolean;
  runWhy: string;
  longestHeldMs: number;
  longestWhy: string;
}

interface LogState {
  spells: Map<number, Spell>;
  timer: ReturnType<typeof setInterval> | null;
}

const states = new WeakMap<Bot, LogState>();

export function nameOf(e: { id: number; name?: string; username?: string; type?: string } | null | undefined): string {
  if (!e) return "?";
  const n = e.type === "player" ? (e.username ?? "player") : (e.name ?? "?");
  return `${n} #${e.id}`;
}

function emit(bot: Bot, data: Record<string, unknown>): void {
  (bot as unknown as { emit(event: string, data: unknown): void }).emit("strike", data);
}

function stateOf(bot: Bot): LogState {
  let s = states.get(bot);
  if (!s) {
    const state: LogState = { spells: new Map(), timer: null };
    s = state;
    states.set(bot, state);
    // A death or a lost connection ends every spell at once: the lines are written before the next life's.
    const flush = (): void => closeAll(bot, state, Date.now(), true);
    bot.on("death", flush);
    bot.on("end", flush);
  }
  return s;
}

function endRun(spell: Spell, now: number): void {
  if (spell.runStart === null) return;
  const ms = now - spell.runStart;
  if (ms > spell.longestHeldMs) {
    spell.longestHeldMs = ms;
    spell.longestWhy = spell.runWhy;
  }
  spell.runStart = null;
  spell.runSaid = false;
}

function close(bot: Bot, id: number, spell: Spell, now: number, ended: boolean): void {
  endRun(spell, Math.min(now, spell.last + 50));
  const data: Record<string, unknown> = {
    what: "spell",
    target: spell.target,
    ms: spell.last - spell.start,
    swings: spell.swings,
    held: { ...spell.held }
  };
  if (Object.keys(spell.onto).length > 0) data.onto = { ...spell.onto };
  if (spell.longestHeldMs > 0) {
    data.longestHeldMs = spell.longestHeldMs;
    data.why = spell.longestWhy;
  }
  if (ended) data.ended = "death or disconnect";
  emit(bot, data);
  void id;
}

function closeAll(bot: Bot, s: LogState, now: number, ended: boolean): void {
  for (const [id, spell] of s.spells) close(bot, id, spell, now, ended);
  s.spells.clear();
  stopTimer(s);
}

function stopTimer(s: LogState): void {
  if (s.timer) clearInterval(s.timer);
  s.timer = null;
}

function tick(bot: Bot, s: LogState): void {
  const now = Date.now();
  for (const [id, spell] of s.spells) {
    if (now - spell.last >= STRIKE_QUIET_MS) {
      close(bot, id, spell, now, false);
      s.spells.delete(id);
    }
  }
  if (s.spells.size === 0) stopTimer(s);
}

function spellOf(bot: Bot, target: Entity, now: number): Spell {
  const s = stateOf(bot);
  let spell = s.spells.get(target.id);
  if (!spell) {
    spell = { target: nameOf(target), start: now, last: now, swings: 0, onto: {}, held: { off: 0, unsettled: 0 }, runStart: null, runSaid: false, runWhy: "", longestHeldMs: 0, longestWhy: "" };
    s.spells.set(target.id, spell);
  }
  if (!s.timer) {
    s.timer = setInterval(() => tick(bot, s), 500);
    (s.timer as { unref?: () => void }).unref?.();
  }
  return spell;
}

/** strike1: a blow sent at `target` (vanilla.ts's hit, after nm1's and 28a2's rule): `struck` the one its packet names. */
export function noteSwing(bot: Bot, target: Entity, struck: Entity, now = Date.now()): void {
  const spell = spellOf(bot, target, now);
  endRun(spell, now);
  spell.last = now;
  spell.swings += 1;
  if (struck.id !== target.id) {
    const k = nameOf(struck);
    spell.onto[k] = (spell.onto[k] ?? 0) + 1;
  }
}

/** strike1: a hit at `target` held by the gate (fightLook.ts hitAllowed); `why` read only when a line is written. */
export function noteHeld(bot: Bot, target: Entity, kind: HeldKind, why: () => string, now = Date.now()): void {
  const spell = spellOf(bot, target, now);
  spell.last = now;
  spell.held[kind] += 1;
  if (spell.runStart === null) {
    spell.runStart = now;
    spell.runWhy = why();
  }
  if (!spell.runSaid && now - spell.runStart >= HELD_SAY_MS) {
    spell.runSaid = true;
    spell.runWhy = why();
    emit(bot, { what: "held", target: spell.target, heldMs: now - spell.runStart, swings: spell.swings, held: { ...spell.held }, why: spell.runWhy });
  }
}
