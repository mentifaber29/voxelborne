import type { PlotStatus } from "./types";

/* Unchanged from app.js, and deliberately so: styles.css owns the status
   colours and the map canvas reads the same variables, so a swatch and a
   rectangle cannot drift apart. A hard-coded copy here would be that drift. */
export function statusColour(status: PlotStatus | string): string {
  const styles = getComputedStyle(document.documentElement);
  return styles.getPropertyValue(`--s-${status}`).trim() || "#888";
}
