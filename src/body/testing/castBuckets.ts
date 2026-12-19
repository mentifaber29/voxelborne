// Round 12a: the buckets a cast's server test gives. By default the owner's one-bucket kit (2026-11-27: one water bucket
// does the whole cast); CAST_KIT=line gives each test its own kit as the line had it (a water bucket and one or two
// empty buckets), for the A/B against the line and to show that a second bucket still does.
import type { Bot } from "mineflayer";

/** CAST_KIT=line: the line's own buckets. */
export const LINE_KIT = process.env.CAST_KIT === "line";

/** The buckets to give: `line` (the test's own, as the line had it) with CAST_KIT=line, else `one` (a water bucket). */
export function castBucketGives(line: Array<[string, number]>, one: Array<[string, number]> = [["water_bucket", 1]]): Array<[string, number]> {
  return LINE_KIT ? line : one;
}

/** The buckets carried, by kind, for the test's diagnostic: whether the water came back up at the end, and what is left. */
export function bucketsLeft(bot: Bot): string {
  const n = (name: string): number => bot.inventory.items().filter((i) => i.name === name).reduce((s, i) => s + i.count, 0);
  return `buckets left: water ${n("water_bucket")}, empty ${n("bucket")}, lava ${n("lava_bucket")} (kit ${LINE_KIT ? "line" : "one bucket"})`;
}
