// Round 25b, part two (docs/phases/25b.md): a fight on a magma floor goes on. The owner's word of 2026-12-10 about z25e
// (translated): "look at why the bot could be hit 5 times only because it had to get off the magma, and did not defend itself,
// and why the way then led into lava. Magma is in itself a normal block when one stands or walks on it, only with the
// peculiarity that one takes damage briefly." The game's facts: a magma block hurts whoever stands on it every half second
// (hot_floor 1, 0.4 through full iron), and never a sneaking player.
//
// z25e (snap-dfcd9f95, 209.3 min, the Nether): the defend against a medium magma cube (one blow of the iron sword) took the bot
// down onto a magma floor, where the magma cut it after 0.9 s ("stopped: standing on magma"; reflexes.ts cuts what runs on
// magma within 1.5 s of a hurt, the flights and the cube fight aside); off_magma began, a reaction nothing cuts and that keeps
// the shield down, and its walk toward its cell took 5 blows of the cube in 3 s, the fifth push into a lava hole beside the way.
// So, behind magmaFightKnobs (on; off: the line):
// - fightOn: the magma's cut spares the defend as it spares the cube fight (5x); off_magma does not begin while a fight is at
//   hand on the magma (a mob that struck the bot within STRUCK_MS and that the defend or the cube fight takes, or a medium or big
//   cube near enough for the cube fight: fightAtHand), and gives way when one comes while it walks. The fight's own rules keep
//   it off the lava (17h's stand and shield toward a cube by the lava, the lava guard under every walk). Held back so for
//   FIGHT_WAIT_MS at most from the first tick a fight is at hand (magmaFightHold): where no fight begins in that time (another
//   rule of the fights holds it back), off_magma goes as before, so the bot never stands on the magma with neither.
//   Not at low health (the review's red, magmaWalls12y rep 6: after flee_group found no way out, off_magma cut twice for a
//   medium cube at hand, "flee: health 4/20" 0.6 s after the second cut, dead): the owner's heal before fight (21b, 22e), so
//   at or under the fights' own mark (reflexes.ts fleeAt, the one the low-health flight and the cut of a fight under way read)
//   no fight holds off_magma back and the magma cuts the defend as before (the line's off_magma, the flight's rules next).
// - sneak: while the defend or the cube fight holds the body on a magma floor, the bot sneaks whenever it stands still (no
//   burn), not while it steps or jumps (a sneak's step is a third of a walk's).
import type { Bot } from "mineflayer";
import { BIG_CUBE } from "./cubeFight";
import { onMagmaNow } from "./magmaSneak";

/** 25b: the fight on the magma first (the cut, off_magma's start and its walk) and the sneak while a fight stands on magma. */
export const magmaFightKnobs = { fightOn: true, sneak: true };

/** The reactions that are fights in melee, the ones a magma floor no longer cuts or gives the sneak to. */
export const MAGMA_FIGHTS: ReadonlySet<string> = new Set(["defend", "fight_cubes"]);

/** A mob's blow this recent makes a fight at hand (the defend's own `attacker` window). */
export const STRUCK_MS = 3000;

/** How long off_magma waits for the fight at hand to begin (six reflex ticks). */
export const FIGHT_WAIT_MS = 1500;
/** A wait last looked at longer ago than this is over (the bot off the magma, unhurt, or a fight between): the next is new. */
export const FIGHT_WAIT_GAP_MS = 1000;

/** The wait for a fight at hand on the magma: since when (0 for none) and when it was last looked at. */
export interface FightWait {
  since: number;
  seen: number;
}

/**
 * 25b (pure): off_magma held back for a fight at hand on the magma: from the first look that finds one at hand FIGHT_WAIT_MS for
 * the fight to begin. The wait as it stands after this look and whether off_magma is held back now.
 */
