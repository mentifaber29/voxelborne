/* stats1: what the Runs tab's parts share: the milestones' colours (the
   data-viz reference's dark steps in their fixed order, the usage tab's
   palette, validated against --panel: every adjacent pair clears the CVD and
   normal-vision floors), and the words and numbers as the tab writes them. */
import { DEATH_KINDS, type Milestone } from "../../../../../src/stats/types";

/** Each milestone's hue, in MILESTONES' order: gear blue, Nether orange, fortress teal, rods amber, pearls pink, End violet, dragon green. */
export const MILESTONE_VAR: Readonly<Record<Milestone, string>> = {
  gear: "var(--viz-1)",
  nether: "var(--viz-2)",
  fortress: "var(--viz-3)",
  rods: "var(--viz-4)",
  pearls: "var(--viz-5)",
  end: "var(--viz-6)",
  dragon: "var(--viz-7)"
};

export const pct = (share: number | null | undefined): string => (share === null || share === undefined ? "–" : `${Math.round(share * 100)}%`);

export const mins = (m: number | null | undefined): string => (m === null || m === undefined ? "–" : `${m} min`);

/** "zombie_villager" as words. */
export const words = (key: string | null | undefined): string => (key ? key.replace(/_/g, " ") : "unknown");

/** A death's group as said: a mob by its name ("Drowned", "Zombie villager"), a kind in small letters ("drowning", "lava"). */
export function deathGroup(label: string): string {
  if ((DEATH_KINDS as readonly string[]).includes(label)) return label;
  const w = words(label);
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export function dimensionName(d: string | null | undefined): string {
  if (!d) return "unknown";
  if (d.includes("nether")) return "Nether";
  if (d.includes("end")) return "End";
  if (d.includes("overworld")) return "Overworld";
  return d;
}

export const runName = (r: { label: string | null; id: string }): string => r.label ?? r.id;

/** A run's start as the owner reads it: "23 Nov hh:mm". */
export function startOf(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" })} ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
}

export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

export type SortValue = string | number | boolean | null | undefined;

/** Rows sorted by a value, blanks always last. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => SortValue, desc: boolean): T[] {
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    const blankA = va === null || va === undefined || va === "";
    const blankB = vb === null || vb === undefined || vb === "";
    if (blankA || blankB) return blankA === blankB ? 0 : blankA ? 1 : -1;
    const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
    return desc ? -cmp : cmp;
  });
}
