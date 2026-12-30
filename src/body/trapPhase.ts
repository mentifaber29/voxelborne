// Round mode3 (docs/phases/mode3.md): the sand trap's phase, read by the reflexes, as the blaze cage's is (cagePhase.ts).
// While mc.buryWarden (sandTrap.ts) calls a warden, walls it in and holds it buried, the body's own answers to the deep
// dark would undo the skill: 16f's leave at a shrieker's warning walks the bot out of the reach of the shrieker it is
// calling with, 16f's quiet way and 15i's flight take it from the warden it is to wall in, 16k's flight from the boom
// takes it where the skill goes anyway, and a chore that begins there is heard. So under the phase the reflex tick ends
// after what saves the bot's life whatever it does (lava, fire, air, its head in a wall, a fall): the skill has the body.
// The phases: "call" (on the shrieker), "build" (the ring and the sand), "buried" (the hold), "fetch" (the dead warden's
// catalyst picked up, by the shrieker that warned four times: the first measure of three in a row lost its catalyst to
// 16f's leave there, which cut the call with the warden dead).
// Set and cleared by the skill only. Between two calls the phase stays while a warden is buried in the trap, the bot is
// near it and its time is not over (the model's program can end before the warden is dead; it calls again): else the
// reflexes' quiet way would take the bot out of the warden's smell, and a buried warden nobody is near goes back into the
// ground (measured: 67 s after the sand).
// Knob trapPhaseKnobs.standBack (MODE3_PHASE=off: the reflexes as ever, the line).
// mode5 (docs/phases/mode5.md): "away", the skill's own retreat after a try that failed with the warden out (sandTrap.ts
// leaveWarden): the quiet way and the wait out of its smell are the skill's, so no reaction cuts the call before its
// words are said. The skill ends the phase itself the moment the warden attacks: the flight is the body's.
// mode6 (docs/phases/mode6.md): "ready", the ground readied with carpets before the call (sandTrap.ts readyGround): a
// warning then is the call's beginning, not a reason to leave.
import type { Bot } from "mineflayer";

export type TrapPhaseName = "ready" | "call" | "build" | "buried" | "fetch" | "away";

export interface TrapPhase {
  phase: TrapPhaseName;
  /** The warden's cell once it is known. */
  cell: { x: number; y: number; z: number } | null;
  since: number;
  /** A call of the skill runs now. */
  running: boolean;
}

export const trapPhaseKnobs = { standBack: (process.env.MODE3_PHASE ?? "on").trim().toLowerCase() !== "off" };

/** Between calls a buried warden's trap keeps the phase this long at the most, and only with the bot this near its cell. */
export const LEFT_MS = 360_000;
export const LEFT_WITHIN = 40;
/** A warden this near the cell's middle is the trap's. */
export const TRAP_WARDEN_WITHIN = 1.5;

const phases = new WeakMap<Bot, TrapPhase>();

export function setTrapPhase(bot: Bot, phase: TrapPhaseName | null, cell: TrapPhase["cell"] = null): void {
  if (!phase) {
    phases.delete(bot);
    return;
  }
  const was = phases.get(bot);
  phases.set(bot, { phase, cell: cell ?? was?.cell ?? null, since: was?.phase === phase ? was.since : Date.now(), running: true });
}

/** The skill's call is over: a buried warden's trap keeps its phase (see the header), any other ends. */
export function endTrapCall(bot: Bot): void {
  const p = phases.get(bot);
  if (!p) return;
  if (p.phase !== "buried") phases.delete(bot);
  else p.running = false;
}

export interface LeftRead {
  phase: TrapPhase;
  now: number;
  /** The bot's distance from the cell, and whether a warden stands in it. */
  off: number;
  wardenIn: boolean;
}

/** Whether a phase left by a call that is over still holds (pure): a buried warden in its cell, the bot near, the time not over. */
export function leftHolds(r: LeftRead): boolean {
  if (r.phase.running) return true;
  return r.phase.phase === "buried" && r.wardenIn && r.off <= LEFT_WITHIN && r.now - r.phase.since <= LEFT_MS;
}

export function trapPhase(bot: Bot, now = Date.now()): TrapPhase | null {
  const p = phases.get(bot);
  if (!p) return null;
  if (p.running) return p;
  const cell = p.cell;
  const here = bot.entity?.position;
  const mid = cell ? { x: cell.x + 0.5, y: cell.y, z: cell.z + 0.5 } : null;
  const off = mid && here ? Math.hypot(here.x - mid.x, here.y - mid.y, here.z - mid.z) : Infinity;
  const wardenIn = !!mid && Object.values(bot.entities).some((e) => e.name === "warden" && e.isValid && !!e.position && Math.hypot(e.position.x - mid.x, e.position.z - mid.z) <= TRAP_WARDEN_WITHIN);
  if (leftHolds({ phase: p, now, off, wardenIn })) return p;
  phases.delete(bot);
  return null;
}
