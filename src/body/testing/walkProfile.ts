// Where a walk's time goes (5p, moved here in 5q to be shared by the search's server tests).
import type { Arena } from "./arena";

/** The longest the event loop was held while `run` ran (a 50 ms timer's lateness). */
export async function holdWhile<T>(run: () => Promise<T>): Promise<{ value: T; worstMs: number }> {
  let worstMs = 0;
  let last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    worstMs = Math.max(worstMs, now - last - 50);
    last = now;
  }, 50);
  try {
    return { value: await run(), worstMs };
  } finally {
    clearInterval(timer);
  }
}

type Plan = { status: string; time: number; visitedNodes: number; path: unknown[] };
type Planner = { getPathFromTo: (...a: unknown[]) => Generator<{ result: Plan }> };

/**
 * Where a walk's time goes (5p, the slow walks): sampled every 100 ms, each sample's time given to
 * what the body did then. "whole plan": stagedGoto's plan of the whole way (the bot stands); "plan":
 * the plugin's own plan of a stage still being made over ticks; "dig", "place"; "move": a path being
 * followed; "stand": a goal set and nothing of these; "free": no goal (between stages, the look
 * round). With the plans' counts and times, the plugin's path resets by reason, the metres moved,
 * the blocks dug (by kind, and the digs the vanilla rule refused) and placed. `cut()` closes the
 * current bucket and returns its line. 5p's finding with it is in docs/phases/5p.md, section 5.
 */
