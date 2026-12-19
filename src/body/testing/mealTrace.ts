// 14d2 (docs/phases/14d2.md): a meal's packets as the client saw and sent them, with their times from the trace's start, so
// that a server test can say why a meal did or did not raise the bar (when bot.consume() resolved against the server's
// "use done" status 9, the slot updates between them, the bar's update_health). Test code only.
import type { Bot } from "mineflayer";

const IN = new Set(["set_slot", "window_items", "set_player_inventory", "held_item_slot", "update_health", "set_cursor_item", "open_window", "close_window"]);
const OUT = new Set(["use_item", "block_dig", "held_item_slot", "window_click", "close_window", "block_place"]);

export interface MealTrace {
  /** The lines so far, each "<ms> <what>". */
  lines(): string[];
  stop(): string[];
}

const short = (value: unknown): string => {
  try {
    const text = JSON.stringify(value, (_key, v: unknown) => (typeof v === "bigint" ? String(v) : v));
    return text.length > 220 ? `${text.slice(0, 220)}...` : text;
  } catch {
    return String(value);
  }
};

const itemOf = (slot: unknown): string => {
  const s = slot as { itemId?: number; itemCount?: number; present?: boolean } | null | undefined;
  if (!s || !s.itemCount) return "empty";
  return `item ${s.itemId} x${s.itemCount}`;
};

/** `onUse`: called as each use_item packet goes out (a test's slot update at the use's start). */
export function traceMeal(bot: Bot, options: { onUse?: () => void } = {}): MealTrace {
  const t0 = Date.now();
  const lines: string[] = [];
  const at = (what: string): void => {
    lines.push(`${Date.now() - t0} ${what}`);
  };
  const client = bot._client as unknown as {
    on(event: string, fn: (...args: never[]) => void): void;
    removeListener(event: string, fn: (...args: never[]) => void): void;
    write: (name: string, params: unknown) => void;
  };
  const onPacket = (data: Record<string, unknown>, meta: { name: string }): void => {
    const name = meta.name;
    if (name === "entity_status") {
      if (data.entityId === bot.entity?.id) at(`<- entity_status ${String(data.entityStatus)}`);
      return;
    }
    if (name === "entity_metadata") {
      if (data.entityId !== bot.entity?.id) return;
      const flags = (data.metadata as Array<{ key: number; value: unknown }> | undefined)?.find((m) => m.key === 8);
      if (flags) at(`<- entity_metadata living flags ${String(flags.value)}`);
      return;
    }
    if (!IN.has(name)) return;
    if (name === "set_slot") at(`<- set_slot window ${String(data.windowId)} slot ${String(data.slot)} ${itemOf(data.item)}`);
    else if (name === "set_player_inventory") at(`<- set_player_inventory ${String(data.slotId)} ${itemOf(data.contents)}`);
    else if (name === "window_items") at(`<- window_items window ${String(data.windowId)} (${(data.items as unknown[] | undefined)?.length ?? 0} slots)`);
    else if (name === "update_health") at(`<- update_health health ${String(data.health)} food ${String(data.food)} saturation ${String(data.foodSaturation)}`);
    else at(`<- ${name} ${short(data)}`);
  };
  client.on("packet", onPacket as never);
  const write = client.write;
  client.write = function (this: unknown, name: string, params: unknown): void {
    if (OUT.has(name)) at(`-> ${name} ${short(params)}`);
    write.call(this, name, params);
    if (name === "use_item") options.onUse?.();
  };
  const consume = bot.consume;
  bot.consume = async (): Promise<void> => {
    at(`consume() called, held ${bot.heldItem?.name ?? "nothing"} x${bot.heldItem?.count ?? 0} (slot ${bot.quickBarSlot}), food ${bot.food}`);
    try {
      await consume.call(bot);
      at(`consume() resolved, food ${bot.food}`);
    } catch (error) {
      at(`consume() rejected: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
  };
  const onHeld = (): void => at(`heldItemChanged ${bot.heldItem?.name ?? "nothing"} x${bot.heldItem?.count ?? 0}`);
  bot.on("heldItemChanged" as never, onHeld as never);
  let stopped = false;
  return {
    lines: () => [...lines],
    stop: () => {
      if (!stopped) {
        stopped = true;
        client.removeListener("packet", onPacket as never);
        client.write = write;
        bot.consume = consume;
        bot.removeListener("heldItemChanged" as never, onHeld as never);
      }
      return [...lines];
    }
  };
}
