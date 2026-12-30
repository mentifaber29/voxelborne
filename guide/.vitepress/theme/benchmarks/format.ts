// How the Benchmarks pages write a figure. An unknown one is a dash, never a zero.
export const NONE = "–";

export const percent = (share: number | null | undefined): string => (share === null || share === undefined ? NONE : `${Math.round(share * 100)}%`);

/** 162.8 as "2 h 43 min", 180 as "3 h". */
export function duration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return NONE;
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  if (hours === 0) return `${whole} min`;
  return whole % 60 === 0 ? `${hours} h` : `${hours} h ${String(whole % 60).padStart(2, "0")} min`;
}

export const dollars = (amount: number | null | undefined): string => (amount === null || amount === undefined ? NONE : `$${amount.toFixed(2)}`);

export const count = (n: number | null | undefined): string => (n === null || n === undefined ? NONE : Math.round(n).toLocaleString("en-US"));

export function tokens(n: number | null | undefined): string {
  if (n === null || n === undefined) return NONE;
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n);
}

/** "zombie_villager" as "zombie villager". */
export const words = (name: string): string => name.replace(/_/g, " ");

/** The effort as a remark behind a model's name; nothing when the model's own default played. */
export const effort = (name: string | null): string => (name && name !== "model default" ? `, ${name} effort` : "");

/** What stands in a table's row or a heading for one of `n`: "1 run", "3 runs". */
export const plural = (n: number, one: string): string => `${count(n)} ${one}${n === 1 ? "" : "s"}`;

/** Where a series stands: the search for a fast run has a page of its own. `at`: a run's row in it. */
export const seriesLink = (s: { id: string; aim: string }, at = s.id): string => `/benchmarks/${s.aim === "fast" ? "fast-runs" : "whole-runs"}.html#${at}`;