export function walkProfile(bot: Arena["bot"]): { cut: () => string; stop: () => void } {
  const pf = bot.pathfinder as unknown as Planner;
  const original = pf.getPathFromTo;
  let wholeActive = 0;
  let wholePlans: string[] = [];
  pf.getPathFromTo = function* (this: unknown, ...a: unknown[]) {
    const gen = original.apply(this, a);
    const t0 = performance.now();
    let calls = 0;
    // Only stagedGoto asks a second slice (the plugin's own plans take the first and go on by
    // their context); the count goes down before the last result is handed over, since nobody asks
    // the generator again after it.
    let active = false;
    const done = (): void => {
      if (active) wholeActive--;
      active = false;
    };
    try {
      for (;;) {
        calls++;
        if (calls === 2) {
          wholeActive++;
          active = true;
        }
        const step = gen.next();
        if (step.done) return;
        const r = step.value.result;
        if (r.status !== "partial") {
          if (calls >= 2) wholePlans.push(`${r.status} ${((performance.now() - t0) / 1000).toFixed(1)} s ${r.visitedNodes} nodes ${r.path.length} moves`);
          done();
        }
        yield step.value;
        if (r.status !== "partial") return;
      }
    } finally {
      done();
    }
  };
  let bucket: Record<string, number> = {};
  let moved = 0;
  let plugin = { plans: 0, ms: 0, worst: 0 };
  let resets: Record<string, number> = {};
  let stages = 0;
  let lastPartial = false;
  const onPath = (...a: unknown[]): void => {
    const r = a[0] as Plan;
    lastPartial = r.status === "partial";
    if (!lastPartial) {
      plugin.plans++;
      plugin.ms += r.time;
      plugin.worst = Math.max(plugin.worst, r.time);
    }
  };
  const onReset = (...a: unknown[]): void => {
    const why = String(a[0]);
    resets[why] = (resets[why] ?? 0) + 1;
  };
  const onStage = (...a: unknown[]): void => {
    if (String(a[0]).startsWith("stage to")) stages++;
  };
  // Digs counted as they end well (not by "diggingCompleted": the plugin removes every listener of
  // that event when a path is reset while it digs), by the block's kind; refusals by their reason,
  // the first of each as it was with where the feet were (which block hid which); placements timed.
  let digs = 0;
  const raw = bot as unknown as { dig: (...a: unknown[]) => Promise<void> };
  const dig = raw.dig;
  const refusals: Record<string, number> = {};
  const dugBy: Record<string, { n: number; ms: number }> = {};
  let firstRefusals: string[] = [];
  raw.dig = (...a: unknown[]) => {
    const target = a[0] as { name?: string } | undefined;
    const t = performance.now();
    return dig.apply(bot, a).then(
      (v) => {
        digs++;
        const d = (dugBy[target?.name ?? "?"] ??= { n: 0, ms: 0 });
        d.n++;
        d.ms += performance.now() - t;
        return v;
      },
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        const why = message.replace(/-?\d+/g, "#").slice(0, 140);
        if (!refusals[why]) {
          const f = bot.entity.position;
          firstRefusals.push(`${message.slice(0, 160)} [feet ${f.x.toFixed(1)},${f.y.toFixed(1)},${f.z.toFixed(1)}]`);
        }
        refusals[why] = (refusals[why] ?? 0) + 1;
        throw error;
      }
    );
  };
  const rawPlace = bot as unknown as { placeBlock: (reference: unknown, face: unknown) => Promise<void> };
  const place = rawPlace.placeBlock;
  const placed = { ok: 0, okMs: 0, failed: {} as Record<string, { n: number; ms: number }> };
  rawPlace.placeBlock = (reference, face) => {
    const t = performance.now();
    return place.call(bot, reference, face).then(
      (v) => {
        placed.ok++;
        placed.okMs += performance.now() - t;
        return v;
      },
      (error: unknown) => {
        const why = (error instanceof Error ? error.message : String(error)).replace(/-?\d+(\.\d+)?/g, "#").slice(0, 110);
        const f = (placed.failed[why] ??= { n: 0, ms: 0 });
        f.n++;
        f.ms += performance.now() - t;
        throw error;
      }
    );
  };
  bot.on("path_update" as never, onPath as never);
  bot.on("path_reset" as never, onReset as never);
  bot.on("staged_walk" as never, onStage as never);
  let last = performance.now();
  let lastPos = bot.entity.position.clone();
  const sampler = setInterval(() => {
    const now = performance.now();
    const dt = now - last;
    last = now;
    const p = bot.entity.position;
    const step = Math.hypot(p.x - lastPos.x, p.z - lastPos.z);
    lastPos = p.clone();
    const state = wholeActive > 0 ? "whole plan" : bot.pathfinder.isMining() ? "dig" : bot.pathfinder.isBuilding() ? "place" : bot.pathfinder.isMoving() ? (lastPartial ? "plan" : "move") : bot.pathfinder.goal ? (lastPartial ? "plan" : "stand") : "free";
    bucket[state] = (bucket[state] ?? 0) + dt;
    if (state === "move" || state === "plan") moved += step < 12 ? step : 0;
  }, 100);
  const cut = (): string => {
    const total = Object.values(bucket).reduce((s, v) => s + v, 0);
    const parts = Object.entries(bucket)
      .sort((x, y) => y[1] - x[1])
      .map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`)
      .join(", ");
    const moveS = ((bucket.move ?? 0) + (bucket.plan ?? 0)) / 1000;
    const out = `      [${(total / 1000).toFixed(1)} s: ${parts}; ${moved.toFixed(0)} moved, ${moveS > 0 ? (moved / moveS).toFixed(1) : "-"} a second moving; whole plans: ${wholePlans.join(" | ") || "none"}; stages ${stages}; dug ${digs}${digs ? ` [${Object.entries(dugBy).sort((x, y) => y[1].ms - x[1].ms).slice(0, 4).map(([k, v]) => `${k} ${v.n} in ${(v.ms / 1000).toFixed(1)} s`).join(", ")}]` : ""}${Object.keys(refusals).length ? ` (refused: ${Object.entries(refusals).map(([k, v]) => `${v}x ${k}`).join(" / ")})` : ""}; placed ${placed.ok} in ${(placed.okMs / 1000).toFixed(1)} s${Object.keys(placed.failed).length ? ` (failed: ${Object.entries(placed.failed).map(([k, v]) => `${v.n}x in ${(v.ms / 1000).toFixed(1)} s ${k}`).join(" / ")})` : ""}; plugin plans ${plugin.plans} (${(plugin.ms / 1000).toFixed(1)} s, worst ${(plugin.worst / 1000).toFixed(1)})${firstRefusals.length ? `; first refusals: ${firstRefusals.join(" | ")}` : ""}; resets ${Object.entries(resets).map(([k, v]) => `${k} ${v}`).join(", ") || "none"}]`;
    bucket = {};
    moved = 0;
    plugin = { plans: 0, ms: 0, worst: 0 };
    resets = {};
    stages = 0;
    digs = 0;
    for (const k of Object.keys(refusals)) delete refusals[k];
    for (const k of Object.keys(dugBy)) delete dugBy[k];
    firstRefusals = [];
    placed.ok = 0;
    placed.okMs = 0;
    placed.failed = {};
    wholePlans = [];
    return out;
  };
  const stop = (): void => {
    clearInterval(sampler);
    pf.getPathFromTo = original;
    bot.removeListener("path_update" as never, onPath as never);
    bot.removeListener("path_reset" as never, onReset as never);
    bot.removeListener("staged_walk" as never, onStage as never);
    raw.dig = dig;
    rawPlace.placeBlock = place;
  };
  return { cut, stop };
}
