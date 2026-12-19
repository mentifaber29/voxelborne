/**
 * The boss bar in the overlay (ov6): the bar a boss's health stands in at the top of the screen, as the
 * bot's client was shown it. Why it exists: ReplayMod renders the world and no HUD, so tobycm14's video
 * (2026-12-19, a dragon run) showed the whole End fight with no bar for the dragon's health. The trace
 * has no record of it (the agent never reads it), but the recording has every packet the server sent the
 * bot, among them the boss bar's: one when the bar is added (its title, health and colour), one for each
 * change of health, one when it goes. The overlay command reads them from the recording and hands them
 * to the overlay page as `boss_bar` records (src/overlay/state.ts), each at the trace's time of its packet.
 *
 * The recording's packets (`recording.tmcpr` in the .mcpr, ReplayMod's format): one after another, each
 * an int32 of milliseconds since the recording began, an int32 length and the packet itself, whose first
 * varint is its id. The boss bar packet: the bar's id (a UUID), the action (0 add, 1 remove, 2 health,
 * 3 title, 4 style, 5 flags) and the action's fields; a title is a text component as network NBT (a
 * tag's type and its value, no name). Its id for the recording's version comes from minecraft-data.
 *
 * Pure but for `readBossBars`, which opens the recording and the owner's client jar (for the English
 * names a title's translation key stands for; without one a key's last word is made a name).
 */
import { ZipReader, defaultJarPath } from "./icons";

/** One change of a boss bar, at `at` ms of the recording. */
export interface BossBarChange {
  at: number;
  id: string;
  action: "add" | "remove" | "health" | "title" | "style";
  title?: string;
  health?: number;
  color?: string;
}

/** The game's seven colours of a bar, by their number in the packet. */
export const BOSS_COLORS = ["pink", "blue", "red", "green", "yellow", "purple", "white"] as const;

function varint(buf: Buffer, at: number): [number, number] {
  let value = 0;
  let shift = 0;
  for (;;) {
    if (at >= buf.length || shift > 28) throw new Error("varint past the end");
    const byte = buf[at++];
    value |= (byte & 0x7f) << shift;
    if (!(byte & 0x80)) return [value, at];
    shift += 7;
  }
}

/** A tag's value of type `type` at `at`, and where it ends. */
function tagValue(buf: Buffer, type: number, at: number): [unknown, number] {
  const need = (n: number) => {
    if (at + n > buf.length) throw new Error("NBT past the end");
  };
  switch (type) {
    case 1: need(1); return [buf.readInt8(at), at + 1];
    case 2: need(2); return [buf.readInt16BE(at), at + 2];
    case 3: need(4); return [buf.readInt32BE(at), at + 4];
    case 4: need(8); return [Number(buf.readBigInt64BE(at)), at + 8];
    case 5: need(4); return [buf.readFloatBE(at), at + 4];
    case 6: need(8); return [buf.readDoubleBE(at), at + 8];
    case 7: case 11: case 12: {
      need(4);
      const n = buf.readInt32BE(at);
      const size = type === 7 ? 1 : type === 11 ? 4 : 8;
      if (n < 0) throw new Error("NBT array of negative length");
      need(4 + n * size);
      return [null, at + 4 + n * size];
    }
    case 8: {
      need(2);
      const n = buf.readUInt16BE(at);
      need(2 + n);
      return [buf.toString("utf8", at + 2, at + 2 + n), at + 2 + n];
    }
    case 9: {
      need(5);
      const inner = buf[at];
      const n = buf.readInt32BE(at + 1);
      let p = at + 5;
      const out: unknown[] = [];
      for (let i = 0; i < n; i++) {
        const [v, next] = tagValue(buf, inner, p);
        out.push(v);
        p = next;
      }
      return [out, p];
    }
    case 10: {
      const out: Record<string, unknown> = {};
      let p = at;
      for (;;) {
        if (p >= buf.length) throw new Error("NBT compound past the end");
        const inner = buf[p++];
        if (inner === 0) return [out, p];
        const [name, afterName] = tagValue(buf, 8, p);
        const [v, next] = tagValue(buf, inner, afterName);
        out[name as string] = v;
        p = next;
      }
    }
    default:
      throw new Error(`NBT tag of type ${type}`);
  }
}

/** Network NBT with no name (a text component since 1.20.3): its value and where it ends. */
export function readNetworkNbt(buf: Buffer, at: number): [unknown, number] {
  if (at >= buf.length) throw new Error("NBT past the end");
  const type = buf[at];
  if (type === 0) return [null, at + 1];
  return tagValue(buf, type, at + 1);
}

