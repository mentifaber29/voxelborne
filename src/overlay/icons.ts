import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { readFontTable, type GameFontTable } from "./gameFont";

/**
 * Item icons for the overlay (ov1), read at run time from the owner's own Minecraft client jar:
 * the repository carries no Mojang texture. Without the jar every icon is missing and the views
 * show a tile with the item's name instead.
 *
 * MC_CLIENT_JAR names the jar; else the launcher's versions folder for MC_CLIENT_VERSION (default
 * 1.21.11) is looked in. An item's icon is the texture its item model shows: the model the
 * item definition (assets/minecraft/items/<name>.json) names, followed through its parents to its
 * layer0, or for a block its side (all, side, front, ...). Flat, as the game's inventory is not:
 * a block shows one face.
 */

const DEFAULT_VERSION = "1.21.11";

export function defaultJarPath(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.MC_CLIENT_JAR) return env.MC_CLIENT_JAR;
  const version = env.MC_CLIENT_VERSION || DEFAULT_VERSION;
  const home = os.homedir();
  const roots =
    process.platform === "win32"
      ? [path.join(env.APPDATA ?? path.join(home, "AppData", "Roaming"), ".minecraft")]
      : process.platform === "darwin"
        ? [path.join(home, "Library", "Application Support", "minecraft")]
        : [path.join(home, ".minecraft")];
  for (const root of roots) {
    const jar = path.join(root, "versions", version, `${version}.jar`);
    if (fs.existsSync(jar)) return jar;
  }
  return null;
}

interface Entry {
  method: number;
  compressedSize: number;
  localOffset: number;
}

/** A zip file's entries by name, read on demand (only the central directory is held). */
export class ZipReader {
  private readonly entries = new Map<string, Entry>();

  constructor(readonly file: string) {
    const fd = fs.openSync(file, "r");
    try {
      const size = fs.fstatSync(fd).size;
      const tailLength = Math.min(size, 65557);
      const tail = Buffer.alloc(tailLength);
      fs.readSync(fd, tail, 0, tailLength, size - tailLength);
      let eocd = -1;
      for (let i = tailLength - 22; i >= 0; i--) {
        if (tail.readUInt32LE(i) === 0x06054b50) {
          eocd = i;
          break;
        }
      }
      if (eocd === -1) throw new Error(`${file} is not a zip file`);
      const count = tail.readUInt16LE(eocd + 10);
      const cdSize = tail.readUInt32LE(eocd + 12);
      const cdOffset = tail.readUInt32LE(eocd + 16);
      if (cdOffset === 0xffffffff || count === 0xffff) throw new Error(`${file} is a zip64 file, which this reader does not read`);
      const cd = Buffer.alloc(cdSize);
      fs.readSync(fd, cd, 0, cdSize, cdOffset);
      let at = 0;
      while (at + 46 <= cd.length && cd.readUInt32LE(at) === 0x02014b50) {
        const method = cd.readUInt16LE(at + 10);
        const compressedSize = cd.readUInt32LE(at + 20);
        const nameLength = cd.readUInt16LE(at + 28);
        const extraLength = cd.readUInt16LE(at + 30);
        const commentLength = cd.readUInt16LE(at + 32);
        const localOffset = cd.readUInt32LE(at + 42);
        const name = cd.toString("utf8", at + 46, at + 46 + nameLength);
        this.entries.set(name, { method, compressedSize, localOffset });
        at += 46 + nameLength + extraLength + commentLength;
      }
    } finally {
      fs.closeSync(fd);
    }
  }

  has(name: string): boolean {
    return this.entries.has(name);
  }

  read(name: string): Buffer | null {
    const entry = this.entries.get(name);
    if (!entry) return null;
    const fd = fs.openSync(this.file, "r");
    try {
      const header = Buffer.alloc(30);
      fs.readSync(fd, header, 0, 30, entry.localOffset);
      if (header.readUInt32LE(0) !== 0x04034b50) return null;
      const start = entry.localOffset + 30 + header.readUInt16LE(26) + header.readUInt16LE(28);
      const data = Buffer.alloc(entry.compressedSize);
      fs.readSync(fd, data, 0, entry.compressedSize, start);
      if (entry.method === 0) return data;
      if (entry.method === 8) return zlib.inflateRawSync(data);
      return null;
    } finally {
      fs.closeSync(fd);
    }
  }
}

/** The texture keys tried for an item's icon, in order (an item's layer0, then a block's faces). */
const TEXTURE_KEYS = ["layer0", "all", "side", "front", "texture", "cross", "plant", "top", "end", "wool", "pattern", "particle"];
const ASSETS = "assets/minecraft/";

