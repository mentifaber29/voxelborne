// 22c (docs/phases/22c.md; portalPocket.ts, pocketKnobs.way): the walk out of an arrival portal ringed by lava falls, by the keys.
// z22c came out of its portal with a fall down each face of the portal's west column; the cells in front of its own column took
// no lava (each fall's landing ran off west, to its nearest drop), but they stood beside the falls, and the pathfinder steps
// beside no running lava at the body's height (nav.ts, 6d): "no move from here", the portal's cells shut while the way back was
// held (13h). A player walks out there, at the cell's middle, past the fall. The way is portalPocket.ts's pocketWay (cells no
// lava runs into on its next flow, to the first with no running lava round it); each cell walked to at its middle and at rest
// (fireWayOut.ts walkToCell, precise), the cell read again before each step; the idle chores held off meanwhile (holds.ts).
import { Vec3 } from "vec3";
import type { ActionContext } from "./context";
import { walkToCell } from "./fireWayOut";
import { holdIdle } from "./holds";
import { stopNavigation } from "./nav";
import { pocketStand, pocketWay } from "./portalPocket";

const STEP_MS = 3000;
const fmt = (p: Vec3): string => `(${p.x}, ${p.y}, ${p.z})`;

function tell(ctx: ActionContext, data: Record<string, unknown>): void {
  try {
    (ctx.bot as unknown as { emit(event: string, data: unknown): void }).emit("pocket_way", data);
  } catch {
    // the trace's trouble only
  }
}

/**
 * Out of the portal on foot past the lava (22c): the words for the arrival's line, or null when no way was found (nothing done).
 * Ends at the way's last cell, or where a step did not take (said).
 */
export async function walkOutOfPocket(ctx: ActionContext): Promise<string | null> {
  const { bot } = ctx;
  const lookup = (p: Vec3) => bot.blockAt(p);
  const dimension = String(bot.game?.dimension ?? "");
  const p = bot.entity.position;
  const from = new Vec3(Math.floor(p.x), Math.floor(p.y + 0.2), Math.floor(p.z));
  const way = pocketWay(lookup, from, dimension);
  tell(ctx, { from: fmt(from), way: way ? way.map(fmt) : null });
  if (!way) return null;
  stopNavigation(bot);
  holdIdle(bot, "portal_pocket", true);
  try {
    // The middle of the cell it stands in first (the trip leaves it anywhere in the portal), then each cell of the way.
    for (const cell of [from, ...way]) {
      if (!cell.equals(from) && !pocketStand(lookup, cell, dimension)) {
        tell(ctx, { stopped: fmt(cell), why: "lava in it or coming into it now" });
        return `the walk out of the portal past the lava stopped before ${fmt(cell)}: lava comes into it now`;
      }
      const r = await walkToCell(ctx, cell, { ms: STEP_MS, sprint: false, precise: true, done: (atCell) => atCell });
      if (r !== "done") {
        tell(ctx, { stopped: fmt(cell), why: r });
        return `the walk out of the portal past the lava did not get to ${fmt(cell)} (${r})`;
      }
    }
    const end = way[way.length - 1];
    tell(ctx, { out: fmt(end) });
    return `walked out of the portal past the lava to ${fmt(end)}`;
  } finally {
    holdIdle(bot, "portal_pocket", false);
  }
}