/** A key's last word as a name: "entity.minecraft.ender_dragon" -> "Ender Dragon". */
function nameOfKey(key: string): string {
  const last = key.split(".").pop() ?? key;
  return last.split("_").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

/** A text component as plain text: its text, or its translation key's English (`lang`) or name, then its extra parts. */
export function textOf(component: unknown, lang: Record<string, string> | null): string {
  if (typeof component === "string") return component;
  if (Array.isArray(component)) return component.map((c) => textOf(c, lang)).join("");
  if (!component || typeof component !== "object") return "";
  const c = component as Record<string, unknown>;
  let own = "";
  if (typeof c.text === "string") own = c.text;
  else if (typeof c[""] === "string") own = c[""] as string;
  else if (typeof c.translate === "string") own = lang?.[c.translate] ?? (typeof c.fallback === "string" ? c.fallback : nameOfKey(c.translate));
  const extra = Array.isArray(c.extra) ? c.extra.map((e) => textOf(e, lang)).join("") : "";
  return own + extra;
}

function uuidAt(buf: Buffer, at: number): string {
  const hex = buf.toString("hex", at, at + 16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * The boss bar changes in a recording's packets (`recording.tmcpr`, whole), oldest first. A packet of
 * that id that does not read as a boss bar is passed over, and so is a change of a bar never added:
 * the packets of the connection's other phases share their ids with the game's.
 */
export function bossBarChanges(tmcpr: Buffer, packetId: number, lang: Record<string, string> | null): BossBarChange[] {
  const out: BossBarChange[] = [];
  const known = new Set<string>();
  let at = 0;
  while (at + 8 <= tmcpr.length) {
    const time = tmcpr.readInt32BE(at);
    const length = tmcpr.readInt32BE(at + 4);
    const start = at + 8;
    at = start + Math.max(0, length);
    if (length <= 0 || at > tmcpr.length) continue;
    // The id first, cheaply: most of the millions of packets are something else.
    if (packetId <= 0x7f) {
      if (tmcpr[start] !== packetId) continue;
    } else {
      let first: number;
      try {
        [first] = varint(tmcpr, start);
      } catch {
        continue;
      }
      if (first !== packetId) continue;
    }
    const packet = tmcpr.subarray(start, at);
    try {
      let [, p] = varint(packet, 0);
      if (p + 16 > packet.length) continue;
      const id = uuidAt(packet, p);
      p += 16;
      const [action, q] = varint(packet, p);
      p = q;
      if (action === 0) {
        const [title, afterTitle] = readNetworkNbt(packet, p);
        const health = packet.readFloatBE(afterTitle);
        const [color] = varint(packet, afterTitle + 4);
        if (!(health >= 0 && health <= 1) || color >= BOSS_COLORS.length) continue;
        known.add(id);
        out.push({ at: time, id, action: "add", title: textOf(title, lang), health, color: BOSS_COLORS[color] });
      } else if (!known.has(id)) {
        continue;
      } else if (action === 1) {
        known.delete(id);
        out.push({ at: time, id, action: "remove" });
      } else if (action === 2) {
        const health = packet.readFloatBE(p);
        if (health >= 0 && health <= 1) out.push({ at: time, id, action: "health", health });
      } else if (action === 3) {
        out.push({ at: time, id, action: "title", title: textOf(readNetworkNbt(packet, p)[0], lang) });
      } else if (action === 4) {
        const [color] = varint(packet, p);
        if (color < BOSS_COLORS.length) out.push({ at: time, id, action: "style", color: BOSS_COLORS[color] });
      }
    } catch {
      // Not a boss bar after all.
    }
  }
  return out;
}

/** The boss bar packet's id in a version of the game, from minecraft-data; null where it does not say. */
export function bossBarPacketId(version: string): number | null {
  try {
    const data = (require("minecraft-data") as (v: string) => { protocol?: unknown } | undefined)(version);
    const packet = (data?.protocol as { play?: { toClient?: { types?: { packet?: unknown } } } } | undefined)?.play?.toClient?.types?.packet;
    const fields = Array.isArray(packet) ? (packet[1] as Array<{ name: string; type: unknown }>) : [];
    const mapper = fields.find((f) => f.name === "name")?.type;
    const mappings = Array.isArray(mapper) ? (mapper[1] as { mappings?: Record<string, string> }).mappings : undefined;
    const entry = Object.entries(mappings ?? {}).find(([, name]) => name === "boss_bar");
    return entry ? Number(entry[0]) : null;
  } catch {
    return null;
  }
}

/** The English names of the game's translation keys, from the owner's client jar; null without one. */
export function jarLanguage(jar: string | null = defaultJarPath()): Record<string, string> | null {
  if (!jar) return null;
  try {
    const text = new ZipReader(jar).read("assets/minecraft/lang/en_us.json")?.toString("utf8");
    return text ? (JSON.parse(text) as Record<string, string>) : null;
  } catch {
    return null;
  }
}

/** The boss bar changes of a recording (.mcpr) in the given game version; [] when it has none or cannot be read. */
export function readBossBars(zip: ZipReader, version: string): BossBarChange[] {
  const id = bossBarPacketId(version);
  if (id === null) return [];
  const tmcpr = zip.read("recording.tmcpr");
  if (!tmcpr) return [];
  return bossBarChanges(tmcpr, id, jarLanguage());
}
