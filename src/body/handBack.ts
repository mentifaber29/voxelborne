// Reflexes handing one target back and forth (phase 5j): a reaction that gave up on a mob was started
// again on it at once, by itself or another reflex, dozens of times (n2: defend and fight_close on a
// blaze out of the sword's reach, "out of reach after 0 hits", health 20 to 0; before, take_cover and
// out_of_fire in turn in the fireballs' fire). A reaction that ended with its target still alive is
// not started on that target again, by any reflex, more than HAND_BACKS times in HAND_BACK_WINDOW_MS,
// unless something changed since the last one ended: the target hit the bot, or it came into the
// sword's reach.

export const HAND_BACK_WINDOW_MS = 10000;
/** Reactions on one target that may end within the window before the next is held back: three, two hand-backs. */
export const HAND_BACKS = 3;

interface Ended {
  at: number;
  name: string;
  inReach: boolean;
}

export class HandBacks {
  private readonly ends = new Map<number, Ended[]>();

  /** A reaction on `target` ended at `at`, the target alive; `inReach`: in the sword's reach then. */
  ended(target: number, name: string, at: number, inReach: boolean): void {
    const list = (this.ends.get(target) ?? []).filter((e) => at - e.at <= HAND_BACK_WINDOW_MS);
    list.push({ at, name, inReach });
    this.ends.set(target, list);
    if (this.ends.size > 64) for (const [id, l] of this.ends) if (l.every((e) => at - e.at > HAND_BACK_WINDOW_MS)) this.ends.delete(id);
  }

  /**
   * Whether a reaction may start on `target` at `now`. `hitAt`: when the target last hit the bot (0
   * if never); `inReach`: whether it is in the sword's reach now.
   */
  mayStart(target: number, now: number, hitAt: number, inReach: boolean): boolean {
    const recent = (this.ends.get(target) ?? []).filter((e) => now - e.at <= HAND_BACK_WINDOW_MS);
    if (recent.length < HAND_BACKS) return true;
    const last = recent[recent.length - 1];
    return hitAt > last.at || (inReach && !last.inReach);
  }

  /** The reactions that ended on `target` within the window before `now`, for the event text. */
  recent(target: number, now: number): string[] {
    return (this.ends.get(target) ?? []).filter((e) => now - e.at <= HAND_BACK_WINDOW_MS).map((e) => e.name);
  }
}
