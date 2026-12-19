// The observation's VILLAGE line (6h): a village the body's watcher saw (src/body/villageWatch.ts), kept
// by memory as a place, named once in the observation that follows, as the WOOD and FORTRESS lines name
// what matters at the moment. The owner's word of 6h: a village found on the way is where arrows are traded; 11k (the
// owner's word of 2026-11-26): no arrows are traded for the End any more (it needs no count of them), so the line says
// where the village is and what was seen there, and no longer what a fletcher sells.
import type { Vec3Like } from "../core/worldState";
import type { Place } from "./memory/store";

/** The line for the villages not named yet (the newest first, two at most); marks them named. Empty when none. */
export function villageLine(places: readonly Place[], here: { position: Vec3Like; dimension: string }, named: Set<string>): string {
  const fresh = places.filter((p) => p.kind === "village" && p.dimension === here.dimension && !named.has(p.name)).slice(-2).reverse();
  if (fresh.length === 0) return "";
  for (const p of fresh) named.add(p.name);
  const lines = fresh.map((p) => {
    const d = Math.round(Math.hypot(p.position.x - here.position.x, p.position.z - here.position.z));
    const seen = p.note ? `: ${p.note.replace(/^seen: /, "")}` : "";
    return `VILLAGE at (${p.position.x}, ${p.position.y}, ${p.position.z}), ${d} blocks off (remembered)${seen}.`;
  });
  return lines.join(" ");
}