const strip = (ref: string): string => ref.replace(/^minecraft:/, "");

/** The first model reference in an item definition (through conditions, selects and ranges). */
function firstModel(v: unknown, depth = 0): string | null {
  if (depth > 8 || typeof v !== "object" || v === null) return null;
  const o = v as Record<string, unknown>;
  if (typeof o.model === "string") return o.model;
  if (typeof o.base === "string") return o.base;
  for (const key of ["model", "fallback", "on_false", "on_true", "cases", "entries", "models"]) {
    const x = o[key];
    if (Array.isArray(x)) {
      for (const item of x) {
        const found = firstModel(item, depth + 1);
        if (found) return found;
      }
    } else {
      const found = firstModel(x, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

export class IconSource {
  private readonly cache = new Map<string, Buffer | null>();

  constructor(private readonly zip: ZipReader) {}

  static open(file: string | null = defaultJarPath()): IconSource | null {
    if (!file || !fs.existsSync(file)) return null;
    try {
      return new IconSource(new ZipReader(file));
    } catch {
      return null;
    }
  }

  private json(entry: string): Record<string, unknown> | null {
    const data = this.zip.read(entry);
    if (!data) return null;
    try {
      return JSON.parse(data.toString("utf8")) as Record<string, unknown>;
    } catch {
      return null;
    }
  }

  /** A model's textures, its parents' under its own; null where the chain meets an entity model. */
  private textures(model: string): Record<string, string> | null {
    const out: Record<string, string> = {};
    let ref: string | null = model;
    for (let depth = 0; ref && depth < 10; depth++) {
      const name = strip(ref);
      if (name.startsWith("builtin/")) return Object.keys(out).length > 0 && name !== "builtin/entity" ? out : null;
      const m = this.json(`${ASSETS}models/${name}.json`);
      if (!m) break;
      const own = (m.textures ?? {}) as Record<string, unknown>;
      for (const [k, v] of Object.entries(own)) if (typeof v === "string" && !(k in out)) out[k] = v;
      ref = typeof m.parent === "string" ? m.parent : null;
    }
    return out;
  }

  private texturePath(textures: Record<string, string>, keys = TEXTURE_KEYS): string | null {
    for (const key of keys) {
      let value = textures[key];
      for (let i = 0; value?.startsWith("#") && i < 5; i++) value = textures[value.slice(1)];
      if (value && !value.startsWith("#")) {
        const file = `${ASSETS}textures/${strip(value)}.png`;
        if (this.zip.has(file)) return file;
      }
    }
    return null;
  }

  /** The PNG of an item's icon, or null (no such item, or one the game draws as an entity). */
  icon(item: string): Buffer | null {
    if (!/^[a-z0-9_]+$/.test(item)) return null;
    if (this.cache.has(item)) return this.cache.get(item) ?? null;
    let file: string | null = null;
    const definition = this.json(`${ASSETS}items/${item}.json`);
    const model = definition ? firstModel(definition.model ?? definition) : null;
    const textures = this.textures(model ?? `item/${item}`);
    // An item the game draws as an entity (a shield, a chest, a bed, a head): its model's particle is
    // only a block it is made of, no icon; the page draws a few of them from their entity texture.
    const special = definition !== null && JSON.stringify(definition).includes("minecraft:special");
    if (textures) file = this.texturePath(textures, special ? TEXTURE_KEYS.filter((k) => k !== "particle") : TEXTURE_KEYS);
    if (!file && special) {
      this.cache.set(item, null);
      return null;
    }
    if (!file) for (const guess of [`item/${item}`, `block/${item}`, `block/${item}_side`, `block/${item}_front`]) if (!file && this.zip.has(`${ASSETS}textures/${guess}.png`)) file = `${ASSETS}textures/${guess}.png`;
    const png = file ? this.zip.read(file) : null;
    this.cache.set(item, png);
    return png;
  }

  /**
   * ov3b: the game's default font as the jar has it (the table of its bitmap pictures; the pictures
   * themselves are textures, `texture("font/ascii")`). Null when the jar has no such font.
   */
  fontTable(): GameFontTable | null {
    const table = this.zip.read(`${ASSETS}font/include/default.json`);
    if (!table) return null;
    return readFontTable(table.toString("utf8"), this.zip.read(`${ASSETS}font/include/space.json`)?.toString("utf8") ?? null);
  }

  /** A texture by its path under textures/ (e.g. "entity/shield/base_nopattern"), for an icon cut from it. */
  texture(ref: string): Buffer | null {
    if (!/^[a-z0-9_/]+$/.test(ref)) return null;
    return this.zip.read(`${ASSETS}textures/${ref}.png`);
  }
}
