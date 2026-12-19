import { formatTokens } from "../lib/format";
import type { UsageView, Vec3 } from "./types";

export { formatTokens };

export function formatDollars(value: number | null | undefined): string {
  if (value === null || value === undefined) return "–";
  if (value === 0) return "$0";
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

export function formatWhole(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function formatPos(pos: Vec3 | null): string {
  return pos ? `${Math.floor(pos.x)}, ${Math.floor(pos.y)}, ${Math.floor(pos.z)}` : "–";
}

/* The terminal's clock, as the agent's console prints it: one person compares
   the two. */
export function clock(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString("en-GB", { hour12: false });
}

export function ago(epochMs: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - epochMs) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${(s / 3600).toFixed(1)} h ago`;
}

export function since(iso: string | null, now = Date.now()): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  return Number.isFinite(t) ? ago(t, now) : iso;
}

export function usageLine(u: UsageView): string {
  const cached = u.inputTokens > 0 ? ` · ${Math.round((u.cachedInputTokens / u.inputTokens) * 100)}% cached` : "";
  return `${u.llmCalls} calls · ${formatTokens(u.inputTokens)} in${cached} · ${formatTokens(u.outputTokens)} out · ${formatDollars(u.dollars)}${u.unpricedTokens ? ` + ${formatTokens(u.unpricedTokens)} unpriced` : ""}`;
}

/* Anything a record carries, as short text: what the event log shows of it. */
export function brief(value: unknown, max = 160): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (text === undefined) return "";
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function pretty(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}