export function magmaFightHold(atHand: boolean, wait: FightWait, now: number): FightWait & { held: boolean } {
  if (!atHand) return { since: 0, seen: 0, held: false };
  const since = wait.since > 0 && now - wait.seen <= FIGHT_WAIT_GAP_MS ? wait.since : now;
  return { since, seen: now, held: now - since < FIGHT_WAIT_MS };
}

/**
 * 25b: whether the magma's cut spares the reaction under way (the cube fight is spared by 5x already). Pure. Not at `low` health
 * (at or under reflexes.ts fleeAt: no fight is fought there, heal before fight).
 */
export function magmaCutSpares(name: string | undefined, low: boolean, knob = magmaFightKnobs.fightOn): boolean {
  return knob && !low && name === "defend";
}

/** What the reflexes know at a tick, for fightAtHand. */
export interface MagmaFightView {
  /** A weapon chosen (the cube fight's and the defend's own condition). */
  armed: boolean;
  /** The program's own fight under way (no reflex fight then). */
  fighting: boolean;
  /** Walled in all round (no reflex fight there). */
  sealed: boolean;
  /** Health at or under the fights' own mark (reflexes.ts fleeAt): the fight reflexes fight no fight then (21b, 22e). */
  low: boolean;
  /** The mob whose blow came last, if within STRUCK_MS, within the defend's range and one it fights; else null. */
  struck: { name: string; distance: number; msAgo: number } | null;
  /** The magma cubes the bot knows of with their size (2 medium, 4 big) and the reach the cube fight starts at. */
  cubes: ReadonlyArray<{ size: number; distance: number; reach: number }>;
}

/** 25b: the fight at hand on the magma, in words, or null (pure). */
export function fightAtHand(v: MagmaFightView): string | null {
  if (!v.armed || v.fighting || v.sealed || v.low) return null;
  if (v.struck && v.struck.msAgo < STRUCK_MS) return `${v.struck.name} ${v.struck.distance.toFixed(1)} blocks away struck the bot`;
  const cube = v.cubes.filter((c) => c.size >= 2 && c.distance <= c.reach).sort((a, b) => a.distance - b.distance)[0];
  if (cube) return `a ${cube.size >= BIG_CUBE ? "big" : "medium"} magma cube ${cube.distance.toFixed(1)} blocks away`;
  return null;
}

/** 25b: whether a fight on the magma sneaks now: on the magma floor and standing (no step or jump pressed). Pure. */
export function sneakFits(onMagma: boolean, moving: boolean): boolean {
  return onMagma && !moving;
}

const holds = new WeakMap<Bot, { tick: () => void; ours: boolean }>();

/**
 * 25b: the sneak of a fight on the magma held from now on (each physics tick: sneakFits), until the release; the release lets the
 * sneak go if this set it. One hold a bot; a second call while one is held does nothing.
 */
export function holdFightSneak(bot: Bot): void {
  if (holds.has(bot)) return;
  const h = {
    ours: false,
    tick: (): void => {
      if (!bot.entity) return;
      const moving = (["forward", "back", "left", "right", "jump"] as const).some((c) => bot.getControlState(c));
      if (sneakFits(onMagmaNow(bot), moving)) {
        if (!bot.getControlState("sneak")) {
          bot.setControlState("sneak", true);
          h.ours = true;
        }
      } else if (h.ours) {
        bot.setControlState("sneak", false);
        h.ours = false;
      }
    }
  };
  holds.set(bot, h);
  bot.on("physicsTick", h.tick);
}

/** 25b: the fight's sneak let go (the sneak released if the hold set it). */
export function releaseFightSneak(bot: Bot): void {
  const h = holds.get(bot);
  if (!h) return;
  holds.delete(bot);
  bot.removeListener("physicsTick", h.tick);
  if (h.ours) bot.setControlState("sneak", false);
}

/** 25b: whether a fight's sneak is held (for the tests). */
export function fightSneakHeld(bot: Bot): boolean {
  return holds.has(bot);
}
